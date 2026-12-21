/**
 * BsmProvider: the German top league (Deutsche Baseball Liga, formerly
 * 1. Baseball-Bundesliga) through the free calls of the DBV Baseball-Softball-Manager.
 * Box scores need an API key, so games carry scores only.
 */
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { dateKeyInTz } from '@shared/time'
import type {
  Boxscore,
  Game,
  GameDetail,
  GameMedia,
  LeagueCalendar,
  LeagueSeasons,
  LiveState,
  Playoffs,
  Standings,
  TeamPage,
  TeamTitle,
  LeagueHistory,
  TeamRef,
  TeamSeasonRecord
} from '@shared/types'
import type { LeagueProvider } from '../types'
import { buildTeamHistory, buildTeamPage, type TeamPageSource } from '../teamPage'
import { historyFromSeasons, titlesForTeam } from '../history'
import type { TtlCache } from '../../lib/cache'
import { fetchJson } from '../../lib/http'
import { NotFoundError } from '../../lib/errors'
import { buildPlayoffs, splitKnockout } from '../playoffs'
import { youtubeSearchLink } from '../media'
import { mapCalendarFromGames } from '../calendar'
import { sortGames } from '../mlbStats/mappers'
import {
  bsmStage,
  mapBsmGame,
  mapBsmTable,
  parseBsmGameId,
  type RawBsmMatch,
  type RawBsmTable
} from './mappers'

export const BSM_BASE = 'https://bsm.baseball-softball.de'

/**
 * Top-league competitions per season, verified against the API on 2026-12-11
 * (regular groups, extra rounds shown in the schedule, play-offs). Later seasons are
 * discovered by searching "Deutsche Baseball Liga".
 */
export const DBL_SEASONS: Record<number, { groups: number[]; extra?: number[]; playoffs?: number[] }> = {
  2014: { groups: [4175], playoffs: [4647] },
  2015: { groups: [4258], playoffs: [4604] },
  2016: { groups: [1583, 1584], playoffs: [1647] },
  2017: { groups: [1755, 1756], extra: [1927], playoffs: [1930] },
  2018: { groups: [2049, 2050], extra: [2223, 2225], playoffs: [2227] },
  2019: { groups: [2319, 2320], playoffs: [2501] },
  2020: { groups: [2690, 2691], playoffs: [2798] },
  2021: { groups: [4661, 4662], extra: [4887], playoffs: [4886] },
  2022: { groups: [5008, 5009], playoffs: [5010] },
  2023: { groups: [5350, 5351], playoffs: [5352] },
  2024: { groups: [5646, 5647], playoffs: [5648] },
  2025: { groups: [5905, 5906], playoffs: [5907] },
  2026: { groups: [6127, 6128], extra: [6228, 6229, 6436], playoffs: [6129] }
}

const MIN = 60 * 1000
const HOUR = 60 * MIN
const TTL = { active: 2 * MIN, current: 15 * MIN, past: 30 * 24 * HOUR, discover: 7 * 24 * HOUR, table: 15 * MIN }

type Fetcher = <T>(url: string) => Promise<T>

export class BsmProvider implements LeagueProvider {
  readonly id
  readonly capabilities = { liveBases: false, pitchByPitch: false, boxscore: false, linescore: false }

  constructor(
    private readonly league: LeagueDef,
    private readonly cache: TtlCache,
    private readonly now: () => Date = () => new Date(),
    private readonly fetcher: Fetcher = (url) => fetchJson(url, { timeoutMs: 25_000 })
  ) {
    this.id = league.id
  }

  ownsGame(gameId: string): boolean {
    return parseBsmGameId(this.league, gameId) !== null
  }

  private today(): string {
    return dateKeyInTz(this.now())
  }

  private thisYear(): number {
    return Number(this.today().slice(0, 4))
  }

  private matchesUrl(params: string): string {
    return `${BSM_BASE}/matches.json?compact=true&filters%5Bgamedays%5D%5B%5D=any&${params}`
  }

  /** Competitions of a season: the verified table, or a search for newer seasons. */
  private async competitions(season: number): Promise<{ groups: number[]; extra: number[]; playoffs: number[] } | null> {
    const known = DBL_SEASONS[season]
    if (known) return { groups: known.groups, extra: known.extra ?? [], playoffs: known.playoffs ?? [] }
    if (season <= 2026) return null
    const url = this.matchesUrl(`filters%5Bseasons%5D%5B%5D=${season}&search=${encodeURIComponent('Deutsche Baseball Liga')}`)
    const matches = await this.cache.get<{ id: number; name: string }[]>(
      url,
      TTL.discover,
      async () => {
        const raw = await this.fetcher<RawBsmMatch[]>(url)
        const leagues = new Map<number, string>()
        for (const m of raw) if (m.league && /^Deutsche Baseball Liga|^DBL /i.test(m.league.name ?? '')) leagues.set(m.league.id, m.league.name ?? '')
        return [...leagues.entries()].map(([id, name]) => ({ id, name }))
      },
      { persist: true }
    )
    if (!matches.length) return null
    const out = { groups: [] as number[], extra: [] as number[], playoffs: [] as number[] }
    for (const l of matches) {
      const stage = bsmStage(l.name)
      out[stage === 'regular' ? 'groups' : stage === 'playoffs' ? 'playoffs' : 'extra'].push(l.id)
    }
    return out
  }

  private async currentSeason(): Promise<number> {
    const year = this.thisYear()
    // The season runs April-September: before April the last finished season is current.
    const month = Number(this.today().slice(5, 7))
    const candidate = month >= 4 ? year : year - 1
    return (await this.competitions(candidate)) ? candidate : Math.max(...Object.keys(DBL_SEASONS).map(Number))
  }

  private async rawMatches(season: number): Promise<RawBsmMatch[]> {
    const comps = await this.competitions(season)
    if (!comps) return []
    const ids = [...comps.groups, ...comps.extra, ...comps.playoffs]
    const url = this.matchesUrl(ids.map((id) => `filters%5Bleagues%5D%5B%5D=${id}`).join('&'))
    const current = season >= this.thisYear()
    const today = this.today()
    return this.cache.get<RawBsmMatch[]>(
      url,
      (v) => (!current ? TTL.past : v.some((m) => (m.time ?? '').startsWith(today)) ? TTL.active : TTL.current),
      async () => (await this.fetcher<RawBsmMatch[]>(url)).map(trimMatch),
      { persist: true }
    )
  }

  private async games(season: number): Promise<Game[]> {
    return (await this.rawMatches(season)).map((m) => mapBsmGame(this.league, m))
  }

  async getSchedule(date: string): Promise<Game[]> {
    const games = await this.games(Number(date.slice(0, 4)))
    return sortGames(games.filter((g) => g.officialDate === date))
  }

  private async findGame(gameId: string): Promise<{ game: Game; raw: RawBsmMatch }> {
    const id = parseBsmGameId(this.league, gameId)
    if (id === null) throw new NotFoundError(`Unknown game id ${gameId}`)
    const seasons = [await this.currentSeason(), ...Object.keys(DBL_SEASONS).map(Number).reverse()]
    for (const season of [...new Set(seasons)]) {
      const raw = (await this.rawMatches(season)).find((m) => m.id === id)
      if (raw) return { game: mapBsmGame(this.league, raw), raw }
    }
    throw new NotFoundError(`Game ${gameId} not found`)
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const { game } = await this.findGame(gameId)
    return {
      game,
      live: null,
      linescore: null,
      boxscore: null,
      plays: [],
      capabilities: this.capabilities,
      updatedAt: this.now().toISOString()
    }
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    throw new NotFoundError(`No live data for ${gameId}: the German league publishes scores only`)
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    throw new NotFoundError(`No box score for ${gameId}: the German league needs an API key for those`)
  }

  async getStandings(season?: number): Promise<Standings> {
    const year = season ?? (await this.currentSeason())
    const comps = await this.competitions(year)
    const groups = await Promise.all(
      (comps?.groups ?? []).map(async (id) => {
        const url = `${BSM_BASE}/leagues/${id}/table.json?compact=true`
        const table = await this.cache.get<RawBsmTable>(url, year >= this.thisYear() ? TTL.table : TTL.past, () => this.fetcher(url), {
          persist: true
        })
        return mapBsmTable(this.league, table, String(id))
      })
    )
    return { league: this.id, season: year, groups, source: 'api', updatedAt: this.now().toISOString() }
  }

  async getLeagueHistory(): Promise<LeagueHistory> {
    const seasons = (await this.getSeasons()).seasons.map((s) => s.season)
    return historyFromSeasons(this.league, seasons, (y) => this.getPlayoffs(y), this.now(), (y) => this.getStandings(y))
  }

  async getTeamTitles(teamId: string): Promise<TeamTitle[]> {
    const history = await this.getLeagueHistory()
    return titlesForTeam(history, teamId, `${this.league.shortName} titles`, async () => (await this.getTeams()).find((t) => t.id === teamId)?.name ?? null)
  }

  private get teamSource(): TeamPageSource {
    return { league: this.id, seasons: () => this.getSeasons(), games: (y) => this.games(y), standings: (y) => this.getStandings(y) }
  }

  async getTeamPage(teamId: string, season?: number): Promise<TeamPage> {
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
    const current = await this.currentSeason()
    const years = new Set([...Object.keys(DBL_SEASONS).map(Number), current])
    const seasons = [...years]
      .filter((y) => y <= current)
      .sort((a, b) => b - a)
      .map((s) => ({ season: s, label: seasonLabel(this.league, s) }))
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const year = season ?? (await this.currentSeason())
    return { league: this.id, season: year, days: mapCalendarFromGames(await this.games(year)) }
  }

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = season ?? (await this.currentSeason())
    const games = (await this.games(year)).filter((g) => g.gameType === 'postseason')
    if (!games.length) return null
    return buildPlayoffs(this.id, year, splitKnockout(`${this.id}-${year}`, games), this.now())
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const { game, raw } = await this.findGame(gameId)
    const links: GameMedia['links'] = []
    if (raw.livestream_url && /^https:\/\//.test(raw.livestream_url)) {
      links.push({ label: 'Watch the stream replay on YouTube', url: raw.livestream_url, kind: 'stream' })
    }
    links.push(youtubeSearchLink(this.league, game))
    return { gameId, videos: [], links }
  }
}

/** Keep only what Diamond reads (umpire and scorer assignments are large). */
function trimMatch(m: RawBsmMatch): RawBsmMatch {
  return {
    id: m.id,
    ...(m.match_id ? { match_id: m.match_id } : {}),
    ...(m.time ? { time: m.time } : {}),
    ...(m.state ? { state: m.state } : {}),
    home_runs: m.home_runs ?? null,
    away_runs: m.away_runs ?? null,
    ...(m.human_state ? { human_state: m.human_state } : {}),
    ...(m.league ? { league: { id: m.league.id, ...(m.league.name ? { name: m.league.name } : {}) } } : {}),
    ...(m.field ? { field: { ...(m.field.name ? { name: m.field.name } : {}), ...(m.field.city ? { city: m.field.city } : {}) } } : {}),
    ...(m.livestream_url ? { livestream_url: m.livestream_url } : {}),
    home_league_entry: m.home_league_entry ?? null,
    away_league_entry: m.away_league_entry ?? null,
    ...(m.home_team_name ? { home_team_name: m.home_team_name } : {}),
    ...(m.away_team_name ? { away_team_name: m.away_team_name } : {})
  }
}
