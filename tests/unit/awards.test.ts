import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getLeague, hasAwards } from '@shared/leagues'
import type { AwardWinner } from '@shared/types'
import { buildSections, catalogueSections, catalogueSpecs, cleanAwardName, mapWinners, MLB_AWARD_SECTIONS } from '../../core/providers/mlbStats/awards'
import type { RawAwardCatalogue, RawSeasonAwards } from '../../core/providers/mlbStats/raw'
import { npbAwardSections, parseNpbAwardPage } from '../../core/providers/npb/awards'
import { fixture } from './fixtures'

const mlb = getLeague('mlb')!
const npbHtml = (n: string) => readFileSync(`tests/fixtures/npb/${n}.html`, 'utf8')

describe('MLB Stats season awards', () => {
  it('maps winners with their team and position', () => {
    const mvp = mapWinners(mlb, 2025, fixture<RawSeasonAwards>('mlb', 'award-ALMVP-2025'))
    expect(mvp).toHaveLength(1)
    expect(mvp[0]?.player).toEqual({ id: 'ms-592450', name: 'Aaron Judge' })
    expect(mvp[0]?.team).toMatchObject({ id: 'ms-147', abbreviation: 'NYY', name: 'New York Yankees' })
    const gg = mapWinners(mlb, 2025, fixture<RawSeasonAwards>('mlb', 'award-ALGG-2025'))
    expect(gg).toHaveLength(10)
    expect(gg.find((w) => w.player?.name === 'Bobby Witt Jr.')?.position).toBe('SS')
  })

  it('builds the curated sections, AL and NL side by side, positions in fielding order', () => {
    const winners = new Map<string, AwardWinner[]>([
      ['ALMVP', mapWinners(mlb, 2025, fixture('mlb', 'award-ALMVP-2025'))],
      ['NLMVP', mapWinners(mlb, 2025, fixture('mlb', 'award-NLMVP-2025'))],
      ['ALGG', mapWinners(mlb, 2025, fixture('mlb', 'award-ALGG-2025'))],
      ['ALAS', mapWinners(mlb, 2025, fixture('mlb', 'award-ALAS-2025'))]
    ])
    const sections = buildSections(MLB_AWARD_SECTIONS, winners)
    expect(sections.map((s) => s.title)).toEqual(['Major awards', 'Gold Glove', 'All-Stars'])
    expect(sections[0]?.awards.map((a) => [a.name, a.side, a.winners[0]?.player?.name])).toEqual([
      ['Most Valuable Player', 'American League', 'Aaron Judge'],
      ['Most Valuable Player', 'National League', 'Shohei Ohtani']
    ])
    expect(sections[1]?.awards[0]?.winners.map((w) => w.position).slice(0, 3)).toEqual(['P', 'C', '1B'])
    expect(sections[2]?.layout).toBe('roster')
    expect(sections[2]?.awards[0]?.winners.length).toBeGreaterThan(30)
  })

  it('drops a winter award filed under the wrong winter (given before July of the season year)', () => {
    const lvbp = getLeague('lvbp')!
    const raw = fixture<RawSeasonAwards>('mlb', 'award-VWLPOY-2025')
    expect(raw.awards).toHaveLength(2)
    const w = mapWinners(lvbp, 2025, raw)
    expect(w.map((x) => x.player?.name)).toEqual(['Ricardo Sánchez'])
  })

  it('picks a competition’s awards from the catalogue, without weekly or monthly honours', () => {
    const cat = fixture<RawAwardCatalogue>('mlb', 'award-catalogue')
    const lidom = catalogueSpecs(getLeague('lidom')!, cat)
    expect(lidom.map((a) => a.id).sort()).toEqual(['DWLFMVP', 'DWLMOY', 'DWLMVP', 'DWLPOY', 'DWLROY'])
    expect(lidom.find((a) => a.id === 'DWLFMVP')?.name).toBe('Finals MVP')
    const aaa = catalogueSpecs(getLeague('milb-aaa')!, cat)
    expect(aaa.some((a) => /week|month/i.test(a.name))).toBe(false)
    expect(aaa.find((a) => a.id === 'ILMVP')).toMatchObject({ name: 'Most Valuable Player', side: 'International League' })
    expect(aaa.find((a) => a.id === 'PCLMVP')?.side).toBe('Pacific Coast League')
    const wbc = catalogueSpecs(getLeague('wbc')!, cat)
    expect(wbc.find((a) => a.id === 'WBCMVPA')?.name).toBe('Pool A MVP')
  })

  it('cleans catalogue names', () => {
    expect(cleanAwardName('VWL Most Valuable Player')).toBe('Most Valuable Player')
    expect(cleanAwardName('Mexican Pacific League Rookie of the Year')).toBe('Rookie of the Year')
    expect(cleanAwardName('PWL Finals Most Valuable Player')).toBe('Finals MVP')
    expect(cleanAwardName('Caribbean Series All-Star')).toBe('All-Star')
    expect(cleanAwardName('Baseball America Triple-A All-Star')).toBe('Baseball America Triple-A All-Star')
  })

  it('puts the MVP first and long lists in a roster section', () => {
    // The recorded fixtures are the Caribbean Series' (league 162), no longer in the app.
    const car = { ...getLeague('abl')!, sourceLeagueIds: [162] }
    const specs = catalogueSpecs(car, fixture('mlb', 'award-catalogue'))
    const winners = new Map<string, AwardWinner[]>([
      ['CSAS', mapWinners(car, 2025, fixture('mlb', 'award-CSAS-2025'))],
      ['CSMOY', [{ player: { id: 'ms-1', name: 'A Manager' } }]],
      ['CSMVP', [{ player: { id: 'ms-2', name: 'A Player' } }]]
    ])
    const sections = catalogueSections(specs, winners)
    expect(sections.map((s) => [s.title, s.awards.map((a) => a.name)])).toEqual([
      ['Season awards', ['Most Valuable Player', 'Manager of the Year']],
      ['All-Star teams', ['All-Star']]
    ])
  })
})

describe('NPB season awards (npb.jp)', () => {
  it('reads the league page: voted awards, titles, Best Nine; managers without id keep the team', () => {
    const e = parseNpbAwardPage(npbHtml('award-2025-cl'), 'cl')
    expect(e.find((x) => x.key === 'mvp')).toEqual({ key: 'mvp', side: 'CL', npbId: '41045153', teamKey: 't' })
    expect(e.find((x) => x.key === 'moy')).toMatchObject({ npbId: '', teamKey: 't' })
    expect(e.filter((x) => x.key === 'bestnine').map((x) => x.position)).toEqual(['P', 'C', '1B', '2B', '3B', 'SS', 'OF', 'OF', 'OF'])
    expect(e.every((x) => x.side === 'CL')).toBe(true)
  })

  it('splits the Golden Glove page into Central and Pacific', () => {
    const e = parseNpbAwardPage(npbHtml('award-2025-glove'), 'glove')
    expect(e.filter((x) => x.side === 'CL')).toHaveLength(9)
    expect(e.filter((x) => x.side === 'PL').length).toBeGreaterThanOrEqual(9)
    expect(e[0]).toMatchObject({ key: 'glove', side: 'CL', position: 'P', npbId: '13315153' })
  })

  it('reads the Sawamura award and the 2008 Pacific page (old labels, old team codes)', () => {
    const s = parseNpbAwardPage(npbHtml('award-2025-shosawa'), 'shosawa')
    expect(s.find((x) => x.key === 'sawamura')?.side).toBeUndefined()
    const pl = parseNpbAwardPage(npbHtml('award-2008-pl'), 'pl')
    expect(pl.find((x) => x.key === 'mvp')?.teamKey).toBe('e')
    expect(pl.some((x) => x.teamKey === 'b')).toBe(true) // "bs" (Orix until 2018)
    expect(pl.filter((x) => x.key === 'bestnine').length).toBeGreaterThanOrEqual(10)
  })

  it('builds sections with English names only', () => {
    const entries = ['cl', 'glove'].flatMap((p) => parseNpbAwardPage(npbHtml(`award-2025-${p}`), p as 'cl' | 'glove'))
    const names = new Map([['41045153', { id: 'npb-p41045153', name: 'Teruaki Sato' }]])
    const sections = npbAwardSections('npb', 2025, entries, names)
    expect(sections.map((s) => s.title)).toEqual(['Major awards', 'Title holders', 'Best Nine', 'Golden Glove'])
    const mvp = sections[0]?.awards[0]
    expect(mvp).toMatchObject({ name: 'Most Valuable Player', side: 'Central League' })
    expect(mvp?.winners[0]?.player?.name).toBe('Teruaki Sato')
    expect(mvp?.winners[0]?.team?.name).toMatch(/Hanshin/)
    expect(JSON.stringify(sections)).not.toMatch(/[぀-ヿ一-鿿]/)
  })

  it('is offered for the NPB and MLB Stats leagues, not for sources without awards', () => {
    expect(['mlb', 'npb', 'lidom', 'wbc', 'milb-aaa'].map((id) => hasAwards(getLeague(id)!))).toEqual([true, true, true, true, true])
    expect(['cuba', 'ned', 'dbl', 'npb-farm'].map((id) => hasAwards(getLeague(id)!))).toEqual([false, false, false, false])
  })
})
