import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getLeague } from '@shared/leagues'
import { formFields, parseSchedule, parseScheduleMonth, parseScoreboard, parseStandings, parseTeamStats } from '../../core/providers/kbo/parse'
import { applyScoreboard, kboPlayerName, kboStage, kboStatLine, parseKboInnings, scheduleStatus, scoreboardStatus, seoulInstant } from '../../core/providers/kbo/provider'
import { kboCode, kboTeam } from '../../core/providers/kbo/teams'
import type { Game } from '@shared/types'

const html = (name: string) => readFileSync(join(__dirname, '../fixtures/kbo', `${name}.html`), 'utf8')

describe('KBO schedule (eng.koreabaseball.com)', () => {
  it('reads a month: dates spanning rows, visitors first, scores, venue', () => {
    const games = parseSchedule(html('schedule-2026-06'))
    expect(parseScheduleMonth(html('schedule-2026-06'))).toEqual([2026, 6])
    expect(games.length).toBeGreaterThan(100)
    expect(games[0]).toMatchObject({ date: '2026-06-02', type: 'REGULAR', time: '18:30', away: 'HANWHA', home: 'DOOSAN', awayRuns: 3, homeRuns: 5, venue: 'JAMSIL', note: null })
    expect(new Set(games.map((g) => g.date.slice(0, 7)))).toEqual(new Set(['2026-06']))
  })

  it('reads the postseason rounds and postponed games', () => {
    const oct = parseSchedule(html('schedule-2026-10'))
    const types = new Set(oct.map((g) => kboStage(g.type).stage).filter(Boolean))
    expect(types).toEqual(new Set(['Wild Card', 'Semi-playoff', 'Playoff']))
    const postponed = oct.find((g) => g.note === 'POSTPONED')!
    expect(postponed.awayRuns).toBeNull()
    expect(scheduleStatus(postponed, '2026-12-14')).toEqual({ status: 'postponed', detail: 'Postponed' })
    const nov = parseSchedule(html('schedule-2026-11'))
    expect(nov.every((g) => kboStage(g.type).stage === 'Korean Series' || kboStage(g.type).stage === 'Playoff')).toBe(true)
    expect(kboStage('Korean Series game3')).toEqual({ gameType: 'postseason', stage: 'Korean Series', game: 3 })
    expect(kboStage('EXHIBITION').gameType).toBe('spring')
  })

  it('keeps the ASP.NET form for the next postback', () => {
    expect(Object.keys(formFields(html('schedule-2026-06')))).toContain('__VIEWSTATE')
  })
})

describe('KBO scoreboard', () => {
  const board = parseScoreboard(html('scoreboard-2026-06-10'))
  it('reads the line score, R-H-E-B and the decisions', () => {
    expect(board).toHaveLength(5)
    expect(board[0]).toMatchObject({ away: 'SSG', home: 'LG', awayRuns: 6, homeRuns: 8, state: 'FINAL', venue: 'JAMSIL', time: '18:30', winner: 'KIM Young Woo', save: 'SON Ju Young', loser: 'LEE Ro Un' })
    expect(board[0]!.innings.away).toEqual([2, 0, 0, 1, 2, 0, 1, 0, 0])
    // The home side did not bat in the 9th.
    expect(board[0]!.innings.home).toEqual([1, 1, 0, 0, 4, 1, 1, 0, null])
    expect(board[0]!.totals).toEqual({ away: { r: 6, h: 13, e: 0, b: 6 }, home: { r: 8, h: 10, e: 0, b: 5 } })
  })

  it('lays the scoreboard over the schedule', () => {
    const base = {
      id: 'kbo-20260610-sk-lg-1',
      league: 'kbo',
      gameType: 'regular',
      startTime: seoulInstant('2026-06-10', '18:30').iso,
      startTimeTbd: false,
      officialDate: '2026-06-10',
      status: 'scheduled',
      statusDetail: 'Scheduled',
      away: { team: kboTeam('kbo', 'SK', 2026), score: null },
      home: { team: kboTeam('kbo', 'LG', 2026), score: null },
      scheduledInnings: 9
    } as Game
    const g = applyScoreboard(base, board[0]!)
    expect(g.status).toBe('final')
    expect([g.away.score, g.home.score, g.home.isWinner]).toEqual([6, 8, true])
    expect(g.decisions?.winner?.name).toBe('Young Woo Kim')
    expect(g.linescore?.innings).toHaveLength(9)
    expect(seoulInstant('2026-06-10', '18:30').iso).toBe('2026-06-10T09:30:00.000Z')
  })

  it('maps the states', () => {
    expect(scoreboardStatus('FINAL').status).toBe('final')
    expect(scoreboardStatus('18:30').status).toBe('scheduled')
    expect(scoreboardStatus('CANCELED')).toEqual({ status: 'postponed', detail: 'Cancelled' })
    expect(scoreboardStatus('TOP 5')).toEqual({ status: 'live', detail: 'Top 5' })
  })
})

describe('KBO standings and stats', () => {
  it('reads the standings: after the postseason the champion ranks first', () => {
    const rows = parseStandings(html('standings-2015'))
    expect(rows).toHaveLength(10)
    expect(rows[0]).toMatchObject({ rank: 1, team: 'DOOSAN', wins: 79, losses: 65, ties: 0, home: '41-31', away: '38-34' })
    expect(rows.find((r) => r.team === 'NEXEN')).toBeTruthy()
    expect(kboCode('NEXEN')).toBe('WO')
    expect(kboTeam('kbo', 'WO', 2015).name).toBe('Nexen Heroes')
    expect(kboTeam('kbo', 'SK', 2020).name).toBe('SK Wyverns')
    expect(kboTeam('kbo', 'SK', 2026).name).toBe('SSG Landers')
  })

  it('reads the team stat pages and joins the two column sets', () => {
    const p1 = parseTeamStats(html('BattingByTeams-HT'))
    const p2 = parseTeamStats(html('BattingByTeams02-HT'))
    expect(p1).toHaveLength(20)
    const p1b = parseTeamStats(html('BattingByTeams-HT-p2'))
    expect(p1b.length).toBeGreaterThan(0)
    expect(p1b.every((l) => l.team === 'KIA' && !p1.some((x) => x.pcode === l.pcode))).toBe(true)
    const castro = { ...p1.find((l) => l.name === 'CASTRO Harold')!.cells, ...p2.find((l) => l.name === 'CASTRO Harold')!.cells }
    const s = kboStatLine('hitting', castro)
    expect(s).toMatchObject({ g: 99, pa: 431, ab: 401, h: 131, hr: 21, bb: 20, hbp: 6, so: 63, sf: 4 })
    expect(s.avg).toBeCloseTo(0.327, 3)
    expect(kboPlayerName('CASTRO Harold')).toBe('Harold Castro')
    expect(kboPlayerName('KIM Do Yeong')).toBe('Do Yeong Kim')
    const pitch = parseTeamStats(html('PitchingByTeams-HT'))
    expect(pitch.length).toBeGreaterThan(0)
    expect(parseKboInnings('61 2/3')).toBeCloseTo(61 + 2 / 3, 5)
    expect(parseKboInnings('2/3')).toBeCloseTo(2 / 3, 5)
  })

  it('stays listed as Soon', () => {
    // On "Soon" in the app (owner's decision, 2026-12-18); the adapter is kept.
    expect(getLeague('kbo')!.available).toBe(false)
  })
})

describe('WBSC stages (Great Britain, Colombia)', () => {
  it('spells out round codes, drops game numbers, fills unnamed games', async () => {
    const { resolveStages, stageOf, isPlayoffStage } = await import('../../core/providers/wbsc/mappers')
    const g = (id: number, code: string, utc: string) => ({ id, gamecode: code, utc }) as never
    const raw = resolveStages([g(1, 'NBL', '2025-06-01T12:00:00Z'), g(2, '', '2025-06-08T12:00:00Z'), g(3, 'NBL', '2025-08-01T12:00:00Z'), g(4, '', '2025-09-10T12:00:00Z'), g(5, '76', '2025-09-11T12:00:00Z')])
    expect(raw.map((x) => stageOf(x))).toEqual(['NBL', 'NBL', 'NBL', 'Play-offs', 'Play-offs'])
    expect(stageOf(g(6, 'SF1G2', '2026-09-01T12:00:00Z'))).toBe('Semi-finals')
    expect(stageOf(g(7, 'CG1', '2026-09-01T12:00:00Z'))).toBe('Final')
    expect(isPlayoffStage('NBL - 3rd place')).toBe(true)
  })
})
