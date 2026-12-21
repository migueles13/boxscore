import { describe, expect, it } from 'vitest'
import { getLeague } from '@shared/leagues'
import { TtlCache } from '../../core/lib/cache'
import { MlbStatsClient } from '../../core/providers/mlbStats/client'
import { MlbStatsProvider } from '../../core/providers/mlbStats/provider'
import { fixture } from './fixtures'

/** Answers the history requests from recorded fixtures (see `record-fixtures.ts history`). */
function historyFetcher() {
  return async <T>(url: string): Promise<T> => {
    const u = new URL(url)
    const q = u.searchParams
    const p = u.pathname
    if (p.endsWith('/v1/league')) return fixture<T>('mlb', q.get('sportId') === '17' ? 'league-sport17' : 'league-mlb')
    if (p.endsWith('/v1/schedule') && q.get('season')?.includes(',')) {
      const first = q.get('season')!.split(',')[0]
      return fixture<T>('mlb', `history-${q.get('sportId')}-${q.get('leagueId')!.replace(',', '_')}-${first}`)
    }
    const award = /\/v1\/awards\/(\w+)\/recipients$/.exec(p)
    if (award) return fixture<T>('mlb', `award-${award[1]}`)
    if (p.endsWith('/v1/standings') && q.get('fields')?.includes('divisionChamp')) {
      try {
        return fixture<T>('mlb', `divchamp-${q.get('season')}`)
      } catch {
        return { records: [] } as T
      }
    }
    throw new Error(`no fixture for ${url}`)
  }
}

const NOW = () => new Date('2026-12-11T12:00:00Z')
const provider = (league: string) => new MlbStatsProvider(getLeague(league)!, new MlbStatsClient(new TtlCache(), historyFetcher()), NOW)

describe('competition history (MLB Stats)', () => {
  it('lists every World Series champion with the runner-up, the score and the MVPs', async () => {
    const h = await provider('mlb').getLeagueHistory()
    expect(h.championLabel).toBe('World Series')
    expect(h.columns).toEqual(['WS MVP', 'AL MVP', 'NL MVP'])
    expect(h.seasons[0]?.season).toBe(2026)
    // No World Series in 1904 and 1994.
    expect(h.seasons.find((s) => s.season === 1994)?.champion).toBeUndefined()
    const s1987 = h.seasons.find((s) => s.season === 1987)!
    expect(s1987).toMatchObject({ champion: { name: 'Minnesota Twins' }, runnerUp: { name: 'St. Louis Cardinals' }, result: '4-3' })
    const s1910 = h.seasons.find((s) => s.season === 1910)!
    expect(s1910.champion?.name).toBe('Philadelphia Athletics')
    expect(h.seasons.filter((s) => s.champion).length).toBeGreaterThan(115)
    // The Yankees have the most titles.
    expect(h.titles[0]?.team.id).toBe('ms-147')
    expect(h.titles[0]?.count).toBeGreaterThanOrEqual(27)
  })

  it("gives the Athletics' titles: World Series, pennants and division titles", async () => {
    const titles = await provider('mlb').getTeamTitles('ms-133')
    expect(titles.find((t) => t.label === 'World Series titles')).toMatchObject({ count: 9 })
    expect(titles.find((t) => t.label === 'AL pennants')?.count).toBe(14)
    // Only the recorded seasons answer here: 2006, 2012, 2013, 2018 (wild card) and 2020.
    expect(titles.find((t) => t.label === 'Division titles')?.years).toBe('2006, 2012, 2013, 2020')
  })

  it('builds the LIDOM history from the postseason of every season, with MVPs', async () => {
    const h = await provider('lidom').getLeagueHistory()
    expect(h.columns).toEqual(['MVP', 'Finals MVP'])
    const champions = h.seasons.filter((s) => s.champion)
    expect(champions.length).toBeGreaterThan(15)
    expect(h.titles[0]!.count).toBeGreaterThanOrEqual(3)
    expect(h.seasons.find((s) => s.awards.some((a) => a.label === 'MVP'))).toBeDefined()
    const team = h.titles[0]!.team.id
    const titles = await provider('lidom').getTeamTitles(team)
    expect(titles[0]).toMatchObject({ label: 'LIDOM titles', count: h.titles[0]!.count })
  })
})

describe('history helpers', () => {
  it('matches clubs whose name only grew a sponsor or city', async () => {
    const { sameClubName } = await import('../../core/providers/history')
    expect(sameClubName('Tenerife Marlins', 'Tenerife Marlins Puerto Cruz')).toBe(true)
    expect(sameClubName('Curaçao Neptunus', 'Curacao Neptunus')).toBe(true)
    expect(sameClubName('Astros', 'Astros Valencia')).toBe(true)
    expect(sameClubName('HCAW', 'Hoofddorp Pioniers')).toBe(false)
  })

  it('reads the final when the last round also has a third-place series', async () => {
    const { finalOf } = await import('../../core/providers/history')
    const team = (id: string) => ({ id, league: 'cze' as const, name: id, shortName: id, abbreviation: id })
    const series = (name: string, a: string, b: string, wa: number, wb: number) => ({
      id: name, name, teams: [{ team: team(a), wins: wa, isWinner: wa > wb }, { team: team(b), wins: wb, isWinner: wb > wa }], games: []
    })
    const p = { league: 'cze', season: 2025, champion: team('Draci'), updatedAt: '', rounds: [{ id: 'f', name: 'Final', kind: 'series' as const, series: [series('Final', 'Draci', 'Hrosi', 4, 3), series('Third place', 'Tempo', 'Kotlarka', 2, 1)] }] }
    expect(finalOf(p as never)).toMatchObject({ champion: { id: 'Draci' }, runnerUp: { id: 'Hrosi' }, result: '4-3' })
  })
})
