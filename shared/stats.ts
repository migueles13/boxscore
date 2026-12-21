/**
 * Diamond Reference stat keys: one vocabulary for every source (MLB Stats API,
 * npb.jp, WBSC), with labels, formatting, totals and leader boards. Pure: used by
 * the main process (mapping, totals) and the renderer (tables, leaders).
 */
import type { StatGroup, StatLine, StatRow } from './types'

export interface StatDef {
  key: string
  label: string
  /** Long name for tooltips and leader cards. */
  name: string
  /** Rate stats are recomputed from the counting stats, never summed. */
  rate?: boolean
  /** Lower is better (ERA, WHIP...). */
  asc?: boolean
  /** Decimals when shown (averages use 3 with no leading zero). */
  format?: 'avg' | 'dec2' | 'dec1' | 'ip' | 'int'
}

export const HITTING: StatDef[] = [
  { key: 'g', label: 'G', name: 'Games' },
  { key: 'pa', label: 'PA', name: 'Plate appearances' },
  { key: 'ab', label: 'AB', name: 'At bats' },
  { key: 'r', label: 'R', name: 'Runs' },
  { key: 'h', label: 'H', name: 'Hits' },
  { key: '2b', label: '2B', name: 'Doubles' },
  { key: '3b', label: '3B', name: 'Triples' },
  { key: 'hr', label: 'HR', name: 'Home runs' },
  { key: 'rbi', label: 'RBI', name: 'Runs batted in' },
  { key: 'sb', label: 'SB', name: 'Stolen bases' },
  { key: 'cs', label: 'CS', name: 'Caught stealing' },
  { key: 'bb', label: 'BB', name: 'Walks' },
  { key: 'so', label: 'SO', name: 'Strikeouts' },
  { key: 'hbp', label: 'HBP', name: 'Hit by pitch' },
  { key: 'sf', label: 'SF', name: 'Sacrifice flies' },
  { key: 'tb', label: 'TB', name: 'Total bases' },
  { key: 'avg', label: 'AVG', name: 'Batting average', rate: true, format: 'avg' },
  { key: 'obp', label: 'OBP', name: 'On-base percentage', rate: true, format: 'avg' },
  { key: 'slg', label: 'SLG', name: 'Slugging percentage', rate: true, format: 'avg' },
  { key: 'ops', label: 'OPS', name: 'On-base plus slugging', rate: true, format: 'avg' },
  { key: 'opsPlus', label: 'OPS+', name: 'OPS against the league average (100 = average; not park-adjusted)', rate: true, format: 'int' }
]

export const PITCHING: StatDef[] = [
  { key: 'g', label: 'G', name: 'Games' },
  { key: 'gs', label: 'GS', name: 'Games started' },
  { key: 'w', label: 'W', name: 'Wins' },
  { key: 'l', label: 'L', name: 'Losses' },
  { key: 'era', label: 'ERA', name: 'Earned run average', rate: true, asc: true, format: 'dec2' },
  { key: 'sv', label: 'SV', name: 'Saves' },
  { key: 'hld', label: 'HLD', name: 'Holds' },
  { key: 'cg', label: 'CG', name: 'Complete games' },
  { key: 'sho', label: 'SHO', name: 'Shutouts' },
  { key: 'ip', label: 'IP', name: 'Innings pitched', format: 'ip' },
  { key: 'h', label: 'H', name: 'Hits allowed' },
  { key: 'r', label: 'R', name: 'Runs allowed' },
  { key: 'er', label: 'ER', name: 'Earned runs' },
  { key: 'hr', label: 'HR', name: 'Home runs allowed' },
  { key: 'bb', label: 'BB', name: 'Walks' },
  { key: 'so', label: 'SO', name: 'Strikeouts' },
  { key: 'hbp', label: 'HBP', name: 'Hit batters' },
  { key: 'whip', label: 'WHIP', name: 'Walks and hits per inning', rate: true, asc: true, format: 'dec2' },
  { key: 'k9', label: 'K/9', name: 'Strikeouts per nine innings', rate: true, format: 'dec1' },
  { key: 'bb9', label: 'BB/9', name: 'Walks per nine innings', rate: true, asc: true, format: 'dec1' },
  { key: 'eraPlus', label: 'ERA+', name: 'ERA against the league average (100 = average, higher is better; not park-adjusted)', rate: true, format: 'int' }
]

export const statDefs = (group: StatGroup): StatDef[] => (group === 'hitting' ? HITTING : PITCHING)

export function statDef(group: StatGroup, key: string): StatDef | undefined {
  return statDefs(group).find((d) => d.key === key)
}

// ---------------------------------------------------------------- numbers

/** Innings as shown by every source: 53.1 means 53 and one out. */
export function parseInnings(text: string | number | undefined | null): number | undefined {
  if (text === undefined || text === null || text === '') return undefined
  const s = String(text).trim()
  const m = /^(\d+)(?:\.(\d))?$/.exec(s)
  if (!m) return undefined
  const outs = Number(m[2] ?? 0)
  if (outs > 2) return undefined
  return Number(m[1]) + outs / 3
}

export function formatInnings(ip: number): string {
  const outs = Math.round(ip * 3)
  return `${Math.floor(outs / 3)}.${outs % 3}`
}

export function formatStat(group: StatGroup, key: string, value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '–'
  if (!Number.isFinite(value)) return '∞'
  const def = statDef(group, key)
  switch (def?.format) {
    case 'avg': {
      const s = value.toFixed(3)
      return value < 1 ? s.replace(/^0/, '') : s
    }
    case 'dec2':
      return value.toFixed(2)
    case 'dec1':
      return value.toFixed(1)
    case 'ip':
      return formatInnings(value)
    default:
      return String(Math.round(value))
  }
}

// ---------------------------------------------------------------- derived stats

const div = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined || b === undefined || b === 0 ? undefined : a / b)

/** Fills the rate stats from the counting ones (when they are missing or after a sum). */
export function deriveRates(group: StatGroup, s: StatLine, overwrite = false): StatLine {
  const out: StatLine = { ...s }
  const set = (key: string, v: number | undefined) => {
    if (v === undefined) return
    if (overwrite || out[key] === undefined) out[key] = v
  }
  if (group === 'hitting') {
    if (out.tb === undefined && out.h !== undefined) out.tb = out.h + (out['2b'] ?? 0) + 2 * (out['3b'] ?? 0) + 3 * (out.hr ?? 0)
    set('avg', div(out.h, out.ab))
    const obpDen = out.ab === undefined ? undefined : out.ab + (out.bb ?? 0) + (out.hbp ?? 0) + (out.sf ?? 0)
    set('obp', div(out.h === undefined ? undefined : out.h + (out.bb ?? 0) + (out.hbp ?? 0), obpDen))
    set('slg', div(out.tb, out.ab))
    if (out.obp !== undefined && out.slg !== undefined) set('ops', out.obp + out.slg)
    // OPS+ from the league-expected on-base events and total bases (xob, xtb: they add up over seasons).
    if (out.xob && out.xtb && out.h !== undefined && out.tb !== undefined)
      set('opsPlus', 100 * ((out.h + (out.bb ?? 0) + (out.hbp ?? 0)) / out.xob + out.tb / out.xtb - 1))
  } else {
    const ip = out.ip
    if (ip !== undefined && ip > 0) {
      set('era', out.er === undefined ? undefined : (9 * out.er) / ip)
      set('whip', out.h === undefined || out.bb === undefined ? undefined : (out.h + out.bb) / ip)
      set('k9', out.so === undefined ? undefined : (9 * out.so) / ip)
      set('bb9', out.bb === undefined ? undefined : (9 * out.bb) / ip)
      // ERA+ from the league-expected earned runs (xer); no earned runs at all: infinite, as the references print it.
      if (out.xer && out.er !== undefined) set('eraPlus', out.er > 0 ? (100 * out.xer) / out.er : Infinity)
    }
  }
  return out
}

/** Adds stat lines up (counting stats; innings by outs) and recomputes the rates. */
export function sumLines(group: StatGroup, lines: StatLine[]): StatLine {
  const rates = new Set(statDefs(group).filter((d) => d.rate).map((d) => d.key))
  const total: StatLine = {}
  for (const line of lines) {
    for (const [k, v] of Object.entries(line)) {
      if (v === undefined || rates.has(k)) continue
      if (k === 'ip') total.ip = Math.round(((total.ip ?? 0) + v) * 3) / 3
      else total[k] = (total[k] ?? 0) + v
    }
  }
  return deriveRates(group, total, true)
}

// ---------------------------------------------------------------- leaders

export interface LeaderCategory {
  group: StatGroup
  key: string
  /** Rate stats rank qualified players only. */
  qualifiedOnly: boolean
}

export const LEADER_CATEGORIES: LeaderCategory[] = [
  { group: 'hitting', key: 'avg', qualifiedOnly: true },
  { group: 'hitting', key: 'hr', qualifiedOnly: false },
  { group: 'hitting', key: 'rbi', qualifiedOnly: false },
  { group: 'hitting', key: 'h', qualifiedOnly: false },
  { group: 'hitting', key: 'sb', qualifiedOnly: false },
  { group: 'hitting', key: 'obp', qualifiedOnly: true },
  { group: 'hitting', key: 'slg', qualifiedOnly: true },
  { group: 'hitting', key: 'ops', qualifiedOnly: true },
  { group: 'pitching', key: 'era', qualifiedOnly: true },
  { group: 'pitching', key: 'w', qualifiedOnly: false },
  { group: 'pitching', key: 'so', qualifiedOnly: false },
  { group: 'pitching', key: 'sv', qualifiedOnly: false },
  { group: 'pitching', key: 'whip', qualifiedOnly: true },
  { group: 'pitching', key: 'ip', qualifiedOnly: false }
]

export interface Leader {
  row: StatRow
  value: number
  /** Shared rank for ties (1, 2, 2, 4). */
  rank: number
}

/** Top `n` for one category (ties share a rank and may push the list past n). */
export function leaders(rows: StatRow[], cat: LeaderCategory, n = 5): Leader[] {
  const asc = !!statDef(cat.group, cat.key)?.asc
  const pool = rows.filter((r) => (!cat.qualifiedOnly || r.qualified) && r.stats[cat.key] !== undefined && Number.isFinite(r.stats[cat.key]!))
  // Counting stats with nothing to count (0 saves) are not leaders.
  const ranked = pool.filter((r) => cat.qualifiedOnly || (r.stats[cat.key] ?? 0) > 0).sort((a, b) => (asc ? a.stats[cat.key]! - b.stats[cat.key]! : b.stats[cat.key]! - a.stats[cat.key]!))
  const out: Leader[] = []
  for (let i = 0; i < ranked.length; i++) {
    const value = ranked[i]!.stats[cat.key]!
    const prev = out.at(-1)
    const rank = prev && prev.value === value ? prev.rank : i + 1
    if (rank > n) break
    out.push({ row: ranked[i]!, value, rank })
  }
  return out
}

/**
 * Qualification for the rate leaders: plate appearances or innings per team game.
 * MLB and NPB use 3.1 PA and 1 IP; the minors 2.7 PA and 0.8 IP.
 */
export function qualifies(group: StatGroup, stats: StatLine, teamGames: number, minors = false): boolean {
  if (teamGames <= 0) return false
  // Rounded down, as the leagues do: 3.1 x 162 = 502.2, so 502 PA qualify.
  if (group === 'hitting') return (stats.pa ?? 0) >= Math.floor((minors ? 2.7 : 3.1) * teamGames)
  return (stats.ip ?? 0) >= Math.floor((minors ? 0.8 : 1) * teamGames)
}

export function qualifierText(group: StatGroup, minors = false): string {
  return group === 'hitting' ? `${minors ? '2.7' : '3.1'} PA per team game` : `${minors ? '0.8' : '1'} IP per team game`
}

// ---------------------------------------------------------------- CSV

export function toCsv(group: StatGroup, rows: StatRow[], columns: string[]): string {
  const defs = statDefs(group).filter((d) => columns.includes(d.key))
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const head = ['Player', 'Team', 'Pos', ...defs.map((d) => d.label)]
  const lines = rows.map((r) =>
    [r.player.name, r.team?.abbreviation ?? '', r.position ?? '', ...defs.map((d) => formatStat(group, d.key, r.stats[d.key]).replace('–', ''))].map(esc).join(',')
  )
  return [head.join(','), ...lines].join('\n')
}
