import { describe, expect, it } from 'vitest'
import { getLeague } from '@shared/leagues'
import { estimateLeagueStatus, mapLeagueStatus } from '../../core/providers/mlbStats/seasons'
import type { RawLeagues } from '../../core/providers/mlbStats/raw'
import { fixture } from './fixtures'

const winter = fixture<RawLeagues>('mlb', 'league-sport17')
const mlb = fixture<RawLeagues>('mlb', 'league-mlb')
const info = (raw: RawLeagues, id: number) => raw.leagues.find((l) => l.id === id)?.seasonDateInfo

describe('league season status (recorded 2026-12-10)', () => {
  const today = '2026-12-10'

  it('winter leagues are in their regular season', () => {
    for (const [id, sid] of [
      ['lidom', 131],
      ['lvbp', 135],
      ['lmp', 132],
      ['lbprc', 133],
      ['abl', 595]
    ] as const) {
      const s = mapLeagueStatus(getLeague(id)!, info(winter, sid), undefined, today)
      expect(s.phase, id).toBe('regular')
    }
    const lidom = mapLeagueStatus(getLeague('lidom')!, info(winter, 131), undefined, today)
    expect(lidom.regularSeasonEnd).toBe('2026-12-16')
    expect(lidom.postSeasonStart).toBe('2026-12-18')
  })

  it('LIDOM moves to playoffs after the regular season', () => {
    expect(mapLeagueStatus(getLeague('lidom')!, info(winter, 131), undefined, '2026-12-20').phase).toBe('postseason')
  })

  it('MLB is in the off-season and uses next season opening day when known', () => {
    const s = mapLeagueStatus(getLeague('mlb')!, info(mlb, 103), { regularSeasonStartDate: '2027-03-24' }, today)
    expect(s.phase).toBe('offseason')
    expect(s.nextSeasonStart).toBe('2027-03-24')
  })

  it('estimates a winter league across New Year (Colombia)', () => {
    expect(estimateLeagueStatus(getLeague('col')!, '2027-01-10').phase).toBe('regular')
    expect(estimateLeagueStatus(getLeague('col')!, '2026-07-01')).toMatchObject({ phase: 'offseason', nextSeasonStart: '2026-11-01' })
  })

  it('estimates NPB/KBO from the season window', () => {
    expect(estimateLeagueStatus(getLeague('npb')!, today)).toMatchObject({ phase: 'offseason', nextSeasonStart: '2027-03-01', source: 'estimate' })
    expect(estimateLeagueStatus(getLeague('kbo')!, '2026-06-01').phase).toBe('regular')
  })
})
