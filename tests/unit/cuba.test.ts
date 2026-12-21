import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseGamePage, parseSeasonList, parseStageGames, parseStages, parseStandings, parseStatList, spanishDate } from '../../core/providers/cuba/parse'
import { cubaStatLine, groupName, havanaInstant, mapBoxscore, mapLinescore, statusOf } from '../../core/providers/cuba/provider'
import { getLeague, seasonLabel } from '@shared/leagues'
import type { Game } from '@shared/types'

const fx = (n: string) => readFileSync(`tests/fixtures/cuba/${n}.html`, 'utf8')

describe('beisbolencuba.com (Cuba)', () => {
  it('lists Serie Nacional seasons by their first year', () => {
    const list = parseSeasonList(fx('series'))
    expect(list[0]).toEqual({ season: 2026, slug: 'serie-nacional-beisbol-2026-2027', span: true })
    expect(list.find((s) => s.season === 2024)).toMatchObject({ span: false })
    expect(list.at(-1)!.season).toBe(2009)
    expect(list.some((s) => s.slug.includes('elite'))).toBe(false)
    const cuba = getLeague('cuba')!
    expect([seasonLabel(cuba, 2026), seasonLabel(cuba, 2024)]).toEqual(['2026–27', '2024'])
  })

  it('orders the stages of a season', () => {
    expect(parseStages(fx('sn27'), 'serie-nacional-beisbol-2026-2027').map((s) => `${s.slug}:${s.kind}`)).toEqual([
      'clasificatoria:regular',
      'repechajes:knockout',
      'semifinales:knockout',
      'finales:knockout',
      'gran-final:knockout'
    ])
    expect(parseStages(fx('sn24'), 'serie-nacional-beisbol-2024').map((s) => s.name)).toEqual(['Regular season', 'Quarterfinals', 'Semifinals', 'Final'])
  })

  it('reads the calendar of a stage, away team first', () => {
    const games = parseStageGames(fx('clas'))
    expect(games).toHaveLength(345)
    expect(games[0]).toMatchObject({ gid: 16649, date: '2026-10-04', state: 'Final', number: 1, away: { slug: 'isla-de-la-juventud', abbreviation: 'IJV', runs: 2 }, home: { slug: 'artemisa', runs: 9 } })
    const waiting = games.find((g) => g.state === 'Esperando')!
    expect(statusOf(waiting, '2026-12-13')).toBe('postponed')
    expect(statusOf(waiting, waiting.date)).toBe('scheduled')
    expect(spanishDate('17 de octubre de 2026')).toBe('2026-10-17')
  })

  it('reads a game page: linescore, box and decisions', () => {
    const page = parseGamePage(fx('game'))
    expect(page.time).toBe('1:30 PM')
    expect(page.totals).toEqual({ away: { r: 2, h: 8, e: 1 }, home: { r: 9, h: 14, e: 3 } })
    expect(page.innings.home.at(-1)).toBeNull()
    expect(page.batters.away[0]).toMatchObject({ shortName: 'Osmel Lara', position: 'DH', ab: 4, r: 1, h: 1 })
    expect(page.batters.away.find((b) => b.shortName === 'Frank David González')).toMatchObject({ position: 'LF-1B', hr: 1 })
    expect(page.pitchers.home.map((p) => p.ip)).toEqual(['6.0', '3.0'])
    expect(page.decisions).toEqual({ winner: 'Yunieski García Viera', loser: 'Angel Reynaldo Herrera Escalona', save: 'Israel Sánchez Cuesta' })
    expect(mapLinescore(page)!.innings).toHaveLength(9)
    const team = (id: string) => ({ id, league: 'cuba', name: id, shortName: id, abbreviation: id })
    const box = mapBoxscore('cuba-2026-16649', { away: { team: team('a') }, home: { team: team('h') } } as unknown as Game, page)
    expect(box.home.pitchers.map((p) => p.note)).toEqual(['W', 'S'])
    expect(box.away.totals).toMatchObject({ ab: 35, h: 8, r: 2 })
  })

  it('Cuban local time to UTC (daylight time until November)', () => {
    expect(havanaInstant('2026-10-04', '1:30 PM')).toEqual({ iso: '2026-10-04T17:30:00.000Z', tbd: false })
    expect(havanaInstant('2026-12-07', '1:30 PM').iso).toBe('2026-12-07T18:30:00.000Z')
    expect(havanaInstant('2026-12-07').tbd).toBe(true)
  })

  it('reads the standings, one table per group', () => {
    const groups = parseStandings(fx('pos'))
    expect(groups.map((g) => g.name)).toEqual(['Grupo Occidental', 'Grupo Oriental'])
    expect(groups[0]!.rows).toHaveLength(8)
    expect(groups[0]!.rows[0]).toMatchObject({ slug: 'pinar-del-rio', wins: 32, losses: 12, streak: 'W2', home: '16-6', runsScored: 285, runsAllowed: 206 })
    expect(groupName('Grupo Occidental', 'x')).toBe('Western Group')
    expect(groupName(null, 'Serie Nacional')).toBe('Serie Nacional')
  })

  it('reads team stat lists as Diamond stat lines', () => {
    const hitting = parseStatList(fx('team_hits_hol'))
    expect(hitting).toHaveLength(21)
    const s = cubaStatLine('hitting', hitting[0]!.cells)
    expect(s).toMatchObject({ ab: 216, h: 82, rbi: 28, sb: 9, hbp: 5, pa: 230 })
    expect(s.avg).toBeCloseTo(0.38, 3)
    const pitching = parseStatList(fx('team_ip_hol'))
    expect(pitching).toHaveLength(17)
    const p = cubaStatLine('pitching', pitching[0]!.cells)
    expect(p).toMatchObject({ g: 11, gs: 11, w: 5, l: 1, ip: 49, er: 33 })
    expect(p.era).toBeCloseTo(6.06, 2)
  })
})
