/**
 * Raw shapes of the WBSC federation stats platform (stats.baseball.cz, rfebs.es,
 * stats.knbsbstats.nl...). Pages are Inertia.js apps: each page's props arrive as
 * JSON. Only the fields Diamond reads are typed here.
 */

export interface RawWbscTeamGroup {
  id: number
  name?: string
  wbsc_tournament_round_id?: number
}

export interface RawWbscTeam {
  id?: number
  teamid?: number
  teamcode?: string
  teamlabel?: string
  groups?: RawWbscTeamGroup[]
}

export interface RawWbscGame {
  id: number
  /** Set by Diamond (resolveStages) for games the source left without a stage. */
  diamondStage?: string
  tournamentid?: number
  gamecode?: string | null
  wbsc_tournament_round_id?: number | null
  wbsc_tournament_group_id?: number | null
  gamestatus?: number
  gamestatustext?: string | null
  homeid?: number
  homelabel?: string
  homeioc?: string
  homeruns?: number
  homehits?: number
  homeerrors?: number
  awayid?: number
  awaylabel?: string
  awayioc?: string
  awayruns?: number
  awayhits?: number
  awayerrors?: number
  innings?: number
  start?: string
  start_tz?: string
  utc?: string
  start_date?: string
  stadium?: string | null
  location?: string | null
  weather?: string | null
  balls?: number
  strikes?: number
  outs?: number
  runner1?: number
  runner2?: number
  runner3?: number
  gamevideo?: string | null
  home_flag?: string | null
  away_flag?: string | null
  home_team?: RawWbscTeam | null
  away_team?: RawWbscTeam | null
  /** runshome1..runshome15 / runsaway1..runsaway15 */
  [inningRuns: `runs${'home' | 'away'}${number}`]: number | undefined
}

export interface RawWbscTournament {
  id: number
  tournamentkey: string
  tournamentname: string
  startdate?: string
  enddate?: string
  year?: string
  innings?: number
  logo?: string | null
}

export interface RawWbscSchedulePage {
  games?: RawWbscGame[]
  tournament?: RawWbscTournament
}

export interface RawWbscBoxPlayer {
  playerid: number
  teamid: number
  firstname?: string
  lastname?: string
  uniform?: number
  spot?: number
  sub?: number
  pos?: string
  pa?: number
  ab?: number
  r?: number
  h?: number
  rbi?: number
  bb?: number
  so?: number
  hr?: number
  pitch_appear?: number
  pitch_ip?: string
  pitch_h?: number
  pitch_r?: number
  pitch_er?: number
  pitch_bb?: number
  pitch_so?: number
  pitch_hr?: number
  pitch_pitches?: number
  pitch_strikes?: number
  pitch_win?: number
  pitch_loss?: number
  pitch_save?: number
}

export interface RawWbscPlay {
  id: number
  home?: number
  inning?: number
  balls?: number
  strikes?: number
  outs?: number
  batterid?: number
  pitcherid?: number
  narrative?: string
  runs?: number
  rbi?: number
  out?: number
  h?: number
  double?: number
  triple?: number
  homerun?: number
  strikeout?: number
  bb?: number
  hbp?: number
  sac?: number
  roe?: number
  sb?: number
  cs?: number
  pa?: number
}

export interface RawWbscBoxPage {
  viewData?: {
    original?: {
      gameData?: RawWbscGame
      /** team (tournament team id) -> lineup spot -> players; spot "90" holds pitchers who did not bat. */
      boxScore?: Record<string, Record<string, RawWbscBoxPlayer[]>>
      gamePlays?: { all?: Record<string, { top?: RawWbscPlay[]; bot?: RawWbscPlay[]; bottom?: RawWbscPlay[] }> }
    }
  }
}

/** What Diamond keeps of a box-score page (the full page is ~1 MB). */
export interface WbscBoxData {
  game: RawWbscGame
  box: Record<string, Record<string, RawWbscBoxPlayer[]>>
  plays: RawWbscPlay[]
}

/** `/api/v1/stats/events/{key}/index?section=players`: one row per player (event team ids). */
export interface RawWbscStatRow {
  /** "<span class="lastname">ALVAREZ</span><br><span class="firstname">Roberto</span>" */
  name?: string
  teamcode?: string
  teamid?: number
  link?: string
  [stat: string]: string | number | undefined
}

export interface RawWbscStats {
  data: RawWbscStatRow[]
}
