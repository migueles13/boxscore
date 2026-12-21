import type { LeagueId } from '@shared/leagues'
import type { ScheduleDay } from '@shared/types'
import type { ProviderRegistry } from '../providers/registry'
import { sortGames } from '../providers/mlbStats/mappers'

/** All games of one day across the requested leagues; a failing league becomes a soft error. */
export async function getScheduleDay(registry: ProviderRegistry, date: string, leagues: LeagueId[]): Promise<ScheduleDay> {
  const wanted = leagues.filter((l) => registry.has(l))
  const results = await Promise.allSettled(wanted.map((l) => registry.get(l)!.getSchedule(date)))
  const games = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  const errors = results.flatMap((r, i) =>
    r.status === 'rejected'
      ? [{ league: wanted[i]!, message: r.reason instanceof Error ? r.reason.message : String(r.reason) }]
      : []
  )
  return { date, games: sortGames(games), errors, updatedAt: new Date().toISOString() }
}
