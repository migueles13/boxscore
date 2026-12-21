/**
 * Team page for sources without team endpoints (WBSC platform, BSM): everything
 * comes from the season's games and the computed standings. History (the team's
 * W-L in each season the source lists, from those seasons' results) is built apart,
 * since it reads up to ten seasons.
 */
import type { LeagueId } from '@shared/leagues'
import type { Game, LeagueSeasons, Standings, TeamPage, TeamSeasonRecord } from '@shared/types'
import { standingOf } from './mlbStats/provider'

const pct = (w: number, l: number): string => (w + l === 0 ? '.000' : (w / (w + l)).toFixed(3).replace(/^0/, ''))

const involves = (g: Game, teamId: string): boolean => g.away.team.id === teamId || g.home.team.id === teamId

/** One season's line for a team from its final regular-season (and playoff) games. */
export function seasonRecord(games: Game[], teamId: string, season: number): TeamSeasonRecord | null {
  let wins = 0
  let losses = 0
  let rs = 0
  let ra = 0
  for (const g of games) {
    if (!involves(g, teamId) || g.status !== 'final' || g.away.score === null || g.home.score === null) continue
    const home = g.home.team.id === teamId
    const own = home ? g.home.score : g.away.score
    const opp = home ? g.away.score : g.home.score
    rs += own
    ra += opp
    if (own > opp) wins++
    else if (own < opp) losses++
  }
  return wins + losses ? { season, wins, losses, pct: pct(wins, losses), runsScored: rs, runsAllowed: ra } : null
}

export interface TeamPageSource {
  league: LeagueId
  seasons(): Promise<LeagueSeasons>
  games(season: number): Promise<Game[]>
  standings(season: number): Promise<Standings>
}

/** Seasons of history read per team (each one is a request to the source the first time, then cached): every season the source has. */
const HISTORY_SEASONS = 40

/** The team page without its history (that one comes apart: buildTeamHistory). */
export async function buildTeamPage(src: TeamPageSource, teamId: string, season?: number): Promise<TeamPage> {
  const seasons = await src.seasons()
  const year = season ?? seasons.current
  const [games, standings] = await Promise.all([src.games(year), src.standings(year).catch(() => null)])
  const own = games.filter((g) => involves(g, teamId)).sort((a, b) => a.startTime.localeCompare(b.startTime))
  const team = own[0] ? (own[0].home.team.id === teamId ? own[0].home.team : own[0].away.team) : undefined
  if (!team) throw new Error(`No games for team ${teamId} in ${year}`)
  const standing = standingOf(standings, teamId)
  return {
    team,
    league: src.league,
    season: year,
    standing,
    ...(standing?.groupName ? { group: standing.groupName } : {}),
    games: own,
    roster: null
  }
}

/** The team's W-L in the last seasons the source lists, from each season's results. */
export async function buildTeamHistory(src: TeamPageSource, teamId: string, season?: number): Promise<TeamSeasonRecord[]> {
  const seasons = await src.seasons()
  const year = season ?? seasons.current
  const games = await src.games(year)
  const own = games.find((g) => involves(g, teamId))
  const team = own ? (own.home.team.id === teamId ? own.home.team : own.away.team) : undefined
  if (!team) return []

  // Earlier seasons, a few at a time (gentle on the source; results are cached).
  const history: TeamSeasonRecord[] = []
  const list = seasons.seasons.map((s) => s.season).slice(0, HISTORY_SEASONS)
  for (let i = 0; i < list.length; i += 3) {
    const batch = await Promise.all(
      list.slice(i, i + 3).map(async (y) => {
        try {
          const g = y === year ? games : await src.games(y)
          // Some sources renumber teams every season: fall back to the club's name.
          const sides = g.flatMap((x) => [x.home.team, x.away.team])
          const sameId = sides.find((t) => t.id === teamId)
          const match = sameId ?? sides.find((t) => t.name === team.name || t.shortName === team.shortName)
          if (!match) return null
          const rec = seasonRecord(g, match.id, y)
          return rec ? { ...rec, ...(match.name !== team.name ? { name: match.name } : {}) } : null
        } catch {
          return null
        }
      })
    )
    for (const r of batch) if (r) history.push(r)
  }
  return history.sort((a, b) => b.season - a.season)
}
