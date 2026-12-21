import { describe, expect, it } from 'vitest'
import { ALL_LEAGUE_IDS, MAIN_LEAGUES, MINOR_LEAGUES, getLeague, seasonLabel } from '@shared/leagues'
import { TtlCache } from '../../core/lib/cache'
import { optimizeSvg, svgColours, bitmapColours } from '../../core/lib/svg'
import { MlbStatsClient } from '../../core/providers/mlbStats/client'
import { MlbStatsProvider } from '../../core/providers/mlbStats/provider'
import { WbcProvider, poolOf } from '../../core/providers/mlbStats/wbc'
import { mapCalendar, mapGameVideos, mapStandings } from '../../core/providers/mlbStats/mappers'
import { WbscClient, decodeDataPage, parseEventKeys } from '../../core/providers/wbsc/client'
import { WbscProvider } from '../../core/providers/wbsc/provider'
import { mapWbscBoxscore, mapWbscGame, mapWbscPlays, properCase, cleanTeamName } from '../../core/providers/wbsc/mappers'
import { BsmProvider } from '../../core/providers/bsm/provider'
import { bsmInstant, mapBsmGame, mapBsmTable, type RawBsmMatch, type RawBsmTable } from '../../core/providers/bsm/mappers'
import { buildPlayoffs, looksLikeRoundRobin, splitKnockout } from '../../core/providers/playoffs'
import { SitePrefs } from '../../core/services/prefs'
import type { RawCalendar, RawContent, RawStandings } from '../../core/providers/mlbStats/raw'
import type { RawWbscGame, WbscBoxData } from '../../core/providers/wbsc/raw'
import { fixture } from './fixtures'

const NOW = () => new Date('2026-12-11T12:00:00Z')

function msFetcher() {
  return async <T>(url: string): Promise<T> => {
    const u = new URL(url)
    const q = u.searchParams
    if (u.pathname.endsWith('/v1/league')) return fixture<T>('mlb', q.get('sportId') === '17' ? 'league-sport17' : 'league-mlb')
    if (u.pathname.endsWith('/v1/schedule') && q.get('gameType')?.startsWith('F,D,L,W')) {
      if (q.get('leagueId') === '160') return fixture<T>('mlb', `postseason-wbc-${q.get('season')}`)
      return fixture<T>('mlb', q.get('leagueId') === '131' ? 'postseason-lidom-2025' : 'postseason-2026')
    }
    if (u.pathname.endsWith('/v1/schedule') && q.get('fields')) return fixture<T>('mlb', 'calendar-lidom-2026')
    if (u.pathname.endsWith('/v1/standings') && q.get('standingsTypes') === 'springTraining') return fixture<T>('mlb', 'standings-spring-2026')
    if (u.pathname.endsWith('/v1/standings') && q.get('leagueId') === '117,112') return fixture<T>('mlb', 'standings-aaa-2026')
    if (/\/content$/.test(u.pathname)) return fixture<T>('mlb', 'content-ws-game1')
    throw new Error(`no fixture for ${url}`)
  }
}

describe('season history', () => {
  it('labels winter seasons across New Year', () => {
    expect(seasonLabel(getLeague('lidom')!, 2025)).toBe('2025–26')
    expect(seasonLabel(getLeague('mlb')!, 2026)).toBe('2026')
    expect(seasonLabel(getLeague('col')!, 2026)).toBe('2026–27')
  })

  it('lists MLB seasons back to 1901 and skips the winter seasons the source lacks', async () => {
    const client = new MlbStatsClient(new TtlCache(), msFetcher())
    const mlb = await new MlbStatsProvider(getLeague('mlb')!, client, NOW).getSeasons()
    expect(mlb.seasons[0]?.season).toBe(mlb.current)
    expect(mlb.seasons.at(-1)?.season).toBe(1901)
    const lidom = await new MlbStatsProvider(getLeague('lidom')!, client, NOW).getSeasons()
    expect(lidom.seasons.map((s) => s.season)).not.toContain(2007)
    expect(lidom.seasons.at(-1)?.label).toBe('2006–07')
  })

  it('builds a season calendar with game counts', () => {
    const days = mapCalendar(fixture<RawCalendar>('mlb', 'calendar-lidom-2026'))
    expect(days[0]?.date).toBe('2026-10-16')
    expect(days.every((d) => d.games > 0)).toBe(true)
    expect(days.map((d) => d.date)).toEqual([...days.map((d) => d.date)].sort())
  })
})

describe('playoffs', () => {
  const client = new MlbStatsClient(new TtlCache(), msFetcher())

  it('MLB 2026: four rounds, AL series first, Brewers champions in five', async () => {
    const p = await new MlbStatsProvider(getLeague('mlb')!, client, NOW).getPlayoffs(2026)
    expect(p?.rounds.map((r) => r.name)).toEqual(['Wild Card Series', 'Division Series', 'Championship Series', 'World Series'])
    expect(p?.rounds[1]?.series[0]?.name).toMatch(/^AL /)
    const ws = p!.rounds[3]!.series[0]!
    expect(ws.bestOf).toBe(7)
    expect(ws.status).toBe('complete')
    expect(ws.teams.map((t) => `${t.team.abbreviation} ${t.wins}`).sort()).toEqual(['MIL 4', 'TB 1'])
    expect(p?.champion?.name).toBe('Milwaukee Brewers')
  })

  it('LIDOM 2025: round robin table, then the final series', async () => {
    const p = await new MlbStatsProvider(getLeague('lidom')!, client, NOW).getPlayoffs(2025)
    expect(p?.rounds[0]?.kind).toBe('roundRobin')
    expect(p?.rounds[0]?.table).toHaveLength(4)
    expect(p?.rounds[1]?.kind).toBe('series')
    expect(p?.champion?.name).toBe('Leones del Escogido')
  })

  it('splits a bag of knockout games into rounds and names them from the end', () => {
    const raw = fixture<RawBsmMatch[]>('bsm', 'dbl-2026-playoffs')
    const games = raw.map((m) => mapBsmGame(getLeague('dbl')!, m))
    expect(looksLikeRoundRobin(games)).toBe(true)
    const stages = splitKnockout('dbl', games)
    expect(stages.map((s) => s.name)).toEqual(['Quarterfinals', 'Semifinals', 'Final'])
    const p = buildPlayoffs('dbl', 2026, stages, NOW())
    expect(p?.rounds[0]?.series).toHaveLength(4)
    expect(p?.champion?.name).toBe('Bonn Capitals')
  })
})

describe('Spring Training and highlights', () => {
  it('names the Spring Training groups after the Cactus and Grapefruit leagues', () => {
    const s = mapStandings(fixture<RawStandings>('mlb', 'standings-spring-2026'), getLeague('mlb')!, 2026)
    expect(s.groups.map((g) => g.name).sort()).toEqual(['Cactus League', 'Grapefruit League'])
    expect(s.groups.every((g) => g.playoffSpots === undefined)).toBe(true)
  })

  it('puts the recap and the condensed game before the clips', () => {
    const videos = mapGameVideos(fixture<RawContent>('mlb', 'content-ws-game1'))
    expect(videos[0]?.kind).toBe('recap')
    expect(videos[1]?.kind).toBe('condensed')
    expect(videos[0]?.url).toMatch(/^https:\/\/.+\.mp4$/)
    expect(videos.filter((v) => v.kind === 'clip').length).toBeLessThanOrEqual(12)
  })
})

describe('WBSC platform (Czech Extraliga 2026)', () => {
  const league = getLeague('cze')!
  const page = fixture<{ games: RawWbscGame[] }>('wbsc', 'cze-2026-schedule')

  it('maps games with line scores, cleaned names and prefixed ids', () => {
    const g = mapWbscGame(league, page.games[0]!)
    expect(g.id).toMatch(/^cze-\d+$/)
    expect(g.away.team.id).toMatch(/^cze-t\d+$/)
    expect(g.status).toBe('final')
    expect(g.linescore?.innings.length).toBeGreaterThanOrEqual(7)
    const runs = g.linescore!.innings.reduce((a, i) => a + (i.away.runs ?? 0), 0)
    expect(runs).toBe(g.away.score)
  })

  it('tidies names from the source', () => {
    expect(properCase('HANUš')).toBe('Hanuš')
    expect(cleanTeamName('Tenerife Marlins Puerto Cruz (ESP)')).toBe('Tenerife Marlins Puerto Cruz')
  })

  it('reads the play-off from the event and finds the champion', async () => {
    const fakeCache = new TtlCache()
    const wbsc = new WbscClient(fakeCache, async (url) => {
      if (url.endsWith('/editions')) return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), text: '<a href="/cs/events/extraliga-2026/home"></a><a href="/cs/events/2025-nadstavba-o-extraligu-2025/home"></a>' }
      const props = JSON.stringify({ props: page, version: 'v1' }).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), text: `<div id="app" data-page="${props}"></div>` }
    })
    const provider = new WbscProvider(league, wbsc, NOW)
    expect((await provider.getSeasons()).seasons.map((s) => s.season)).toEqual([2026])
    const p = await provider.getPlayoffs(2026)
    expect(p?.rounds.map((r) => r.name)).toEqual(['Semifinals', 'Final'])
    expect(p?.rounds[1]?.series.map((s) => s.name)).toContain('Third place')
    expect(p?.champion?.name).toBe('Hroši')
  })

  it('maps the box score and keeps plays, not pitches', () => {
    const raw = fixture<{ gameData: RawWbscGame; boxScore: WbscBoxData['box']; gamePlays: { all: Record<string, { top?: unknown[]; bot?: unknown[] }> } }>('wbsc', 'cze-box-207078')
    const box = Object.fromEntries(Object.entries(raw.boxScore).filter(([k]) => /^\d+$/.test(k)))
    const plays = Object.values(raw.gamePlays.all)
      .flatMap((i) => [
        ...(i.top ?? []).map((p) => ({ ...(p as object), home: 0 })),
        ...(i.bot ?? []).map((p) => ({ ...(p as object), home: 1 }))
      ])
      .filter((p) => {
        const n = (p as { narrative?: string }).narrative ?? ''
        return n && n !== 'Play Ball' && !/^(called strike|swinging strike|strike|ball|foul)\b[^.]*\.?$/i.test(n.trim())
      }) as WbscBoxData['plays']
    const data: WbscBoxData = { game: raw.gameData, box, plays }
    const game = mapWbscGame(league, raw.gameData)
    const b = mapWbscBoxscore(league, data, game)
    expect(b.away.batters.length).toBeGreaterThanOrEqual(9)
    expect(b.home.pitchers.length).toBeGreaterThan(0)
    expect(b.away.totals.r).toBe(game.away.score)
    const list = mapWbscPlays(league, data)
    expect(list.length).toBeGreaterThan(30)
    expect(list.at(-1)?.awayScore).toBe(game.away.score)
    expect(list.at(-1)?.homeScore).toBe(game.home.score)
    // Outs after each play: the line-out that follows the hit-by-pitch is the first out.
    const lineOut = list.find((p) => /lines out/i.test(p.description))!
    expect(lineOut.outsAfter).toBe(1)
    expect(list.every((p) => p.outsAfter >= 0 && p.outsAfter <= 3)).toBe(true)
  })

  it('decodes Inertia pages and edition links', () => {
    const page = decodeDataPage('<div data-page="{&quot;version&quot;:&quot;abc&quot;,&quot;props&quot;:{&quot;a&quot;:&quot;x &amp; y&quot;}}"></div>')
    expect(page).toEqual({ version: 'abc', props: { a: 'x & y' } })
    expect(parseEventKeys('<a href="/en/events/2025-hoofdklasse/home"><a href="/en/events/photos">')).toEqual(['2025-hoofdklasse'])
  })
})

describe('German DBL (BSM)', () => {
  const league = getLeague('dbl')!

  it('maps matches and their time zone offset', () => {
    expect(bsmInstant('2026-04-10 19:00:00 +0200')).toBe('2026-04-10T17:00:00.000Z')
    const g = mapBsmGame(league, fixture<RawBsmMatch[]>('bsm', 'dbl-2026-playoffs')[0]!)
    expect(g.gameType).toBe('postseason')
    expect(g.status).toBe('final')
    expect(g.home.team.id).toMatch(/^dbl-c\d+$/)
  })

  it('maps the table with English group names', () => {
    const group = mapBsmTable(league, fixture<RawBsmTable>('bsm', 'dbl-2026-table-south'), '6128')
    expect(group.name).toBe('South')
    expect(group.rows[0]?.rank).toBe(1)
  })

  it('knows the verified seasons back to 2014', async () => {
    const p = new BsmProvider(league, new TtlCache(), NOW, async () => {
      throw new Error('offline')
    })
    const s = await p.getSeasons()
    expect(s.current).toBe(2026)
    expect(s.seasons.at(-1)?.season).toBe(2014)
  })
})

describe('logos', () => {
  const traced =
    '<svg viewBox="0 0 300 300" enable-background="new 0 0 300 300"><path fill="#FFFFFF" opacity="1.000000" d="M0.000000,0.000000 L300.000000,0.000000 L300.000000,300.000000 L0.000000,300.000000 z M50,50 L250,250 z"/><path fill="#D50032" d="M100.123456,100.654321 L200.5,200.5 z"/></svg>'

  it('drops the white canvas of traced logos and rounds coordinates', () => {
    const { svg, removedBackground } = optimizeSvg(traced)
    expect(removedBackground).toBe(true)
    expect(svg).not.toContain('#FFFFFF')
    expect(svg).toContain('M100.1,100.7')
  })

  it('never merges numbers written back to back (1.311.426.997 is three numbers)', () => {
    const { svg } = optimizeSvg('<svg viewBox="0 0 157 171"><path d="M1.311.426.997.897l2.456-2.2z"/></svg>')
    expect(svg).toContain('M1.3.426.997.897l2.5-2.2z')
    // A number that rounds to a whole one must not swallow the next.
    expect(optimizeSvg('<svg viewBox="0 0 157 171"><path d="M-1.026.455 3z"/></svg>').svg).toContain('M-1 .455 3z')
  })

  it('keeps white shapes that do not reach the canvas corners', () => {
    const badge = '<svg viewBox="0 0 100 100"><path fill="#FFFFFF" d="M50,0 C77,0 100,23 100,50 C100,77 77,100 50,100 C23,100 0,77 0,50 C0,23 23,0 50,0 z"/></svg>'
    expect(optimizeSvg(badge).removedBackground).toBe(false)
  })

  it('finds brand colours and ignores white, black and grey', () => {
    expect(svgColours(traced)).toEqual(['#d50032'])
    const bgra = new Uint8Array([0x32, 0x00, 0xd5, 0xff, 0xff, 0xff, 0xff, 0xff, 0x80, 0x80, 0x80, 0xff])
    expect(bitmapColours(bgra)).toEqual(['#d00030'])
    const rgba = new Uint8Array([0xd5, 0x00, 0x32, 0xff])
    expect(bitmapColours(rgba, 2, 'rgba')).toEqual(['#d00030'])
  })
})

describe('site settings', () => {
  it('are the same for everyone: every league with a source, only the theme changes', () => {
    let saved: string | null = null
    const prefs = new SitePrefs({ load: () => null, save: (t) => (saved = t) })
    expect(prefs.get().leagues).toEqual(expect.arrayContaining(['mlb', 'npb', 'lidom', 'ned', 'cze', 'esp', 'dbl', 'cuba']))
    expect(prefs.get().leagues).not.toContain('kbo')
    const next = prefs.set({ theme: 'light', leagues: ['mlb'] } as never)
    expect(next.theme).toBe('light')
    expect(saved).toBe('light')
    expect(next.leagues.length).toBeGreaterThan(1)
  })
})

describe('World Baseball Classic', () => {
  const client = new MlbStatsClient(new TtlCache(), msFetcher())
  const wbc = () => new WbcProvider(getLeague('wbc')!, client, NOW)

  it('reads the pool from each game description', () => {
    expect(poolOf('Pool A Game 3')).toBe('A')
    expect(poolOf('Pool B, Chase Field')).toBe('B')
    expect(poolOf('Pool 1, Angels Stadium')).toBe('1')
    expect(poolOf('Quarterfinal 1: Pool C Runner-Up vs. Pool D Winner')).toBeNull()
    expect(poolOf('Semifinal 1')).toBeNull()
  })

  it('lists only the editions that were played, newest first', async () => {
    const s = await wbc().getSeasons()
    expect(s.seasons.map((x) => x.season)).toEqual([2026, 2023, 2017, 2013, 2009, 2006])
    expect(s.current).toBe(2026)
  })

  it('2026: four pools of five computed from results, then QF, SF and final', async () => {
    const st = await wbc().getStandings(2026)
    expect(st.groups.map((g) => g.name)).toEqual(['Pool A', 'Pool B', 'Pool C', 'Pool D'])
    expect(st.groups.every((g) => g.rows.length === 5 && g.playoffSpots === 2)).toBe(true)
    expect(st.groups.every((g) => g.rows.reduce((n, r) => n + r.wins, 0) === 10)).toBe(true)
    const p = await wbc().getPlayoffs(2026)
    expect(p?.rounds.map((r) => r.name)).toEqual(['Quarterfinals', 'Semifinals', 'Final'])
    expect(p?.rounds[0]?.series).toHaveLength(4)
    expect(p?.champion?.name).toMatch(/Venezuela/)
  })

  it('2006: a second round of pools played as round robins before the semifinals', async () => {
    const st = await wbc().getStandings(2006)
    expect(st.groups.map((g) => g.name)).toEqual(['Pool A', 'Pool B', 'Pool C', 'Pool D', 'Round 2 · Pool 1', 'Round 2 · Pool 2'])
    const p = await wbc().getPlayoffs(2006)
    expect(p?.rounds[0]?.kind).toBe('roundRobin')
    expect(p?.rounds.at(-1)?.name).toBe('Final')
    expect(p?.champion?.name).toMatch(/Japan/)
  })
})

describe('minor leagues', () => {
  it('sit in their own group, out of the ranked list and Home', () => {
    expect(MAIN_LEAGUES.map((l) => l.id)).toEqual(['mlb', 'npb', 'lidom', 'lvbp', 'lbprc', 'lmp', 'cuba', 'abl', 'ned', 'cze', 'gbr', 'dbl', 'col', 'esp', 'kbo', 'cpbl'])
    expect(MINOR_LEAGUES.filter((l) => l.parent === 'mlb').map((l) => l.shortName)).toEqual(['Triple-A', 'Double-A', 'High-A', 'Single-A', 'Rookie'])
    expect(ALL_LEAGUE_IDS).not.toContain('milb-aaa')
    expect(ALL_LEAGUE_IDS).toContain('wbc')
  })

  it('Triple-A standings come by division from the MLB Stats API', async () => {
    const client = new MlbStatsClient(new TtlCache(), msFetcher())
    const st = await new MlbStatsProvider(getLeague('milb-aaa')!, client, NOW).getStandings(2026)
    expect(st.groups.length).toBeGreaterThanOrEqual(4)
    expect(st.groups.reduce((n, g) => n + g.rows.length, 0)).toBe(30)
  })
})
