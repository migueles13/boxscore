/**
 * OPS+ and ERA+ for MLB seasons: the player against his league (AL or NL) that season.
 * League averages come from the clubs' season totals (MLB Stats API); old seasons have
 * no earned runs in the club totals, so ERA then comes from the sum of every pitcher.
 * Not park-adjusted (Baseball-Reference's OPS+/ERA+ are): the column titles say so.
 */
import type { PlayerCareer, PlayerSeasonRow, StatGroup } from '@shared/types'
import type { MlbStatsClient } from '../providers/mlbStats/client'
import { careerTotals } from '../providers/mlbStats/players'
import type { RawStats } from '../providers/mlbStats/raw'
import { deriveRates } from '@shared/stats'
import { createLogger } from '../lib/log'

const log = createLogger('league-avg')

export interface LeagueAverage {
  obp: number
  slg: number
  era: number
}

/** league id -> averages, for one season. */
export type SeasonAverages = Map<number, LeagueAverage>

const MLB_LEAGUES = new Set([103, 104])
const LEAGUE_BY_NAME: Record<string, number> = { 'American League': 103, 'National League': 104, AL: 103, NL: 104 }

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) || 0 : 0)

interface Sums {
  ab: number
  h: number
  bb: number
  hbp: number
  sf: number
  tb: number
  er: number
  outs: number
}

function sumByLeague(raw: RawStats | undefined): Map<number, Sums> {
  const out = new Map<number, Sums>()
  for (const sp of (raw?.stats ?? []).flatMap((b) => b.splits)) {
    const lid = sp.team?.league?.id ?? sp.league?.id
    if (!lid || !MLB_LEAGUES.has(lid)) continue
    const s = out.get(lid) ?? { ab: 0, h: 0, bb: 0, hbp: 0, sf: 0, tb: 0, er: 0, outs: 0 }
    const st = sp.stat as Record<string, unknown>
    s.ab += num(st.atBats)
    s.h += num(st.hits)
    s.bb += num(st.baseOnBalls)
    s.hbp += num(st.hitByPitch)
    s.sf += num(st.sacFlies)
    s.tb += num(st.totalBases)
    s.er += num(st.earnedRuns)
    s.outs += num(st.outs)
    out.set(lid, s)
  }
  return out
}

/** AL/NL averages of one season from the clubs' batting and pitching totals (and, when those lack ER, the pitchers'). */
export function seasonAverages(teamHitting: RawStats | undefined, teamPitching: RawStats | undefined, pitchers?: RawStats): SeasonAverages {
  const hit = sumByLeague(teamHitting)
  const pitch = sumByLeague(teamPitching)
  const players = pitchers ? sumByLeague(pitchers) : null
  const out: SeasonAverages = new Map()
  for (const [lid, h] of hit) {
    const p = pitch.get(lid)
    const er = p && p.er > 0 ? p : players?.get(lid)
    const obpDen = h.ab + h.bb + h.hbp + h.sf
    if (!h.ab || !obpDen || !er?.outs || !er.er) continue
    out.set(lid, { obp: (h.h + h.bb + h.hbp) / obpDen, slg: h.tb / h.ab, era: (27 * er.er) / er.outs })
  }
  return out
}

/** Old seasons: the club totals have no earned runs. */
export const needsPitchers = (teamPitching: RawStats | undefined): boolean =>
  (teamPitching?.stats ?? []).flatMap((b) => b.splits).some((s) => MLB_LEAGUES.has(s.team?.league?.id ?? 0)) &&
  !(teamPitching?.stats ?? []).flatMap((b) => b.splits).some((s) => MLB_LEAGUES.has(s.team?.league?.id ?? 0) && num((s.stat as Record<string, unknown>).earnedRuns) > 0)

/**
 * Adds the league-expected events to MLB rows (xob, xtb for batters; xer for pitchers):
 * they add up over seasons, so career OPS+/ERA+ come out of the same totals.
 */
export function withPlus(group: StatGroup, career: PlayerCareer, bySeason: Map<number, SeasonAverages>): PlayerCareer {
  let changed = false
  const rows: PlayerSeasonRow[] = career.rows.map((r) => {
    if (r.level !== 'MLB') return r
    const lid = LEAGUE_BY_NAME[r.leagueName ?? '']
    const avg = lid ? bySeason.get(r.season)?.get(lid) : undefined
    if (!avg) return r
    const s = { ...r.stats }
    if (group === 'hitting') {
      if (s.ab === undefined) return r
      s.xob = avg.obp * (s.ab + (s.bb ?? 0) + (s.hbp ?? 0) + (s.sf ?? 0))
      s.xtb = avg.slg * s.ab
    } else {
      if (!s.ip) return r
      s.xer = (avg.era * s.ip) / 9
    }
    changed = true
    return { ...r, stats: deriveRates(group, s) }
  })
  return changed ? { rows, totals: careerTotals(group, rows) } : career
}

export class LeagueAverages {
  private readonly memo = new Map<number, Promise<SeasonAverages>>()

  constructor(
    private readonly client: Pick<MlbStatsClient, 'teamSeasonStats' | 'statsTable'>,
    private readonly now: () => Date = () => new Date()
  ) {}

  season(year: number): Promise<SeasonAverages> {
    const current = year >= this.now().getUTCFullYear()
    const hit = this.memo.get(year)
    if (hit && !current) return hit
    const p = this.load(year, current).catch((err) => {
      log.warn(`league averages ${year}`, err instanceof Error ? err.message : err)
      this.memo.delete(year)
      return new Map() as SeasonAverages
    })
    this.memo.set(year, p)
    return p
  }

  /** The seasons of a career, a few at a time (each is 2 small requests, cached for good). */
  async seasons(years: number[]): Promise<Map<number, SeasonAverages>> {
    const out = new Map<number, SeasonAverages>()
    const list = [...new Set(years)].sort()
    for (let i = 0; i < list.length; i += 4) {
      const chunk = list.slice(i, i + 4)
      const got = await Promise.all(chunk.map((y) => this.season(y)))
      chunk.forEach((y, j) => out.set(y, got[j]!))
    }
    return out
  }

  private async load(year: number, current: boolean): Promise<SeasonAverages> {
    const [hit, pitch] = await Promise.all([this.client.teamSeasonStats('hitting', year, current), this.client.teamSeasonStats('pitching', year, current)])
    const pitchers = needsPitchers(pitch) ? await this.client.statsTable(1, undefined, year, 'pitching', 'All', current) : undefined
    return seasonAverages(hit, pitch, pitchers)
  }
}
