import type { LeagueId } from './leagues'
import type { PlayerPage, PlayerSeasonRow } from './types'

export interface CareerTeam {
  id?: string
  name: string
  league?: LeagueId
  from: number
  to: number
  seasons: number
}

/**
 * The clubs of a career at its top level (MLB, else NPB, else every level), in order,
 * consecutive seasons with the same club joined: "Yankees (1920–1934), Braves (1935)".
 */
export function careerTeams(player: Pick<PlayerPage, 'hitting' | 'pitching'>): CareerTeam[] {
  const rows = [...player.hitting.rows, ...player.pitching.rows].filter((r) => r.team)
  const level = rows.some((r) => r.level === 'MLB') ? 'MLB' : rows.some((r) => r.level === 'NPB') ? 'NPB' : null
  const top = (level ? rows.filter((r) => r.level === level) : rows).sort((a, b) => a.season - b.season)
  // One entry per club and season (a two-way player has both a batting and a pitching row).
  const seen = new Set<string>()
  const list: PlayerSeasonRow[] = []
  for (const r of top) {
    const key = `${r.season}|${r.team!.id ?? r.team!.name ?? r.team!.abbreviation}`
    if (!seen.has(key)) (seen.add(key), list.push(r))
  }
  const out: CareerTeam[] = []
  for (const r of list) {
    const id = r.team!.id
    const last = out.at(-1)
    const name = r.team!.name ?? r.team!.abbreviation
    if (last && (last.id ?? last.name) === (id ?? name) && r.season - last.to <= 1) {
      if (r.season > last.to) last.seasons++
      last.to = r.season
    } else out.push({ ...(id ? { id } : {}), name, ...(r.league ? { league: r.league } : {}), from: r.season, to: r.season, seasons: 1 })
  }
  return out
}

/** The club he spent most seasons with (the card's colour for a retired player). */
export function mainTeam(teams: CareerTeam[]): CareerTeam | undefined {
  const total = new Map<string, number>()
  for (const t of teams) total.set(t.id ?? t.name, (total.get(t.id ?? t.name) ?? 0) + t.seasons)
  return [...teams].sort((a, b) => (total.get(b.id ?? b.name) ?? 0) - (total.get(a.id ?? a.name) ?? 0))[0]
}

/** `6' 3"` -> 191 (cm). */
export function heightCm(height: string): number | undefined {
  const m = /(\d+)'\s*(\d+)?/.exec(height)
  return m ? Math.round((Number(m[1]) * 12 + Number(m[2] ?? 0)) * 2.54) : undefined
}

export const kg = (lb: number): number => Math.round(lb * 0.453592)
