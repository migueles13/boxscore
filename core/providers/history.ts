/**
 * Competition history, independent of the source: champions season by season (from
 * each season's bracket), award winners where the source has them, and the clubs with
 * the most titles. Team pages read a club's titles from the same history.
 */
import type { LeagueDef } from '@shared/leagues'
import type { HistoryAward, LeagueHistory, LeagueHistorySeason, Playoffs, Standings, TeamRef, TeamTitle } from '@shared/types'

/** Champion, runner-up and final score of a season's bracket. */
export function finalOf(p: Playoffs | null): Pick<LeagueHistorySeason, 'champion' | 'runnerUp' | 'result'> {
  if (!p) return {}
  const last = p.rounds.at(-1)
  // A last round with two series is a final plus a third-place series.
  const final =
    last?.kind === 'series'
      ? last.series.length === 1
        ? last.series[0]
        : last.series.find((x) => x.name !== 'Third place' && x.teams.some((t) => t.isWinner && t.team.id === p.champion?.id))
      : undefined
  if (final) {
    const s = final
    const winner = s.teams.find((t) => t.isWinner)
    const loser = s.teams.find((t) => t !== winner)
    if (winner && loser) {
      // One-game finals show the game's score (winner first) rather than "1-0".
      const g = s.games.length === 1 ? s.games[0] : undefined
      const runs = g && g.status === 'final' && g.away.score !== null && g.home.score !== null ? [g.away, g.home].find((x) => x.team.id === winner.team.id) : undefined
      const other = g && runs ? (runs === g.away ? g.home : g.away) : undefined
      const result = winner.wins + loser.wins > 1 ? `${winner.wins}-${loser.wins}` : runs && other ? `${runs.score}-${other.score}` : undefined
      return { champion: winner.team, runnerUp: loser.team, ...(result ? { result } : {}) }
    }
  }
  if (last?.kind === 'roundRobin' && last.table?.length) {
    const [first, second] = last.table
    return { champion: p.champion ?? first!.team, ...(second ? { runnerUp: second.team } : {}) }
  }
  return p.champion ? { champion: p.champion } : {}
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Same club under a longer (sponsor or city) name: "Tenerife Marlins" / "Tenerife Marlins Puerto Cruz". */
export function sameClubName(a: string, b: string): boolean {
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  if (x === y) return true
  const [short, long] = x.length < y.length ? [x, y] : [y, x]
  return short.length >= 6 && long.startsWith(short)
}

/**
 * Clubs by number of titles. `byName` groups sources that renumber their teams every
 * season (WBSC); MLB Stats ids are stable, so they group by id (names change over eras).
 */
export function titleTable(seasons: LeagueHistorySeason[], byName = false): LeagueHistory['titles'] {
  const table = new Map<string, { team: TeamRef; count: number; years: number[] }>()
  // Newest first, so each club shows its current name and logo.
  for (const s of seasons) {
    if (!s.champion) continue
    const key = byName ? ([...table.keys()].find((k) => sameClubName(k, s.champion!.name)) ?? s.champion.name) : s.champion.id
    const row = table.get(key) ?? { team: s.champion, count: 0, years: [] }
    row.count++
    row.years.push(s.season)
    table.set(key, row)
  }
  return [...table.values()]
    .map((r) => ({ ...r, years: r.years.sort((a, b) => a - b) }))
    .sort((a, b) => b.count - a.count || (b.years.at(-1) ?? 0) - (a.years.at(-1) ?? 0))
}

export function historyFromPlayoffs(
  league: LeagueDef,
  items: { season: number; playoffs: Playoffs | null }[],
  options: { awards?: Map<number, HistoryAward[]>; columns?: string[]; championLabel?: string; byName?: boolean; now?: Date } = {}
): LeagueHistory {
  const seasons: LeagueHistorySeason[] = items
    .map(({ season, playoffs }) => ({ season, ...finalOf(playoffs), awards: options.awards?.get(season) ?? [] }))
    .filter((s) => s.champion || s.awards.length)
    .sort((a, b) => b.season - a.season)
  return {
    league: league.id,
    championLabel: options.championLabel ?? 'Final',
    columns: options.columns ?? [],
    seasons,
    titles: titleTable(seasons, options.byName),
    updatedAt: (options.now ?? new Date()).toISOString()
  }
}

/** Award winners by season from MLB Stats-style recipient lists. */
export function awardsBySeason(
  lists: { label: string; recipients: { season: number; name: string; team?: TeamRef }[] }[]
): Map<number, HistoryAward[]> {
  const out = new Map<number, HistoryAward[]>()
  for (const { label, recipients } of lists) {
    const bySeason = new Map<number, HistoryAward['winners']>()
    for (const r of recipients) {
      const list = bySeason.get(r.season) ?? []
      if (!list.some((w) => w.name === r.name)) list.push({ name: r.name, ...(r.team ? { team: r.team } : {}) })
      bySeason.set(r.season, list)
    }
    for (const [season, winners] of bySeason) out.set(season, [...(out.get(season) ?? []), { label, winners }])
  }
  return out
}

const yearsText = (years: number[]) => years.join(', ')

/** A club's titles (and lost finals) in a competition's history. */
export function teamTitlesFromHistory(
  history: LeagueHistory,
  team: { id: string; name: string },
  label: string,
  byName = false,
  fmt: (season: number) => string = String
): TeamTitle[] {
  const same = (t: TeamRef | undefined) => !!t && (t.id === team.id || (byName && sameClubName(t.name, team.name)))
  const won = history.seasons.filter((s) => same(s.champion)).map((s) => s.season).sort((a, b) => a - b)
  const lost = history.seasons.filter((s) => same(s.runnerUp)).map((s) => s.season).sort((a, b) => a - b)
  const out: TeamTitle[] = []
  if (won.length) out.push({ label, count: won.length, years: won.map(fmt).join(', ') })
  if (lost.length) out.push({ label: 'Lost finals', count: lost.length, years: lost.map(fmt).join(', ') })
  return out
}

export { yearsText }

/**
 * History for sources without a multi-season request: the bracket of each recent
 * season, a few at a time (each season is cached by the provider).
 */
export async function historyFromSeasons(
  league: LeagueDef,
  seasons: number[],
  playoffs: (season: number) => Promise<Playoffs | null>,
  now: Date,
  standings?: (season: number) => Promise<Standings>,
  max = 15
): Promise<LeagueHistory> {
  const list = seasons.slice(0, max)
  const items: { season: number; playoffs: Playoffs | null }[] = []
  const one = async (season: number) => {
    const p = await playoffs(season).catch(() => null)
    if (p || !standings) return { season, playoffs: p }
    // No postseason that year: the league table decides. With a second phase (Spain:
    // "Grupo 1" for the title, "Grupo 2" against relegation) it is the leader of the
    // last group that holds the first phase's leader.
    const st = await standings(season).catch(() => null)
    const top = st?.groups[0]?.rows[0]
    const group = top ? st!.groups.filter((g) => g.rows.some((r) => r.team.id === top.team.id)).at(-1) : undefined
    const done = group && group.rows.every((r) => r.wins + r.losses > 0) && season < now.getUTCFullYear()
    const leader = done ? group.rows[0] : undefined
    return { season, playoffs: leader ? ({ league: league.id, season, rounds: [], champion: leader.team, updatedAt: now.toISOString() } as Playoffs) : null }
  }
  for (let i = 0; i < list.length; i += 3) items.push(...(await Promise.all(list.slice(i, i + 3).map(one))))
  return historyFromPlayoffs(league, items, { byName: true, now })
}

/** A club's titles when the source renumbers teams: matched by id, then by name. */
export async function titlesForTeam(
  history: LeagueHistory,
  teamId: string,
  label: string,
  findName: () => Promise<string | null>
): Promise<TeamTitle[]> {
  const sides = history.seasons.flatMap((s) => [s.champion, s.runnerUp]).filter((t): t is TeamRef => !!t)
  const name = sides.find((t) => t.id === teamId)?.name ?? (await findName().catch(() => null))
  return teamTitlesFromHistory(history, { id: teamId, name: name ?? '' }, label, true)
}
