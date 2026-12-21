import type { LeagueId } from '@shared/leagues'
import type { TeamRef } from '@shared/types'
import { logoSources } from '../../services/logoSources'

/**
 * The ten KBO franchises, keyed by the site's team code (logo file names: HT, SS, OB...).
 * Names as the site writes them ("SSG", "NEXEN") point to the franchise; `former` keeps
 * the names of earlier eras (SK Wyverns became SSG Landers in 2021).
 */
interface KboFranchise {
  code: string
  name: string
  shortName: string
  abbreviation: string
  locationName: string
  /** Names on the site, upper case. */
  aliases: string[]
  former?: { until: number; name: string; abbreviation: string }[]
  /** Brand colours: the logos are small bitmaps. */
  colours: string[]
}

const FRANCHISES: KboFranchise[] = [
  { code: 'HT', name: 'KIA Tigers', shortName: 'Tigers', abbreviation: 'KIA', locationName: 'Gwangju', aliases: ['KIA'], colours: ['#EA0029', '#06141F'] },
  { code: 'SS', name: 'Samsung Lions', shortName: 'Lions', abbreviation: 'SAM', locationName: 'Daegu', aliases: ['SAMSUNG'], colours: ['#074CA1', '#C0C0C0'] },
  { code: 'LG', name: 'LG Twins', shortName: 'Twins', abbreviation: 'LG', locationName: 'Seoul', aliases: ['LG'], colours: ['#C30452', '#1A1A1A'] },
  { code: 'OB', name: 'Doosan Bears', shortName: 'Bears', abbreviation: 'DOO', locationName: 'Seoul', aliases: ['DOOSAN'], colours: ['#131230', '#ED1C24'] },
  { code: 'KT', name: 'KT Wiz', shortName: 'Wiz', abbreviation: 'KT', locationName: 'Suwon', aliases: ['KT'], colours: ['#EB1C24', '#000000'] },
  {
    code: 'SK',
    name: 'SSG Landers',
    shortName: 'Landers',
    abbreviation: 'SSG',
    locationName: 'Incheon',
    aliases: ['SSG', 'SK'],
    former: [{ until: 2021, name: 'SK Wyverns', abbreviation: 'SK' }],
    colours: ['#CE0E2D', '#FFB81C']
  },
  { code: 'LT', name: 'Lotte Giants', shortName: 'Giants', abbreviation: 'LOT', locationName: 'Busan', aliases: ['LOTTE'], colours: ['#041E42', '#D00F31'] },
  { code: 'HH', name: 'Hanwha Eagles', shortName: 'Eagles', abbreviation: 'HAN', locationName: 'Daejeon', aliases: ['HANWHA'], colours: ['#FC4E00', '#07111F'] },
  { code: 'NC', name: 'NC Dinos', shortName: 'Dinos', abbreviation: 'NC', locationName: 'Changwon', aliases: ['NC'], colours: ['#315288', '#AF917B'] },
  {
    code: 'WO',
    name: 'Kiwoom Heroes',
    shortName: 'Heroes',
    abbreviation: 'KIW',
    locationName: 'Seoul',
    aliases: ['KIWOOM', 'NEXEN', 'WOORI', 'HEROES'],
    former: [
      { until: 2010, name: 'Woori Heroes', abbreviation: 'WOO' },
      { until: 2019, name: 'Nexen Heroes', abbreviation: 'NEX' }
    ],
    colours: ['#820024', '#B07F4A']
  }
]

const BY_CODE = new Map(FRANCHISES.map((f) => [f.code, f]))
const BY_ALIAS = new Map(FRANCHISES.flatMap((f) => f.aliases.map((a) => [a, f] as const)))

/** Site team name ("DOOSAN") -> franchise code ("OB"), or null (All-Star sides, exhibitions with other clubs). */
export function kboCode(siteName: string): string | null {
  return BY_ALIAS.get(siteName.trim().toUpperCase())?.code ?? null
}

export const kboTeamId = (code: string): string => `kbo-${code.toLowerCase()}`
export const codeOfTeamId = (id: string): string | null => {
  const code = /^kbo-([a-z]{2})$/.exec(id)?.[1]?.toUpperCase()
  return code && BY_CODE.has(code) ? code : null
}

/** The fixed emblem (64 x 41 PNG): the site has no larger one. */
export const kboLogoUrl = (code: string): string => `https://6ptotvmi5753.edge.naverncp.com/KBO_IMAGE/eng/resources/images/ebl/regular/fixed/ebl_h47_${code}.png`

export const KBO_CODES = FRANCHISES.map((f) => f.code)

export function kboTeam(league: LeagueId, code: string, season: number): TeamRef {
  const f = BY_CODE.get(code)!
  const era = f.former?.find((x) => season < x.until)
  const id = kboTeamId(code)
  const logoUrl = kboLogoUrl(code)
  logoSources.register(id, logoUrl)
  logoSources.registerColours(id, f.colours)
  return {
    id,
    league,
    name: era?.name ?? f.name,
    shortName: era ? era.name.split(' ').at(-1)! : f.shortName,
    abbreviation: era?.abbreviation ?? f.abbreviation,
    locationName: f.locationName,
    logoUrl
  }
}

/** "JAMSIL" -> "Jamsil", "GOCHEOK" -> "Gocheok". */
export function venueName(site: string): string {
  if (/^gocheok\s*sky/i.test(site)) return 'Gocheok Sky Dome'
  return site.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}
