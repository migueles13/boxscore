import { describe, expect, it } from 'vitest'
import type { Game } from '../../shared/types'
import { onePerGame } from '../../core/providers/mlbStats/provider'

const game = (id: string, startTime: string, status: Game['status']) => ({ id, startTime, status }) as Game

describe('onePerGame', () => {
  it('keeps the last appearance of a postponed or suspended game, in date order', () => {
    const out = onePerGame([
      game('ms-2', '2026-11-22T23:00:00Z', 'final'),
      game('ms-1', '2026-10-27T23:00:00Z', 'postponed'),
      game('ms-3', '2026-11-01T23:00:00Z', 'final'),
      game('ms-2', '2026-11-15T23:00:00Z', 'final'),
      game('ms-1', '2026-10-29T23:00:00Z', 'final')
    ])
    expect(out.map((g) => [g.id, g.startTime.slice(0, 10)])).toEqual([
      ['ms-1', '2026-10-29'],
      ['ms-3', '2026-11-01'],
      ['ms-2', '2026-11-22']
    ])
  })
})
