/**
 * MlbStatsProvider: one instance per league served by the MLB Stats API
 * (MLB, LIDOM, LVBP, LBPRC, LMP, ABL, Caribbean Series), parametrised by
 * sportId / leagueId and sharing one cached client.
 */
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { dateKeyInTz } from '@shared/time'
import type {
  Boxscore,
  Game,
  GameDetail,
  GameReplay,
  GameMedia,
  LeagueCalendar,
  LeagueSeasons,
  LiveState,
  Playoffs,
  Standings,
  StandingsKind,
  LeagueHistory,
  LeagueStats,
  StatGroup,
  TeamPage,
  TeamRef,
  TeamRecords,
  LeagueAwards,
  AwardWinner,
  TeamTitle
} from '@shared/types'
import type { LeagueProvider } from '../types'
import { buildPlayoffs, type PlayoffStage } from '../playoffs'
import { youtubeSearchLink } from '../media'
import type { MlbStatsClient } from './client'
import {
  computeStandings,
  mapCalendar,
  mapGameVideos,
  mapBoxscore,
  mapGameDetail,
  mapInning,
  mapLinescore,
  mapLiveState,
  mapScheduleGame,
  mapSituation,
  mapStandings,
  mapTeam,
  fillParents,
  SPRING_LEAGUES,
  parseGameId,
  sortGames
} from './mappers'
import { mapRoster, mapTeamHistory, mapTeamNames } from './team'
import { mapReplay } from './replay'
import { mapRecordBoards, mapStatsTable, mergeStatRows, RECORD_CATEGORIES, STATS_COLUMNS } from './players'
import { qualifierText } from '@shared/stats'
import { awardsBySeason, historyFromPlayoffs, teamTitlesFromHistory, yearsText } from '../history'
import { createLogger } from '../../lib/log'
import { NotFoundError } from '../../lib/errors'
import type { RawLeaders } from './raw'
import { buildSections, catalogueSections, catalogueSpecs, mapWinners, MLB_AWARD_SECTIONS, type AwardSpec, type SectionSpec } from './awards'

/** Runs `fn` over the items, at most `limit` at a time. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) await fn(items[next++] as T)
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

const log = createLogger('mlbStats')

export class MlbStatsProvider implements LeagueProvider {
  readonly id
  readonly capabilities = { liveBases: true, pitchByPitch: true, boxscore: true, linescore: true }
  protected readonly sportId: number
  protected readonly leagueIds: number[]

  constructor(
    protected readonly league: LeagueDef,
    protected readonly client: MlbStatsClient,
    protected readonly now: () => Date = () => new Date()
  ) {
    if (!league.sportId || !league.sourceLeagueIds?.length) throw new Error(`League ${league.id} is not an MLB Stats league`)
    this.id = league.id
    this.sportId = league.sportId
    this.leagueIds = league.sourceLeagueIds
  }

  ownsGame(gameId: string): boolean {
    return parseGameId(gameId) !== null
  }

  private pk(gameId: string): number {
    const pk = parseGameId(gameId)
    if (pk === null) throw new NotFoundError(`Unknown game id ${gameId}`)
    return pk
  }

  protected today(): string {
    return dateKeyInTz(this.now())
  }

  async getSchedule(date: string): Promise<Game[]> {
    const raw = await this.client.schedule(this.sportId, date, this.today())
    const games = raw.dates
      .flatMap((d) => d.games)
      .filter((g) => {
        const sid = g.teams.home.team.league?.id ?? g.teams.away.team.league?.id
        return sid !== undefined && this.leagueIds.includes(sid)
      })
      .map((g) => mapScheduleGame(g, this.league.id))
      .filter((g): g is Game => g !== null && g.officialDate === date)

    // The schedule is cached for 60 s; refresh live games from the light linescore (12 s).
    await Promise.all(
      games
        .filter((g) => g.status === 'live')
        .map(async (g) => {
          try {
            const ls = await this.client.linescore(this.pk(g.id))
            g.situation = mapSituation(ls)
            g.inning = mapInning(ls) ?? g.inning
            g.linescore = mapLinescore(ls, g.scheduledInnings) ?? g.linescore
            g.away.score = ls.teams?.away?.runs ?? g.away.score
            g.home.score = ls.teams?.home?.runs ?? g.home.score
            g.away.hits = ls.teams?.away?.hits ?? g.away.hits
            g.home.hits = ls.teams?.home?.hits ?? g.home.hits
            g.away.errors = ls.teams?.away?.errors ?? g.away.errors
            g.home.errors = ls.teams?.home?.errors ?? g.home.errors
          } catch (err) {
            log.warn(`linescore refresh failed for ${g.id}`, err instanceof Error ? err.message : err)
          }
        })
    )
    return sortGames(games)
  }

  async getGameDetail(gameId: string): Promise<GameDetail> {
    const feed = await this.client.feed(this.pk(gameId))
    return mapGameDetail(feed, this.now())
  }

  async getLiveState(gameId: string): Promise<LiveState> {
    const pk = this.pk(gameId)
    // Status comes from the (cached) feed; counts and runners from the light linescore.
    const [feed, ls] = await Promise.all([this.client.feed(pk), this.client.linescore(pk)])
    const players = feed.gameData.players ?? {}
    return mapLiveState(pk, feed.gameData.status, ls, {
      hands: (id) => {
        const p = players[`ID${id}`]
        return p ? { batSide: p.batSide?.code, pitchHand: p.pitchHand?.code } : undefined
      },
      now: this.now()
    })
  }

  async getReplay(gameId: string): Promise<GameReplay> {
    return { gameId, detail: 'pitch', steps: mapReplay(await this.client.feed(this.pk(gameId))) }
  }

  async getBoxscore(gameId: string): Promise<Boxscore> {
    const pk = this.pk(gameId)
    return mapBoxscore(pk, await this.client.boxscore(pk), this.league.id)
  }

  /** Current (or most recent) season according to the source. */
  async currentSeason(): Promise<{ season: number; regularSeasonStart?: string }> {
    try {
      const res = await this.client.leaguesById(this.leagueIds)
      const l = res.leagues[0]
      const season = Number(l?.seasonDateInfo?.seasonId ?? l?.season)
      if (season) return { season, regularSeasonStart: l?.seasonDateInfo?.regularSeasonStartDate }
    } catch (err) {
      log.warn(`season lookup failed for ${this.id}`, err)
    }
    return { season: Number(this.today().slice(0, 4)) }
  }

  async getSeasons(): Promise<LeagueSeasons> {
    const current = (await this.currentSeason()).season
    const editions = this.league.seasons.editions
    if (editions) {
      const seasons = editions.filter((y) => y <= current).sort((a, b) => b - a).map((y) => ({ season: y, label: seasonLabel(this.league, y) }))
      return { league: this.id, current: seasons[0]?.season ?? current, seasons }
    }
    const first = this.league.seasons.first ?? current
    const missing = new Set(this.league.seasons.missing ?? [])
    const seasons = []
    for (let y = current; y >= first; y--) {
      if (!missing.has(y)) seasons.push({ season: y, label: seasonLabel(this.league, y) })
    }
    return { league: this.id, current, seasons }
  }

  async getCalendar(season?: number): Promise<LeagueCalendar> {
    const current = (await this.currentSeason()).season
    const year = season ?? current
    const raw = await this.client.calendar(this.sportId, this.leagueIds, year, year >= current)
    return { league: this.id, season: year, days: mapCalendar(raw) }
  }

  async getPlayoffs(season?: number): Promise<Playoffs | null> {
    const current = (await this.currentSeason()).season
    const year = season ?? current
    const raw = await this.client.postseason(this.sportId, this.leagueIds, year, year >= current)
    const games = raw.dates
      .flatMap((d) => d.games)
      .map((g) => mapScheduleGame(g, this.league.id))
      .filter((g): g is Game => g !== null)
    return this.playoffsFrom(games, year)
  }

  /** The bracket of one season from its postseason games (also used for the history). */
  protected playoffsFrom(games: Game[], year: number): Playoffs | null {
    const prefix = new RegExp(`^(AL|NL|${this.league.shortName})\\s+`, 'i')
    const stages: PlayoffStage[] = ['F', 'D', 'L', 'W', 'C', 'P'].map((code) => {
      const inStage = games.filter((g) => g.gameTypeCode === code)
      const names = inStage.map((g) => (g.seriesDescription ?? '').replace(prefix, '').trim()).filter(Boolean)
      const name = mostCommon(names) ?? 'Playoffs'
      return { id: `${this.id}-${year}-${code}`, name, games: inStage, roundRobin: /round[- ]?robin/i.test(name) }
    })
    const playoffs = buildPlayoffs(this.id, year, stages, this.now())
    // MLB: American League series first, then National League.
    for (const round of playoffs?.rounds ?? []) {
      round.series.sort((a, b) => (a.teams[0].team.subLeague ?? 'Z').localeCompare(b.teams[0].team.subLeague ?? 'Z'))
    }
    return playoffs
  }

  async getGameMedia(gameId: string): Promise<GameMedia> {
    const pk = this.pk(gameId)
    const [content, feed] = await Promise.all([
      this.client.content(pk).catch(() => ({})),
      this.client.feed(pk)
    ])
    const game = mapGameDetail(feed, this.now()).game
    return { gameId, videos: mapGameVideos(content), links: [youtubeSearchLink(this.league, game)] }
  }

  async getStandings(season?: number, kind: StandingsKind = 'regular'): Promise<Standings> {
    const current = await this.currentSeason()
    const year = season ?? current.season
    if (kind === 'spring' && this.id === 'mlb') {
      const spring = await this.client.standings(Object.keys(SPRING_LEAGUES).map(Number), year, 'springTraining')
      return { ...mapStandings(spring, this.league, year, this.now()), kind: 'spring' }
    }
    const raw = await this.client.standings(this.leagueIds, year)
    if (raw.records.some((r) => r.teamRecords.length > 0)) {
      const standings = mapStandings(raw, this.league, year, this.now())
      const rows = standings.groups.flatMap((g) => g.rows.map((r) => r.team))
      if (rows.some((t) => t.parent)) fillParents(rows, await this.mlbClubs(year))
      return standings
    }

    // No standings from the endpoint: compute them from the season's results.
    const start = current.regularSeasonStart ?? `${year}-01-01`
    const end = this.today()
    const games = await Promise.all(
      this.leagueIds.map((lid) => this.client.scheduleRange(this.sportId, lid, start, end))
    )
    const mapped = games
      .flatMap((r) => r.dates.flatMap((d) => d.games))
      .map((g) => mapScheduleGame(g, this.league.id))
      .filter((g): g is Game => g !== null)
    return computeStandings(mapped, this.league, year, this.now())
  }

  // ------------------------------------------------------------ competition history

  async getLeagueHistory(): Promise<LeagueHistory> {
    if (this.league.group === 'minors') throw new NotFoundError(`No competition history for ${this.id}`)
    const seasons = (await this.getSeasons()).seasons.map((s) => s.season)
    // MLB: the World Series is enough; elsewhere the whole postseason builds the final.
    const types = this.id === 'mlb' ? 'W' : 'F,D,L,W,C,P'
    const chunks: number[][] = []
    for (let i = 0; i < seasons.length; i += 40) chunks.push(seasons.slice(i, i + 40))
    const raws = await Promise.all(chunks.map((c) => this.client.postseasonHistory(this.sportId, this.leagueIds, c, types)))
    const bySeason = new Map<number, Game[]>()
    const teams = new Map<string, TeamRef>()
    for (const raw of raws) {
      for (const g of raw.dates.flatMap((d) => d.games)) {
        const game = mapScheduleGame(g, this.league.id)
        if (!game) continue
        const y = Number(g.season)
        bySeason.set(y, [...(bySeason.get(y) ?? []), game])
        for (const side of [game.away.team, game.home.team]) if (!teams.has(side.id)) teams.set(side.id, side)
      }
    }
    const awardDefs = HISTORY_AWARDS[this.id] ?? []
    const lists = await Promise.all(
      awardDefs.map(async (a) => {
        const raw = await this.client.awardRecipients(a.id).catch(() => ({ awards: [] }))
        const recipients = (raw.awards ?? [])
          .filter((r) => r.player?.nameFirstLast && r.season)
          .map((r) => {
            const tid = r.team?.id !== undefined ? `ms-${r.team.id}` : null
            return { season: Number(r.season), name: r.player!.nameFirstLast!, ...(tid ? { team: teams.get(tid) ?? minimalTeam(tid, this.id) } : {}) }
          })
        return { label: a.label, recipients }
      })
    )
    return historyFromPlayoffs(
      this.league,
      [...bySeason.entries()].map(([season, games]) => ({ season, playoffs: this.playoffsFrom(games, season) })),
      { awards: awardsBySeason(lists), columns: awardDefs.map((a) => a.label), championLabel: CHAMPION_LABEL[this.id] ?? 'Final', now: this.now() }
    )
  }

  /**
   * A season's awards: the curated list for the majors, the award catalogue filtered by league for the
   * others. One cached request per award (six at a time); past seasons are kept for 30 days.
   */
  async getAwards(season?: number): Promise<LeagueAwards | null> {
    const current = (await this.currentSeason()).season
    const year = season ?? current
    const isCurrent = year >= current
    const specs: SectionSpec[] | AwardSpec[] = this.sportId === 1 ? MLB_AWARD_SECTIONS : catalogueSpecs(this.league, await this.client.awardCatalogue())
    const ids = [...new Set((this.sportId === 1 ? MLB_AWARD_SECTIONS.flatMap((s) => s.awards) : (specs as AwardSpec[])).map((a) => a.id))]
    const winners = new Map<string, AwardWinner[]>()
    await eachLimited(ids, 6, async (id) => {
      const raw = await this.client.seasonAward(id, year, isCurrent).catch((err) => {
        log.warn(`award ${id} ${year}`, err instanceof Error ? err.message : err)
        return undefined
      })
      winners.set(id, mapWinners(this.league, year, raw))
    })
    const sections = this.sportId === 1 ? buildSections(MLB_AWARD_SECTIONS, winners) : catalogueSections(specs as AwardSpec[], winners)
    return { league: this.id, season: year, sections, source: { label: 'MLB.com awards', url: 'https://www.mlb.com/awards' } }
  }

  /** All-time leaders of the competition, career and single season (4 cached requests). Not for the minors (no history there). */
  async getLeagueRecords(): Promise<TeamRecords | null> {
    if (this.league.group === 'minors') return null
    // MLB: the whole sport; leagues that share a sport (winter, WBC): narrowed to the league.
    const leagueId = this.sportId === 1 ? undefined : this.leagueIds[0]
    return this.records((group, statType, cats) => this.client.leagueLeaders(this.sportId, leagueId, group, statType, cats), this.id)
  }

  private async records(
    load: (group: 'hitting' | 'pitching', statType: 'career' | 'statsSingleSeason', cats: string[]) => Promise<RawLeaders>,
    what: string
  ): Promise<TeamRecords | null> {
    const groups = ['hitting', 'pitching'] as const
    const scopes = [
      ['career', 'career'],
      ['statsSingleSeason', 'season']
    ] as const
    const boards = await Promise.all(
      scopes.flatMap(([statType, scope]) =>
        groups.map(async (group) => {
          const raw = await load(group, statType, RECORD_CATEGORIES[group].map(([c]) => c)).catch((err) => {
            log.warn(`records ${what} ${group} ${statType}`, err instanceof Error ? err.message : err)
            return undefined
          })
          return mapRecordBoards(group, scope, raw)
        })
      )
    )
    const all = boards.flat()
    return all.length ? { boards: all } : null
  }

  /** All-time leaders with the club, career and single season (4 cached requests). The WBC has none. */
  async getTeamRecords(teamIdStr: string): Promise<TeamRecords | null> {
    if (this.sportId === 51) return null
    const m = /^ms-(\d{1,8})$/.exec(teamIdStr)
    if (!m) throw new NotFoundError(`Unknown team ${teamIdStr}`)
    const id = Number(m[1])
    return this.records((group, statType, cats) => this.client.teamLeaders(id, this.sportId, group, statType, cats), teamIdStr)
  }

  async getTeamTitles(teamIdStr: string): Promise<TeamTitle[]> {
    if (this.league.group === 'minors') return []
    const history = await this.getLeagueHistory()
    const team = { id: teamIdStr, name: '' }
    if (this.id !== 'mlb') return teamTitlesFromHistory(history, team, `${this.league.shortName} titles`, false, (y) => seasonLabel(this.league, y))
    const out: TeamTitle[] = []
    const won = history.seasons.filter((s) => s.champion?.id === teamIdStr).map((s) => s.season)
    if (won.length) out.push({ label: 'World Series titles', count: won.length, years: yearsText(won.sort((a, b) => a - b)) })
    // Pennants: every World Series appearance, by the league the club played in.
    const pennants = new Map<string, number[]>()
    for (const s of history.seasons) {
      const side = [s.champion, s.runnerUp].find((t) => t?.id === teamIdStr)
      if (!side) continue
      const label = side.subLeague ? `${side.subLeague} pennants` : 'Pennants'
      pennants.set(label, [...(pennants.get(label) ?? []), s.season])
    }
    for (const [label, years] of pennants) out.push({ label, count: years.length, years: yearsText(years.sort((a, b) => a - b)) })
    const divisions = await this.divisionTitles(teamIdStr)
    if (divisions.length) out.push({ label: 'Division titles', count: divisions.length, years: yearsText(divisions) })
    return out
  }

  /** Division winners since divisions began (1969): one standings request a season, kept for good. */
  private async divisionTitles(teamIdStr: string): Promise<number[]> {
    const current = (await this.currentSeason()).season
    const years: number[] = []
    for (let y = 1969; y <= current; y++) years.push(y)
    const won: number[] = []
    for (let i = 0; i < years.length; i += 6) {
      const batch = await Promise.all(
        years.slice(i, i + 6).map(async (y) => {
          const raw = await this.client.divisionChamps(this.leagueIds, y, y >= current).catch(() => null)
          const hit = raw?.records.some((r) => r.teamRecords.some((t) => t.divisionChamp && `ms-${t.team.id}` === teamIdStr))
          return hit ? y : null
        })
      )
      for (const y of batch) if (y) won.push(y)
    }
    return won
  }

  async getTeamPage(teamIdStr: string, season?: number): Promise<TeamPage> {
    const m = /^ms-(\d{1,8})$/.exec(teamIdStr)
    if (!m) throw new NotFoundError(`Unknown team id ${teamIdStr}`)
    const id = Number(m[1])
    const current = (await this.currentSeason()).season
    const year = season ?? current
    const isCurrent = year >= current
    const soft = <T>(p: Promise<T>, what: string): Promise<T | null> =>
      p.catch((err) => {
        log.warn(`team page ${teamIdStr}: ${what} failed`, err instanceof Error ? err.message : err)
        return null
      })
    const [info, schedule, roster, pitching, hitting, history, standings] = await Promise.all([
      this.client.team(id, year),
      soft(this.client.teamSchedule(id, this.sportId, year, isCurrent), 'schedule'),
      soft(this.client.roster(id, year, isCurrent, this.league.id === 'wbc'), 'roster'),
      soft(this.client.teamYearByYear(id, this.sportId, 'pitching'), 'history'),
      soft(this.client.teamYearByYear(id, this.sportId, 'hitting'), 'runs'),
      soft(this.client.teamHistory(id), 'names'),
      soft(this.getStandings(year), 'standings')
    ])
    const raw = info.teams[0]
    if (!raw) throw new NotFoundError(`Unknown team ${teamIdStr}`)
    const team = mapTeam(raw, this.league.id)
    if (team.parent) fillParents([team], await this.mlbClubs(year))
    const names = history ? mapTeamNames(history) : []
    const games = (schedule?.dates ?? [])
      .flatMap((d) => d.games)
      .map((g) => mapScheduleGame(g, this.league.id))
      .filter((g): g is Game => g !== null && (g.away.team.id === team.id || g.home.team.id === team.id))
    const firstYear = Number(raw.firstYearOfPlay)
    return {
      team,
      league: this.league.id,
      season: year,
      ...(raw.venue?.name ? { venue: raw.venue.location?.city ? `${raw.venue.name} · ${raw.venue.location.city}` : raw.venue.name } : {}),
      ...(raw.division?.name ? { group: raw.division.name } : {}),
      ...(firstYear ? { firstYear } : {}),
      standing: standingOf(standings, team.id),
      games: onePerGame(games),
      roster: roster ? mapRoster(roster, this.league.id === 'wbc') : null,
      history: pitching ? mapTeamHistory(pitching, hitting, names, team.name) : null,
      ...(names.length > 1 ? { names } : {})
    }
  }

  async getStats(group: StatGroup, season?: number): Promise<LeagueStats> {
    const current = (await this.currentSeason()).season
    const year = season ?? current
    // Winter leagues share sportId 17 (and the WBC 51): narrow to the league; elsewhere the sport is the league.
    const leagueId = this.sportId === 17 || this.sportId === 51 ? this.leagueIds[0] : undefined
    const isCurrent = year >= current
    if (this.sportId === 51) {
      // The WBC has no regular season: pool play (F) and each knockout round come apart and are added up.
      const [parts, teams] = await Promise.all([
        Promise.all(['F', 'D', 'L', 'W'].map((gt) => this.client.statsTable(this.sportId, leagueId, year, group, 'All', isCurrent, gt).catch(() => ({ stats: [] })))),
        this.getTeams(year).catch(() => [] as TeamRef[])
      ])
      const rows = mergeStatRows(group, parts.map((p) => mapStatsTable(group, p, { stats: [] }, teams)), this.league.group === 'minors')
      return { league: this.id, season: year, group, rows, qualifier: qualifierText(group, true), columns: STATS_COLUMNS[group], updatedAt: this.now().toISOString() }
    }
    const [all, qualified, teams] = await Promise.all([
      this.client.statsTable(this.sportId, leagueId, year, group, 'All', isCurrent),
      this.client.statsTable(this.sportId, leagueId, year, group, 'Qualified', isCurrent),
      this.getTeams(year).catch(() => [] as TeamRef[])
    ])
    return {
      league: this.id,
      season: year,
      group,
      rows: mapStatsTable(group, all, qualified, teams),
      qualifier: qualifierText(group, this.league.group === 'minors'),
      columns: STATS_COLUMNS[group],
      updatedAt: this.now().toISOString()
    }
  }

  async getTeams(season?: number): Promise<TeamRef[]> {
    const year = season ?? (await this.currentSeason()).season
    const raw = await this.client.teams(this.sportId, year)
    const teams = raw.teams
      .filter((t) => t.league?.id !== undefined && this.leagueIds.includes(t.league.id))
      .map((t) => mapTeam(t, this.league.id))
      .sort((a, b) => a.name.localeCompare(b.name))
    if (teams.some((t) => t.parent)) fillParents(teams, await this.mlbClubs(year))
    return teams
  }

  /** The MLB clubs of a season (for the parent organisations of minor league teams). */
  private async mlbClubs(year: number): Promise<TeamRef[]> {
    try {
      return (await this.client.teams(1, year)).teams.map((t) => mapTeam(t, 'mlb'))
    } catch {
      return []
    }
  }
}

/** Team page pieces shared by every provider: the season's standings line. */
export function standingOf(standings: Standings | null, teamId: string): TeamPage['standing'] {
  for (const g of standings?.groups ?? []) {
    const row = g.rows.find((r) => r.team.id === teamId)
    if (row) return { ...row, groupName: g.name, groupSize: g.rows.length }
  }
  return undefined
}

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** Award columns of the competition history (MLB Stats award ids, verified 2026-12-11). */
const HISTORY_AWARDS: Partial<Record<string, { id: string; label: string }[]>> = {
  mlb: [
    { id: 'WSMVP', label: 'WS MVP' },
    { id: 'ALMVP', label: 'AL MVP' },
    { id: 'NLMVP', label: 'NL MVP' }
  ],
  lidom: [
    { id: 'DWLMVP', label: 'MVP' },
    { id: 'DWLFMVP', label: 'Finals MVP' }
  ],
  lvbp: [
    { id: 'VWLMVP', label: 'MVP' },
    { id: 'VWLFMVP', label: 'Finals MVP' }
  ],
  lbprc: [
    { id: 'PWLMVP', label: 'MVP' },
    { id: 'PWLFMVP', label: 'Finals MVP' }
  ],
  lmp: [
    { id: 'LMPMVP', label: 'MVP' },
    { id: 'LMPFMVP', label: 'Finals MVP' }
  ],
  abl: [{ id: 'ABLFMVP', label: 'Finals MVP' }],
  wbc: [{ id: 'WBCMVP', label: 'MVP' }]
}

const CHAMPION_LABEL: Partial<Record<string, string>> = { mlb: 'World Series', wbc: 'Final' }

function minimalTeam(id: string, league: TeamRef['league']): TeamRef {
  return { id, league, name: '', shortName: '', abbreviation: '' }
}

/**
 * A team's season lists a postponed game on its first date and again when it was played, and a
 * suspended game on both days (each marked final): only the last appearance counts, so the
 * schedule shows it once and the record and the last ten count it once.
 */
export function onePerGame(games: Game[]): Game[] {
  const last = new Map<string, Game>()
  for (const g of [...games].sort((a, b) => a.startTime.localeCompare(b.startTime))) {
    last.delete(g.id)
    last.set(g.id, g)
  }
  return [...last.values()]
}
