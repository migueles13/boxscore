/**
 * NPB franchises. npb.jp names teams by a short code that changed over the years
 * (Yokohama "YB" -> "DB" in 2012, Orix "Bs" -> "B" in 2019); every code maps to one
 * stable franchise key, which is also the team id: `npb-g`, farm `npbf-g`.
 */
import type { LeagueId } from '@shared/leagues'
import type { TeamRef } from '@shared/types'
import { logoSources } from '../../services/logoSources'

export interface NpbFranchise {
  key: string
  name: string
  shortName: string
  abbreviation: string
  locationName: string
  /** Central / Pacific (top league) and Eastern / Western (farm). */
  league: 'central' | 'pacific' | null
  farm: 'eastern' | 'western'
  /** Brand colours: the logos are bitmaps, so these replace the colours read from SVGs. */
  colours: string[]
  /** Former names, newest first: used for seasons before `until`. */
  former?: { until: number; name: string; abbreviation?: string }[]
  /** Farm-only clubs (since 2024). */
  farmOnly?: boolean
  /** Other spellings on npb.jp pages. */
  aliases?: string[]
}

export const NPB_FRANCHISES: NpbFranchise[] = [
  { key: 'g', name: 'Yomiuri Giants', shortName: 'Giants', abbreviation: 'YOM', locationName: 'Tokyo', league: 'central', farm: 'eastern', colours: ['#F97709', '#1A1A1A'] },
  { key: 't', name: 'Hanshin Tigers', shortName: 'Tigers', abbreviation: 'HAN', locationName: 'Nishinomiya', league: 'central', farm: 'western', colours: ['#FFE201', '#1A1A1A'] },
  {
    key: 'db',
    name: 'Yokohama DeNA BayStars',
    shortName: 'BayStars',
    abbreviation: 'DNA',
    locationName: 'Yokohama',
    league: 'central',
    farm: 'eastern',
    colours: ['#0055A5', '#00A0E9'],
    former: [{ until: 2012, name: 'Yokohama BayStars', abbreviation: 'YOK' }]
  },
  { key: 'c', name: 'Hiroshima Toyo Carp', shortName: 'Carp', abbreviation: 'HIR', locationName: 'Hiroshima', league: 'central', farm: 'western', colours: ['#E50012', '#1A1A1A'] },
  { key: 's', name: 'Tokyo Yakult Swallows', shortName: 'Swallows', abbreviation: 'YAK', locationName: 'Tokyo', league: 'central', farm: 'eastern', colours: ['#0B3D91', '#98C145'] },
  { key: 'd', name: 'Chunichi Dragons', shortName: 'Dragons', abbreviation: 'CHU', locationName: 'Nagoya', league: 'central', farm: 'western', colours: ['#002569', '#1E5BC6'] },
  { key: 'h', name: 'Fukuoka SoftBank Hawks', shortName: 'Hawks', abbreviation: 'SOF', locationName: 'Fukuoka', league: 'pacific', farm: 'western', colours: ['#F8B500', '#1A1A1A'] },
  {
    key: 'f',
    name: 'Hokkaido Nippon-Ham Fighters',
    shortName: 'Fighters',
    abbreviation: 'NIP',
    locationName: 'Kitahiroshima',
    league: 'pacific',
    farm: 'eastern',
    colours: ['#006298', '#B8A36E']
  },
  { key: 'b', name: 'Orix Buffaloes', shortName: 'Buffaloes', abbreviation: 'ORX', locationName: 'Osaka', league: 'pacific', farm: 'western', colours: ['#B08F4F', '#0C1C3B'] },
  { key: 'e', name: 'Tohoku Rakuten Golden Eagles', shortName: 'Golden Eagles', abbreviation: 'RAK', locationName: 'Sendai', league: 'pacific', farm: 'eastern', colours: ['#85010F', '#F0B323'] },
  {
    key: 'l',
    name: 'Saitama Seibu Lions',
    shortName: 'Lions',
    abbreviation: 'SEI',
    locationName: 'Tokorozawa',
    league: 'pacific',
    farm: 'eastern',
    colours: ['#1F366A', '#C8102E'],
    former: [{ until: 2008, name: 'Seibu Lions' }]
  },
  { key: 'm', name: 'Chiba Lotte Marines', shortName: 'Marines', abbreviation: 'LOT', locationName: 'Chiba', league: 'pacific', farm: 'eastern', colours: ['#C9CACA', '#1A1A1A'] },
  {
    key: 'a',
    name: 'Oisix Niigata Albirex BC',
    shortName: 'Albirex',
    abbreviation: 'NIG',
    locationName: 'Niigata',
    league: null,
    farm: 'eastern',
    colours: ['#F26A21', '#0E4194'],
    farmOnly: true
  },
  {
    key: 'v',
    name: 'Kufu HAYATE Ventures Shizuoka',
    shortName: 'HAYATE',
    abbreviation: 'HAY',
    locationName: 'Shizuoka',
    league: null,
    farm: 'western',
    colours: ['#3D4FA8', '#E8E8E8'],
    farmOnly: true,
    aliases: ['HAYATE Ventures Shizuoka']
  }
]

const BY_KEY = new Map(NPB_FRANCHISES.map((f) => [f.key, f]))

/** Source codes that are not the franchise key. */
const ALIASES: Record<string, string> = { yb: 'db', bs: 'b' }

/** Franchise key for an npb.jp team code ("YB", "Bs", "DB"...), or null (All-Star teams). */
export function franchiseKey(code: string): string | null {
  const c = code.toLowerCase()
  const key = ALIASES[c] ?? c
  return BY_KEY.has(key) ? key : null
}

export function franchise(key: string): NpbFranchise | undefined {
  return BY_KEY.get(key)
}

/**
 * The PNG logos of the latest season (transparent, unlike the GIFs). Earlier seasons
 * have only GIFs on a white canvas, so every season shows today's logo.
 */
export const NPB_LOGO_YEAR = 2026
export const npbLogoUrl = (key: string): string => `https://p.npb.jp/img/common/logo/${NPB_LOGO_YEAR}/logo_${key}_l.png`

export const teamIdPrefix = (farm: boolean): string => (farm ? 'npbf' : 'npb')

export function npbTeam(league: LeagueId, farm: boolean, key: string, season: number): TeamRef {
  const f = BY_KEY.get(key)!
  const era = f.former?.filter((x) => season < x.until).at(-1)
  const id = `${teamIdPrefix(farm)}-${key}`
  const logoUrl = npbLogoUrl(key)
  logoSources.register(id, logoUrl)
  logoSources.registerColours(id, f.colours)
  return {
    id,
    league,
    name: era?.name ?? f.name,
    shortName: f.shortName,
    abbreviation: era?.abbreviation ?? f.abbreviation,
    locationName: f.locationName,
    logoUrl
  }
}

/** Team id -> franchise key (`npb-db` -> `db`). */
export function keyOfTeamId(teamId: string, farm: boolean): string | null {
  const m = new RegExp(`^${teamIdPrefix(farm)}-([a-z]{1,2})$`).exec(teamId)
  return m && BY_KEY.has(m[1]!) ? m[1]! : null
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '')

const BY_NAME = new Map<string, string>()
for (const f of NPB_FRANCHISES) {
  BY_NAME.set(norm(f.name), f.key)
  for (const x of f.former ?? []) BY_NAME.set(norm(x.name), f.key)
  for (const a of f.aliases ?? []) BY_NAME.set(norm(a), f.key)
}

/** Franchise key for a full club name as npb.jp prints it ("YOKOHAMA DeNA BAYSTARS", "Yokohama Bay Stars"). */
export function franchiseByName(name: string): string | null {
  return BY_NAME.get(norm(name)) ?? null
}

/**
 * Clubs as player pages print them: the Japanese page's short name of that era
 * ("南海", "北海道日本ハム") or the English page's ("Nippon-Ham"). -> English name of the
 * era and today's franchise (null for Kintetsu, merged into Orix in 2004).
 */
const PLAYER_CLUBS: [string[], string | null, string][] = [
  [['読売', '巨人', 'Yomiuri'], 'g', 'Yomiuri Giants'],
  [['大阪'], 't', 'Osaka Tigers'],
  [['阪神', 'Hanshin'], 't', 'Hanshin Tigers'],
  [['中日', 'Chunichi'], 'd', 'Chunichi Dragons'],
  [['名古屋'], 'd', 'Nagoya Dragons'],
  [['広島'], 'c', 'Hiroshima Carp'],
  [['広島東洋', 'Hiroshima'], 'c', 'Hiroshima Toyo Carp'],
  [['国鉄'], 's', 'Kokutetsu Swallows'],
  [['サンケイ'], 's', 'Sankei Atoms'],
  [['アトムズ'], 's', 'Atoms'],
  [['ヤクルト'], 's', 'Yakult Swallows'],
  [['東京ヤクルト', 'Yakult'], 's', 'Tokyo Yakult Swallows'],
  [['大洋'], 'db', 'Taiyo Whales'],
  [['横浜大洋'], 'db', 'Yokohama Taiyo Whales'],
  [['横浜', 'Yokohama'], 'db', 'Yokohama BayStars'],
  [['横浜DeNA', '横浜ＤｅＮＡ', 'DeNA'], 'db', 'Yokohama DeNA BayStars'],
  [['南海'], 'h', 'Nankai Hawks'],
  [['ダイエー', '福岡ダイエー', 'Daiei'], 'h', 'Fukuoka Daiei Hawks'],
  [['福岡ソフトバンク', 'ソフトバンク', 'SoftBank'], 'h', 'Fukuoka SoftBank Hawks'],
  [['阪急'], 'b', 'Hankyu Braves'],
  [['オリックス', 'Orix'], 'b', 'Orix Buffaloes'],
  [['近鉄', '大阪近鉄', 'Kintetsu'], null, 'Kintetsu Buffaloes'],
  [['西鉄'], 'l', 'Nishitetsu Lions'],
  [['太平洋'], 'l', 'Taiheiyo Club Lions'],
  [['クラウン'], 'l', 'Crown Lighter Lions'],
  [['西武'], 'l', 'Seibu Lions'],
  [['埼玉西武', 'Seibu'], 'l', 'Saitama Seibu Lions'],
  [['毎日'], 'm', 'Mainichi Orions'],
  [['大毎'], 'm', 'Daimai Orions'],
  [['東京'], 'm', 'Tokyo Orions'],
  [['ロッテ'], 'm', 'Lotte Orions'],
  [['千葉ロッテ', 'Lotte'], 'm', 'Chiba Lotte Marines'],
  [['東映'], 'f', 'Toei Flyers'],
  [['日拓ホーム'], 'f', 'Nittaku Home Flyers'],
  [['日本ハム'], 'f', 'Nippon-Ham Fighters'],
  [['北海道日本ハム', 'Nippon-Ham'], 'f', 'Hokkaido Nippon-Ham Fighters'],
  [['東北楽天', '楽天', 'Rakuten'], 'e', 'Tohoku Rakuten Golden Eagles']
]
const CLUB_BY_LABEL = new Map<string, { key: string | null; name: string }>()
/** Japanese pages pad two-character clubs with a space ("中 日"). */
const clubLabel = (s: string): string => (/[\u3040-\u9fff]/.test(s) ? s.replace(/[\s\u3000]+/g, '') : s.trim())
for (const [labels, key, name] of PLAYER_CLUBS) for (const l of labels) CLUB_BY_LABEL.set(clubLabel(l), { key, name })

/** The club of a player page row, or null when unknown (shown as nothing rather than Japanese text). */
export function playerClub(label: string, year: number): { key: string | null; name: string } | null {
  const c = CLUB_BY_LABEL.get(clubLabel(label))
  if (!c) return null
  // Orix were the BlueWave from 1991 to 2004 (Braves 1989–90).
  if (c.key === 'b' && c.name === 'Orix Buffaloes' && year <= 2004) return { key: 'b', name: year <= 1990 ? 'Orix Braves' : 'Orix BlueWave' }
  return c
}
