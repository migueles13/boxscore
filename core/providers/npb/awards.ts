/**
 * NPB season awards from npb.jp's award pages (`/award/{year}/cl.html`, `pl.html`, `glove.html`,
 * `shosawa.html`, since 2002). The pages are Japanese: only numbers and codes are read (player id,
 * team logo code) and the award labels are matched against a fixed list. Names come from the
 * player register or the English player page, never from these pages.
 */
import type { AwardSection, AwardWinner, SeasonAward } from '@shared/types'
import type { LeagueId } from '@shared/leagues'
import { franchiseKey, npbTeam } from './teams'

export const NPB_AWARDS_FIRST = 2002
export const NPB_AWARD_PAGES = ['cl', 'pl', 'glove', 'shosawa'] as const
export type NpbAwardPage = (typeof NPB_AWARD_PAGES)[number]

export interface NpbAwardEntry {
  /** Award key from AWARDS ("mvp", "bestnine"...). */
  key: string
  /** "CL" / "PL" (Sawamura and Shoriki are for all of NPB). */
  side?: 'CL' | 'PL'
  position?: string
  /** Empty for a manager (npb.jp gives no id). */
  npbId: string
  teamKey?: string
}

interface AwardDef {
  key: string
  name: string
  test: RegExp
  section: 'major' | 'titles'
}

/** Labels with spaces and "賞" removed. Anything not listed (special prizes, umpires) is left out. */
const AWARDS: AwardDef[] = [
  { key: 'mvp', name: 'Most Valuable Player', test: /^最優秀選手$/, section: 'major' },
  { key: 'roy', name: 'Rookie of the Year', test: /^最優秀新人$/, section: 'major' },
  { key: 'moy', name: 'Manager of the Year', test: /^最優秀監督$/, section: 'major' },
  { key: 'champmgr', name: 'Pennant-Winning Manager', test: /^優勝監督$/, section: 'major' },
  { key: 'comeback', name: 'Comeback Player of the Year', test: /^カムバック(選手)?$/, section: 'major' },
  { key: 'rookiesp', name: 'Special Rookie Award', test: /^新人選手特別$/, section: 'major' },
  { key: 'sawamura', name: 'Eiji Sawamura Award', test: /^沢村栄治$/, section: 'major' },
  { key: 'shoriki', name: 'Matsutaro Shoriki Award', test: /^正力松太郎$/, section: 'major' },
  { key: 'avg', name: 'Batting Champion', test: /^首位打者$/, section: 'titles' },
  { key: 'hr', name: 'Home Run Leader', test: /^最多本塁打(者)?$/, section: 'titles' },
  { key: 'rbi', name: 'RBI Leader', test: /^最多打点(者)?$/, section: 'titles' },
  { key: 'h', name: 'Hits Leader', test: /^最多安打(者)?$/, section: 'titles' },
  { key: 'sb', name: 'Stolen Base Leader', test: /^最多盗塁(者)?$/, section: 'titles' },
  { key: 'obp', name: 'On-Base Percentage Leader', test: /^最高出塁率(者)?$/, section: 'titles' },
  { key: 'w', name: 'Wins Leader', test: /^最多勝利投手$/, section: 'titles' },
  { key: 'era', name: 'ERA Champion', test: /^最優秀防御率投手$/, section: 'titles' },
  { key: 'so', name: 'Strikeout Leader', test: /^最多(三振奪取|奪三振)投手$/, section: 'titles' },
  { key: 'sv', name: 'Saves Leader', test: /^最多セーブ投手$/, section: 'titles' },
  { key: 'hld', name: 'Best Middle Reliever', test: /^最優秀中継ぎ投手$/, section: 'titles' },
  { key: 'pct', name: 'Best Winning Percentage', test: /^(勝率第一位投手|最優秀投手)$/, section: 'titles' }
]

const POSITIONS: Record<string, string> = {
  投手: 'P',
  捕手: 'C',
  一塁手: '1B',
  二塁手: '2B',
  三塁手: '3B',
  遊撃手: 'SS',
  外野手: 'OF',
  指名打者: 'DH'
}

const clean = (s: string): string => s.replace(/<[^>]*>/g, '').replace(/[\s　]+/g, '').replace(/賞/g, '')

/** One award page -> entries. `page` decides the side (cl / pl) or how to read it (glove: by section). */
export function parseNpbAwardPage(html: string, page: NpbAwardPage): NpbAwardEntry[] {
  const out: NpbAwardEntry[] = []
  // Gold Glove: the page is cut in a Central and a Pacific half by their <h5> headings.
  const marks: { at: number; side: 'CL' | 'PL' }[] = []
  for (const m of html.matchAll(/<h5>[\s\S]*?<\/h5>/g)) {
    if (/セントラル/.test(m[0])) marks.push({ at: m.index ?? 0, side: 'CL' })
    else if (/パシフィック/.test(m[0])) marks.push({ at: m.index ?? 0, side: 'PL' })
  }
  // A unit is a link to the player's page, or a plain <div> for a manager (no id: team only).
  const unitRe = /<(?:a href="(?:https?:\/\/npb\.jp)?\/bis\/players\/(\d{6,10})\.html"|div)[^>]*class="player_unit[^"]*"[^>]*>([\s\S]*?)<\/dl>/g
  for (const m of html.matchAll(unitRe)) {
    const npbId = m[1] ?? ''
    const body = m[2] ?? ''
    const label = clean(/<h6>([\s\S]*?)<\/h6>/.exec(body)?.[1] ?? '')
    const code = /logo_([a-z]+)_l\.(?:gif|png)/i.exec(body)?.[1]
    const teamKey = code ? (franchiseKey(code) ?? undefined) : undefined
    const at = m.index ?? 0
    let entry: Omit<NpbAwardEntry, 'npbId'> | null = null
    if (page === 'glove') {
      const side = [...marks].reverse().find((x) => x.at < at)?.side
      const position = POSITIONS[label]
      if (side && position) entry = { key: 'glove', side, position }
    } else {
      const side = page === 'cl' ? 'CL' : page === 'pl' ? 'PL' : undefined
      const best = /^ベスト(ナイン|DH)[（(](.+?)[）)]$/.exec(label)
      if (best) {
        const position = POSITIONS[best[2] ?? '']
        if (position && side) entry = { key: 'bestnine', side, position }
      } else {
        const def = AWARDS.find((a) => a.test.test(label))
        if (def) entry = { key: def.key, ...(side ? { side } : {}) }
      }
    }
    if (entry && (npbId || teamKey)) out.push({ ...entry, npbId, ...(teamKey ? { teamKey } : {}) })
  }
  return out
}

const SIDE_NAME = { CL: 'Central League', PL: 'Pacific League' } as const
const POSITION_ORDER = ['P', 'C', '1B', '2B', '3B', 'SS', 'OF', 'DH']

/** Entries of all pages -> sections. `names` gives the player behind an npb.jp id (no name: team only). */
export function npbAwardSections(league: LeagueId, season: number, entries: NpbAwardEntry[], names: Map<string, { id: string; name: string }>): AwardSection[] {
  const winner = (e: NpbAwardEntry): AwardWinner => {
    const player = e.npbId ? names.get(e.npbId) : undefined
    return {
      ...(player ? { player } : {}),
      ...(e.teamKey ? { team: npbTeam(league, false, e.teamKey, season) } : {}),
      ...(e.position ? { position: e.position } : {})
    }
  }
  const group = (key: string, name: string, side?: 'CL' | 'PL'): SeasonAward | null => {
    const list = entries.filter((e) => e.key === key && e.side === side)
    if (!list.length) return null
    const winners = list.map(winner).filter((w) => w.player || w.team)
    if (key === 'bestnine' || key === 'glove') winners.sort((a, b) => POSITION_ORDER.indexOf(a.position ?? '') - POSITION_ORDER.indexOf(b.position ?? ''))
    return winners.length ? { id: `npb-${key}${side ? `-${side.toLowerCase()}` : ''}`, name, ...(side ? { side: SIDE_NAME[side] } : {}), winners } : null
  }
  const both = (key: string, name: string): SeasonAward[] => [group(key, name, 'CL'), group(key, name, 'PL'), group(key, name)].filter((a): a is SeasonAward => a !== null)
  const sections: AwardSection[] = [
    { title: 'Major awards', layout: 'cards', awards: AWARDS.filter((a) => a.section === 'major').flatMap((a) => both(a.key, a.name)) },
    { title: 'Title holders', layout: 'cards', awards: AWARDS.filter((a) => a.section === 'titles').flatMap((a) => both(a.key, a.name)) },
    { title: 'Best Nine', layout: 'positions', awards: both('bestnine', 'Best Nine') },
    { title: 'Golden Glove', layout: 'positions', awards: both('glove', 'Golden Glove') }
  ]
  return sections.filter((s) => s.awards.length)
}
