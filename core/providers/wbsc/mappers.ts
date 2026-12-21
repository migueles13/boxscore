/**
 * Pure mapping: WBSC stats platform -> Diamond domain model. Ids are prefixed per
 * league (`cze-207078` for a game, `cze-t1960` for a team) because each federation
 * runs its own copy of the platform.
 */
import type { LeagueDef } from '@shared/leagues'
import type {
  StatGroup,
  StatLine,
  BatterLine,
  Boxscore,
  Game,
  GameStatus,
  LineScore,
  LineScoreInning,
  LiveState,
  PitcherLine,
  PlayerRef,
  PlaySummary,
  StandingsGroup,
  TeamBoxscore,
  TeamRef
} from '@shared/types'
import { computeStandings } from '../mlbStats/mappers'
import { logoSources } from '../../services/logoSources'
import type { RawWbscBoxPlayer, RawWbscGame, RawWbscPlay, RawWbscStatRow, WbscBoxData } from './raw'
import { deriveRates, parseInnings } from '@shared/stats'

export const wbscGameId = (league: LeagueDef, id: number): string => `${league.id}-${id}`

export function parseWbscGameId(league: LeagueDef, id: string): number | null {
  const m = new RegExp(`^${league.id}-(\\d{1,10})$`).exec(id)
  return m ? Number(m[1]) : null
}

/** "Tenerife Marlins Puerto Cruz (ESP)" -> "Tenerife Marlins Puerto Cruz". */
export const cleanTeamName = (label: string): string => label.replace(/\s*\([A-Z]{3}\)\s*$/, '').trim()

/** "HANUš" -> "Hanuš", "van der BERG" -> "Van Der Berg". */
export function properCase(name: string): string {
  return name
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
    .trim()
}

export function mapWbscTeam(league: LeagueDef, g: RawWbscGame, side: 'home' | 'away'): TeamRef {
  const t = side === 'home' ? g.home_team : g.away_team
  const label = cleanTeamName((side === 'home' ? g.homelabel : g.awaylabel) ?? t?.teamlabel ?? 'Team')
  const sourceId = t?.teamid ?? (side === 'home' ? g.homeid : g.awayid) ?? 0
  const id = `${league.id}-t${sourceId}`
  const abbr = (side === 'home' ? g.homeioc : g.awayioc) ?? t?.teamcode ?? label.slice(0, 3).toUpperCase()
  const logo = side === 'home' ? g.home_flag : g.away_flag
  logoSources.register(id, logo)
  return { id, league: league.id, name: label, shortName: label, abbreviation: abbr, logoUrl: logo ?? null }
}

export function mapWbscStatus(g: RawWbscGame): GameStatus {
  const text = g.gamestatustext ?? ''
  if (/^F/i.test(text)) return 'final'
  const s = g.gamestatus ?? 0
  if (s === 1) return 'live'
  if (s === 4) return 'suspended'
  if (s === -3) return 'cancelled'
  if (s < 0) return 'postponed'
  // Some federations finish games without the "F" text: a score and a past start mean final.
  if ((s === 2 || s === 3) && (g.homeruns ?? 0) + (g.awayruns ?? 0) > 0) return 'final'
  return 'scheduled'
}

const STATUS_TEXT: Record<GameStatus, string> = {
  scheduled: 'Scheduled',
  pregame: 'Pre-game',
  live: 'In progress',
  final: 'Final',
  postponed: 'Postponed',
  suspended: 'Suspended',
  cancelled: 'Cancelled'
}

/** Stage of a game: the round group's name, or the game code ("Playoff", "Jornada 3ª"). */
export function stageOf(g: RawWbscGame): string {
  return g.diamondStage ?? sourceStage(g)
}

/**
 * The stage as the source names it: the group's name, else the game code. Codes that
 * only number the game ("76", "#12") say nothing; round codes are spelled out
 * (Great Britain: "SF1G2" = semi-final 1, game 2; "CG1" = championship game 1).
 */
function sourceStage(g: RawWbscGame): string {
  const groupId = g.wbsc_tournament_group_id
  const group = [...(g.home_team?.groups ?? []), ...(g.away_team?.groups ?? [])].find((x) => x.id === groupId)
  const name = group?.name?.trim() || (g.gamecode ?? '').trim()
  if (/^#?\d+$/.test(name)) return ''
  const code = /^(QF|SF|CG|F)\d*(G\d+)?$/i.exec(name)?.[1]?.toUpperCase()
  if (code) return code === 'QF' ? 'Quarter-finals' : code === 'SF' ? 'Semi-finals' : 'Final'
  return name
}

export const isPlayoffStage = (stage: string): boolean =>
  /play-?off|semi|final|cuartos|quarter|championship|čtvrtfin|semifin|\bseries\b|3rd place|third place|tercer lugar/i.test(stage)

/**
 * Fills in games without a stage when the rest of the season has names (Great Britain
 * 2024-25, Colombia 2025-26): after the last regular-season game they are play-offs,
 * before it they belong to the regular season.
 */
export function resolveStages(raw: RawWbscGame[]): RawWbscGame[] {
  const stages = raw.map(sourceStage)
  const regular = raw.filter((_, i) => stages[i] && !isPlayoffStage(stages[i]!))
  if (!regular.length || stages.every(Boolean)) return raw
  const lastRegular = regular.map(startInstant).sort().at(-1)!
  const count = new Map<string, number>()
  for (const g of regular) count.set(sourceStage(g), (count.get(sourceStage(g)) ?? 0) + 1)
  const main = [...count].sort((a, b) => b[1] - a[1])[0]![0]
  return raw.map((g, i) => (stages[i] ? g : { ...g, diamondStage: startInstant(g) > lastRegular ? 'Play-offs' : main }))
}

function startInstant(g: RawWbscGame): string {
  const t = g.utc ? new Date(g.utc) : g.start ? new Date(g.start.replace(' ', 'T')) : null
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : new Date(0).toISOString()
}

export function playedInnings(g: RawWbscGame): number {
  const fromText = /^F\/(\d+)/i.exec(g.gamestatustext ?? '')
  if (fromText) return Number(fromText[1])
  let last = 0
  for (let i = 1; i <= 15; i++) {
    if ((g[`runshome${i}`] ?? 0) > 0 || (g[`runsaway${i}`] ?? 0) > 0) last = i
  }
  return Math.max(last, g.innings ?? 9)
}

export function mapWbscLinescore(g: RawWbscGame, status: GameStatus): LineScore | null {
  if (status === 'scheduled' || status === 'postponed' || status === 'cancelled') return null
  const scheduled = g.innings ?? 9
  const n = status === 'final' ? playedInnings(g) : Math.max(1, ...range(15).filter((i) => (g[`runsaway${i}`] ?? 0) > 0 || (g[`runshome${i}`] ?? 0) > 0))
  const innings: LineScoreInning[] = range(n).map((i) => ({
    num: i,
    away: { runs: g[`runsaway${i}`] ?? 0 },
    home: { runs: g[`runshome${i}`] ?? 0 }
  }))
  // The home team does not bat in the last inning when it is already ahead.
  const last = innings.at(-1)
  if (status === 'final' && last && (g.homeruns ?? 0) > (g.awayruns ?? 0) && last.home.runs === 0 && n >= scheduled) {
    const homeBefore = innings.slice(0, -1).reduce((a, x) => a + (x.home.runs ?? 0), 0)
    if (homeBefore > (g.awayruns ?? 0)) last.home.runs = null
  }
  return {
    scheduledInnings: scheduled,
    innings,
    totals: {
      away: { runs: g.awayruns ?? 0, hits: g.awayhits ?? 0, errors: g.awayerrors ?? 0 },
      home: { runs: g.homeruns ?? 0, hits: g.homehits ?? 0, errors: g.homeerrors ?? 0 }
    }
  }
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i + 1)
}

export function mapWbscGame(league: LeagueDef, g: RawWbscGame): Game {
  const status = mapWbscStatus(g)
  const stage = stageOf(g)
  const hasScore = status === 'final' || status === 'live' || status === 'suspended'
  const away = mapWbscTeam(league, g, 'away')
  const home = mapWbscTeam(league, g, 'home')
  const ar = g.awayruns ?? 0
  const hr = g.homeruns ?? 0
  const live = status === 'live'
  return {
    id: wbscGameId(league, g.id),
    league: league.id,
    gameType: isPlayoffStage(stage) ? 'postseason' : 'regular',
    ...(stage ? { gameTypeCode: stage } : {}),
    startTime: startInstant(g),
    startTimeTbd: false,
    officialDate: (g.start_date ?? g.start ?? '').slice(0, 10),
    status,
    statusDetail: status === 'final' && g.gamestatustext && g.gamestatustext !== 'F' ? `Final/${g.gamestatustext.slice(2)}` : STATUS_TEXT[status],
    away: {
      team: away,
      score: hasScore ? ar : null,
      hits: g.awayhits ?? 0,
      errors: g.awayerrors ?? 0,
      ...(status === 'final' && ar !== hr ? { isWinner: ar > hr } : {})
    },
    home: {
      team: home,
      score: hasScore ? hr : null,
      hits: g.homehits ?? 0,
      errors: g.homeerrors ?? 0,
      ...(status === 'final' && ar !== hr ? { isWinner: hr > ar } : {})
    },
    ...(g.stadium || g.location ? { venue: { name: (g.stadium || g.location)!, ...(g.location && g.stadium ? { city: g.location } : {}), ...(g.start_tz ? { timeZone: g.start_tz } : {}) } } : {}),
    scheduledInnings: g.innings ?? 9,
    ...(live
      ? {
          situation: {
            balls: g.balls ?? 0,
            strikes: g.strikes ?? 0,
            outs: g.outs ?? 0,
            bases: {
              ...(g.runner1 ? { first: { id: `${league.id}-p${g.runner1}`, name: 'Runner' } } : {}),
              ...(g.runner2 ? { second: { id: `${league.id}-p${g.runner2}`, name: 'Runner' } } : {}),
              ...(g.runner3 ? { third: { id: `${league.id}-p${g.runner3}`, name: 'Runner' } } : {})
            }
          }
        }
      : {}),
    linescore: mapWbscLinescore(g, status),
    ...(stage && isPlayoffStage(stage) ? { seriesDescription: stage } : {})
  }
}

/** Standings per group of the event (regular phase first), from final games. */
export function wbscStandingsGroups(league: LeagueDef, raw: RawWbscGame[], season: number): StandingsGroup[] {
  const order: string[] = []
  const byStage = new Map<string, Game[]>()
  // Games given a stage by resolveStages join the group that carries that name.
  const keyOfName = new Map<string, string>()
  for (const g of raw) if (g.wbsc_tournament_group_id && !g.diamondStage) keyOfName.set(stageOf(g), String(g.wbsc_tournament_group_id))
  for (const g of raw) {
    if (isPlayoffStage(stageOf(g))) continue
    const key = (g.diamondStage && keyOfName.get(g.diamondStage)) || (g.wbsc_tournament_group_id ? String(g.wbsc_tournament_group_id) : 'main')
    if (!byStage.has(key)) order.push(key)
    byStage.set(key, [...(byStage.get(key) ?? []), mapWbscGame(league, g)])
  }
  const groups: StandingsGroup[] = []
  for (const key of order) {
    const games = byStage.get(key)!.filter((g) => g.gameType === 'regular')
    if (!games.some((g) => g.status === 'final')) continue
    const table = computeStandings(games, league, season).groups[0]
    if (!table) continue
    const sample = raw.find((g) => String(g.wbsc_tournament_group_id ?? 'main') === key)
    const name = sample ? stageOf(sample) : ''
    groups.push({ ...table, id: key, name: name && !/^jornada/i.test(name) ? name : 'Regular season' })
  }
  return groups
}

// ---------------------------------------------------------------- box score & plays

function playerRef(league: LeagueDef, p: RawWbscBoxPlayer): PlayerRef {
  const first = properCase(p.firstname ?? '')
  const last = properCase(p.lastname ?? '')
  return {
    id: `${league.id}-p${p.playerid}`,
    name: `${first} ${last}`.trim() || `#${p.playerid}`,
    shortName: last ? `${last}${first ? `, ${first[0]}` : ''}` : first,
    ...(p.uniform ? { jerseyNumber: String(p.uniform) } : {})
  }
}

const n = (v: number | undefined): number => v ?? 0

function teamBox(league: LeagueDef, team: TeamRef, spots: Record<string, RawWbscBoxPlayer[]>): TeamBoxscore {
  const batters: BatterLine[] = []
  const pitchers: PitcherLine[] = []
  const seenPitchers = new Set<number>()
  const spotKeys = Object.keys(spots)
    .map(Number)
    .sort((a, b) => a - b)
  for (const spot of spotKeys) {
    const list = spots[String(spot)]
    for (const p of Array.isArray(list) ? list : []) {
      if (spot >= 1 && spot <= 9 && (n(p.pa) > 0 || !p.sub || n(p.ab) > 0)) {
        batters.push({
          player: playerRef(league, p),
          position: (p.pos ?? '').toUpperCase(),
          order: spot,
          isSubstitute: !!p.sub,
          ab: n(p.ab),
          r: n(p.r),
          h: n(p.h),
          rbi: n(p.rbi),
          bb: n(p.bb),
          so: n(p.so),
          hr: n(p.hr),
          lob: 0
        })
      }
      const ip = p.pitch_ip ?? '0.0'
      if ((n(p.pitch_appear) > 0 || ip !== '0.0' || n(p.pitch_pitches) > 0) && !seenPitchers.has(p.playerid)) {
        seenPitchers.add(p.playerid)
        const note = p.pitch_win ? 'W' : p.pitch_loss ? 'L' : p.pitch_save ? 'S' : undefined
        pitchers.push({
          player: playerRef(league, p),
          ip,
          h: n(p.pitch_h),
          r: n(p.pitch_r),
          er: n(p.pitch_er),
          bb: n(p.pitch_bb),
          so: n(p.pitch_so),
          hr: n(p.pitch_hr),
          ...(p.pitch_pitches ? { pitches: p.pitch_pitches } : {}),
          ...(p.pitch_strikes ? { strikes: p.pitch_strikes } : {}),
          ...(note ? { note } : {})
        })
      }
    }
  }
  const sum = (k: keyof BatterLine) => batters.reduce((a, b) => a + (typeof b[k] === 'number' ? (b[k] as number) : 0), 0)
  return {
    team,
    batters,
    pitchers,
    totals: { ab: sum('ab'), r: sum('r'), h: sum('h'), rbi: sum('rbi'), bb: sum('bb'), so: sum('so'), hr: sum('hr'), lob: 0 },
    notes: []
  }
}

export function mapWbscBoxscore(league: LeagueDef, data: WbscBoxData, game: Game): Boxscore {
  const g = data.game
  return {
    gameId: game.id,
    away: teamBox(league, game.away.team, data.box[String(g.awayid)] ?? {}),
    home: teamBox(league, game.home.team, data.box[String(g.homeid)] ?? {}),
    info: g.weather ? [{ label: 'Weather', value: g.weather }] : []
  }
}

function allPlayers(data: WbscBoxData): RawWbscBoxPlayer[] {
  return Object.values(data.box).flatMap((spots) => Object.values(spots).flatMap((ps) => (Array.isArray(ps) ? ps : [])))
}

const NARRATIVE_EVENTS: [RegExp, string, string][] = [
  [/home run|homers/i, 'Home Run', 'home_run'],
  [/\btriples?\b/i, 'Triple', 'triple'],
  [/\bdoubles?\b/i, 'Double', 'double'],
  [/\bsingles?\b/i, 'Single', 'single'],
  [/strikes? out|struck out/i, 'Strikeout', 'strikeout'],
  [/hit by pitch|hit by a pitch/i, 'Hit By Pitch', 'hit_by_pitch'],
  [/\bwalks?\b|base on balls/i, 'Walk', 'walk'],
  [/reaches on (an? )?(fielding |throwing )?error/i, 'Error', 'field_error'],
  [/sacrifice|sac fly|sac bunt/i, 'Sacrifice', 'sac'],
  [/steals/i, 'Stolen Base', 'stolen_base'],
  [/caught stealing/i, 'Caught Stealing', 'caught_stealing'],
  [/double play/i, 'Double Play', 'double_play'],
  [/(flies|grounds|lines|pops|fouls) out|out at|\bout\b/i, 'Out', 'field_out'],
  [/substitution|replaces|pinch/i, 'Substitution', 'substitution']
]

function playEvent(p: RawWbscPlay): { event: string; type: string } {
  for (const [re, event, type] of NARRATIVE_EVENTS) if (re.test(p.narrative ?? '')) return { event, type }
  if (p.homerun) return { event: 'Home Run', type: 'home_run' }
  if (p.triple) return { event: 'Triple', type: 'triple' }
  if (p.double) return { event: 'Double', type: 'double' }
  if (p.h) return { event: 'Single', type: 'single' }
  if (p.strikeout) return { event: 'Strikeout', type: 'strikeout' }
  if (p.hbp) return { event: 'Hit By Pitch', type: 'hit_by_pitch' }
  if (p.bb) return { event: 'Walk', type: 'walk' }
  if (p.roe) return { event: 'Error', type: 'field_error' }
  if (p.sac) return { event: 'Sacrifice', type: 'sac' }
  if (p.sb) return { event: 'Stolen Base', type: 'stolen_base' }
  if (p.cs) return { event: 'Caught Stealing', type: 'caught_stealing' }
  if (p.out) return { event: 'Out', type: 'field_out' }
  return { event: 'Play', type: 'other' }
}

export function mapWbscPlays(league: LeagueDef, data: WbscBoxData): PlaySummary[] {
  const names = new Map<number, PlayerRef>()
  for (const p of allPlayers(data)) names.set(p.playerid, playerRef(league, p))
  let away = 0
  let home = 0
  // The source's `outs` is the count *before* the play: the outs after it are the
  // next play's in the same half-inning, or three when the half ends (walk-offs excepted).
  const outsAfter = (i: number): number => {
    const p = data.plays[i]!
    const next = data.plays[i + 1]
    if (next && n(next.inning) === n(p.inning) && !!next.home === !!p.home) return n(next.outs)
    if (!next && p.home) return Math.min(3, n(p.outs) + (p.out || /\bouts?\b/i.test(p.narrative ?? '') ? 1 : 0))
    return 3
  }
  return data.plays.map((p, index) => {
    const half = p.home ? 'bottom' : 'top'
    const runs = n(p.runs)
    if (half === 'top') away += runs
    else home += runs
    const { event, type } = playEvent(p)
    const batter = p.batterid ? names.get(p.batterid) : undefined
    const pitcher = p.pitcherid ? names.get(p.pitcherid) : undefined
    return {
      index,
      inning: n(p.inning),
      half,
      event,
      eventType: type,
      description: p.narrative ?? '',
      isScoringPlay: runs > 0,
      isOut: !!p.out || type === 'field_out' || type === 'strikeout' || type === 'double_play' || type === 'caught_stealing',
      rbi: n(p.rbi),
      awayScore: away,
      homeScore: home,
      ...(batter ? { batter } : {}),
      ...(pitcher ? { pitcher } : {}),
      outsAfter: outsAfter(index)
    }
  })
}

export function mapWbscLive(league: LeagueDef, data: WbscBoxData, game: Game, now = new Date()): LiveState {
  const g = data.game
  const last = data.plays.at(-1)
  const plays = mapWbscPlays(league, data)
  const lastPlay = plays.at(-1)
  const names = new Map<number, PlayerRef>()
  for (const p of allPlayers(data)) names.set(p.playerid, playerRef(league, p))
  const runner = (id: number | undefined) => (id ? (names.get(id) ?? { id: `${league.id}-p${id}`, name: 'Runner' }) : undefined)
  const first = runner(g.runner1)
  const second = runner(g.runner2)
  const third = runner(g.runner3)
  const inning = last?.inning ?? 1
  const half = last?.home ? 'bottom' : 'top'
  const batter = last?.batterid ? names.get(last.batterid) : undefined
  const pitcher = last?.pitcherid ? names.get(last.pitcherid) : undefined
  return {
    gameId: game.id,
    status: game.status,
    statusDetail: game.statusDetail,
    inning: { number: inning, half, state: half, ordinal: ordinal(inning) },
    balls: n(g.balls),
    strikes: n(g.strikes),
    outs: n(g.outs),
    bases: { ...(first ? { first } : {}), ...(second ? { second } : {}), ...(third ? { third } : {}) },
    ...(batter ? { batter } : {}),
    ...(pitcher ? { pitcher } : {}),
    offenseTeamId: half === 'top' ? game.away.team.id : game.home.team.id,
    defenseTeamId: half === 'top' ? game.home.team.id : game.away.team.id,
    defense: {},
    score: { away: n(g.awayruns), home: n(g.homeruns) },
    ...(lastPlay ? { lastPlay: lastPlay.description } : {}),
    updatedAt: now.toISOString()
  }
}

export function ordinal(k: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = k % 100
  return `${k}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

// ---------------------------------------------------------------- player stats

const WBSC_BATTING: Record<string, string> = {
  g: 'g',
  ab: 'ab',
  r: 'r',
  h: 'h',
  double: '2b',
  triple: '3b',
  hr: 'hr',
  rbi: 'rbi',
  tb: 'tb',
  bb: 'bb',
  hbp: 'hbp',
  so: 'so',
  sf: 'sf',
  sb: 'sb',
  cs: 'cs'
}

const WBSC_PITCHING: Record<string, string> = {
  pitch_appear: 'g',
  pitch_gs: 'gs',
  pitch_win: 'w',
  pitch_loss: 'l',
  pitch_save: 'sv',
  pitch_cg: 'cg',
  pitch_sho: 'sho',
  pitch_h: 'h',
  pitch_r: 'r',
  pitch_er: 'er',
  pitch_hr: 'hr',
  pitch_bb: 'bb',
  pitch_so: 'so',
  pitch_hbp: 'hbp'
}

export const WBSC_STATS_COLUMNS: Record<StatGroup, string[]> = {
  hitting: ['g', 'pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'sb', 'cs', 'bb', 'so', 'hbp', 'sf', 'tb', 'avg', 'obp', 'slg', 'ops'],
  pitching: ['g', 'gs', 'w', 'l', 'era', 'sv', 'cg', 'sho', 'ip', 'h', 'r', 'er', 'hr', 'bb', 'so', 'hbp', 'whip', 'k9', 'bb9']
}

/** "<span class="lastname">ANTOŇ</span><br><span class="firstname">Michal</span>" -> "Michal Antoň". */
export function wbscPlayerName(html: string | undefined): string {
  const last = /class="lastname">([^<]*)</.exec(html ?? '')?.[1]
  const first = /class="firstname">([^<]*)</.exec(html ?? '')?.[1]
  if (!last && !first) return (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return [first ? nameCase(first.trim()) : '', last ? nameCase(last.trim()) : ''].filter(Boolean).join(' ')
}

/** "ČERVENKA" -> "Červenka", "DE LA CRUZ" -> "De La Cruz"; mixed-case words stay as they are ("McDonald"). */
export function nameCase(s: string): string {
  return s.replace(/\p{L}[\p{L}'’]*/gu, (w) => (w.length > 1 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w))
}

export function mapWbscStatLine(group: StatGroup, row: RawWbscStatRow): StatLine {
  const keys = group === 'hitting' ? WBSC_BATTING : WBSC_PITCHING
  const out: StatLine = {}
  for (const [from, to] of Object.entries(keys)) {
    const v = Number(row[from])
    if (row[from] !== undefined && row[from] !== '' && Number.isFinite(v)) out[to] = v
  }
  if (group === 'hitting') {
    // No plate appearances in the feed: AB + BB + HBP + SF + SH.
    if (out.ab !== undefined) out.pa = out.ab + (out.bb ?? 0) + (out.hbp ?? 0) + (out.sf ?? 0) + (Number(row.sh) || 0)
  } else {
    const ip = parseInnings(row.pitch_ip as string | undefined)
    if (ip !== undefined) out.ip = ip
  }
  // Averages come as integers (317 = .317): recomputed from the counts instead.
  return deriveRates(group, out, true)
}
