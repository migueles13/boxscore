/**
 * MLB Stats API -> Diamond Reference: stat lines, league stat tables, player pages
 * and game logs. Pure mapping functions (tested with recorded fixtures).
 */
import { LEAGUES, seasonLabel, type LeagueDef, type LeagueId } from '@shared/leagues'
import { deriveRates, parseInnings, qualifies, sumLines } from '@shared/stats'
import type {
  GameLogRow,
  PlayerCareer,
  PlayerPage,
  PlayerSeasonRow,
  PlayerTotals,
  StatGroup,
  StatLine,
  StatRow,
  TeamRecordBoard,
  TeamRef
} from '@shared/types'
import type { RawLeaders, RawPersonFull, RawStat, RawStatSplit, RawStats } from './raw'
import { parentOrg } from './mappers'

const HITTING_KEYS: Record<string, string> = {
  gamesPlayed: 'g',
  plateAppearances: 'pa',
  atBats: 'ab',
  runs: 'r',
  hits: 'h',
  doubles: '2b',
  triples: '3b',
  homeRuns: 'hr',
  rbi: 'rbi',
  stolenBases: 'sb',
  caughtStealing: 'cs',
  baseOnBalls: 'bb',
  strikeOuts: 'so',
  hitByPitch: 'hbp',
  sacFlies: 'sf',
  totalBases: 'tb',
  avg: 'avg',
  obp: 'obp',
  slg: 'slg',
  ops: 'ops'
}

const PITCHING_KEYS: Record<string, string> = {
  gamesPitched: 'g',
  gamesStarted: 'gs',
  wins: 'w',
  losses: 'l',
  saves: 'sv',
  holds: 'hld',
  completeGames: 'cg',
  shutouts: 'sho',
  hits: 'h',
  runs: 'r',
  earnedRuns: 'er',
  homeRuns: 'hr',
  baseOnBalls: 'bb',
  strikeOuts: 'so',
  hitBatsmen: 'hbp',
  era: 'era',
  whip: 'whip',
  strikeoutsPer9Inn: 'k9',
  walksPer9Inn: 'bb9'
}

/** "-.--", ".---" and "*.**" mean "not defined" (no at bats, no innings). */
function num(v: number | string | undefined): number | undefined {
  if (v === undefined || v === null) return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (!/\d/.test(v) || /[*-]\.?[*-]/.test(v)) return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

export function mapStatLine(group: StatGroup, raw: RawStat): StatLine {
  const keys = group === 'hitting' ? HITTING_KEYS : PITCHING_KEYS
  const out: StatLine = {}
  for (const [from, to] of Object.entries(keys)) {
    const v = num(raw[from])
    if (v !== undefined) out[to] = v
  }
  if (group === 'pitching') {
    if (out.g === undefined) {
      const g = num(raw.gamesPlayed)
      if (g !== undefined) out.g = g
    }
    const ip = typeof raw.outs === 'number' ? raw.outs / 3 : parseInnings(raw.inningsPitched as string | undefined)
    if (ip !== undefined) out.ip = ip
  }
  return deriveRates(group, out)
}

// ---------------------------------------------------------------- levels

const SPORT_LEVEL: Record<number, string> = { 1: 'MLB', 11: 'AAA', 12: 'AA', 13: 'A+', 14: 'A', 15: 'A-', 16: 'Rookie', 17: 'Winter', 51: 'WBC' }

/** The app league a stat row belongs to (MLB, a minors level, a winter league). */
export function leagueOfSplit(sportId: number | undefined, leagueId: number | undefined): LeagueDef | undefined {
  if (sportId === 17 || sportId === 51) return LEAGUES.find((l) => l.provider === 'ms' && l.sportId === sportId && l.sourceLeagueIds?.includes(leagueId ?? -1))
  return LEAGUES.find((l) => l.provider === 'ms' && l.sportId === sportId)
}

export function levelOf(sportId: number | undefined, leagueId: number | undefined, abbreviation?: string): { level: string; league?: LeagueDef } {
  const league = leagueOfSplit(sportId, leagueId)
  if (sportId === 17 || sportId === 51) return { level: league?.shortName ?? abbreviation ?? 'Winter', league }
  return { level: SPORT_LEVEL[sportId ?? 0] ?? abbreviation ?? '?', league }
}

/** Order of levels inside one season: majors first, then the minors top-down, winter last. */
const LEVEL_ORDER = ['MLB', 'NPB', 'AAA', 'AA', 'A+', 'A', 'A-', 'Rookie']
const levelRank = (level: string): number => {
  const i = LEVEL_ORDER.indexOf(level)
  return i === -1 ? LEVEL_ORDER.length : i
}

// ---------------------------------------------------------------- player career

/**
 * Year-by-year rows at every level. The API adds a total row (no team) for seasons
 * with several teams at one level and a "Minors" total (sportId 21): both dropped,
 * the per-level totals are computed here.
 */
export function mapCareer(group: StatGroup, raw: RawStats | undefined): PlayerCareer {
  const splits = (raw?.stats ?? []).flatMap((b) => b.splits)
  const rows: PlayerSeasonRow[] = []
  for (const sp of splits) {
    const sportId = sp.sport?.id
    if (sportId === 21 || !sp.season) continue
    if (!sp.team) continue
    const season = Number(sp.season)
    const { level, league } = levelOf(sportId, sp.league?.id, sp.sport?.abbreviation)
    const parent = sportId !== 1 ? parentOrg(sp.team) : undefined
    rows.push({
      season,
      seasonLabel: league ? seasonLabel(league, season) : String(season),
      level,
      league: league?.id,
      leagueName: sp.league?.name,
      team: { id: `ms-${sp.team.id}`, abbreviation: sp.team.abbreviation ?? '', name: sp.team.name },
      ...(parent ? { parent } : {}),
      stats: mapStatLine(group, sp.stat)
    })
  }
  return { rows: sortCareer(rows), totals: careerTotals(group, rows) }
}

/** Oldest first; in a year, the summer leagues (MLB first, then the minors, NPB) before the winter ones. */
export function sortCareer(rows: PlayerSeasonRow[]): PlayerSeasonRow[] {
  return rows.sort((a, b) => a.season - b.season || winterLast(a) - winterLast(b) || levelRank(b.level) - levelRank(a.level))
}

/** One career from two sources (MLB Stats and npb.jp): rows merged, totals again. */
export function mergeCareers(group: StatGroup, a: PlayerCareer, b: PlayerCareer): PlayerCareer {
  const rows = sortCareer([...a.rows, ...b.rows])
  return { rows, totals: careerTotals(group, rows) }
}

/** Winter seasons start in the autumn: after the summer rows of the same year. */
const winterLast = (r: PlayerSeasonRow): number => (r.league && LEAGUES.find((l) => l.id === r.league)?.sportId === 17 ? 1 : 0)

export function careerTotals(group: StatGroup, rows: PlayerSeasonRow[]): PlayerTotals[] {
  if (!rows.length) return []
  const byLevel = new Map<string, PlayerSeasonRow[]>()
  for (const r of rows) {
    const key = r.level
    byLevel.set(key, [...(byLevel.get(key) ?? []), r])
  }
  const minorLevels = ['AAA', 'AA', 'A+', 'A', 'A-', 'Rookie']
  const out: PlayerTotals[] = []
  const seasons = (list: PlayerSeasonRow[]) => new Set(list.map((r) => r.season)).size
  const mlb = byLevel.get('MLB')
  if (mlb) out.push({ label: 'MLB', league: 'mlb', seasons: seasons(mlb), stats: sumLines(group, mlb.map((r) => r.stats)) })
  const minors = rows.filter((r) => minorLevels.includes(r.level))
  if (minors.length) out.push({ label: 'Minors', seasons: seasons(minors), stats: sumLines(group, minors.map((r) => r.stats)) })
  for (const [level, list] of byLevel) {
    if (level === 'MLB' || minorLevels.includes(level)) continue
    out.push({ label: level, league: list[0]!.league, seasons: seasons(list), stats: sumLines(group, list.map((r) => r.stats)) })
  }
  return out
}

// ---------------------------------------------------------------- player page

/** Awards worth a line on a player page (weekly and monthly honours are left out). */
const MINOR_AWARD = /of the (Week|Month)|Participant|Organization All-Star|All-Rookie|Prospect|Rookie of the Month|Futures Game|Mid-Season All-Star|Post-Season All-Star|Player of the Month|Pitcher of the Month/i

/** Year of induction into the National Baseball Hall of Fame (award `MLBHOF`). */
export function hallOfFame(person: Pick<RawPersonFull, 'awards'>): number | undefined {
  const a = person.awards?.find((x) => x.id === 'MLBHOF')
  return a?.season ? Number(a.season) : undefined
}

export function mapAwards(person: RawPersonFull): { season: number; name: string }[] {
  const seen = new Set<string>()
  const out: { season: number; name: string }[] = []
  for (const a of person.awards ?? []) {
    if (!a.season || MINOR_AWARD.test(a.name)) continue
    const key = `${a.season}|${a.name}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ season: Number(a.season), name: a.name.replace(/�/g, "'") })
  }
  return out.sort((a, b) => b.season - a.season || a.name.localeCompare(b.name))
}

function draftText(person: RawPersonFull): string | undefined {
  // The draft that signed him: the last one he was picked in.
  const d = [...(person.drafts ?? [])].sort((a, b) => Number(b.year ?? 0) - Number(a.year ?? 0))[0]
  if (!d?.year) return undefined
  const pick = d.pickRound ? `round ${d.pickRound}${d.pickNumber ? `, pick ${d.pickNumber}` : ''}` : ''
  return [d.year, d.team?.name, pick, d.school?.name ? `from ${d.school.name}` : ''].filter(Boolean).join(' · ')
}

export function mapPlayerPage(person: RawPersonFull, hitting: PlayerCareer, pitching: PlayerCareer, photoUrl: string | null, teamLeague?: LeagueId): PlayerPage {
  const pos = person.primaryPosition?.abbreviation ?? '?'
  const pitchingFirst = pos === 'P' || pos === 'TWP' ? (pos === 'TWP' ? hitting.rows.length < pitching.rows.length : true) : hitting.rows.length === 0 && pitching.rows.length > 0
  const birthPlace = [person.birthCity, person.birthStateProvince, person.birthCountry].filter(Boolean).join(', ') || undefined
  const slug = person.nameSlug ?? `${person.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${person.id}`
  return {
    id: `ms-${person.id}`,
    name: person.fullName,
    firstName: person.useName ?? person.firstName,
    lastName: person.lastName,
    nickname: person.nickName,
    number: person.primaryNumber,
    position: pos,
    positionName: person.primaryPosition?.name,
    bats: person.batSide?.code,
    throws: person.pitchHand?.code,
    birthDate: person.birthDate,
    birthPlace,
    age: person.currentAge,
    height: person.height,
    weight: person.weight,
    mlbDebut: person.mlbDebutDate,
    lastPlayed: person.lastPlayedDate,
    active: person.active ?? false,
    draft: draftText(person),
    // A retired player has no current team (the API gives his last one).
    currentTeam: person.active && person.currentTeam?.name ? { id: `ms-${person.currentTeam.id}`, name: person.currentTeam.name, league: teamLeague } : undefined,
    ...(hallOfFame(person) ? { hallOfFame: hallOfFame(person) } : {}),
    photoUrl,
    primary: pitchingFirst ? 'pitching' : 'hitting',
    hitting,
    pitching,
    awards: mapAwards(person),
    links: [
      { label: 'MLB.com', url: `https://www.mlb.com/player/${slug}` },
      // Baseball-Reference: a link only (never scraped); the player's page when the id is known.
      { label: 'Baseball-Reference', url: bbrefUrl(person) }
    ]
  }
}

/** The player's Baseball-Reference page (its id is MLB's `lahman` xref), else a search. */
export function bbrefUrl(person: Pick<RawPersonFull, 'fullName' | 'xrefIds'>): string {
  const id = person.xrefIds?.find((x) => x.xrefType === 'lahman')?.xrefId
  return id && /^[a-z.'-]+\d{2}$/.test(id)
    ? `https://www.baseball-reference.com/players/${id[0]}/${id}.shtml`
    : `https://www.baseball-reference.com/search/search.fcgi?search=${encodeURIComponent(person.fullName)}`
}

// ---------------------------------------------------------------- league tables

export function mapStatsTable(group: StatGroup, all: RawStats, qualified: RawStats, teams: TeamRef[]): StatRow[] {
  const qualifiedIds = new Set(qualified.stats.flatMap((b) => b.splits).map((s) => s.player?.id))
  const byId = new Map(teams.map((t) => [t.id, t]))
  const rows: StatRow[] = []
  for (const sp of all.stats.flatMap((b) => b.splits)) {
    if (!sp.player) continue
    const teamId = sp.team ? `ms-${sp.team.id}` : undefined
    const team = teamId ? byId.get(teamId) : undefined
    rows.push({
      player: { id: `ms-${sp.player.id}`, name: sp.player.fullName },
      team: sp.team ? { id: teamId, abbreviation: team?.abbreviation ?? sp.team.abbreviation ?? shortTeam(sp.team.name), name: sp.team.name } : undefined,
      position: group === 'pitching' ? 'P' : sp.position?.abbreviation,
      qualified: qualifiedIds.has(sp.player.id),
      stats: mapStatLine(group, sp.stat)
    })
  }
  return rows
}

/** "Tigres del Licey" -> "TDL" when no abbreviation is known. */
function shortTeam(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /^\p{Lu}/u.test(w))
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase()
}

export const STATS_COLUMNS: Record<StatGroup, string[]> = {
  hitting: ['g', 'pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'sb', 'cs', 'bb', 'so', 'hbp', 'sf', 'tb', 'avg', 'obp', 'slg', 'ops'],
  pitching: ['g', 'gs', 'w', 'l', 'era', 'sv', 'hld', 'cg', 'sho', 'ip', 'h', 'r', 'er', 'hr', 'bb', 'so', 'hbp', 'whip', 'k9', 'bb9']
}

// ---------------------------------------------------------------- game log

export function mapGameLog(group: StatGroup, raw: RawStats): GameLogRow[] {
  return raw.stats
    .flatMap((b) => b.splits)
    .filter((sp: RawStatSplit) => sp.date)
    .map((sp) => ({
      date: sp.date!,
      gameId: sp.game?.gamePk ? `ms-${sp.game.gamePk}` : undefined,
      opponent: sp.opponent?.abbreviation ?? sp.opponent?.name ?? '?',
      home: sp.isHome ?? false,
      summary: typeof sp.stat.summary === 'string' ? sp.stat.summary : undefined,
      stats: mapStatLine(group, sp.stat)
    }))
    .reverse()
}

/**
 * Adds up a player's lines from several tables (a tournament's rounds) and decides
 * qualification locally: a team's games = the most games any of its players played.
 */
export function mergeStatRows(group: StatGroup, tables: StatRow[][], minors = true): StatRow[] {
  const byPlayer = new Map<string, StatRow[]>()
  for (const r of tables.flat()) {
    const key = r.player.id ?? `${r.player.name}|${r.team?.abbreviation}`
    byPlayer.set(key, [...(byPlayer.get(key) ?? []), r])
  }
  const merged = [...byPlayer.values()].map((list) => ({ ...list[0]!, stats: list.length === 1 ? list[0]!.stats : sumLines(group, list.map((r) => r.stats)) }))
  const teamGames = new Map<string, number>()
  for (const r of merged) {
    const k = r.team?.abbreviation ?? ''
    teamGames.set(k, Math.max(teamGames.get(k) ?? 0, r.stats.g ?? 0))
  }
  return merged.map((r) => ({ ...r, qualified: qualifies(group, r.stats, teamGames.get(r.team?.abbreviation ?? '') ?? 0, minors) }))
}

// ---------------------------------------------------------------- club records

/** Leader categories of the API -> stat keys, per group. */
export const RECORD_CATEGORIES: Record<StatGroup, [string, string][]> = {
  hitting: [
    ['homeRuns', 'hr'],
    ['hits', 'h'],
    ['runsBattedIn', 'rbi'],
    ['battingAverage', 'avg'],
    ['stolenBases', 'sb']
  ],
  pitching: [
    ['wins', 'w'],
    ['strikeouts', 'so'],
    ['earnedRunAverage', 'era'],
    ['saves', 'sv']
  ]
}

/** One leaders answer -> boards, in the order of RECORD_CATEGORIES (other stat groups' boards dropped). */
export function mapRecordBoards(group: StatGroup, scope: 'career' | 'season', raw: RawLeaders | undefined): TeamRecordBoard[] {
  const out: TeamRecordBoard[] = []
  for (const [cat, key] of RECORD_CATEGORIES[group]) {
    const board = raw?.leagueLeaders?.find((b) => b.leaderCategory === cat && (!b.statGroup || b.statGroup === group))
    const leaders = (board?.leaders ?? []).slice(0, 5).map((l) => ({
      player: { id: `ms-${l.person.id}`, name: l.person.fullName },
      value: l.value,
      rank: l.rank,
      ...(scope === 'season' && l.season ? { season: Number(l.season) } : {})
    }))
    if (leaders.length) out.push({ group, key, scope, leaders })
  }
  return out
}
