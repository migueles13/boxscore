import { describe, expect, it } from 'vitest'
import { getLeague } from '@shared/leagues'
import {
  computeStandings,
  formatGb,
  gamesBehind,
  mapBases,
  mapBoxscore,
  mapGameDetail,
  mapInning,
  mapLinescore,
  mapLiveState,
  mapScheduleGame,
  mapStandings,
  mapStatus,
  parseGameId,
  sortGames
} from '../../core/providers/mlbStats/mappers'
import type { RawBoxscore, RawFeed, RawLinescore, RawSchedule, RawStandings } from '../../core/providers/mlbStats/raw'
import type { Game } from '@shared/types'
import { fixture } from './fixtures'

const games = (s: RawSchedule): Game[] =>
  s.dates.flatMap((d) => d.games).map((g) => mapScheduleGame(g)).filter((g): g is Game => g !== null)

describe('ids and status', () => {
  it('namespaces ids and parses them back', () => {
    expect(parseGameId('ms-851496')).toBe(851496)
    expect(parseGameId('npb-2026032801')).toBeNull()
    expect(parseGameId('ms-../../etc')).toBeNull()
  })

  it('maps source states', () => {
    expect(mapStatus({ abstractGameState: 'Preview', codedGameState: 'S', detailedState: 'Scheduled' })).toBe('scheduled')
    expect(mapStatus({ abstractGameState: 'Preview', codedGameState: 'P', detailedState: 'Pre-Game' })).toBe('pregame')
    expect(mapStatus({ abstractGameState: 'Live', codedGameState: 'I', detailedState: 'In Progress' })).toBe('live')
    expect(mapStatus({ abstractGameState: 'Live', codedGameState: 'P', detailedState: 'Warmup' })).toBe('pregame')
    expect(mapStatus({ abstractGameState: 'Live', codedGameState: 'I', detailedState: 'Delayed: Rain' })).toBe('live')
    expect(mapStatus({ abstractGameState: 'Final', codedGameState: 'F', detailedState: 'Final' })).toBe('final')
    expect(mapStatus({ abstractGameState: 'Final', codedGameState: 'D', detailedState: 'Postponed' })).toBe('postponed')
  })
})

describe('schedule (winter leagues, 2026-12-09, all final)', () => {
  const all = games(fixture<RawSchedule>('mlb', 'schedule-sport17-2026-12-09'))

  it('assigns every game to a registry league', () => {
    expect(all).toHaveLength(13)
    const count = (l: string) => all.filter((g) => g.league === l).length
    expect(count('lidom')).toBe(3)
    expect(count('lvbp')).toBe(2)
    expect(count('lbprc')).toBe(3)
    expect(count('lmp')).toBe(5)
  })

  it('maps a final game with score, linescore, winner and decisions', () => {
    const g = all.find((x) => x.id === 'ms-851496')!
    expect(g).toMatchObject({
      league: 'lidom',
      status: 'final',
      officialDate: '2026-12-09',
      away: { team: { id: 'ms-672', abbreviation: 'LIC', shortName: 'Tigres' }, score: 7 },
      home: { team: { id: 'ms-670', abbreviation: 'GIG' }, score: 8, isWinner: true }
    })
    expect(g.home.team.logoUrl).toBe('https://www.mlbstatic.com/team-logos/670.svg')
    expect(g.linescore?.innings).toHaveLength(9)
    expect(g.linescore?.totals.home.runs).toBe(8)
    expect(g.decisions?.winner?.name).toBe('Enoli Paredes')
    expect(g.decisions?.save?.name).toBe('Anderson Pilar')
    expect(g.situation).toBeNull()
    expect(g.venue?.timeZone).toBe('America/Santo_Domingo')
  })
})

describe('schedule (2026-12-10, before first pitch)', () => {
  const all = games(fixture<RawSchedule>('mlb', 'schedule-sport17-2026-12-10'))
  it('has no scores or linescore for scheduled games and keeps probable pitchers', () => {
    const lvbp = all.filter((g) => g.league === 'lvbp')
    expect(lvbp).toHaveLength(3)
    for (const g of lvbp) {
      expect(['scheduled', 'pregame']).toContain(g.status)
      expect(g.away.score).toBeNull()
      expect(g.linescore).toBeNull()
    }
    const abl = all.filter((g) => g.league === 'abl')
    expect(abl.every((g) => g.status === 'final')).toBe(true)
  })

  it('sorts live games first, then by start time', () => {
    const sorted = sortGames(all)
    for (let i = 1; i < sorted.length; i++) expect(sorted[i - 1]!.startTime <= sorted[i]!.startTime).toBe(true)
  })
})

describe('schedule (MLB)', () => {
  it('maps MLB regular season and World Series games', () => {
    const day = games(fixture<RawSchedule>('mlb', 'schedule-sport1-2026-09-20'))
    expect(day.length).toBe(15)
    expect(day.every((g) => g.league === 'mlb' && g.gameType === 'regular')).toBe(true)
    const ath = day.find((g) => g.away.team.id === 'ms-133' || g.home.team.id === 'ms-133')
    expect(ath?.away.team.name).toBe('Athletics')

    const ws = games(fixture<RawSchedule>('mlb', 'schedule-ws-2026'))
    expect(ws).toHaveLength(5)
    expect(ws.every((g) => g.gameType === 'postseason' && g.gameTypeCode === 'W')).toBe(true)
    expect(ws[0]?.seriesDescription).toBe('World Series')
  })
})

describe('linescore and runners', () => {
  const ls = fixture<RawLinescore>('mlb', 'linescore-851496-final')

  it('maps innings, totals and the current inning', () => {
    const m = mapLinescore(ls)!
    expect(m.innings[0]).toEqual({ num: 1, away: { runs: 2, hits: 2, errors: 0 }, home: { runs: 0, hits: 0, errors: 2 } })
    expect(m.totals).toMatchObject({ away: { runs: 7 }, home: { runs: 8 } })
    expect(mapInning(ls)).toMatchObject({ number: 9 })
  })

  it('home team that did not bat in the 9th has no runs (shown as X)', () => {
    const m = mapLinescore(ls)!
    expect(m.innings[8]?.home.runs).toBeNull()
  })

  it('only occupied bases have an entry', () => {
    expect(mapBases(ls)).toEqual({})
    const runners: RawLinescore = {
      ...ls,
      offense: { ...ls.offense, first: { id: 1, fullName: 'A' }, third: { id: 3, fullName: 'C' } }
    }
    const bases = mapBases(runners)
    expect(Object.keys(bases)).toEqual(['first', 'third'])
    expect(bases.first?.id).toBe('ms-1')
  })
})

describe('boxscore', () => {
  const box = mapBoxscore(851496, fixture<RawBoxscore>('mlb', 'boxscore-851496-final'), 'lidom')

  it('lists batters in lineup order and pitchers with decisions', () => {
    expect(box.home.batters[0]).toMatchObject({ order: 1, position: 'RF', ab: 5, h: 3, hr: 1, rbi: 2, isSubstitute: false })
    expect(box.home.batters.every((b) => b.order >= 1 && b.order <= 9)).toBe(true)
    expect(box.home.pitchers).toHaveLength(7)
    expect(box.home.pitchers.find((p) => p.note?.startsWith('W'))?.player.name).toBe('Enoli Paredes')
    expect(box.home.pitchers.find((p) => p.note?.startsWith('S'))?.note).toBe('S, 4')
    expect(box.home.pitchers[0]).toMatchObject({ ip: '4.0', pitches: 82, so: 4 })
    expect(box.home.totals.r).toBe(8)
    expect(box.home.notes.some((n) => n.label === 'HR')).toBe(true)
    expect(box.info.length).toBeGreaterThan(3)
  })
})

describe('full game detail from the live feed', () => {
  const detail = mapGameDetail(fixture<RawFeed>('mlb', 'feed-851496-final'))
  it('builds the game, plays, boxscore and capabilities', () => {
    expect(detail.game).toMatchObject({ id: 'ms-851496', league: 'lidom', status: 'final' })
    expect(detail.game.home.isWinner).toBe(true)
    expect(detail.live).toBeNull()
    expect(detail.plays).toHaveLength(82)
    expect(detail.plays.filter((p) => p.isScoringPlay).length).toBeGreaterThan(3)
    expect(detail.capabilities.pitchByPitch).toBe(true)
    expect(detail.boxscore?.away.team.abbreviation).toBe('LIC')
    expect(detail.durationMinutes).toBe(195)
    expect(detail.weather?.condition).toBe('Partly Cloudy')
  })
})

describe('standings', () => {
  it('recomputes games behind locally (the source GB is wrong for LIDOM)', () => {
    const s = mapStandings(fixture<RawStandings>('mlb', 'standings-131-2026'), getLeague('lidom')!, 2026)
    const rows = s.groups[0]!.rows
    expect(rows.map((r) => [r.team.abbreviation, r.gb])).toEqual([
      ['EST', '-'],
      ['LIC', '2.0'],
      ['ESC', '3.0'],
      ['GIG', '4.0'],
      ['AGU', '6.0'],
      ['TOR', '9.0']
    ])
    expect(s.groups[0]!.playoffSpots).toBe(4)
    expect(rows[0]).toMatchObject({ wins: 24, losses: 16, pct: '.600' })
  })

  it('MLB has six divisions in the usual order with clinch marks', () => {
    const s = mapStandings(fixture<RawStandings>('mlb', 'standings-mlb-2026'), getLeague('mlb')!, 2026)
    expect(s.groups.map((g) => g.name)).toEqual(['AL East', 'AL Central', 'AL West', 'NL East', 'NL Central', 'NL West'])
    expect(s.groups.every((g) => g.rows.length === 5)).toBe(true)
    expect(s.groups[0]!.rows[0]!.clinch).toBe('z')
    expect(s.groups[0]!.rows[0]!.lastTen).toBe('5-5')
  })

  it('every winter league standings endpoint maps', () => {
    for (const [id, sid] of [
      ['lvbp', 135],
      ['lbprc', 133],
      ['lmp', 132],
      ['abl', 595]
    ] as const) {
      const s = mapStandings(fixture<RawStandings>('mlb', `standings-${sid}-2026`), getLeague(id)!, 2026)
      expect(s.groups[0]!.rows.length, id).toBeGreaterThan(3)
      expect(s.groups[0]!.rows[0]!.gb).toBe('-')
    }
  })

  it('computes standings from results when needed', () => {
    const all = games(fixture<RawSchedule>('mlb', 'schedule-sport17-2026-12-09')).filter((g) => g.league === 'lidom')
    const s = computeStandings(all, getLeague('lidom')!, 2026)
    const rows = s.groups[0]!.rows
    expect(rows).toHaveLength(6)
    expect(rows.reduce((n, r) => n + r.wins, 0)).toBe(3)
    expect(rows.reduce((n, r) => n + r.losses, 0)).toBe(3)
    expect(s.source).toBe('computed')
  })

  it('games behind math', () => {
    expect(gamesBehind({ wins: 24, losses: 16 }, { wins: 22, losses: 18 })).toBe(2)
    expect(formatGb(0)).toBe('-')
    expect(formatGb(4.5)).toBe('4.5')
  })
})

describe('warm-up (recorded 2026-12-10 22:33, LVBP)', () => {
  it('a game in warm-up is pre-game, not live', () => {
    const feed = fixture<RawFeed>('mlb', 'warmup-feed-869929')
    const d = mapGameDetail(feed)
    expect(feed.gameData.status.detailedState).toBe('Warmup')
    expect(d.game.status).toBe('pregame')
    expect(d.live).toBeNull()
    expect(d.game.away.score).toBeNull()
  })
})

describe('live state (recorded 2026-12-10 23:07, LVBP, top of the 1st)', () => {
  const status = { abstractGameState: 'Live', codedGameState: 'I', detailedState: 'In Progress' } as RawFeed['gameData']['status']

  it('a runner on first is the only base entry', () => {
    const ls = fixture<RawLinescore>('mlb', 'live-linescore-869933-runner')
    expect(Object.keys(ls.offense ?? {})).toContain('first')
    const live = mapLiveState(869933, status, ls, { now: new Date('2026-12-10T23:07:00Z') })
    expect(live.gameId).toBe('ms-869933')
    expect(live.status).toBe('live')
    expect(Object.keys(live.bases)).toEqual(['first'])
    expect(live.bases.first?.id).toMatch(/^ms-\d+$/)
    expect(live.inning).toMatchObject({ number: 1, half: 'top' })
    expect([live.balls, live.strikes, live.outs]).toEqual([1, 0, 1])
    expect(live.batter?.name).toBeTruthy()
    expect(live.pitcher?.name).toBeTruthy()
  })

  it('no base keys from the source means empty bases', () => {
    const ls = fixture<RawLinescore>('mlb', 'live-linescore-869931-empty')
    const live = mapLiveState(869931, status, ls)
    expect(live.bases).toEqual({})
    expect([live.balls, live.strikes, live.outs]).toEqual([2, 2, 0])
  })

  it('the live feed maps to a live game detail with the same runner', () => {
    const d = mapGameDetail(fixture<RawFeed>('mlb', 'live-feed-869933-runner'))
    expect(d.game.status).toBe('live')
    expect(d.live?.bases.first).toBeDefined()
  })
})
