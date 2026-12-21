/**
 * Player search in the browser: the players seen on pages and in tables (and the NPB
 * register), matched by every word of the query against the name and the team (at
 * least one word in the name).
 * Kept in IndexedDB between visits.
 */
import type { PlayerIndex } from '@core/players/service'
import type { SearchPlayer } from '@shared/types'
import { idbEntries, idbPutMany } from './idb'

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export function openPlayerIndex(): PlayerIndex {
  const players = new Map<string, { p: SearchPlayer; text: string; json: string }>()
  const put = (p: SearchPlayer, json = JSON.stringify(p)) => players.set(p.id, { p, text: fold(`${p.name} ${p.team ?? ''}`), json })
  // Loaded in the background: the site does not wait for it (a search before it arrives
  // still asks the source). A player seen meanwhile is newer than the stored copy.
  void idbEntries<SearchPlayer>('players').then((rows) => {
    for (const [id, p] of rows) if (!players.has(id)) put(p)
  })
  // Only new or changed players are written, together, once the page has settled: the NPB
  // register alone offers ~8,400 entries on every visit, nearly all of them already stored.
  let pending = new Map<string, SearchPlayer>()
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = () => {
    timer = null
    const batch = [...pending]
    pending = new Map()
    void idbPutMany('players', batch)
  }
  return {
    upsert(list) {
      for (const p of list) {
        const json = JSON.stringify(p)
        if (players.get(p.id)?.json === json) continue
        put(p, json)
        pending.set(p.id, p)
      }
      if (pending.size && !timer) timer = setTimeout(flush, 2_000)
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
