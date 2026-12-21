import { isLeagueId, type LeagueId } from '@shared/leagues'
import { isValidDateKey } from '@shared/time'
import type { IpcChannel, IpcEnvelope, IpcResult } from '@shared/ipc'
import type { AppInfo, NewsFeed, NewsQuery, UserPrefs } from '@shared/types'
import type { MlbStatsClient } from '../providers/mlbStats/client'
import type { ProviderRegistry } from '../providers/registry'
import { replayFromPlays } from '../providers/replay'
import type { LeagueProvider } from '../providers/types'
import { getLeagueStatuses } from '../services/seasons'
import { getScheduleDay } from '../services/schedule'
import { getTournamentState } from '../services/tournament'
import { HttpError } from '../lib/http'
import { IpcInputError, NotFoundError } from '../lib/errors'
import { createLogger } from '../lib/log'
import type { PlayerService } from '../players/service'

const log = createLogger('api')

/** Handlers take untrusted input: every argument is `unknown` and is validated. */
export type IpcHandlers = {
  [C in IpcChannel]: (...args: unknown[]) => IpcResult<C> | Promise<IpcResult<C>>
}

export interface HandlerDeps {
  info: () => AppInfo
  prefs: { get(): UserPrefs; set(patch: Partial<UserPrefs>): UserPrefs }
  client: MlbStatsClient
  registry: ProviderRegistry
  logos: { coloursOf(teamId: string): Promise<string[]> }
  news: { list(query: NewsQuery): Promise<NewsFeed> }
  players: PlayerService
}

function errorCode(err: unknown): string {
  if (err instanceof IpcInputError || err instanceof NotFoundError) return err.code
  if (err instanceof HttpError) return err.status ? `http_${err.status}` : 'network'
  return 'internal'
}

/** Runs one channel and wraps the answer (or the error) in the envelope the UI expects. */
export async function dispatch<C extends IpcChannel>(handlers: IpcHandlers, channel: C, args: unknown[]): Promise<IpcEnvelope<IpcResult<C>>> {
  const handler = handlers[channel] as ((...a: unknown[]) => unknown) | undefined
  if (!handler) return { ok: false, error: { code: 'forbidden', message: `Unknown channel ${String(channel)}` } }
  try {
    return { ok: true, data: (await handler(...args)) as IpcResult<C> }
  } catch (err) {
    const code = errorCode(err)
    const message = err instanceof Error ? err.message : String(err)
    if (code === 'internal') log.error(channel, err)
    else log.warn(channel, message)
    return { ok: false, error: { code, message } }
  }
}

// ---------------------------------------------------------------- input validation

function asObject(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new IpcInputError(`Invalid ${what}`)
  return v as Record<string, unknown>
}

function asGameId(v: unknown): string {
  if (typeof v !== 'string' || !/^[a-z]+-[\w-]{1,40}$/.test(v)) throw new IpcInputError('Invalid game id')
  return v
}

function asSeason(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1871 || v > 2100) throw new IpcInputError('Invalid season')
  return v
}

function asGroup(v: unknown): 'hitting' | 'pitching' {
  if (v !== 'hitting' && v !== 'pitching') throw new IpcInputError('Invalid stat group')
  return v
}

function asPlayerId(v: unknown): string {
  if (typeof v !== 'string' || !/^(?:[a-z]+-\d{1,9}|npb-p\d{6,10})$/.test(v)) throw new IpcInputError('Invalid player id')
  return v
}

function asLeague(v: unknown): LeagueId {
  if (!isLeagueId(v)) throw new IpcInputError('Invalid league')
  return v
}

export function buildHandlers(deps: HandlerDeps): IpcHandlers {
  const provider = (league: LeagueId): LeagueProvider => {
    const p = deps.registry.get(league)
    if (!p) throw new NotFoundError(`No data source for ${league} yet`)
    return p
  }
  const gameProvider = (gameId: string): LeagueProvider => {
    const p = deps.registry.forGame(gameId)
    if (!p) throw new NotFoundError(`Unknown game ${gameId}`)
    return p
  }

  return {
    'app:info': (): AppInfo => deps.info(),

    'prefs:get': () => deps.prefs.get(),

    'prefs:set': (patch) => deps.prefs.set(asObject(patch, 'preferences') as Partial<UserPrefs>),

    'leagues:status': () => getLeagueStatuses(deps.client),

    'schedule:day': (query) => {
      const q = asObject(query, 'schedule query')
      if (!isValidDateKey(q.date)) throw new IpcInputError('Invalid date')
      const leagues = Array.isArray(q.leagues) ? q.leagues.filter(isLeagueId) : deps.prefs.get().leagues
      return getScheduleDay(deps.registry, q.date, leagues)
    },

    'game:detail': (id) => {
      const gameId = asGameId(id)
      return gameProvider(gameId).getGameDetail(gameId)
    },

    'game:live': (id) => {
      const gameId = asGameId(id)
      return gameProvider(gameId).getLiveState(gameId)
    },

    'standings:get': (query) => {
      const q = asObject(query, 'standings query')
      const kind = q.kind === 'spring' ? 'spring' : 'regular'
      return provider(asLeague(q.league)).getStandings(asSeason(q.season), kind)
    },

    'league:seasons': (league) => provider(asLeague(league)).getSeasons(),

    'league:calendar': (query) => {
      const q = asObject(query, 'calendar query')
      return provider(asLeague(q.league)).getCalendar(asSeason(q.season))
    },

    'playoffs:get': (query) => {
      const q = asObject(query, 'playoffs query')
      return provider(asLeague(q.league)).getPlayoffs(asSeason(q.season))
    },

    'game:replay': async (id) => {
      const gameId = asGameId(id)
      const p = gameProvider(gameId)
      if (p.getReplay) return p.getReplay(gameId)
      return replayFromPlays(await p.getGameDetail(gameId))
    },

    'game:media': (id) => {
      const gameId = asGameId(id)
      return gameProvider(gameId).getGameMedia(gameId)
    },

    'teams:colors': async (ids) => {
      if (!Array.isArray(ids) || ids.length > 200) throw new IpcInputError('Invalid team list')
      const valid = [...new Set(ids.filter((id): id is string => typeof id === 'string' && /^[a-z]+-\w{1,16}$/.test(id)))]
      const entries = await Promise.all(valid.map(async (id) => [id, await deps.logos.coloursOf(id)] as const))
      return Object.fromEntries(entries)
    },

    'teams:list': (query) => {
      const q = asObject(query, 'teams query')
      return provider(asLeague(q.league)).getTeams(asSeason(q.season))
    },

    'team:page': (query) => {
      const q = asObject(query, 'team query')
      const teamId = typeof q.teamId === 'string' && /^[a-z]+-[\w-]{1,24}$/.test(q.teamId) ? q.teamId : null
      if (!teamId) throw new IpcInputError('Invalid team id')
      return provider(asLeague(q.league))
        .getTeamPage(teamId, asSeason(q.season))
        .then((page) => {
          deps.players.indexRoster(page)
          return page
        })
    },

    'team:titles': async (query) => {
      const q = asObject(query, 'team query')
      const teamId = typeof q.teamId === 'string' && /^[a-z]+-[\w-]{1,24}$/.test(q.teamId) ? q.teamId : null
      if (!teamId) throw new IpcInputError('Invalid team id')
      const p = provider(asLeague(q.league))
      return p.getTeamTitles ? p.getTeamTitles(teamId) : []
    },

    'team:history': async (query) => {
      const q = asObject(query, 'team query')
      const teamId = typeof q.teamId === 'string' && /^[a-z]+-[\w-]{1,24}$/.test(q.teamId) ? q.teamId : null
      if (!teamId) throw new IpcInputError('Invalid team id')
      const p = provider(asLeague(q.league))
      return p.getTeamHistory ? p.getTeamHistory(teamId, asSeason(q.season)) : null
    },

    'league:records': async (league) => {
      const p = provider(asLeague(league))
      return p.getLeagueRecords ? p.getLeagueRecords() : null
    },

    'league:awards': async (query) => {
      const q = asObject(query, 'awards query')
      const p = provider(asLeague(q.league))
      if (!p.getAwards) return null
      const awards = await p.getAwards(asSeason(q.season))
      return awards && deps.players.nameAwards(awards)
    },

    'team:records': async (query) => {
      const q = asObject(query, 'team query')
      const teamId = typeof q.teamId === 'string' && /^[a-z]+-[\w-]{1,24}$/.test(q.teamId) ? q.teamId : null
      if (!teamId) throw new IpcInputError('Invalid team id')
      const p = provider(asLeague(q.league))
      return p.getTeamRecords ? p.getTeamRecords(teamId) : null
    },

    'news:list': (query) => {
      const q = query === undefined || query === null ? {} : asObject(query, 'news query')
      const limit = typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit > 0 ? Math.min(q.limit, 100) : undefined
      return deps.news.list({ ...(q.league !== undefined ? { league: asLeague(q.league) } : {}), ...(limit ? { limit } : {}) })
    },

    'stats:league': async (query) => {
      const q = asObject(query, 'stats query')
      const p = provider(asLeague(q.league))
      if (!p.getStats) throw new NotFoundError(`No player stats for ${q.league}`)
      const stats = await p.getStats(asGroup(q.group), asSeason(q.season))
      deps.players.indexStats(stats)
      return stats
    },

    'player:page': (id) => deps.players.page(asPlayerId(id)),

    'player:gameLog': (query) => {
      const q = asObject(query, 'game log query')
      const season = asSeason(q.season)
      if (season === undefined) throw new IpcInputError('Invalid season')
      if (typeof q.level !== 'string' || q.level.length > 20) throw new IpcInputError('Invalid level')
      return deps.players.gameLog({ playerId: asPlayerId(q.playerId), group: asGroup(q.group), season, level: q.level })
    },

    'search:query': (query) => {
      if (typeof query !== 'string' || query.length > 100) throw new IpcInputError('Invalid search')
      return deps.players.search(query)
    },

    'tournament:state': (query) => {
      const q = asObject(query, 'tournament query')
      if (q.asOf === undefined) return getTournamentState(deps.registry)
      const at = typeof q.asOf === 'string' && q.asOf.length <= 40 ? new Date(q.asOf) : null
      if (!at || Number.isNaN(at.getTime()) || at.getUTCFullYear() < 2006) throw new IpcInputError('Invalid asOf')
      return getTournamentState(deps.registry, at)
    },

    'league:history': (league) => {
      const p = provider(asLeague(league))
      if (!p.getLeagueHistory) throw new NotFoundError(`No competition history for ${String(league)}`)
      return p.getLeagueHistory()
    }
  }
}
