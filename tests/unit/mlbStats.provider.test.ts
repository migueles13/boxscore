import { describe, expect, it } from 'vitest'
import { getLeague } from '@shared/leagues'
import { TtlCache } from '../../core/lib/cache'
import { MlbStatsClient } from '../../core/providers/mlbStats/client'
import { MlbStatsProvider } from '../../core/providers/mlbStats/provider'
import { ProviderRegistry } from '../../core/providers/registry'
import { getScheduleDay } from '../../core/services/schedule'
import { fixture } from './fixtures'

/** Fake fetcher that answers from recorded fixtures by URL. */
function fixtureFetcher(calls: string[] = []) {
  return async <T>(url: string): Promise<T> => {
    calls.push(url)
    const u = new URL(url)
    const p = u.pathname
    const q = u.searchParams
    let name: string | undefined
    if (p.endsWith('/v1/schedule')) name = `schedule-sport${q.get('sportId')}-${q.get('date')}`
    else if (p.endsWith('/v1/league')) name = q.get('sportId') === '17' ? 'league-sport17' : 'league-mlb'
    else if (p.endsWith('/v1/standings')) name = `standings-${q.get('leagueId') === '103,104' ? 'mlb' : q.get('leagueId')}-${q.get('season')}`
    else if (p.endsWith('/v1/teams')) name = `teams-sport${q.get('sportId')}-${q.get('season')}`
    else if (/\/feed\/live$/.test(p)) name = `feed-${p.split('/')[4]}-final`
    else if (/\/linescore$/.test(p)) name = `linescore-${p.split('/')[4]}-final`
    else if (/\/boxscore$/.test(p)) name = `boxscore-${p.split('/')[4]}-final`
    if (!name) throw new Error(`no fixture for ${url}`)
    return fixture<T>('mlb', name)
  }
}

const NOW = () => new Date('2026-12-10T21:00:00Z')

describe('MlbStatsProvider (fixtures)', () => {
  const calls: string[] = []
  const client = new MlbStatsClient(new TtlCache(), fixtureFetcher(calls))
  const lidom = new MlbStatsProvider(getLeague('lidom')!, client, NOW)

  it('filters the shared winter schedule down to its league', async () => {
    const games = await lidom.getSchedule('2026-12-09')
    expect(games).toHaveLength(3)
    expect(games.every((g) => g.league === 'lidom')).toBe(true)
  })

  it('reuses one cached schedule request for every winter league', async () => {
    const lvbp = new MlbStatsProvider(getLeague('lvbp')!, client, NOW)
    const before = calls.length
    await lvbp.getSchedule('2026-12-09')
    expect(calls.length).toBe(before)
  })

  it('reads game detail and boxscore by namespaced id', async () => {
    const d = await lidom.getGameDetail('ms-851496')
    expect(d.game.home.team.name).toBe('Gigantes del Cibao')
    const box = await lidom.getBoxscore('ms-851496')
    expect(box.away.batters.length).toBeGreaterThanOrEqual(9)
    await expect(lidom.getGameDetail('npb-123')).rejects.toThrow(/Unknown game/)
  })

  it('standings and teams default to the current season', async () => {
    const s = await lidom.getStandings()
    expect(s.season).toBe(2026)
    expect(s.groups[0]?.rows).toHaveLength(6)
    const teams = await lidom.getTeams()
    expect(teams.map((t) => t.abbreviation).sort()).toEqual(['AGU', 'ESC', 'EST', 'GIG', 'LIC', 'TOR'])
  })

  it('MLB teams include the Athletics (id 133)', async () => {
    const mlb = new MlbStatsProvider(getLeague('mlb')!, client, NOW)
    const teams = await mlb.getTeams(2026)
    expect(teams).toHaveLength(30)
    expect(teams.find((t) => t.id === 'ms-133')?.name).toBe('Athletics')
  })
})

describe('schedule service', () => {
  it('merges leagues and keeps going when one fails', async () => {
    const registry = new ProviderRegistry(new MlbStatsClient(new TtlCache(), fixtureFetcher()), new TtlCache(), NOW)
    const day = await getScheduleDay(registry, '2026-12-09', ['lidom', 'lvbp', 'mlb', 'cpbl'])
    expect(day.games.filter((g) => g.league === 'lidom')).toHaveLength(3)
    expect(day.games.filter((g) => g.league === 'lvbp')).toHaveLength(2)
    // MLB has no fixture for this date -> soft error; Taiwan has no source -> skipped.
    expect(day.errors.map((e) => e.league)).toEqual(['mlb'])
  })
})
