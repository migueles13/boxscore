/**
 * Raw MLB Stats API shapes (only the fields Diamond reads). Verified against the
 * fixtures in tests/fixtures/mlb, recorded from the live API.
 */

export interface RawRef {
  id: number
  name?: string
  link?: string
}

export interface RawPerson {
  id: number
  fullName?: string
  boxscoreName?: string
  link?: string
}

export interface RawTeam {
  id: number
  name: string
  abbreviation?: string
  teamName?: string
  shortName?: string
  clubName?: string
  locationName?: string
  franchiseName?: string
  league?: RawRef
  springLeague?: RawRef & { name?: string }
  division?: RawRef
  sport?: RawRef
  active?: boolean
  venue?: RawVenue
  firstYearOfPlay?: string
  season?: number
  /** Minor league teams: the MLB organisation (or "Office of the Commissioner"). */
  parentOrgId?: number
  parentOrgName?: string
}

export interface RawStatus {
  abstractGameState: 'Preview' | 'Live' | 'Final' | string
  codedGameState: string
  detailedState: string
  statusCode?: string
  startTimeTBD?: boolean
  reason?: string
}

export interface RawLinescoreSide {
  runs?: number
  hits?: number
  errors?: number
  leftOnBase?: number
}

export interface RawLinescoreInning {
  num: number
  ordinalNum?: string
  home: RawLinescoreSide
  away: RawLinescoreSide
}

export interface RawOffense {
  batter?: RawPerson
  onDeck?: RawPerson
  inHole?: RawPerson
  pitcher?: RawPerson
  first?: RawPerson
  second?: RawPerson
  third?: RawPerson
  team?: RawRef
}

export interface RawDefense {
  pitcher?: RawPerson
  catcher?: RawPerson
  first?: RawPerson
  second?: RawPerson
  third?: RawPerson
  shortstop?: RawPerson
  left?: RawPerson
  center?: RawPerson
  right?: RawPerson
  team?: RawRef
}

export interface RawLinescore {
  currentInning?: number
  currentInningOrdinal?: string
  inningState?: 'Top' | 'Middle' | 'Bottom' | 'End' | string
  inningHalf?: 'Top' | 'Bottom' | string
  isTopInning?: boolean
  scheduledInnings?: number
  innings?: RawLinescoreInning[]
  teams?: { home: RawLinescoreSide; away: RawLinescoreSide }
  offense?: RawOffense
  defense?: RawDefense
  balls?: number
  strikes?: number
  outs?: number
}

export interface RawScheduleTeamSide {
  team: RawTeam
  score?: number
  isWinner?: boolean
  leagueRecord?: { wins: number; losses: number; pct?: string }
  probablePitcher?: RawPerson
}

export interface RawVenue {
  id: number
  name: string
  location?: { city?: string }
  timeZone?: { id: string; tz?: string; offset?: number }
}

export interface RawScheduleGame {
  gamePk: number
  gameType: string
  season: string
  gameDate: string
  officialDate: string
  status: RawStatus
  teams: { away: RawScheduleTeamSide; home: RawScheduleTeamSide }
  venue?: RawVenue
  linescore?: RawLinescore
  decisions?: { winner?: RawPerson; loser?: RawPerson; save?: RawPerson }
  doubleHeader?: string
  gameNumber?: number
  scheduledInnings?: number
  seriesDescription?: string
  /** Free text per game, e.g. "Pool A" or "Quarterfinal 1: Pool C Runner-Up vs. Pool D Winner" (WBC). */
  description?: string
  seriesGameNumber?: number
  gamesInSeries?: number
}

export interface RawSchedule {
  totalGames?: number
  dates: { date: string; games: RawScheduleGame[] }[]
}

export interface RawSeasonDateInfo {
  seasonId?: string
  preSeasonStartDate?: string
  seasonStartDate?: string
  regularSeasonStartDate?: string
  regularSeasonEndDate?: string
  postSeasonStartDate?: string
  postSeasonEndDate?: string
  seasonEndDate?: string
  offseasonStartDate?: string
}

export interface RawLeague {
  id: number
  name: string
  abbreviation?: string
  season?: string
  seasonState?: string
  seasonDateInfo?: RawSeasonDateInfo
}

export interface RawLeagues {
  leagues: RawLeague[]
}

export interface RawSeasons {
  seasons: RawSeasonDateInfo[]
}

export interface RawTeams {
  teams: RawTeam[]
}

export interface RawRosterEntry {
  person: RawPerson & {
    primaryNumber?: string
    currentAge?: number
    birthCountry?: string
    batSide?: { code?: string }
    pitchHand?: { code?: string }
    currentTeam?: { id: number; name?: string }
  }
  jerseyNumber?: string
  position?: { code?: string; abbreviation?: string; type?: string; name?: string }
  status?: { code?: string; description?: string }
}

export interface RawRoster {
  roster?: RawRosterEntry[]
}

export interface RawTeamStatSplit {
  season: string
  team?: RawRef
  stat: { wins?: number; losses?: number; runs?: number; gamesPlayed?: number; era?: string; avg?: string; homeRuns?: number }
}

export interface RawTeamStats {
  stats?: { splits?: RawTeamStatSplit[] }[]
}

export interface RawSplitRecord {
  type: string
  wins: number
  losses: number
}

export interface RawTeamRecord {
  team: RawTeam
  wins: number
  losses: number
  ties?: number
  winningPercentage?: string
  gamesBack?: string
  leagueRank?: string
  divisionRank?: string
  streak?: { streakCode?: string }
  runsScored?: number
  runsAllowed?: number
  runDifferential?: number
  clinchIndicator?: string
  clinched?: boolean
  divisionChamp?: boolean
  records?: { splitRecords?: RawSplitRecord[] }
}

export interface RawStandingsRecord {
  standingsType?: string
  league?: RawRef
  division?: RawRef & { nameShort?: string; abbreviation?: string }
  teamRecords: RawTeamRecord[]
}

export interface RawStandings {
  records: RawStandingsRecord[]
}

// ---------------------------------------------------------------- boxscore

export interface RawBoxPlayer {
  person: RawPerson
  jerseyNumber?: string
  position?: { abbreviation?: string }
  battingOrder?: string
  stats?: {
    batting?: Record<string, number | string | undefined>
    pitching?: Record<string, number | string | undefined>
  }
  seasonStats?: {
    batting?: Record<string, number | string | undefined>
    pitching?: Record<string, number | string | undefined>
  }
  gameStatus?: { isCurrentBatter?: boolean; isCurrentPitcher?: boolean; isOnBench?: boolean; isSubstitute?: boolean }
}

export interface RawBoxTeam {
  team: RawTeam
  teamStats?: { batting?: Record<string, number | string>; pitching?: Record<string, number | string> }
  players: Record<string, RawBoxPlayer>
  batters: number[]
  pitchers: number[]
  battingOrder?: number[]
  info?: { title: string; fieldList: { label: string; value: string }[] }[]
  note?: { label: string; value: string }[]
}

export interface RawBoxscore {
  teams: { away: RawBoxTeam; home: RawBoxTeam }
  info?: { label: string; value?: string }[]
}

// ---------------------------------------------------------------- live feed

export interface RawPlay {
  result: {
    type?: string
    event?: string
    eventType?: string
    description?: string
    rbi?: number
    awayScore?: number
    homeScore?: number
    isOut?: boolean
  }
  about: {
    atBatIndex: number
    halfInning: 'top' | 'bottom'
    inning: number
    startTime?: string
    endTime?: string
    isComplete?: boolean
    isScoringPlay?: boolean
  }
  count: { balls: number; strikes: number; outs: number }
  matchup: {
    batter?: RawPerson
    batSide?: { code?: string }
    pitcher?: RawPerson
    pitchHand?: { code?: string }
    postOnFirst?: RawPerson
    postOnSecond?: RawPerson
    postOnThird?: RawPerson
  }
  playEvents?: RawPlayEvent[]
}

export interface RawPlayEvent {
  isPitch?: boolean
  type?: string
  details?: { description?: string; event?: string; type?: { code?: string; description?: string }; isInPlay?: boolean; isStrike?: boolean; isBall?: boolean }
  count?: { balls: number; strikes: number; outs: number }
  pitchData?: { startSpeed?: number } | unknown
  pitchNumber?: number
}

export interface RawFeed {
  gamePk: number
  metaData?: { wait?: number; timeStamp?: string }
  gameData: {
    game: { pk: number; type: string; season?: string }
    datetime: { dateTime: string; officialDate: string }
    status: RawStatus
    teams: { away: RawTeam & { record?: { wins: number; losses: number } }; home: RawTeam & { record?: { wins: number; losses: number } } }
    venue?: RawVenue
    weather?: { condition?: string; temp?: string; wind?: string }
    gameInfo?: { attendance?: number; gameDurationMinutes?: number }
    probablePitchers?: { away?: RawPerson; home?: RawPerson }
    players?: Record<string, { id: number; fullName?: string; batSide?: { code?: string }; pitchHand?: { code?: string } }>
  }
  liveData: {
    plays: { allPlays: RawPlay[]; currentPlay?: RawPlay; scoringPlays?: number[] }
    linescore: RawLinescore
    boxscore: RawBoxscore
    decisions?: { winner?: RawPerson; loser?: RawPerson; save?: RawPerson }
  }
}

// ---------------------------------------------------------------- content (highlights)

export interface RawPlayback {
  name: string
  url: string
}

export interface RawHighlightItem {
  id?: string
  slug?: string
  headline?: string
  title?: string
  blurb?: string
  description?: string
  duration?: string
  keywordsAll?: { type?: string; value?: string; displayName?: string }[]
  image?: { cuts?: { width?: number; src?: string }[] }
  playbacks?: RawPlayback[]
}

export interface RawContent {
  highlights?: { highlights?: { items?: RawHighlightItem[] } }
}

/** Light season schedule (`fields=dates,date,games,gameType`). */
export interface RawCalendar {
  dates?: { date: string; games?: { gameType?: string }[] }[]
}

export interface RawAwardRecipients {
  awards?: { season?: string; team?: { id?: number }; player?: { id?: number; nameFirstLast?: string } }[]
}

/** `v1/awards`: the award catalogue. */
export interface RawAwardCatalogue {
  awards?: { id?: string; name?: string; sport?: { id?: number }; league?: { id?: number } }[]
}

/** `v1/awards/{id}/recipients?season=&hydrate=team`. */
export interface RawSeasonAwards {
  awards?: {
    season?: string
    date?: string
    team?: { id?: number; name?: string; teamName?: string; abbreviation?: string }
    player?: { id?: number; nameFirstLast?: string; primaryPosition?: { abbreviation?: string } }
  }[]
}

// ---------------------------------------------------------------- players and stats

/** Any stat object: numbers, or strings for rates (".312", "-.--"). */
export type RawStat = Record<string, number | string | undefined>

export interface RawStatSplit {
  season?: string
  date?: string
  isHome?: boolean
  stat: RawStat
  /** With `hydrate=team`, a minor league team carries its parent organisation of that season. */
  team?: { id: number; name: string; abbreviation?: string; parentOrgId?: number; parentOrgName?: string; league?: { id: number; name?: string } }
  opponent?: { id: number; name: string; abbreviation?: string }
  player?: { id: number; fullName: string }
  league?: { id: number; name: string }
  sport?: { id: number; abbreviation?: string }
  position?: { abbreviation?: string }
  game?: { gamePk: number }
  numTeams?: number
}

export interface RawStatsBlock {
  type?: { displayName: string }
  group?: { displayName: string }
  splits: RawStatSplit[]
}

export interface RawStats {
  stats: RawStatsBlock[]
}

export interface RawAward {
  id: string
  name: string
  season?: string
}

export interface RawDraft {
  year?: string
  pickRound?: string
  pickNumber?: number
  team?: { id: number; name: string }
  school?: { name?: string }
}

export interface RawPersonFull {
  id: number
  fullName: string
  firstName?: string
  lastName?: string
  useName?: string
  nickName?: string
  primaryNumber?: string
  birthDate?: string
  currentAge?: number
  birthCity?: string
  birthStateProvince?: string
  birthCountry?: string
  height?: string
  weight?: number
  active?: boolean
  primaryPosition?: { code?: string; name?: string; abbreviation?: string }
  batSide?: { code?: string; description?: string }
  pitchHand?: { code?: string; description?: string }
  mlbDebutDate?: string
  lastPlayedDate?: string
  nameSlug?: string
  currentTeam?: { id: number; name?: string; sport?: { id: number }; league?: { id: number } }
  awards?: RawAward[]
  drafts?: RawDraft[]
  /** With `hydrate=xrefId`: ids at other sources (`lahman` = the Baseball-Reference id, `espn`, `retrosheet`...). */
  xrefIds?: { xrefId?: string; xrefType?: string }[]
}

export interface RawLeaders {
  leagueLeaders?: {
    leaderCategory: string
    statGroup?: string
    leaders?: { rank: number; value: string; season?: string; person: { id: number; fullName: string } }[]
  }[]
}

export interface RawPeople {
  people: RawPersonFull[]
}
