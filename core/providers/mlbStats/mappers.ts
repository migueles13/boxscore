/**
 * Pure mapping functions: MLB Stats API raw responses -> Diamond domain model.
 * Every function here is covered by tests against recorded fixtures.
 */
import { LEAGUE_BY_SOURCE_ID, type LeagueDef, type LeagueId } from '@shared/leagues'
import type {
  CalendarDay,
  GameVideo,
  BatterLine,
  Bases,
  Boxscore,
  Decisions,
  FieldPosition,
  Game,
  GameDetail,
  GameStatus,
  GameTeam,
  GameType,
  InningMarker,
  InningState,
  LineScore,
  LiveState,
  PitcherLine,
  PlayerRef,
  PlaySummary,
  Situation,
  Standings,
  StandingsGroup,
  StandingsRow,
  TeamBoxscore,
  TeamRef,
  ClinchMark, ParentOrg } from '@shared/types'
import type {
  RawCalendar,
  RawContent,
  RawHighlightItem,
  RawBoxPlayer,
  RawBoxTeam,
  RawBoxscore,
  RawFeed,
  RawLinescore,
  RawPerson,
  RawPlay,
  RawScheduleGame,
  RawStandings,
  RawStandingsRecord,
  RawStatus,
  RawTeam,
  RawTeamRecord
} from './raw'

export const PREFIX = 'ms'
export const gameId = (gamePk: number | string): string => `${PREFIX}-${gamePk}`
export const teamId = (id: number | string): string => `${PREFIX}-${id}`
export const playerId = (id: number | string): string => `${PREFIX}-${id}`

/** gamePk from a namespaced id, or null when the id is not an MLB Stats id. */
export function parseGameId(id: string): number | null {
  const m = /^ms-(\d{1,10})$/.exec(id)
  return m ? Number(m[1]) : null
}

export const logoUrl = (teamSourceId: number): string => `https://www.mlbstatic.com/team-logos/${teamSourceId}.svg`

// ---------------------------------------------------------------- refs

export function mapPerson(p: RawPerson | undefined | null): PlayerRef | undefined {
  if (!p?.id) return undefined
  return {
    id: playerId(p.id),
    name: p.fullName ?? p.boxscoreName ?? `#${p.id}`,
    ...(p.boxscoreName ? { shortName: p.boxscoreName } : {})
  }
}

export function resolveLeague(team: RawTeam | undefined, hint?: LeagueId): LeagueId | undefined {
  const sid = team?.league?.id
  if (sid !== undefined && LEAGUE_BY_SOURCE_ID[sid]) return LEAGUE_BY_SOURCE_ID[sid]!.id
  return hint
}

/** The MLB organisation of a minor league team; none for MLB clubs and for the commissioner's teams (winter, DSL/ACL co-ops). */
export function parentOrg(t: { id: number; parentOrgId?: number; parentOrgName?: string }): ParentOrg | undefined {
  if (!t.parentOrgId || !t.parentOrgName || t.parentOrgId === t.id || /commissioner/i.test(t.parentOrgName)) return undefined
  return { id: teamId(t.parentOrgId), name: t.parentOrgName }
}

/**
 * Adds the MLB club's abbreviation and short name to parent organisations, in place.
 * Only when the names match: an old organisation (Montreal Expos, id now the Nationals) keeps its name alone.
 */
export function fillParents(items: { parent?: ParentOrg }[], clubs: TeamRef[]): void {
  const byId = new Map(clubs.map((c) => [c.id, c]))
  for (const it of items) {
    const p = it.parent
    const club = p ? byId.get(p.id) : undefined
    if (p && club && club.name === p.name) {
      p.abbreviation = club.abbreviation
      p.shortName = club.shortName
    }
  }
}

export function mapTeam(t: RawTeam, leagueHint?: LeagueId): TeamRef {
  const parent = parentOrg(t)
  const league = resolveLeague(t, leagueHint) ?? 'mlb'
  const shortName = t.clubName ?? t.teamName ?? t.shortName ?? t.name
  return {
    id: teamId(t.id),
    league,
    name: t.name,
    shortName,
    abbreviation: t.abbreviation ?? shortName.slice(0, 3).toUpperCase(),
    ...(t.locationName ? { locationName: t.locationName } : {}),
    logoUrl: logoUrl(t.id),
    ...(t.league?.id === 103 ? { subLeague: 'AL' as const } : t.league?.id === 104 ? { subLeague: 'NL' as const } : {}),
    ...(parent ? { parent } : {})
  }
}

// ---------------------------------------------------------------- status

export function mapStatus(s: RawStatus): GameStatus {
  const d = s.detailedState.toLowerCase()
  if (d.includes('postponed')) return 'postponed'
  if (d.includes('suspended')) return 'suspended'
  if (d.includes('cancel')) return 'cancelled'
  if (s.abstractGameState === 'Final') return 'final'
  if (s.abstractGameState === 'Live') return d.includes('warmup') ? 'pregame' : 'live'
  if (d.includes('pre-game') || d.includes('warmup')) return 'pregame'
  return 'scheduled'
}

export function mapGameType(code: string | undefined): GameType {
  switch (code) {
    case 'F':
    case 'D':
    case 'L':
    case 'W':
    case 'C':
    case 'P':
      return 'postseason'
    case 'S':
      return 'spring'
    case 'E':
      return 'exhibition'
    case 'A':
      return 'allstar'
    default:
      return 'regular'
  }
}

// ---------------------------------------------------------------- linescore & situation

export function mapLinescore(ls: RawLinescore | undefined, scheduledInnings = 9): LineScore | null {
  if (!ls?.innings?.length && !ls?.teams) return null
  const cell = (side: { runs?: number; hits?: number; errors?: number } | undefined) => ({
    runs: side?.runs ?? null,
    ...(side?.hits !== undefined ? { hits: side.hits } : {}),
    ...(side?.errors !== undefined ? { errors: side.errors } : {})
  })
  const total = (side: { runs?: number; hits?: number; errors?: number; leftOnBase?: number } | undefined) => ({
    runs: side?.runs ?? 0,
    hits: side?.hits ?? 0,
    errors: side?.errors ?? 0,
    ...(side?.leftOnBase !== undefined ? { leftOnBase: side.leftOnBase } : {})
  })
  return {
    scheduledInnings: ls.scheduledInnings ?? scheduledInnings,
    innings: (ls.innings ?? []).map((i) => ({ num: i.num, away: cell(i.away), home: cell(i.home) })),
    totals: { away: total(ls.teams?.away), home: total(ls.teams?.home) }
  }
}

export function mapInning(ls: RawLinescore | undefined): InningMarker | null {
  if (!ls?.currentInning) return null
  const raw = (ls.inningState ?? ls.inningHalf ?? 'Top').toLowerCase()
  const state: InningState = raw === 'middle' || raw === 'end' || raw === 'bottom' ? raw : 'top'
  return {
    number: ls.currentInning,
    half: ls.isTopInning === false || state === 'bottom' || state === 'end' ? 'bottom' : 'top',
    state,
    ordinal: ls.currentInningOrdinal ?? String(ls.currentInning)
  }
}

/** Runners: the source only sends a key for an occupied base. */
export function mapBases(ls: RawLinescore | undefined): Bases {
  const bases: Bases = {}
  const o = ls?.offense
  const first = mapPerson(o?.first)
  const second = mapPerson(o?.second)
  const third = mapPerson(o?.third)
  if (first) bases.first = first
  if (second) bases.second = second
  if (third) bases.third = third
  return bases
}

export function mapSituation(ls: RawLinescore | undefined): Situation | null {
  if (!ls) return null
  return { balls: ls.balls ?? 0, strikes: ls.strikes ?? 0, outs: ls.outs ?? 0, bases: mapBases(ls) }
}

const DEFENSE_KEYS: [keyof NonNullable<RawLinescore['defense']>, FieldPosition][] = [
  ['pitcher', 'P'],
  ['catcher', 'C'],
  ['first', '1B'],
  ['second', '2B'],
  ['third', '3B'],
  ['shortstop', 'SS'],
  ['left', 'LF'],
  ['center', 'CF'],
  ['right', 'RF']
]

type HandLookup = (personId: number) => { batSide?: string; pitchHand?: string } | undefined

export function mapLiveState(
  gamePk: number,
  status: RawStatus,
  ls: RawLinescore,
  options: { hands?: HandLookup; lastPlay?: string; now?: Date } = {}
): LiveState {
  const defense: LiveState['defense'] = {}
  for (const [key, pos] of DEFENSE_KEYS) {
    const p = ls.defense?.[key]
    const ref = p && typeof p === 'object' && 'id' in p ? mapPerson(p as RawPerson) : undefined
    if (ref) defense[pos] = ref
  }
  const batterRaw = ls.offense?.batter
  const pitcherRaw = ls.defense?.pitcher
  const batSide = batterRaw ? options.hands?.(batterRaw.id)?.batSide : undefined
  const pitchHand = pitcherRaw ? options.hands?.(pitcherRaw.id)?.pitchHand : undefined
  const batter = mapPerson(batterRaw)
  const pitcher = mapPerson(pitcherRaw)
  const onDeck = mapPerson(ls.offense?.onDeck)
  const inHole = mapPerson(ls.offense?.inHole)
  return {
    gameId: gameId(gamePk),
    status: mapStatus(status),
    statusDetail: status.detailedState,
    inning: mapInning(ls),
    balls: ls.balls ?? 0,
    strikes: ls.strikes ?? 0,
    outs: ls.outs ?? 0,
    bases: mapBases(ls),
    ...(batter ? { batter: { ...batter, ...(batSide === 'L' || batSide === 'R' || batSide === 'S' ? { batSide } : {}) } } : {}),
    ...(pitcher ? { pitcher: { ...pitcher, ...(pitchHand === 'L' || pitchHand === 'R' ? { pitchHand } : {}) } } : {}),
    ...(onDeck ? { onDeck } : {}),
    ...(inHole ? { inHole } : {}),
    ...(ls.offense?.team?.id ? { offenseTeamId: teamId(ls.offense.team.id) } : {}),
    ...(ls.defense?.team?.id ? { defenseTeamId: teamId(ls.defense.team.id) } : {}),
    defense,
    score: { away: ls.teams?.away?.runs ?? 0, home: ls.teams?.home?.runs ?? 0 },
    ...(options.lastPlay ? { lastPlay: options.lastPlay } : {}),
    updatedAt: (options.now ?? new Date()).toISOString()
  }
}

// ---------------------------------------------------------------- schedule games

function mapDecisions(d: { winner?: RawPerson; loser?: RawPerson; save?: RawPerson } | undefined): Decisions | null {
  if (!d) return null
  const out: Decisions = {}
  const w = mapPerson(d.winner)
  const l = mapPerson(d.loser)
  const s = mapPerson(d.save)
  if (w) out.winner = w
  if (l) out.loser = l
  if (s) out.save = s
  return Object.keys(out).length ? out : null
}

const isUnderway = (status: GameStatus): boolean => status === 'live' || status === 'final' || status === 'suspended'

export function mapScheduleGame(raw: RawScheduleGame, leagueHint?: LeagueId): Game | null {
  const league = resolveLeague(raw.teams.home.team, leagueHint) ?? resolveLeague(raw.teams.away.team, leagueHint)
  if (!league) return null
  const status = mapStatus(raw.status)
  const ls = raw.linescore
  const side = (s: RawScheduleGame['teams']['home'], lsSide: { hits?: number; errors?: number } | undefined): GameTeam => ({
    team: mapTeam(s.team, league),
    score: isUnderway(status) ? (s.score ?? 0) : null,
    ...(lsSide?.hits !== undefined && isUnderway(status) ? { hits: lsSide.hits } : {}),
    ...(lsSide?.errors !== undefined && isUnderway(status) ? { errors: lsSide.errors } : {}),
    ...(s.leagueRecord ? { record: { wins: s.leagueRecord.wins, losses: s.leagueRecord.losses } } : {}),
    probablePitcher: mapPerson(s.probablePitcher) ?? null,
    ...(s.isWinner !== undefined ? { isWinner: s.isWinner } : {})
  })
  return {
    id: gameId(raw.gamePk),
    league,
    gameType: mapGameType(raw.gameType),
    gameTypeCode: raw.gameType,
    startTime: raw.gameDate,
    startTimeTbd: raw.status.startTimeTBD ?? false,
    officialDate: raw.officialDate,
    status,
    statusDetail: raw.status.reason ? `${raw.status.detailedState}: ${raw.status.reason}` : raw.status.detailedState,
    away: side(raw.teams.away, ls?.teams?.away),
    home: side(raw.teams.home, ls?.teams?.home),
    ...(raw.venue
      ? {
          venue: {
            name: raw.venue.name,
            ...(raw.venue.location?.city ? { city: raw.venue.location.city } : {}),
            ...(raw.venue.timeZone?.id ? { timeZone: raw.venue.timeZone.id } : {})
          }
        }
      : {}),
    scheduledInnings: raw.scheduledInnings ?? ls?.scheduledInnings ?? 9,
    inning: isUnderway(status) ? mapInning(ls) : null,
    situation: status === 'live' ? mapSituation(ls) : null,
    linescore: isUnderway(status) ? mapLinescore(ls, raw.scheduledInnings) : null,
    decisions: status === 'final' ? mapDecisions(raw.decisions) : null,
    ...(raw.seriesDescription ? { seriesDescription: raw.seriesDescription } : {}),
    ...(raw.description ? { description: raw.description } : {}),
    ...(raw.seriesGameNumber ? { seriesGameNumber: raw.seriesGameNumber } : {}),
    ...(raw.gamesInSeries ? { gamesInSeries: raw.gamesInSeries } : {}),
    doubleHeader: raw.doubleHeader && raw.doubleHeader !== 'N' ? { gameNumber: raw.gameNumber ?? 1 } : null
  }
}

/** Sort: live first, then by start time; finals and postponed keep their time slot. */
export function sortGames(games: Game[]): Game[] {
  const weight = (g: Game): number => (g.status === 'live' ? 0 : 1)
  return [...games].sort((a, b) => weight(a) - weight(b) || a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id))
}

// ---------------------------------------------------------------- boxscore

const num = (v: number | string | undefined): number => (typeof v === 'number' ? v : v ? Number(v) || 0 : 0)
const str = (v: number | string | undefined): string | undefined => (v === undefined || v === '' ? undefined : String(v))

function mapBatter(p: RawBoxPlayer): BatterLine {
  const b = p.stats?.batting ?? {}
  const order = Number(p.battingOrder ?? 0)
  const ref = mapPerson(p.person)!
  return {
    player: { ...ref, ...(p.jerseyNumber ? { jerseyNumber: p.jerseyNumber } : {}) },
    position: p.position?.abbreviation ?? '',
    order: Math.floor(order / 100),
    isSubstitute: order % 100 !== 0,
    ab: num(b.atBats),
    r: num(b.runs),
    h: num(b.hits),
    rbi: num(b.rbi),
    bb: num(b.baseOnBalls),
    so: num(b.strikeOuts),
    hr: num(b.homeRuns),
    lob: num(b.leftOnBase),
    ...(str(p.seasonStats?.batting?.avg) ? { avg: str(p.seasonStats?.batting?.avg) } : {}),
    ...(str(p.seasonStats?.batting?.ops) ? { ops: str(p.seasonStats?.batting?.ops) } : {})
  }
}

function mapPitcher(p: RawBoxPlayer): PitcherLine {
  const s = p.stats?.pitching ?? {}
  const note = str(s.note)?.replace(/^\(|\)$/g, '')
  const pitches = s.numberOfPitches ?? s.pitchesThrown
  return {
    player: mapPerson(p.person)!,
    ip: str(s.inningsPitched) ?? '0.0',
    h: num(s.hits),
    r: num(s.runs),
    er: num(s.earnedRuns),
    bb: num(s.baseOnBalls),
    so: num(s.strikeOuts),
    hr: num(s.homeRuns),
    ...(pitches !== undefined ? { pitches: num(pitches) } : {}),
    ...(s.strikes !== undefined ? { strikes: num(s.strikes) } : {}),
    ...(str(p.seasonStats?.pitching?.era) ? { era: str(p.seasonStats?.pitching?.era) } : {}),
    ...(note ? { note } : {})
  }
}

export function mapTeamBoxscore(t: RawBoxTeam, leagueHint?: LeagueId): TeamBoxscore {
  const player = (id: number) => t.players[`ID${id}`]
  const batters = t.batters
    .map(player)
    .filter((p): p is RawBoxPlayer => !!p && !!p.battingOrder)
    .sort((a, b) => Number(a.battingOrder) - Number(b.battingOrder))
    .map(mapBatter)
  const pitchers = t.pitchers
    .map(player)
    .filter((p): p is RawBoxPlayer => !!p)
    .map(mapPitcher)
  const tb = t.teamStats?.batting ?? {}
  const notes = [
    ...(t.note ?? []),
    ...(t.info ?? []).flatMap((group) => group.fieldList.map((f) => ({ label: f.label, value: f.value })))
  ]
  return {
    team: mapTeam(t.team, leagueHint),
    batters,
    pitchers,
    totals: {
      ab: num(tb.atBats),
      r: num(tb.runs),
      h: num(tb.hits),
      rbi: num(tb.rbi),
      bb: num(tb.baseOnBalls),
      so: num(tb.strikeOuts),
      hr: num(tb.homeRuns),
      lob: num(tb.leftOnBase)
    },
    notes
  }
}

/**
 * @param teams  richer team refs (the boxscore's own team objects lack abbreviations)
 */
export function mapBoxscore(
  gamePk: number,
  raw: RawBoxscore,
  leagueHint?: LeagueId,
  teams?: { away: TeamRef; home: TeamRef }
): Boxscore {
  const away = mapTeamBoxscore(raw.teams.away, leagueHint)
  const home = mapTeamBoxscore(raw.teams.home, leagueHint)
  if (teams) {
    away.team = teams.away
    home.team = teams.home
  }
  return {
    gameId: gameId(gamePk),
    away,
    home,
    info: (raw.info ?? []).filter((i): i is { label: string; value: string } => !!i.value)
  }
}

// ---------------------------------------------------------------- plays & full game detail

export function mapPlay(p: RawPlay): PlaySummary {
  const batter = mapPerson(p.matchup.batter)
  const pitcher = mapPerson(p.matchup.pitcher)
  return {
    index: p.about.atBatIndex,
    inning: p.about.inning,
    half: p.about.halfInning,
    event: p.result.event ?? '',
    eventType: p.result.eventType ?? '',
    description: p.result.description ?? '',
    isScoringPlay: p.about.isScoringPlay ?? false,
    isOut: p.result.isOut ?? false,
    rbi: p.result.rbi ?? 0,
    awayScore: p.result.awayScore ?? 0,
    homeScore: p.result.homeScore ?? 0,
    ...(batter ? { batter } : {}),
    ...(pitcher ? { pitcher } : {}),
    outsAfter: p.count.outs,
    ...(p.about.startTime ? { startTime: p.about.startTime } : {})
  }
}

export function mapFeedGame(feed: RawFeed): Game {
  const gd = feed.gameData
  const ls = feed.liveData.linescore
  const league = resolveLeague(gd.teams.home) ?? resolveLeague(gd.teams.away) ?? 'mlb'
  const status = mapStatus(gd.status)
  const underway = isUnderway(status)
  const awayRuns = ls.teams?.away?.runs ?? 0
  const homeRuns = ls.teams?.home?.runs ?? 0
  const side = (key: 'away' | 'home'): GameTeam => {
    const t = gd.teams[key]
    const lsSide = ls.teams?.[key]
    const runs = key === 'away' ? awayRuns : homeRuns
    const other = key === 'away' ? homeRuns : awayRuns
    return {
      team: mapTeam(t, league),
      score: underway ? runs : null,
      ...(underway && lsSide?.hits !== undefined ? { hits: lsSide.hits } : {}),
      ...(underway && lsSide?.errors !== undefined ? { errors: lsSide.errors } : {}),
      ...(t.record ? { record: { wins: t.record.wins, losses: t.record.losses } } : {}),
      probablePitcher: mapPerson(gd.probablePitchers?.[key]) ?? null,
      ...(status === 'final' ? { isWinner: runs > other } : {})
    }
  }
  return {
    id: gameId(feed.gamePk),
    league,
    gameType: mapGameType(gd.game.type),
    gameTypeCode: gd.game.type,
    startTime: gd.datetime.dateTime,
    startTimeTbd: gd.status.startTimeTBD ?? false,
    officialDate: gd.datetime.officialDate,
    status,
    statusDetail: gd.status.reason ? `${gd.status.detailedState}: ${gd.status.reason}` : gd.status.detailedState,
    away: side('away'),
    home: side('home'),
    ...(gd.venue
      ? {
          venue: {
            name: gd.venue.name,
            ...(gd.venue.location?.city ? { city: gd.venue.location.city } : {}),
            ...(gd.venue.timeZone?.id ? { timeZone: gd.venue.timeZone.id } : {})
          }
        }
      : {}),
    scheduledInnings: ls.scheduledInnings ?? 9,
    inning: underway ? mapInning(ls) : null,
    situation: status === 'live' ? mapSituation(ls) : null,
    linescore: underway ? mapLinescore(ls) : null,
    decisions: status === 'final' ? mapDecisions(feed.liveData.decisions) : null
  }
}

export function mapGameDetail(feed: RawFeed, now = new Date()): GameDetail {
  const game = mapFeedGame(feed)
  const players = feed.gameData.players ?? {}
  const hands: HandLookup = (id) => {
    const p = players[`ID${id}`]
    return p ? { batSide: p.batSide?.code, pitchHand: p.pitchHand?.code } : undefined
  }
  const allPlays = feed.liveData.plays.allPlays
  const current = feed.liveData.plays.currentPlay
  const hasPitchData = allPlays.some((p) => p.playEvents?.some((e) => e.isPitch && e.pitchData))
  const live =
    game.status === 'live'
      ? mapLiveState(feed.gamePk, feed.gameData.status, feed.liveData.linescore, {
          hands,
          lastPlay: [...allPlays].reverse().find((p) => p.about.isComplete)?.result.description ?? current?.result.description,
          now
        })
      : null
  const gi = feed.gameData.gameInfo
  const w = feed.gameData.weather
  return {
    game,
    live,
    linescore: game.linescore ?? null,
    boxscore:
      game.status === 'scheduled'
        ? null
        : mapBoxscore(feed.gamePk, feed.liveData.boxscore, game.league, { away: game.away.team, home: game.home.team }),
    plays: allPlays.filter((p) => p.about.isComplete).map(mapPlay),
    capabilities: { liveBases: true, pitchByPitch: hasPitchData, boxscore: true },
    ...(w && (w.condition || w.temp || w.wind)
      ? { weather: { ...(w.condition ? { condition: w.condition } : {}), ...(w.temp ? { temp: w.temp } : {}), ...(w.wind ? { wind: w.wind } : {}) } }
      : {}),
    ...(gi?.attendance ? { attendance: gi.attendance } : {}),
    ...(gi?.gameDurationMinutes ? { durationMinutes: gi.gameDurationMinutes } : {}),
    updatedAt: now.toISOString()
  }
}

// ---------------------------------------------------------------- standings

const DIVISION_ORDER = [201, 202, 200, 204, 205, 203] // AL East, Central, West, NL East, Central, West

export function gamesBehind(leader: { wins: number; losses: number }, team: { wins: number; losses: number }): number {
  return (leader.wins - team.wins + (team.losses - leader.losses)) / 2
}

export function formatGb(gb: number): string {
  return gb <= 0 ? '-' : gb.toFixed(1)
}

const pctOf = (w: number, l: number): number => (w + l === 0 ? 0 : w / (w + l))

function formatPct(w: number, l: number): string {
  const p = pctOf(w, l)
  return p >= 1 ? '1.000' : p.toFixed(3).replace(/^0/, '')
}

function split(r: RawTeamRecord, type: string): string | undefined {
  const s = r.records?.splitRecords?.find((x) => x.type === type)
  return s ? `${s.wins}-${s.losses}` : undefined
}

function mapStandingsGroup(rec: RawStandingsRecord, league: LeagueDef): StandingsGroup {
  const sorted = [...rec.teamRecords].sort((a, b) => {
    const ra = Number(a.divisionRank ?? a.leagueRank ?? 0)
    const rb = Number(b.divisionRank ?? b.leagueRank ?? 0)
    if (ra && rb && ra !== rb) return ra - rb
    return pctOf(b.wins, b.losses) - pctOf(a.wins, a.losses) || b.wins - a.wins
  })
  const leader = sorted[0]
  const rows: StandingsRow[] = sorted.map((r, i) => {
    const clinch = r.clinchIndicator && ['x', 'y', 'z', 'w', 'e'].includes(r.clinchIndicator) ? (r.clinchIndicator as ClinchMark) : null
    return {
      team: mapTeam(r.team, league.id),
      rank: i + 1,
      wins: r.wins,
      losses: r.losses,
      ...(r.ties ? { ties: r.ties } : {}),
      pct: formatPct(r.wins, r.losses),
      gb: leader ? formatGb(gamesBehind(leader, r)) : '-',
      ...(r.streak?.streakCode ? { streak: r.streak.streakCode } : {}),
      ...(split(r, 'lastTen') ? { lastTen: split(r, 'lastTen') } : {}),
      ...(split(r, 'home') ? { home: split(r, 'home') } : {}),
      ...(split(r, 'away') ? { away: split(r, 'away') } : {}),
      runsScored: r.runsScored ?? 0,
      runsAllowed: r.runsAllowed ?? 0,
      runDiff: r.runDifferential ?? (r.runsScored ?? 0) - (r.runsAllowed ?? 0),
      clinch
    }
  })
  const division = rec.division
  const spring =
    rec.standingsType === 'springTraining'
      ? (rec.teamRecords[0]?.team.springLeague?.name ?? (rec.league?.id !== undefined ? SPRING_LEAGUES[rec.league.id] : undefined))
      : undefined
  return {
    id: division?.id ? String(division.id) : String(rec.league?.id ?? league.id),
    name: spring ?? division?.nameShort ?? division?.name ?? league.shortName,
    rows,
    ...(league.playoffSpots && !spring ? { playoffSpots: league.playoffSpots } : {})
  }
}

/** Spring Training "leagues" in the MLB Stats API. */
export const SPRING_LEAGUES: Record<number, string> = { 114: 'Cactus League', 115: 'Grapefruit League' }

export function mapStandings(raw: RawStandings, league: LeagueDef, season: number, now = new Date()): Standings {
  const groups = raw.records.map((r) => mapStandingsGroup(r, league))
  groups.sort((a, b) => {
    const ia = DIVISION_ORDER.indexOf(Number(a.id))
    const ib = DIVISION_ORDER.indexOf(Number(b.id))
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
  return { league: league.id, season, groups, source: 'api', updatedAt: now.toISOString() }
}

/**
 * Fallback when the standings endpoint has nothing for a league: compute W-L and
 * runs from the season's final games.
 */
export function computeStandings(games: Game[], league: LeagueDef, season: number, now = new Date()): Standings {
  const table = new Map<string, { team: TeamRef; wins: number; losses: number; rs: number; ra: number; results: string[] }>()
  const row = (t: TeamRef) => {
    let r = table.get(t.id)
    if (!r) {
      r = { team: t, wins: 0, losses: 0, rs: 0, ra: 0, results: [] }
      table.set(t.id, r)
    }
    return r
  }
  const finals = games
    .filter((g) => g.status === 'final' && g.gameType === 'regular' && g.away.score !== null && g.home.score !== null)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  for (const g of finals) {
    const a = row(g.away.team)
    const h = row(g.home.team)
    const as = g.away.score!
    const hs = g.home.score!
    a.rs += as
    a.ra += hs
    h.rs += hs
    h.ra += as
    if (as === hs) continue
    const awayWon = as > hs
    ;(awayWon ? a : h).wins++
    ;(awayWon ? h : a).losses++
    a.results.push(awayWon ? 'W' : 'L')
    h.results.push(awayWon ? 'L' : 'W')
  }
  const streakOf = (results: string[]): string | undefined => {
    const last = results.at(-1)
    if (!last) return undefined
    let n = 0
    for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++
    return `${last}${n}`
  }
  const sorted = [...table.values()].sort((x, y) => pctOf(y.wins, y.losses) - pctOf(x.wins, x.losses) || y.wins - x.wins)
  const leader = sorted[0]
  const rows: StandingsRow[] = sorted.map((r, i) => {
    const last10 = r.results.slice(-10)
    const streak = streakOf(r.results)
    return {
      team: r.team,
      rank: i + 1,
      wins: r.wins,
      losses: r.losses,
      pct: formatPct(r.wins, r.losses),
      gb: leader ? formatGb(gamesBehind(leader, r)) : '-',
      ...(streak ? { streak } : {}),
      lastTen: `${last10.filter((x) => x === 'W').length}-${last10.filter((x) => x === 'L').length}`,
      runsScored: r.rs,
      runsAllowed: r.ra,
      runDiff: r.rs - r.ra,
      clinch: null
    }
  })
  return {
    league: league.id,
    season,
    groups: [{ id: league.id, name: league.shortName, rows, ...(league.playoffSpots ? { playoffSpots: league.playoffSpots } : {}) }],
    source: 'computed',
    updatedAt: now.toISOString()
  }
}

// ---------------------------------------------------------------- calendar

export function mapCalendar(raw: RawCalendar): CalendarDay[] {
  const byDate = new Map<string, { games: number; types: Set<GameType> }>()
  for (const d of raw.dates ?? []) {
    const entry = byDate.get(d.date) ?? { games: 0, types: new Set<GameType>() }
    for (const g of d.games ?? []) {
      entry.games++
      entry.types.add(mapGameType(g.gameType))
    }
    byDate.set(d.date, entry)
  }
  return [...byDate.entries()]
    .filter(([, e]) => e.games > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, e]) => ({ date, games: e.games, types: [...e.types] }))
}

// ---------------------------------------------------------------- highlights

function parseDuration(d: string | undefined): number | undefined {
  if (!d) return undefined
  const parts = d.split(':').map(Number)
  if (parts.some((n) => !Number.isFinite(n))) return undefined
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}

function videoKind(item: RawHighlightItem): GameVideo['kind'] {
  const text = `${item.headline ?? ''} ${item.title ?? ''}`.toLowerCase()
  const keywords = (item.keywordsAll ?? []).map((k) => `${k.value ?? ''} ${k.displayName ?? ''}`.toLowerCase()).join(' ')
  if (text.includes('condensed game') || keywords.includes('condensed')) return 'condensed'
  if (/\bhighlights\b|\brecap\b/.test(text) || keywords.includes('game-recap') || keywords.includes('game recap')) return 'recap'
  return 'clip'
}

/** Recap first, then the condensed game, then up to `maxClips` individual plays. */
export function mapGameVideos(raw: RawContent, maxClips = 12): GameVideo[] {
  const items = raw.highlights?.highlights?.items ?? []
  const videos: GameVideo[] = []
  for (const item of items) {
    const mp4 = item.playbacks?.find((p) => p.name === 'mp4Avc') ?? item.playbacks?.find((p) => p.url.endsWith('.mp4'))
    if (!mp4) continue
    const cuts = item.image?.cuts ?? []
    const poster = [...cuts].sort((a, b) => Math.abs((a.width ?? 0) - 960) - Math.abs((b.width ?? 0) - 960))[0]?.src
    const duration = parseDuration(item.duration)
    videos.push({
      id: String(item.id ?? item.slug ?? mp4.url),
      title: item.headline ?? item.title ?? 'Highlight',
      ...(item.blurb || item.description ? { description: item.blurb ?? item.description } : {}),
      url: mp4.url,
      ...(poster ? { poster } : {}),
      ...(duration !== undefined ? { durationSec: duration } : {}),
      kind: videoKind(item)
    })
  }
  const rank = { recap: 0, condensed: 1, clip: 2 }
  const sorted = videos.sort((a, b) => rank[a.kind] - rank[b.kind])
  const main = sorted.filter((v) => v.kind !== 'clip')
  return [...main, ...sorted.filter((v) => v.kind === 'clip').slice(0, maxClips)]
}
