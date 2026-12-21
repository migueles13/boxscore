/**
 * Tournament Mode (plan 4.9): which big event the site is about right now.
 *
 * - World Baseball Classic: top billing (its games first), from two weeks before the first
 *   game until the day after the final.
 * - World Series and Japan Series: exclusive. From the day the finalists are known (preview)
 *   until the day after the last game (the champion), the Home, the ticker and the news are
 *   only about them. When both run at once the World Series leads.
 * - LIDOM and LVBP finals: high billing (a hero on top), the other leagues stay.
 *
 * Everything comes from the leagues' own postseason data. `asOf` replays the past: games that
 * had not started by then are shown as scheduled, so a finished final can be watched again
 * as it stood on any day (how this is tested between seasons).
 */
import { LEAGUE_BY_ID, WBC, type LeagueId } from '@shared/leagues'
import { addDays, dateKeyInTz, diffDays } from '@shared/time'
import type { Game, PlayoffRound, PlayoffSeries, Playoffs, TournamentEvent, TournamentState } from '@shared/types'
import type { ProviderRegistry } from '../providers/registry'
import { buildRound } from '../providers/playoffs'
import { createLogger } from '../lib/log'

const log = createLogger('tournament')

interface FinalDef {
  league: LeagueId
  name: string
  theme: TournamentEvent['theme']
  level: TournamentEvent['level']
  /** Month-day window (inclusive) in which the final can be on: no requests outside it. */
  window: [string, string]
  /** The season a date belongs to (winter leagues: the year the season started). */
  season: (dateKey: string) => number
}

const year = (d: string) => Number(d.slice(0, 4))
const month = (d: string) => Number(d.slice(5, 7))
const winterSeason = (d: string) => (month(d) >= 7 ? year(d) : year(d) - 1)

export const FINALS: readonly FinalDef[] = [
  { league: 'mlb', name: 'World Series', theme: 'ws', level: 'exclusive', window: ['09-20', '11-20'], season: year },
  { league: 'npb', name: 'Japan Series', theme: 'js', level: 'exclusive', window: ['09-20', '11-30'], season: year },
  { league: 'lidom', name: 'LIDOM Final', theme: 'winter', level: 'high', window: ['12-10', '02-28'], season: winterSeason },
  { league: 'lvbp', name: 'LVBP Final', theme: 'winter', level: 'high', window: ['12-10', '02-28'], season: winterSeason }
]

/** WBC: the edition years of the registry plus the next one announced. */
const WBC_WINDOW: [string, string] = ['02-01', '04-10']
const WBC_LEAD_DAYS = 14

function inWindow(dateKey: string, [from, to]: [string, string]): boolean {
  const md = dateKey.slice(5)
  return from <= to ? md >= from && md <= to : md >= from || md <= to
}

// ---------------------------------------------------------------- replay ("as of")

/** The game as it stood at `asOf`: not started yet -> scheduled, no score. */
export function rewindGame(g: Game, asOf: Date): Game {
  if (Date.parse(g.startTime) <= asOf.getTime()) return g
  if (g.status === 'scheduled' || g.status === 'pregame') return g
  return {
    ...g,
    status: 'scheduled',
    statusDetail: 'Scheduled',
    away: { team: g.away.team, score: null, ...(g.away.record ? { record: g.away.record } : {}) },
    home: { team: g.home.team, score: null, ...(g.home.record ? { record: g.home.record } : {}) },
    inning: null,
    situation: null,
    linescore: null,
    decisions: null
  }
}

const roundGames = (r: PlayoffRound): Game[] => (r.kind === 'roundRobin' ? (r.games ?? []) : r.series.flatMap((s) => s.games))
const started = (g: Game, asOf: Date) => Date.parse(g.startTime) <= asOf.getTime()

/**
 * The bracket as it stood at `asOf`: series rebuilt from the games already played. A round is
 * only shown once it has started or the round before it is over (its teams are known).
 */
export function rewindPlayoffs(p: Playoffs, asOf: Date): Playoffs {
  const rounds: PlayoffRound[] = []
  for (const r of p.rounds) {
    const games = roundGames(r)
    const anyStarted = games.some((g) => started(g, asOf))
    const prev = rounds.at(-1)
    const prevDone = !prev || (prev.kind === 'series' ? prev.series.every((s) => s.status === 'complete') : roundGames(prev).every((g) => started(g, asOf)))
    if (!anyStarted && !prevDone) break
    const rebuilt = buildRound({ id: r.id, name: r.name, games: games.map((g) => rewindGame(g, asOf)), roundRobin: r.kind === 'roundRobin' }, asOf)
    // Keep the source's series names (buildRound takes the first game's label).
    rounds.push({ ...rebuilt, series: rebuilt.series.map((s, i) => ({ ...s, name: r.series.find((o) => o.id === s.id)?.name ?? r.series[i]?.name ?? s.name })) })
  }
  const last = rounds.at(-1)
  const finalSeries = last && last.kind === 'series' && last.series.length === 1 ? last.series[0] : undefined
  const champion = finalSeries?.teams.find((t) => t.isWinner)?.team
  return { ...p, rounds, ...(champion ? { champion } : { champion: undefined }), updatedAt: asOf.toISOString() }
}

// ---------------------------------------------------------------- finals

/** The last round when it is one series (World Series, Japan Series, a winter final). */
export function finalSeriesOf(p: Playoffs | null): PlayoffSeries | null {
  const last = p?.rounds.at(-1)
  if (!last || last.kind !== 'series' || last.series.length !== 1) return null
  const s = last.series[0]!
  return s.games.length ? s : null
}

const firstGameDate = (s: PlayoffSeries) => s.games[0]!.officialDate
const lastGameDate = (s: PlayoffSeries) => s.games.at(-1)!.officialDate

/** The next game to watch: the live one, else the next not started. */
export function nextGameOf(games: Game[], asOf: Date): Game | undefined {
  return games.find((g) => g.status === 'live') ?? games.filter((g) => !started(g, asOf) && g.status !== 'cancelled' && g.status !== 'postponed').sort((a, b) => a.startTime.localeCompare(b.startTime))[0]
}

/** A final as an event, or null when it is not on at `asOf` (dateKey = Lisbon day of `asOf`). */
export function finalEvent(def: FinalDef, season: number, playoffs: Playoffs, asOf: Date): TournamentEvent | null {
  const series = finalSeriesOf(playoffs)
  if (!series) return null
  const today = dateKeyInTz(asOf)
  const start = firstGameDate(series)
  const end = addDays(lastGameDate(series), 1)
  const complete = series.status === 'complete'
  // Over: shown until the day after the last game.
  if (complete && today > end) return null
  // Not on yet: the finalists are known (the series exists), at most 10 days ahead.
  if (diffDays(today, start) > 10) return null
  const champion = series.teams.find((t) => t.isWinner)?.team
  const anyStarted = series.games.some((g) => started(g, asOf))
  const next = complete ? undefined : nextGameOf(series.games, asOf)
  return {
    id: `${def.league}-${season}-final`,
    league: def.league,
    kind: 'final',
    name: def.name,
    theme: def.theme,
    level: def.level,
    stage: complete ? 'champion' : anyStarted ? 'live' : 'preview',
    season,
    start,
    end,
    series,
    games: series.games,
    ...(next ? { nextGame: next } : {}),
    ...(champion ? { champion } : {}),
    playoffs
  }
}

// ---------------------------------------------------------------- WBC

export function wbcStageLabel(playoffs: Playoffs | null, first: string, today: string, asOf: Date): string {
  if (today < first) return 'Coming up'
  const startedRounds = (playoffs?.rounds ?? []).filter((r) => roundGames(r).some((g) => started(g, asOf)))
  const round = startedRounds.at(-1)
  return round ? round.name : 'Pool play'
}

/** The WBC as an event (asOf inside [first game - 14 days, final + 1 day]). */
export function wbcEvent(
  season: number,
  days: string[],
  playoffs: Playoffs | null,
  nearGames: Game[],
  asOf: Date
): TournamentEvent | null {
  if (!days.length) return null
  const today = dateKeyInTz(asOf)
  const first = days[0]!
  const last = days.at(-1)!
  if (today < addDays(first, -WBC_LEAD_DAYS) || today > addDays(last, 1)) return null
  const finalS = finalSeriesOf(playoffs)
  const champion = finalS?.status === 'complete' ? finalS.teams.find((t) => t.isWinner)?.team : undefined
  const knockout = (playoffs?.rounds ?? []).flatMap(roundGames)
  const all = [...nearGames, ...knockout.filter((g) => !nearGames.some((n) => n.id === g.id))].sort((a, b) => a.startTime.localeCompare(b.startTime))
  const next = champion ? undefined : nextGameOf(all, asOf)
  return {
    id: `wbc-${season}`,
    league: 'wbc',
    kind: 'wbc',
    name: 'World Baseball Classic',
    theme: 'wbc',
    level: 'top',
    // Exhibitions against MLB clubs are on the calendar too: the tournament starts with its first game.
    stage: champion ? 'champion' : all.some((g) => started(g, asOf)) ? 'live' : 'preview',
    stageLabel: all.some((g) => started(g, asOf)) ? wbcStageLabel(playoffs, first, today, asOf) : 'Coming up',
    season,
    start: first,
    end: addDays(last, 1),
    games: all.filter((g) => g.officialDate === (next?.officialDate ?? today)),
    ...(next ? { nextGame: next } : {}),
    ...(champion ? { champion } : {}),
    ...(playoffs ? { playoffs } : {})
  }
}

// ---------------------------------------------------------------- the state

const ORDER: Record<TournamentEvent['level'], number> = { top: 0, exclusive: 1, high: 2 }
const LEAGUE_RANK: LeagueId[] = ['wbc', 'mlb', 'npb', 'lidom', 'lvbp']

export function combine(events: TournamentEvent[], asOf: Date, replay: boolean): TournamentState {
  const sorted = [...events].sort((a, b) => ORDER[a.level] - ORDER[b.level] || LEAGUE_RANK.indexOf(a.league) - LEAGUE_RANK.indexOf(b.league))
  // The WBC outranks everything (never exclusive itself); otherwise a World Series or Japan Series is.
  const exclusive = !sorted.some((e) => e.kind === 'wbc') && sorted.some((e) => e.level === 'exclusive')
  return {
    asOf: asOf.toISOString(),
    replay,
    exclusive,
    exclusiveLeagues: exclusive ? sorted.filter((e) => e.level === 'exclusive').map((e) => e.league) : [],
    events: exclusive ? sorted.filter((e) => e.level === 'exclusive') : sorted
  }
}

function wbcYears(): number[] {
  const editions = LEAGUE_BY_ID.wbc?.seasons.editions ?? []
  return [...new Set([...editions, WBC.nextEditionYear])]
}

/** Every event on at `asOf` (now by default). Failing sources are left out, never thrown. */
export async function getTournamentState(registry: ProviderRegistry, asOf?: Date, realNow: Date = new Date()): Promise<TournamentState> {
  const at = asOf ?? realNow
  const replay = !!asOf && asOf.getTime() < realNow.getTime() - 60_000
  const today = dateKeyInTz(at)
  const jobs: Promise<TournamentEvent | null>[] = []

  for (const def of FINALS) {
    if (!inWindow(today, def.window) || !registry.has(def.league)) continue
    const season = def.season(today)
    jobs.push(
      registry
        .get(def.league)!
        .getPlayoffs(season)
        .then((p) => (p ? finalEvent(def, season, replay ? rewindPlayoffs(p, at) : p, at) : null))
        .catch((err) => {
          log.warn(`${def.league} final`, err instanceof Error ? err.message : err)
          return null
        })
    )
  }

  const y = year(today)
  if (inWindow(today, WBC_WINDOW) && wbcYears().includes(y) && registry.has('wbc')) {
    const wbc = registry.get('wbc')!
    jobs.push(
      (async () => {
        const cal = await wbc.getCalendar(y)
        const days = cal.days.filter((d) => d.games > 0).map((d) => d.date)
        if (!days.length) return null
        if (today < addDays(days[0]!, -WBC_LEAD_DAYS) || today > addDays(days.at(-1)!, 1)) return null
        const [rawPlayoffs, ...near] = await Promise.all([
          wbc.getPlayoffs(y).catch(() => null),
          // Yesterday's and the next days' games (before the start: the opening days').
          ...[...new Set([-1, 0, 1, 2].map((d) => addDays(today < days[0]! ? days[0]! : today, d)))].map((d) => wbc.getSchedule(d).catch(() => [] as Game[]))
        ])
        const playoffs = rawPlayoffs && replay ? rewindPlayoffs(rawPlayoffs, at) : rawPlayoffs
        const nearGames = near.flat().map((g) => (replay ? rewindGame(g, at) : g))
        return wbcEvent(y, days, playoffs, nearGames, at)
      })().catch((err) => {
        log.warn('wbc', err instanceof Error ? err.message : err)
        return null
      })
    )
  }

  const events = (await Promise.all(jobs)).filter((e): e is TournamentEvent => e !== null)
  return combine(events, at, replay)
}

