/**
 * WbscProvider: leagues on the WBSC federation stats platform (Netherlands,
 * Czechia, Spain). One event per season; the "editions" page lists the seasons.
 */
import { seasonLabel, type LeagueDef, type WbscSource } from '@shared/leagues'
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
  LeagueStats,
  StatGroup,
  StatRow,
  TeamRef,
  TeamSeasonRecord
} from '@shared/types'
import { qualifierText, qualifies } from '@shared/stats'
import type { LeagueProvider } from '../types'
import { buildTeamHistory, buildTeamPage, type TeamPageSource } from '../teamPage'
import { historyFromSeasons, titlesForTeam } from '../history'
import { buildPlayoffs, splitKnockout, type PlayoffStage } from '../playoffs'
import { youtubeSearchLink } from '../media'
import { mapCalendarFromGames } from '../calendar'
import { sortGames } from '../mlbStats/mappers'
import { NotFoundError } from '../../lib/errors'
import type { WbscClient } from './client'
import type { RawWbscGame } from './raw'
import {
  isPlayoffStage,
  mapWbscBoxscore,
  mapWbscGame,
  mapWbscLive,
  mapWbscPlays,
  parseWbscGameId,
  resolveStages,
  stageOf,
  wbscStandingsGroups,
  mapWbscStatLine,
  mapWbscTeam,
  WBSC_STATS_COLUMNS,
  wbscPlayerName,
} from './mappers'

export class WbscProvider implements LeagueProvider {
  readonly id
  readonly capabilities = { liveBases: true, pitchByPitch: false, boxscore: true, linescore: true }
  private readonly src: WbscSource
  /** game id -> event key, filled as schedules load (box scores live under the event). */
  private readonly eventOfGame = new Map<number, string>()

  constructor(
    private readonly league: LeagueDef,
    private readonly client: WbscClient,
    private readonly now: () => Date = () => new Date()
  ) {
    if (!league.wbsc) throw new Error(`League ${league.id} has no WBSC source`)
    this.id = league.id
    this.src = league.wbsc
  }

  ownsGame(gameId: string): boolean {
    return parseWbscGameId(this.league, gameId) !== null
  }

  private today(): string {
    return dateKeyInTz(this.now())
  }

  /** season -> event key, newest first. */
  private async events(): Promise<Map<number, string>> {
    const keys = await this.client.editions(this.src.host, this.src.locale, this.src.seedEvent)
    const include = new RegExp(this.src.eventPattern)
    const exclude = this.src.excludePattern ? new RegExp(this.src.excludePattern) : null
    const bySeason = new Map<number, string>()
    for (const key of keys) {
      if (!include.test(key) || exclude?.test(key)) continue
      const year = Number(/(\d{4})/.exec(key)?.[1])
      if (!year || bySeason.has(year)) continue
      bySeason.set(year, key)
    }
    return new Map([...bySeason.entries()].sort((a, b) => b[0] - a[0]))
  }

  private async currentSeason(): Promise<number> {
    const events = await this.events()
    const today = this.today()
    // Winter seasons: until July the current one is the one that started last year.
    const span = this.league.seasons.labelStyle === 'span' && Number(today.slice(5, 7)) <= 6
    const thisYear = Number(today.slice(0, 4)) - (span ? 1 : 0)
    const seasons = [...events.keys()]
    return seasons.find((s) => s <= thisYear) ?? seasons[0] ?? thisYear
  }

  private async rawGames(season: number): Promise<RawWbscGame[]> {
    const key = (await this.events()).get(season)
    if (!key) return []
    const current = season >= (await this.currentSeason())
    const page = await this.client.schedule(this.src.host, this.src.locale, key, current, this.today())
    const games = resolveStages(page.games ?? [])
    for (const g of games) this.eventOfGame.set(g.id, key)
    return games
  }

  private async games(season: number): Promise<Game[]> {
    return (await this.rawGames(season)).map((g) => mapWbscGame(this.league, g))
  }

  async getSchedule(date: string): Promise<Game[]> {
    const year = Number(date.slice(0, 4))
    // A winter season (Colombia, "2026-27") is filed under the year it starts: January
    // and February games belong to last year's event.
    const seasons = this.league.seasons.labelStyle === 'span' && Number(date.slice(5, 7)) <= 6 ? [year - 1, year] : [year]
    const games = (await Promise.all(seasons.map((s) => this.games(s)))).flat()
    return sortGames(games.filter((g) => g.officialDate === date))
  }

  private async locate(gameId: string): Promise<{ id: number; event: string }> {
    const id = parseWbscGameId(this.league, gameId)
    if (id === null) throw new NotFoundError(`Unknown game id ${gameId}`)
    if (!this.eventOfGame.has(id)) {
      for (const season of (await this.events()).keys()) {
        await this.rawGames(season)
        if (this.eventOfGame.has(id)) break
      }
    }
    const event = this.eventOfGame.get(id)
    if (!event) throw new NotFoundError(`Game ${gameId} not found`)
    return { id, event }
  }

  private async detailData(gameId: string) {
    const { id, event } = await this.locate(gameId)
    const data = await this.client.box(this.src.host, this.src.locale, event, id)
    return { data, event, game: mapWbscGame(this.league, data.game) }
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const { data, game } = await this.detailData(gameId)
    const hasBox = Object.keys(data.box).length > 0
    const weather = data.game.weather ? { condition: data.game.weather } : undefined
    return {
      game,
      live: game.status === 'live' ? mapWbscLive(this.league, data, game, this.now()) : null,
      linescore: game.linescore ?? null,
      boxscore: hasBox ? mapWbscBoxscore(this.league, data, game) : null,
      plays: mapWbscPlays(this.league, data),
      capabilities: { ...this.capabilities, boxscore: hasBox },
      ...(weather ? { weather } : {}),
      updatedAt: this.now().toISOString()
    }
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    const { data, game } = await this.detailData(gameId)
    return mapWbscLive(this.league, data, game, this.now())
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    const { data, game } = await this.detailData(gameId)
    return mapWbscBoxscore(this.league, data, game)
  }

  async getStandings(season?: number): Promise<Standings> {
    const year = season ?? (await this.currentSeason())
    const raw = await this.rawGames(year)
    return {
      league: this.id,
      season: year,
      groups: wbscStandingsGroups(this.league, raw, year),
      source: 'computed',
      updatedAt: this.now().toISOString()
    }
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

  async getStats(group: StatGroup, season?: number): Promise<LeagueStats> {
    const year = season ?? (await this.currentSeason())
    const key = (await this.events()).get(year)
    if (!key) throw new NotFoundError(`No ${this.league.shortName} season ${year}`)
    const current = year >= (await this.currentSeason())
    const [raw, games, standings] = await Promise.all([
      this.client.stats(this.src.host, key, group === 'hitting' ? 'batting' : 'pitching', current),
      this.rawGames(year),
      this.getStandings(year).catch(() => null)
    ])
    // Stats name the event's team ids; the schedule maps them to the club ids used everywhere else.
    const teamOf = new Map<number, TeamRef>()
    for (const g of games) {
      if (g.homeid) teamOf.set(Number(g.homeid), mapWbscTeam(this.league, g, 'home'))
      if (g.awayid) teamOf.set(Number(g.awayid), mapWbscTeam(this.league, g, 'away'))
    }
    const teamGames = new Map<string, number>()
    for (const gr of standings?.groups ?? []) for (const r of gr.rows) teamGames.set(r.team.id, Math.max(teamGames.get(r.team.id) ?? 0, r.wins + r.losses + (r.ties ?? 0)))
    const rows: StatRow[] = raw.data.map((r) => {
      const team = r.teamid !== undefined ? teamOf.get(Number(r.teamid)) : undefined
      const stats = mapWbscStatLine(group, r)
      return {
        player: { name: wbscPlayerName(r.name) },
        team: team ? { id: team.id, abbreviation: team.abbreviation, name: team.name } : { abbreviation: String(r.teamcode ?? '') },
        ...(group === 'pitching' ? { position: 'P' } : {}),
        qualified: team ? qualifies(group, stats, teamGames.get(team.id) ?? 0) : false,
        stats
      }
    })
    return { league: this.id, season: year, group, rows, qualifier: qualifierText(group), columns: WBSC_STATS_COLUMNS[group], updatedAt: this.now().toISOString() }
  }

  async getTeams(season?: number): Promise<TeamRef[]> {
    const year = season ?? (await this.currentSeason())
    const teams = new Map<string, TeamRef>()
    for (const g of await this.games(year)) {
      teams.set(g.away.team.id, g.away.team)
      teams.set(g.home.team.id, g.home.team)
    }
    return [...teams.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  async getSeasons(): Promise<LeagueSeasons> {
    const events = await this.events()
    const current = await this.currentSeason()
    const seasons = [...events.keys()]
      .filter((s) => s <= current)
      .map((s) => ({ season: s, label: seasonLabel(this.league, s) }))
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const year = season ?? (await this.currentSeason())
    return { league: this.id, season: year, days: mapCalendarFromGames(await this.games(year)) }
  }

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = season ?? (await this.currentSeason())
    const raw = await this.rawGames(year)
    const playoffRaw = raw.filter((g) => isPlayoffStage(stageOf(g)))
    if (!playoffRaw.length) return null
    // Several named stages (Netherlands: play-offs, then the Holland Series): one round
    // each, split further when a stage holds successive rounds. One bag of games: split it.
    const names = [...new Set(playoffRaw.map(stageOf))]
    const stages: PlayoffStage[] = []
    for (const name of names) {
      const games = playoffRaw.filter((g) => stageOf(g) === name).map((g) => mapWbscGame(this.league, g))
      const split = splitKnockout(`${this.id}-${year}-${stages.length}`, games)
      if (names.length > 1 && split.length === 1) stages.push({ ...split[0]!, name })
      else stages.push(...split)
    }
    stages.sort((a, b) => (a.games[0]?.startTime ?? '').localeCompare(b.games[0]?.startTime ?? ''))
    return buildPlayoffs(this.id, year, stages, this.now())
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const { data, event, game } = await this.detailData(gameId)
    const links: GameMedia['links'] = []
    if (data.game.gamevideo && /^https:\/\//.test(data.game.gamevideo)) {
      links.push({ label: 'Watch the game video', url: data.game.gamevideo, kind: 'stream' })
    }
    links.push(youtubeSearchLink(this.league, game))
    links.push({
      label: `Box score on ${new URL(this.src.host).hostname}`,
      url: `${this.src.host}/${this.src.locale}/events/${event}/schedule-and-results/box-score/${data.game.id}`,
      kind: 'source'
    })
    return { gameId, videos: [], links }
  }
}
