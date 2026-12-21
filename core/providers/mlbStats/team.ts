/**
 * Team page mappers for the MLB Stats API: roster and season-by-season record.
 * Pure functions, tested with recorded fixtures.
 */
import type { RosterGroup, RosterPlayer, TeamSeasonRecord } from '@shared/types'
import type { RawRoster, RawTeamStats, RawTeams } from './raw'
import { playerId } from './mappers'

const GROUP_BY_TYPE: Record<string, RosterGroup> = {
  Pitcher: 'pitchers',
  Catcher: 'catchers',
  Infielder: 'infielders',
  Outfielder: 'outfielders'
}

const GROUP_ORDER: RosterGroup[] = ['pitchers', 'catchers', 'infielders', 'outfielders', 'other']

/** `clubs`: a national team's roster, where each player's own club is shown (WBC). */
export function mapRoster(raw: RawRoster, clubs = false): RosterPlayer[] {
  const players = (raw.roster ?? []).map((r): RosterPlayer => {
    const p = r.person
    const number = r.jerseyNumber || p.primaryNumber
    const status = r.status?.description && r.status.code !== 'A' ? r.status.description : undefined
    return {
      player: { id: playerId(p.id), name: p.fullName ?? `#${p.id}`, ...(number ? { jerseyNumber: number } : {}) },
      ...(number ? { number } : {}),
      position: r.position?.abbreviation ?? '',
      group: GROUP_BY_TYPE[r.position?.type ?? ''] ?? 'other',
      ...(p.batSide?.code ? { bats: p.batSide.code } : {}),
      ...(p.pitchHand?.code ? { throws: p.pitchHand.code } : {}),
      ...(p.currentAge ? { age: p.currentAge } : {}),
      ...(p.birthCountry ? { birthCountry: p.birthCountry } : {}),
      ...(clubs && p.currentTeam?.name ? { club: p.currentTeam.name } : {}),
      ...(status ? { status } : {})
    }
  })
  return players.sort(
    (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || Number(a.number ?? 999) - Number(b.number ?? 999) || a.player.name.localeCompare(b.player.name)
  )
}

const pct = (w: number, l: number): string => (w + l === 0 ? '.000' : (w / (w + l)).toFixed(3).replace(/^0/, ''))

/** Names the franchise has had, newest first, with the first season of each. */
export function mapTeamNames(raw: RawTeams): { since: number; name: string }[] {
  const out: { since: number; name: string }[] = []
  const sorted = [...raw.teams].sort((a, b) => Number(b.season ?? 0) - Number(a.season ?? 0))
  for (const t of sorted) {
    const since = Number(t.season ?? t.firstYearOfPlay ?? 0)
    if (!since) continue
    if (out.at(-1)?.name === t.name) out[out.length - 1]!.since = since
    else out.push({ since, name: t.name })
  }
  return out
}

/**
 * Season-by-season record from the team's yearly pitching totals (wins, losses,
 * runs allowed) and hitting totals (runs scored). Newest first.
 */
export function mapTeamHistory(pitching: RawTeamStats, hitting: RawTeamStats | null, names: { since: number; name: string }[], currentName: string): TeamSeasonRecord[] {
  const runs = new Map<number, number>()
  for (const s of hitting?.stats?.[0]?.splits ?? []) if (s.stat.runs !== undefined) runs.set(Number(s.season), s.stat.runs)
  const nameIn = (season: number): string | undefined => names.find((n) => season >= n.since)?.name
  const rows: TeamSeasonRecord[] = []
  for (const s of pitching.stats?.[0]?.splits ?? []) {
    const season = Number(s.season)
    const wins = s.stat.wins ?? 0
    const losses = s.stat.losses ?? 0
    if (!season || wins + losses === 0) continue
    const name = nameIn(season)
    rows.push({
      season,
      wins,
      losses,
      pct: pct(wins, losses),
      ...(runs.has(season) ? { runsScored: runs.get(season)! } : {}),
      ...(s.stat.runs !== undefined ? { runsAllowed: s.stat.runs } : {}),
      ...(name && name !== currentName ? { name } : {})
    })
  }
  // A season traded mid-way can appear twice: keep one line per season.
  const bySeason = new Map<number, TeamSeasonRecord>()
  for (const r of rows) if (!bySeason.has(r.season)) bySeason.set(r.season, r)
  return [...bySeason.values()].sort((a, b) => b.season - a.season)
}
