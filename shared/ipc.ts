/**
 * Typed contract between the UI and the data code (`core/`), which both run in the
 * browser: `src/lib/api.ts` calls `core/api/handlers.ts` for these channels only.
 */
import type { LeagueId } from './leagues'
import type {
  TournamentState,
  AppInfo,
  GameReplay,
  LeagueHistory,
  LeagueAwards,
  AwardsQuery,
  NewsFeed,
  NewsQuery,
  TeamPage,
  TeamTitle,
  GameDetail,
  GameMedia,
  LeagueCalendar,
  LeagueSeasons,
  LeagueStatus,
  Playoffs,
  LiveState,
  ScheduleDay,
  Standings,
  StandingsKind,
  TeamRef,
  UserPrefs,
  GameLogQuery,
  LeagueStats,
  PlayerGameLog,
  PlayerPage,
  SearchResults,
  StatsQuery,
  TeamRecords,
  TeamSeasonRecord
} from './types'

export interface ScheduleQuery {
  /** Game date, YYYY-MM-DD (official date). */
  date: string
  /** Defaults to the user's chosen leagues. */
  leagues?: LeagueId[]
}

export interface StandingsQuery {
  league: LeagueId
  season?: number
  kind?: StandingsKind
}

export interface SeasonQuery {
  league: LeagueId
  season?: number
}

export interface TeamsQuery {
  league: LeagueId
  season?: number
}

export interface TeamPageQuery {
  league: LeagueId
  teamId: string
  season?: number
}

export interface IpcContract {
  'app:info': () => AppInfo
  'prefs:get': () => UserPrefs
  'prefs:set': (patch: Partial<UserPrefs>) => UserPrefs
  'leagues:status': () => LeagueStatus[]
  'schedule:day': (query: ScheduleQuery) => ScheduleDay
  'game:detail': (gameId: string) => GameDetail
  'game:live': (gameId: string) => LiveState
  'standings:get': (query: StandingsQuery) => Standings
  'teams:list': (query: TeamsQuery) => TeamRef[]
  'league:seasons': (league: LeagueId) => LeagueSeasons
  'league:calendar': (query: SeasonQuery) => LeagueCalendar
  'playoffs:get': (query: SeasonQuery) => Playoffs | null
  'game:media': (gameId: string) => GameMedia
  /** Main colours of each team's logo (for tinted tiles). */
  'teams:colors': (teamIds: string[]) => Record<string, string[]>
  'team:page': (query: TeamPageQuery) => TeamPage
  'team:titles': (query: TeamPageQuery) => TeamTitle[]
  /** Season-by-season record for providers whose team page leaves it out. */
  'team:history': (query: TeamPageQuery) => TeamSeasonRecord[] | null
  /** Club records (career and single season); null when the source has none. */
  'team:records': (query: TeamPageQuery) => TeamRecords | null
  /** The competition's all-time leaders; null when the source has none. */
  'league:records': (league: LeagueId) => TeamRecords | null
  'league:history': (league: LeagueId) => LeagueHistory
  /** A season's awards (MVP, Cy Young, Gold Gloves...); null when the source has none. */
  'league:awards': (query: AwardsQuery) => LeagueAwards | null
  'game:replay': (gameId: string) => GameReplay
  'news:list': (query: NewsQuery) => NewsFeed
  /** Diamond Reference: every player's season line in a league. */
  'stats:league': (query: StatsQuery) => LeagueStats
  'player:page': (playerId: string) => PlayerPage
  'player:gameLog': (query: GameLogQuery) => PlayerGameLog
  /** Global search (Ctrl+K): players, teams and leagues. */
  'search:query': (query: string) => SearchResults
  /** Tournament Mode: the WBC or a final being played (asOf: an ISO instant in the past, to replay). */
  'tournament:state': (query: { asOf?: string }) => TournamentState
}

export type IpcChannel = keyof IpcContract
export type IpcArgs<C extends IpcChannel> = Parameters<IpcContract[C]>
export type IpcResult<C extends IpcChannel> = ReturnType<IpcContract[C]>

export const IPC_CHANNELS = [
  'app:info',
  'prefs:get',
  'prefs:set',
  'leagues:status',
  'schedule:day',
  'game:detail',
  'game:live',
  'standings:get',
  'teams:list',
  'league:seasons',
  'league:calendar',
  'playoffs:get',
  'game:media',
  'teams:colors',
  'team:page',
  'team:titles',
  'team:history',
  'team:records',
  'league:records',
  'league:history',
  'league:awards',
  'game:replay',
  'news:list',
  'stats:league',
  'player:page',
  'player:gameLog',
  'search:query',
  'tournament:state'
] as const satisfies readonly IpcChannel[]

/** Every handler answers with an envelope so errors reach the UI cleanly. */
export type IpcEnvelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } }
