/**
 * Player search in the browser: the players seen on pages and in tables (and the NPB
 * register), matched by every word of the query against the name and the team (at
 * least one word in the name).
 * Kept in IndexedDB between visits.
 */
import type { PlayerIndex } from '@core/players/service'
import type { SearchPlayer } from '@shared/types'
import { idbEntries, idbPut } from './idb'

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export async function openPlayerIndex(): Promise<PlayerIndex> {
  const players = new Map<string, { p: SearchPlayer; text: string }>()
  const put = (p: SearchPlayer) => players.set(p.id, { p, text: fold(`${p.name} ${p.team ?? ''}`) })
  for (const [, p] of await idbEntries<SearchPlayer>('players')) put(p)
  return {
    upsert(list) {
      for (const p of list) {
        put(p)
        void idbPut('players', p.id, p)
      }
    },
    search(query, limit) {
      const words = fold(query).split(/\s+/).filter(Boolean)
      if (!words.length) return []
      const out: { p: SearchPlayer; rank: number }[] = []
      for (const { p, text } of players.values()) {
        if (!words.every((w) => text.includes(w))) continue
        const name = fold(p.name)
        // The team only narrows a name ("soto yankees"): "licey" alone finds the club, not its roster.
        if (!words.some((w) => name.includes(w))) continue
        // Names that start with the query first, then active players.
        const rank = (name.startsWith(words[0]!) ? 0 : name.includes(` ${words[0]}`) ? 1 : 2) * 2 + (p.active ? 0 : 1)
        out.push({ p, rank })
      }
      return out
        .sort((a, b) => a.rank - b.rank || a.p.name.localeCompare(b.p.name))
        .slice(0, limit)
        .map((x) => x.p)
    }
  }
}
