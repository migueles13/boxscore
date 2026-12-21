/**
 * KboProvider: the KBO League through eng.koreabaseball.com, the league's English site
 * (ASP.NET pages; robots.txt allows them). The Korean site's robots.txt shuts out every
 * crawler, so it is never read. What the English site has:
 *  - month schedules (game type, time, venue, score), reached with the page's own
 *    "previous/next month" postbacks, walked one month at a time and cached;
 *  - day scoreboards (line score, R-H-E-B, winning/losing/saving pitcher, state while
 *    the game is on), one GET per date;
 *  - standings on any date since 2010 (after the postseason the site ranks the Korean
 *    Series champion first: the league history reads it from there);
 *  - full player stats of the current season, per team and in pages of 20.
 * No box scores, play-by-play or older seasons' player lists. Requests go one at a time
 * with a pause between them, and everything is cached.
 */
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { addDays, dateKeyInTz } from '@shared/time'
import { deriveRates, parseInnings, qualifierText, qualifies } from '@shared/stats'
import type {
  Boxscore,
  Game,
  GameDetail,
  GameMedia,
  GameStatus,
  GameType,
  LeagueCalendar,
  LeagueHistory,
  LeagueHistorySeason,
  LeagueSeasons,
  LeagueStats,
  LineScore,
  LiveState,
  Playoffs,
  StatGroup,
  StatLine,
  StatRow,
  Standings,
  TeamPage,
  TeamRef,
  TeamSeasonRecord,
  TeamTitle
} from '@shared/types'
import type { LeagueProvider } from '../types'
import type { TtlCache } from '../../lib/cache'
import { fetchText } from '../../lib/http'
import { NotFoundError } from '../../lib/errors'
import { createLogger } from '../../lib/log'
import { buildPlayoffs, type PlayoffStage } from '../playoffs'
import { youtubeSearchLink } from '../media'
import { mapCalendarFromGames } from '../calendar'
import { formatGb, gamesBehind, sortGames } from '../mlbStats/mappers'
import { buildTeamPage, type TeamPageSource } from '../teamPage'
import { titlesForTeam } from '../history'
import {
  formFields,
  KBO_BASE,
  KBO_FORM,
  KBO_STATS_PAGE_SIZE,
  parseSchedule,
  parseScheduleMonth,
  parseScoreboard,
  parseStandings,
  parseTeamStats,
  type KboScheduleGame,
  type KboScoreboardGame,
  type KboStandingRow,
  type KboStatLine
} from './parse'
import { KBO_CODES, codeOfTeamId, kboCode, kboTeam, venueName } from './teams'

const log = createLogger('kbo')

export const SEOUL = 'Asia/Seoul'
/** First season of the English site's standings and schedules. */
export const KBO_FIRST_SEASON = 2010

const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const TTL = {
  monthPast: 365 * DAY,
  monthCurrent: 10 * MIN,
  monthFuture: 12 * HOUR,
  scoreboardLive: 30 * SEC,
  scoreboardToday: 3 * MIN,
  scoreboardPast: 60 * DAY,
  standingsCurrent: 15 * MIN,
  standingsPast: 365 * DAY,
  stats: 6 * HOUR
}

/** Months a season can have games in (exhibitions in March, the Korean Series into November). */
const SEASON_MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11]

interface Page {
  status: number
  text: string
  cookie: string
}
type Fetcher = (url: string, form?: Record<string, string>, cookie?: string) => Promise<Page>

/** One request at a time, with a pause between them. */
let queue: Promise<unknown> = Promise.resolve()
const GAP_MS = 300
function politeFetch(url: string, form?: Record<string, string>, cookie?: string): Promise<Page> {
  const run = queue.then(async () => {
    try {
      const res = await fetchText(url, {
        accept: 'text/html',
        timeoutMs: 20_000,
        ...(form
          ? {
              method: 'POST' as const,
              body: new URLSearchParams(form).toString(),
              headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) }
            }
          : cookie
            ? { headers: { Cookie: cookie } }
            : {})
      })
      const set = res.headers.getSetCookie?.() ?? []
      return { status: res.status, text: res.text, cookie: set.map((c) => c.split(';')[0]).join('; ') || cookie || '' }
    } finally {
      await new Promise((r) => setTimeout(r, GAP_MS))
    }
  })
  queue = run.catch(() => undefined)
  return run
}

/** Local Korean time (no daylight saving) -> ISO instant. */
export function seoulInstant(date: string, time?: string | null): { iso: string; tbd: boolean } {
  const m = time ? /^(\d{1,2}):(\d{2})$/.exec(time) : null
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number]
  const h = m ? Number(m[1]) : 18
  const min = m ? Number(m[2]) : 30
  return { iso: new Date(Date.UTC(y, mo - 1, d, h - 9, min)).toISOString(), tbd: !m }
}

/** The site's game type -> app game type and postseason round name. */
export function kboStage(type: string): { gameType: GameType; stage?: string; game?: number } {
  const t = type.trim()
  const game = Number(/game\s*(\d+)/i.exec(t)?.[1]) || undefined
  if (/^regular/i.test(t)) return { gameType: 'regular' }
  if (/tie-?break/i.test(t)) return { gameType: 'regular', stage: 'Tiebreaker' }
  if (/wild\s*card/i.test(t)) return { gameType: 'postseason', stage: 'Wild Card', ...(game ? { game } : {}) }
  if (/semi/i.test(t)) return { gameType: 'postseason', stage: 'Semi-playoff', ...(game ? { game } : {}) }
  if (/korean series/i.test(t)) return { gameType: 'postseason', stage: 'Korean Series', ...(game ? { game } : {}) }
  if (/play-?off/i.test(t)) return { gameType: 'postseason', stage: 'Playoff', ...(game ? { game } : {}) }
  if (/all-?star/i.test(t)) return { gameType: 'allstar' }
  if (/exhibition|pre-?season/i.test(t)) return { gameType: 'spring' }
  return { gameType: 'exhibition' }
}

const ROUND_ORDER = ['Wild Card', 'Semi-playoff', 'Playoff', 'Korean Series']

/** Schedule status from the month page (the scoreboard refines today's and yesterday's games). */
export function scheduleStatus(g: KboScheduleGame, today: string): { status: GameStatus; detail: string } {
  if (g.awayRuns !== null && g.homeRuns !== null) return { status: 'final', detail: 'Final' }
  if (g.note && /postpon|cancel|rain|suspend/i.test(g.note)) {
    const suspended = /suspend/i.test(g.note)
    return { status: suspended ? 'suspended' : 'postponed', detail: suspended ? 'Suspended' : /cancel/i.test(g.note) ? 'Cancelled' : 'Postponed' }
  }
  return g.date < addDays(today, -1) ? { status: 'postponed', detail: 'Not played' } : { status: 'scheduled', detail: 'Scheduled' }
}

/** Scoreboard state -> status ("FINAL", "18:30", "CANCELED", "TOP 5"...). */
export function scoreboardStatus(state: string): { status: GameStatus; detail: string } {
  const s = state.trim()
  if (/^final/i.test(s)) return { status: 'final', detail: 'Final' }
  if (!s || /^\d{1,2}:\d{2}$/.test(s) || /^(pre|before|scheduled)/i.test(s)) return { status: 'scheduled', detail: 'Scheduled' }
  if (/cancel|postpon|rain/i.test(s)) return { status: 'postponed', detail: /cancel/i.test(s) ? 'Cancelled' : 'Postponed' }
  if (/suspend/i.test(s)) return { status: 'suspended', detail: 'Suspended' }
  return { status: 'live', detail: s.replace(/\b\w+/g, (w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()) }
}

interface KboGameRow {
  game: Game
  raw: KboScheduleGame
}

export class KboProvider implements LeagueProvider {
  readonly id
  readonly capabilities = {
    liveBases: false,
    pitchByPitch: false,
    boxscore: false,
    linescore: true
  }

  /** Where the month walk stands: the last schedule page and its form, in this session. */
  private cursor: { y: number; m: number; html: string; cookie: string } | null = null
  private walking: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly league: LeagueDef,
    private readonly cache: TtlCache,
    private readonly now: () => Date = () => new Date(),
    private readonly fetcher: Fetcher = politeFetch
  ) {
    this.id = league.id
  }

  ownsGame(gameId: string): boolean {
    return /^kbo-\d{8}-[a-z]{2}-[a-z]{2}-\d$/.test(gameId)
  }

  private today(): string {
    return dateKeyInTz(this.now(), SEOUL)
  }

  /** The season of the last games: until March the one that ended last autumn. */
  private currentSeason(): number {
    const today = this.today()
    const year = Number(today.slice(0, 4))
    return Number(today.slice(5, 7)) >= 3 ? year : year - 1
  }

  private async get(path: string): Promise<Page> {
    const res = await this.fetcher(`${KBO_BASE}${path}`)
    if (res.status >= 400) throw new Error(`HTTP ${res.status} for ${KBO_BASE}${path}`)
    return res
  }

  private async post(path: string, html: string, cookie: string, extra: Record<string, string>): Promise<Page> {
    const res = await this.fetcher(`${KBO_BASE}${path}`, { ...formFields(html), ...extra }, cookie)
    if (res.status >= 400) throw new Error(`HTTP ${res.status} for ${KBO_BASE}${path}`)
    return res
  }

  // ------------------------------------------------------------ month schedules

  private monthTtl(y: number, m: number): number {
    const ym = this.today().slice(0, 7)
    const key = `${y}-${String(m).padStart(2, '0')}`
    return key < ym ? TTL.monthPast : key === ym ? TTL.monthCurrent : TTL.monthFuture
  }

  private monthKey = (y: number, m: number) => `kbo:month:${y}-${String(m).padStart(2, '0')}`

  private async month(y: number, m: number): Promise<KboScheduleGame[]> {
    return this.cache.get(this.monthKey(y, m), this.monthTtl(y, m), () => this.walkTo(y, m), { persist: true })
  }

  /**
   * The schedule page opens on this month; any other is reached with its previous/next
   * buttons, one postback per month (the site has no other way). Every month walked
   * past is cached too, so the walk is paid once.
   */
  private walkTo(y: number, m: number): Promise<KboScheduleGame[]> {
    const run = this.walking.then(async () => {
      const target = y * 12 + m
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!this.cursor) {
          const first = await this.get('/Schedule/DailySchedule.aspx')
          const at = parseScheduleMonth(first.text)
          if (!at) throw new Error('KBO schedule page without a month')
          this.cursor = { y: at[0], m: at[1], html: first.text, cookie: first.cookie }
        }
        let guard = 0
        while (this.cursor.y * 12 + this.cursor.m !== target && guard++ < 400) {
          const back = this.cursor.y * 12 + this.cursor.m > target
          const button = back ? 'btnBefore' : 'btnNext'
          const res = await this.post('/Schedule/DailySchedule.aspx', this.cursor.html, this.cursor.cookie, {
            [`${KBO_FORM}${button}.x`]: '8',
            [`${KBO_FORM}${button}.y`]: '8'
          })
          const at = parseScheduleMonth(res.text)
          const expected = this.cursor.y * 12 + this.cursor.m + (back ? -1 : 1)
          if (!at || at[0] * 12 + at[1] !== expected) {
            // The form went stale (session ended): start again from the first page.
            log.warn(`month walk lost its place at ${this.cursor.y}-${this.cursor.m}`)
            this.cursor = null
            break
          }
          this.cursor = { y: at[0], m: at[1], html: res.text, cookie: res.cookie || this.cursor.cookie }
          if (this.cursor.y * 12 + this.cursor.m !== target) {
            this.cache.set(this.monthKey(at[0], at[1]), parseSchedule(res.text), this.monthTtl(at[0], at[1]), { persist: true })
          }
        }
        if (this.cursor && this.cursor.y * 12 + this.cursor.m === target) return parseSchedule(this.cursor.html)
      }
      throw new Error(`Could not reach the KBO schedule of ${y}-${m}`)
    })
    this.walking = run.catch(() => undefined)
    return run
  }

  private async rows(season: number): Promise<KboGameRow[]> {
    const thisMonth = this.today().slice(0, 7)
    // The current season's months past November do not exist yet; later ones are listed once published.
    const months = SEASON_MONTHS.filter((m) => season < Number(thisMonth.slice(0, 4)) || `${season}-${String(m).padStart(2, '0')}` <= addMonth(thisMonth, 7))
    const lists: KboScheduleGame[][] = []
    // Nearest months first: the walk starts at this month.
    for (const m of [...months].reverse()) lists.unshift(await this.month(season, m).catch(() => []))
    const today = this.today()
    const out: KboGameRow[] = []
    const seen = new Map<string, number>()
    for (const raw of lists.flat()) {
      const away = kboCode(raw.away)
      const home = kboCode(raw.home)
      if (!away || !home) continue
      const base = `kbo-${raw.date.replace(/-/g, '')}-${away.toLowerCase()}-${home.toLowerCase()}`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      out.push({ raw, game: this.mapGame(season, `${base}-${n}`, raw, away, home, today, n) })
    }
    return out
  }

  private mapGame(season: number, id: string, raw: KboScheduleGame, away: string, home: string, today: string, n: number): Game {
    const stage = kboStage(raw.type)
    const start = seoulInstant(raw.date, raw.time)
    const { status, detail } = scheduleStatus(raw, today)
    const final = status === 'final'
    return {
      id,
      league: this.id,
      gameType: stage.gameType,
      gameTypeCode: raw.type,
      startTime: start.iso,
      startTimeTbd: start.tbd,
      officialDate: raw.date,
      status,
      statusDetail: detail,
      away: { team: kboTeam(this.id, away, season), score: final ? raw.awayRuns : null, ...(final ? { isWinner: raw.awayRuns! > raw.homeRuns! } : {}) },
      home: { team: kboTeam(this.id, home, season), score: final ? raw.homeRuns : null, ...(final ? { isWinner: raw.homeRuns! > raw.awayRuns! } : {}) },
      ...(raw.venue ? { venue: { name: venueName(raw.venue), timeZone: SEOUL } } : {}),
      scheduledInnings: 9,
      ...(stage.stage ? { seriesDescription: stage.stage, description: stage.stage } : {}),
      ...(stage.game ? { seriesGameNumber: stage.game } : {}),
      ...(n > 1 ? { doubleHeader: { gameNumber: n } } : {})
    }
  }

  private async games(season: number): Promise<Game[]> {
    return (await this.rows(season)).map((r) => r.game)
  }

  // ------------------------------------------------------------ day scoreboards

  private async scoreboard(date: string): Promise<KboScoreboardGame[]> {
    const today = this.today()
    return this.cache.get(
      `kbo:scoreboard:${date}`,
      (games: KboScoreboardGame[]) =>
        date < addDays(today, -1)
          ? TTL.scoreboardPast
          : games.some((g) => scoreboardStatus(g.state).status === 'live')
            ? TTL.scoreboardLive
            : TTL.scoreboardToday,
      async () => parseScoreboard((await this.get(`/Schedule/Scoreboard.aspx?searchDate=${date}`)).text),
      { persist: true }
    )
  }

  /** Games of a date with the scoreboard's state laid over (live inning, final score, line score). */
  private async withScoreboard(date: string, games: Game[]): Promise<Game[]> {
    if (!games.length) return games
    const board = await this.scoreboard(date).catch(() => [] as KboScoreboardGame[])
    const used = new Set<number>()
    return games.map((g) => {
      const i = board.findIndex((b, k) => !used.has(k) && kboCode(b.away) === codeOfTeamId(g.away.team.id) && kboCode(b.home) === codeOfTeamId(g.home.team.id))
      if (i < 0) return g
      used.add(i)
      return applyScoreboard(g, board[i]!)
    })
  }

  async getSchedule(date: string): Promise<Game[]> {
    const year = Number(date.slice(0, 4))
    if (year < KBO_FIRST_SEASON) return []
    const games = (await this.games(year)).filter((g) => g.officialDate === date)
    // Recent days: the scoreboard knows the live state and today's final scores first.
    const today = this.today()
    const fresh = date >= addDays(today, -1) && date <= today ? await this.withScoreboard(date, games) : games
    return sortGames(fresh)
  }

  private async findGame(gameId: string): Promise<KboGameRow> {
    const m = /^kbo-(\d{4})(\d{2})(\d{2})-/.exec(gameId)
    if (!m) throw new NotFoundError(`Unknown game id ${gameId}`)
    const season = Number(m[1])
    const hit = (await this.rows(season)).find((r) => r.game.id === gameId)
    if (!hit) throw new NotFoundError(`Game ${gameId} not found`)
    return hit
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const { game: base } = await this.findGame(gameId)
    const today = this.today()
    const game = base.officialDate <= today ? (await this.withScoreboard(base.officialDate, [base]))[0]! : base
    return {
      game,
      live: null,
      linescore: game.linescore ?? null,
      boxscore: null,
      plays: [],
      capabilities: this.capabilities,
      updatedAt: this.now().toISOString()
    }
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    throw new NotFoundError(`No live details for ${gameId}: the KBO's English site has the line score only`)
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    throw new NotFoundError(`No box score for ${gameId}: the KBO's English site has none`)
  }

  // ------------------------------------------------------------ standings

  private async standingRows(season: number): Promise<KboStandingRow[]> {
    const current = season === this.currentSeason() && this.today() < `${season}-12-01`
    const date = current ? this.today() : `${season}-12-14`
    return this.cache.get(
      `kbo:standings:${season}:${current ? 'live' : 'final'}`,
      current ? TTL.standingsCurrent : TTL.standingsPast,
      async () => parseStandings((await this.get(`/Standings/TeamStandings.aspx?searchDate=${date}`)).text),
      { persist: true }
    )
  }

  async getStandings(season?: number): Promise<Standings> {
    const year = season ?? this.currentSeason()
    const rows = (await this.standingRows(year)).filter((r) => kboCode(r.team))
    // The regular-season table: by winning percentage (ties do not count), whatever the
    // site's final ranking after the postseason says.
    const pct = (r: KboStandingRow) => (r.wins + r.losses ? r.wins / (r.wins + r.losses) : 0)
    const sorted = [...rows].sort((a, b) => pct(b) - pct(a) || b.wins - a.wins)
    const leader = sorted[0]
    return {
      league: this.id,
      season: year,
      groups: sorted.length
        ? [
            {
              id: 'kbo',
              name: 'KBO League',
              playoffSpots: 5,
              rows: sorted.map((r, i) => ({
                team: kboTeam(this.id, kboCode(r.team)!, year),
                rank: i > 0 && pct(r) === pct(sorted[i - 1]!) ? i : i + 1,
                wins: r.wins,
                losses: r.losses,
                ...(r.ties ? { ties: r.ties } : {}),
                pct: pct(r).toFixed(3).replace(/^0/, ''),
                gb: leader ? formatGb(gamesBehind(leader, r)) : '-',
                ...(r.streak ? { streak: r.streak } : {}),
                ...(r.home ? { home: r.home } : {}),
                ...(r.away ? { away: r.away } : {}),
                runsScored: 0,
                runsAllowed: 0,
                runDiff: 0
              }))
            }
          ]
        : [],
      source: 'api',
      updatedAt: this.now().toISOString()
    }
  }

  // ------------------------------------------------------------ playoffs and history

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = season ?? this.currentSeason()
    const post = (await this.games(year)).filter((g) => g.gameType === 'postseason')
    if (!post.length) return null
    const stages: PlayoffStage[] = ROUND_ORDER.map((name) => ({
      id: `kbo-${year}-${name.toLowerCase().replace(/\W+/g, '-')}`,
      name,
      games: post.filter((g) => g.seriesDescription === name)
    })).filter((s) => s.games.length)
    return buildPlayoffs(this.id, year, stages, this.now())
  }

  /**
   * Champions from the final standings: after the postseason the site ranks the Korean
   * Series winner first and the loser second (one page a season).
   */
  async getLeagueHistory(): Promise<LeagueHistory> {
    const today = this.today()
    const seasons: number[] = []
    for (let y = this.currentSeason(); y >= KBO_FIRST_SEASON; y--) if (today >= `${y}-12-01`) seasons.push(y)
    const list: LeagueHistorySeason[] = []
    for (let i = 0; i < seasons.length; i += 4) {
      const chunk = await Promise.all(
        seasons.slice(i, i + 4).map(async (season): Promise<LeagueHistorySeason> => {
          const rows = await this.standingRows(season).catch(() => [] as KboStandingRow[])
          const at = (rank: number) => {
            const code = kboCode(rows.find((r) => r.rank === rank)?.team ?? '')
            return code ? kboTeam(this.id, code, season) : undefined
          }
          const champion = at(1)
          const runnerUp = at(2)
          return { season, ...(champion ? { champion } : {}), ...(runnerUp ? { runnerUp } : {}), awards: [] }
        })
      )
      list.push(...chunk)
    }
    const titles = new Map<string, { team: TeamRef; count: number; years: number[] }>()
    for (const s of list) {
      if (!s.champion) continue
      const t = titles.get(s.champion.id) ?? { team: kboTeam(this.id, codeOfTeamId(s.champion.id)!, this.currentSeason()), count: 0, years: [] }
      t.count++
      t.years.push(s.season)
      titles.set(s.champion.id, t)
    }
    return {
      league: this.id,
      championLabel: 'Korean Series',
      columns: [],
      seasons: list,
      titles: [...titles.values()].sort((a, b) => b.count - a.count || Math.max(...b.years) - Math.max(...a.years)),
      updatedAt: this.now().toISOString()
    }
  }

  async getTeamTitles(teamId: string): Promise<TeamTitle[]> {
    const history = await this.getLeagueHistory()
    return titlesForTeam(history, teamId, `Korean Series titles (since ${KBO_FIRST_SEASON})`, async () => null)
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
    if (!codeOfTeamId(teamId)) throw new NotFoundError(`Unknown team ${teamId}`)
    return buildTeamPage(this.teamSource, teamId, season)
  }

  /** Season by season from the standings pages (one a season), not the schedules. */
  async getTeamHistory(teamId: string): Promise<TeamSeasonRecord[]> {
    const code = codeOfTeamId(teamId)
    if (!code) return []
    const out: TeamSeasonRecord[] = []
    const years: number[] = []
    for (let y = this.currentSeason(); y >= KBO_FIRST_SEASON; y--) years.push(y)
    for (let i = 0; i < years.length; i += 4) {
      const chunk = await Promise.all(
        years.slice(i, i + 4).map(async (y) => {
          const row = (await this.standingRows(y).catch(() => [] as KboStandingRow[])).find((r) => kboCode(r.team) === code)
          if (!row) return null
          const team = kboTeam(this.id, code, y)
          const today = kboTeam(this.id, code, this.currentSeason())
          const rec: TeamSeasonRecord = {
            season: y,
            wins: row.wins,
            losses: row.losses,
            pct: (row.wins + row.losses ? row.wins / (row.wins + row.losses) : 0).toFixed(3).replace(/^0/, ''),
            ...(team.name !== today.name ? { name: team.name } : {})
          }
          return rec
        })
      )
      for (const r of chunk) if (r) out.push(r)
    }
    return out
  }

  async getTeams(season?: number): Promise<TeamRef[]> {
    const year = season ?? this.currentSeason()
    return KBO_CODES.map((c) => kboTeam(this.id, c, year)).sort((a, b) => a.name.localeCompare(b.name))
  }

  async getSeasons(): Promise<LeagueSeasons> {
    const current = this.currentSeason()
    const seasons = []
    for (let y = current; y >= KBO_FIRST_SEASON; y--) seasons.push({ season: y, label: seasonLabel(this.league, y) })
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const year = season ?? this.currentSeason()
    return { league: this.id, season: year, days: mapCalendarFromGames(await this.games(year)) }
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const { game } = await this.findGame(gameId)
    return {
      gameId,
      videos: [],
      links: [
        youtubeSearchLink(this.league, game),
        { label: 'Scoreboard at eng.koreabaseball.com', url: `${KBO_BASE}/Schedule/Scoreboard.aspx?searchDate=${game.officialDate}`, kind: 'source' }
      ]
    }
  }

  // ------------------------------------------------------------ player stats

  /**
   * Every player of the current season: per team, two column pages (batting: AVG...SF,
   * then BB...OPS), 20 players a page. Earlier seasons have only the top-20 leader
   * lists on the English site, so they are not offered.
   */
  async getStats(group: StatGroup, season?: number): Promise<LeagueStats> {
    const year = season ?? this.currentSeason()
    if (year !== this.currentSeason()) {
      throw new NotFoundError(`The KBO's English site has full player stats for the current season only (${this.currentSeason()})`)
    }
    // After the season the lists no longer change: kept a month.
    const ttl = this.today() >= `${year}-12-01` ? TTL.standingsPast / 12 : TTL.stats
    const rows = await this.cache.get(`kbo:stats:${year}:${group}`, ttl, () => this.loadStats(group, year), { persist: true })
    return {
      league: this.id,
      season: year,
      group,
      rows,
      qualifier: qualifierText(group),
      columns: KBO_STATS_COLUMNS[group],
      updatedAt: this.now().toISOString()
    }
  }

  private async loadStats(group: StatGroup, year: number): Promise<StatRow[]> {
    const standings = await this.getStandings(year).catch(() => null)
    const played = new Map<string, number>()
    for (const r of standings?.groups[0]?.rows ?? []) played.set(r.team.id, r.wins + r.losses + (r.ties ?? 0))
    const pages = group === 'hitting' ? ['BattingByTeams', 'BattingByTeams02'] : ['PitchingByTeams', 'PitchingByTeams02']
    const out: StatRow[] = []
    for (const code of KBO_CODES) {
      const byPlayer = new Map<string, KboStatLine>()
      for (const page of pages) {
        for (const line of await this.teamStatPages(`/stats/${page}.aspx?codeTeam=${code}`, code)) {
          const prev = byPlayer.get(line.pcode)
          byPlayer.set(line.pcode, prev ? { ...prev, cells: { ...prev.cells, ...line.cells } } : line)
        }
      }
      const team = kboTeam(this.id, code, year)
      for (const line of byPlayer.values()) {
        const stats = kboStatLine(group, line.cells)
        out.push({
          player: { name: kboPlayerName(line.name) },
          team: { id: team.id, abbreviation: team.abbreviation, name: team.name },
          ...(group === 'pitching' ? { position: 'P' } : {}),
          qualified: qualifies(group, stats, played.get(team.id) ?? 0),
          stats
        })
      }
    }
    return out
  }

  /** A team's list, page after page while each one is full. */
  private async teamStatPages(path: string, code: string): Promise<KboStatLine[]> {
    const first = await this.get(path)
    let lines = parseTeamStats(first.text)
    let last = first
    for (let page = 2; lines.length === (page - 1) * KBO_STATS_PAGE_SIZE && page <= 6; page++) {
      const next = await this.post(path, last.text, last.cookie || first.cookie, { [`${KBO_FORM}PAGE_NO`]: String(page), [`${KBO_FORM}hdTeamCD`]: code })
      // The postback must carry the team again, or it pages through the whole league.
      const more = parseTeamStats(next.text).filter((l) => kboCode(l.team) === code && !lines.some((x) => x.pcode === l.pcode))
      if (!more.length) break
      lines = [...lines, ...more]
      last = next
    }
    return lines
  }
}

// ---------------------------------------------------------------- mapping (pure)

function addMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

/** "KIM Do Yeong" -> "Do Yeong Kim", "CASTRO Harold" -> "Harold Castro" (the site writes the family name first, in capitals). */
export function kboPlayerName(name: string): string {
  const m = /^([A-Z][A-Z'-]+(?:\s[A-Z][A-Z'-]+)*)\s+(.+)$/.exec(name.trim())
  if (!m || m[2] === m[2]!.toUpperCase()) return name.trim()
  const family = m[1]!.toLowerCase().replace(/(^|[\s'-])\w/g, (c) => c.toUpperCase())
  return `${m[2]} ${family}`
}

export function applyScoreboard(g: Game, b: KboScoreboardGame): Game {
  const { status, detail } = scoreboardStatus(b.state)
  const scored = (status === 'final' || status === 'live') && b.awayRuns !== null && b.homeRuns !== null
  const linescore = mapLinescore(b)
  const ref = (name: string | null) => (name ? { id: `kbo-p-${name}`, name: kboPlayerName(name) } : undefined)
  const decisions =
    status === 'final' && (b.winner || b.loser)
      ? {
          ...(b.winner ? { winner: ref(b.winner)! } : {}),
          ...(b.loser ? { loser: ref(b.loser)! } : {}),
          ...(b.save ? { save: ref(b.save)! } : {})
        }
      : null
  return {
    ...g,
    status,
    statusDetail: detail,
    away: {
      ...g.away,
      score: scored ? b.awayRuns : null,
      ...(linescore ? { hits: linescore.totals.away.hits, errors: linescore.totals.away.errors } : {}),
      ...(status === 'final' ? { isWinner: b.awayRuns! > b.homeRuns! } : {})
    },
    home: {
      ...g.home,
      score: scored ? b.homeRuns : null,
      ...(linescore ? { hits: linescore.totals.home.hits, errors: linescore.totals.home.errors } : {}),
      ...(status === 'final' ? { isWinner: b.homeRuns! > b.awayRuns! } : {})
    },
    ...(linescore ? { linescore } : {}),
    ...(decisions ? { decisions } : {}),
    ...(status === 'live' ? { inning: liveInning(b) } : {})
  }
}

function liveInning(b: KboScoreboardGame): Game['inning'] {
  const n = Math.max(b.innings.away.length, b.innings.home.length, 1)
  // The home side's cell of the last inning is filled once its half has started.
  const half: 'top' | 'bottom' = b.innings.home[n - 1] !== undefined && b.innings.home[n - 1] !== null ? 'bottom' : 'top'
  const ord = n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`
  return { number: n, half, state: half, ordinal: ord }
}

export function mapLinescore(b: KboScoreboardGame): LineScore | null {
  if (!b.totals) return null
  const n = Math.max(b.innings.away.length, b.innings.home.length)
  if (!n) return null
  return {
    scheduledInnings: 9,
    innings: Array.from({ length: n }, (_, i) => ({
      num: i + 1,
      away: { runs: b.innings.away[i] ?? null },
      home: { runs: b.innings.home[i] ?? null }
    })),
    totals: {
      away: { runs: b.totals.away.r, hits: b.totals.away.h, errors: b.totals.away.e },
      home: { runs: b.totals.home.r, hits: b.totals.home.h, errors: b.totals.home.e }
    }
  }
}

export const KBO_STATS_COLUMNS: Record<StatGroup, string[]> = {
  hitting: ['g', 'pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'tb', 'rbi', 'sb', 'cs', 'sf', 'bb', 'hbp', 'so', 'avg', 'obp', 'slg', 'ops'],
  pitching: ['g', 'w', 'l', 'era', 'sv', 'hld', 'cg', 'sho', 'ip', 'h', 'hr', 'r', 'er', 'bb', 'hbp', 'so', 'whip', 'k9', 'bb9']
}

const HITTING: Record<string, string> = {
  G: 'g',
  PA: 'pa',
  AB: 'ab',
  R: 'r',
  H: 'h',
  '2B': '2b',
  '3B': '3b',
  HR: 'hr',
  TB: 'tb',
  RBI: 'rbi',
  SB: 'sb',
  CS: 'cs',
  SAC: 'sh',
  SF: 'sf',
  BB: 'bb',
  IBB: 'ibb',
  HBP: 'hbp',
  SO: 'so',
  GIDP: 'gidp'
}
const PITCHING: Record<string, string> = {
  G: 'g',
  CG: 'cg',
  SHO: 'sho',
  W: 'w',
  L: 'l',
  SV: 'sv',
  HLD: 'hld',
  PA: 'bf',
  NP: 'np',
  H: 'h',
  HR: 'hr',
  BB: 'bb',
  IBB: 'ibb',
  HBP: 'hbp',
  SO: 'so',
  WP: 'wp',
  BK: 'bk',
  R: 'r',
  ER: 'er'
}

export function kboStatLine(group: StatGroup, cells: Record<string, string>): StatLine {
  const map = group === 'hitting' ? HITTING : PITCHING
  const out: StatLine = {}
  for (const [label, key] of Object.entries(map)) {
    const raw = cells[label]
    const v = Number(raw)
    if (raw !== undefined && raw !== '' && raw !== '-' && Number.isFinite(v)) out[key] = v
  }
  if (group === 'pitching') {
    // "61 2/3" on the site.
    const ip = parseKboInnings(cells.IP)
    if (ip !== undefined) out.ip = ip
  }
  return deriveRates(group, out)
}

/** "61 2/3", "61.2", "2/3" -> innings as a number (61 2/3 = 61.667, as parseInnings gives). */
export function parseKboInnings(text: string | undefined): number | undefined {
  if (!text) return undefined
  const m = /^(\d+)?\s*(?:(\d)\/3)?$/.exec(text.trim())
  if (m && (m[1] || m[2])) return parseInnings(`${m[1] ?? 0}.${m[2] ?? 0}`)
  return parseInnings(text)
}
