/**
 * MLB Stats API client: builds URLs, applies the cache policy (plan section 2.1)
 * and returns raw responses. Mapping to the domain model lives in mappers.ts.
 */
import { addDays } from '@shared/time'
import { fetchJson } from '../../lib/http'
import type { TtlCache } from '../../lib/cache'
import type {
  RawBoxscore,
  RawCalendar,
  RawContent,
  RawFeed,
  RawLeagues,
  RawLinescore,
  RawAwardRecipients,
  RawAwardCatalogue,
  RawSeasonAwards,
  RawLeaders,
  RawPeople,
  RawStats,
  RawSchedule,
  RawSeasons,
  RawRoster,
  RawStandings,
  RawTeamStats,
  RawTeams
} from './raw'

export const MLB_STATS_BASE = 'https://statsapi.mlb.com/api'

const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN

export const TTL = {
  live: 8 * SEC,
  /** Just under the page's 15 s refresh: the ticker, the Home and Tournament Mode share one request per game. */
  linescore: 12 * SEC,
  schedule: 60 * SEC,
  schedulePast: 6 * HOUR,
  boxscoreLive: 10 * SEC,
  gameFinal: 12 * HOUR,
  standings: 10 * MIN,
  teams: 24 * HOUR,
  seasons: 6 * HOUR,
  calendar: 6 * HOUR,
  pastSeason: 30 * 24 * HOUR,
  postseason: 60 * SEC,
  content: 10 * MIN,
  history: 24 * HOUR,
  stats: 10 * MIN,
  person: 6 * HOUR,
  search: 24 * HOUR
} as const

export const SCHEDULE_HYDRATE = 'linescore,team,probablePitcher,decisions,venue(timezone)'

export type JsonFetcher = <T>(url: string) => Promise<T>

const isFinal = (state: string | undefined): boolean => state === 'Final'

export class MlbStatsClient {
  constructor(
    private readonly cache: TtlCache,
    private readonly fetcher: JsonFetcher = fetchJson
  ) {}

  url(path: string, params: Record<string, string | number | undefined> = {}): string {
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&')
    return `${MLB_STATS_BASE}/${path}${qs ? `?${qs}` : ''}`
  }

  protected get<T>(url: string, ttl: number | ((value: T) => number), persist = false): Promise<T> {
    return this.cache.get<T>(url, ttl, () => this.fetcher<T>(url), { persist })
  }

  // ---------------------------------------------------------------- seasons

  /** Leagues of a sport (with current season dates). */
  leaguesBySport(sportId: number): Promise<RawLeagues> {
    return this.get(this.url('v1/league', { sportId }), TTL.seasons, true)
  }

  leaguesById(leagueIds: number[]): Promise<RawLeagues> {
    return this.get(this.url('v1/league', { leagueIds: leagueIds.join(',') }), TTL.seasons, true)
  }

  season(sportId: number, season: number): Promise<RawSeasons> {
    return this.get(this.url(`v1/seasons/${season}`, { sportId }), TTL.seasons, true)
  }

  // ---------------------------------------------------------------- schedule

  /**
   * One day of games for a whole sport (sportId 17 = every winter league in one call).
   * Days before yesterday are settled: cached for hours and persisted.
   */
  schedule(sportId: number, date: string, today: string): Promise<RawSchedule> {
    const url = this.url('v1/schedule', { sportId, date, hydrate: SCHEDULE_HYDRATE })
    const settled = date < addDays(today, -1)
    return this.get(url, settled ? TTL.schedulePast : TTL.schedule, settled)
  }

  /** A date range for one league (used to compute standings when the endpoint has none). */
  scheduleRange(sportId: number, leagueId: number, startDate: string, endDate: string): Promise<RawSchedule> {
    const url = this.url('v1/schedule', { sportId, leagueId, startDate, endDate, gameType: 'R', hydrate: 'team' })
    return this.get(url, TTL.standings, true)
  }

  // ---------------------------------------------------------------- games

  linescore(gamePk: number): Promise<RawLinescore> {
    return this.get(this.url(`v1/game/${gamePk}/linescore`), TTL.linescore)
  }

  /** Full live feed (~1 MB for a finished game): short cache while live, long once final. */
  feed(gamePk: number): Promise<RawFeed> {
    return this.get<RawFeed>(this.url(`v1.1/game/${gamePk}/feed/live`), (f) =>
      isFinal(f.gameData?.status?.abstractGameState) ? TTL.gameFinal : TTL.live
    )
  }

  boxscore(gamePk: number): Promise<RawBoxscore> {
    return this.get(this.url(`v1/game/${gamePk}/boxscore`), TTL.boxscoreLive)
  }

  // ---------------------------------------------------------------- standings & teams

  standings(leagueIds: number[], season: number, type: 'regularSeason' | 'springTraining' = 'regularSeason'): Promise<RawStandings> {
    const url = this.url('v1/standings', {
      leagueId: leagueIds.join(','),
      season,
      standingsTypes: type,
      hydrate: 'team,division'
    })
    return this.get(url, TTL.standings, true)
  }

  // ---------------------------------------------------------------- history

  /** Days with games in a season, with only the game types (light: ~60 KB for MLB). */
  calendar(sportId: number, leagueIds: number[], season: number, current: boolean): Promise<RawCalendar> {
    const url = this.url('v1/schedule', {
      sportId,
      leagueId: leagueIds.join(','),
      season,
      fields: 'dates,date,games,gameType'
    })
    return this.get(url, current ? TTL.calendar : TTL.pastSeason, true)
  }

  /** Every postseason game of a season, with teams and line scores. */
  postseason(sportId: number, leagueIds: number[], season: number, current: boolean): Promise<RawSchedule> {
    const url = this.url('v1/schedule', {
      sportId,
      leagueId: leagueIds.join(','),
      season,
      gameType: 'F,D,L,W,C,P',
      hydrate: 'team,linescore'
    })
    return this.get(url, current ? TTL.postseason : TTL.pastSeason, !current)
  }

  /**
   * Postseason games of many seasons in one request (the API takes a list of seasons),
   * light: teams and scores only. Used for the competition history.
   */
  postseasonHistory(sportId: number, leagueIds: number[], seasons: number[], gameTypes: string): Promise<RawSchedule> {
    const url = this.url('v1/schedule', {
      sportId,
      leagueId: leagueIds.join(','),
      season: seasons.join(','),
      gameType: gameTypes,
      hydrate: 'team(league)',
      fields:
        'dates,games,gamePk,gameType,season,officialDate,gameDate,status,abstractGameState,codedGameState,detailedState,statusCode,teams,away,home,team,id,name,teamName,shortName,abbreviation,locationName,clubName,franchiseName,league,score,isWinner,seriesDescription,seriesGameNumber,gamesInSeries,description,ifNecessary,ifNecessaryDescription'
    })
    return this.get(url, TTL.history, true)
  }

  /** Every recipient of an award ("ALMVP", "DWLFMVP"...). */
  awardRecipients(awardId: string): Promise<RawAwardRecipients> {
    const url = this.url(`v1/awards/${awardId}/recipients`, { fields: 'awards,season,team,id,player,nameFirstLast' })
    return this.get(url, TTL.history, true)
  }

  /** The award catalogue (ids, names, sport / league). */
  awardCatalogue(): Promise<RawAwardCatalogue> {
    return this.get(this.url('v1/awards', { fields: 'awards,id,name,sport,league,id' }), 7 * TTL.history, true)
  }

  /** One award's winners in one season, with their teams. */
  seasonAward(awardId: string, season: number, current: boolean): Promise<RawSeasonAwards> {
    const url = this.url(`v1/awards/${awardId}/recipients`, {
      season,
      hydrate: 'team',
      fields: 'awards,season,date,team,id,name,teamName,abbreviation,player,nameFirstLast,primaryPosition'
    })
    return this.get(url, current ? TTL.history : TTL.pastSeason, true)
  }

  /** Division winners of one season. */
  divisionChamps(leagueIds: number[], season: number, current: boolean): Promise<RawStandings> {
    const url = this.url('v1/standings', {
      leagueId: leagueIds.join(','),
      season,
      fields: 'records,division,id,teamRecords,team,id,divisionChamp'
    })
    return this.get(url, current ? TTL.standings : TTL.pastSeason, !current)
  }

  /** Highlight videos (MLB games have recaps and condensed games; winter games have none). */
  content(gamePk: number): Promise<RawContent> {
    return this.get(this.url(`v1/game/${gamePk}/content`), TTL.content)
  }

  teams(sportId: number, season: number): Promise<RawTeams> {
    return this.get(this.url('v1/teams', { sportId, season }), TTL.teams, true)
  }

  // ---------------------------------------------------------------- team page

  /** One team with its venue, division and league. */
  team(teamId: number, season: number): Promise<RawTeams> {
    return this.get(this.url(`v1/teams/${teamId}`, { season, hydrate: 'venue,division,league' }), TTL.teams, true)
  }

  /** Every name the franchise has had (newest first). */
  teamHistory(teamId: number): Promise<RawTeams> {
    return this.get(this.url('v1/teams/history', { teamIds: teamId }), TTL.pastSeason, true)
  }

  /** Season roster with player details. */
  roster(teamId: number, season: number, current: boolean, clubs = false): Promise<RawRoster> {
    // National teams (WBC): each player's own club comes with `currentTeam`.
    const url = this.url(`v1/teams/${teamId}/roster`, { season, rosterType: current ? 'active' : 'fullSeason', hydrate: clubs ? 'person(currentTeam)' : 'person' })
    return this.get(url, current ? TTL.standings : TTL.pastSeason, true)
  }

  /** Season-by-season team totals: W-L and runs allowed (pitching) or runs scored (hitting). */
  teamYearByYear(teamId: number, sportId: number, group: 'pitching' | 'hitting'): Promise<RawTeamStats> {
    return this.get(this.url(`v1/teams/${teamId}/stats`, { stats: 'yearByYear', group, sportId }), TTL.teams, true)
  }

  // ---------------------------------------------------------------- players and stats

  /**
   * Season stats of every player of a league (`playerPool` All) or of the qualified
   * ones. `leagueId` narrows a sport to one league (winter leagues share sportId 17).
   */
  statsTable(
    sportId: number,
    leagueId: number | undefined,
    season: number,
    group: 'hitting' | 'pitching',
    pool: 'All' | 'Qualified',
    current: boolean,
    gameType = 'R'
  ): Promise<RawStats> {
    // One game type per request: a list ("F,D") answers nothing.
    const url = this.url('v1/stats', { stats: 'season', group, season, sportId, leagueId, playerPool: pool, limit: 3000, gameType })
    return this.get(url, current ? TTL.stats : TTL.pastSeason, true)
  }

  /** Season totals of every MLB club, with its league (`team.league.id` 103/104): the league averages. */
  teamSeasonStats(group: 'hitting' | 'pitching', season: number, current: boolean): Promise<RawStats> {
    const url = this.url('v1/teams/stats', { stats: 'season', group, season, sportIds: 1, hydrate: 'team(league)' })
    return this.get(url, current ? TTL.stats : TTL.pastSeason, true)
  }

  /** A club's all-time leaders with it (`statType` career or statsSingleSeason), several categories in one call. */
  teamLeaders(teamId: number, sportId: number, group: 'hitting' | 'pitching', statType: 'career' | 'statsSingleSeason', categories: string[]): Promise<RawLeaders> {
    const url = this.url('v1/stats/leaders', { leaderCategories: categories.join(','), statGroup: group, statType, teamId, sportId, limit: 5 })
    return this.get(url, TTL.history, true)
  }

  /** A league's all-time leaders (MLB: the whole sport; winter leagues: `leagueId`). */
  leagueLeaders(sportId: number, leagueId: number | undefined, group: 'hitting' | 'pitching', statType: 'career' | 'statsSingleSeason', categories: string[]): Promise<RawLeaders> {
    const url = this.url('v1/stats/leaders', { leaderCategories: categories.join(','), statGroup: group, statType, sportId, leagueId, limit: 5 })
    return this.get(url, TTL.history, true)
  }

  /** Bio, awards and draft of one player. */
  person(personId: number): Promise<RawPeople> {
    return this.get(this.url(`v1/people/${personId}`, { hydrate: 'currentTeam,awards,draft,xrefId' }), TTL.person, true)
  }

  /** Every season of a player at every level (MLB, minors, winter leagues). */
  personYearByYear(personId: number, group: 'hitting' | 'pitching'): Promise<RawStats> {
    const url = this.url(`v1/people/${personId}/stats`, { stats: 'yearByYear', group, leagueListId: 'mlb_milb_win', hydrate: 'team' })
    return this.get(url, TTL.person, true)
  }

  /** Game-by-game line of one season at one level. */
  gameLog(personId: number, group: 'hitting' | 'pitching', season: number, sportId: number, current: boolean): Promise<RawStats> {
    const url = this.url(`v1/people/${personId}/stats`, { stats: 'gameLog', group, season, sportId })
    return this.get(url, current ? TTL.stats : TTL.pastSeason, !current)
  }

  /** Player search by name (active and retired, every level). */
  searchPeople(names: string): Promise<RawPeople> {
    const url = this.url('v1/people/search', { names, sportIds: '1,11,12,13,14,16,17', limit: 25 })
    return this.get(url, TTL.search, true)
  }

  /** A team's games of one season (regular season and postseason), light: no line scores. */
  teamSchedule(teamId: number, sportId: number, season: number, current: boolean): Promise<RawSchedule> {
    const url = this.url('v1/schedule', { teamId, sportId, season, gameType: 'R,F,D,L,W,C,P', hydrate: 'team,decisions' })
    return this.get(url, current ? TTL.schedule : TTL.pastSeason, !current)
  }
}
