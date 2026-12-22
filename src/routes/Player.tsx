/**
 * Player page (Diamond Reference): baseball card, bio, Standard Batting / Pitching
 * season by season at every level the source covers, totals per level, awards and a
 * game log for any season row.
 */
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { LEAGUES, getLeague, seasonLabel } from '@shared/leagues'
import { formatStat, statDefs } from '@shared/stats'
import type { GameLogQuery, PlayerCareer, PlayerPage, PlayerSeasonRow, StatGroup } from '@shared/types'
import { t } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { useGameLog, usePlayer } from '@/lib/queries'
import { openExternal } from '@/lib/api'
import { BaseballCard } from '@/components/BaseballCard'
import { WithTeamColours } from '@/components/TeamColours'
import { TeamLogo } from '@/components/TeamLogo'
import { careerTeams, heightCm, kg, mainTeam, type CareerTeam } from '@shared/playerTeams'
import { AccentText, Empty, ErrorBox, Led, Skeleton, Tabs, cx, teamPath, useReadableColour, useTeamColour } from '@/components/ui'
import { ParentOrgTag } from '@/components/ParentOrg'

type Tab = 'hitting' | 'pitching' | 'gamelog'

const CAREER_KEYS: Record<StatGroup, string[]> = {
  hitting: ['g', 'pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'sb', 'cs', 'bb', 'so', 'avg', 'obp', 'slg', 'ops', 'opsPlus', 'tb'],
  pitching: ['w', 'l', 'era', 'eraPlus', 'g', 'gs', 'sv', 'cg', 'sho', 'ip', 'h', 'r', 'er', 'hr', 'bb', 'so', 'whip', 'k9', 'bb9']
}

const SUMMARY: Record<StatGroup, string[]> = {
  hitting: ['avg', 'hr', 'rbi', 'ops'],
  pitching: ['era', 'w', 'so', 'whip']
}

function age(birth?: string): string {
  if (!birth) return ''
  const b = new Date(birth)
  const now = new Date()
  let a = now.getFullYear() - b.getFullYear()
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--
  return String(a)
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 truncate text-[13.5px] text-fg">{children}</dd>
    </div>
  )
}

// ---------------------------------------------------------------- career table

function CareerTable({ career, group, onRow, selected }: { career: PlayerCareer; group: StatGroup; onRow: (q: { season: number; level: string }) => void; selected?: string }) {
  const keys = CAREER_KEYS[group].filter((k) => career.rows.some((r) => r.stats[k] !== undefined))
  const defs = statDefs(group).filter((d) => keys.includes(d.key))
  const ordered = keys.map((k) => defs.find((d) => d.key === k)!).filter(Boolean)
  return (
    <div className="hud hud-sm overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px]" aria-label={t(group === 'hitting' ? 'player.batting' : 'player.pitching')}>
        <thead>
          <tr className="label">
            <th className="py-2 pl-4 text-left font-medium">{t('player.season')}</th>
            <th className="px-2 py-2 text-left font-medium">{t('player.level')}</th>
            <th className="px-2 py-2 text-left font-medium">{t('player.team')}</th>
            {ordered.map((d) => (
              <th key={d.key} title={d.name} className="px-2 py-2 text-right font-medium">
                {d.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {career.rows.map((r, i) => {
            const league = r.league ? getLeague(r.league) : undefined
            const key = `${r.season}|${r.level}`
            const majors = r.level === 'MLB'
            const log = hasGameLog(r)
            return (
              <tr
                key={`${key}|${r.team?.id}|${i}`}
                onClick={log ? () => onRow({ season: r.season, level: r.level }) : undefined}
                className={cx('border-t border-line', log && 'cursor-pointer hover:bg-panel-2/60', selected === key && 'bg-panel-2')}
                title={log ? t('player.gameLog') : undefined}
              >
                <td className={cx('t-mono py-1.5 pl-4 text-[12px]', majors ? 'text-fg' : 'text-fg-2')}>{r.seasonLabel}</td>
                <td className="whitespace-nowrap px-2 py-1.5">
                  <span className="inline-flex items-center gap-1.5 t-mono text-[11px]" style={{ color: league?.accent }}>
                    <span className="inline-block h-1.5 w-1.5" style={{ background: league?.accent ?? 'var(--fg-3)' }} />
                    {r.level}
                  </span>
                </td>
                <td className="max-w-[300px] px-2 py-1.5 text-[12.5px] text-fg-2" title={r.leagueName}>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate">
                      {r.team?.id && league ? (
                        <Link to={teamPath({ id: r.team.id, league: league.id }, r.season)} onClick={(e) => e.stopPropagation()} className="hover:text-acc">
                          {r.team.name}
                        </Link>
                      ) : (
                        r.team?.name
                      )}
                    </span>
                    {r.parent && <ParentOrgTag parent={r.parent} season={r.season} />}
                  </span>
                </td>
                {ordered.map((d) => (
                  <td key={d.key} className={cx('t-mono px-2 py-1.5 text-right text-[12px]', majors ? 'text-fg' : 'text-fg-2')}>
                    {formatStat(group, d.key, r.stats[d.key])}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
        <tbody>
          {career.totals.map((tot, i) => (
            <tr key={tot.label} className={cx('border-t', i === 0 ? 'border-line-strong' : 'border-line')}>
              <td colSpan={2} className="py-2 pl-4 t-cond text-[13px] text-fg">
                {tot.label}
              </td>
              <td className="px-2 py-2 label">{t('player.seasons', { n: tot.seasons })}</td>
              {ordered.map((d) => (
                <td key={d.key} className="t-mono px-2 py-2 text-right text-[12px] text-fg">
                  {formatStat(group, d.key, tot.stats[d.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- game log

/** "2026-27" for a winter league's season, else the year. */
function logSeasonLabel(season: number, level: string): string {
  const league = LEAGUES.find((l) => l.shortName === level)
  return league ? seasonLabel(league, season) : String(season)
}

const LOG_KEYS: Record<StatGroup, string[]> = {
  hitting: ['ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'bb', 'so', 'sb', 'avg', 'ops'],
  pitching: ['ip', 'h', 'r', 'er', 'bb', 'so', 'hr', 'era']
}

function GameLog({ query }: { query: GameLogQuery | null }) {
  const q = useGameLog(query)
  if (!query) return <Empty word={t('player.gameLog').toUpperCase()}>{t('player.leagueNote')}</Empty>
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-80" />
  if (!q.data.rows.length) return <Empty word={t('player.noStatsWord')}>{t('player.noGameLog')}</Empty>
  const group = q.data.group
  const defs = statDefs(group).filter((d) => LOG_KEYS[group].includes(d.key))
  return (
    <div>
      <div className="label mb-2 text-[11px]">{t('player.gameLogFor', { season: logSeasonLabel(q.data.season, q.data.level), level: q.data.level })}</div>
      <div className="hud hud-sm overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]" aria-label={t('player.gameLog')}>
          <thead>
            <tr className="label">
              <th className="py-2 pl-4 text-left font-medium">{t('player.date')}</th>
              <th className="px-2 py-2 text-left font-medium">{t('player.opp')}</th>
              <th className="px-2 py-2 text-left font-medium">{t('player.result')}</th>
              {defs.map((d) => (
                <th key={d.key} className="px-2 py-2 text-right font-medium">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.data.rows.map((r, i) => (
              <tr key={`${r.date}-${i}`} className="border-t border-line hover:bg-panel-2/60">
                <td className="t-mono py-1.5 pl-4 text-[12px] text-fg-2">
                  {r.gameId ? (
                    <Link to={`/game/${r.gameId}`} className="hover:text-acc">
                      {r.date.slice(5)}
                    </Link>
                  ) : (
                    r.date.slice(5)
                  )}
                </td>
                <td className="t-mono px-2 py-1.5 text-[12px] text-fg-2">
                  {r.home ? '' : '@ '}
                  {r.opponent}
                </td>
                <td className="max-w-[260px] truncate px-2 py-1.5 text-[12px] text-fg-3">{r.summary}</td>
                {defs.map((d) => (
                  <td key={d.key} className="t-mono px-2 py-1.5 text-right text-[12px] text-fg-2">
                    {formatStat(group, d.key, r.stats[d.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- awards

/** The big ones first (MVP, Cy Young, Rookie of the Year, titles), then the rest by season. */
const MAJOR = /\bMVP\b|Cy Young|Rookie of the Year|World Series Champion|Gold Glove|Silver Slugger|All-Star|Hank Aaron|Batting Champion|Triple Crown/i
const TOP = /\bMVP\b|Cy Young|Rookie of the Year|World Series Champion|Triple Crown/i
const weight = (name: string) => (TOP.test(name) ? 2 : MAJOR.test(name) ? 1 : 0)

function Awards({ awards }: { awards: PlayerPage['awards'] }) {
  const [all, setAll] = useState(false)
  const ranked = [...awards].sort((a, b) => weight(b.name) - weight(a.name) || b.season - a.season)
  const shown = all ? ranked : ranked.slice(0, 14)
  return (
    <section className="mt-10" aria-label={t('player.awards')}>
      <h2 className="label mb-2 text-[11px]">{t('player.awards')}</h2>
      <div className="flex flex-wrap gap-2">
        {shown.map((a) => (
          <span key={`${a.season}-${a.name}`} className={cx('inline-flex items-center gap-2 border px-2.5 py-1 text-[12px]', MAJOR.test(a.name) ? 'border-gold/40 bg-gold/5 text-fg' : 'border-line bg-panel/60 text-fg-2')}>
            <span className="t-mono text-[11px] text-gold">{a.season}</span>
            {a.name}
          </span>
        ))}
        {ranked.length > 14 && (
          <button type="button" onClick={() => setAll((v) => !v)} className="border border-dashed border-line px-2.5 py-1 t-cond text-[12px] text-fg-2 hover:border-acc hover:text-fg">
            {all ? t('player.fewerAwards') : t('player.allAwards', { n: ranked.length })}
          </button>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- header pieces

/** `6' 3" (191 cm) · 225 lb (102 kg)` */
function bodyText(player: Pick<PlayerPage, 'height' | 'weight'>): string {
  const cm = player.height ? heightCm(player.height) : undefined
  return [player.height ? `${player.height}${cm ? ` (${cm} cm)` : ''}` : '', player.weight ? `${player.weight} lb (${kg(player.weight)} kg)` : ''].filter(Boolean).join(' · ')
}

/** Cooperstown: a gold plaque above the name, seen at once. */
function HallOfFame({ year }: { year: number }) {
  return (
    <div className="mt-3 inline-flex items-stretch border border-gold" style={{ boxShadow: '0 0 24px color-mix(in srgb, var(--gold) 22%, transparent)' }}>
      <span className="flex items-center bg-gold px-2.5 text-[15px] text-black" aria-hidden>
        ★
      </span>
      <span className="flex items-center gap-3 px-3 py-1.5">
        <span className="t-cond text-[15px] tracking-[0.08em] text-gold">{t('player.hallOfFame').toUpperCase()}</span>
        <span className="label">{t('player.inducted', { year })}</span>
      </span>
    </div>
  )
}

/** A retired player's clubs, in order: logo, name, years. */
function CareerTeams({ teams }: { teams: CareerTeam[] }) {
  return (
    <div className="mt-3" aria-label={t('player.teams')}>
      <div className="label">{t('player.teams')}</div>
      <ul className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {teams.map((tm, i) => {
          const years = tm.from === tm.to ? String(tm.from) : `${tm.from}–${tm.to}`
          const body = (
            <>
              {tm.id && <TeamLogo team={{ id: tm.id, abbreviation: '', name: tm.name, league: tm.league ?? 'mlb', logoUrl: 'source' }} size={18} />}
              <span className="text-fg">{tm.name}</span>
              <span className="t-mono text-[11px] text-fg-3">({years})</span>
            </>
          )
          return (
            <li key={`${tm.id ?? tm.name}-${tm.from}-${i}`} className="text-[13.5px]">
              {tm.id && tm.league ? (
                <Link to={teamPath({ id: tm.id, league: tm.league }, tm.to)} className="flex items-center gap-1.5 hover:[&>span:nth-child(2)]:text-acc">
                  {body}
                </Link>
              ) : (
                <span className="flex items-center gap-1.5">{body}</span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- page

function PlayerView({ player }: { player: PlayerPage }) {
  const teams = useMemo(() => careerTeams(player), [player])
  // A retired player: no current team; his colours are those of the club he spent most seasons with.
  const main = player.currentTeam ? undefined : mainTeam(teams)
  const leagueId = player.currentTeam?.league ?? main?.league
  const league = leagueId ? getLeague(leagueId) : undefined
  const colour = useTeamColour(player.currentTeam?.id ?? main?.id ?? '', league?.accent ?? 'var(--volt)')
  // As text: dark team colours (navy, dark green) lightened until they read on the page.
  const textColour = useReadableColour(colour, 7)
  const groups = (['hitting', 'pitching'] as StatGroup[]).filter((g) => player[g].rows.length > 0)
  const ordered = groups.sort((a, b) => (a === player.primary ? -1 : b === player.primary ? 1 : 0))
  const [picked, setTab] = useState<Tab | null>(null)
  const tab: Tab = picked ?? ordered[0] ?? 'hitting'
  const [log, setLog] = useState<GameLogQuery | null>(null)
  const summaryGroup = player.primary
  const mlb = player[summaryGroup].totals.find((x) => x.label === 'MLB') ?? player[summaryGroup].totals[0]

  const openLog = (group: StatGroup) => (r: { season: number; level: string }) => {
    setLog({ playerId: player.id, group, season: r.season, level: r.level })
    setTab('gamelog')
  }

  return (
    <div>
      <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-10 max-[1180px]:gap-7 max-md:grid-cols-1 max-md:justify-items-center">
        <BaseballCard player={player} colour={colour} mainTeam={main} />
        <div className="min-w-0 pt-2 max-md:w-full">
          <div className="label flex flex-wrap items-center gap-2 text-[11px]">
            {league && <AccentText colour={league.accent}>{league.shortName}</AccentText>}
            <span>{player.positionName ?? player.position}</span>
            {player.number && <span>#{player.number}</span>}
            <span className={player.active ? 'text-win' : 'text-fg-3'}>{player.active ? t('player.active') : t('player.retired')}</span>
          </div>
          {player.hallOfFame && <HallOfFame year={player.hallOfFame} />}
          <h1 className="t-display mt-2 text-[64px] leading-[0.9] text-fg max-[1300px]:text-[50px] max-md:text-[36px]">{player.name}</h1>
          {player.nickname && <div className="mt-1 t-cond text-[15px] text-fg-2">{t('player.nickname', { nick: player.nickname })}</div>}
          {!player.currentTeam && teams.length > 0 && <CareerTeams teams={teams} />}
          {player.currentTeam && (
            <div className="mt-3 text-[14px] text-fg-2">
              {t('player.currentTeam')}:{' '}
              {league ? (
                <Link to={teamPath({ id: player.currentTeam.id, league: league.id })} className="text-fg hover:text-acc">
                  {player.currentTeam.name}
                </Link>
              ) : (
                <span className="text-fg">{player.currentTeam.name}</span>
              )}
            </div>
          )}

          {mlb && (
            <div className="mt-6 flex flex-wrap gap-3" aria-label={t('player.careerLine')}>
              {SUMMARY[summaryGroup].map((k) => (
                <div key={k} className="hud hud-sm min-w-[112px] px-4 py-2.5 max-md:min-w-0 max-md:flex-[1_1_40%] max-md:px-3">
                  <div className="label">
                    {statDefs(summaryGroup).find((d) => d.key === k)?.label} · {mlb.label}
                  </div>
                  <Led value={formatStat(summaryGroup, k, mlb.stats[k])} className="mt-1 block text-[30px] leading-none" style={{ color: textColour }} />
                </div>
              ))}
            </div>
          )}

          <dl className="mt-6 grid grid-cols-4 gap-x-6 gap-y-3 max-[1300px]:grid-cols-3 max-md:grid-cols-2">
            {player.birthDate && (
              <div className="col-span-2 min-w-0">
                <dt className="label">{t('player.born')}</dt>
                <dd className="mt-0.5 truncate text-[13.5px] text-fg" title={player.birthPlace}>
                  {player.birthDate}
                  {player.active ? ` (${age(player.birthDate)})` : ''}
                  {player.birthPlace && <span className="text-fg-2"> · {player.birthPlace}</span>}
                </dd>
              </div>
            )}
            {(player.bats || player.throws) && <Fact label={`${t('player.bats')} / ${t('player.throws')}`}>{`${player.bats ?? '-'} / ${player.throws ?? '-'}`}</Fact>}
            {(player.height || player.weight) && <Fact label={`${t('player.height')} / ${t('player.weight')}`}>{bodyText(player)}</Fact>}
            {player.mlbDebut && <Fact label={t('player.debut')}>{player.mlbDebut}</Fact>}
            {!player.active && player.lastPlayed && <Fact label={t('player.lastGame')}>{player.lastPlayed}</Fact>}
            {player.draft && (
              <div className="col-span-2 min-w-0">
                <dt className="label">{t('player.draft')}</dt>
                <dd className="mt-0.5 truncate text-[13.5px] text-fg" title={player.draft}>
                  {player.draft}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {player.links.map((l) => (
              <button
                key={l.url}
                type="button"
                onClick={() => void openExternal(l.url)}
                className="border border-line px-3 py-1.5 t-cond text-[12.5px] text-fg-2 transition-colors hover:border-acc hover:text-fg"
              >
                {l.label} ↗
              </button>
            ))}
          </div>
        </div>
      </div>

      {player.awards.length > 0 && <Awards awards={player.awards} />}

      <section className="relative mt-10">
        {player.pending && (
          <p role="status" className="label flex items-center gap-2 max-md:mb-3 md:absolute md:right-0 md:top-3">
            <span className="blip h-1.5 w-1.5 bg-acc" aria-hidden />
            {t('player.stillLoading', { parts: player.pending.map((p) => t(`player.part.${p}`)).join(', ') })}
          </p>
        )}
        {ordered.length === 0 ? (
          <Empty word={t('player.noStatsWord')}>{t('player.noStats')}</Empty>
        ) : (
          <>
            <Tabs<Tab>
              id="player"
              value={tab}
              onChange={setTab}
              accent={colour}
              tabs={[
                ...ordered.map((g) => ({ id: g as Tab, label: t(g === 'hitting' ? 'player.batting' : 'player.pitching') })),
                ...(defaultLog(player, ordered[0]!) ? [{ id: 'gamelog' as Tab, label: t('player.gameLog') }] : [])
              ]}
            />
            {tab === 'gamelog' ? (
              <GameLog query={log ?? defaultLog(player, ordered[0]!)} />
            ) : (
              <>
                <CareerTable career={player[tab]} group={tab} onRow={openLog(tab)} selected={log && log.group === tab ? `${log.season}|${log.level}` : undefined} />
                <p className="label mt-3 normal-case tracking-[0.04em]">{t('player.leagueNote')}</p>
                {player[tab].rows.some((r) => r.stats.opsPlus !== undefined || r.stats.eraPlus !== undefined) && (
                  <p className="label mt-1 normal-case tracking-[0.04em]">{t('player.plusNote')}</p>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}

/** Game logs come from the MLB Stats API (MLB, minors, winter leagues), not from npb.jp. */
const hasGameLog = (r: PlayerSeasonRow): boolean => r.level !== 'NPB'

/** The newest season row of the main group that has a game log: it opens there. */
function defaultLog(player: PlayerPage, group: StatGroup): GameLogQuery | null {
  const last = player[group].rows.filter(hasGameLog).at(-1)
  return last ? { playerId: player.id, group, season: last.season, level: last.level } : null
}

export function PlayerRoute() {
  const { playerId = '' } = useParams()
  const q = usePlayer(playerId)
  usePageTitle(q.data?.name)
  if (q.error) {
    return (
      <div className="mx-auto max-w-[900px] pt-8">
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </div>
    )
  }
  if (!q.data) {
    return (
      <div className="grid grid-cols-[300px_1fr] gap-10 max-md:grid-cols-1">
        <Skeleton className="h-[420px]" />
        <div className="space-y-4 pt-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-16 w-[520px] max-w-full" />
          <Skeleton className="h-24" />
        </div>
      </div>
    )
  }
  return (
    <WithTeamColours ids={q.data.currentTeam ? [q.data.currentTeam.id] : careerTeams(q.data).flatMap((x) => (x.id ? [x.id] : []))}>
      <PlayerView key={q.data.id} player={q.data} />
    </WithTeamColours>
  )
}
