import { Link, useSearchParams } from 'react-router'
import { m } from 'framer-motion'
import { MAIN_LEAGUES as LEAGUES, getLeague } from '@shared/leagues'
import type { Game, TournamentEvent } from '@shared/types'
import { dateKeyInTz, diffDays, formatDateLabel, formatMonthDay, todayGameDate, zonedParts } from '@shared/time'
import { t } from '@/i18n'
import { useLeagueStatuses, usePrefs, useScheduleDay } from '@/lib/queries'
import { describeStatus, isActivePhase } from '@/lib/leagueStatus'
import { isUnderway, statusLabel } from '@/lib/gameFormat'
import { useNow } from '@/lib/useNow'
import { usePageTitle } from '@/lib/usePageTitle'
import { Flag } from '@/components/Flag'
import { PhaseChip } from '@/components/PhaseChip'
import { ScoreTile, GameTypeTag } from '@/components/ScoreTile'
import { TeamLogo } from '@/components/TeamLogo'
import { WithTeamColours } from '@/components/TeamColours'
import { ReplayBanner, TournamentHero } from '@/components/Tournament'
import { Bracket } from '@/components/Bracket'
import { setShowOthers, useTournamentView } from '@/lib/tournament'
import { AccentText, EASE, Empty, ErrorBox, SectionTitle, Skeleton, Stagger, StaggerItem, cx, useTeamColour } from '@/components/ui'

const LEAGUE_ORDER = new Map<string, number>([['wbc', -1], ...LEAGUES.map((l, i) => [l.id, i] as [string, number])])

/** The game at the top: a live one first (by league priority), else the next, else the last. */
function pickFeatured(games: Game[]): Game | undefined {
  const byPriority = [...games].sort((a, b) => (LEAGUE_ORDER.get(a.league) ?? 99) - (LEAGUE_ORDER.get(b.league) ?? 99))
  return (
    byPriority.find((g) => g.status === 'live') ??
    byPriority.filter((g) => g.status === 'scheduled' || g.status === 'pregame').sort((a, b) => a.startTime.localeCompare(b.startTime))[0] ??
    byPriority.filter((g) => g.status === 'final').sort((a, b) => b.startTime.localeCompare(a.startTime))[0]
  )
}

function FeaturedGame({ game }: { game: Game }) {
  const league = getLeague(game.league)
  const accent = league?.accent ?? '#888'
  const away = useTeamColour(game.away.team.id, accent)
  const home = useTeamColour(game.home.team.id, accent)
  const live = game.status === 'live'
  const side = (k: 'away' | 'home') => {
    const s = game[k]
    const dim = game.status === 'final' && !s.isWinner
    return (
      <div className={cx('flex min-w-0 items-center gap-4 max-md:flex-col max-md:gap-2 max-md:text-center', k === 'home' && 'flex-row-reverse text-right max-md:flex-col max-md:text-center')}>
        <TeamLogo team={s.team} size={64} className="max-md:h-10! max-md:w-10!" />
        <div className="min-w-0">
          <div className={cx('t-cond truncate text-[clamp(22px,2.3vw,36px)] leading-none max-md:text-[16px]', dim ? 'text-fg-3' : 'text-fg')}>{s.team.shortName}</div>
          {s.record && <div className="t-mono text-[11px] text-fg-3">{`${s.record.wins}-${s.record.losses}`}</div>}
        </div>
      </div>
    )
  }
  return (
    <Link to={`/game/${game.id}`} className={cx('hud hud-lg hud-hover group relative block overflow-hidden', live && 'hud-live')}>
      <div className="pointer-events-none absolute inset-0 opacity-25 transition-opacity group-hover:opacity-35" style={{ background: `linear-gradient(105deg, ${away} 0%, transparent 45%, transparent 55%, ${home} 100%)` }} />
      <div className="relative flex items-center justify-between border-b border-line px-6 py-2.5 max-md:px-4">
        <span className="label text-acc">{t('home.featured')}</span>
        <span className="flex items-center gap-3">
          <GameTypeTag game={game} />
          <AccentText colour={accent} className="t-mono text-[11px] tracking-[0.12em]">
            {league?.shortName.toUpperCase()}
          </AccentText>
        </span>
      </div>
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 px-7 py-9 max-md:gap-2 max-md:px-3 max-md:py-5">
        {side('away')}
        <div className="flex flex-col items-center gap-1.5">
          {isUnderway(game) ? (
            <div className="t-mono text-[54px] font-bold leading-none text-fg max-md:text-[34px]">
              {game.away.score}
              <span className="mx-2 text-fg-3">:</span>
              {game.home.score}
            </div>
          ) : (
            <div className="t-mono text-[44px] font-bold leading-none text-fg max-md:text-[28px]">{statusLabel(game)}</div>
          )}
          <span className={cx('t-mono text-[11px] tracking-[0.12em]', live ? 'text-live' : 'text-fg-2')}>
            {live && <span className="blip mr-1.5 inline-block h-1.5 w-1.5 bg-live align-middle" />}
            {isUnderway(game) ? statusLabel(game).toUpperCase() : t('home.firstPitchLisbon')}
          </span>
        </div>
        {side('home')}
      </div>
    </Link>
  )
}

/** Today's games on a Lisbon clock axis, 12:00 to 08:00 next morning. */
function Timeline({ games, gameDate, now }: { games: Game[]; gameDate: string; now: Date }) {
  const START = 12
  const SPAN = 20
  const pos = (instant: Date | string) => {
    const p = zonedParts(instant)
    const h = diffDays(gameDate, dateKeyInTz(instant)) * 24 + p.hour + p.minute / 60 - START
    return Math.min(1, Math.max(0, h / SPAN))
  }
  const slots = games.filter((g) => !g.startTimeTbd)
  const nowPos = (() => {
    const p = zonedParts(now)
    const h = diffDays(gameDate, dateKeyInTz(now)) * 24 + p.hour + p.minute / 60 - START
    return h >= 0 && h <= SPAN ? h / SPAN : null
  })()
  // Greedy lanes so labels never overlap (a label takes ~7% of the axis).
  const placed = slots
    .map((g) => ({ g, x: pos(g.startTime) }))
    .sort((a, b) => a.x - b.x)
    .reduce<{ g: Game; x: number; lane: number }[]>((acc, cur) => {
      const ends: number[] = []
      for (const p of acc) ends[p.lane] = Math.max(ends[p.lane] ?? -1, p.x + 0.066)
      let lane = ends.findIndex((e) => e === undefined || e <= cur.x)
      if (lane === -1) lane = ends.length
      acc.push({ ...cur, lane })
      return acc
    }, [])
  const laneCount = Math.max(3, ...placed.map((p) => p.lane + 1))
  return (
    <div className="hud relative px-6 pb-4 pt-12">
      <div className="relative" style={{ height: `${laneCount * 25 + 8}px` }}>
        {Array.from({ length: SPAN / 2 + 1 }, (_, i) => {
          const h = (START + i * 2) % 24
          return (
            <div key={i} className="absolute bottom-0 top-0" style={{ left: `${((i * 2) / SPAN) * 100}%` }}>
              <div className="absolute bottom-0 top-0 w-px bg-line" />
              <span className="absolute -top-7 -translate-x-1/2 t-mono text-[11px] text-fg-3">{String(h).padStart(2, '0')}</span>
            </div>
          )
        })}
        {nowPos !== null && (
          <div className="absolute bottom-0 top-[-14px] z-10 w-px bg-volt" style={{ left: `${nowPos * 100}%` }}>
            <span className="absolute -top-[14px] -translate-x-1/2 bg-volt px-1 t-mono text-[11px] font-bold text-volt-ink">{t('home.now')}</span>
          </div>
        )}
        {placed.map(({ g, x, lane }) => {
          const league = getLeague(g.league)
          return (
            <Link
              key={g.id}
              to={`/game/${g.id}`}
              title={`${g.away.team.name} @ ${g.home.team.name} · ${statusLabel(g)}`}
              className="absolute flex -translate-x-px items-center gap-1.5 border-l-2 bg-panel-2 py-[2px] pl-1.5 pr-2 transition-colors hover:bg-panel-3"
              style={{ left: `${x * 100}%`, bottom: `${4 + lane * 25}px`, borderColor: g.status === 'live' ? 'var(--live)' : league?.accent }}
            >
              <span className="t-cond text-[11.5px] text-fg">
                {g.away.team.abbreviation}
                <span className="text-fg-3">·</span>
                {g.home.team.abbreviation}
              </span>
              {isUnderway(g) && <span className={cx('t-mono text-[11px]', g.status === 'live' ? 'text-live' : 'text-fg-3')}>{`${g.away.score}-${g.home.score}`}</span>}
            </Link>
          )
        })}
      </div>
      <div className="mt-3 flex justify-between label">
        <span>{formatDateLabel(gameDate)}</span>
        <span>{t('home.timelineHint')}</span>
      </div>
    </div>
  )
}

const BRACKET_ACCENT: Record<TournamentEvent['theme'], string> = { ws: '#d9b44a', js: '#e60033', wbc: '#ffc20e', winter: '#f0a23a' }

/** The heroes of the events on (the second final of an exclusive pair is compact). */
function Heroes({ events, asOf, exclusive }: { events: TournamentEvent[]; asOf?: string; exclusive?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      {events.map((e, i) => (
        <TournamentHero key={e.id} event={e} asOf={asOf} compact={exclusive && i > 0} />
      ))}
    </div>
  )
}

/** The road to each final (its playoffs bracket). */
function Roads({ events, first }: { events: TournamentEvent[]; first: number }) {
  const withBracket = events.filter((e) => e.playoffs && e.playoffs.rounds.length > 1)
  return (
    <>
      {withBracket.map((e, i) => (
        <section key={e.id}>
          <SectionTitle className="mt-14">
            {t('tournament.road', { name: e.name })}
          </SectionTitle>
          <Bracket playoffs={e.playoffs!} accent={BRACKET_ACCENT[e.theme]} />
        </section>
      ))}
    </>
  )
}

/**
 * World Series / Japan Series: the Home is only about the final(s), from the day the finalists
 * are known to the day after the last game (plan 4.9). "Show other leagues" switches it off.
 */
function ExclusiveHome({ events, asOf, replay, viewKey }: { events: TournamentEvent[]; asOf?: string; replay: boolean; viewKey: string }) {
  const names = events.map((e) => e.name).join(' and ')
  return (
    <WithTeamColours ids={events.flatMap((e) => e.series?.teams.map((x) => x.team.id) ?? [])}>
      {replay && asOf && <ReplayBanner asOf={asOf} />}
      <section>
        <div className="label mb-4 flex items-center justify-between gap-3">
          <span className="flex items-center gap-3">
            {t('tournament.kicker')}
          </span>
          {!replay && (
            <button type="button" onClick={() => setShowOthers(viewKey, true)} className="label border border-line px-3 py-1.5 hover:border-line-strong hover:text-fg">
              {t('tournament.showOthers')}
            </button>
          )}
        </div>
        <p className="mb-6 text-[14px] text-fg-2">{t(events.length > 1 ? 'tournament.onlyFinals' : 'tournament.onlyFinal', { names })}</p>
        <Heroes events={events} asOf={asOf} exclusive />
      </section>
      <Roads events={events} first={1} />
    </WithTeamColours>
  )
}

export function HomeRoute() {
  usePageTitle()
  const [params] = useSearchParams()
  const asOf = params.get('asOf') ?? undefined
  const tour = useTournamentView(asOf)
  const events = tour.state?.events ?? []
  const replay = !!tour.state?.replay
  if (tour.exclusive && events.length) return <ExclusiveHome events={events} asOf={asOf} replay={replay} viewKey={tour.key} />
  if (replay && asOf) {
    return (
      <WithTeamColours ids={events.flatMap((e) => e.series?.teams.map((x) => x.team.id) ?? [])}>
        <ReplayBanner asOf={asOf} />
        {events.length ? <Heroes events={events} asOf={asOf} /> : <Empty word={t('home.restDay')}>{t('tournament.nothing')}</Empty>}
        <Roads events={events} first={1} />
      </WithTeamColours>
    )
  }
  return <TodayHome events={events} othersShown={tour.othersShown} viewKey={tour.key} />
}

function TodayHome({ events, othersShown, viewKey }: { events: TournamentEvent[]; othersShown: boolean; viewKey: string }) {
  const now = useNow(60_000)
  const { data: prefs } = usePrefs()
  const statuses = useLeagueStatuses()
  const gameDate = todayGameDate(now, prefs?.dayRolloverHour ?? 6)
  const today = dateKeyInTz(now)

  const byLeague = new Map(statuses.data?.map((s) => [s.league, s]))
  const inSeason = statuses.data?.filter((s) => isActivePhase(s) && LEAGUES.find((l) => l.id === s.league)?.available) ?? []
  const mlb = byLeague.get('mlb')
  const schedule = useScheduleDay(gameDate)
  const games = schedule.data?.games ?? []
  const pending = schedule.data?.pending
  // No games yet is not "no games" while some leagues are still answering.
  const ready = !!schedule.data && !(games.length === 0 && pending)
  const liveCount = games.filter((g) => g.status === 'live').length
  const featured = pickFeatured(games)
  // The WBC goes ahead of every league while it is being played.
  const byLeagueGames = [getLeague('wbc')!, ...LEAGUES].map((l) => ({ league: l, games: games.filter((g: Game) => g.league === l.id) })).filter((x) => x.games.length > 0)
  const [weekday, monthDay] = formatDateLabel(gameDate).split(', ')

  const stats: [string, string | number, boolean?][] = [
    [t('home.statLeagues'), statuses.data ? inSeason.length : '··'],
    [t('home.statGames'), ready ? games.length : '··'],
    [t('home.statLive'), ready ? liveCount : '··', liveCount > 0]
  ]

  return (
    <WithTeamColours ids={games.flatMap((g) => [g.away.team.id, g.home.team.id])}>
      {events.length > 0 && (
        <section className="mb-12">
          {othersShown && (
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setShowOthers(viewKey, false)} className="label border border-line px-3 py-1.5 hover:border-line-strong hover:text-fg">
                {events.length > 1 ? t('tournament.finalsOnly') : t('tournament.finalOnly', { name: events[0]!.name })}
              </button>
            </div>
          )}
          <Heroes events={events} />
        </section>
      )}
      <section>
        <div className="label mb-4 flex items-center gap-3">
          {t('home.kicker')}
        </div>
        <m.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
          className="t-display whitespace-nowrap text-[clamp(56px,7.4vw,118px)] text-fg max-md:text-[40px]"
        >
          {weekday} <span className="text-transparent [-webkit-text-stroke:1.5px_var(--fg)]">{monthDay}</span>
        </m.h1>
        <div className="mt-8 grid grid-cols-1 items-stretch gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
          <div className="flex flex-col justify-between border-y border-line max-md:order-last max-md:grid max-md:grid-cols-3 max-md:gap-x-4">
            {stats.map(([label, value, hot]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-b-0 max-md:flex-col-reverse max-md:justify-end max-md:gap-1.5 max-md:border-b-0">
                <div className="label">{label}</div>
                <div className={cx('t-mono text-[30px] font-bold leading-none', hot ? 'text-live' : 'text-fg')}>{value}</div>
              </div>
            ))}
            {mlb?.phase === 'offseason' && mlb.nextSeasonStart && (
              <div className="label border-t border-line py-2.5 text-acc max-md:col-span-3">{t('home.nextMlb', { date: formatMonthDay(mlb.nextSeasonStart) })}</div>
            )}
          </div>
          <div>
            {ready ? featured ? <FeaturedGame game={featured} /> : <Empty word={t('home.restDay')}>{t('scores.nothingToday')}</Empty> : <Skeleton className="h-[200px]" />}
          </div>
        </div>
      </section>

      {/* On a phone the games come before the clock. */}
      <div className="max-md:flex max-md:flex-col">
      {games.length > 0 && (
        <div className="max-md:order-last">
          <SectionTitle className="mt-14 first:mt-14 max-md:mt-10 max-md:first:mt-10">
            {t('home.timeline')}
          </SectionTitle>
          <Timeline games={games} gameDate={gameDate} now={now} />
        </div>
      )}

      <div>
      <SectionTitle className="mt-12 first:mt-12 max-md:mt-8 max-md:first:mt-8" right={<span className="label max-md:hidden">{t('scores.todaysGamesHint')}</span>}>
        {t('scores.todaysGames')}
      </SectionTitle>
      {schedule.error ? (
        <ErrorBox error={schedule.error} onRetry={() => schedule.refetch()} />
      ) : !ready ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[124px]" />
          ))}
        </div>
      ) : byLeagueGames.length === 0 ? (
        <Empty word={t('home.restDay')}>{t('scores.nothingToday')}</Empty>
      ) : (
        <div className="flex flex-col gap-8">
          {byLeagueGames.map(({ league, games: lg }) => (
            <section key={league.id}>
              <Link to={`/league/${league.id}`} className="group mb-3 flex w-fit items-center gap-3">
                <span className="h-4 w-[3px]" style={{ background: league.accent }} />
                <Flag country={league.country} />
                <span className="t-cond text-[18px] text-fg">{league.shortName}</span>
                <span className="label">{league.name}</span>
                <span className="label text-acc opacity-0 transition-opacity group-hover:opacity-100">→</span>
              </Link>
              <Stagger className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
                {lg.map((g) => (
                  <StaggerItem key={g.id}>
                    <ScoreTile game={g} />
                  </StaggerItem>
                ))}
              </Stagger>
            </section>
          ))}
          {pending && <p className="label" role="status">{t('scores.stillLoading', { leagues: pending.map((l) => getLeague(l)?.shortName ?? l).join(', ') })}</p>}
          {schedule.data!.errors.length > 0 && (
            <p className="label">{t('scores.partial', { leagues: schedule.data!.errors.map((e) => e.league.toUpperCase()).join(', ') })}</p>
          )}
        </div>
      )}
      </div>
      </div>

      <SectionTitle className="mt-14" right={<span className="label">{t('home.aroundTheLeaguesHint')}</span>}>
        {t('home.aroundTheLeagues')}
      </SectionTitle>
      {statuses.error ? (
        <ErrorBox error={statuses.error} onRetry={() => statuses.refetch()} />
      ) : (
        <Stagger className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {LEAGUES.map((league, i) => {
            const s = byLeague.get(league.id)
            const card = (
              <div className={cx('hud hud-sm relative h-full overflow-hidden px-5 pb-4 pt-4', league.available ? 'hud-hover' : 'opacity-55')}>
                <div className="pointer-events-none absolute -right-14 -top-16 h-40 w-40 opacity-[0.2]" style={{ background: `radial-gradient(closest-side, ${league.accent}, transparent)` }} />
                <div className="flex items-center justify-between">
                  <div className="t-display text-[26px] text-fg">{league.shortName}</div>
                  <Flag country={league.country} />
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-fg-3">{league.name}</div>
                <div className="mt-4 border-t border-line pt-3">
                  {!league.available ? <span className="label">{t('nav.comingSoon')}</span> : s ? <PhaseChip phase={s.phase} /> : <Skeleton className="h-3 w-20" />}
                  <div className="mt-1 text-[12.5px] text-fg-2">{!league.available ? t('status.notConnected') : s ? describeStatus(s, today) : ' '}</div>
                </div>
              </div>
            )
            return (
              <StaggerItem key={league.id}>
                {league.available ? (
                  <Link to={`/league/${league.id}`} className="block h-full">
                    {card}
                  </Link>
                ) : (
                  card
                )}
              </StaggerItem>
            )
          })}
        </Stagger>
      )}
    </WithTeamColours>
  )
}
