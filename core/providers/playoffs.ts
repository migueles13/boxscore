/**
 * Source-independent playoff bracket builder. Providers group their postseason games
 * into stages (MLB: one per game type; WBSC/BSM: the playoff round of the event) and
 * this turns each stage into series (one per pair of teams) or a round-robin table.
 */
import type { Game, PlayoffRound, PlayoffSeries, Playoffs, RoundRobinRow, SeriesTeam, TeamRef } from '@shared/types'

export interface PlayoffStage {
  id: string
  name: string
  games: Game[]
  /** Force a round-robin table (e.g. the source calls the stage "Round Robin"). */
  roundRobin?: boolean
}

const pairKey = (g: Game): string => [g.away.team.id, g.home.team.id].sort().join('|')

const counts = (g: Game): boolean => g.status !== 'cancelled' && g.status !== 'postponed'

function winnerOf(g: Game): string | null {
  if (g.status !== 'final' || g.away.score === null || g.home.score === null || g.away.score === g.home.score) return null
  return g.away.score > g.home.score ? g.away.team.id : g.home.team.id
}

const byStart = (a: Game, b: Game): number => a.startTime.localeCompare(b.startTime)

/** True when some team meets two or more different opponents: a round robin, not series. */
export function looksLikeRoundRobin(games: Game[]): boolean {
  const opponents = new Map<string, Set<string>>()
  for (const g of games) {
    for (const [a, b] of [
      [g.away.team.id, g.home.team.id],
      [g.home.team.id, g.away.team.id]
    ] as const) {
      const set = opponents.get(a) ?? new Set<string>()
      set.add(b)
      opponents.set(a, set)
    }
  }
  return [...opponents.values()].some((s) => s.size >= 2)
}

export function roundRobinTable(games: Game[]): RoundRobinRow[] {
  const rows = new Map<string, { team: TeamRef; wins: number; losses: number }>()
  for (const g of games) {
    for (const side of [g.away, g.home]) {
      if (!rows.has(side.team.id)) rows.set(side.team.id, { team: side.team, wins: 0, losses: 0 })
    }
    const w = winnerOf(g)
    if (!w) continue
    const loser = w === g.away.team.id ? g.home.team.id : g.away.team.id
    rows.get(w)!.wins++
    rows.get(loser)!.losses++
  }
  const list = [...rows.values()].sort((a, b) => b.wins - b.losses - (a.wins - a.losses) || b.wins - a.wins)
  const leader = list[0]
  return list.map((r) => {
    const played = r.wins + r.losses
    const gb = leader ? (leader.wins - r.wins + (r.losses - leader.losses)) / 2 : 0
    return {
      team: r.team,
      wins: r.wins,
      losses: r.losses,
      pct: played ? (r.wins / played).toFixed(3).replace(/^0/, '') : '.000',
      gb: gb === 0 ? '-' : String(gb)
    }
  })
}

function buildSeries(id: string, name: string, games: Game[], now: Date): PlayoffSeries {
  const sorted = [...games].sort(byStart)
  const first = sorted[0]!
  // The team at home in game 1 is usually the higher seed: list it first.
  const top = first.home.team
  const bottom = first.away.team
  const wins = new Map<string, number>([
    [top.id, 0],
    [bottom.id, 0]
  ])
  for (const g of sorted) {
    const w = winnerOf(g)
    if (w) wins.set(w, (wins.get(w) ?? 0) + 1)
  }
  const bestOf = Math.max(0, ...sorted.map((g) => g.gamesInSeries ?? 0)) || undefined
  const need = bestOf && bestOf > 1 ? Math.floor(bestOf / 2) + 1 : undefined
  // "If necessary" games that were never played stay "scheduled" in some sources.
  const stale = (g: Game) => g.status === 'scheduled' && Date.parse(g.startTime) < now.getTime() - 24 * 3600 * 1000
  const played = sorted.filter((g) => counts(g) && !stale(g))
  const allDone = played.length > 0 && played.every((g) => g.status === 'final')
  let winner: string | undefined
  for (const [team, w] of wins) if (need !== undefined && w >= need) winner = team
  if (!winner && need === undefined && allDone) {
    const [a, b] = [wins.get(top.id)!, wins.get(bottom.id)!]
    if (a !== b) winner = a > b ? top.id : bottom.id
  }
  const side = (team: TeamRef): SeriesTeam => ({
    team,
    wins: wins.get(team.id) ?? 0,
    ...(winner ? { isWinner: winner === team.id } : {})
  })
  const status: PlayoffSeries['status'] = sorted.some((g) => g.status === 'live')
    ? 'live'
    : winner || allDone
      ? 'complete'
      : sorted.some((g) => g.status === 'final')
        ? 'in_progress'
        : 'upcoming'
  return {
    id,
    name: first.seriesDescription || name,
    teams: [side(top), side(bottom)],
    ...(bestOf ? { bestOf } : {}),
    status,
    games: sorted.filter((g) => g.status !== 'cancelled' && !stale(g))
  }
}

export function buildRound(stage: PlayoffStage, now = new Date()): PlayoffRound {
  const games = stage.games
  if (stage.roundRobin || looksLikeRoundRobin(games)) {
    return {
      id: stage.id,
      name: stage.name,
      kind: 'roundRobin',
      series: [],
      table: roundRobinTable(games),
      games: [...games].sort(byStart).filter((g) => g.status !== 'cancelled')
    }
  }
  const pairs = new Map<string, Game[]>()
  for (const g of games) {
    const k = pairKey(g)
    pairs.set(k, [...(pairs.get(k) ?? []), g])
  }
  const series = [...pairs.entries()]
    .map(([k, gs]) => buildSeries(`${stage.id}:${k}`, stage.name, gs, now))
    .sort((a, b) => (a.games[0]?.startTime ?? '').localeCompare(b.games[0]?.startTime ?? ''))
  return { id: stage.id, name: stage.name, kind: 'series', series }
}

/**
 * Splits one bag of knockout games into rounds: a team's second series is in the
 * round after its first. Rounds are named from the end (Final, Semifinals...).
 */
export function splitKnockout(stageId: string, games: Game[]): PlayoffStage[] {
  const pairs = new Map<string, Game[]>()
  for (const g of games) pairs.set(pairKey(g), [...(pairs.get(pairKey(g)) ?? []), g])
  const ordered = [...pairs.values()].map((gs) => gs.sort(byStart)).sort((a, b) => byStart(a[0]!, b[0]!))
  const roundOf = new Map<string, number>()
  const rounds: Game[][] = []
  for (const gs of ordered) {
    const g = gs[0]!
    const r = Math.max(roundOf.get(g.away.team.id) ?? -1, roundOf.get(g.home.team.id) ?? -1) + 1
    roundOf.set(g.away.team.id, r)
    roundOf.set(g.home.team.id, r)
    ;(rounds[r] ??= []).push(...gs)
  }
  const names = ['Final', 'Semifinals', 'Quarterfinals']
  return rounds.map((gs, i) => ({
    id: `${stageId}-${i + 1}`,
    name: names[rounds.length - 1 - i] ?? `Round ${i + 1}`,
    games: gs
  }))
}

export function buildPlayoffs(league: string, season: number, stages: PlayoffStage[], now = new Date()): Playoffs | null {
  const rounds = stages.filter((s) => s.games.length).map((s) => buildRound(s, now))
  if (!rounds.length) return null
  const last = rounds.at(-1)!
  const prev = rounds.at(-2)
  const prevWinners = new Set(
    (prev?.series ?? []).flatMap((s) => s.teams.filter((t) => t.isWinner).map((t) => t.team.id))
  )
  // A last round with two series is a final plus a third-place series.
  let final = last.kind === 'series' && last.series.length === 1 ? last.series[0] : undefined
  if (!final && last.kind === 'series' && last.series.length === 2 && prevWinners.size) {
    final = last.series.find((s) => s.teams.every((t) => prevWinners.has(t.team.id)))
    for (const s of last.series) if (s !== final) s.name = 'Third place'
    if (final) last.series.sort((a) => (a === final ? -1 : 1))
  }
  const champion = final?.teams.find((t) => t.isWinner)?.team
  return { league, season, rounds, ...(champion ? { champion } : {}), updatedAt: now.toISOString() }
}
