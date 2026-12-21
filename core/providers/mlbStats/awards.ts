/**
 * Season awards from the MLB Stats API (`v1/awards/{id}/recipients?season=`): a curated list for
 * the majors, and for the other competitions (winter leagues, minors, WBC, Caribbean Series) the
 * award catalogue (`v1/awards`) filtered by league. Pure mapping, tested with fixtures.
 */
import type { LeagueDef } from '@shared/leagues'
import type { AwardSection, AwardWinner, SeasonAward, TeamRef } from '@shared/types'
import type { RawAwardCatalogue, RawSeasonAwards } from './raw'

export interface AwardSpec {
  id: string
  name: string
  side?: string
}

export interface SectionSpec {
  title: string
  layout: AwardSection['layout']
  awards: AwardSpec[]
}

const AL = 'American League'
const NL = 'National League'
const pair = (al: string, nl: string, name: string): AwardSpec[] => [
  { id: al, name, side: AL },
  { id: nl, name, side: NL }
]

/** The majors: what is shown, in this order (older seasons simply have fewer). */
export const MLB_AWARD_SECTIONS: SectionSpec[] = [
  {
    title: 'Major awards',
    layout: 'cards',
    awards: [
      ...pair('ALMVP', 'NLMVP', 'Most Valuable Player'),
      ...pair('ALCY', 'NLCY', 'Cy Young Award'),
      ...pair('ALROY', 'NLROY', 'Rookie of the Year'),
      ...pair('ALMOY', 'NLMOY', 'Manager of the Year'),
      ...pair('ALREL', 'NLREL', 'Reliever of the Year'),
      ...pair('ALHAA', 'NLHAA', 'Hank Aaron Award'),
      ...pair('ALCPOY', 'NLCPOY', 'Comeback Player of the Year'),
      // Before the MVP (1931): the Chalmers Award (1911-14) and the League Awards (1922-29).
      ...pair('ALCHALM', 'NLCHALM', 'Chalmers Award'),
      ...pair('ALAWARD', 'NLAWARD', 'League Award')
    ]
  },
  {
    title: 'Postseason and All-Star Game',
    layout: 'cards',
    awards: [
      { id: 'WSMVP', name: 'World Series MVP' },
      ...pair('ALCSMVP', 'NLCSMVP', 'LCS MVP'),
      { id: 'ASMVP', name: 'All-Star Game MVP' },
      { id: 'HRDERBYWIN', name: 'Home Run Derby' }
    ]
  },
  {
    title: 'More honours',
    layout: 'cards',
    awards: [
      ...pair('ALPG', 'NLPG', 'Platinum Glove'),
      { id: 'MLBRC', name: 'Roberto Clemente Award' },
      { id: 'DHOY', name: 'Outstanding Designated Hitter' }
    ]
  },
  { title: 'Gold Glove', layout: 'positions', awards: pair('ALGG', 'NLGG', 'Gold Glove') },
  { title: 'Silver Slugger', layout: 'positions', awards: pair('ALSS', 'NLSS', 'Silver Slugger') },
  {
    title: 'All-MLB Team',
    layout: 'roster',
    awards: [
      { id: 'MLBAFIRST', name: 'First Team' },
      { id: 'MLBSECOND', name: 'Second Team' }
    ]
  },
  { title: 'All-Stars', layout: 'roster', awards: pair('ALAS', 'NLAS', 'All-Stars') }
]

/** Minor leagues by MLB Stats league id (for the side of an award when a level has two leagues). */
const MINOR_LEAGUE_NAMES: Record<number, string> = {
  117: 'International League',
  112: 'Pacific Coast League',
  113: 'Eastern League',
  111: 'Southern League',
  109: 'Texas League',
  116: 'South Atlantic League',
  118: 'Midwest League',
  126: 'Northwest League',
  110: 'California League',
  122: 'Carolina League',
  123: 'Florida State League',
  121: 'Arizona Complex League',
  124: 'Florida Complex League',
  130: 'Dominican Summer League'
}

/** Weekly and monthly honours and one-game stars are left out: a season's awards only. */
const SKIP = /\b(week|month|top star|all-star game top)\b/i

/** League prefixes the catalogue puts in front of names ("DWL Finals MVP" -> "Finals MVP"). */
const PREFIX =
  /^(MiLB\.com\s+|MiLB\s+|Topps\s+|Baseball America\s+)?(INT|PCL|EAS|SOU|TEX|SAL|MID|NWL|CAL|CAR|FSL|ACL|AZL|FCL|GCL|DSL|DWL|VWL|PWL|ABL|WBC|Mexican Pacific League|Mexican Pacific|Caribbean Series|World Baseball Classic)\s+-?\s*/i

export function cleanAwardName(name: string): string {
  const m = PREFIX.exec(name)
  // Keep the publisher of third-party honours ("Topps", "Baseball America"), drop the league.
  const base = m ? `${m[1] && !/^MiLB/i.test(m[1]) ? m[1] : ''}${name.slice(m[0].length)}` : name
  const out = base
    .replace(/^MVP$/i, 'Most Valuable Player')
    // "Finals Most Valuable Player" -> "Finals MVP"; the plain award keeps its full name.
    .replace(/(.)\s*\bMost Valuable Player\b/i, '$1 MVP')
    .replace(/\s+/g, ' ')
    .trim()
  return out.charAt(0).toUpperCase() + out.slice(1)
}

/** Order inside the "Season awards" cards: MVP, finals MVP, pitcher, rookie, reliever, manager, the rest. */
function rank(name: string): number {
  const n = name.toLowerCase()
  if (/^most valuable player$/.test(n)) return 0
  if (/(final|championship|playoff|post-?season|series).*mvp|mvp.*(final|series)/.test(n)) return 1
  if (/^pool .* mvp$/.test(n)) return 1.5
  if (/pitcher/.test(n) && !/relie|setup/.test(n)) return 2
  if (/offensive|hitter|batting/.test(n)) return 2.5
  if (/rookie/.test(n)) return 3
  if (/relie|setup/.test(n)) return 4
  if (/manager|coach/.test(n)) return 5
  if (/prospect/.test(n)) return 6
  return 7
}

/** The awards to ask for in a non-MLB competition, from the catalogue. */
export function catalogueSpecs(league: LeagueDef, raw: RawAwardCatalogue | undefined): AwardSpec[] {
  const leagueIds = league.sourceLeagueIds ?? []
  const ids = new Set(leagueIds)
  const minors = league.group === 'minors'
  const two = leagueIds.length > 1
  const out: AwardSpec[] = []
  for (const a of raw?.awards ?? []) {
    const lid = a.league?.id
    const sid = a.sport?.id
    const mine = (lid !== undefined && ids.has(lid)) || (minors && lid === undefined && sid !== undefined && sid === league.sportId)
    if (!mine || !a.id || !a.name || SKIP.test(a.name)) continue
    const side = two && lid !== undefined ? MINOR_LEAGUE_NAMES[lid] : undefined
    out.push({ id: a.id, name: cleanAwardName(a.name), ...(side ? { side } : {}) })
  }
  return out
}

/**
 * Winners of one award in one season. Winter competitions are labelled by the year they start,
 * and the API sometimes files the previous winter's award under the same number: an award given
 * before July of that year belongs to the season before.
 */
export function mapWinners(league: LeagueDef, season: number, raw: RawSeasonAwards | undefined): AwardWinner[] {
  const winter = league.seasons.labelStyle !== 'year'
  const out: AwardWinner[] = []
  const seen = new Set<string>()
  for (const a of raw?.awards ?? []) {
    if (a.season && Number(a.season) !== season) continue
    if (winter && a.date && a.date < `${season}-07-01`) continue
    const p = a.player
    const key = `${p?.id ?? ''}-${a.team?.id ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    const team = a.team?.id && a.team.name ? teamOf(league, a.team) : undefined
    const pos = p?.primaryPosition?.abbreviation
    out.push({
      ...(p?.id && p.nameFirstLast ? { player: { id: `ms-${p.id}`, name: p.nameFirstLast } } : {}),
      ...(team ? { team } : {}),
      ...(pos && pos !== 'X' ? { position: pos } : {})
    })
  }
  return out.filter((w) => w.player || w.team)
}

function teamOf(league: LeagueDef, t: NonNullable<NonNullable<RawSeasonAwards['awards']>[number]['team']>): TeamRef {
  const name = t.name ?? ''
  return {
    id: `ms-${t.id}`,
    league: league.id,
    name,
    shortName: t.teamName ?? name,
    abbreviation: t.abbreviation ?? name.slice(0, 3).toUpperCase(),
    logoUrl: `logo://team/ms-${t.id}`
  }
}

const POSITION_ORDER = ['P', 'SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'OF', 'DH', 'UT']
const posRank = (p?: string): number => {
  const i = POSITION_ORDER.indexOf(p ?? '')
  return i < 0 ? 99 : i
}

/** Sections with the awards that have winners (empty awards and sections dropped). */
export function buildSections(specs: SectionSpec[], winners: Map<string, AwardWinner[]>): AwardSection[] {
  const out: AwardSection[] = []
  for (const s of specs) {
    const awards: SeasonAward[] = []
    for (const a of s.awards) {
      let w = winners.get(a.id) ?? []
      if (!w.length) continue
      if (s.layout !== 'cards') w = [...w].sort((x, y) => posRank(x.position) - posRank(y.position) || (x.player?.name ?? '').localeCompare(y.player?.name ?? ''))
      awards.push({ id: a.id, name: a.name, ...(a.side ? { side: a.side } : {}), winners: w })
    }
    if (awards.length) out.push({ title: s.title, layout: s.layout, awards })
  }
  return out
}

/** A non-MLB competition: single-winner awards as cards (MVP first), long lists as rosters. */
export function catalogueSections(specs: AwardSpec[], winners: Map<string, AwardWinner[]>): AwardSection[] {
  const cards: AwardSpec[] = []
  const rosters: AwardSpec[] = []
  for (const a of specs) {
    const n = winners.get(a.id)?.length ?? 0
    if (!n) continue
    if (n > 4 || /all-?star|all-tournament|team/i.test(a.name)) rosters.push(a)
    else cards.push(a)
  }
  cards.sort((a, b) => rank(a.name) - rank(b.name) || (a.side ?? '').localeCompare(b.side ?? '') || a.name.localeCompare(b.name))
  rosters.sort((a, b) => a.name.localeCompare(b.name))
  return buildSections(
    [
      { title: 'Season awards', layout: 'cards', awards: cards },
      { title: 'All-Star teams', layout: 'roster', awards: rosters }
    ],
    winners
  )
}
