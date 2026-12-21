/**
 * German federation (DBV) Baseball-Softball-Manager: raw shapes of the free API
 * calls (`matches.json` and `table.json` with `compact=true`) and pure mapping.
 */
import type { LeagueDef } from '@shared/leagues'
import type { Game, GameStatus, StandingsGroup, StandingsRow, TeamRef } from '@shared/types'
import { logoSources } from '../../services/logoSources'

export interface RawBsmClub {
  id: number
  name?: string
  acronym?: string
  short_name?: string
  logo_url?: string | null
}

export interface RawBsmLeagueEntry {
  id?: number
  team?: { id?: number; name?: string; short_name?: string; clubs?: RawBsmClub[] }
}

export interface RawBsmMatch {
  id: number
  match_id?: string
  time?: string
  state?: string
  home_runs?: number | null
  away_runs?: number | null
  human_state?: string
  league?: { id: number; name?: string; acronym?: string }
  field?: { name?: string; city?: string | null } | null
  livestream_url?: string | null
  home_league_entry?: RawBsmLeagueEntry | null
  away_league_entry?: RawBsmLeagueEntry | null
  home_team_name?: string
  away_team_name?: string
}

export interface RawBsmTableRow {
  rank?: string
  team_name?: string
  short_team_name?: string
  match_count?: number
  wins_count?: number
  losses_count?: number
  quota?: string
  games_behind?: string
  streak?: string
  league_entry?: RawBsmLeagueEntry
}

export interface RawBsmTable {
  league_id?: number
  league_name?: string
  season?: number
  rows?: RawBsmTableRow[]
}

export const bsmGameId = (league: LeagueDef, id: number): string => `${league.id}-${id}`

export function parseBsmGameId(league: LeagueDef, id: string): number | null {
  const m = new RegExp(`^${league.id}-(\\d{1,10})$`).exec(id)
  return m ? Number(m[1]) : null
}

export function mapBsmTeam(league: LeagueDef, entry: RawBsmLeagueEntry | null | undefined, fallbackName: string): TeamRef {
  const club = entry?.team?.clubs?.[0]
  const name = (entry?.team?.name ?? fallbackName ?? 'Team').trim()
  const id = `${league.id}-c${club?.id ?? entry?.team?.id ?? 0}`
  logoSources.register(id, club?.logo_url ?? null)
  return {
    id,
    league: league.id,
    name,
    shortName: club?.name?.trim() || name,
    abbreviation: (entry?.team?.short_name ?? club?.acronym ?? name.slice(0, 3)).toUpperCase(),
    logoUrl: club?.logo_url ?? null
  }
}

const FINAL_STATES = new Set(['played', 'no_show', 'retreat', 'manually_valued', 'exclusion', 'forfeit'])

export function mapBsmStatus(m: RawBsmMatch): GameStatus {
  const s = (m.state ?? '').toLowerCase()
  if (FINAL_STATES.has(s)) return 'final'
  if (s === 'canceled' || s === 'cancelled') return 'cancelled'
  if (s === 'postponed' || s === 'rescheduled') return 'postponed'
  if (s === 'live' || s === 'running' || s === 'in_progress') return 'live'
  return 'scheduled'
}

/** "2026-04-10 19:00:00 +0200" -> ISO UTC. */
export function bsmInstant(time: string | undefined): string {
  if (!time) return new Date(0).toISOString()
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-])(\d{2})(\d{2})$/.exec(time.trim())
  const d = m ? new Date(`${m[1]}T${m[2]}${m[3]}${m[4]}:${m[5]}`) : new Date(time)
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString()
}

export type BsmStage = 'regular' | 'playoffs' | 'other'

export function bsmStage(leagueName: string | undefined): BsmStage {
  const n = (leagueName ?? '').toLowerCase()
  if (/play-?offs?\b|finalrunde/.test(n)) return 'playoffs'
  if (/play-?downs?|relegation|platzierung|zwischenrunde|wild card|interleague/.test(n)) return 'other'
  return 'regular'
}

export function mapBsmGame(league: LeagueDef, m: RawBsmMatch): Game {
  const status = mapBsmStatus(m)
  const stage = bsmStage(m.league?.name)
  const hasScore = status === 'final' || status === 'live'
  const ar = m.away_runs ?? null
  const hr = m.home_runs ?? null
  const decided = status === 'final' && ar !== null && hr !== null && ar !== hr
  const statusDetail =
    status === 'final' && m.state !== 'played' ? `Final (${m.human_state?.split(' gem.')[0] ?? m.state})` : status === 'final' ? 'Final' : status === 'cancelled' ? 'Cancelled' : status === 'live' ? 'In progress' : 'Scheduled'
  return {
    id: bsmGameId(league, m.id),
    league: league.id,
    gameType: stage === 'playoffs' ? 'postseason' : 'regular',
    ...(m.league?.name ? { gameTypeCode: m.league.name } : {}),
    startTime: bsmInstant(m.time),
    startTimeTbd: false,
    officialDate: (m.time ?? '').slice(0, 10),
    status,
    statusDetail,
    away: {
      team: mapBsmTeam(league, m.away_league_entry, m.away_team_name ?? 'Away'),
      score: hasScore ? ar : null,
      ...(decided ? { isWinner: ar! > hr! } : {})
    },
    home: {
      team: mapBsmTeam(league, m.home_league_entry, m.home_team_name ?? 'Home'),
      score: hasScore ? hr : null,
      ...(decided ? { isWinner: hr! > ar! } : {})
    },
    ...(m.field?.name
      ? { venue: { name: m.field.name.trim(), ...(m.field.city ? { city: m.field.city.trim() } : {}), timeZone: 'Europe/Berlin' } }
      : {}),
    scheduledInnings: 9,
    linescore: null,
    ...(stage === 'playoffs' ? { seriesDescription: 'Play-offs' } : {})
  }
}

/** League group name without the league prefix: "Deutsche Baseball Liga Süd" -> "South". */
export function groupName(name: string | undefined): string {
  const n = (name ?? '').trim()
  if (/\bnord\b/i.test(n)) return 'North'
  if (/\bsüd\b/i.test(n)) return 'South'
  return n || 'Regular season'
}

export function mapBsmTable(league: LeagueDef, table: RawBsmTable, id: string): StandingsGroup {
  const rows: StandingsRow[] = (table.rows ?? []).map((r, i) => {
    const wins = r.wins_count ?? 0
    const losses = r.losses_count ?? 0
    const gb = r.games_behind && r.games_behind !== '0' ? r.games_behind.replace(',', '.') : '-'
    return {
      team: mapBsmTeam(league, r.league_entry, r.team_name ?? 'Team'),
      rank: Number.parseInt(r.rank ?? '', 10) || i + 1,
      wins,
      losses,
      pct: r.quota ?? (wins + losses ? (wins / (wins + losses)).toFixed(3).replace(/^0/, '') : '.000'),
      gb,
      ...(r.streak ? { streak: r.streak } : {}),
      runsScored: 0,
      runsAllowed: 0,
      runDiff: 0
    }
  })
  return { id, name: groupName(table.league_name), rows }
}
