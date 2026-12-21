/**
 * CubaProvider: the Cuban Serie Nacional through beisbolencuba.com (HTML pages; robots.txt
 * allows everything). Seasons since 2009-10: calendar per stage, box scores, standings,
 * playoffs and player stats. No live data (the site updates after each game).
 * Requests go one at a time with a pause between them, and everything is cached.
 */
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { addDays, dateKeyInTz, zonedParts } from '@shared/time'
import { deriveRates, parseInnings, qualifierText, qualifies } from '@shared/stats'
import type {
  BatterLine,
  Boxscore,
  Game,
  GameDetail,
  GameMedia,
  GameStatus,
  LeagueCalendar,
  LeagueHistory,
  LeagueSeasons,
  LeagueStats,
  LineScore,
  LiveState,
  PitcherLine,
  Playoffs,
  StatGroup,
  StatLine,
  StatRow,
  Standings,
  StandingsGroup,
  TeamBoxscore,
  TeamPage,
  TeamRef,
  TeamSeasonRecord,
  TeamTitle
} from '@shared/types'
import type { LeagueProvider } from '../types'
import type { TtlCache } from '../../lib/cache'
import { fetchText } from '../../lib/http'
import { NotFoundError } from '../../lib/errors'
import { buildPlayoffs, type PlayoffStage } from '../playoffs'
import { youtubeSearchLink } from '../media'
import { mapCalendarFromGames } from '../calendar'
import { formatGb, gamesBehind, sortGames } from '../mlbStats/mappers'
import { buildTeamHistory, buildTeamPage, type TeamPageSource } from '../teamPage'
import { historyFromSeasons, titlesForTeam } from '../history'
import {
  CUBA_BASE,
  parseGamePage,
  parseSeasonList,
  parseStageGames,
  parseStages,
  parseStandings,
  parseStatList,
  type CubaBatter,
  type CubaGamePage,
  type CubaPitcher,
  type CubaRawGame,
  type CubaSeasonRef,
  type CubaStage,
  type CubaStandingGroup,
  type CubaStatLine
} from './parse'
import { cubaTeam, slugOfTeamId } from './teams'

export const HAVANA = 'America/Havana'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const TTL = {
  seasons: DAY,
  stagesCurrent: 6 * HOUR,
  active: 3 * MIN,
  current: 15 * MIN,
  past: 30 * DAY,
  gameLive: 3 * MIN,
  stats: 3 * HOUR,
  standings: 15 * MIN
}

type Fetcher = (url: string) => Promise<{ status: number; text: string }>

/** One request at a time, with a pause between them. */
let queue: Promise<unknown> = Promise.resolve()
const GAP_MS = 600
function politeFetch(url: string): Promise<{ status: number; text: string }> {
  const run = queue.then(async () => {
    try {
      const res = await fetchText(url, {
        accept: 'text/html',
        timeoutMs: 20_000
      })
      return { status: res.status, text: res.text }
    } finally {
      await new Promise((r) => setTimeout(r, GAP_MS))
    }
  })
  queue = run.catch(() => undefined)
  return run
}

/** Local Cuban time -> ISO instant (Cuba switches to daylight time in March-November). */
export function havanaInstant(date: string, time?: string): { iso: string; tbd: boolean } {
  const m = time ? /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(time.trim()) : null
  let h = m ? Number(m[1]) % 12 : 19
  if (m && m[3]!.toUpperCase() === 'P') h += 12
  const min = m ? Number(m[2]) : 0
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number]
  const wanted = Date.UTC(y, mo - 1, d, h, min)
  let guess = wanted + 5 * HOUR
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(guess, HAVANA)
    guess += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  }
  return { iso: new Date(guess).toISOString(), tbd: !m }
}

/** "Grupo Occidental" -> "Western Group". */
export function groupName(name: string | null, fallback: string): string {
  if (!name) return fallback
  const m = /^(Grupo|Zona)\s+(.+)$/i.exec(name)
  if (!m) return name
  const words: Record<string, string> = {
    occidental: 'Western',
    oriental: 'Eastern',
    central: 'Central',
    centro: 'Central'
  }
  const what = m[1]!.toLowerCase() === 'zona' ? 'Zone' : 'Group'
  const w = words[m[2]!.toLowerCase()]
  return w ? `${w} ${what}` : `${what} ${m[2]}`
}

export class CubaProvider implements LeagueProvider {
  readonly id
  readonly capabilities = {
    liveBases: false,
    pitchByPitch: false,
    boxscore: true,
    linescore: true
  }

  constructor(
    private readonly league: LeagueDef,
    private readonly cache: TtlCache,
    private readonly now: () => Date = () => new Date(),
    private readonly fetcher: Fetcher = politeFetch
  ) {
    this.id = league.id
  }

  ownsGame(gameId: string): boolean {
    return /^cuba-\d{4}-\d+$/.test(gameId)
  }

  private today(): string {
    return dateKeyInTz(this.now(), HAVANA)
  }

  private async page<T>(path: string, ttl: number | ((v: T) => number), parse: (html: string) => T): Promise<T> {
    const url = `${CUBA_BASE}${path}`
    return this.cache.get<T>(
      `cuba:${url}`,
      ttl,
      async () => {
        const res = await this.fetcher(url)
        if (res.status === 404) return parse('')
        if (res.status >= 400) throw new Error(`HTTP ${res.status} for ${url}`)
        return parse(res.text)
      },
      { persist: true }
    )
  }

  // ------------------------------------------------------------ seasons and stages

  private async seasonRefs(): Promise<CubaSeasonRef[]> {
    return this.page('/series', TTL.seasons, parseSeasonList)
  }

  private async seasonRef(season: number): Promise<CubaSeasonRef | null> {
    return (await this.seasonRefs()).find((s) => s.season === season) ?? null
  }

  private async currentSeason(): Promise<number> {
    const refs = await this.seasonRefs()
    if (!refs.length) throw new Error('No Serie Nacional seasons found')
    // The newest edition, once its first game is near (it is listed weeks before).
    const newest = refs[0]!
    const games = await this.games(newest.season).catch(() => [])
    const first = games.map((g) => g.officialDate).sort()[0]
    if (refs[1] && (!first || first > addDays(this.today(), 14))) return refs[1].season
    return newest.season
  }

  private isCurrent(season: number): Promise<boolean> {
    return this.seasonRefs().then((refs) => refs[0]?.season === season || refs[1]?.season === season)
  }

  private async stages(season: number): Promise<CubaStage[]> {
    const ref = await this.seasonRef(season)
    if (!ref) return []
    const ttl = (await this.isCurrent(season)) ? TTL.stagesCurrent : TTL.past
    return this.page(`/series/${ref.slug}`, ttl, (html) => parseStages(html, ref.slug))
  }

  private async stageGames(season: number, stage: CubaStage): Promise<CubaRawGame[]> {
    const ref = (await this.seasonRef(season))!
    const current = await this.isCurrent(season)
    const today = this.today()
    const recent = addDays(today, -2)
    return this.page(
      `/series/${ref.slug}/${stage.slug}`,
      (games: CubaRawGame[]) => (!current ? TTL.past : games.some((g) => g.date >= recent && g.date <= today && g.state !== 'Final') ? TTL.active : TTL.current),
      parseStageGames
    )
  }

  private mapGame(season: number, stage: CubaStage, g: CubaRawGame, time?: string): Game {
    const away = cubaTeam(this.id, g.away.slug, g.away.abbreviation)
    const home = cubaTeam(this.id, g.home.slug, g.home.abbreviation)
    const start = havanaInstant(g.date, time)
    const status = statusOf(g, this.today())
    const final = status === 'final'
    return {
      id: `cuba-${season}-${g.gid}`,
      league: this.id,
      gameType: stage.kind === 'knockout' ? 'postseason' : 'regular',
      startTime: start.iso,
      startTimeTbd: start.tbd,
      officialDate: g.date,
      status,
      statusDetail: final ? 'Final' : status === 'postponed' ? 'Postponed' : 'Scheduled',
      away: {
        team: away,
        score: final ? g.away.runs : null,
        ...(final ? { isWinner: (g.away.runs ?? 0) > (g.home.runs ?? 0) } : {})
      },
      home: {
        team: home,
        score: final ? g.home.runs : null,
        ...(final ? { isWinner: (g.home.runs ?? 0) > (g.away.runs ?? 0) } : {})
      },
      scheduledInnings: 9,
      ...(stage.kind !== 'regular'
        ? {
            seriesDescription: stage.name,
            description: stage.name,
            seriesGameNumber: g.number
          }
        : {})
    }
  }

  private async seasonGames(season: number): Promise<{ stage: CubaStage; raw: CubaRawGame; game: Game }[]> {
    const stages = await this.stages(season)
    const lists = await Promise.all(
      stages.map(async (stage) => ({
        stage,
        games: await this.stageGames(season, stage).catch(() => [] as CubaRawGame[])
      }))
    )
    return lists.flatMap(({ stage, games }) =>
      games.map((raw) => ({
        stage,
        raw,
        game: this.mapGame(season, stage, raw)
      }))
    )
  }

  private async games(season: number): Promise<Game[]> {
    return (await this.seasonGames(season)).map((x) => x.game)
  }

  async getSchedule(date: string): Promise<Game[]> {
    const year = Number(date.slice(0, 4))
    const refs = await this.seasonRefs()
    // A season starting in the autumn runs into the next year.
    const candidates = refs.filter((r) => r.season === year || (r.span && r.season === year - 1))
    const lists = await Promise.all(candidates.map((r) => this.games(r.season)))
    return sortGames(lists.flat().filter((g) => g.officialDate === date))
  }

  private async findGame(gameId: string): Promise<{
    season: number
    stage: CubaStage
    raw: CubaRawGame
    game: Game
  }> {
    const m = /^cuba-(\d{4})-(\d+)$/.exec(gameId)
    if (!m) throw new NotFoundError(`Unknown game id ${gameId}`)
    const season = Number(m[1])
    const hit = (await this.seasonGames(season)).find((x) => x.raw.gid === Number(m[2]))
    if (!hit) throw new NotFoundError(`Game ${gameId} not found`)
    return { season, ...hit }
  }

  private async gamePage(raw: CubaRawGame): Promise<CubaGamePage> {
    return this.page(raw.path, raw.state === 'Final' ? TTL.past : TTL.gameLive, parseGamePage)
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const { season, stage, raw } = await this.findGame(gameId)
    const page = raw.state === 'Final' || raw.date <= this.today() ? await this.gamePage(raw).catch(() => null) : null
    const game = this.mapGame(season, stage, raw, page?.time)
    const linescore = page ? mapLinescore(page) : null
    if (linescore && game.status === 'final') {
      game.away.hits = linescore.totals.away.hits
      game.away.errors = linescore.totals.away.errors
      game.home.hits = linescore.totals.home.hits
      game.home.errors = linescore.totals.home.errors
    }
    const boxscore = page && (page.batters.away.length || page.batters.home.length) ? mapBoxscore(gameId, game, page) : null
    if (page?.decisions && game.status === 'final') {
      const ref = (name?: string) => (name ? { id: `cuba-p-${name}`, name } : undefined)
      const pitchers = [...page.pitchers.away, ...page.pitchers.home]
      const short = (name?: string) => pitchers.find((p) => p.name === name)?.shortName ?? name
      game.decisions = {
        ...(page.decisions.winner ? { winner: ref(short(page.decisions.winner))! } : {}),
        ...(page.decisions.loser ? { loser: ref(short(page.decisions.loser))! } : {}),
        ...(page.decisions.save ? { save: ref(short(page.decisions.save))! } : {})
      }
    }
    if (linescore) game.linescore = linescore
    return {
      game,
      live: null,
      linescore,
      boxscore,
      plays: [],
      capabilities: this.capabilities,
      updatedAt: this.now().toISOString()
    }
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    throw new NotFoundError(`No live data for ${gameId}: beisbolencuba.com publishes games once they end`)
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    const detail = await this.getGameDetail(gameId)
    if (!detail.boxscore) throw new NotFoundError(`No box score for ${gameId}`)
    return detail.boxscore
  }

  // ------------------------------------------------------------ standings

  private async stageStandings(season: number, stage: CubaStage): Promise<CubaStandingGroup[]> {
    const ref = (await this.seasonRef(season))!
    const ttl = (await this.isCurrent(season)) ? TTL.standings : TTL.past
    return this.page(`/series/${ref.slug}/${stage.slug}/posiciones`, ttl, parseStandings)
  }

  async getStandings(season?: number): Promise<Standings> {
    const year = season ?? (await this.currentSeason())
    const stages = (await this.stages(year)).filter((s) => s.kind !== 'knockout')
    const groups: StandingsGroup[] = []
    for (const stage of stages) {
      const raw = await this.stageStandings(year, stage).catch(() => [])
      raw.forEach((g, i) => {
        const base = groupName(g.name, stage.kind === 'regular' ? 'Serie Nacional' : stage.name)
        const name = stage.kind === 'regular' ? base : g.name ? `${stage.name} · ${base}` : stage.name
        const leader = [...g.rows].sort((a, b) => b.wins - b.losses - (a.wins - a.losses))[0]
        groups.push({
          id: `${stage.slug}-${i}`,
          name,
          rows: g.rows.map((r, rank) => ({
            team: cubaTeam(this.id, r.slug, undefined, r.name),
            rank: rank + 1,
            wins: r.wins,
            losses: r.losses,
            pct: r.wins + r.losses ? (r.wins / (r.wins + r.losses)).toFixed(3).replace(/^0/, '') : '.000',
            gb: leader ? formatGb(gamesBehind(leader, r)) : '-',
            ...(r.streak ? { streak: r.streak } : {}),
            ...(r.home ? { home: r.home } : {}),
            ...(r.away ? { away: r.away } : {}),
            runsScored: r.runsScored,
            runsAllowed: r.runsAllowed,
            runDiff: r.runsScored - r.runsAllowed
          }))
        })
      })
    }
    return {
      league: this.id,
      season: year,
      groups,
      source: 'api',
      updatedAt: this.now().toISOString()
    }
  }

  // ------------------------------------------------------------ playoffs and history

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = season ?? (await this.currentSeason())
    const all = await this.seasonGames(year)
    const stages: PlayoffStage[] = []
    for (const s of (await this.stages(year)).filter((x) => x.kind === 'knockout')) {
      const games = all.filter((x) => x.stage.slug === s.slug).map((x) => x.game)
      if (games.length) stages.push({ id: `cuba-${year}-${s.slug}`, name: s.name, games })
    }
    if (!stages.length) return null
    return buildPlayoffs(this.id, year, stages, this.now())
  }

  /** The last round only (2 pages a season): enough for the champion and the final. */
  private async finalOnly(season: number): Promise<Playoffs | null> {
    const knockout = (await this.stages(season)).filter((x) => x.kind === 'knockout').reverse()
    for (const s of knockout) {
      const games = (await this.stageGames(season, s).catch(() => [] as CubaRawGame[])).map((g) => this.mapGame(season, s, g))
      if (games.length) return buildPlayoffs(this.id, season, [{ id: `cuba-${season}-${s.slug}`, name: s.name, games }], this.now())
    }
    return null
  }

  async getLeagueHistory(): Promise<LeagueHistory> {
    const seasons = (await this.getSeasons()).seasons.map((s) => s.season)
    return historyFromSeasons(this.league, seasons, (y) => this.finalOnly(y), this.now(), undefined, 40)
  }

  async getTeamTitles(teamId: string): Promise<TeamTitle[]> {
    const history = await this.getLeagueHistory()
    return titlesForTeam(history, teamId, 'Serie Nacional titles', async () => (await this.getTeams()).find((t) => t.id === teamId)?.name ?? null)
  }

  // ------------------------------------------------------------ teams

  private get teamSource(): TeamPageSource {
    return {
      league: this.id,
      seasons: () => this.getSeasons(),
      games: (y) => this.games(y),
      standings: (y) => this.getStandings(y)
    }
  }

  async getTeamPage(teamId: string, season?: number): Promise<TeamPage> {
    if (!slugOfTeamId(teamId)) throw new NotFoundError(`Unknown team ${teamId}`)
    return buildTeamPage(this.teamSource, teamId, season)
  }

  async getTeamHistory(teamId: string, season?: number): Promise<TeamSeasonRecord[]> {
    return buildTeamHistory(this.teamSource, teamId, season)
  }

  async getTeams(season?: number): Promise<TeamRef[]> {
    const year = season ?? (await this.currentSeason())
    const teams = new Map<string, TeamRef>()
    for (const g of await this.games(year)) {
      if (g.gameType !== 'regular') continue
      teams.set(g.away.team.id, g.away.team)
      teams.set(g.home.team.id, g.home.team)
    }
    return [...teams.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  async getSeasons(): Promise<LeagueSeasons> {
    const [refs, current] = await Promise.all([this.seasonRefs(), this.currentSeason()])
    const seasons = refs
      .filter((r) => r.season <= current)
      .map((r) => ({
        season: r.season,
        label: seasonLabel(this.league, r.season)
      }))
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const year = season ?? (await this.currentSeason())
    return {
      league: this.id,
      season: year,
      days: mapCalendarFromGames(await this.games(year))
    }
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const { game, raw } = await this.findGame(gameId)
    return {
      gameId,
      videos: [],
      links: [
        youtubeSearchLink(this.league, game),
        {
          label: 'Game page at beisbolencuba.com',
          url: `${CUBA_BASE}${raw.path}`,
          kind: 'source'
        }
      ]
    }
  }

  // ------------------------------------------------------------ player stats

  /** The regular season's stats: each team's full list (one page per team and group). */
  async getStats(group: StatGroup, season?: number): Promise<LeagueStats> {
    const year = season ?? (await this.currentSeason())
    const ref = await this.seasonRef(year)
    if (!ref) throw new NotFoundError(`No Serie Nacional ${year}`)
    const ttl = (await this.isCurrent(year)) ? TTL.stats : TTL.past
    const [teams, standings] = await Promise.all([this.getTeams(year), this.getStandings(year).catch(() => null)])
    const played = new Map<string, number>()
    for (const g of standings?.groups ?? []) for (const r of g.rows) if (!played.has(r.team.id)) played.set(r.team.id, r.wins + r.losses)
    const list = group === 'hitting' ? 'hits' : 'innings-lanzados'
    const pages = await Promise.all(
      teams.map(async (team) => {
        const slug = slugOfTeamId(team.id)!
        const lines = await this.page(`/series/${ref.slug}/estadisticas/${list}/${slug}.html`, ttl, parseStatList).catch(() => [] as CubaStatLine[])
        return lines.map((l) => cubaStatRow(group, l, team, played.get(team.id) ?? 0))
      })
    )
    return {
      league: this.id,
      season: year,
      group,
      rows: pages.flat(),
      qualifier: qualifierText(group),
      columns: CUBA_STATS_COLUMNS[group],
      updatedAt: this.now().toISOString()
    }
  }
}

// ---------------------------------------------------------------- mapping (pure)

export function statusOf(g: CubaRawGame, today: string): GameStatus {
  if (g.state === 'Final') return 'final'
  if (/suspend/i.test(g.state)) return 'suspended'
  // Still "waiting" days after its date: it was not played that day.
  return g.date < addDays(today, -1) ? 'postponed' : 'scheduled'
}

export function mapLinescore(page: CubaGamePage): LineScore | null {
  if (!page.totals) return null
  const n = Math.max(page.innings.away.length, page.innings.home.length)
  return {
    scheduledInnings: 9,
    innings: Array.from({ length: n }, (_, i) => ({
      num: i + 1,
      away: { runs: page.innings.away[i] ?? null },
      home: { runs: page.innings.home[i] ?? null }
    })),
    totals: {
      away: {
        runs: page.totals.away.r,
        hits: page.totals.away.h,
        errors: page.totals.away.e
      },
      home: {
        runs: page.totals.home.r,
        hits: page.totals.home.h,
        errors: page.totals.home.e
      }
    }
  }
}

const playerRef = (p: { slug?: string; name: string; shortName: string }) => ({
  id: `cuba-p-${p.slug ?? p.name}`,
  name: p.name,
  shortName: p.shortName
})

function teamBox(team: TeamRef, batters: CubaBatter[], pitchers: CubaPitcher[], decisions: CubaGamePage['decisions']): TeamBoxscore {
  let order = 0
  const lines: BatterLine[] = batters.map((b) => {
    if (!b.substitute) order++
    return {
      player: playerRef(b),
      position: b.position,
      order: Math.max(order, 1),
      isSubstitute: b.substitute,
      ab: b.ab,
      r: b.r,
      h: b.h,
      rbi: b.rbi,
      bb: 0,
      so: 0,
      hr: b.hr,
      lob: 0
    }
  })
  const pLines: PitcherLine[] = pitchers.map((p) => {
    const note = p.name === decisions.winner ? 'W' : p.name === decisions.loser ? 'L' : p.name === decisions.save ? 'S' : undefined
    return {
      player: playerRef(p),
      ip: p.ip,
      h: p.h,
      r: p.r,
      er: p.er,
      bb: p.bb,
      so: p.so,
      hr: 0,
      ...(note ? { note } : {})
    }
  })
  const sum = (k: keyof CubaBatter) => batters.reduce((t, b) => t + (typeof b[k] === 'number' ? (b[k] as number) : 0), 0)
  const list = (k: 'doubles' | 'triples' | 'hr' | 'e') =>
    batters
      .filter((b) => b[k] > 0)
      .map((b) => (b[k] > 1 ? `${b.shortName} ${b[k]}` : b.shortName))
      .join(', ')
  const notes = [
    { label: '2B', value: list('doubles') },
    { label: '3B', value: list('triples') },
    { label: 'HR', value: list('hr') },
    { label: 'E', value: list('e') },
    {
      label: 'HBP',
      value: pitchers
        .filter((p) => p.hbp > 0)
        .map((p) => `by ${p.shortName}${p.hbp > 1 ? ` ${p.hbp}` : ''}`)
        .join(', ')
    }
  ].filter((n) => n.value)
  return {
    team,
    batters: lines,
    pitchers: pLines,
    totals: {
      ab: sum('ab'),
      r: sum('r'),
      h: sum('h'),
      rbi: sum('rbi'),
      bb: 0,
      so: 0,
      hr: sum('hr'),
      lob: 0
    },
    notes
  }
}

export function mapBoxscore(gameId: string, game: Game, page: CubaGamePage): Boxscore {
  return {
    gameId,
    away: teamBox(game.away.team, page.batters.away, page.pitchers.away, page.decisions),
    home: teamBox(game.home.team, page.batters.home, page.pitchers.home, page.decisions),
    info: page.time ? [{ label: 'First pitch', value: `${page.time} (Cuba)` }] : [],
    // The site's batting box has no walks, strikeouts or men left; the pitching box no home runs or pitch counts.
    hidden: ['BB', 'SO', 'LOB', 'AVG', 'OPS', 'P.HR', 'PC', 'ERA']
  }
}

export const CUBA_STATS_COLUMNS: Record<StatGroup, string[]> = {
  hitting: ['pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'sb', 'cs', 'bb', 'so', 'hbp', 'tb', 'avg', 'obp', 'slg', 'ops'],
  pitching: ['g', 'gs', 'w', 'l', 'era', 'sv', 'ip', 'h', 'r', 'er', 'hr', 'bb', 'so', 'whip', 'k9', 'bb9']
}

const HITTING: Record<string, string> = {
  VB: 'ab',
  C: 'r',
  H: 'h',
  '2B': '2b',
  '3B': '3b',
  HR: 'hr',
  CI: 'rbi',
  BR: 'sb',
  CR: 'cs',
  DB: 'hbp',
  BB: 'bb',
  SO: 'so'
}
const PITCHING: Record<string, string> = {
  JL: 'g',
  JI: 'gs',
  JG: 'w',
  JP: 'l',
  JS: 'sv',
  H: 'h',
  C: 'r',
  CL: 'er',
  SO: 'so',
  BB: 'bb',
  HR: 'hr'
}

export function cubaStatLine(group: StatGroup, cells: Record<string, string>): StatLine {
  const map = group === 'hitting' ? HITTING : PITCHING
  const out: StatLine = {}
  for (const [label, key] of Object.entries(map)) {
    const v = Number(cells[label])
    if (cells[label] !== undefined && cells[label] !== '' && Number.isFinite(v)) out[key] = v
  }
  if (group === 'pitching') {
    const ip = parseInnings(cells.INN)
    if (ip !== undefined) out.ip = ip
  } else if (out.ab !== undefined) {
    // No sacrifice flies in the source: PA = AB + BB + HBP.
    out.pa = out.ab + (out.bb ?? 0) + (out.hbp ?? 0)
  }
  return deriveRates(group, out)
}

function cubaStatRow(group: StatGroup, l: CubaStatLine, team: TeamRef, teamGames: number): StatRow {
  const stats = cubaStatLine(group, l.cells)
  return {
    player: { name: l.name },
    team: { id: team.id, abbreviation: team.abbreviation, name: team.name },
    ...(group === 'pitching' ? { position: 'P' } : {}),
    qualified: qualifies(group, stats, teamGames),
    stats
  }
}
