import { describe, expect, it } from 'vitest'
import type { Game, Playoffs, TeamRef, TournamentEvent } from '@shared/types'
import { buildPlayoffs } from '../../core/providers/playoffs'
import { FINALS, combine, finalEvent, finalSeriesOf, rewindGame, rewindPlayoffs, wbcEvent } from '../../core/services/tournament'

const team = (abbr: string): TeamRef => ({ id: `ms-${abbr}`, name: abbr, shortName: abbr, abbreviation: abbr, league: 'mlb' })

let n = 0
/** A finished postseason game (scores null = not played yet). */
function game(day: string, away: string, home: string, as: number | null, hs: number | null, extra: Partial<Game> = {}): Game {
  const played = as !== null && hs !== null
  return {
    id: `ms-${++n}`,
    league: 'mlb',
    gameType: 'postseason',
    startTime: `${day}T23:00:00Z`,
    startTimeTbd: false,
    officialDate: day,
    status: played ? 'final' : 'scheduled',
    statusDetail: played ? 'Final' : 'Scheduled',
    away: { team: team(away), score: as, ...(played ? { isWinner: as! > hs! } : {}) },
    home: { team: team(home), score: hs, ...(played ? { isWinner: hs! > as! } : {}) },
    scheduledInnings: 9,
    gamesInSeries: 7,
    ...extra
  }
}

const WS = FINALS.find((f) => f.league === 'mlb')!
const LIDOM = FINALS.find((f) => f.league === 'lidom')!

/** A league championship series then a World Series won 4-1 by MIL (Oct 23-28). */
function season2026(): Playoffs {
  const lcs = [
    game('2026-10-11', 'LAD', 'MIL', 1, 3, { gameTypeCode: 'L' }),
    game('2026-10-12', 'LAD', 'MIL', 2, 5, { gameTypeCode: 'L' }),
    game('2026-10-14', 'MIL', 'LAD', 4, 0, { gameTypeCode: 'L' }),
    game('2026-10-15', 'MIL', 'LAD', 6, 2, { gameTypeCode: 'L' })
  ]
  const ws = [
    game('2026-10-23', 'TB', 'MIL', 2, 4),
    game('2026-10-24', 'TB', 'MIL', 1, 3),
    game('2026-10-26', 'MIL', 'TB', 2, 5),
    game('2026-10-27', 'MIL', 'TB', 6, 1),
    game('2026-10-28', 'MIL', 'TB', 3, 2)
  ]
  return buildPlayoffs(
    'mlb',
    2026,
    [
      { id: 'L', name: 'Championship Series', games: lcs },
      { id: 'W', name: 'World Series', games: ws }
    ],
    new Date('2026-11-01T00:00:00Z')
  )!
}

describe('replay (as of)', () => {
  it('hides the score of games not started yet', () => {
    const g = game('2026-10-28', 'MIL', 'TB', 3, 2)
    const before = rewindGame(g, new Date('2026-10-28T12:00:00Z'))
    expect(before.status).toBe('scheduled')
    expect(before.away.score).toBeNull()
    expect(before.away.isWinner).toBeUndefined()
    expect(rewindGame(g, new Date('2026-10-29T03:00:00Z'))).toBe(g)
  })

  it('rebuilds the series from the games played by then', () => {
    const p = rewindPlayoffs(season2026(), new Date('2026-10-27T12:00:00Z'))
    const ws = finalSeriesOf(p)!
    expect(ws.teams.map((t) => [t.team.abbreviation, t.wins])).toEqual([
      ['MIL', 2],
      ['TB', 1]
    ])
    expect(ws.status).toBe('in_progress')
    expect(p.champion).toBeUndefined()
  })

  it('leaves out a round whose teams were not known yet', () => {
    const p = rewindPlayoffs(season2026(), new Date('2026-10-13T12:00:00Z'))
    expect(p.rounds.map((r) => r.name)).toEqual(['Championship Series'])
  })

  it('shows the final once the round before is over', () => {
    const p = rewindPlayoffs(season2026(), new Date('2026-10-18T12:00:00Z'))
    expect(p.rounds.map((r) => r.name)).toEqual(['Championship Series', 'World Series'])
    expect(finalSeriesOf(p)!.status).toBe('upcoming')
  })
})

describe('finals', () => {
  const at = (iso: string) => {
    const d = new Date(iso)
    return finalEvent(WS, 2026, rewindPlayoffs(season2026(), d), d)
  }

  it('preview from the day the finalists are known', () => {
    const e = at('2026-10-18T12:00:00Z')!
    expect(e.stage).toBe('preview')
    expect(e.level).toBe('exclusive')
    expect(e.nextGame?.officialDate).toBe('2026-10-23')
  })

  it('live during the series, with the next game', () => {
    const e = at('2026-10-26T12:00:00Z')!
    expect(e.stage).toBe('live')
    expect(e.nextGame?.officialDate).toBe('2026-10-26')
  })

  it('champion until the day after the last game, then gone', () => {
    const e = at('2026-10-29T12:00:00Z')!
    expect(e.stage).toBe('champion')
    expect(e.champion?.abbreviation).toBe('MIL')
    expect(e.end).toBe('2026-10-29')
    expect(at('2026-10-30T12:00:00Z')).toBeNull()
  })

  it('a winter final is a hero on top, not exclusive', () => {
    const p = season2026()
    const e = finalEvent(LIDOM, 2025, p, new Date('2026-10-25T12:00:00Z'))!
    expect(e.level).toBe('high')
    expect(e.theme).toBe('winter')
  })

  it('the season a winter date belongs to', () => {
    expect(LIDOM.season('2026-01-20')).toBe(2025)
    expect(LIDOM.season('2026-12-28')).toBe(2026)
    expect(WS.season('2026-10-20')).toBe(2026)
  })
})

describe('the state', () => {
  const ev = (league: 'mlb' | 'npb' | 'lidom' | 'wbc', level: TournamentEvent['level']): TournamentEvent => ({
    id: league,
    league,
    kind: league === 'wbc' ? 'wbc' : 'final',
    name: league,
    theme: 'ws',
    level,
    stage: 'live',
    season: 2026,
    start: '',
    end: '',
    games: []
  })
  const now = new Date('2026-10-26T12:00:00Z')

  it('World Series and Japan Series together: only they, the World Series first', () => {
    const s = combine([ev('npb', 'exclusive'), ev('lidom', 'high'), ev('mlb', 'exclusive')], now, false)
    expect(s.exclusive).toBe(true)
    expect(s.exclusiveLeagues).toEqual(['mlb', 'npb'])
    expect(s.events.map((e) => e.league)).toEqual(['mlb', 'npb'])
  })

  it('the WBC outranks a final and is never exclusive', () => {
    const s = combine([ev('mlb', 'exclusive'), ev('wbc', 'top')], now, false)
    expect(s.exclusive).toBe(false)
    expect(s.events[0]!.league).toBe('wbc')
  })

  it('winter finals keep the other leagues', () => {
    const s = combine([ev('lidom', 'high')], now, true)
    expect(s.exclusive).toBe(false)
    expect(s.replay).toBe(true)
    expect(s.events).toHaveLength(1)
  })
})

describe('WBC', () => {
  const days = ['2026-03-03', '2026-03-05', '2026-03-17']
  const pool = (day: string, a: string, h: string) => ({ ...game(day, a, h, 1, 2), league: 'wbc' as const, gameTypeCode: 'F', description: 'Pool A' })

  it('coming up two weeks ahead, gone the day after the final', () => {
    const near = [{ ...pool('2026-03-05', 'TPE', 'AUS'), status: 'scheduled' as const, away: { team: team('TPE'), score: null }, home: { team: team('AUS'), score: null } }]
    expect(wbcEvent(2026, days, null, near, new Date('2026-02-15T12:00:00Z'))).toBeNull()
    const e = wbcEvent(2026, days, null, near, new Date('2026-02-20T12:00:00Z'))!
    expect(e.stage).toBe('preview')
    expect(e.stageLabel).toBe('Coming up')
    expect(e.nextGame?.away.team.abbreviation).toBe('TPE')
    expect(wbcEvent(2026, days, null, [], new Date('2026-03-19T12:00:00Z'))).toBeNull()
  })

  it('pool play once a game has started', () => {
    const e = wbcEvent(2026, days, null, [pool('2026-03-05', 'TPE', 'AUS')], new Date('2026-03-06T12:00:00Z'))!
    expect(e.stage).toBe('live')
    expect(e.stageLabel).toBe('Pool play')
    expect(e.level).toBe('top')
  })
})
