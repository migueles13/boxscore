/**
 * The Chadwick register in the browser: the GitHub Action keeps only the people with
 * an NPB id (`register.json`, ~8,400 entries) and the site loads it in the background.
 * Lookups answer null until it has arrived.
 */
import type { RegisterEntry, RegisterStore } from '@core/players/register'
import { registerSearchEntry } from '@core/players/register'
import type { PlayerIndex } from '@core/players/service'

export function staticRegister(url: string, index: PlayerIndex | null): { store: RegisterStore; loaded: Promise<void> } {
  const byNpb = new Map<string, RegisterEntry>()
  const byMlbam = new Map<number, RegisterEntry>()
  const loaded = fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<{ entries: RegisterEntry[] }>) : { entries: [] }))
    .then(({ entries }) => {
      for (const e of entries) {
        byNpb.set(e.npb, e)
        // The MLB id of someone who played in the MLB wins over a WBC/minors one.
        if (e.mlbam && (!byMlbam.has(e.mlbam) || e.mlbFirst)) byMlbam.set(e.mlbam, e)
      }
      const year = new Date().getUTCFullYear()
      index?.upsert(entries.filter((e) => !e.mlbFirst).map((e) => registerSearchEntry(e, year)))
    })
    .catch(() => undefined)
  return {
    loaded,
    store: {
      replace: () => undefined,
      byNpb: (id) => byNpb.get(id) ?? null,
      byMlbam: (id) => byMlbam.get(id) ?? null,
      count: () => byNpb.size,
      getMeta: () => null,
      setMeta: () => undefined
    }
  }
}
