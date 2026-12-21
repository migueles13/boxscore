/**
 * League registry: one entry per league the app knows about, ordered by the
 * priority defined in the plan (section 1). Colours are the league accent tokens.
 */

export type LeagueId =
  | 'mlb'
  | 'npb'
  | 'lidom'
  | 'lvbp'
  | 'lbprc'
  | 'lmp'
  | 'cuba'
  | 'abl'
  | 'ned'
  | 'cze'
  | 'gbr'
  | 'dbl'
  | 'col'
  | 'esp'
  | 'kbo'
  | 'cpbl'
  | 'milb-aaa'
  | 'milb-aa'
  | 'milb-higha'
  | 'milb-a'
  | 'milb-rk'
  | 'npb-farm'
  | 'wbc'

/**
 * Data source behind a league. `ms` = MLB Stats API, `wbsc` = the WBSC federation
 * stats platform (Spain, Czechia, Netherlands), `bsm` = the German federation's
 * Baseball-Softball-Manager, `cuba` = beisbolencuba.com (Serie Nacional).
 */
export type ProviderKey = 'ms' | 'npb' | 'kbo' | 'wbsc' | 'bsm' | 'cuba' | 'cpbl'

export type CountryCode =
  | 'US'
  | 'JP'
  | 'DO'
  | 'VE'
  | 'KR'
  | 'PR'
  | 'MX'
  | 'CU'
  | 'AU'
  | 'AZ'
  | 'NL'
  | 'CZ'
  | 'ES'
  | 'DE'
  | 'GB'
  | 'CO'
  | 'TW'
  | 'WORLD'

/**
 * How seasons are named. `year`: a calendar-year season. `span`: a winter season
 * that crosses New Year (season 2025 = "2025-26"). `next`: named after the year it
 * is played in (a season 2025 played in early 2026 is "2026").
 */
export type SeasonLabelStyle = 'year' | 'span' | 'next'

export interface SeasonInfo {
  labelStyle: SeasonLabelStyle
  /** Oldest season with data at the source (MLB Stats leagues; other sources list their editions). */
  first?: number
  /** Seasons inside the range that the source does not have. */
  missing?: number[]
  /** `span` leagues: seasons played within one calendar year (Cuba 2022-2024), labelled by that year. */
  oneYear?: number[]
  /** Only these seasons exist (tournaments held every few years, e.g. the WBC). */
  editions?: number[]
}

/**
 * Where a league lives in the app. `main`: the ranked league list (sidebar, Home).
 * `minors`: the Minors group under it (the sidebar only). `event`: a tournament
 * reached from its own card (the WBC).
 */
export type LeagueGroup = 'main' | 'minors' | 'event'

/** WBSC platform settings for one league. */
export interface WbscSource {
  host: string
  locale: string
  /** Any edition of the league: its "editions" page lists them all. */
  seedEvent: string
  /** Event keys of this league (other events of the same federation are ignored). */
  eventPattern: string
  /** Event keys to leave out (relegation rounds, softball...). */
  excludePattern?: string
}

export interface LeagueDef {
  id: LeagueId
  name: string
  shortName: string
  country: CountryCode
  /** 1 = MLB/NPB/WBC, 2 = LIDOM/LVBP/KBO, 3 = the rest. */
  tier: 1 | 2 | 3
  /** Defaults to `main`. */
  group?: LeagueGroup
  /** For minor leagues: the league whose system they belong to. */
  parent?: LeagueId
  /** Leagues inside a minor-league level, for the sidebar caption (e.g. "INT · PCL"). */
  members?: string
  provider: ProviderKey
  sportId?: number
  /** MLB Stats API league ids that make up this league. */
  sourceLeagueIds?: number[]
  /** The league's colour in the UI (lines, dots, text: lightened or darkened to stay readable). */
  accent: string
  /**
   * The league's own brand colours (main, second), as fills: the stripe and glow of its pages
   * (phase 15). Taken from the league's site and logo, or the national colours when it has none.
   */
  brand: readonly [string, string]
  /** Rough season window, used when the source has no season dates. Months are 1-12. */
  approxSeason: { startMonth: number; endMonth: number }
  /** Teams above this line in the standings make the playoffs (when the format is a simple cut). */
  playoffSpots?: number
  /** Whether the provider for this league is implemented yet. */
  available: boolean
  seasons: SeasonInfo
  /** Search term for highlight videos on YouTube (used when the source has none). */
  highlightsQuery?: string
  wbsc?: WbscSource
}

export const LEAGUES: readonly LeagueDef[] = [
  {
    id: 'mlb',
    name: 'Major League Baseball',
    shortName: 'MLB',
    country: 'US',
    tier: 1,
    provider: 'ms',
    sportId: 1,
    sourceLeagueIds: [103, 104],
    accent: '#3E7BFA',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 3, endMonth: 10 },
    available: true,
    seasons: { labelStyle: 'year', first: 1901 },
    highlightsQuery: 'highlights'
  },
  {
    id: 'npb',
    name: 'Nippon Professional Baseball',
    shortName: 'NPB',
    country: 'JP',
    tier: 1,
    provider: 'npb',
    accent: '#E63946',
    brand: ['#0B1F4B', '#E60033'],
    approxSeason: { startMonth: 3, endMonth: 10 },
    playoffSpots: 3,
    available: true,
    seasons: { labelStyle: 'year', first: 2008 },
    highlightsQuery: 'NPB highlights'
  },
  {
    id: 'lidom',
    name: 'Liga de Béisbol Dominicano',
    shortName: 'LIDOM',
    country: 'DO',
    tier: 2,
    provider: 'ms',
    sportId: 17,
    sourceLeagueIds: [131],
    accent: '#FF5147',
    brand: ['#04005E', '#E32B2C'],
    approxSeason: { startMonth: 10, endMonth: 1 },
    playoffSpots: 4,
    available: true,
    seasons: { labelStyle: 'span', first: 2006, missing: [2007] },
    highlightsQuery: 'resumen'
  },
  {
    id: 'lvbp',
    name: 'Liga Venezolana de Béisbol Profesional',
    shortName: 'LVBP',
    country: 'VE',
    tier: 2,
    provider: 'ms',
    sportId: 17,
    sourceLeagueIds: [135],
    accent: '#5B7CFF',
    brand: ['#00215B', '#2140E6'],
    approxSeason: { startMonth: 10, endMonth: 1 },
    playoffSpots: 6,
    available: true,
    seasons: { labelStyle: 'span', first: 2006, missing: [2007] },
    highlightsQuery: 'resumen'
  },
  {
    id: 'lbprc',
    name: 'Liga de Béisbol Profesional Roberto Clemente',
    shortName: 'LBPRC',
    country: 'PR',
    tier: 3,
    provider: 'ms',
    sportId: 17,
    sourceLeagueIds: [133],
    accent: '#4FA3FF',
    brand: ['#0050F0', '#ED0A3F'],
    approxSeason: { startMonth: 11, endMonth: 1 },
    playoffSpots: 4,
    available: true,
    seasons: { labelStyle: 'span', first: 2008 },
    highlightsQuery: 'resumen'
  },
  {
    id: 'lmp',
    name: 'Liga Mexicana del Pacífico',
    shortName: 'LMP',
    country: 'MX',
    tier: 3,
    provider: 'ms',
    sportId: 17,
    sourceLeagueIds: [132],
    accent: '#2BB673',
    brand: ['#006847', '#CE1126'],
    approxSeason: { startMonth: 10, endMonth: 1 },
    available: true,
    seasons: { labelStyle: 'span', first: 2006, missing: [2007] },
    highlightsQuery: 'resumen'
  },
  {
    id: 'cuba',
    name: 'Serie Nacional de Béisbol',
    shortName: 'Cuba',
    country: 'CU',
    tier: 3,
    provider: 'cuba',
    accent: '#FF5468',
    brand: ['#002A8F', '#CF142B'],
    approxSeason: { startMonth: 10, endMonth: 2 },
    available: true,
    seasons: { labelStyle: 'span', first: 2009, oneYear: [2022, 2023, 2024] },
    highlightsQuery: 'Serie Nacional béisbol resumen'
  },
  {
    id: 'abl',
    name: 'Australian Baseball League',
    shortName: 'ABL',
    country: 'AU',
    tier: 3,
    provider: 'ms',
    sportId: 17,
    sourceLeagueIds: [595],
    accent: '#F5C518',
    brand: ['#00843D', '#FFCD00'],
    approxSeason: { startMonth: 11, endMonth: 2 },
    available: true,
    seasons: { labelStyle: 'span', first: 2010, missing: [2021] },
    highlightsQuery: 'highlights'
  },
  {
    id: 'ned',
    name: 'Honkbal Hoofdklasse',
    shortName: 'Hoofdklasse',
    country: 'NL',
    tier: 3,
    provider: 'wbsc',
    accent: '#FF7F2A',
    brand: ['#21468B', '#FF6600'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year' },
    highlightsQuery: 'honkbal hoofdklasse samenvatting',
    wbsc: {
      host: 'https://stats.knbsbstats.nl',
      locale: 'en',
      seedEvent: '2026-lucky-day-hoofdklasse',
      eventPattern: '^\\d{4}-(lucky-day-)?hoofdklasse(-honkbal)?$'
    }
  },
  {
    id: 'cze',
    name: 'Czech Extraliga',
    shortName: 'Extraliga',
    country: 'CZ',
    tier: 3,
    provider: 'wbsc',
    accent: '#4F86E8',
    brand: ['#113161', '#DC0B29'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year' },
    highlightsQuery: 'extraliga baseball sestřih',
    wbsc: {
      host: 'https://stats.baseball.cz',
      locale: 'cs',
      seedEvent: 'extraliga-2026',
      eventPattern: 'extraliga',
      excludePattern: 'nadstavba'
    }
  },
  {
    id: 'gbr',
    name: 'National Baseball League (Great Britain)',
    shortName: 'NBL',
    country: 'GB',
    tier: 3,
    provider: 'wbsc',
    accent: '#5B8CFF',
    brand: ['#012169', '#C8102E'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year' },
    highlightsQuery: 'British baseball National Baseball League highlights',
    wbsc: {
      host: 'https://stats.britishbaseball.org.uk',
      locale: 'en',
      seedEvent: '2026-nbl',
      eventPattern: '^\\d{4}-nbl$'
    }
  },
  {
    id: 'dbl',
    name: 'Deutsche Baseball Liga',
    shortName: 'DBL',
    country: 'DE',
    tier: 3,
    provider: 'bsm',
    accent: '#FFCE00',
    brand: ['#1A1A1A', '#DD0000'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year' },
    highlightsQuery: 'Baseball Bundesliga highlights'
  },
  {
    id: 'col',
    name: 'Liga Profesional de Béisbol Colombiano',
    shortName: 'Colombia',
    country: 'CO',
    tier: 3,
    provider: 'wbsc',
    accent: '#FCD116',
    brand: ['#003893', '#CE1126'],
    approxSeason: { startMonth: 11, endMonth: 1 },
    available: true,
    seasons: { labelStyle: 'span' },
    highlightsQuery: 'béisbol profesional colombiano resumen',
    wbsc: {
      host: 'https://col.wbsc.org',
      locale: 'es',
      seedEvent: '2026-liga-profesional-de-beisbol-de-colombia-2026-2027',
      eventPattern: 'liga-profesional-de-beisbol'
    }
  },
  {
    id: 'esp',
    name: 'Spanish Baseball League (División de Honor)',
    shortName: 'Spain',
    country: 'ES',
    tier: 3,
    provider: 'wbsc',
    accent: '#FF5A4A',
    brand: ['#DA2F1F', '#F1BF00'],
    approxSeason: { startMonth: 3, endMonth: 7 },
    available: true,
    seasons: { labelStyle: 'year' },
    highlightsQuery: 'béisbol división de honor resumen',
    wbsc: {
      host: 'https://www.rfebs.es',
      locale: 'es',
      seedEvent: '2026-liga-nacional-de-beisbol-division-de-honor-oro-2026',
      eventPattern: 'spanish-baseball-league|liga-nacional-de-beisbol-division-de-honor'
    }
  },
  {
    id: 'kbo',
    name: 'KBO League',
    shortName: 'KBO',
    country: 'KR',
    tier: 2,
    provider: 'kbo',
    accent: '#8E7CFF',
    brand: ['#002C5F', '#E4002B'],
    approxSeason: { startMonth: 3, endMonth: 10 },
    // The adapter works (electron/providers/kbo/), but the English site has no box
    // scores and only this season's stats: the owner put the league on "Soon" (2026-12-18)
    // until a fuller source turns up.
    available: false,
    seasons: { labelStyle: 'year', first: 2010 },
    highlightsQuery: 'KBO highlights'
  },
  {
    // No usable free source yet (2026-12-18): the official site is closed outside Taiwan,
    // the aggregators block apps. Listed as "Soon" until a source turns up.
    id: 'cpbl',
    name: 'Chinese Professional Baseball League',
    shortName: 'Taiwan',
    country: 'TW',
    tier: 3,
    provider: 'cpbl',
    accent: '#E8B33A',
    brand: ['#0B3D91', '#E8B33A'],
    approxSeason: { startMonth: 3, endMonth: 10 },
    available: false,
    seasons: { labelStyle: 'year' }
  },
  // ------------------------------------------------------------ Minors (sidebar group, not on Home)
  {
    id: 'milb-aaa',
    name: 'Triple-A (International League · Pacific Coast League)',
    shortName: 'Triple-A',
    country: 'US',
    tier: 3,
    group: 'minors',
    parent: 'mlb',
    members: 'INT · PCL',
    provider: 'ms',
    sportId: 11,
    sourceLeagueIds: [117, 112],
    accent: '#5B8DEF',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 3, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year', first: 2005 },
    highlightsQuery: 'Triple-A highlights'
  },
  {
    id: 'milb-aa',
    name: 'Double-A (Eastern · Southern · Texas League)',
    shortName: 'Double-A',
    country: 'US',
    tier: 3,
    group: 'minors',
    parent: 'mlb',
    members: 'EAS · SOU · TEX',
    provider: 'ms',
    sportId: 12,
    sourceLeagueIds: [113, 111, 109],
    accent: '#5B8DEF',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year', first: 2005 },
    highlightsQuery: 'Double-A highlights'
  },
  {
    id: 'milb-higha',
    name: 'High-A (Midwest · Northwest · South Atlantic League)',
    shortName: 'High-A',
    country: 'US',
    tier: 3,
    group: 'minors',
    parent: 'mlb',
    members: 'MID · NWL · SAL',
    provider: 'ms',
    sportId: 13,
    sourceLeagueIds: [118, 126, 116],
    accent: '#5B8DEF',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year', first: 2005 },
    highlightsQuery: 'High-A highlights'
  },
  {
    id: 'milb-a',
    name: 'Single-A (California · Carolina · Florida State League)',
    shortName: 'Single-A',
    country: 'US',
    tier: 3,
    group: 'minors',
    parent: 'mlb',
    members: 'CAL · CAR · FSL',
    provider: 'ms',
    sportId: 14,
    sourceLeagueIds: [110, 122, 123],
    accent: '#5B8DEF',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 4, endMonth: 9 },
    available: true,
    seasons: { labelStyle: 'year', first: 2005 },
    highlightsQuery: 'Single-A highlights'
  },
  {
    id: 'milb-rk',
    name: 'Rookie (Arizona Complex · Florida Complex · Dominican Summer League)',
    shortName: 'Rookie',
    country: 'US',
    tier: 3,
    group: 'minors',
    parent: 'mlb',
    members: 'ACL · FCL · DSL',
    provider: 'ms',
    sportId: 16,
    sourceLeagueIds: [121, 124, 130],
    accent: '#5B8DEF',
    brand: ['#002D72', '#D50032'],
    approxSeason: { startMonth: 5, endMonth: 8 },
    available: true,
    seasons: { labelStyle: 'year', first: 2005 },
    highlightsQuery: 'Complex League highlights'
  },
  {
    id: 'npb-farm',
    name: 'NPB Farm Leagues',
    shortName: 'NPB Farm',
    country: 'JP',
    tier: 3,
    group: 'minors',
    parent: 'npb',
    members: 'EAST · CENTRAL · WEST',
    provider: 'npb',
    accent: '#E5484D',
    brand: ['#0B1F4B', '#E60033'],
    approxSeason: { startMonth: 3, endMonth: 10 },
    available: true,
    seasons: { labelStyle: 'year', first: 2008 },
    highlightsQuery: 'farm highlights'
  },
  // ------------------------------------------------------------ Tournaments (own card)
  {
    id: 'wbc',
    name: 'World Baseball Classic',
    shortName: 'WBC',
    country: 'WORLD',
    tier: 1,
    group: 'event',
    provider: 'ms',
    sportId: 51,
    sourceLeagueIds: [160],
    accent: '#00B04F',
    brand: ['#004B32', '#FFC20E'],
    approxSeason: { startMonth: 3, endMonth: 3 },
    available: true,
    seasons: { labelStyle: 'year', editions: [2006, 2009, 2013, 2017, 2023, 2026] },
    highlightsQuery: 'World Baseball Classic highlights'
  }
] as const

/** Display label of a season ("2026", "2025-26", or the Caribbean Series year). */
export function seasonLabel(league: LeagueDef, season: number): string {
  switch (league.seasons.labelStyle) {
    case 'span':
      if (league.seasons.oneYear?.includes(season)) return String(season)
      return `${season}–${String((season + 1) % 100).padStart(2, '0')}`
    case 'next':
      return String(season + 1)
    default:
      return String(season)
  }
}

/** The World Baseball Classic lives apart from the league list (Tournament Mode, phase 12). */
export const WBC = {
  id: 'wbc' as const,
  name: 'World Baseball Classic',
  shortName: 'WBC',
  accent: '#D4AF37',
  /** Next edition expected in March 2030 (plan section 1). Opening day is an estimate. */
  nextEditionYear: 2030,
  nextEditionEstimatedStart: '2030-03-05'
}

export const LEAGUE_BY_ID: Readonly<Record<string, LeagueDef>> = Object.fromEntries(
  LEAGUES.map((l) => [l.id, l])
)

export function getLeague(id: string): LeagueDef | undefined {
  return LEAGUE_BY_ID[id]
}

export function isLeagueId(value: unknown): value is LeagueId {
  return typeof value === 'string' && value in LEAGUE_BY_ID
}

export const groupOf = (l: LeagueDef): LeagueGroup => l.group ?? 'main'

/** The ranked league list: sidebar numbers, Home, ticker. */
export const MAIN_LEAGUES: readonly LeagueDef[] = LEAGUES.filter((l) => groupOf(l) === 'main')
/** Minor-league levels, shown as their own sidebar group. */
export const MINOR_LEAGUES: readonly LeagueDef[] = LEAGUES.filter((l) => groupOf(l) === 'minors')

/**
 * League ids the user follows by default, in priority order (PrefsService adds new
 * ones to old profiles). Minors stay out of Home: they are opened from the sidebar.
 */
export const ALL_LEAGUE_IDS: LeagueId[] = LEAGUES.filter((l) => groupOf(l) !== 'minors').map((l) => l.id)

/** Leagues served by the MLB Stats API, keyed by source league id. */
export const LEAGUE_BY_SOURCE_ID: Readonly<Record<number, LeagueDef>> = Object.fromEntries(
  LEAGUES.filter((l) => l.provider === 'ms').flatMap((l) =>
    (l.sourceLeagueIds ?? []).map((sid) => [sid, l] as const)
  )
)

export const DEFAULT_LEAGUES: LeagueId[] = ALL_LEAGUE_IDS

/** Leagues whose source publishes player stats (the "Stats" tab). The DBL's needs a key; NPB Farm has no English pages. */
/** Season awards: MLB Stats competitions (catalogue / curated list) and the NPB (npb.jp award pages). */
export function hasAwards(league: LeagueDef): boolean {
  if (!league.available) return false
  return league.provider === 'ms' || (league.provider === 'npb' && groupOf(league) !== 'minors')
}

export function hasPlayerStats(league: LeagueDef): boolean {
  if (!league.available) return false
  if (league.provider === 'ms' || league.provider === 'wbsc' || league.provider === 'cuba' || league.provider === 'kbo') return true
  return league.provider === 'npb' && groupOf(league) !== 'minors'
}
