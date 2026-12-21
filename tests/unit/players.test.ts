import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { deriveRates, formatInnings, formatStat, leaders, LEADER_CATEGORIES, parseInnings, qualifies, sumLines, toCsv } from '../../shared/stats'
import type { ParentOrg, StatRow } from '../../shared/types'
import { hasPlayerStats, getLeague } from '../../shared/leagues'
import { mapCareer, mapGameLog, mapPlayerPage, mapStatLine, mapStatsTable, mergeStatRows } from '../../core/providers/mlbStats/players'
import type { RawPeople, RawStats } from '../../core/providers/mlbStats/raw'
import { parseNpbPlayerStats, parseStatsIndex } from '../../core/providers/npb/parse'
import { npbName, npbStatRows } from '../../core/providers/npb/stats'
import { mapWbscStatLine, nameCase, wbscPlayerName } from '../../core/providers/wbsc/mappers'
import type { RawWbscStats } from '../../core/providers/wbsc/raw'
import { rankPlayers, searchEntry, parsePlayerId } from '../../core/players/service'
import { fixture } from './fixtures'
import { join } from 'node:path'
import { fillParents, mapStandings, mapTeam, parentOrg } from '../../core/providers/mlbStats/mappers'
import type { RawStandings, RawTeams } from '../../core/providers/mlbStats/raw'
import { PhotoStore, memoryPhotoStorage, commonsFileName, parseCommonsInfo, parseWikidata, plainText } from '../../core/players/photos'

const npb = (n: string) => readFileSync(`tests/fixtures/npb/${n}.html`, 'utf8')

describe('stat vocabulary', () => {
  it('reads and writes innings in thirds', () => {
    expect(parseInnings('53.1')).toBeCloseTo(53 + 1 / 3)
    expect(parseInnings('154')).toBe(154)
    expect(parseInnings('4.3')).toBeUndefined()
    expect(formatInnings(53 + 2 / 3)).toBe('53.2')
    expect(formatInnings(parseInnings('0.1')!)).toBe('0.1')
  })

  it('formats rates like the back of a card', () => {
    expect(formatStat('hitting', 'avg', 0.3125)).toBe('.313')
    expect(formatStat('hitting', 'ops', 1.0331)).toBe('1.033')
    expect(formatStat('pitching', 'era', 2.5)).toBe('2.50')
    expect(formatStat('pitching', 'ip', 214)).toBe('214.0')
    expect(formatStat('hitting', 'hr', undefined)).toBe('–')
  })

  it('derives rates and adds lines up (innings by outs)', () => {
    const a = deriveRates('hitting', { ab: 10, h: 3, '2b': 1, hr: 1, bb: 2, hbp: 0, sf: 0 })
    expect(a.tb).toBe(7)
    expect(a.avg).toBeCloseTo(0.3)
    expect(a.obp).toBeCloseTo(5 / 12)
    expect(a.ops).toBeCloseTo(5 / 12 + 0.7)
    const p = sumLines('pitching', [
      { ip: 1 + 1 / 3, er: 1, h: 2, bb: 0, so: 2, era: 6.75 },
      { ip: 2 + 2 / 3, er: 0, h: 1, bb: 1, so: 3, era: 0 }
    ])
    expect(p.ip).toBe(4)
    expect(p.era).toBeCloseTo(2.25)
    expect(p.whip).toBeCloseTo(1)
  })

  it('ranks leaders with ties and qualification', () => {
    const row = (name: string, stats: StatRow['stats'], qualified = true): StatRow => ({ player: { name }, qualified, stats })
    const rows = [row('A', { hr: 10, avg: 0.3 }), row('B', { hr: 12, avg: 0.35 }, false), row('C', { hr: 10, avg: 0.31 }), row('D', { hr: 0, avg: 0.2 })]
    const hr = leaders(rows, LEADER_CATEGORIES.find((c) => c.key === 'hr')!)
    expect(hr.map((l) => [l.row.player.name, l.rank])).toEqual([
      ['B', 1],
      ['A', 2],
      ['C', 2]
    ])
    const avg = leaders(rows, LEADER_CATEGORIES.find((c) => c.key === 'avg')!)
    expect(avg[0]!.row.player.name).toBe('C')
    expect(avg.some((l) => l.row.player.name === 'B')).toBe(false)
    const era = leaders([row('X', { era: 3 }), row('Y', { era: 2 })], LEADER_CATEGORIES.find((c) => c.key === 'era')!)
    expect(era[0]!.row.player.name).toBe('Y')
    expect(qualifies('hitting', { pa: 443 }, 143)).toBe(true)
    expect(qualifies('pitching', { ip: 100 }, 143)).toBe(false)
    expect(qualifies('pitching', { ip: 100 }, 120, true)).toBe(true)
  })

  it('exports CSV with the shown columns', () => {
    const csv = toCsv('hitting', [{ player: { name: 'Pérez, "Big"' }, team: { abbreviation: 'LIC' }, qualified: true, stats: { hr: 3, avg: 0.25 } }], ['hr', 'avg'])
    expect(csv.split('\n')).toEqual(['Player,Team,Pos,HR,AVG', '"Pérez, ""Big""",LIC,,3,.250'])
  })

  it('knows which leagues have a Stats tab', () => {
    expect(hasPlayerStats(getLeague('mlb')!)).toBe(true)
    expect(hasPlayerStats(getLeague('npb')!)).toBe(true)
    expect(hasPlayerStats(getLeague('npb-farm')!)).toBe(false)
    expect(hasPlayerStats(getLeague('cze')!)).toBe(true)
    expect(hasPlayerStats(getLeague('dbl')!)).toBe(false)
    expect(hasPlayerStats(getLeague('kbo')!)).toBe(false)
  })
})

describe('MLB Stats players', () => {
  it('maps a season line, "-.--" meaning no value', () => {
    const line = mapStatLine('pitching', { gamesPitched: 3, inningsPitched: '5.2', earnedRuns: 2, era: '3.18', whip: '-.--', hits: 4, baseOnBalls: 1 })
    expect(line.g).toBe(3)
    expect(line.ip).toBeCloseTo(17 / 3)
    expect(line.era).toBe(3.18)
    // WHIP missing at the source: computed.
    expect(line.whip).toBeCloseTo(5 / (17 / 3))
  })

  it('builds a career at every level: majors, minors, winter leagues', () => {
    const career = mapCareer('hitting', fixture<RawStats>('mlb', 'yby-691182-hitting'))
    const levels = career.rows.map((r) => `${r.seasonLabel} ${r.level}`)
    // Minors totals (sport 21) are dropped; winter seasons come after the summer of the same year.
    expect(levels).toContain('2023–24 LBPRC')
    expect(levels).toContain('2026–27 LIDOM')
    expect(levels.indexOf('2026–27 LIDOM')).toBeGreaterThan(levels.indexOf('2026 MLB'))
    expect(levels.indexOf('2026 AAA')).toBeLessThan(levels.indexOf('2026 MLB'))
    expect(career.rows.find((r) => r.level === 'LIDOM')!.league).toBe('lidom')
    const labels = career.totals.map((t) => t.label)
    expect(labels.slice(0, 2)).toEqual(['MLB', 'Minors'])
    expect(labels).toEqual(expect.arrayContaining(['LIDOM', 'LBPRC']))
    const mlb = career.totals[0]!
    const mlbRows = career.rows.filter((r) => r.level === 'MLB')
    expect(mlb.stats.ab).toBe(mlbRows.reduce((n, r) => n + (r.stats.ab ?? 0), 0))
    expect(mlb.stats.avg).toBeCloseTo(mlb.stats.h! / mlb.stats.ab!)
  })

  it('maps the player page (bio, awards, links, primary table)', () => {
    const person = fixture<RawPeople>('mlb', 'person-660271').people[0]!
    const page = mapPlayerPage(person, mapCareer('hitting', fixture<RawStats>('mlb', 'yby-660271-hitting')), mapCareer('pitching', fixture<RawStats>('mlb', 'yby-660271-pitching')), 'logo://player/660271', 'mlb')
    expect(page.id).toBe('ms-660271')
    expect(page.position).toBe('TWP')
    expect(page.primary).toBe('hitting')
    expect(page.awards.some((a) => a.name === 'AL MVP' && a.season === 2021)).toBe(true)
    expect(page.awards.some((a) => /Player of the Week/.test(a.name))).toBe(false)
    expect(page.links.map((l) => l.label)).toEqual(['MLB.com', 'Baseball-Reference'])
    expect(page.links[1]!.url).toMatch(/^https:\/\/www\.baseball-reference\.com\/search\//)
    expect(page.currentTeam?.id).toBe('ms-119')
  })

  it('maps a league table with qualified players and team abbreviations', () => {
    const rows = mapStatsTable('hitting', fixture<RawStats>('mlb', 'stats-lidom-2026-hitting-all'), fixture<RawStats>('mlb', 'stats-lidom-2026-hitting-qualified'), [
      { id: 'ms-672', league: 'lidom', name: 'Tigres del Licey', shortName: 'Tigres', abbreviation: 'LIC' }
    ])
    expect(rows.length).toBe(189)
    expect(rows.filter((r) => r.qualified).length).toBe(23)
    expect(rows.every((r) => r.player.id?.startsWith('ms-'))).toBe(true)
    expect(rows.find((r) => r.team?.id === 'ms-672')!.team!.abbreviation).toBe('LIC')
    const avg = leaders(rows, LEADER_CATEGORIES.find((c) => c.key === 'avg')!)
    expect(avg[0]!.row.player.name).toBe('Felix Reyes')
    const hr = leaders(rows, LEADER_CATEGORIES.find((c) => c.key === 'hr')!)
    expect([hr[0]!.row.player.name, hr[0]!.value]).toEqual(['Noelvi Marte', 8])
  })

  it('adds up a tournament round by round (WBC) and qualifies locally', () => {
    const f = mapStatsTable('hitting', fixture<RawStats>('mlb', 'stats-wbc-2026-hitting-F'), { stats: [] }, [])
    const d = mapStatsTable('hitting', fixture<RawStats>('mlb', 'stats-wbc-2026-hitting-D'), { stats: [] }, [])
    const merged = mergeStatRows('hitting', [f, d])
    const both = d.find((r) => f.some((x) => x.player.id === r.player.id))!
    const m = merged.find((r) => r.player.id === both.player.id)!
    expect(m.stats.ab).toBe((f.find((x) => x.player.id === both.player.id)!.stats.ab ?? 0) + (both.stats.ab ?? 0))
    expect(merged.length).toBe(new Set([...f, ...d].map((r) => r.player.id)).size)
    expect(merged.some((r) => r.qualified)).toBe(true)
  })

  it('maps a game log, newest first', () => {
    const rows = mapGameLog('hitting', fixture<RawStats>('mlb', 'gamelog-691182-2026-win'))
    expect(rows.length).toBe(25)
    expect(rows[0]!.date >= rows.at(-1)!.date).toBe(true)
    expect(rows.every((r) => r.gameId?.startsWith('ms-'))).toBe(true)
    expect(rows.some((r) => r.summary)).toBe(true)
  })
})

describe('npb.jp individual stats', () => {
  it('lists the team pages of a season', () => {
    const idx = parseStatsIndex(npb('stats-2026-index'))
    expect(idx.batting).toHaveLength(12)
    expect(idx.pitching).toContain('db')
  })

  it('reads both page layouts (2026 and 2014), innings fractions included', () => {
    const bat = parseNpbPlayerStats(npb('stats-2026-idb1-g'))
    expect(bat.length).toBeGreaterThan(30)
    expect(bat[0]!.cells.PA).toMatch(/^\d+$/)
    const pit = parseNpbPlayerStats(npb('stats-2026-idp1-g'))
    expect(pit.some((l) => /^\d+\.[12]$/.test(l.cells.IP ?? ''))).toBe(true)
    expect(pit.some((l) => l.hand === 'L')).toBe(true)
    const old = parseNpbPlayerStats(npb('stats-2014-idp1-db'))
    expect(old.length).toBeGreaterThan(15)
    expect(old.some((l) => /^\d+\.[12]$/.test(l.cells.IP ?? ''))).toBe(true)
    expect(old.every((l) => !/^[*+]/.test(l.name))).toBe(true)
    expect(parseNpbPlayerStats(npb('stats-2014-idb1-db')).length).toBeGreaterThan(20)
  })

  it('maps rows with English name order and local qualification', () => {
    expect(npbName('Sato, Teruaki')).toBe('Teruaki Sato')
    const team = { id: 'npb-g', league: 'npb' as const, name: 'Yomiuri Giants', shortName: 'Giants', abbreviation: 'YOM' }
    const rows = npbStatRows('pitching', parseNpbPlayerStats(npb('stats-2026-idp1-g')), team, 143)
    expect(rows.every((r) => r.position === 'P' && r.team?.abbreviation === 'YOM' && !r.player.id)).toBe(true)
    const q = rows.filter((r) => r.qualified)
    expect(q.every((r) => r.stats.ip! >= 143)).toBe(true)
    expect(rows.every((r) => r.stats.whip === undefined || r.stats.ip! > 0)).toBe(true)
  })
})

describe('WBSC stats', () => {
  it('maps the stats API (names, averages from counts, plate appearances)', () => {
    expect(wbscPlayerName('<span class="lastname">ČERVENKA</span><br><span class="firstname">Martin</span>')).toBe('Martin Červenka')
    expect(nameCase('DE LA CRUZ')).toBe('De La Cruz')
    expect(nameCase('McDonald')).toBe('McDonald')
    const raw = fixture<RawWbscStats>('wbsc', 'cze-2026-stats-batting')
    const r = raw.data.find((x) => Number(x.ab) > 50)!
    const line = mapWbscStatLine('hitting', r)
    expect(line.avg).toBeCloseTo(Number(r.h) / Number(r.ab))
    expect(Math.round(line.avg! * 1000)).toBe(Number(r.avg))
    expect(line.pa).toBeGreaterThanOrEqual(line.ab!)
    const p = fixture<RawWbscStats>('wbsc', 'cze-2026-stats-pitching').data.find((x) => String(x.pitch_ip).includes('.'))!
    expect(mapWbscStatLine('pitching', p).ip).toBeDefined()
  })
})

describe('search', () => {
  it('maps people and ranks name matches, keeping the API order on ties', () => {
    const people = fixture<RawPeople>('mlb', 'search-soto').people.map(searchEntry)
    const ranked = rankPlayers('soto', people)
    expect(ranked[0]!.name).toBe(people[0]!.name)
    expect(rankPlayers('juan soto', people)[0]!.name).toBe('Juan Soto')
    const retired = people.find((p) => !p.active && p.years)
    expect(retired?.years).toMatch(/^\d{4}(–\d{4})?$/)
    expect(parsePlayerId('ms-660271')).toBe(660271)
    expect(parsePlayerId('npb-x')).toBeNull()
  })
})

describe('minor league affiliations', () => {
  const clubs = fixture<RawTeams>('mlb', 'teams-sport1-2026').teams.map((t) => mapTeam(t, 'mlb'))

  it('knows the MLB organisation of a minor league team, not of the commissioner\'s teams', () => {
    expect(parentOrg({ id: 259, parentOrgId: 115, parentOrgName: 'Colorado Rockies' })).toEqual({ id: 'ms-115', name: 'Colorado Rockies' })
    expect(parentOrg({ id: 5000, parentOrgId: 11, parentOrgName: 'Office of the Commissioner' })).toBeUndefined()
    expect(parentOrg({ id: 115, parentOrgId: 115, parentOrgName: 'Colorado Rockies' })).toBeUndefined()
    const aaa = fixture<RawTeams>('mlb', 'teams-minors-2026-aaa').teams.map((t) => mapTeam(t, 'milb-aaa'))
    expect(aaa.every((t) => t.parent)).toBe(true)
    fillParents(aaa, clubs)
    const okc = aaa.find((t) => t.name === 'Oklahoma City Comets')!
    expect(okc.parent).toEqual({ id: 'ms-119', name: 'Los Angeles Dodgers', abbreviation: 'LAD', shortName: 'Dodgers' })
    // An organisation that no longer exists under that name keeps its name alone.
    const old: { parent: ParentOrg }[] = [{ parent: { id: 'ms-120', name: 'Montreal Expos' } }]
    fillParents(old, clubs)
    expect(old[0]!.parent.abbreviation).toBeUndefined()
  })

  it('puts the organisation of that season on each minor league row of a career', () => {
    const career = mapCareer('hitting', fixture<RawStats>('mlb', 'yby-691182-hitting'))
    const fresno = career.rows.find((r) => r.team?.name === 'Fresno Grizzlies')!
    expect(fresno.parent?.name).toBe('Colorado Rockies')
    expect(career.rows.filter((r) => r.level === 'MLB' || r.level === 'LIDOM' || r.level === 'LBPRC').every((r) => !r.parent)).toBe(true)
  })

  it('shows it in minor league standings', () => {
    const s = mapStandings(fixture<RawStandings>('mlb', 'standings-pcl-2026'), getLeague('milb-aaa')!, 2026, new Date('2026-12-12'))
    const teams = s.groups.flatMap((g) => g.rows.map((r) => r.team))
    expect(teams.length).toBeGreaterThan(5)
    expect(teams.every((t) => t.parent?.id.startsWith('ms-'))).toBe(true)
  })
})

describe('player photos', () => {
  const wd = (id: string) => JSON.parse(readFileSync(`tests/fixtures/photos/wikidata-${id}.json`, 'utf8')) as unknown
  const commons = JSON.parse(readFileSync('tests/fixtures/photos/commons-ohtani.json', 'utf8')) as unknown

  it('reads Wikidata and the Commons licence', () => {
    const o = parseWikidata(wd('660271'))
    expect(o.espn).toMatch(/^\d+$/)
    expect(o.image).toMatch(/Ohtani.*\.jpg$/)
    expect(parseWikidata({ results: { bindings: [] } })).toEqual({})
    const c = parseCommonsInfo(commons)!
    expect(c.url).toMatch(/^https:\/\/upload\.wikimedia\.org\//)
    expect(c.credit).toMatchObject({ source: 'Wikimedia Commons', license: 'CC BY-SA 2.0' })
    expect(c.credit.author).not.toMatch(/</)
    expect(plainText('<a href="x">All-Pro Reels</a> on <b>Flickr</b> &amp; co')).toBe('All-Pro Reels on Flickr & co')
    expect(commonsFileName('http://commons.wikimedia.org/wiki/Special:FilePath/A%20B_c.jpg')).toBe('A B c.jpg')
  })

  function store(routes: (url: string) => Response | null) {
    const seen: string[] = []
    const s = new PhotoStore(memoryPhotoStorage(), async (url) => {
      seen.push(url)
      return routes(url) ?? new Response('no', { status: 404 })
    })
    return { s, seen, done: () => undefined }
  }
  const png = (n: number) => new Response(new Uint8Array([137, 80, 78, 71, n]), { headers: { 'content-type': 'image/png' } })
  const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })

  it('falls back from the MLB placeholder to ESPN, then to Commons with credit', async () => {
    // MLB: the same picture for two players = placeholder.
    const a = store((u) => (u.includes('mlbstatic') ? png(1) : u.includes('wikidata') ? json(wd('660271')) : u.includes('espncdn') ? png(2) : null))
    const first = await a.s.ensure('111')
    expect(first?.source).toBe('mlb')
    const espn = await a.s.ensure('660271')
    expect(espn?.source).toBe('espn')
    expect(espn?.credit?.source).toBe('ESPN')
    // The first player's copy was the placeholder too: forgotten.
    expect(a.s['state'].photos['111']).toBeUndefined()
    a.done()

    const b = store((u) =>
      u.includes('wikidata') ? json(wd('660271')) : u.includes('commons.wikimedia.org/w/api.php') ? json(commons) : u.includes('upload.wikimedia') ? new Response(new Uint8Array([255, 216, 255]), { headers: { 'content-type': 'image/jpeg' } }) : null
    )
    const c = await b.s.ensure('660271')
    expect(c?.source).toBe('commons')
    expect(c?.type).toBe('image/jpeg')
    expect(c?.credit?.license).toBe('CC BY-SA 2.0')
    // Kept: no second download.
    const n = b.seen.length
    expect((await b.s.ensure('660271'))?.source).toBe('commons')
    expect(b.seen.length).toBe(n)
    b.done()
  })

  it('remembers a player with no photo anywhere', async () => {
    const x = store((u) => (u.includes('wikidata') ? json(wd('691182')) : null))
    expect(await x.s.ensure('691182')).toBeNull()
    const n = x.seen.length
    expect(await x.s.ensure('691182')).toBeNull()
    expect(x.seen.length).toBe(n)
    expect(await x.s.ensure('../etc')).toBeNull()
    x.done()
  })
})
