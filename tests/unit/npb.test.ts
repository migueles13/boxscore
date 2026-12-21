import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getLeague } from '../../shared/leagues'
import { TtlCache } from '../../core/lib/cache'
import { NpbProvider } from '../../core/providers/npb/provider'
import { franchiseByName, franchiseKey } from '../../core/providers/npb/teams'
import {
  parseBox,
  parseCalendar,
  parseJpSchedule,
  parseJpScore,
  parseRoster,
  parseStandingsRecords,
  parseTeamInfo
} from '../../core/providers/npb/parse'

const f = (n: string) => readFileSync(`tests/fixtures/npb/${n}.html`, 'utf8')

/** npb.jp URL -> recorded page (404 for pages not recorded). */
const PAGES: Record<string, string> = {
  'bis/eng/2026/calendar/index_04.html': 'cal-2026-04',
  'bis/eng/2026/calendar/index_07.html': 'cal-2026-07',
  'bis/eng/2026/calendar/index_09.html': 'cal-2026-09',
  'bis/eng/2026/calendar/index_10.html': 'cal-2026-10',
  'bis/eng/2026/calendar/index_farm_06.html': 'cal-farm-2026-06',
  'bis/eng/2026/calendar/index_farm_10.html': 'cal-farm-2026-10',
  'bis/eng/2026/games/s2026091501976.html': 'box-s2026091501976',
  'bis/eng/2026/games/s2026090201768.html': 'box-s2026090201768',
  'bis/eng/2026/games/s2026102702008.html': 'box-s2026102702008',
  'bis/eng/2010/stats/std_c.html': 'std-2010-c',
  ...Object.fromEntries(['g', 't', 'db', 'c', 's', 'd', 'h', 'f', 'b', 'e', 'l', 'm'].map((c) => [`bis/eng/teams/index_${c}.html`, `team-${c}`])),
  'bis/eng/teams/rst_g.html': 'roster-g',
  'games/2026/schedule_09_detail.html': 'jp-sched-2026-09'
}
const fetcher = async (url: string) => {
  const name = PAGES[url.replace('https://npb.jp/', '')]
  return name && existsSync(`tests/fixtures/npb/${name}.html`) ? { status: 200, text: f(name) } : { status: 404, text: '' }
}
const now = () => new Date('2026-12-11T12:00:00Z')
const npb = () => new NpbProvider(getLeague('npb')!, new TtlCache(), now, fetcher)

describe('npb.jp parsers', () => {
  it('reads month calendars, home team first, with postseason stages', () => {
    const oct = parseCalendar(f('cal-2026-10'))
    expect(oct.find((e) => e.stage === 'CS First Stage')).toMatchObject({ date: '2026-10-10', homeCode: 'G', awayCode: 'DB', homeScore: 1, awayScore: 2 })
    expect(oct.filter((e) => e.stage === 'Nippon Series')).toHaveLength(4)
    const sep = parseCalendar(f('cal-2026-09'))
    expect(sep.find((e) => e.date === '2026-09-15' && e.homeCode === 'S')).toMatchObject({ awayCode: 'C', homeScore: 4, awayScore: 9, page: 's2026091501976' })
    expect(sep.filter((e) => e.calledOff).length).toBeGreaterThan(0)
    // 2010 used other team codes.
    expect(new Set(parseCalendar(f('cal-2010-06')).flatMap((e) => [e.homeCode, e.awayCode]))).toContain('YB')
  })

  it('reads a box score', () => {
    const b = parseBox(f('box-s2026091501976'))
    expect(b).toMatchObject({ awayName: 'Hiroshima Toyo Carp', homeName: 'Tokyo Yakult Swallows', venue: 'Jingu', startTime: '18:00', attendance: 19678, durationMinutes: 197 })
    expect(b.innings.away).toEqual([3, 3, 0, 0, 0, 0, 0, 0, 3])
    expect(b.totals).toEqual({ away: [9, 10, 2], home: [4, 8, 1] })
    expect(b.batters.away[0]).toMatchObject({ name: 'K.Sato', position: 'LF-1B', starter: true, ab: 2, bb: 3 })
    expect(b.pitchers.away[0]).toMatchObject({ name: 'Suzuki', mark: 'W', ip: '5.0', er: 4 })
    expect(b.homeRuns).toHaveLength(3)
    // A 12-inning tie.
    const tie = parseBox(f('box-s2026090201768'))
    expect(tie.innings.home).toHaveLength(12)
    expect(tie.totals?.away[0]).toBe(tie.totals?.home[0])
  })

  it('reads the Japanese schedule and score page (numbers and codes only)', () => {
    expect(parseJpSchedule(f('jp-sched-2026-09')).find((g) => g.date === '2026-09-15' && g.homeCode === 's')).toMatchObject({ awayCode: 'c', time: '18:00', path: '/scores/2026/0915/s-c-24/' })
    const live = parseJpScore(f('jp-score-2026-0915-s-c-24'))
    expect(live.state).toBe('final')
    expect(live.totals).toEqual({ away: [9, 10, 2], home: [4, 8, 1] })
  })

  it('reads team history, roster and old and new standings pages', () => {
    const info = parseTeamInfo(f('team-g'))
    expect(info.names.map((n) => n.name)).toEqual(['Tokyo Kyojin', 'Yomiuri Giants'])
    expect(info.titles.find((t) => /Nippon/.test(t.label))?.count).toBe(22)
    expect(info.titles[0]?.years.startsWith("'36")).toBe(true)
    expect(info.stadium).toBe('Tokyo Dome')
    const roster = parseRoster(f('roster-g'))
    expect(roster.length).toBeGreaterThan(50)
    expect(new Set(roster.map((r) => r.group))).toEqual(new Set(['pitchers', 'catchers', 'infielders', 'outfielders']))
    expect(parseStandingsRecords(f('std-2010-c'), franchiseByName)).toHaveLength(6)
    expect(parseStandingsRecords(f('std-2026-c'), franchiseByName).find((r) => r.key === 't')).toEqual({ key: 't', games: 143, wins: 79, losses: 62, ties: 2 })
    expect(parseStandingsRecords(f('std-2026-2c'), franchiseByName).map((r) => r.key).sort()).toEqual(['d', 'db', 'g', 'l', 'v'])
  })

  it('maps team codes across eras', () => {
    expect(franchiseKey('YB')).toBe('db')
    expect(franchiseKey('Bs')).toBe('b')
    expect(franchiseKey('CL')).toBeNull()
  })
})

describe('NpbProvider', () => {
  it('builds the schedule and the game page from the calendar and box score', async () => {
    const p = npb()
    const day = await p.getSchedule('2026-09-15')
    const g = day.find((x) => x.id === 'npb-20260915-s-c')!
    // Finished days skip the Japanese schedule: the start time comes with the box score.
    expect(g).toMatchObject({ status: 'final', away: { score: 9, isWinner: true }, home: { score: 4 } })
    expect(g.home.team).toMatchObject({ id: 'npb-s', name: 'Tokyo Yakult Swallows', abbreviation: 'YAK' })
    const d = await p.getGameDetail(g.id)
    expect(d.game.startTime).toBe('2026-09-15T09:00:00.000Z')
    expect(d.game.startTimeTbd).toBe(false)
    expect(d.game.venue?.name).toBe('Jingu')
    expect(d.game.decisions?.winner?.name).toBe('Suzuki')
    expect(d.linescore?.innings).toHaveLength(9)
    expect(d.boxscore?.away.batters.find((b) => b.player.name === 'S.Nakamura')?.hr).toBe(1)
    expect(d.boxscore?.hidden).toContain('LOB')
    expect(d.boxscore?.away.pitchers[0]?.note).toBe('W, 2-2')
  })

  it('computes standings with ties and builds the Climax Series / Japan Series bracket', async () => {
    const p = npb()
    const s = await p.getStandings(2026)
    expect(s.groups.map((g) => g.name)).toEqual(['Central League', 'Pacific League'])
    expect(s.groups[0]!.rows.every((r) => r.ties !== undefined)).toBe(true)
    const po = await p.getPlayoffs(2026)
    expect(po?.rounds.map((r) => r.name)).toEqual(['Climax Series · First Stage', 'Climax Series · Final Stage', 'Japan Series'])
    expect(po?.rounds[0]?.series).toHaveLength(2)
    expect(po?.champion?.id).toBe('npb-h')
    // Final Stage: the pennant winners (Tigers, Hawks) start one win up.
    const hawks = po?.rounds[1]?.series.flatMap((x) => x.teams).find((t) => t.team.id === 'npb-h')
    expect(hawks).toMatchObject({ wins: 4, isWinner: true })
    expect(po?.rounds[1]?.series.map((x) => x.name)).toEqual(['Central League · +1 pennant win', 'Pacific League · +1 pennant win'])
  })

  it('builds a team page with roster, titles and history', async () => {
    const page = await npb().getTeamPage('npb-g')
    expect(page.season).toBe(2026)
    expect(page.venue).toBe('Tokyo Dome')
    expect(page.roster?.length).toBeGreaterThan(50)
    const titles = await npb().getTeamTitles('npb-g')
    expect(titles.find((t) => t.label === 'Japan Series titles')?.count).toBe(22)
    expect(page.names?.[0]).toEqual({ since: 1947, name: 'Yomiuri Giants' })
    // The history comes apart (two standings pages per season): this season from the
    // results (with runs), earlier ones from the standings pages.
    expect(page.history).toBeUndefined()
    const history = await npb().getTeamHistory('npb-g')
    expect(history[0]).toMatchObject({ season: 2026 })
    expect(history[0]?.runsScored).toBeGreaterThan(0)
  })

  it('builds the competition history from the club pages', async () => {
    const h = await npb().getLeagueHistory()
    expect(h.columns).toEqual(['Central League', 'Pacific League'])
    expect(h.seasons.at(-1)?.season).toBe(1936)
    const s1985 = h.seasons.find((s) => s.season === 1985)!
    expect(s1985.champion?.id).toBe('npb-t')
    expect(s1985.runnerUp?.name).toMatch(/Lions/)
    const s2026 = h.seasons.find((s) => s.season === 2026)!
    expect(s2026).toMatchObject({ champion: { id: 'npb-h' }, result: '4-0' })
    expect(h.titles[0]).toMatchObject({ team: { id: 'npb-g' }, count: 22 })
  })
})
