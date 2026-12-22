import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getScheduleDay } from '../../core/services/schedule'
import type { ProviderRegistry } from '../../core/providers/registry'
import type { Game } from '../../shared/types'

const game = (league: string) => ({ id: `${league}-1`, league, status: 'scheduled', startTime: '2026-12-22T23:00:00Z' }) as unknown as Game
const after = <T>(ms: number, v: () => T) => new Promise<T>((ok, no) => setTimeout(() => { try { ok(v()) } catch (e) { no(e) } }, ms))

function registry(sources: Record<string, () => Promise<Game[]>>): ProviderRegistry {
  return { has: (l: string) => l in sources, get: (l: string) => ({ getSchedule: sources[l]! }) } as unknown as ProviderRegistry
}

describe('a day across leagues with a slow source', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('returns the leagues that answered and names the ones still loading', async () => {
    const r = registry({ lidom: async () => [game('lidom')], cuba: () => after(9_000, () => [game('cuba')]), npb: () => after(10, () => { throw new Error('down') }) })
    const p = getScheduleDay(r, '2026-12-22', ['lidom', 'cuba', 'npb'], 2_500)
    await vi.advanceTimersByTimeAsync(2_500)
    const day = await p
    expect(day.games.map((g) => g.league)).toEqual(['lidom'])
    expect(day.pending).toEqual(['cuba'])
    expect(day.errors).toEqual([{ league: 'npb', message: 'down' }])
  })

  it('keeps the earlier games of a league whose refresh is slow', async () => {
    let slow = false
    const r = registry({ lidom: async () => [game('lidom')], cuba: () => after(slow ? 9_000 : 1, () => [game('cuba')]) })
    const first = getScheduleDay(r, '2026-12-22', ['lidom', 'cuba'], 2_500)
    await vi.advanceTimersByTimeAsync(5)
    expect((await first).pending).toBeUndefined()
    slow = true
    const second = getScheduleDay(r, '2026-12-22', ['lidom', 'cuba'], 2_500)
    await vi.advanceTimersByTimeAsync(2_500)
    const day = await second
    expect(day.games).toHaveLength(2)
    expect(day.pending).toBeUndefined()
  })

  it('waits for a league asked on its own', async () => {
    const r = registry({ cuba: () => after(9_000, () => [game('cuba')]) })
    const p = getScheduleDay(r, '2026-12-22', ['cuba'], 2_500)
    await vi.advanceTimersByTimeAsync(9_000)
    expect((await p).games).toHaveLength(1)
  })
})
