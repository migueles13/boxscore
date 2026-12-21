/**
 * World Baseball Classic on the MLB Stats API (sportId 51, league 160).
 *
 * Same games, box scores and feeds as any MLB Stats league, but the tournament
 * shape differs: the standings endpoint is empty, pools only exist in each game's
 * `description` ("Pool A", "Pool A Game 3", "Pool B, Chase Field"), and pool play
 * uses the postseason code F. So pools are computed from results and the bracket
 * starts at the quarterfinals (2006: a second round of pools 1 and 2).
 */
import type { Game, Playoffs, Standings, StandingsGroup } from '@shared/types'
import { buildPlayoffs, type PlayoffStage } from '../playoffs'
import { computeStandings, mapScheduleGame } from './mappers'
import { MlbStatsProvider } from './provider'

/**
 * "Pool A", "Pool A Game 3", "Pool B, Chase Field", "Pool 1, Angels Stadium" -> "A" / "1".
 * Only at the start: knockout games read "Quarterfinal 1: Pool C Runner-Up vs. Pool D Winner".
 */
export function poolOf(description: string | undefined): string | null {
  return /^\s*Pool\s+([A-Z0-9])\b/i.exec(description ?? '')?.[1]?.toUpperCase() ?? null
}

/** Pool tables from the pool-play games (stage code F; in 2006 also the second round, D). */
export function wbcPools(games: Game[], league: Parameters<typeof computeStandings>[1], season: number, now: Date): StandingsGroup[] {
  const byPool = new Map<string, Game[]>()
  for (const g of games) {
    if (g.gameTypeCode !== 'F' && g.gameTypeCode !== 'D') continue
    const pool = poolOf(g.description)
    if (!pool) continue
    byPool.set(pool, [...(byPool.get(pool) ?? []), { ...g, gameType: 'regular' }])
  }
  // First round (letters) before the 2006 second round (numbers).
  const keys = [...byPool.keys()].sort((a, b) => Number(/\d/.test(a)) - Number(/\d/.test(b)) || a.localeCompare(b))
  return keys.map((pool) => {
    const group = computeStandings(byPool.get(pool)!, league, season, now).groups[0]!
    return { ...group, id: `pool-${pool}`, name: /\d/.test(pool) ? `Round 2 · Pool ${pool}` : `Pool ${pool}`, playoffSpots: 2 }
  })
}

const STAGE_NAME: Record<string, string> = { D: 'Quarterfinals', L: 'Semifinals', W: 'Final' }

export class WbcProvider extends MlbStatsProvider {
  /** Only tournament games: warm-up exhibitions against MLB clubs stay out. */
  override async getSchedule(date: string): Promise<Game[]> {
    return (await super.getSchedule(date)).filter((g) => g.gameTypeCode !== 'E')
  }

  private async tournamentGames(season: number): Promise<Game[]> {
    const current = (await this.currentSeason()).season
    const raw = await this.client.postseason(this.sportId, this.leagueIds, season, season >= current)
    return raw.dates
      .flatMap((d) => d.games)
      .map((g) => mapScheduleGame(g, this.league.id))
      .filter((g): g is Game => g !== null)
  }

  private async seasonOrLatest(season?: number): Promise<number> {
    if (season) return season
    return (await this.getSeasons()).current
  }

  override async getStandings(season?: number): Promise<Standings> {
    const year = await this.seasonOrLatest(season)
    const groups = wbcPools(await this.tournamentGames(year), this.league, year, this.now())
    return { league: this.id, season: year, groups, source: 'computed', updatedAt: this.now().toISOString() }
  }

  override async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const year = await this.seasonOrLatest(season)
    return this.playoffsFrom(await this.tournamentGames(year), year)
  }

  protected override playoffsFrom(all: Game[], year: number): Playoffs | null {
    // Series cards read "Quarterfinal 1", "Semifinal 2", "Final" instead of the long source label.
    const games = all.map((g) => {
      const short = g.description?.split(':')[0]?.trim()
      return short && !poolOf(short) ? { ...g, seriesDescription: /final/i.test(short) && !/(quarter|semi)/i.test(short) ? 'Final' : short } : g
    })
    const stages: PlayoffStage[] = ['D', 'L', 'W'].map((code) => {
      const inStage = games.filter((g) => g.gameTypeCode === code)
      // 2006: the "quarterfinals" were a second round of pools, played as round robins.
      const pools = inStage.some((g) => poolOf(g.description))
      return { id: `wbc-${year}-${code}`, name: pools ? 'Second round' : STAGE_NAME[code]!, games: inStage, roundRobin: pools }
    })
    return buildPlayoffs(this.id, year, stages, this.now())
  }
}
