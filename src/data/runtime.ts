/**
 * The data code running in the visitor's browser: the same providers, cache and player
 * service as the desktop app, wired to browser storage. `src/lib/api.ts` calls it.
 */
import { buildHandlers, dispatch, type IpcHandlers } from '@core/api/handlers'
import { TtlCache } from '@core/lib/cache'
import { setRouting } from '@core/lib/http'
import { MlbStatsClient } from '@core/providers/mlbStats/client'
import { ProviderRegistry } from '@core/providers/registry'
import { LeagueAverages } from '@core/players/leagueAverages'
import { PlayerService } from '@core/players/service'
import { logoSources } from '@core/services/logoSources'
import { SitePrefs } from '@core/services/prefs'
import type { IpcArgs, IpcChannel, IpcEnvelope, IpcResult } from '@shared/ipc'
import type { ThemeMode } from '@shared/types'
import { openCacheStore } from './cacheStore'
import { ImageStore } from './images'
import { staticNews } from './news'
import { openPlayerIndex } from './playerIndex'
import { staticRegister } from './register'

/** Sources that answer browsers directly (CORS checked 2026-12-21); the rest go through the Worker. */
const DIRECT_HOSTS = new Set([
  'statsapi.mlb.com',
  'www.mlbstatic.com',
  'img.mlbstatic.com',
  'a.espncdn.com',
  'query.wikidata.org',
  'www.wikidata.org',
  'commons.wikimedia.org',
  'upload.wikimedia.org',
  'raw.githubusercontent.com',
  'p.npb.jp'
])

export const PROXY_URL: string | null = import.meta.env.VITE_PROXY_URL || null
const BASE = import.meta.env.BASE_URL

const themeStorage = {
  load: (): ThemeMode | null => {
    try {
      const t = localStorage.getItem('boxscore.theme')
      return t === 'light' || t === 'dark' ? t : null
    } catch {
      return null
    }
  },
  save: (t: ThemeMode) => {
    try {
      localStorage.setItem('boxscore.theme', t)
    } catch {
      // private window
    }
  }
}

export const sitePrefs = new SitePrefs(themeStorage)
export const images = new ImageStore()

/** Written into index.html by the build (`buildInfoPlugin` in vite.config.ts). */
function buildInfo(): { builtAt: string; commit: string | null } {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="boxscore-build"]')
  return { builtAt: meta?.content || new Date().toISOString(), commit: meta?.dataset.commit || null }
}

async function start(): Promise<IpcHandlers> {
  setRouting({ direct: (host) => DIRECT_HOSTS.has(host), proxy: PROXY_URL })
  logoSources.persistWith({
    load: () => {
      try {
        return JSON.parse(localStorage.getItem('boxscore.logoSources') ?? '{}') as Record<string, string>
      } catch {
        return {}
      }
    },
    save: (urls) => {
      try {
        localStorage.setItem('boxscore.logoSources', JSON.stringify(urls))
      } catch {
        // full
      }
    }
  })
  const store = openCacheStore()
  const index = openPlayerIndex()
  const cache = new TtlCache(store, 600)
  const client = new MlbStatsClient(cache)
  const registry = new ProviderRegistry(client, cache)
  const register = staticRegister(`${BASE}data/register.json`, index)
  const players = new PlayerService(client, registry, index, undefined, images.photos, { ...register.store, ready: register.loaded }, new LeagueAverages(client))
  const news = staticNews(`${BASE}data/news.json`, () => sitePrefs.get().leagues)
  return buildHandlers({
    info: () => ({ name: 'Boxscore', version: __APP_VERSION__, ...buildInfo(), proxy: PROXY_URL }),
    prefs: sitePrefs,
    client,
    registry,
    logos: images,
    news,
    players
  })
}

let handlers: Promise<IpcHandlers> | null = null

export async function invoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcEnvelope<IpcResult<C>>> {
  handlers ??= start()
  return dispatch(await handlers, channel, args)
}
