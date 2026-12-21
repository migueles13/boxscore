/** npb.jp individual stats -> Diamond Reference rows (pure). */
import { deriveRates, parseInnings, qualifies } from '@shared/stats'
import type { PlayerCareer, PlayerSeasonRow, StatGroup, StatLine, StatRow, TeamRef } from '@shared/types'
import { careerTotals } from '../mlbStats/players'
import type { NpbCareerRow, NpbStatLine } from './parse'
import { npbTeam, playerClub } from './teams'

const BATTING: Record<string, string> = {
  G: 'g',
  PA: 'pa',
  AB: 'ab',
  R: 'r',
  H: 'h',
  '2B': '2b',
  '3B': '3b',
  HR: 'hr',
  TB: 'tb',
  RBI: 'rbi',
  SB: 'sb',
  CS: 'cs',
  SF: 'sf',
  BB: 'bb',
  HP: 'hbp',
  // Player pages in Japanese call it 死球 = HB, like the pitching table.
  HB: 'hbp',
  SO: 'so',
  AVG: 'avg',
  SLG: 'slg',
  OBP: 'obp'
}

const PITCHING: Record<string, string> = {
  G: 'g',
  W: 'w',
  L: 'l',
  SV: 'sv',
  HLD: 'hld',
  CG: 'cg',
  SHO: 'sho',
  H: 'h',
  HR: 'hr',
  BB: 'bb',
  HB: 'hbp',
  SO: 'so',
  R: 'r',
  ER: 'er',
  ERA: 'era'
}

export const NPB_STATS_COLUMNS: Record<StatGroup, string[]> = {
  hitting: ['g', 'pa', 'ab', 'r', 'h', '2b', '3b', 'hr', 'rbi', 'sb', 'cs', 'bb', 'so', 'hbp', 'sf', 'tb', 'avg', 'obp', 'slg', 'ops'],
  pitching: ['g', 'w', 'l', 'era', 'sv', 'hld', 'cg', 'sho', 'ip', 'h', 'r', 'er', 'hr', 'bb', 'so', 'hbp', 'whip', 'k9', 'bb9']
}

/** A player's npb.jp career as Diamond Reference rows (level "NPB"), with per-level totals. */
export function npbCareer(group: StatGroup, rows: NpbCareerRow[]): PlayerCareer {
  const out: PlayerSeasonRow[] = rows.map((r) => {
    const club = playerClub(r.club, r.year)
    const team = club
      ? club.key
        ? { ...npbTeam('npb', false, club.key, r.year), name: club.name }
        : { id: undefined, abbreviation: '', name: club.name }
      : undefined
    return {
      season: r.year,
      seasonLabel: String(r.year),
      level: 'NPB',
      league: 'npb' as const,
      leagueName: 'Nippon Professional Baseball',
      ...(team ? { team: { ...(team.id ? { id: team.id } : {}), abbreviation: team.abbreviation, name: team.name } } : {}),
      stats: npbStatLine(group, r.cells)
    }
  })
  return { rows: out, totals: careerTotals(group, out) }
}

/** "Sato, Teruaki" -> "Teruaki Sato" (the app writes given name first everywhere). */
export function npbName(name: string): string {
  const m = /^([^,]+),\s*(.+)$/.exec(name.trim())
  return m ? `${m[2]} ${m[1]}` : name.trim()
}

export function npbStatLine(group: StatGroup, cells: Record<string, string>): StatLine {
  const keys = group === 'hitting' ? BATTING : PITCHING
  const out: StatLine = {}
  for (const [label, key] of Object.entries(keys)) {
    const text = cells[label]
    if (text === undefined || text === '' || text === '-') continue
    const n = Number(text)
    if (Number.isFinite(n)) out[key] = n
  }
  if (group === 'pitching') {
    const ip = parseInnings(cells.IP)
    if (ip !== undefined) out.ip = ip
  }
  return deriveRates(group, out)
}

/** Key for matching a stats line to a roster entry: "Sato, Teruaki" and "SATO,  Teruaki" alike. */
export const npbNameKey = (name: string): string => name.toLowerCase().replace(/[^a-z]/g, '')

/**
 * Rows of a team's stats page. `ids` (name key -> npb.jp player id, from the team's
 * roster) gives this season's players their page; the stats pages have no links.
 */
export function npbStatRows(group: StatGroup, lines: NpbStatLine[], team: TeamRef, teamGames: number, ids?: Map<string, string>): StatRow[] {
  return lines.map((l) => {
    const stats = npbStatLine(group, l.cells)
    const pid = ids?.get(npbNameKey(l.name))
    return {
      player: { ...(pid ? { id: `npb-p${pid}` } : {}), name: npbName(l.name) },
      team: { id: team.id, abbreviation: team.abbreviation, name: team.name },
      ...(group === 'pitching' ? { position: 'P' } : {}),
      qualified: qualifies(group, stats, teamGames),
      stats
    }
  })
}
