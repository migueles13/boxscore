import { describe, expect, it } from 'vitest'
import { canRetry, missed } from '../../core/lib/misses'
import { isStaleChunk, shouldReload } from '../../shared/staleChunk'

const MIN = 60_000
const DAY = 24 * 60 * MIN

describe('missing pictures', () => {
  it('asks again soon after a network failure, then less often, at most a day apart', () => {
    let m = missed(undefined, 0, false)
    expect(canRetry(m, 2 * MIN - 1)).toBe(false)
    expect(canRetry(m, 2 * MIN)).toBe(true)
    m = missed(m, 0, false)
    expect(m.until).toBe(12 * MIN)
    for (let i = 0; i < 10; i++) m = missed(m, 0, false)
    expect(m.until).toBe(DAY)
  })

  it('waits a day when the source says there is no picture', () => {
    expect(missed(undefined, 0, true).until).toBe(DAY)
    expect(canRetry(undefined, 0)).toBe(true)
  })
})

describe('a tab left open across a new version', () => {
  const gone = new TypeError('Failed to fetch dynamically imported module: https://x/assets/Game-abc.js')

  it('recognises the message of each browser', () => {
    expect(isStaleChunk(gone)).toBe(true)
    expect(isStaleChunk(new TypeError('error loading dynamically imported module: https://x'))).toBe(true)
    expect(isStaleChunk(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isStaleChunk(new Error('HTTP 500'))).toBe(false)
  })

  it('reloads once, never in a loop, never offline', () => {
    expect(shouldReload(gone, 0, 1e12, true)).toBe(true)
    expect(shouldReload(gone, 1e12 - 5_000, 1e12, true)).toBe(false)
    expect(shouldReload(gone, 0, 1e12, false)).toBe(false)
    expect(shouldReload(new Error('HTTP 500'), 0, 1e12, true)).toBe(false)
  })
})
