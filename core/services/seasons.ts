import { LEAGUES, type LeagueDef } from '@shared/leagues'
import { dateKeyInTz } from '@shared/time'
import type { LeagueStatus } from '@shared/types'
import type { MlbStatsClient } from '../providers/mlbStats/client'
import type { RawLeague } from '../providers/mlbStats/raw'
import { estimateLeagueStatus, mapLeagueStatus } from '../providers/mlbStats/seasons'
import { createLogger } from '../lib/log'

const log = createLogger('seasons')

/** Season phase of every league in the registry (real dates where the source has them). */
export async function getLeagueStatuses(client: MlbStatsClient, now = new Date()): Promise<LeagueStatus[]> {
  const today = dateKeyInTz(now)
  const msLeagues = LEAGUES.filter((l) => l.provider === 'ms')
  const bySport = new Map<number, LeagueDef[]>()
  for (const l of msLeagues) {
    if (!l.sportId) continue
    bySport.set(l.sportId, [...(bySport.get(l.sportId) ?? []), l])
  }

  const rawById = new Map<number, RawLeague>()
  await Promise.all(
    [...bySport.entries()].map(async ([sportId, leagues]) => {
      try {
        const res =
          sportId === 1
            ? await client.leaguesById(leagues.flatMap((l) => l.sourceLeagueIds ?? []))
            : await client.leaguesBySport(sportId)
        for (const raw of res.leagues) rawById.set(raw.id, raw)
      } catch (err) {
        log.warn(`league info for sport ${sportId} failed`, err)
      }
    })
  )

  return Promise.all(
    LEAGUES.map(async (league): Promise<LeagueStatus> => {
      if (league.provider !== 'ms') return estimateLeagueStatus(league, today)
      const raw = (league.sourceLeagueIds ?? []).map((id) => rawById.get(id)).find(Boolean)
      const current = raw?.seasonDateInfo
      let next
      const seasonEnd = current?.postSeasonEndDate ?? current?.regularSeasonEndDate
      if (league.sportId && current?.seasonId && seasonEnd && today > seasonEnd) {
        try {
          const res = await client.season(league.sportId, Number(current.seasonId) + 1)
          next = res.seasons[0]
        } catch {
          next = undefined
        }
      }
      return mapLeagueStatus(league, current, next, today)
    })
  )
}
