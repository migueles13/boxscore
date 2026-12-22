/**
 * NpbProvider: Nippon Professional Baseball (and its farm leagues) from npb.jp, the
 * official site. No API: English pages for the schedule (month calendars), box scores,
 * rosters and club history; the Japanese month schedule for start times and the
 * Japanese score page for the live line score ("best effort", plan section 2.2).
 * Requests go one at a time with a pause between them, and parsed results are cached
 * (finished seasons for a month, in SQLite).
 */
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { dateKeyInTz } from '@shared/time'
import type {
  Boxscore,
  BatterLine,
  Game,
  GameDetail,
  GameMedia,
  GameStatus,
  LeagueCalendar,
  LeagueSeasons,
  LeagueStats,
  StatGroup,
  LineScore,
  LiveState,
  PitcherLine,
  Playoffs,
  RosterPlayer,
  Standings,
  StandingsGroup,
  StandingsRow,
  TeamBoxscore,
  TeamPage,
  TeamRef,
  TeamSeasonRecord,
  TeamTitle,
  LeagueHistory,
  LeagueHistorySeason,
  LeagueAwards
} from '@shared/types'
import type { LeagueProvider } from '../types'
import type { TtlCache } from '../../lib/cache'
import { fetchText } from '../../lib/http'
import { NotFoundError } from '../../lib/errors'
import { buildPlayoffs, type PlayoffStage } from '../playoffs'
import { youtubeSearchLink } from '../media'
import { mapCalendarFromGames } from '../calendar'
import { formatGb, gamesBehind, sortGames } from '../mlbStats/mappers'
import { standingOf } from '../mlbStats/provider'
import { ordinal } from '../wbsc/mappers'
import {
  calendarMonths,
  parseBox,
  parseCalendar,
  parseJpSchedule,
  parseJpScore,
  parseNpbPlayerStats,
  parseNpbPlayerPage,
  type NpbPlayerPage,
  parseRoster,
  parseStatsIndex,
  parseStandingsRecords,
  parseTeamInfo,
  type NpbBox,
  type NpbCalendarEntry,
  type NpbJpGame,
  type NpbJpLive,
  type NpbRosterEntry,
  type NpbTeamInfo
} from './parse'
import { NPB_FRANCHISES, franchise, franchiseByName, franchiseKey, keyOfTeamId, npbTeam, teamIdPrefix } from './teams'
import { titleTable } from '../history'
import { NPB_AWARD_PAGES, NPB_AWARDS_FIRST, npbAwardSections, parseNpbAwardPage } from './awards'
import { npbNameKey, npbStatRows, NPB_STATS_COLUMNS } from './stats'
import { qualifierText } from '@shared/stats'

export const NPB_BASE = 'https://npb.jp'
/** First season of the English pages. */
export const NPB_FIRST_SEASON = 2008
const JST = 'Asia/Tokyo'

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const TTL = {
  past: 30 * DAY,
  month: 15 * MIN,
  activeMonth: 3 * MIN,
  jpToday: MIN,
  jpOther: 6 * HOUR,
  live: 20 * 1000,
  boxFinal: 30 * DAY,
  boxLive: 2 * MIN,
  team: 7 * DAY,
  roster: 12 * HOUR,
  stats: 6 * HOUR,
  /** Player pages: the English one changes with every game in season; the Japanese one is for retired players. */
  playerEn: 12 * HOUR,
  playerJa: 7 * DAY
}

type Fetcher = (url: string) => Promise<{ status: number; text: string }>

/**
 * One npb.jp request at a time, at most two a second (both NPB providers share it). A player's
 * page is what the visitor is looking at: it goes ahead of the calendars waiting in line.
 */
const waiting: (() => Promise<void>)[] = []
let running = false
const GAP_MS = 500

async function drain(): Promise<void> {
  if (running) return
  running = true
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    await next()
    await new Promise((r) => setTimeout(r, GAP_MS))
  }
  running = false
}

function politeFetch(url: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const run = () =>
      fetchText(url, { accept: 'text/html', timeoutMs: 20_000 }).then(
        (res) => resolve({ status: res.status, text: res.text }),
        reject
      )
    if (url.includes('/players/')) waiting.unshift(run)
    else waiting.push(run)
    void drain()
  })
}

/** Stage labels on the calendar -> the names shown in the app. */
const STAGES: Record<string, { name: string; order: number }> = {
  'cs first stage': { name: 'Climax Series · First Stage', order: 1 },
  'cs final stage': { name: 'Climax Series · Final Stage', order: 2 },
  'nippon series': { name: 'Japan Series', order: 3 },
  'japan series': { name: 'Japan Series', order: 3 },
  'farm champion': { name: 'Farm Championship', order: 1 },
  'farm championship': { name: 'Farm Championship', order: 1 }
}

function stageOf(label: string | null): { name: string; order: number } | null {
  if (!label) return null
  const key = label.toLowerCase().trim()
  return STAGES[key] ?? { name: label, order: 9 }
}

/** Farm groups: three divisions since 2026, Eastern / Western League before. */
function farmGroup(key: string, season: number): { id: string; name: string } {
  if (season >= 2026) {
    if (['f', 'e', 'm', 's', 'a'].includes(key)) return { id: 'east', name: 'East Division' }
    if (['db', 'g', 'l', 'd', 'v'].includes(key)) return { id: 'central', name: 'Central Division' }
    return { id: 'west', name: 'West Division' }
  }
  return franchise(key)?.farm === 'western' ? { id: 'western', name: 'Western League' } : { id: 'eastern', name: 'Eastern League' }
}

const GROUP_ORDER = ['central', 'pacific']
const FARM_ORDER = ['east', 'eastern', 'central', 'west', 'western']

/** Called-off or unplayed games do not count. */
const decided = (g: Game) => g.status === 'final' && g.away.score !== null && g.home.score !== null

export class NpbProvider implements LeagueProvider {
  readonly id
  readonly capabilities = { liveBases: false, pitchByPitch: false, boxscore: true, linescore: true }
  private readonly farm: boolean
  /** Game id -> box score page name (`s2026091501976`), filled while mapping calendars. */
  private readonly boxPages = new Map<string, string>()

  constructor(
    private readonly league: LeagueDef,
    private readonly cache: TtlCache,
    private readonly now: () => Date = () => new Date(),
    private readonly fetcher: Fetcher = politeFetch
  ) {
    this.id = league.id
    this.farm = league.id === 'npb-farm'
  }

  // ------------------------------------------------------------ ids and fetching

  private get prefix(): string {
    return teamIdPrefix(this.farm)
  }

  ownsGame(gameId: string): boolean {
    return this.parseId(gameId) !== null
  }

  private parseId(gameId: string): { date: string; home: string; away: string } | null {
    const m = new RegExp(`^${this.prefix}-(\\d{4})(\\d{2})(\\d{2})-([a-z]{1,2})-([a-z]{1,2})(?:-\\d)?$`).exec(gameId)
    return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, home: m[4]!, away: m[5]! } : null
  }

  /** Japan's calendar date (games are dated by it). */
  private today(): string {
    return dateKeyInTz(this.now(), JST)
  }

  private thisYear(): number {
    return Number(this.today().slice(0, 4))
  }

  /** A page, parsed; missing pages parse as empty text. */
  private async page<T>(path: string, ttl: number | ((v: T) => number), parse: (html: string) => T, persist = true): Promise<T> {
    const url = `${NPB_BASE}/${path}`
    return this.cache.get<T>(
      `npb:${url}`,
      ttl,
      async () => {
        const res = await this.fetcher(url)
        if (res.status === 404) return parse('')
        if (res.status >= 400) throw new Error(`HTTP ${res.status} for ${url}`)
        return parse(res.text)
      },
      { persist }
    )
  }

  // ------------------------------------------------------------ schedule

  private calPath(season: number, month: number): string {
    const mm = String(month).padStart(2, '0')
    return `bis/eng/${season}/calendar/${this.farm ? `index_farm_${mm}` : `index_${mm}`}.html`
  }

  /** Every calendar entry of a season (the March-April page links the other months). */
  private async entries(season: number): Promise<NpbCalendarEntry[]> {
    if (season < NPB_FIRST_SEASON) return []
    const current = season >= this.thisYear()
    const today = this.today()
    const month = Number(today.slice(5, 7))
    const ttlFor = (m: number) => (!current ? TTL.past : m === month || (m === 4 && month === 3) ? TTL.activeMonth : m < month ? DAY : TTL.month)
    const first = await this.page(this.calPath(season, 4), ttlFor(4), (html) => ({
      months: html ? calendarMonths(html, this.farm, 4) : [],
      entries: parseCalendar(html)
    }))
    const rest = await Promise.all(
      first.months.filter((m) => m !== 4).map((m) => this.page(this.calPath(season, m), ttlFor(m), (html) => parseCalendar(html)))
    )
    return [...first.entries, ...rest.flat()]
  }

  /** Start times (and live scores) from the Japanese month schedule: top league only. */
  private async jpSchedule(season: number, month: number): Promise<NpbJpGame[]> {
    if (this.farm || season < NPB_FIRST_SEASON) return []
    const mm = String(month).padStart(2, '0')
    const ttl = season === this.thisYear() && month === Number(this.today().slice(5, 7)) ? TTL.jpToday : season < this.thisYear() ? TTL.past : TTL.jpOther
    try {
      return await this.page(`games/${season}/schedule_${mm}_detail.html`, ttl, (html) => parseJpSchedule(html))
    } catch {
      return []
    }
  }

  private toGames(entries: NpbCalendarEntry[], season: number, jp: NpbJpGame[] = []): Game[] {
    const today = this.today()
    const seen = new Map<string, number>()
    const games: Game[] = []
    for (const e of entries) {
      const home = franchiseKey(e.homeCode)
      const away = franchiseKey(e.awayCode)
      if (!home || !away || /all-star/i.test(e.stage ?? '')) continue
      const base = `${this.prefix}-${e.date.replace(/-/g, '')}-${home}-${away}`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      const id = n > 1 ? `${base}-${n}` : base
      const j = jp.find((x) => x.date === e.date && franchiseKey(x.homeCode) === home && franchiseKey(x.awayCode) === away)
      const stage = stageOf(e.stage)

      let status: GameStatus = 'scheduled'
      let statusDetail = 'Scheduled'
      let homeScore = e.homeScore
      let awayScore = e.awayScore
      if (e.calledOff) {
        status = 'postponed'
        statusDetail = 'Called off'
      } else if (homeScore !== null && awayScore !== null) {
        status = 'final'
        statusDetail = homeScore === awayScore ? 'Final · Tie' : 'Final'
      } else if (j && j.homeScore !== null && j.awayScore !== null && e.date === today) {
        // The English calendar fills in after the game; the Japanese schedule is live.
        status = 'live'
        statusDetail = 'Live'
        homeScore = j.homeScore
        awayScore = j.awayScore
      } else if (e.date < today) {
        status = 'postponed'
        statusDetail = 'Not played'
      }
      const time = j?.time ?? null
      const startTime = new Date(`${e.date}T${time ?? '18:00'}:00+09:00`).toISOString()
      const winner = status === 'final' && homeScore !== awayScore ? (homeScore! > awayScore! ? 'home' : 'away') : null
      games.push({
        id,
        league: this.id,
        gameType: stage ? 'postseason' : 'regular',
        ...(stage ? { gameTypeCode: e.stage ?? undefined, seriesDescription: stage.name } : {}),
        startTime,
        startTimeTbd: !time,
        officialDate: e.date,
        status,
        statusDetail,
        away: { team: npbTeam(this.id, this.farm, away, season), score: awayScore, ...(winner ? { isWinner: winner === 'away' } : {}) },
        home: { team: npbTeam(this.id, this.farm, home, season), score: homeScore, ...(winner ? { isWinner: winner === 'home' } : {}) },
        scheduledInnings: 9
      })
      if (e.page) this.boxPages.set(id, e.page)
    }
    return games
  }

  private async games(season: number): Promise<Game[]> {
    return this.toGames(await this.entries(season), season)
  }

  async getSchedule(date: string): Promise<Game[]> {
    const season = Number(date.slice(0, 4))
    const entries = (await this.entries(season)).filter((e) => e.date === date)
    // Start times only matter for games still to come (or under way).
    const needsTimes = date >= this.today() || entries.some((e) => e.homeScore === null && !e.calledOff)
    const jp = needsTimes && entries.length ? await this.jpSchedule(season, Number(date.slice(5, 7))) : []
    return sortGames(this.toGames(entries, season, jp))
  }

  private async findGame(gameId: string): Promise<{ game: Game; jp: NpbJpGame | null }> {
    const id = this.parseId(gameId)
    if (!id) throw new NotFoundError(`Unknown game id ${gameId}`)
    const season = Number(id.date.slice(0, 4))
    const entries = (await this.entries(season)).filter((e) => e.date === id.date)
    const jpAll = await this.jpSchedule(season, Number(id.date.slice(5, 7)))
    const game = this.toGames(entries, season, jpAll).find((g) => g.id === gameId)
    if (!game) throw new NotFoundError(`Game ${gameId} not found`)
    const jp = jpAll.find((x) => x.date === id.date && franchiseKey(x.homeCode) === id.home && franchiseKey(x.awayCode) === id.away) ?? null
    return { game, jp }
  }

  // ------------------------------------------------------------ game page

  private async box(game: Game): Promise<NpbBox | null> {
    const page = this.boxPages.get(game.id)
    if (!page || !/^f?s\d+$/.test(page) || game.status === 'scheduled' || game.status === 'postponed') return null
    const box = await this.page(
      `bis/eng/${game.officialDate.slice(0, 4)}/games/${page}.html`,
      (b: NpbBox | null) => (b && b.totals && game.status === 'final' ? TTL.boxFinal : TTL.boxLive),
      (html) => (html ? parseBox(html) : null)
    ).catch(() => null)
    return box && box.batters.away.length ? box : null
  }

  private async jpLive(jp: NpbJpGame | null): Promise<NpbJpLive | null> {
    if (!jp) return null
    return this.page(jp.path.replace(/^\//, ''), TTL.live, (html) => parseJpScore(html), false).catch(() => null)
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const { game: base, jp } = await this.findGame(gameId)
    const live = base.status === 'live' || (base.status === 'scheduled' && base.officialDate === this.today()) ? await this.jpLive(jp) : null
    const box = base.status === 'final' || live?.state === 'final' ? await this.box(base) : null
    const game = this.withBox(this.withLive(base, live), box)
    const linescore = box ? lineFromInnings(box.innings, box.totals) : live ? lineFromInnings(live.innings, live.totals) : null
    return {
      game,
      live: live && live.state === 'live' ? this.liveState(game, live) : null,
      linescore,
      boxscore: box ? this.mapBox(game, box) : null,
      plays: [],
      capabilities: this.capabilities,
      ...(box?.attendance ? { attendance: box.attendance } : {}),
      ...(box?.durationMinutes ? { durationMinutes: box.durationMinutes } : {}),
      updatedAt: this.now().toISOString()
    }
  }

  private withLive(game: Game, live: NpbJpLive | null): Game {
    if (!live || live.state === 'unknown') return game
    const status: GameStatus = live.state === 'calledOff' ? 'postponed' : live.state === 'final' && game.status !== 'final' ? 'final' : live.state === 'live' ? 'live' : live.state === 'pregame' ? 'pregame' : game.status
    const scores = live.totals ? { away: live.totals.away[0], home: live.totals.home[0] } : null
    return {
      ...game,
      status,
      statusDetail: status === 'live' && live.inning ? `${live.inning.half === 'top' ? 'Top' : 'Bottom'} ${ordinal(live.inning.number)}` : game.statusDetail,
      ...(live.inning && status === 'live'
        ? { inning: { number: live.inning.number, half: live.inning.half, state: live.inning.half, ordinal: ordinal(live.inning.number) } }
        : {}),
      away: { ...game.away, ...(scores ? { score: scores.away } : {}) },
      home: { ...game.home, ...(scores ? { score: scores.home } : {}) }
    }
  }

  private withBox(game: Game, box: NpbBox | null): Game {
    if (!box) return game
    const startTime = box.startTime ? new Date(`${game.officialDate}T${box.startTime}:00+09:00`).toISOString() : game.startTime
    const name = (label: string) => box.decisions.find((d) => d.label === label)?.value.replace(/\s*\(.*$/, '')
    const winner = name('WP')
    const loser = name('LP')
    const save = name('SV') ?? name('S')
    const ref = (n: string | undefined, tag: string) => (n ? { id: `${game.id}-${tag}`, name: n } : undefined)
    return {
      ...game,
      startTime,
      startTimeTbd: !box.startTime && game.startTimeTbd,
      ...(box.venue ? { venue: { name: box.venue, timeZone: JST } } : {}),
      ...(box.note ? { seriesDescription: game.seriesDescription ? `${game.seriesDescription} · ${box.note}` : box.note } : {}),
      away: { ...game.away, ...(box.totals ? { score: box.totals.away[0], hits: box.totals.away[1], errors: box.totals.away[2] } : {}) },
      home: { ...game.home, ...(box.totals ? { score: box.totals.home[0], hits: box.totals.home[1], errors: box.totals.home[2] } : {}) },
      ...(winner || loser ? { decisions: { winner: ref(winner, 'wp'), loser: ref(loser, 'lp'), ...(save ? { save: ref(save, 'sv') } : {}) } } : {})
    }
  }

  private liveState(game: Game, live: NpbJpLive): LiveState {
    return {
      gameId: game.id,
      status: game.status,
      statusDetail: game.statusDetail,
      inning: game.inning ?? null,
      balls: 0,
      strikes: 0,
      outs: 0,
      bases: {},
      defense: {},
      score: { away: live.totals?.away[0] ?? game.away.score ?? 0, home: live.totals?.home[0] ?? game.home.score ?? 0 },
      updatedAt: this.now().toISOString()
    }
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    const { game, jp } = await this.findGame(gameId)
    const live = await this.jpLive(jp)
    if (!live) throw new NotFoundError(`No live data for ${gameId}`)
    return this.liveState(this.withLive(game, live), live)
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    const { game } = await this.findGame(gameId)
    const box = await this.box(game)
    if (!box) throw new NotFoundError(`No box score for ${gameId} yet`)
    return this.mapBox(this.withBox(game, box), box)
  }

  private mapBox(game: Game, box: NpbBox): Boxscore {
    const hrCount = (side: 'away' | 'home', name: string) => {
      const key = side === 'away' ? keyOf(game.away.team.id) : keyOf(game.home.team.id)
      return box.homeRuns.filter((h) => {
        const m = /^\[([A-Za-z]+)\]\s*(.+?)\s*\(/.exec(h)
        return m && franchiseKey(m[1]!) === key && m[2] === name
      }).length
    }
    const record = (label: string) => {
      const d = box.decisions.find((x) => x.label === label)
      const m = d ? /\(\s*(\d+)\s*-\s*(\d+)\s*\)/.exec(d.value) : null
      return m ? `${m[1]}-${m[2]}` : null
    }
    const team = (side: 'away' | 'home'): TeamBoxscore => {
      let slot = 0
      const batters: BatterLine[] = box.batters[side].map((b, i) => {
        if (b.starter || slot === 0) slot++
        return {
          player: { id: `${game.id}-${side}-b${i}`, name: b.name },
          position: b.position,
          order: Math.min(slot, 9),
          isSubstitute: !b.starter,
          ab: b.ab,
          r: 0,
          h: b.h,
          rbi: b.rbi,
          bb: b.bb + b.hbp,
          so: b.so,
          hr: hrCount(side, b.name),
          lob: 0
        }
      })
      const pitchers: PitcherLine[] = box.pitchers[side].map((p, i) => {
        const note =
          p.mark === 'W' ? `W${record('WP') ? `, ${record('WP')}` : ''}` : p.mark === 'L' ? `L${record('LP') ? `, ${record('LP')}` : ''}` : p.mark === 'S' ? 'S' : p.mark === 'H' ? 'HLD' : undefined
        return {
          player: { id: `${game.id}-${side}-p${i}`, name: p.name },
          ip: p.ip,
          h: p.h,
          r: p.er,
          er: p.er,
          bb: p.bb + p.hbp,
          so: p.so,
          hr: 0,
          ...(note ? { note } : {})
        }
      })
      const sum = (k: 'ab' | 'h' | 'rbi' | 'bb' | 'so' | 'hr') => batters.reduce((n, b) => n + b[k], 0)
      const code = keyOf((side === 'away' ? game.away : game.home).team.id)
      const hrs = box.homeRuns.filter((h) => franchiseKey(/^\[([A-Za-z]+)\]/.exec(h)?.[1] ?? '') === code).map((h) => h.replace(/^\[[A-Za-z]+\]\s*/, ''))
      return {
        team: (side === 'away' ? game.away : game.home).team,
        batters,
        pitchers,
        totals: {
          ab: sum('ab'),
          r: (side === 'away' ? box.totals?.away[0] : box.totals?.home[0]) ?? 0,
          h: sum('h'),
          rbi: sum('rbi'),
          bb: sum('bb'),
          so: sum('so'),
          hr: sum('hr'),
          lob: 0
        },
        notes: hrs.length ? [{ label: 'HR', value: hrs.join('; ') }] : []
      }
    }
    const info: { label: string; value: string }[] = []
    for (const d of box.decisions) info.push({ label: d.label, value: d.value.replace(/\(\s*(\d+)\s*-\s*(\d+)\s*\)/, '($1-$2)') })
    if (box.note) info.push({ label: 'Series', value: box.note.replace(/\(\s*/g, '(').replace(/\s*\)/g, ')') })
    if (box.venue) info.push({ label: 'Venue', value: box.venue })
    if (box.startTime) info.push({ label: 'First pitch', value: `${box.startTime} (Japan)` })
    if (box.durationMinutes) info.push({ label: 'T', value: `${Math.floor(box.durationMinutes / 60)}:${String(box.durationMinutes % 60).padStart(2, '0')}` })
    if (box.attendance) info.push({ label: 'Att', value: box.attendance.toLocaleString('en-US') })
    return {
      gameId: game.id,
      away: team('away'),
      home: team('home'),
      info,
      hidden: ['R', 'LOB', 'AVG', 'OPS', 'P.R', 'P.HR', 'PC', 'ERA']
    }
  }

  // ------------------------------------------------------------ league pages

  private async currentSeason(): Promise<number> {
    const year = this.thisYear()
    if (Number(this.today().slice(5, 7)) < 3) return year - 1
    return (await this.entries(year)).length ? year : year - 1
  }

  async getStandings(season?: number): Promise<Standings> {
    const year = season ?? (await this.currentSeason())
    return this.standingsFrom(await this.games(year), year)
  }

  /** W-L-T from the season's results, by league (or farm division). Ties do not count in PCT. */
  private standingsFrom(games: Game[], season: number): Standings {
    interface Acc {
      team: TeamRef
      w: number
      l: number
      t: number
      rs: number
      ra: number
      hw: number
      hl: number
      aw: number
      al: number
      results: ('W' | 'L' | 'T')[]
    }
    const table = new Map<string, Acc>()
    const acc = (team: TeamRef): Acc => {
      let a = table.get(team.id)
      if (!a) table.set(team.id, (a = { team, w: 0, l: 0, t: 0, rs: 0, ra: 0, hw: 0, hl: 0, aw: 0, al: 0, results: [] }))
      return a
    }
    const regular = games.filter((g) => g.gameType === 'regular').sort((a, b) => a.startTime.localeCompare(b.startTime))
    for (const g of regular) {
      const h = acc(g.home.team)
      const a = acc(g.away.team)
      if (!decided(g)) continue
      const hs = g.home.score!
      const as = g.away.score!
      h.rs += hs
      h.ra += as
      a.rs += as
      a.ra += hs
      if (hs === as) {
        h.t++
        a.t++
        h.results.push('T')
        a.results.push('T')
      } else if (hs > as) {
        h.w++
        h.hw++
        a.l++
        a.al++
        h.results.push('W')
        a.results.push('L')
      } else {
        a.w++
        a.aw++
        h.l++
        h.hl++
        a.results.push('W')
        h.results.push('L')
      }
    }
    const groups = new Map<string, { name: string; rows: Acc[] }>()
    for (const a of table.values()) {
      const key = keyOf(a.team.id)
      const f = key ? franchise(key) : undefined
      if (!key || !f) continue
      const g = this.farm ? farmGroup(key, season) : f.league === 'pacific' ? { id: 'pacific', name: 'Pacific League' } : { id: 'central', name: 'Central League' }
      const entry = groups.get(g.id) ?? { name: g.name, rows: [] }
      entry.rows.push(a)
      groups.set(g.id, entry)
    }
    const pct = (w: number, l: number) => (w + l ? w / (w + l) : 0)
    const fmtPct = (w: number, l: number) => {
      const p = pct(w, l)
      return p >= 1 ? '1.000' : p.toFixed(3).replace(/^0/, '')
    }
    const streakOf = (results: Acc['results']) => {
      const last = results.at(-1)
      if (!last) return undefined
      let n = 0
      for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++
      return `${last}${n}`
    }
    const out: StandingsGroup[] = [...groups.entries()]
      .sort(([a], [b]) => {
        const order = this.farm ? FARM_ORDER : GROUP_ORDER
        return order.indexOf(a) - order.indexOf(b)
      })
      .map(([id, g]) => {
        const sorted = g.rows.sort((x, y) => pct(y.w, y.l) - pct(x.w, x.l) || y.w - x.w || x.l - y.l)
        const leader = sorted[0]!
        const rows: StandingsRow[] = sorted.map((r, i) => {
          const last10 = r.results.slice(-10)
          const t10 = last10.filter((x) => x === 'T').length
          const streak = streakOf(r.results)
          return {
            team: r.team,
            rank: i + 1,
            wins: r.w,
            losses: r.l,
            ties: r.t,
            pct: fmtPct(r.w, r.l),
            gb: formatGb(gamesBehind({ wins: leader.w, losses: leader.l }, { wins: r.w, losses: r.l })),
            ...(streak ? { streak } : {}),
            lastTen: `${last10.filter((x) => x === 'W').length}-${last10.filter((x) => x === 'L').length}${t10 ? `-${t10}` : ''}`,
            home: `${r.hw}-${r.hl}`,
            away: `${r.aw}-${r.al}`,
            runsScored: r.rs,
            runsAllowed: r.ra,
            runDiff: r.rs - r.ra,
            clinch: null
          }
        })
        return { id, name: g.name, rows, ...(this.league.playoffSpots ? { playoffSpots: this.league.playoffSpots } : {}) }
      })
    return { league: this.id, season, groups: out, source: 'computed', updatedAt: this.now().toISOString() }
  }

  /** Every player's season line, from the twelve team pages (top level only: the farm has no English pages). */
  async getStats(group: StatGroup, season?: number): Promise<LeagueStats> {
    if (this.farm) throw new NotFoundError('NPB Farm has no player stats')
    const current = await this.currentSeason()
    const year = season ?? current
    const ttl = year >= current ? TTL.stats : TTL.past
    const index = await this.page(`bis/eng/${year}/stats/`, ttl, parseStatsIndex)
    const codes = group === 'hitting' ? index.batting : index.pitching
    const kind = group === 'hitting' ? 'idb1' : 'idp1'
    const missing: string[] = []
    const [pages, standings] = await Promise.all([
      Promise.all(
        codes.map(async (code) => {
          const lines = await this.page(`bis/eng/${year}/stats/${kind}_${code}.html`, ttl, parseNpbPlayerStats)
          // This season: a roster already read links names to player pages (the stats pages have no
          // links). Missing rosters are read afterwards, in the background, for the next view.
          const key = franchiseKey(code)
          const rosterPath = key ? `bis/eng/teams/rst_${key}.html` : null
          const roster = year >= current && rosterPath ? await this.cache.peek<NpbRosterEntry[]>(`npb:${NPB_BASE}/${rosterPath}`, { persist: true }) : undefined
          if (year >= current && rosterPath && !roster) missing.push(rosterPath)
          const ids = new Map((roster ?? []).filter((r) => r.playerPage).map((r) => [npbNameKey(r.name), r.playerPage!]))
          return { code, lines, ids }
        })
      ),
      this.getStandings(year).catch(() => null)
    ])
    for (const path of missing) void this.page(path, TTL.roster, (html) => parseRoster(html)).catch(() => undefined)
    const games = new Map<string, number>()
    for (const g of standings?.groups ?? []) for (const r of g.rows) games.set(r.team.id, r.wins + r.losses + (r.ties ?? 0))
    const rows = pages.flatMap(({ code, lines, ids }) => {
      const key = franchiseKey(code)
      if (!key) return []
      const team = npbTeam(this.id, false, key, year)
      return npbStatRows(group, lines, team, games.get(team.id) ?? 0, ids)
    })
    return {
      league: this.id,
      season: year,
      group,
      rows,
      qualifier: qualifierText(group),
      columns: NPB_STATS_COLUMNS[group],
      updatedAt: this.now().toISOString()
    }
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
    const current = await this.currentSeason()
    const seasons = []
    for (let y = current; y >= NPB_FIRST_SEASON; y--) seasons.push({ season: y, label: seasonLabel(this.league, y) })
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const year = season ?? (await this.currentSeason())
    return { league: this.id, season: year, days: mapCalendarFromGames(await this.games(year)) }
  }

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = season ?? (await this.currentSeason())
    const post = (await this.games(year)).filter((g) => g.gameType === 'postseason')
    const byStage = new Map<string, { order: number; games: Game[] }>()
    for (const g of post) {
      const s = stageOf(g.gameTypeCode ?? null)!
      const e = byStage.get(s.name) ?? { order: s.order, games: [] }
      e.games.push(g)
      byStage.set(s.name, e)
    }
    const stages: PlayoffStage[] = [...byStage.entries()]
      .sort(([, a], [, b]) => a.order - b.order)
      .map(([name, e]) => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, games: e.games }))
    const playoffs = buildPlayoffs(this.id, year, stages, this.now())
    if (!playoffs || this.farm) return playoffs
    // Climax Series: series are per league; in the Final Stage the pennant winner starts
    // with a one-win advantage (first to four wins, best of six).
    const pennant = new Set(this.standingsFrom(await this.games(year), year).groups.map((g) => g.rows[0]?.team.id))
    for (const round of playoffs.rounds) {
      const final = /final stage/i.test(round.name)
      const first = /first stage/i.test(round.name)
      if (!final && !first && !/japan series/i.test(round.name)) continue
      for (const series of round.series) {
        const bestOf = final ? 6 : first ? 3 : 7
        series.bestOf = bestOf
        if (final || first) {
          const key = keyOf(series.teams[0].team.id)
          series.name = franchise(key ?? '')?.league === 'pacific' ? 'Pacific League' : 'Central League'
        }
        if (final) {
          for (const t of series.teams) if (pennant.has(t.team.id)) t.wins++
          series.name += ' · +1 pennant win'
        }
        const need = Math.floor(bestOf / 2) + 1
        const done = series.teams.find((t) => t.wins >= need)
        if (done) {
          for (const t of series.teams) t.isWinner = t === done
          series.status = 'complete'
        }
      }
    }
    return playoffs
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const { game } = await this.findGame(gameId)
    const links: GameMedia['links'] = [youtubeSearchLink(this.league, game)]
    const page = this.boxPages.get(game.id)
    if (page) {
      links.push({ label: 'Box score on npb.jp', url: `${NPB_BASE}/bis/eng/${game.officialDate.slice(0, 4)}/games/${page}.html`, kind: 'source' })
    }
    return { gameId, videos: [], links }
  }

  // ------------------------------------------------------------ team page

  async getTeamPage(teamId: string, season?: number): Promise<TeamPage> {
    const key = keyOfTeamId(teamId, this.farm)
    if (!key) throw new NotFoundError(`Unknown team ${teamId}`)
    const seasons = await this.getSeasons()
    const year = season ?? seasons.current
    const games = await this.games(year)
    const own = games
      .filter((g) => g.home.team.id === teamId || g.away.team.id === teamId)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
    const team = own[0] ? (own[0].home.team.id === teamId ? own[0].home.team : own[0].away.team) : npbTeam(this.id, this.farm, key, year)
    const standings = this.standingsFrom(games, year)

    const [info, roster] = await Promise.all([
      this.teamInfo(key),
      !this.farm && year === seasons.current
        ? this.page(`bis/eng/teams/rst_${key}.html`, TTL.roster, (html) => parseRoster(html)).catch((): NpbRosterEntry[] => [])
        : Promise.resolve([] as NpbRosterEntry[])
    ])
    const names = info?.names.length ? [...info.names].reverse().map((n) => ({ since: n.from, name: n.name })) : undefined
    const standing = standingOf(standings, teamId)
    return {
      team,
      league: this.id,
      season: year,
      ...(info?.stadium && !franchise(key)?.farmOnly ? { venue: info.stadium } : {}),
      ...(standing?.groupName ? { group: standing.groupName } : {}),
      ...(info?.names[0] ? { firstYear: info.names[0].from } : {}),
      standing,
      games: own,
      roster: roster.length ? roster.map((r) => mapRosterEntry(r, teamId, this.now())) : null,
      ...(names && names.length > 1 ? { names } : {})
    }
  }

  /** Two standings pages per earlier season since 2008 (queued politely, past ones cached for 30 days): loaded apart from the team page. */
  async getTeamHistory(teamId: string, season?: number): Promise<TeamSeasonRecord[]> {
    const key = keyOfTeamId(teamId, this.farm)
    if (!key) throw new NotFoundError(`Unknown team ${teamId}`)
    const seasons = await this.getSeasons()
    const year = season ?? seasons.current
    const games = await this.games(year)
    return this.history(key, seasons.seasons.map((s) => s.season), year, games, teamId)
  }

  /**
   * A player's npb.jp page: the English one (active players), else the Japanese one
   * (everyone, read for numbers only). Null when npb.jp has neither.
   */
  async getPlayer(npbId: string): Promise<NpbPlayerPage | null> {
    if (!/^\d{6,10}$/.test(npbId)) return null
    const en = await this.page(`bis/eng/players/${npbId}.html`, TTL.playerEn, (html) => parseNpbPlayerPage(html))
    if (en) return en
    return this.page(`bis/players/${npbId}.html`, TTL.playerJa, (html) => parseNpbPlayerPage(html))
  }

  private teamInfo(key: string): Promise<NpbTeamInfo | null> {
    return this.page(`bis/eng/teams/index_${key}.html`, TTL.team, (html) => parseTeamInfo(html)).catch((): NpbTeamInfo | null => null)
  }

  /**
   * Champions since 1936 from the twelve club pages (their title lists): Japan Series
   * winners, and the Central / Pacific pennants. Until 2006 the Japan Series was played
   * by the two pennant winners, so the loser is the other league's champion.
   */
  /**
   * A season's awards from npb.jp's award pages (4 pages, since 2002). Players come back as
   * `npb-p{id}` with no name: the player service names them (register / English page).
   */
  async getAwards(season?: number): Promise<LeagueAwards | null> {
    if (this.farm) return null
    const year = season ?? (await this.currentSeason())
    if (year < NPB_AWARDS_FIRST) return null
    const current = year >= this.thisYear()
    const pages = await Promise.all(
      NPB_AWARD_PAGES.map((p) => this.page(`award/${year}/${p}.html`, current ? TTL.stats : TTL.past, (html) => parseNpbAwardPage(html, p)).catch(() => []))
    )
    const entries = pages.flat()
    const names = new Map(entries.filter((e) => e.npbId).map((e) => [e.npbId, { id: `npb-p${e.npbId}`, name: '' }]))
    return {
      league: this.id,
      season: year,
      sections: npbAwardSections(this.id, year, entries, names),
      source: { label: 'NPB awards', url: `${NPB_BASE}/award/${year}/` }
    }
  }

  async getLeagueHistory(): Promise<LeagueHistory> {
    if (this.farm) throw new NotFoundError('No competition history for the farm leagues')
    const clubs = await Promise.all(
      NPB_FRANCHISES.filter((f) => !f.farmOnly).map(async (f) => ({ key: f.key, info: await this.teamInfo(f.key) }))
    )
    const rows = new Map<number, LeagueHistorySeason & { central?: TeamRef; pacific?: TeamRef }>()
    const row = (y: number) => {
      let r = rows.get(y)
      if (!r) rows.set(y, (r = { season: y, awards: [] }))
      return r
    }
    const teamIn = (key: string, info: NpbTeamInfo | null, y: number): TeamRef => {
      const base = npbTeam(this.id, false, key, y)
      const era = info?.names.find((n) => y >= n.from && (n.to === null || y <= n.to))
      return era ? { ...base, name: era.name } : base
    }
    for (const { key, info } of clubs) {
      for (const t of info?.titles ?? []) {
        for (const y of titleYears(t.years)) {
          const r = row(y)
          const team = teamIn(key, info, y)
          if (/nippon|japan/i.test(t.label)) r.champion = team
          else if (/central/i.test(t.label)) r.central = team
          else if (/pacific/i.test(t.label)) r.pacific = team
          else if (/1-league/i.test(t.label) && !r.champion) r.champion = team
        }
      }
    }
    const current = await this.currentSeason()
    const final = await this.getPlayoffs(current).catch(() => null)
    const seasons = [...rows.values()]
      .map(({ central, pacific, ...r }) => {
        if (r.season >= 1950 && r.season <= 2006 && r.champion && central && pacific) r.runnerUp = r.champion.id === central.id ? pacific : central
        if (r.season === current && final) {
          const js = final.rounds.at(-1)?.series[0]
          const w = js?.teams.find((x) => x.isWinner)
          const l = js?.teams.find((x) => x !== w)
          if (w && l) Object.assign(r, { runnerUp: l.team, result: `${w.wins}-${l.wins}` })
        }
        r.awards = [
          ...(central ? [{ label: 'Central League', winners: [{ name: central.name, team: central }] }] : []),
          ...(pacific ? [{ label: 'Pacific League', winners: [{ name: pacific.name, team: pacific }] }] : [])
        ]
        return r
      })
      .sort((a, b) => b.season - a.season)
    return {
      league: this.id,
      championLabel: 'Japan Series',
      columns: ['Central League', 'Pacific League'],
      seasons,
      // The table counts Japan Series titles (1950 on), not the one-league era.
      titles: titleTable(seasons.filter((s) => s.season >= 1950)),
      updatedAt: this.now().toISOString()
    }
  }

  async getTeamTitles(teamId: string): Promise<TeamTitle[]> {
    const key = keyOfTeamId(teamId, this.farm)
    if (!key || this.farm) return []
    const info = await this.teamInfo(key)
    return (info?.titles ?? []).map((t) => ({ ...t, label: titleLabel(t.label) }))
  }

  /**
   * Season records from the official standings pages (one or two requests a season,
   * cached), instead of every month of every season.
   */
  private async history(key: string, years: number[], current: number, games: Game[], teamId: string): Promise<TeamSeasonRecord[]> {
    const pages = this.farm ? (y: number) => (y >= 2026 ? ['std_2e', 'std_2c', 'std_2w'] : ['std_2e', 'std_2w']) : () => ['std_c', 'std_p']
    const out: TeamSeasonRecord[] = []
    for (const y of years) {
      if (y === current) {
        const row = standingOf(this.standingsFrom(games, y), teamId)
        if (row && row.wins + row.losses) {
          out.push({ season: y, wins: row.wins, losses: row.losses, pct: row.pct, runsScored: row.runsScored, runsAllowed: row.runsAllowed })
        }
        continue
      }
      try {
        const records = (
          await Promise.all(
            pages(y).map((p) =>
              this.page(`bis/eng/${y}/stats/${p}.html`, y < this.thisYear() ? TTL.past : TTL.month, (html) => parseStandingsRecords(html, franchiseByName))
            )
          )
        ).flat()
        const r = records.find((x) => x.key === key)
        if (!r) continue
        const pct = r.wins + r.losses ? r.wins / (r.wins + r.losses) : 0
        const name = npbTeam(this.id, this.farm, key, y).name
        out.push({
          season: y,
          wins: r.wins,
          losses: r.losses,
          pct: pct >= 1 ? '1.000' : pct.toFixed(3).replace(/^0/, ''),
          ...(name !== npbTeam(this.id, this.farm, key, current).name ? { name } : {})
        })
      } catch {
        // a missing season is left out
      }
    }
    return out
  }
}

/** Franchise key of a team id (`npb-db`, `npbf-db`). */
function keyOf(teamId: string): string | null {
  return /^npbf?-([a-z]{1,2})$/.exec(teamId)?.[1] ?? null
}

function lineFromInnings(innings: { away: (number | null)[]; home: (number | null)[] }, totals: { away: [number, number, number]; home: [number, number, number] } | null): LineScore | null {
  const n = Math.max(innings.away.length, innings.home.length)
  if (!n || !totals) return null
  return {
    scheduledInnings: 9,
    innings: Array.from({ length: n }, (_, i) => ({ num: i + 1, away: { runs: innings.away[i] ?? null }, home: { runs: innings.home[i] ?? null } })),
    totals: {
      away: { runs: totals.away[0], hits: totals.away[1], errors: totals.away[2] },
      home: { runs: totals.home[0], hits: totals.home[1], errors: totals.home[2] }
    }
  }
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }

function ageOn(born: string, now: Date): number | undefined {
  const m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})$/.exec(born.trim())
  if (!m) return undefined
  const month = MONTHS[m[1]!.toLowerCase()]
  if (month === undefined) return undefined
  const birth = new Date(Date.UTC(Number(m[3]), month, Number(m[2])))
  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  if (now.getUTCMonth() < month || (now.getUTCMonth() === month && now.getUTCDate() < birth.getUTCDate())) age--
  return age
}

const GROUP_POS: Record<NpbRosterEntry['group'], string> = { pitchers: 'P', catchers: 'C', infielders: 'IF', outfielders: 'OF' }

function mapRosterEntry(r: NpbRosterEntry, teamId: string, now: Date): RosterPlayer {
  const [last, first] = r.name.split(',').map((s) => s.trim())
  const name = first ? `${first} ${last}` : r.name
  const status = r.note && /^(Traded|Sent|Released|Retired|Transferred|Waived)/i.test(r.note) ? r.note.replace(/\.$/, '') : undefined
  return {
    player: { id: r.playerPage ? `npb-p${r.playerPage}` : `${teamId}-${r.number}-${last}`, name },
    ...(r.number ? { number: r.number } : {}),
    position: GROUP_POS[r.group],
    group: r.group,
    ...(r.bats ? { bats: r.bats } : {}),
    ...(r.throws ? { throws: r.throws } : {}),
    ...(ageOn(r.born, now) !== undefined ? { age: ageOn(r.born, now) } : {}),
    ...(status ? { status } : {})
  }
}

/** "'36(fall), '51, '00" -> [1936, 1951, 2000] (the site's titles start in 1936). */
export function titleYears(text: string): number[] {
  const years = [...text.matchAll(/'(\d{2})/g)].map((m) => {
    const yy = Number(m[1])
    return yy >= 36 ? 1900 + yy : 2000 + yy
  })
  return [...new Set(years)]
}

function titleLabel(label: string): string {
  if (/nippon|japan/i.test(label)) return 'Japan Series titles'
  if (/1-league/i.test(label)) return 'Japanese Baseball League titles (1936–49)'
  return label.replace(/Champions$/i, 'pennants')
}
