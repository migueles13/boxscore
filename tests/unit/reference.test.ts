import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatStat } from '../../shared/stats'
import type { PlayerCareer } from '../../shared/types'
import { bbrefUrl, hallOfFame, mapCareer, mapPlayerPage, mapRecordBoards, mergeCareers } from '../../core/providers/mlbStats/players'
import { careerTeams, heightCm, kg, mainTeam } from '../../shared/playerTeams'
import type { RawLeaders, RawPeople, RawStats } from '../../core/providers/mlbStats/raw'
import { parseNpbPlayerPage } from '../../core/providers/npb/parse'
import { npbCareer, npbNameKey } from '../../core/providers/npb/stats'
import { playerClub } from '../../core/providers/npb/teams'
import { PlayerRegister, csvCells, parseRegister, registerSearchEntry, type RegisterEntry, type RegisterStore } from '../../core/players/register'
import { LeagueAverages, needsPitchers, seasonAverages, withPlus } from '../../core/players/leagueAverages'
import { feetInches, mapNpbPlayerPage, parseNpbPlayerId } from '../../core/players/service'
import { fixture } from './fixtures'

const npb = (n: string) => readFileSync(`tests/fixtures/npb/${n}.html`, 'utf8')
const csv = readFileSync('tests/fixtures/register/people-sample.csv', 'utf8')

function memoryStore(): RegisterStore & { rows: RegisterEntry[] } {
  const meta = new Map<string, string>()
  const s = {
    rows: [] as RegisterEntry[],
    replace: (e: RegisterEntry[]) => void (s.rows = [...e]),
    byNpb: (id: string) => s.rows.find((r) => r.npb === id) ?? null,
    byMlbam: (id: number) => s.rows.find((r) => r.mlbam === id) ?? null,
    count: () => s.rows.length,
    getMeta: (k: string) => meta.get(k) ?? null,
    setMeta: (k: string, v: string) => void meta.set(k, v)
  }
  return s
}

describe('Chadwick register', () => {
  it('splits CSV lines with quotes', () => {
    expect(csvCells('a,"b, c",,"d ""e"""')).toEqual(['a', 'b, c', '', 'd "e"'])
  })

  it('keeps only people with an NPB id and a name', () => {
    const rows = parseRegister(csv)
    expect(rows.map((r) => r.npb).sort()).toEqual(['01305137', '31935117', '51155155', '61965110'])
    const ohtani = rows.find((r) => r.npb === '01305137')!
    expect(ohtani).toMatchObject({ mlbam: 660271, bbref: 'ohtansh01', wikidata: 'Q4391858', first: 'Shohei', last: 'Ohtani', birth: '1994-07-05', playedFirst: 2013 })
    const kobayashi = rows.find((r) => r.npb === '31935117')!
    // An MLBAM id without an MLB career (WBC): his page stays the NPB one.
    expect(kobayashi.mlbFirst).toBeUndefined()
    expect(ohtani.mlbFirst).toBe(2018)
    expect(registerSearchEntry(kobayashi, 2026)).toMatchObject({ id: 'npb-p31935117', league: 'npb', active: false })
    expect(registerSearchEntry(ohtani, 2026).id).toBe('ms-660271')
  })

  it('reads the 16 files once a month and indexes the NPB-only players', async () => {
    const store = memoryStore()
    const indexed: string[] = []
    const urls: string[] = []
    const reg = new PlayerRegister(
      store,
      { upsert: (p) => indexed.push(...p.map((x) => x.id)) },
      async (url) => {
        urls.push(url)
        // The sample many times over: past the "too few rows" guard.
        const body = url.endsWith('people-0.csv') ? csv + csv.split('\n').slice(1).join('\n').repeat(1) : csv
        return new Response(url.endsWith('people-0.csv') ? body : 'key_person,key_npb,name_first,name_last\n' + Array.from({ length: 80 }, (_, i) => `x${i},${9000000 + i},A,B${i}`).join('\n'))
      },
      () => new Date('2026-12-12T00:00:00Z'),
      async () => {}
    )
    await reg.refreshIfStale()
    expect(urls).toHaveLength(16)
    expect(store.count()).toBeGreaterThan(1000)
    expect(reg.byMlbam(660271)?.npb).toBe('01305137')
    expect(indexed).toContain('npb-p31935117')
    expect(indexed).not.toContain('ms-660271')
    await reg.refreshIfStale()
    expect(urls).toHaveLength(16)
  })

  it('keeps the old copy when a file fails', async () => {
    const store = memoryStore()
    store.replace([{ npb: '1', first: 'A', last: 'B' }])
    const reg = new PlayerRegister(store, null, async () => new Response('', { status: 503 }), () => new Date(), async () => {})
    await reg.refresh()
    expect(store.count()).toBe(1)
  })
})

describe('npb.jp player pages', () => {
  it('reads the English page of an active player', () => {
    const p = parseNpbPlayerPage(npb('player-en-51155155'))!
    expect(p).toMatchObject({ lang: 'en', name: 'Akahoshi, Yuji', club: 'Yomiuri Giants', position: 'Pitcher', bats: 'R', throws: 'R', heightCm: 175, weightKg: 82, born: '1999-07-02' })
    expect(p.pitching[0]).toMatchObject({ year: 2022, club: 'Yomiuri' })
    expect(p.pitching[0]!.cells).toMatchObject({ G: '31', W: '5', IP: '78', ERA: '4.04' })
  })

  it('reads rows without the registerStats class (some pages)', () => {
    const p = parseNpbPlayerPage(npb('player-en-01705130'))!
    expect(p.name).toBe('Kurihara, Ryoya')
    expect(p.batting.length).toBeGreaterThan(5)
    expect(p.batting[0]).toMatchObject({ year: 2017 })
    expect(p.batting.every((r) => Number.isInteger(r.year))).toBe(true)
  })

  it('reads the Japanese page for numbers only', () => {
    const p = parseNpbPlayerPage(npb('player-ja-01305137'))!
    expect(p.lang).toBe('ja')
    expect(p.name).toBeUndefined()
    expect(p).toMatchObject({ throws: 'R', bats: 'L', heightCm: 193, born: '1994-07-05' })
    expect(p.pitching.map((r) => r.year)).toEqual([2013, 2014, 2015, 2016, 2017])
    expect(p.pitching[0]!.cells).toMatchObject({ IP: '61.2', SO: '46', ERA: '4.23' })
    expect(p.batting[0]!.cells).toMatchObject({ G: '77', HR: '3', AVG: '.238' })
  })

  it('maps clubs of every era, never to Japanese text', () => {
    expect(playerClub('北海道日本ハム', 2013)).toEqual({ key: 'f', name: 'Hokkaido Nippon-Ham Fighters' })
    expect(playerClub('南海', 1970)).toEqual({ key: 'h', name: 'Nankai Hawks' })
    expect(playerClub('近鉄', 1990)?.key).toBeNull()
    expect(playerClub('オリックス', 1995)?.name).toBe('Orix BlueWave')
    expect(playerClub('Yomiuri', 2024)?.name).toBe('Yomiuri Giants')
    expect(playerClub('知らない', 2000)).toBeNull()
    expect(playerClub('中 日', 2005)?.key).toBe('d')
    expect(playerClub('巨\u3000人', 1990)?.name).toBe('Yomiuri Giants')
    const retired = npbCareer('pitching', parseNpbPlayerPage(npb('player-ja-31935117'))!.pitching)
    expect(retired.rows.every((r) => r.team?.name === 'Chunichi Dragons')).toBe(true)
    const career = npbCareer('pitching', parseNpbPlayerPage(npb('player-ja-01305137'))!.pitching)
    expect(career.rows[0]).toMatchObject({ level: 'NPB', league: 'npb', team: { id: 'npb-f', name: 'Hokkaido Nippon-Ham Fighters' } })
    expect(career.rows[0]!.stats.ip).toBeCloseTo(61 + 2 / 3)
    expect(career.totals[0]).toMatchObject({ label: 'NPB', seasons: 5 })
    expect(career.totals[0]!.stats.w).toBe(42)
  })

  it('names retired players from the register, or not at all', () => {
    const page = parseNpbPlayerPage(npb('player-ja-31935117'))!
    const entry = parseRegister(csv).find((r) => r.npb === '31935117')!
    const mapped = mapNpbPlayerPage('31935117', page, entry, new Date('2026-12-12'))!
    expect(mapped).toMatchObject({ id: 'npb-p31935117', name: `${entry.first} ${entry.last}`, active: false })
    expect(mapped.links.map((l) => l.label)).toEqual(['NPB.jp', 'Baseball-Reference'])
    expect(JSON.stringify(mapped)).not.toMatch(/[぀-ヿ一-鿿]/)
    expect(mapNpbPlayerPage('31935117', page, null, new Date())).toBeNull()
  })

  it('reads ids, heights and names', () => {
    expect(parseNpbPlayerId('npb-p01305137')).toBe('01305137')
    expect(parseNpbPlayerId('ms-1')).toBeNull()
    expect(feetInches(175)).toBe(`5' 9"`)
    expect(npbNameKey('SATO,  Teruaki')).toBe(npbNameKey('Sato, Teruaki'))
  })
})

describe('one career across MLB and NPB', () => {
  it('puts the NPB seasons before the MLB ones', () => {
    const mlb = mapCareer('pitching', fixture<RawStats>('mlb', 'yby-660271-pitching'))
    const all = mergeCareers('pitching', mlb, npbCareer('pitching', parseNpbPlayerPage(npb('player-ja-01305137'))!.pitching))
    expect(all.rows[0]).toMatchObject({ season: 2013, level: 'NPB' })
    expect(all.totals.map((t) => t.label).slice(0, 2)).toEqual(['MLB', 'NPB'])
  })

  it('links Baseball-Reference directly with the lahman id', () => {
    const person = fixture<RawPeople>('mlb', 'person-660271-xref').people[0]!
    expect(bbrefUrl(person)).toBe('https://www.baseball-reference.com/players/o/ohtansh01.shtml')
    expect(bbrefUrl({ fullName: 'Nobody' })).toContain('search.fcgi')
  })
})

describe('OPS+ and ERA+', () => {
  const avg2024 = seasonAverages(fixture<RawStats>('mlb', 'teamstats-hitting-2024'), fixture<RawStats>('mlb', 'teamstats-pitching-2024'))

  it('averages the AL and the NL from the club totals', () => {
    expect([...avg2024.keys()].sort()).toEqual([103, 104])
    expect(avg2024.get(103)!.obp).toBeCloseTo(0.306, 2)
    expect(avg2024.get(104)!.era).toBeGreaterThan(3.5)
  })

  it('takes earned runs from the pitchers when old club totals have none', () => {
    const pitch = fixture<RawStats>('mlb', 'teamstats-pitching-1932')
    expect(needsPitchers(pitch)).toBe(true)
    expect(needsPitchers(fixture<RawStats>('mlb', 'teamstats-pitching-2024'))).toBe(false)
    const avg = seasonAverages(fixture<RawStats>('mlb', 'teamstats-hitting-1932'), pitch, fixture<RawStats>('mlb', 'stats-mlb-1932-pitching-all'))
    expect(avg.get(104)!.era).toBeCloseTo(3.88, 1)
    expect(avg.get(103)!.era).toBeCloseTo(4.48, 1)
  })

  it('adds OPS+ and ERA+ to MLB seasons and the MLB total', () => {
    const career: PlayerCareer = {
      rows: [
        { season: 2024, seasonLabel: '2024', level: 'MLB', leagueName: 'National League', stats: { ab: 636, h: 197, bb: 81, hbp: 6, sf: 5, tb: 411, obp: 0.39, slg: 0.646 } },
        { season: 2024, seasonLabel: '2024', level: 'AAA', stats: { ab: 10, h: 3, tb: 4 } }
      ],
      totals: []
    }
    const out = withPlus('hitting', career, new Map([[2024, avg2024]]))
    expect(out.rows[0]!.stats.opsPlus).toBeGreaterThan(180)
    expect(out.rows[1]!.stats.opsPlus).toBeUndefined()
    expect(out.totals[0]).toMatchObject({ label: 'MLB' })
    expect(out.totals[0]!.stats.opsPlus).toBeCloseTo(out.rows[0]!.stats.opsPlus!, 5)
    expect(formatStat('hitting', 'opsPlus', 189.6)).toBe('190')
    const p = withPlus('pitching', { rows: [{ season: 2024, seasonLabel: '2024', level: 'MLB', leagueName: 'American League', stats: { ip: 100, er: 0 } }], totals: [] }, new Map([[2024, avg2024]]))
    expect(formatStat('pitching', 'eraPlus', p.rows[0]!.stats.eraPlus)).toBe('∞')
  })

  it('fetches each season once', async () => {
    let calls = 0
    const client = {
      teamSeasonStats: async (g: 'hitting' | 'pitching', y: number) => (calls++, fixture<RawStats>('mlb', `teamstats-${g}-${y}`)),
      statsTable: async () => (calls++, fixture<RawStats>('mlb', 'stats-mlb-1932-pitching-all'))
    }
    const la = new LeagueAverages(client as never, () => new Date('2026-12-12'))
    const got = await la.seasons([2024, 1932, 2024])
    expect(got.get(1932)!.get(103)!.era).toBeCloseTo(4.48, 1)
    expect(calls).toBe(5)
    await la.seasons([2024])
    expect(calls).toBe(5)
  })
})

describe('club records', () => {
  it('reads career and single-season leaders', () => {
    const season = mapRecordBoards('hitting', 'season', fixture<RawLeaders>('mlb', 'leaders-133-hitting-statsSingleSeason'))
    const hr = season.find((b) => b.key === 'hr')!
    expect(hr.leaders[0]).toMatchObject({ player: { name: 'Jimmie Foxx' }, value: '58', season: 1932, rank: 1 })
    expect(season.map((b) => b.key)).toEqual(['hr', 'h', 'rbi', 'avg', 'sb'])
    const career = mapRecordBoards('pitching', 'career', fixture<RawLeaders>('mlb', 'leaders-133-pitching-career'))
    expect(career.find((b) => b.key === 'w')!.leaders[0]!.season).toBeUndefined()
    expect(career.every((b) => b.group === 'pitching' && b.leaders.length <= 5)).toBe(true)
  })
})

describe('league records', () => {
  it('reads the all-time leaders of the MLB and of a winter league', () => {
    const mlb = mapRecordBoards('hitting', 'career', fixture<RawLeaders>('mlb', 'leaders-league-1-hitting-career'))
    expect(mlb.find((b) => b.key === 'hr')!.leaders[0]).toMatchObject({ player: { name: 'Barry Bonds' }, value: '762', rank: 1 })
    const lidom = mapRecordBoards('pitching', 'season', fixture<RawLeaders>('mlb', 'leaders-league-131-pitching-statsSingleSeason'))
    expect(lidom.find((b) => b.key === 'so')!.leaders[0]).toMatchObject({ value: '61', season: 2010 })
  })
})

describe('player header', () => {
  const empty = { rows: [], totals: [] }
  it('marks Hall of Famers and drops the current team of a retired player', () => {
    const ruth = fixture<RawPeople>('mlb', 'person-121578-ruth').people[0]!
    expect(hallOfFame(ruth)).toBe(1936)
    const page = mapPlayerPage(ruth, empty, empty, null)
    expect(page.hallOfFame).toBe(1936)
    expect(page.currentTeam).toBeUndefined()
  })

  it('lists the clubs of a career, consecutive seasons joined', () => {
    const row = (season: number, id: string, name: string, level = 'MLB') => ({ season, seasonLabel: String(season), level, team: { id, abbreviation: '', name }, league: 'mlb' as const, stats: {} })
    const hitting = { rows: [row(1914, 'ms-111', 'Red Sox'), row(1915, 'ms-111', 'Red Sox'), row(1914, 'ms-x', 'Providence Grays', 'AAA'), row(1920, 'ms-147', 'Yankees'), row(1934, 'ms-147', 'Yankees'), row(1935, 'ms-144', 'Braves')], totals: [] }
    const teams = careerTeams({ hitting, pitching: { rows: [row(1915, 'ms-111', 'Red Sox')], totals: [] } } as never)
    expect(teams.map((x) => `${x.name} ${x.from}-${x.to}`)).toEqual(['Red Sox 1914-1915', 'Yankees 1920-1920', 'Yankees 1934-1934', 'Braves 1935-1935'])
    expect(mainTeam(teams)!.name).toBe('Red Sox')
    expect([heightCm(`6' 2"`), kg(215)]).toEqual([188, 98])
  })
})

describe('team colours as text', () => {
  it('lightens dark colours on the dark theme and darkens light ones on the light theme', async () => {
    const { contrast, readableOn } = await import('../../shared/colour')
    const athletics = readableOn('#003831', 'dark')
    expect(athletics).not.toBe('#003831')
    expect(contrast(athletics, '#0d0f13')).toBeGreaterThanOrEqual(4.5)
    expect(readableOn('#ffb81c', 'dark')).toBe('#ffb81c')
    expect(contrast(readableOn('#ffd100', 'light'), '#fbfbf9')).toBeGreaterThanOrEqual(4.5)
    expect(readableOn('var(--volt)', 'dark')).toBe('var(--volt)')
  })
})
