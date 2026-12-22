import type { LeagueId } from '@shared/leagues'
import type { Game, ScheduleDay } from '@shared/types'
import type { ProviderRegistry } from '../providers/registry'
import { sortGames } from '../providers/mlbStats/mappers'

/** How long a day with several leagues waits for its slowest source. */
const WAIT_MS = 2_500

/** The last good answer of each league and day: shown while a slow source is asked again. */
const lastGood = new WeakMap<ProviderRegistry, Map<string, Game[]>>()
const MAX_KEPT = 60

function keptFor(registry: ProviderRegistry): Map<string, Game[]> {
  let kept = lastGood.get(registry)
  if (!kept) lastGood.set(registry, (kept = new Map()))
  return kept
}

/**
 * All games of one day across the requested leagues; a failing league becomes a soft error.
 * One slow source does not hold the others: after `waitMs` the leagues that answered are
 * returned, and the rest come in `pending` (their requests go on, so asking again soon gets
 * them from the cache). A league with an earlier answer shows that one meanwhile.
 */
export async function getScheduleDay(registry: ProviderRegistry, date: string, leagues: LeagueId[], waitMs = WAIT_MS): Promise<ScheduleDay> {
  const wanted = leagues.filter((l) => registry.has(l))
  const kept = keptFor(registry)
  const games = new Map<LeagueId, Game[]>()
  const errors = new Map<LeagueId, string>()
  const all = Promise.all(
    wanted.map(async (l) => {
      try {
        const found = await registry.get(l)!.getSchedule(date)
        games.set(l, found)
        const key = `${l}|${date}`
        kept.delete(key)
        kept.set(key, found)
        if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!)
      } catch (err) {
        errors.set(l, err instanceof Error ? err.message : String(err))
      }
    })
  )
  if (wanted.length > 1) {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([all, new Promise((r) => (timer = setTimeout(r, waitMs)))])
    clearTimeout(timer)
  } else {
    await all
  }

  const pending: LeagueId[] = []
  const out: Game[] = []
  for (const l of wanted) {
    if (errors.has(l)) continue
    const found = games.get(l) ?? kept.get(`${l}|${date}`)
    if (found) out.push(...found)
    else pending.push(l)
  }
  return {
    date,
    games: sortGames(out),
    errors: wanted.filter((l) => errors.has(l)).map((league) => ({ league, message: errors.get(league)! })),
    ...(pending.length ? { pending } : {}),
    updatedAt: new Date().toISOString()
  }
}
