import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { m } from 'framer-motion'
import { getLeague, seasonLabel, type LeagueDef } from '@shared/leagues'
import type { Game, RosterGroup, RosterPlayer, TeamPage, TeamSeasonRecord, TeamTitle } from '@shared/types'
import { formatDateLabel, formatTime } from '@shared/time'
import { t } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePrefs, useSeasons, useTeamPage, useTeamHistory, useTeamRecords, useTeamTitles } from '@/lib/queries'
import { isUnderway, statusLabel } from '@/lib/gameFormat'
import { Flag } from '@/components/Flag'
import { TeamLogo } from '@/components/TeamLogo'
import { ParentOrgTag } from '@/components/ParentOrg'
import { SeasonPicker } from '@/components/SeasonPicker'
import { RecordBoards } from '@/components/Records'
import { LeagueBrand } from '@/components/LeagueBrand'
import { WithTeamColours } from '@/components/TeamColours'
import { GameTypeTag } from '@/components/ScoreTile'
import { EASE, Empty, ErrorBox, HistoryBar, HistoryToggle, PlayerName, Skeleton, Tabs, cx, useTeamColour } from '@/components/ui'
import { NotFoundRoute } from './NotFound'

/** The season's tabs; the club's history is a view of its own (it does not change with the season). */
const TABS = ['schedule', 'roster'] as const
type Tab = (typeof TABS)[number]

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** Result of a game from this team's side: W/L, own score, opponent score. */
function resultFor(g: Game, teamId: string): { home: boolean; opp: Game['home']; own: number | null; theirs: number | null; mark: 'W' | 'L' | 'T' | null } {
  const home = g.home.team.id === teamId
  const own = home ? g.home.score : g.away.score
  const theirs = home ? g.away.score : g.home.score
  const opp = home ? g.away : g.home
  const mark = g.status === 'final' && own !== null && theirs !== null ? (own > theirs ? 'W' : own < theirs ? 'L' : 'T') : null
  return { home, opp, own, theirs, mark }
}

// ---------------------------------------------------------------- hero

function Hero({ page, league, seasonPicker, historyButton }: { page: TeamPage; league: LeagueDef; seasonPicker: React.ReactNode; historyButton: React.ReactNode }) {
  const colour = useTeamColour(page.team.id, league.accent)
  const s = page.standing
  const finals = page.games.filter((g) => g.gameType === 'regular' && resultFor(g, page.team.id).mark)
  const form = finals.slice(-10).map((g) => resultFor(g, page.team.id).mark!)
  const stats: [string, string][] = [
    ...(s ? ([[t('team.record'), `${s.wins}-${s.losses}`], [t('team.pct'), s.pct], [t('team.place'), `${ordinal(s.rank)} / ${s.groupSize}`], [t('team.gb'), s.gb]] as [string, string][]) : []),
    ...(s?.streak ? ([[t('team.streak'), s.streak]] as [string, string][]) : []),
    ...(s && s.runsScored + s.runsAllowed > 0 ? ([[t('team.diff'), `${s.runDiff > 0 ? '+' : ''}${s.runDiff}`]] as [string, string][]) : [])
  ]
  return (
    <section className="hud hud-lg relative mb-8 overflow-hidden">
      <div className="pointer-events-none absolute inset-0 opacity-50" style={{ background: `linear-gradient(100deg, color-mix(in srgb, ${colour} 38%, transparent), transparent 60%)` }} />
      <div className="pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] opacity-30" style={{ background: `radial-gradient(closest-side, ${colour}, transparent)` }} />
      <div className="relative flex items-center gap-8 px-9 pb-7 pt-8 max-md:flex-wrap max-md:gap-4 max-md:px-4 max-md:pb-5 max-md:pt-5">
        <TeamLogo team={page.team} size={128} className="max-md:h-16! max-md:w-16!" />
        <div className="min-w-0 flex-1">
          <div className="label flex flex-wrap items-center gap-2.5 text-[11px]">
            <Flag country={league.country} />
            <Link to={`/league/${league.id}`} className="hover:text-fg">
              {league.name}
            </Link>
            {page.group && page.group !== league.name && <span>· {page.group}</span>}
          </div>
          <h1 className="t-display mt-2 truncate text-[clamp(36px,3.6vw,56px)] leading-[0.95] text-fg max-md:text-[30px]">{page.team.shortName.toUpperCase()}</h1>
          {page.team.parent && (
            <div className="mt-3 flex items-center gap-2.5">
              <span className="label">{t('team.affiliate')}</span>
              <ParentOrgTag parent={page.team.parent} season={page.season} size="md" />
            </div>
          )}
          <div className="t-mono mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-fg-2">
            {page.team.locationName && <span>{page.team.locationName}</span>}
            {page.venue && <span>{page.venue}</span>}
            {page.firstYear && <span>{t('team.since', { year: page.firstYear })}</span>}
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-2 self-start max-md:w-full">
          {seasonPicker}
          {historyButton}
        </div>
      </div>
      <div className="relative flex flex-wrap items-stretch border-t border-line">
        {stats.map(([label, value]) => (
          <div key={label} className="border-r border-line px-6 py-3.5 max-md:w-1/3 max-md:border-b max-md:px-3 max-md:py-2.5">
            <div className="label">{label}</div>
            <div className="t-mono mt-1 text-[22px] leading-none text-fg tabular max-md:text-[18px]">{value}</div>
          </div>
        ))}
        {form.length > 0 && (
          <div className="flex items-center gap-3 px-6 py-3.5 max-md:w-full max-md:px-3" aria-label={t('team.form')}>
            <div className="label">{t('team.form')}</div>
            <div className="flex gap-1">
              {form.map((m, i) => (
                <span
                  key={i}
                  className={cx('t-mono flex h-6 w-6 items-center justify-center text-[11px] max-md:h-5 max-md:w-5 max-md:text-[11px]', m === 'W' ? 'bg-volt text-volt-ink' : 'bg-panel-3 text-fg-2')}
                  title={m === 'W' ? t('team.win') : t('team.loss')}
                >
                  {m}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- schedule

function GameRow({ g, teamId }: { g: Game; teamId: string }) {
  const r = resultFor(g, teamId)
  const live = g.status === 'live'
  return (
    <Link
      to={`/game/${g.id}`}
      className="group grid grid-cols-[110px_34px_minmax(0,1fr)_auto_140px] items-center gap-3 border-b border-line px-4 py-2 max-md:grid-cols-[64px_18px_minmax(0,1fr)_auto] max-md:gap-2 max-md:px-3 transition-colors last:border-b-0 hover:bg-panel-2"
    >
      <span className="t-mono text-[11.5px] text-fg-2">{formatDateLabel(g.officialDate)}</span>
      <span className="t-mono text-[11px] text-fg-3">{r.home ? 'vs' : '@'}</span>
      <span className="flex min-w-0 items-center gap-2.5">
        <TeamLogo team={r.opp.team} size={22} />
        <span className="truncate t-cond text-[14.5px] text-fg">
          <span className="max-md:hidden">{r.opp.team.name}</span>
          <span className="md:hidden">{r.opp.team.shortName}</span>
        </span>
        <GameTypeTag game={g} />
      </span>
      <span className="t-mono text-[11px] text-fg-3 max-md:hidden">{g.status === 'final' && g.decisions?.winner ? `W ${g.decisions.winner.shortName ?? g.decisions.winner.name}` : ''}</span>
      <span className="flex items-center justify-end gap-2.5">
        {r.mark ? (
          <>
            <span className={cx('t-mono flex h-5 w-5 items-center justify-center text-[11px]', r.mark === 'W' ? 'bg-volt text-volt-ink' : 'bg-panel-3 text-fg-2')}>{r.mark}</span>
            <span className="t-mono text-[14px] text-fg tabular">
              {r.own}-{r.theirs}
            </span>
          </>
        ) : isUnderway(g) ? (
          <span className={cx('t-mono text-[12px]', live ? 'text-live' : 'text-fg-2')}>
            {r.own}-{r.theirs} · {statusLabel(g)}
          </span>
        ) : (
          <span className="t-mono text-[12px] text-fg-2">{g.startTimeTbd ? 'TBD' : formatTime(g.startTime)}</span>
        )}
      </span>
    </Link>
  )
}

function ScheduleTab({ page }: { page: TeamPage }) {
  const months = useMemo(() => {
    const out = new Map<string, Game[]>()
    for (const g of page.games) {
      const key = g.officialDate.slice(0, 7)
      out.set(key, [...(out.get(key) ?? []), g])
    }
    return [...out.entries()]
  }, [page.games])
  if (!page.games.length) return <Empty word={t('team.noGamesWord')}>{t('team.noGames')}</Empty>
  return (
    <div className="space-y-6">
      {months.map(([month, games]) => {
        const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
        const w = games.filter((g) => resultFor(g, page.team.id).mark === 'W').length
        const l = games.filter((g) => resultFor(g, page.team.id).mark === 'L').length
        return (
          <section key={month}>
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="t-cond text-[15px] uppercase tracking-wide text-fg">{label}</h3>
              {w + l > 0 && (
                <span className="t-mono text-[11px] text-fg-3">
                  {w}-{l}
                </span>
              )}
            </div>
            <div className="hud hud-sm">
              {games.map((g) => (
                <GameRow key={g.id} g={g} teamId={page.team.id} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- roster

const GROUP_LABEL: Record<RosterGroup, string> = {
  pitchers: 'team.pitchers',
  catchers: 'team.catchers',
  infielders: 'team.infielders',
  outfielders: 'team.outfielders',
  other: 'team.other'
}

function RosterTab({ page }: { page: TeamPage }) {
  if (!page.roster) return <Empty word={t('team.noRosterWord')}>{t('team.noRoster')}</Empty>
  if (!page.roster.length) return <Empty word={t('team.noRosterWord')}>{t('team.rosterEmpty')}</Empty>
  const groups = (Object.keys(GROUP_LABEL) as RosterGroup[]).map((g) => [g, page.roster!.filter((p) => p.group === g)] as const).filter(([, ps]) => ps.length)
  // National teams show each player's club in place of the birth country.
  const clubs = page.roster.some((p) => p.club)
  return (
    <div className="grid grid-cols-2 gap-6 max-[1300px]:grid-cols-1">
      {groups.map(([group, players]) => (
        <section key={group}>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="t-cond text-[15px] uppercase tracking-wide text-fg">{t(GROUP_LABEL[group])}</h3>
            <span className="t-mono text-[11px] text-fg-3">{players.length}</span>
          </div>
          <div className="no-scrollbar max-md:overflow-x-auto">
          <table className="hud hud-sm w-full text-left max-md:min-w-[520px]" aria-label={t(GROUP_LABEL[group])}>
            <thead>
              <tr className="label">
                <th className="w-12 px-4 py-2 font-normal">#</th>
                <th className="py-2 font-normal">{t('team.player')}</th>
                <th className="w-14 py-2 font-normal">{t('team.pos')}</th>
                <th className="w-16 py-2 font-normal">{t('team.batsThrows')}</th>
                <th className="w-12 py-2 font-normal">{t('team.age')}</th>
                <th className={cx('py-2 pr-4 font-normal', clubs ? 'w-44' : 'w-32')}>{clubs ? t('team.club') : t('team.born')}</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p: RosterPlayer) => (
                <tr key={p.player.id} className="border-t border-line">
                  <td className="t-mono px-4 py-1.5 text-[13px] text-fg-2 tabular">{p.number ?? ''}</td>
                  <td className="py-1.5">
                    <PlayerName player={p.player} className="t-cond text-[14.5px] text-fg" />
                    {p.status && <span className="label ml-2 text-[11px] text-live">{p.status}</span>}
                  </td>
                  <td className="t-mono py-1.5 text-[12px] text-fg-2">{p.position}</td>
                  <td className="t-mono py-1.5 text-[12px] text-fg-2">{p.bats || p.throws ? `${p.bats ?? '-'}/${p.throws ?? '-'}` : ''}</td>
                  <td className="t-mono py-1.5 text-[12px] text-fg-2 tabular">{p.age ?? ''}</td>
                  <td className="max-w-44 truncate py-1.5 pr-4 text-[12px] text-fg-3" title={clubs ? p.club : undefined}>
                    {clubs ? (p.club ?? '') : (p.birthCountry ?? '')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- history

function TitleCards({ titles, colour }: { titles: TeamTitle[]; colour: string }) {
  return (
    <section className="mb-6" aria-label={t('team.titles')}>
      <h3 className="label mb-2 text-[11px]">{t('team.titles')}</h3>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(titles.length, 3)}, minmax(0, 1fr))` }}>
        {titles.map((tt, i) => (
          <m.div
            key={tt.label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.05, ease: EASE }}
            className="hud hud-sm relative overflow-hidden px-4 py-3"
          >
            <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: colour }} />
            <div className="flex items-baseline gap-3">
              <span className="t-display text-[34px] leading-none text-fg tabular">{tt.count}</span>
              <span className="t-cond text-[14px] uppercase tracking-[0.04em] text-fg-2">{tt.label}</span>
            </div>
            <p className="t-mono mt-2 text-[11px] leading-relaxed text-fg-3">{tt.years}</p>
          </m.div>
        ))}
      </div>
    </section>
  )
}

function HistoryTab({ page, league, onSeason }: { page: TeamPage; league: LeagueDef; onSeason: (s: number) => void }) {
  const colour = useTeamColour(page.team.id, league.accent)
  const titlesQ = useTeamTitles(league.id, page.team.id)
  const titles = titlesQ.data ?? []
  const recordsQ = useTeamRecords(league.id, page.team.id)
  // Sources where it takes many pages send the history apart.
  const apart = page.history === undefined
  const historyQ = useTeamHistory(league.id, page.team.id, page.season, apart)
  const history = apart ? historyQ.data : page.history
  if (apart && historyQ.error) return <ErrorBox error={historyQ.error} onRetry={() => historyQ.refetch()} />
  if (apart && historyQ.isPending)
    return (
      <div aria-busy="true" aria-label={t('team.loadingHistory')}>
        <div className="mb-6 grid grid-cols-5 gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-[78px]" />
          ))}
        </div>
        <Skeleton className="h-[360px]" />
        <p className="t-mono mt-3 text-[11px] text-fg-3">{t('team.loadingHistoryNote')}</p>
      </div>
    )
  if (!history?.length) return <Empty word={t('team.noHistoryWord')}>{t('team.noHistory')}</Empty>
  const rows = history
  const best = rows.reduce((a, b) => (Number(b.pct) > Number(a.pct) ? b : a))
  const worst = rows.reduce((a, b) => (Number(b.pct) < Number(a.pct) ? b : a))
  const winning = rows.filter((r) => r.wins > r.losses).length
  const totalW = rows.reduce((n, r) => n + r.wins, 0)
  const totalL = rows.reduce((n, r) => n + r.losses, 0)
  const hasRuns = rows.some((r) => r.runsScored !== undefined)
  const facts: [string, string, string?][] = [
    [t('team.seasons'), String(rows.length), `${rows.at(-1)!.season}–${rows[0]!.season}`],
    [t('team.allTime'), `${totalW.toLocaleString('en-US')}-${totalL.toLocaleString('en-US')}`, (totalW / Math.max(1, totalW + totalL)).toFixed(3).replace(/^0/, '')],
    [t('team.winningSeasons'), String(winning), `${Math.round((winning / rows.length) * 100)}%`],
    [t('team.best'), `${best.wins}-${best.losses}`, seasonLabel(league, best.season)],
    [t('team.worst'), `${worst.wins}-${worst.losses}`, seasonLabel(league, worst.season)]
  ]
  return (
    <div>
      <div className="mb-6 grid grid-cols-5 gap-3">
        {facts.map(([label, value, sub]) => (
          <div key={label} className="hud hud-sm px-4 py-3">
            <div className="label">{label}</div>
            <div className="t-mono mt-1.5 text-[22px] leading-none text-fg tabular">{value}</div>
            {sub && <div className="t-mono mt-1 text-[11px] text-fg-3">{sub}</div>}
          </div>
        ))}
      </div>

      {titlesQ.isPending ? (
        <div className="mb-6 grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[92px]" />
          ))}
        </div>
      ) : (
        titles.length > 0 && <TitleCards titles={titles} colour={colour} />
      )}

      {page.names && (
        <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="label">{t('team.names')}</span>
          {page.names.map((n, i) => (
            <span key={n.since} className="t-mono text-[11.5px] text-fg-2">
              {i > 0 && <span className="mr-3 text-fg-3">←</span>}
              {n.name} <span className="text-fg-3">({n.since})</span>
            </span>
          ))}
        </div>
      )}

      {recordsQ.isPending ? <Skeleton className="mb-6 h-[220px]" /> : recordsQ.data && <RecordBoards records={recordsQ.data} colour={colour} title={t('team.records')} note={t('team.recordsNote')} />}

      <div className="no-scrollbar max-md:overflow-x-auto">
      <table className="hud hud-sm w-full text-left max-md:min-w-[520px]" aria-label={t('team.history')}>
        <thead>
          <tr className="label">
            <th className="w-64 px-4 py-2 font-normal">{t('team.season')}</th>
            <th className="w-14 py-2 text-right font-normal">W</th>
            <th className="w-14 py-2 text-right font-normal">L</th>
            <th className="w-20 py-2 text-right font-normal">PCT</th>
            <th className="py-2 pl-6 font-normal" />
            {hasRuns && <th className="w-16 py-2 text-right font-normal">RS</th>}
            {hasRuns && <th className="w-16 py-2 text-right font-normal">RA</th>}
            {hasRuns && <th className="w-20 py-2 pr-4 text-right font-normal">DIFF</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r: TeamSeasonRecord) => {
            const p = Number(r.pct)
            const diff = r.runsScored !== undefined && r.runsAllowed !== undefined ? r.runsScored - r.runsAllowed : undefined
            return (
              <tr key={r.season} className={cx('group cursor-pointer border-t border-line hover:bg-panel-2', r.season === page.season && 'bg-panel-2')} onClick={() => onSeason(r.season)}>
                <td className="t-mono whitespace-nowrap px-4 py-1.5 text-[12.5px] text-fg">
                  {seasonLabel(league, r.season)}
                  {r.name && <span className="ml-2 text-[11px] text-fg-3">{r.name}</span>}
                </td>
                <td className="t-mono py-1.5 text-right text-[12.5px] text-fg tabular">{r.wins}</td>
                <td className="t-mono py-1.5 text-right text-[12.5px] text-fg-2 tabular">{r.losses}</td>
                <td className="t-mono py-1.5 text-right text-[12.5px] text-fg tabular">{r.pct}</td>
                <td className="py-1.5 pl-6 pr-2">
                  {/* .500 is the centre line: winning seasons grow right in the team colour. */}
                  <div className="relative h-2.5">
                    <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" />
                    <m.span
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.5, ease: EASE }}
                      className="absolute inset-y-0"
                      style={{
                        left: p >= 0.5 ? '50%' : `${50 - (0.5 - p) * 200}%`,
                        width: `${Math.abs(p - 0.5) * 200}%`,
                        background: p >= 0.5 ? colour : 'var(--fg-3)',
                        transformOrigin: p >= 0.5 ? 'left' : 'right',
                        opacity: p >= 0.5 ? 0.9 : 0.45
                      }}
                    />
                  </div>
                </td>
                {hasRuns && <td className="t-mono py-1.5 text-right text-[12px] text-fg-2 tabular">{r.runsScored ?? ''}</td>}
                {hasRuns && <td className="t-mono py-1.5 text-right text-[12px] text-fg-2 tabular">{r.runsAllowed ?? ''}</td>}
                {hasRuns && (
                  <td className={cx('t-mono py-1.5 pr-4 text-right text-[12px] tabular', diff === undefined ? '' : diff > 0 ? 'text-win' : diff < 0 ? 'text-live' : 'text-fg-3')}>
                    {diff === undefined ? '' : `${diff > 0 ? '+' : ''}${diff}`}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      </div>
      <p className="t-mono mt-3 text-[11px] text-fg-3">{t('team.historyNote')}</p>
    </div>
  )
}

// ---------------------------------------------------------------- route

export function TeamRoute() {
  const { leagueId = '', teamId = '' } = useParams()
  const league = getLeague(leagueId)
  const [params, setParams] = useSearchParams()
  const seasonParam = Number(params.get('season')) || undefined
  const seasons = useSeasons((league?.id ?? 'mlb') as LeagueDef['id'])
  const q = useTeamPage((league?.id ?? 'mlb') as LeagueDef['id'], teamId, seasonParam)
  usePageTitle(league?.available ? q.data?.team.name : t('errors.notFoundTitle'))
  if (!league || !league.available) return <NotFoundRoute />

  const tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'schedule'
  // `?tab=history` is the old address of the history view.
  const historyView = params.get('view') === 'history' || params.get('tab') === 'history'
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }
  // Picking a season (picker or a history row) shows that season.
  const setSeason = (s: number) => update({ season: s === seasons.data?.current ? null : String(s), view: null, ...(params.get('tab') === 'history' ? { tab: null } : {}) })
  const setHistory = (on: boolean) => update({ view: on ? 'history' : null, ...(params.get('tab') === 'history' ? { tab: null } : {}) })

  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) {
    return (
      <div>
        <Skeleton className="mb-8 h-[250px]" />
        <Skeleton className="h-[420px]" />
      </div>
    )
  }
  const page = q.data
  const opponents = page.games.flatMap((g) => [g.away.team.id, g.home.team.id])

  return (
    <WithTeamColours ids={[page.team.id, ...opponents]}>
      <LeagueBrand league={league} className={cx(q.isPlaceholderData && 'opacity-60 transition-opacity')}>
        <Link to={`/league/${league.id}?tab=teams`} className="label mb-4 inline-flex items-center gap-2 text-[11px] hover:text-fg">
          ‹ {league.shortName} {t('league.tab.teams')}
        </Link>
        <Hero
          page={page}
          league={league}
          seasonPicker={<SeasonPicker seasons={seasons.data} value={page.season} accent={league.accent} onChange={setSeason} />}
          historyButton={<HistoryToggle label={t('team.clubHistory')} on={historyView} onClick={() => setHistory(!historyView)} />}
        />
        {historyView ? (
          <>
            <HistoryBar
              title={t('team.clubHistory')}
              note={t('team.clubHistoryNote')}
              back={t('team.backToSeason', { season: seasonLabel(league, page.season) })}
              onBack={() => setHistory(false)}
            />
            <HistoryTab page={page} league={league} onSeason={setSeason} />
          </>
        ) : (
          <>
            <Tabs<Tab>
              id="team"
              value={tab}
              accent={league.accent}
              onChange={(id) => update({ tab: id === 'schedule' ? null : id })}
              tabs={TABS.map((id) => ({ id, label: t(`team.tab.${id}`) }))}
            />
            {tab === 'schedule' && <ScheduleTab page={page} />}
            {tab === 'roster' && <RosterTab page={page} />}
          </>
        )}
      </LeagueBrand>
    </WithTeamColours>
  )
}
