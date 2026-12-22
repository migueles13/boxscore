/**
 * Normalized domain model shared by the main process (providers) and the renderer.
 * Every provider maps its raw source data into these shapes.
 */
import type { LeagueId } from './leagues'

export type { LeagueId } from './leagues'

// ---------------------------------------------------------------- people & teams

export interface PlayerRef {
  /** Namespaced id, e.g. `ms-660271`. */
  id: string
  name: string
  /** Short name for tight spaces (boxscore name, e.g. "Marte, N"). */
  shortName?: string
  jerseyNumber?: string
  position?: string
}

export interface TeamRef {
  /** Namespaced id, e.g. `ms-133`. */
  id: string
  league: LeagueId
  name: string
  /** Club name without the city, e.g. "Athletics", "Tigres". */
  shortName: string
  abbreviation: string
  locationName?: string
  logoUrl?: string | null
  /** MLB only: American or National League. */
  subLeague?: 'AL' | 'NL'
  /** Minor league teams: the MLB organisation they belong to (that season). */
  parent?: ParentOrg
}

export interface ParentOrg {
  /** The MLB team's id, e.g. `ms-115`. */
  id: string
  name: string
  shortName?: string
  abbreviation?: string
}

// ---------------------------------------------------------------- games

export type GameStatus = 'scheduled' | 'pregame' | 'live' | 'final' | 'postponed' | 'suspended' | 'cancelled'

export type GameType = 'regular' | 'postseason' | 'spring' | 'exhibition' | 'allstar'

export type InningHalf = 'top' | 'bottom'

/** Top / Middle / Bottom / End: the moment within an inning. */
export type InningState = 'top' | 'middle' | 'bottom' | 'end'

export interface InningMarker {
  number: number
  half: InningHalf
  state: InningState
  ordinal: string
}

export interface LineScoreCell {
  runs: number | null
  hits?: number
  errors?: number
}

export interface LineScoreInning {
  num: number
  away: LineScoreCell
  home: LineScoreCell
}

export interface Rhe {
  runs: number
  hits: number
  errors: number
  leftOnBase?: number
}

export interface LineScore {
  scheduledInnings: number
  innings: LineScoreInning[]
  totals: { away: Rhe; home: Rhe }
}

export interface Bases {
  first?: PlayerRef
  second?: PlayerRef
  third?: PlayerRef
}

/** Count and runners: enough to draw a mini diamond on a scoreboard tile. */
export interface Situation {
  balls: number
  strikes: number
  outs: number
  bases: Bases
}

export interface GameTeam {
  team: TeamRef
  score: number | null
  hits?: number
  errors?: number
  record?: { wins: number; losses: number }
  probablePitcher?: PlayerRef | null
  isWinner?: boolean
}

export interface Decisions {
  winner?: PlayerRef
  loser?: PlayerRef
  save?: PlayerRef
}

export interface Venue {
  name: string
  city?: string
  timeZone?: string
}

export interface Game {
  /** Namespaced id, e.g. `ms-851496`. */
  id: string
  league: LeagueId
  gameType: GameType
  /** Raw source game type code (MLB Stats: R, F, D, L, W, S, E, A...). */
  gameTypeCode?: string
  /** Start instant in ISO 8601 UTC. */
  startTime: string
  startTimeTbd: boolean
  /** Official game date in the league's local calendar, YYYY-MM-DD. */
  officialDate: string
  status: GameStatus
  /** Human status from the source, in English (e.g. "Final", "Delayed: Rain"). */
  statusDetail: string
  away: GameTeam
  home: GameTeam
  venue?: Venue
  scheduledInnings: number
  inning?: InningMarker | null
  situation?: Situation | null
  linescore?: LineScore | null
  decisions?: Decisions | null
  seriesDescription?: string
  /** Per-game note from the source (WBC: "Pool A", "Semifinal 1"...). */
  description?: string
  seriesGameNumber?: number
  gamesInSeries?: number
  doubleHeader?: { gameNumber: number } | null
}

export interface ScheduleDay {
  date: string
  games: Game[]
  /** Leagues requested that failed to load (shown as a soft error). */
  errors: { league: LeagueId; message: string }[]
  /** Leagues whose source is still answering: ask again soon. */
  pending?: LeagueId[]
  updatedAt: string
}

// ---------------------------------------------------------------- live state

export interface BatterRef extends PlayerRef {
  batSide?: 'L' | 'R' | 'S'
}

export interface PitcherRef extends PlayerRef {
  pitchHand?: 'L' | 'R'
}

export type FieldPosition = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF'

export interface LiveState {
  gameId: string
  status: GameStatus
  statusDetail: string
  inning: InningMarker | null
  balls: number
  strikes: number
  outs: number
  /** Only occupied bases have an entry (mirrors the source). */
  bases: Bases
  batter?: BatterRef
  pitcher?: PitcherRef
  onDeck?: PlayerRef
  inHole?: PlayerRef
  offenseTeamId?: string
  defenseTeamId?: string
  defense: Partial<Record<FieldPosition, PlayerRef>>
  score: { away: number; home: number }
  lastPlay?: string
  updatedAt: string
}

// ---------------------------------------------------------------- boxscore

export interface BatterLine {
  player: PlayerRef
  position: string
  /** Lineup slot 1-9. */
  order: number
  isSubstitute: boolean
  ab: number
  r: number
  h: number
  rbi: number
  bb: number
  so: number
  hr: number
  lob: number
  avg?: string
  ops?: string
}

export interface PitcherLine {
  player: PlayerRef
  ip: string
  h: number
  r: number
  er: number
  bb: number
  so: number
  hr: number
  pitches?: number
  strikes?: number
  era?: string
  /** Decision note, e.g. "W, 3-1", "L, 0-2", "S, 5". */
  note?: string
}

export interface TeamBoxscore {
  team: TeamRef
  batters: BatterLine[]
  pitchers: PitcherLine[]
  totals: { ab: number; r: number; h: number; rbi: number; bb: number; so: number; hr: number; lob: number }
  /** Batting / fielding notes (2B, HR, SB, E...), already formatted by the source. */
  notes: { label: string; value: string }[]
}

export interface Boxscore {
  gameId: string
  away: TeamBoxscore
  home: TeamBoxscore
  info: { label: string; value: string }[]
  /** Columns the source does not publish (batting "R", "LOB"...; pitching "P.R", "P.HR", "PC", "ERA"). */
  hidden?: string[]
}

// ---------------------------------------------------------------- plays

export interface PlaySummary {
  index: number
  inning: number
  half: InningHalf
  event: string
  eventType: string
  description: string
  isScoringPlay: boolean
  isOut: boolean
  rbi: number
  awayScore: number
  homeScore: number
  batter?: PlayerRef
  pitcher?: PlayerRef
  outsAfter: number
  startTime?: string
}

export interface GameCapabilities {
  liveBases: boolean
  pitchByPitch: boolean
  boxscore: boolean
  /** Inning-by-inning line score. */
  linescore?: boolean
}

export interface GameDetail {
  game: Game
  live: LiveState | null
  linescore: LineScore | null
  boxscore: Boxscore | null
  plays: PlaySummary[]
  capabilities: GameCapabilities
  weather?: { condition?: string; temp?: string; wind?: string }
  attendance?: number
  durationMinutes?: number
  updatedAt: string
}

// ---------------------------------------------------------------- standings

export type ClinchMark = 'x' | 'y' | 'z' | 'w' | 'e'

export interface StandingsRow {
  team: TeamRef
  rank: number
  wins: number
  losses: number
  ties?: number
  pct: string
  /** Games behind the group leader, "-" for the leader. Computed locally. */
  gb: string
  streak?: string
  lastTen?: string
  home?: string
  away?: string
  runsScored: number
  runsAllowed: number
  runDiff: number
  clinch?: ClinchMark | null
}

export interface StandingsGroup {
  id: string
  name: string
  rows: StandingsRow[]
  /** Rows with rank <= playoffSpots get a playoff marker. */
  playoffSpots?: number
}

export type StandingsKind = 'regular' | 'spring'

export interface Standings {
  league: LeagueId
  season: number
  kind?: StandingsKind
  groups: StandingsGroup[]
  source: 'api' | 'computed'
  updatedAt: string
}

// ---------------------------------------------------------------- seasons

export type SeasonPhase = 'preseason' | 'regular' | 'postseason' | 'offseason'

export interface LeagueStatus {
  league: LeagueId
  season: number | null
  phase: SeasonPhase
  regularSeasonStart?: string
  regularSeasonEnd?: string
  postSeasonStart?: string
  postSeasonEnd?: string
  /** Opening day of the next season, when known (or estimated). */
  nextSeasonStart?: string
  source: 'api' | 'estimate'
}

// ---------------------------------------------------------------- season history

export interface SeasonOption {
  season: number
  /** "2026", "2025–26"... */
  label: string
}

export interface LeagueSeasons {
  league: string
  /** Current (or most recent) season: the default choice. */
  current: number
  /** Newest first. */
  seasons: SeasonOption[]
}

export interface CalendarDay {
  /** Official game date, YYYY-MM-DD. */
  date: string
  games: number
  /** Spring Training, postseason... (regular season days have only 'regular'). */
  types: GameType[]
}

export interface LeagueCalendar {
  league: string
  season: number
  days: CalendarDay[]
}

// ---------------------------------------------------------------- playoffs

export interface SeriesTeam {
  team: TeamRef
  wins: number
  isWinner?: boolean
}

export interface PlayoffSeries {
  id: string
  /** e.g. "AL Division Series", "Final". */
  name: string
  teams: [SeriesTeam, SeriesTeam]
  /** Best-of length when the source says so. */
  bestOf?: number
  status: 'upcoming' | 'live' | 'in_progress' | 'complete'
  games: Game[]
}

export interface RoundRobinRow {
  team: TeamRef
  wins: number
  losses: number
  pct: string
  gb: string
}

export interface PlayoffRound {
  id: string
  name: string
  kind: 'series' | 'roundRobin'
  series: PlayoffSeries[]
  /** Round-robin stages (LIDOM, LVBP...): a table plus the games. */
  table?: RoundRobinRow[]
  games?: Game[]
}

export interface Playoffs {
  league: string
  season: number
  rounds: PlayoffRound[]
  champion?: TeamRef
  updatedAt: string
}

// ---------------------------------------------------------------- tournament mode

/** A big event the site is about (plan 4.9): the WBC, or a league's final. */
export interface TournamentEvent {
  /** e.g. `mlb-2026-final`, `wbc-2026`. */
  id: string
  league: LeagueId
  kind: 'wbc' | 'final'
  /** "World Series", "Japan Series", "LIDOM Final", "World Baseball Classic". */
  name: string
  theme: 'ws' | 'js' | 'wbc' | 'winter'
  /** exclusive: only this on the Home (World Series, Japan Series); top: first (WBC); high: a hero on top. */
  level: 'exclusive' | 'top' | 'high'
  /** preview: finalists known, not started; live: under way; champion: over (until the day after). */
  stage: 'preview' | 'live' | 'champion'
  /** WBC: "Pool play", "Quarterfinals"... */
  stageLabel?: string
  season: number
  /** First and last day of the event (YYYY-MM-DD, the last one is the day after the final game). */
  start: string
  end: string
  /** Finals: the series. */
  series?: PlayoffSeries
  /** The games to show: the series (finals) or the day's games (WBC). */
  games: Game[]
  nextGame?: Game
  champion?: TeamRef
  /** The road to the final. */
  playoffs?: Playoffs
}

export interface TournamentState {
  asOf: string
  /** asOf is in the past: a replay of how things stood then. */
  replay: boolean
  /** A World Series / Japan Series is on: the Home shows only it. */
  exclusive: boolean
  exclusiveLeagues: LeagueId[]
  /** Most important first. */
  events: TournamentEvent[]
}

// ---------------------------------------------------------------- media

export interface GameVideo {
  id: string
  title: string
  description?: string
  /** Direct MP4 (MLB) for the in-app player. */
  url: string
  poster?: string
  durationSec?: number
  kind: 'recap' | 'condensed' | 'clip'
}

export interface GameMediaLink {
  label: string
  url: string
  kind: 'youtube' | 'stream' | 'source'
}

export interface GameMedia {
  gameId: string
  videos: GameVideo[]
  links: GameMediaLink[]
}

// ---------------------------------------------------------------- app & prefs

export type ThemeMode = 'dark' | 'light'

/**
 * The site's settings. The same for every visitor (no accounts): every league, Lisbon
 * day rollover. Only the theme is the visitor's own, kept in their browser.
 */
export interface UserPrefs {
  theme: ThemeMode
  /** Every league with a source, in the owner's order. */
  leagues: LeagueId[]
  /** Until this hour (Lisbon), "Today" still shows the previous day's games. */
  dayRolloverHour: number
}

export interface AppInfo {
  name: string
  version: string
  /** When this build was made (ISO). */
  builtAt: string
  /** Git commit of the build, when known. */
  commit: string | null
  /** The Worker that reads the sources without CORS (null in tests). */
  proxy: string | null
}

// ---------------------------------------------------------------- team page

export type RosterGroup = 'pitchers' | 'catchers' | 'infielders' | 'outfielders' | 'other'

export interface RosterPlayer {
  player: PlayerRef
  number?: string
  /** Position abbreviation (P, C, SS, CF, DH, TWP...). */
  position: string
  group: RosterGroup
  bats?: string
  throws?: string
  age?: number
  birthCountry?: string
  /** National teams: the player's own club (MLB, minors or winter; empty for most NPB/KBO players). */
  club?: string
  /** Roster status when not simply active (e.g. "Injured 10-Day"). */
  status?: string
}

export interface TeamSeasonRecord {
  season: number
  wins: number
  losses: number
  pct: string
  runsScored?: number
  runsAllowed?: number
  /** The club's name that season, when it differs from today's. */
  name?: string
}

export interface TeamPage {
  team: TeamRef
  league: LeagueId
  season: number
  venue?: string
  /** Division / group name in the current standings. */
  group?: string
  firstYear?: number
  /** This season's line from the standings, when the team is in them. */
  standing?: StandingsRow & { groupName: string; groupSize: number }
  /** Regular season and postseason games of the season, oldest first. */
  games: Game[]
  /** Null when the source publishes no rosters. */
  roster: RosterPlayer[] | null
  /**
   * Season-by-season record, newest first. Null when the source has no history;
   * absent when it is slow to build and comes apart (`team:history`).
   */
  history?: TeamSeasonRecord[] | null
  /** Former names of the club, newest first. */
  names?: { since: number; name: string }[]
}

/** A club's championships of one kind ("World Series titles", "AL pennants"...). */
/** One line of a club's all-time leader board. */
export interface TeamRecordEntry {
  player: { id?: string; name: string }
  /** As the source prints it (".421", "58"). */
  value: string
  /** Single-season boards: the season. */
  season?: number
  rank: number
}

export interface TeamRecordBoard {
  group: StatGroup
  /** Stat key of `shared/stats.ts` (hr, avg, w, era...). */
  key: string
  scope: 'career' | 'season'
  leaders: TeamRecordEntry[]
}

/** A club's records (with this franchise only), as far back as the source goes. */
export interface TeamRecords {
  boards: TeamRecordBoard[]
}

export interface TeamTitle {
  label: string
  count: number
  /** Years as the source writes them ("1910, 1911" or "'36(fall), '37"). */
  years: string
}

// ---------------------------------------------------------------- competition history

export interface HistoryAward {
  /** Column label: "AL MVP", "Finals MVP", "Central League"... */
  label: string
  winners: { name: string; team?: TeamRef }[]
}

export interface LeagueHistorySeason {
  season: number
  champion?: TeamRef
  runnerUp?: TeamRef
  /** Final series score from the champion's side, e.g. "4-2". */
  result?: string
  awards: HistoryAward[]
}

export interface LeagueHistory {
  league: LeagueId
  /** What the champion wins: "World Series", "Japan Series", "Final"... */
  championLabel: string
  /** Award columns in display order. */
  columns: string[]
  /** Newest first. */
  seasons: LeagueHistorySeason[]
  /** Most titles first. */
  titles: { team: TeamRef; count: number; years: number[] }[]
  updatedAt: string
}

// ---------------------------------------------------------------- replay

/**
 * One moment of a finished game, for the replay: after a pitch, an action
 * (steal, pitching change) or the result of a plate appearance.
 */
export interface ReplayStep {
  /** Index of the plate appearance (PlaySummary.index). */
  playIndex: number
  inning: number
  half: InningHalf
  kind: 'pitch' | 'action' | 'play'
  text: string
  /** Result of the plate appearance (Single, Strikeout...) on `play` steps. */
  event?: string
  balls: number
  strikes: number
  outs: number
  bases: Bases
  away: number
  home: number
  batter?: BatterRef
  pitcher?: PitcherRef
  pitch?: { type?: string; speed?: number; number?: number }
  isScoring?: boolean
}

export interface GameReplay {
  gameId: string
  steps: ReplayStep[]
  /** Pitch-by-pitch (MLB Stats) or one step per plate appearance (sources with plays only). */
  detail: 'pitch' | 'play'
}

// ---------------------------------------------------------------- news

export type NewsLang = 'en' | 'es' | 'ja' | 'ko'

export interface NewsItem {
  id: string
  /** Leagues the story is about (from the feed and keywords). */
  leagues: LeagueId[]
  /** Clubs the story is about, when the feed is a club feed (`ms-133`). */
  teamIds?: string[]
  /** Always English: translated when the source is not. */
  title: string
  /** Short summary (a few sentences at most), plain text. */
  summary?: string
  imageUrl?: string
  url: string
  source: { id: string; name: string }
  lang: NewsLang
  /** Source-language text, for "Show original". */
  original?: { title: string; summary?: string }
  translatedBy?: 'deepl' | 'opus-mt'
  publishedAt: string
  /** Internal (main process): the article page was already read for a picture. */
  imageChecked?: boolean
}

export interface NewsQuery {
  /** Only stories about this league; all leagues the user follows when absent. */
  league?: LeagueId
  limit?: number
}

export interface TranslationStatus {
  engine: 'deepl' | 'opus-mt' | 'none'
  hasDeeplKey: boolean
  /** DeepL characters used / limit this month, when there is a key. */
  usage?: { used: number; limit: number }
  /** Offline model download, while it runs. */
  download?: { lang: NewsLang; progress: number }
  /** Stories waiting for translation. */
  pending: number
  error?: string
}

export interface NewsFeed {
  items: NewsItem[]
  translation: TranslationStatus
  updatedAt: string | null
}

// ---------------------------------------------------------------- Diamond Reference (players and stats)

export type StatGroup = 'hitting' | 'pitching'

/**
 * One stat line, keyed by the canonical keys in shared/stats.ts (`hr`, `avg`, `ip`...).
 * Innings are stored as true innings (`ip` = outs / 3) and shown as 53.1 / 53.2.
 */
export type StatLine = Partial<Record<string, number>>

export interface StatTeam {
  /** Namespaced team id when the source has one (`ms-667`, `cze-t43158`). */
  id?: string
  abbreviation: string
  name?: string
}

export interface StatRow {
  /** `id` only when the app has a page for the player (MLB Stats players: `ms-…`). */
  player: { id?: string; name: string }
  team?: StatTeam
  /** Position abbreviation (SS, CF, P...), when the source has it. */
  position?: string
  /** Enough plate appearances / innings for the rate-stat leaders. */
  qualified: boolean
  stats: StatLine
}

export interface LeagueStats {
  league: LeagueId
  season: number
  group: StatGroup
  rows: StatRow[]
  /** How qualification is decided, e.g. "3.1 PA per team game". */
  qualifier: string
  /** Canonical keys the source has (the table hides the others). */
  columns: string[]
  updatedAt: string
}

/** One winner of a season award (a manager is a person too; a team-only entry has no player). */
export interface AwardWinner {
  player?: { id: string; name: string }
  team?: TeamRef
  /** Fielding position of a position award (Gold Glove, Silver Slugger, Best Nine): "SS", "OF"... */
  position?: string
}

export interface SeasonAward {
  /** Source id ("ALMVP", "npb-cl-mvp"). */
  id: string
  /** English name without the league, e.g. "Most Valuable Player". */
  name: string
  /** Which league of the competition gives it ("American League", "Central League"); absent for one league. */
  side?: string
  winners: AwardWinner[]
}

/**
 * The awards of one season, in sections: `cards` = one or two winners per award (MVP, Cy Young...),
 * `positions` = one winner per position (Gold Glove, Best Nine), `roster` = long lists (All-Stars).
 */
export interface AwardSection {
  title: string
  layout: 'cards' | 'positions' | 'roster'
  awards: SeasonAward[]
}

export interface LeagueAwards {
  league: LeagueId
  season: number
  sections: AwardSection[]
  source: { label: string; url: string }
}

export interface AwardsQuery {
  league: LeagueId
  season?: number
}

export interface StatsQuery {
  league: LeagueId
  group: StatGroup
  season?: number
}

export interface PlayerSeasonRow {
  season: number
  /** "2026", or "2026-27" for winter leagues. */
  seasonLabel: string
  /** Level / league: `MLB`, `AAA`, `LIDOM`... */
  level: string
  /** The app league, when the row belongs to one (links to its page). */
  league?: LeagueId
  /** Full league name ("Pacific Coast League"). */
  leagueName?: string
  team?: StatTeam
  /** Minor league rows: the MLB organisation of that team that season. */
  parent?: ParentOrg
  stats: StatLine
}

export interface PlayerTotals {
  /** `career` (every level), or a level (`MLB`, `LIDOM`, `Minors`...). */
  label: string
  league?: LeagueId
  seasons: number
  stats: StatLine
}

export interface PlayerCareer {
  rows: PlayerSeasonRow[]
  /** One line per level, then the career line (MLB only when the player reached it). */
  totals: PlayerTotals[]
}

export interface PlayerPage {
  id: string
  name: string
  firstName?: string
  lastName?: string
  nickname?: string
  number?: string
  /** Position abbreviation and name (SS / Shortstop). */
  position: string
  positionName?: string
  bats?: string
  throws?: string
  birthDate?: string
  birthPlace?: string
  age?: number
  height?: string
  weight?: number
  mlbDebut?: string
  lastPlayed?: string
  active: boolean
  draft?: string
  currentTeam?: { id: string; name: string; league?: LeagueId }
  /** `logo://player/<n>` when a source has a photo, else null (the card draws one). */
  photoUrl: string | null
  /** Who to credit for the photo (shown on the card). */
  photoCredit?: PlayerPhotoCredit
  /** Which table comes first: pitchers and two-way players show pitching too. */
  primary: StatGroup
  hitting: PlayerCareer
  pitching: PlayerCareer
  awards: { season: number; name: string }[]
  /** Year of induction into the Hall of Fame (Cooperstown). */
  hallOfFame?: number
  links: { label: string; url: string }[]
  /** Parts still on their way (NPB seasons; OPS+ and ERA+): ask again soon. */
  pending?: ('npb' | 'plus')[]
}

export interface PlayerPhotoCredit {
  source: string
  author?: string
  license?: string
  /** The photo's page at the source (licence terms). */
  url?: string
}

export interface GameLogRow {
  date: string
  gameId?: string
  opponent: string
  home: boolean
  /** "1-4 | HR, 2 RBI" (MLB Stats). */
  summary?: string
  stats: StatLine
}

export interface PlayerGameLog {
  season: number
  group: StatGroup
  level: string
  rows: GameLogRow[]
}

export interface GameLogQuery {
  playerId: string
  group: StatGroup
  season: number
  /** Level of the season row the log belongs to (MLB, AAA, LIDOM...). */
  level: string
}

export interface SearchPlayer {
  id: string
  name: string
  position?: string
  team?: string
  /** League the player was last seen in by the app. */
  league?: LeagueId
  active?: boolean
  /** Debut / last season, for retired players ("1914–1935"). */
  years?: string
}

export interface SearchResults {
  query: string
  players: SearchPlayer[]
  teams: TeamRef[]
  leagues: LeagueId[]
}
