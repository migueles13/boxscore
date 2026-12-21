import { describe, expect, it } from 'vitest'
import { getLeague } from '@shared/leagues'
import type { Game } from '@shared/types'
import { TtlCache } from '../../core/lib/cache'
import { MlbStatsClient } from '../../core/providers/mlbStats/client'
import { MlbStatsProvider } from '../../core/providers/mlbStats/provider'
import { mapReplay } from '../../core/providers/mlbStats/replay'
import { mapTeamNames } from '../../core/providers/mlbStats/team'
import { buildTeamHistory, buildTeamPage, seasonRecord, type TeamPageSource } from '../../core/providers/teamPage'
import type { RawFeed, RawTeams } from '../../core/providers/mlbStats/raw'
import { fixture } from './fixtures'

const NOW = () => new Date('2026-12-11T12:00:00Z')

function fetcher() {
  return async <T>(url: string): Promise<T> => {
    const u = new URL(url)
    const q = u.searchParams
    const p = u.pathname
    if (p.endsWith('/v1/league')) return fixture<T>('mlb', 'league-mlb')
    if (p.endsWith('/v1/teams/133')) return fixture<T>('mlb', 'team-133-2026')
    if (p.endsWith('/v1/teams/history')) return fixture<T>('mlb', 'team-history-133')
    if (p.endsWith('/v1/teams/133/roster')) return fixture<T>('mlb', 'roster-133-2026')
    if (p.endsWith('/v1/teams/133/stats')) return fixture<T>('mlb', `team-yby-133-${q.get('group')}`)
    if (p.endsWith('/v1/schedule') && q.get('teamId') === '133') return fixture<T>('mlb', 'team-schedule-133-2026')
    if (p.endsWith('/v1/standings')) return fixture<T>('mlb', 'standings-mlb-2026')
    throw new Error(`no fixture for ${url}`)
  }
}

describe('team page (MLB Stats)', () => {
  const provider = new MlbStatsProvider(getLeague('mlb')!, new MlbStatsClient(new TtlCache(), fetcher()), NOW)

  it('Athletics 2026: info, standings line, a full season of games', async () => {
    const page = await provider.getTeamPage('ms-133', 2026)
    expect(page.team.name).toBe('Athletics')
    expect(page.venue).toMatch(/Sutter Health Park/)
    expect(page.group).toBe('American League West')
    expect(page.firstYear).toBe(1901)
    expect(page.standing?.groupName).toBeTruthy()
    const regular = page.games.filter((g) => g.gameType === 'regular')
    expect(regular.length).toBeGreaterThanOrEqual(160)
    expect(page.games.every((g) => g.away.team.id === 'ms-133' || g.home.team.id === 'ms-133')).toBe(true)
    expect(page.games.map((g) => g.startTime)).toEqual([...page.games.map((g) => g.startTime)].sort())
  })

  it('roster grouped pitchers first, with numbers and positions', async () => {
    const page = await provider.getTeamPage('ms-133', 2026)
    expect(page.roster!.length).toBeGreaterThan(25)
    expect(page.roster![0]!.group).toBe('pitchers')
    expect(page.roster!.some((p) => p.group === 'catchers' && p.position === 'C')).toBe(true)
  })

  it('season-by-season record back to 1901, with runs and old club names', async () => {
    const page = await provider.getTeamPage('ms-133', 2026)
    const h = page.history!
    expect(h[0]!.season).toBe(2026)
    expect(h.at(-1)!.season).toBe(1901)
    expect(new Set(h.map((r) => r.season)).size).toBe(h.length)
    expect(h.find((r) => r.season === 1901)).toMatchObject({ wins: 74, losses: 62, name: 'Philadelphia Athletics' })
    expect(h.find((r) => r.season === 1990)?.name).toBe('Oakland Athletics')
    expect(h[0]!.runsScored).toBeGreaterThan(0)
    expect(page.names?.map((n) => n.name)).toEqual(['Athletics', 'Oakland Athletics', 'Kansas City Athletics', 'Philadelphia Athletics'])
  })

  it('franchise names merge consecutive seasons with the same name', () => {
    const names = mapTeamNames(fixture<RawTeams>('mlb', 'team-history-133'))
    expect(names.at(-1)).toEqual({ since: 1901, name: 'Philadelphia Athletics' })
  })
})

describe('team page (sources without team endpoints)', () => {
  const team = (id: string) => ({ id, league: 'cze' as const, name: id, shortName: id, abbreviation: id })
  const game = (away: string, as: number, home: string, hs: number): Game =>
    ({
      id: `g-${away}-${home}-${as}`,
      league: 'cze',
      gameType: 'regular',
      startTime: '2026-05-01T10:00:00Z',
      startTimeTbd: false,
      officialDate: '2026-05-01',
      status: 'final',
      statusDetail: 'Final',
      away: { team: team(away), score: as },
      home: { team: team(home), score: hs },
      scheduledInnings: 9
    }) as Game

  it('a season line comes from the final games', () => {
    const r = seasonRecord([game('a', 5, 'b', 3), game('b', 2, 'a', 1), game('c', 0, 'b', 7)], 'a', 2026)
    expect(r).toEqual({ season: 2026, wins: 1, losses: 1, pct: '.500', runsScored: 6, runsAllowed: 5 })
    expect(seasonRecord([], 'a', 2026)).toBeNull()
  })
})

describe('replay (MLB Stats feed)', () => {
  const feed = fixture<RawFeed>('mlb', 'feed-851496-final')
  const steps = mapReplay(feed)

  it('walks every plate appearance, pitch by pitch', () => {
    const plays = steps.filter((s) => s.kind === 'play')
    expect(plays.length).toBe(feed.liveData.plays.allPlays.length)
    expect(steps.filter((s) => s.kind === 'pitch').length).toBeGreaterThan(plays.length)
    expect(steps.every((s) => s.balls <= 3 && s.strikes <= 2 && s.outs <= 3)).toBe(true)
  })

  it('ends on the final score and never runs the score backwards', () => {
    const ls = feed.liveData.linescore.teams
    expect(steps.at(-1)).toMatchObject({ away: ls!.away.runs, home: ls!.home.runs })
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.away).toBeGreaterThanOrEqual(steps[i - 1]!.away)
      expect(steps[i]!.home).toBeGreaterThanOrEqual(steps[i - 1]!.home)
    }
  })

  it('clears the bases at each new half-inning and after the third out', () => {
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1]!
      const b = steps[i]!
      if (a.inning !== b.inning || a.half !== b.half) expect(Object.keys(b.bases)).toHaveLength(0)
      if (b.kind === 'play' && b.outs === 3) expect(Object.keys(b.bases)).toHaveLength(0)
    }
    // Runners show up somewhere in a nine-inning game.
    expect(steps.some((s) => s.bases.first || s.bases.second || s.bases.third)).toBe(true)
  })
})

describe('team pages built from results (WBSC, BSM)', () => {
  const team = (id: string, name: string) => ({ id, league: 'cze' as const, name, shortName: name, abbreviation: name.slice(0, 3).toUpperCase() })
  const game = (season: number, home: ReturnType<typeof team>, away: ReturnType<typeof team>, hs: number, as: number) =>
    ({ id: `g-${season}-${home.id}-${away.id}-${hs}`, startTime: `${season}-05-01T15:00:00Z`, status: 'final', home: { team: home, score: hs }, away: { team: away, score: as } }) as unknown as Game
  const a26 = team('cze-t1', 'Draci Brno')
  const a25 = team('cze-t9', 'Draci Brno')
  const b = team('cze-t2', 'Arrows Ostrava')
  const src: TeamPageSource = {
    league: 'cze',
    seasons: async () => ({ league: 'cze', current: 2026, seasons: [{ season: 2026, label: '2026' }, { season: 2025, label: '2025' }] }),
    games: async (y) => (y === 2026 ? [game(2026, a26, b, 5, 2), game(2026, b, a26, 3, 1)] : [game(2025, a25, b, 4, 0)]),
    standings: async () => {
      throw new Error('none')
    }
  }

  it('leaves the history out of the page and builds it apart, linking renumbered clubs by name', async () => {
    const page = await buildTeamPage(src, 'cze-t1')
    expect(page.team.name).toBe('Draci Brno')
    expect(page.games).toHaveLength(2)
    expect(page.history).toBeUndefined()
    const history = await buildTeamHistory(src, 'cze-t1')
    expect(history.map((h) => [h.season, h.wins, h.losses])).toEqual([
      [2026, 1, 1],
      [2025, 1, 0]
    ])
    await expect(buildTeamHistory(src, 'cze-t404')).resolves.toEqual([])
  })
})
