import { LEAGUES, type LeagueId } from '@shared/leagues'
import type { TtlCache } from '../lib/cache'
import type { LeagueProvider } from './types'
import type { MlbStatsClient } from './mlbStats/client'
import { MlbStatsProvider } from './mlbStats/provider'
import { WbcProvider } from './mlbStats/wbc'
import { WbscClient } from './wbsc/client'
import { WbscProvider } from './wbsc/provider'
import { BsmProvider } from './bsm/provider'
import { NpbProvider } from './npb/provider'
import { KboProvider } from './kbo/provider'
import { CubaProvider } from './cuba/provider'

/** League id -> provider. KBO registers here when its adapter exists. */
export class ProviderRegistry {
  private readonly byLeague = new Map<LeagueId, LeagueProvider>()

  constructor(msClient: MlbStatsClient, cache: TtlCache, now?: () => Date) {
    const wbsc = new WbscClient(cache)
    for (const league of LEAGUES) {
      if (!league.available) continue
      if (league.provider === 'ms') {
        const Provider = league.id === 'wbc' ? WbcProvider : MlbStatsProvider
        this.byLeague.set(league.id, new Provider(league, msClient, now))
      }
      if (league.provider === 'wbsc') this.byLeague.set(league.id, new WbscProvider(league, wbsc, now))
      if (league.provider === 'bsm') this.byLeague.set(league.id, new BsmProvider(league, cache, now))
      if (league.provider === 'npb') this.byLeague.set(league.id, new NpbProvider(league, cache, now))
      if (league.provider === 'kbo') this.byLeague.set(league.id, new KboProvider(league, cache, now))
      if (league.provider === 'cuba') this.byLeague.set(league.id, new CubaProvider(league, cache, now))
    }
  }

  get(league: LeagueId): LeagueProvider | undefined {
    return this.byLeague.get(league)
  }

  has(league: LeagueId): boolean {
    return this.byLeague.has(league)
  }

  leagues(): LeagueId[] {
    return [...this.byLeague.keys()]
  }

  /** The provider that can read this game id (ids are namespaced by source and league). */
  forGame(gameId: string): LeagueProvider | undefined {
    for (const p of this.byLeague.values()) if (p.ownsGame(gameId)) return p
    return undefined
  }
}
