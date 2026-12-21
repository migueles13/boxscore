/**
 * Diamond Reference: player pages and game logs (MLB Stats API: MLB, the minors and
 * the winter leagues in one career; npb.jp for NPB careers, joined to the MLB one
 * through the Chadwick register), and the global search (players, teams, leagues). Players met anywhere in the app go into a local FTS5 index, so
 * search answers instantly and offline; the API's people search fills the rest.
 */
import { LEAGUES, groupOf, type LeagueId } from '@shared/leagues'
import type { GameLogQuery, LeagueAwards, LeagueStats, PlayerCareer, PlayerGameLog, PlayerPage, PlayerPhotoCredit, SearchPlayer, SearchResults, TeamPage, TeamRef } from '@shared/types'
import type { MlbStatsClient } from '../providers/mlbStats/client'
import { mapCareer, mapGameLog, mapPlayerPage, mergeCareers } from '../providers/mlbStats/players'
import type { NpbProvider } from '../providers/npb/provider'
import type { NpbPlayerPage } from '../providers/npb/parse'
import { npbCareer, npbName } from '../providers/npb/stats'
import { npbTeam, franchiseByName } from '../providers/npb/teams'
import { registerName, type PlayerRegister, type RegisterEntry } from './register'
import { withPlus, type LeagueAverages } from './leagueAverages'
import { fillParents } from '../providers/mlbStats/mappers'
import type { RawPersonFull } from '../providers/mlbStats/raw'
import type { ProviderRegistry } from '../providers/registry'
import { NotFoundError } from '../lib/errors'
import { createLogger } from '../lib/log'
import type { PhotoStore } from './photos'

const log = createLogger('players')

export interface PlayerIndex {
  upsert(players: SearchPlayer[]): void
  search(query: string, limit: number): SearchPlayer[]
}

const LEVEL_SPORT: Record<string, number> = { MLB: 1, AAA: 11, AA: 12, 'A+': 13, A: 14, 'A-': 15, Rookie: 16 }

export function parsePlayerId(id: string): number | null {
  const m = /^ms-(\d{1,9})$/.exec(id)
  return m ? Number(m[1]) : null
}

/** `npb-p01305137` -> "01305137" (the npb.jp player id). */
export function parseNpbPlayerId(id: string): string | null {
  return /^npb-p(\d{6,10})$/.exec(id)?.[1] ?? null
}

const NPB_POSITIONS: Record<string, string> = { pitcher: 'P', catcher: 'C', infielder: 'IF', outfielder: 'OF' }

/** 175 (cm) -> `5' 9"` */
export function feetInches(cm: number): string {
  const inches = Math.round(cm / 2.54)
  return `${Math.floor(inches / 12)}' ${inches % 12}"`
}

const npbUrl = (id: string, lang: 'en' | 'ja'): string => (lang === 'en' ? `https://npb.jp/bis/eng/players/${id}.html` : `https://npb.jp/bis/players/${id}.html`)

/** Baseball-Reference for a player with no MLB page: the register page (minors/foreign leagues), else a search. */
function bbrefLink(e: RegisterEntry | null, name: string): string {
  if (e?.bbref) return `https://www.baseball-reference.com/players/${e.bbref[0]}/${e.bbref}.shtml`
  if (e?.bbrefMinors) return `https://www.baseball-reference.com/register/player.fcgi?id=${encodeURIComponent(e.bbrefMinors)}`
  return `https://www.baseball-reference.com/search/search.fcgi?search=${encodeURIComponent(name)}`
}

const ageOn = (birth: string, now: Date): number | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth)
  if (!m) return undefined
  let age = now.getUTCFullYear() - Number(m[1])
  if (now.getUTCMonth() + 1 < Number(m[2]) || (now.getUTCMonth() + 1 === Number(m[2]) && now.getUTCDate() < Number(m[3]))) age--
  return age
}

/**
 * A player page from npb.jp alone (no MLB career). The name comes from the English page,
 * else from the register: a retired player with neither is not shown (no Japanese text in the app).
 */
export function mapNpbPlayerPage(id: string, data: NpbPlayerPage, entry: RegisterEntry | null, now: Date): PlayerPage | null {
  const name = data.name ? npbName(data.name) : entry ? registerName(entry) : null
  if (!name) return null
  const hitting = npbCareer('hitting', data.batting)
  const pitching = npbCareer('pitching', data.pitching)
  const pos = data.position ? (NPB_POSITIONS[data.position.toLowerCase()] ?? data.position) : pitching.rows.length >= hitting.rows.length && pitching.rows.length ? 'P' : '–'
  const last = Math.max(0, ...[...hitting.rows, ...pitching.rows].map((r) => r.season))
  const key = data.club ? franchiseByName(data.club) : null
  const team = key ? npbTeam('npb', false, key, last || now.getUTCFullYear()) : null
  const [given, family] = data.name ? (/^([^,]+),\s*(.+)$/.exec(data.name)?.slice(1).reverse() ?? []) : [entry?.first, entry?.last]
  const birth = data.born ?? entry?.birth
  const age = birth ? ageOn(birth, now) : undefined
  return {
    id: `npb-p${id}`,
    name,
    ...(given ? { firstName: given } : {}),
    ...(family ? { lastName: family } : {}),
    position: pos,
    ...(data.position ? { positionName: data.position } : {}),
    ...(data.bats ? { bats: data.bats } : {}),
    ...(data.throws ? { throws: data.throws } : {}),
    ...(birth ? { birthDate: birth } : {}),
    ...(age !== undefined && data.lang === 'en' ? { age } : {}),
    ...(data.heightCm ? { height: feetInches(data.heightCm) } : {}),
    ...(data.weightKg ? { weight: Math.round(data.weightKg * 2.20462) } : {}),
    // npb.jp has English pages for active players only.
    active: data.lang === 'en',
    ...(team && data.lang === 'en' ? { currentTeam: { id: team.id, name: team.name, league: 'npb' as const } } : {}),
    photoUrl: null,
    primary: pos === 'P' ? 'pitching' : 'hitting',
    hitting,
    pitching,
    awards: [],
    links: [
      { label: 'NPB.jp', url: npbUrl(id, data.lang) },
      { label: 'Baseball-Reference', url: bbrefLink(entry, name) }
    ]
  }
}

/** Search entry for a person from the API. */
export function searchEntry(p: RawPersonFull): SearchPlayer {
  const first = p.mlbDebutDate?.slice(0, 4)
  const last = p.lastPlayedDate?.slice(0, 4)
  return {
    id: `ms-${p.id}`,
    name: p.fullName,
    position: p.primaryPosition?.abbreviation,
    ...(p.currentTeam?.name ? { team: p.currentTeam.name } : {}),
    active: p.active ?? false,
    ...(!p.active && first ? { years: last && last !== first ? `${first}–${last}` : first } : {})
  }
}

const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/**
 * Best first: name starts with the query, then a word of it does, then active players;
 * ties keep the source's order (the API lists the best known players first).
 */
export function rankPlayers(query: string, players: SearchPlayer[]): SearchPlayer[] {
  const q = norm(query.trim())
  const score = (p: SearchPlayer) => {
    const n = norm(p.name)
    let s = 0
    if (n === q) s += 100
    else if (n.startsWith(q)) s += 60
    else if (n.split(/\s+/).some((w) => w.startsWith(q.split(/\s+/)[0] ?? ''))) s += 30
    if (p.active) s += 10
    if (p.league && groupOf(LEAGUES.find((l) => l.id === p.league)!) === 'main') s += 2
    return s
  }
  return players
    .map((p, i) => ({ p, i, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p)
}

export class PlayerService {
  private teamsCache: { at: number; teams: TeamRef[] } | null = null

  constructor(
    private readonly client: MlbStatsClient,
    private readonly registry: ProviderRegistry,
    private readonly index: PlayerIndex | null,
    private readonly now: () => Date = () => new Date(),
    private readonly photos?: Pick<PhotoStore, 'ensure'>,
    /** `ready` (in the browser): the register is still downloading; lookups wait for it, at most 5 s. */
    private readonly register?: Pick<PlayerRegister, 'byNpb' | 'byMlbam'> & { ready?: Promise<void> },
    private readonly averages?: Pick<LeagueAverages, 'seasons'>
  ) {}

  private async registerReady(): Promise<void> {
    const ready = this.register?.ready
    if (ready) await Promise.race([ready, new Promise<void>((r) => setTimeout(r, 5000))])
  }

  /** OPS+ / ERA+ for the MLB rows; a first view waits at most 5 s (the averages are cached for the next one). */
  private async plus(hitting: PlayerCareer, pitching: PlayerCareer): Promise<[PlayerCareer, PlayerCareer]> {
    if (!this.averages) return [hitting, pitching]
    const years = [...hitting.rows, ...pitching.rows].filter((r) => r.level === 'MLB').map((r) => r.season)
    if (!years.length) return [hitting, pitching]
    const avg = await Promise.race([this.averages.seasons(years), new Promise<null>((r) => setTimeout(() => r(null), 5000))]).catch(() => null)
    return avg ? [withPlus('hitting', hitting, avg), withPlus('pitching', pitching, avg)] : [hitting, pitching]
  }

  private npb(): NpbProvider | null {
    const p = this.registry.get('npb') as Partial<NpbProvider> | undefined
    return p && typeof p.getPlayer === 'function' ? (p as NpbProvider) : null
  }

  /** The npb.jp side of a career (null when npb.jp is down: the page still shows the rest). */
  private async npbData(npbId: string): Promise<NpbPlayerPage | null> {
    try {
      return (await this.npb()?.getPlayer(npbId)) ?? null
    } catch (err) {
      log.warn(`npb player ${npbId}`, err instanceof Error ? err.message : err)
      return null
    }
  }

  private async npbPage(npbId: string): Promise<PlayerPage> {
    await this.registerReady()
    const entry = this.register?.byNpb(npbId) ?? null
    // A player with an MLB career has one page: the MLB one, with the NPB seasons in it.
    if (entry?.mlbam && entry.mlbFirst) return this.page(`ms-${entry.mlbam}`)
    const data = await this.npb()?.getPlayer(npbId)
    if (!data) throw new NotFoundError(`Player ${npbId} not found on npb.jp`)
    const page = mapNpbPlayerPage(npbId, data, entry, this.now())
    if (!page) throw new NotFoundError(`No English name for NPB player ${npbId}`)
    this.remember([{ id: page.id, name: page.name, position: page.position, league: 'npb', active: page.active, ...(page.currentTeam ? { team: page.currentTeam.name } : {}) }])
    return page
  }

  /** The photo, if it arrives within a few seconds (else the card loads it on its own). */
  private async photo(pid: number): Promise<{ url: string | null; credit?: PlayerPhotoCredit }> {
    const url = `logo://player/${pid}`
    if (!this.photos) return { url }
    const timeout = new Promise<'late'>((r) => setTimeout(() => r('late'), 6000))
    const found = await Promise.race([this.photos.ensure(String(pid)).catch(() => null), timeout])
    if (found === 'late') return { url }
    if (!found) return { url: null }
    return { url, ...(found.credit ? { credit: found.credit } : {}) }
  }

  /**
   * Names the NPB winners of an awards answer (`npb-p{id}` with no name): the register first (a player
   * with an MLB career links to his MLB page), else the English npb.jp page. Unnamed ones keep only the team.
   */
  async nameAwards(awards: LeagueAwards): Promise<LeagueAwards> {
    const ids = new Set<string>()
    for (const s of awards.sections) for (const a of s.awards) for (const w of a.winners) if (w.player && !w.player.name) ids.add(w.player.id)
    if (!ids.size) return awards
    const named = new Map<string, { id: string; name: string }>()
    for (const id of ids) {
      const npbId = parseNpbPlayerId(id)
      if (!npbId) continue
      await this.registerReady()
      const entry = this.register?.byNpb(npbId) ?? null
      if (entry) {
        named.set(id, { id: entry.mlbam && entry.mlbFirst ? `ms-${entry.mlbam}` : id, name: registerName(entry) })
        continue
      }
      const data = await this.npbData(npbId)
      if (data?.name) named.set(id, { id, name: npbName(data.name) })
    }
    const sections = awards.sections.map((s) => ({
      ...s,
      awards: s.awards
        .map((a) => ({
          ...a,
          winners: a.winners
            .map(({ player, ...w }) => {
              const p = player && (player.name ? player : named.get(player.id))
              return { ...w, ...(p ? { player: p } : {}) }
            })
            .filter((w) => w.player || w.team)
        }))
        .filter((a) => a.winners.length)
    }))
    return { ...awards, sections: sections.filter((s) => s.awards.length) }
  }

  async page(id: string): Promise<PlayerPage> {
    const npbId = parseNpbPlayerId(id)
    if (npbId) return this.npbPage(npbId)
    const pid = parsePlayerId(id)
    if (pid === null) throw new NotFoundError(`No page for player ${id}`)
    await this.registerReady()
    const entry = this.register?.byMlbam(pid) ?? null
    const [people, hit, pitch, photo, npbData] = await Promise.all([
      this.client.person(pid),
      this.client.personYearByYear(pid, 'hitting'),
      this.client.personYearByYear(pid, 'pitching'),
      this.photo(pid),
      // npb.jp is read one page at a time: when the queue is long the page comes without the
      // NPB seasons (they are cached by then for the next visit).
      entry ? Promise.race([this.npbData(entry.npb), new Promise<null>((r) => setTimeout(() => r(null), 10_000))]) : Promise.resolve(null)
    ])
    const person = people.people?.[0]
    if (!person) throw new NotFoundError(`Player ${id} not found`)
    let hitting = mapCareer('hitting', hit)
    let pitching = mapCareer('pitching', pitch)
    if (npbData) {
      // NPB seasons from npb.jp, in the same career tables (Ohtani: Fighters, then the Angels).
      hitting = mergeCareers('hitting', hitting, npbCareer('hitting', npbData.batting))
      pitching = mergeCareers('pitching', pitching, npbCareer('pitching', npbData.pitching))
    }
    ;[hitting, pitching] = await this.plus(hitting, pitching)
    const minors = [...hitting.rows, ...pitching.rows].filter((r) => r.parent)
    if (minors.length) fillParents(minors, await this.mlbClubs())
    // The current team's league: the newest season row with that team.
    const teamId = person.currentTeam ? `ms-${person.currentTeam.id}` : undefined
    const teamLeague = [...hitting.rows, ...pitching.rows].filter((r) => r.team?.id === teamId).sort((a, b) => b.season - a.season)[0]?.league
    const page = mapPlayerPage(person, hitting, pitching, photo.url, teamLeague)
    if (photo.credit) page.photoCredit = photo.credit
    if (entry && npbData) page.links.splice(1, 0, { label: 'NPB.jp', url: npbUrl(entry.npb, npbData.lang) })
    this.remember([{ ...searchEntry(person), ...(page.currentTeam ? { team: page.currentTeam.name } : {}), ...(teamLeague ? { league: teamLeague } : {}) }])
    return page
  }

  async gameLog(q: GameLogQuery): Promise<PlayerGameLog> {
    const pid = parsePlayerId(q.playerId)
    if (pid === null) throw new NotFoundError(`No game log for ${q.playerId}`)
    const league = LEAGUES.find((l) => l.provider === 'ms' && l.shortName === q.level)
    const sportId = LEVEL_SPORT[q.level] ?? league?.sportId
    if (!sportId) throw new NotFoundError(`No game log for level ${q.level}`)
    const current = q.season >= this.now().getUTCFullYear() - 1
    const raw = await this.client.gameLog(pid, q.group, q.season, sportId, current)
    let rows = mapGameLog(q.group, raw)
    // Winter leagues share a sport: keep the league's games only.
    if (sportId === 17 && league?.sourceLeagueIds) {
      const ids = new Set(league.sourceLeagueIds)
      const leagueOf = new Map(raw.stats.flatMap((b) => b.splits).map((s) => [s.date, s.league?.id]))
      rows = rows.filter((r) => {
        const lid = leagueOf.get(r.date)
        return lid === undefined || ids.has(lid)
      })
    }
    return { season: q.season, group: q.group, level: q.level, rows }
  }

  /** Today's MLB clubs (cached by the provider): abbreviations for parent organisations. */
  private async mlbClubs(): Promise<TeamRef[]> {
    try {
      return (await this.registry.get('mlb')?.getTeams()) ?? []
    } catch {
      return []
    }
  }

  /** Puts a team's roster into the search index (players with a page only). */
  indexRoster(page: TeamPage): void {
    const entries: SearchPlayer[] = []
    for (const r of page.roster ?? []) {
      if (!/^(?:ms-\d+|npb-p\d{6,10})$/.test(r.player.id)) continue
      entries.push({ id: r.player.id, name: r.player.name, ...(r.position ? { position: r.position } : {}), team: page.team.name, league: page.league, active: true })
    }
    this.remember(entries)
  }

  /** Puts the players of a league table into the search index. */
  indexStats(stats: LeagueStats): void {
    const entries: SearchPlayer[] = []
    for (const r of stats.rows) {
      if (!r.player.id) continue
      entries.push({ id: r.player.id, name: r.player.name, ...(r.position ? { position: r.position } : {}), ...(r.team?.name ? { team: r.team.name } : {}), league: stats.league, active: true })
    }
    this.remember(entries)
  }

  private remember(entries: SearchPlayer[]): void {
    if (!this.index || !entries.length) return
    try {
      this.index.upsert(entries)
    } catch (err) {
      log.warn('player index write failed', err)
    }
  }

  private async allTeams(): Promise<TeamRef[]> {
    if (this.teamsCache && Date.now() - this.teamsCache.at < 60 * 60 * 1000) return this.teamsCache.teams
    const leagues = this.registry.leagues().filter((id) => groupOf(LEAGUES.find((l) => l.id === id)!) !== 'minors')
    const lists = await Promise.allSettled(leagues.map((id) => this.registry.get(id)!.getTeams()))
    const teams = lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    this.teamsCache = { at: Date.now(), teams }
    return teams
  }

  async search(query: string): Promise<SearchResults> {
    const q = query.trim().slice(0, 60)
    if (q.length < 2) return { query, players: [], teams: [], leagues: [] }
    const nq = norm(q)
    const local = this.index ? this.index.search(q, 15) : []
    const remote =
      q.length >= 3
        ? await this.client
            .searchPeople(q)
            .then((r) => (r.people ?? []).map(searchEntry))
            .catch((err) => {
              log.warn('people search failed', err instanceof Error ? err.message : err)
              return [] as SearchPlayer[]
            })
        : []
    // The index knows the league and team; the API knows who is retired.
    // Map order = rank tiebreak: the API's order first, then players only the index knows.
    const byId = new Map<string, SearchPlayer>()
    for (const p of remote) byId.set(p.id, p)
    for (const p of local) byId.set(p.id, { ...byId.get(p.id), ...p, active: byId.get(p.id)?.active ?? p.active, ...(byId.get(p.id)?.years ? { years: byId.get(p.id)!.years } : {}) })
    this.remember(remote.filter((p) => !local.some((l) => l.id === p.id)))
    const players = rankPlayers(q, [...byId.values()]).slice(0, 12)

    const teams = (await this.allTeams().catch(() => [] as TeamRef[]))
      .filter((t) => [t.name, t.shortName, t.abbreviation, t.locationName ?? ''].some((s) => norm(s).includes(nq)))
      .slice(0, 8)
    const leagues = LEAGUES.filter((l) => l.available && [l.name, l.shortName, l.id].some((s) => norm(s).includes(nq))).map((l) => l.id as LeagueId)
    return { query, players, teams, leagues }
  }
}
