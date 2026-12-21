/**
 * Adapter contract (plan section 3). One provider instance per league; the UI
 * degrades according to `capabilities` (no live bases -> linescore only).
 */
import type { LeagueId } from '@shared/leagues'
import type {
  Boxscore,
  Game,
  GameCapabilities,
  GameDetail,
  GameReplay,
  GameMedia,
  LeagueHistory,
  LeagueCalendar,
  LeagueSeasons,
  LeagueStats,
  StatGroup,
  LiveState,
  Playoffs,
  Standings,
  StandingsKind,
  TeamPage,
  TeamRef,
  TeamTitle,
  TeamRecords,
  LeagueAwards,
  TeamSeasonRecord
} from '@shared/types'

export interface LeagueProvider {
  id: LeagueId
  capabilities: GameCapabilities
  /** Games whose official date is `date` (YYYY-MM-DD). */
  getSchedule(date: string): Promise<Game[]>
  getLiveState(gameId: string): Promise<LiveState>
  getGameDetail(gameId: string): Promise<GameDetail>
  getBoxscore(gameId: string): Promise<Boxscore>
  /** Defaults to the league's current (or most recent) season. */
  getStandings(season?: number, kind?: StandingsKind): Promise<Standings>
  getTeams(season?: number): Promise<TeamRef[]>
  /** Every season the source has, newest first. */
  getSeasons(): Promise<LeagueSeasons>
  /** Days with games in a season (for the date picker). */
  getCalendar(season?: number): Promise<LeagueCalendar>
  /** Postseason bracket, or null when the season has none (yet). */
  getPlayoffs(season?: number): Promise<Playoffs | null>
  /** Highlight videos and links for a game. */
  getGameMedia(gameId: string): Promise<GameMedia>
  /** Team page: season games, standings line, and roster/history where the source has them. */
  getTeamPage(teamId: string, season?: number): Promise<TeamPage>
  /** Champions (and awards, where the source has them) season by season. */
  getLeagueHistory?(): Promise<LeagueHistory>
  /** A club's championships (World Series, pennants, league titles...). */
  getTeamTitles?(teamId: string): Promise<TeamTitle[]>
  /** Season-by-season record when getTeamPage leaves it out (sources where it takes many requests). */
  getTeamHistory?(teamId: string, season?: number): Promise<TeamSeasonRecord[] | null>
  /** Club records: all-time leaders with the franchise, career and single season. */
  getTeamRecords?(teamId: string): Promise<TeamRecords | null>
  /** The competition's all-time leaders (career and single season). */
  getLeagueRecords?(): Promise<TeamRecords | null>
  /** A season's awards (current season when omitted); null when the source has none. */
  getAwards?(season?: number): Promise<LeagueAwards | null>
  /** Pitch-by-pitch replay of a finished game (sources without it get one built from the plays). */
  getReplay?(gameId: string): Promise<GameReplay>
  /** Season stats of every player (Diamond Reference); absent when the source has none. */
  getStats?(group: StatGroup, season?: number): Promise<LeagueStats>
  /** Owns this game id? (ids are namespaced by source) */
  ownsGame(gameId: string): boolean
}
