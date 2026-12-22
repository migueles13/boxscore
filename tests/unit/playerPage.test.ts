import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PlayerService } from '../../core/players/service'
import type { SeasonAverages } from '../../core/players/leagueAverages'
import type { RegisterEntry } from '../../core/players/register'
import type { MlbStatsClient } from '../../core/providers/mlbStats/client'
import { parseNpbPlayerPage, type NpbPlayerPage } from '../../core/providers/npb/parse'
import type { ProviderRegistry } from '../../core/providers/registry'
import { fixture } from './fixtures'

const entry = { npb: '01305137', mlbam: 660271, mlbFirst: 2018, first: 'Shohei', last: 'Ohtani' } as unknown as RegisterEntry
const npbPage = parseNpbPlayerPage(readFileSync('tests/fixtures/npb/player-ja-01305137.html', 'utf8'))

/** Ohtani with npb.jp and the league averages answering only when released. */
function service() {
  let release!: () => void
  const slow = new Promise<void>((r) => (release = r))
  const client = {
    person: async () => fixture('mlb', 'person-660271'),
    personYearByYear: async (_: number, g: string) => fixture('mlb', `yby-660271-${g}`)
  } as unknown as MlbStatsClient
  const registry = {
    get: (l: string) => (l === 'npb' ? { getPlayer: async (): Promise<NpbPlayerPage | null> => (await slow, npbPage) } : { getTeams: async () => [] })
  } as unknown as ProviderRegistry
  const avg: SeasonAverages = new Map([103, 104].map((id) => [id, { obp: 0.32, slg: 0.4, era: 4.2 }]))
  const averages = { seasons: async (years: number[]) => (await slow, new Map(years.map((y) => [y, avg]))) }
  const register = { byNpb: () => entry, byMlbam: () => entry }
  return { players: new PlayerService(client, registry, null, undefined, undefined, register, averages, 20), release }
}

describe('a player page with slow extras', () => {
  it('opens with the player and names what is on its way, then comes complete', async () => {
    const { players, release } = service()
    const first = await players.page('ms-660271')
    expect(first.name).toBe('Shohei Ohtani')
    expect(first.pending).toEqual(['npb', 'plus'])
    expect(first.hitting.rows.some((r) => r.level === 'MLB')).toBe(true)
    expect(first.hitting.rows.some((r) => r.level === 'NPB')).toBe(false)

    release()
    const full = await players.page('ms-660271')
    expect(full.pending).toBeUndefined()
    expect(full.hitting.rows.some((r) => r.level === 'NPB')).toBe(true)
    expect(full.hitting.rows.some((r) => r.stats.opsPlus !== undefined)).toBe(true)
    expect(full.links.some((l) => l.label === 'NPB.jp')).toBe(true)
  })
})
