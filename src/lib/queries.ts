import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LeagueId } from '@shared/leagues'
import type { GameLogQuery, StandingsKind, StatGroup, UserPrefs } from '@shared/types'
import { call } from './api'

export const qk = {
  prefs: ['prefs'] as const,
  appInfo: ['app', 'info'] as const,
  leagueStatus: ['leagues', 'status'] as const
}

export function usePrefs() {
  return useQuery({ queryKey: qk.prefs, queryFn: () => call('prefs:get'), staleTime: Infinity })
}

export function useSetPrefs() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<UserPrefs>) => call('prefs:set', patch),
    onMutate: async (patch) => {
      const prev = qc.getQueryData<UserPrefs>(qk.prefs)
      if (prev) qc.setQueryData(qk.prefs, { ...prev, ...patch })
      return { prev }
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.prefs, ctx.prev)
    },
    onSuccess: (next) => qc.setQueryData(qk.prefs, next)
  })
}

export function useAppInfo() {
  return useQuery({ queryKey: qk.appInfo, queryFn: () => call('app:info'), staleTime: Infinity })
}

export function useLeagueStatuses() {
  return useQuery({
    queryKey: qk.leagueStatus,
    queryFn: () => call('leagues:status'),
    staleTime: 30 * 60_000,
    refetchInterval: 60 * 60_000
  })
}

// ---------------------------------------------------------------- phase 2: games & standings

export function useScheduleDay(date: string, leagues?: LeagueId[]) {
  return useQuery({
    queryKey: ['schedule', date, leagues?.join(',') ?? 'prefs'],
    queryFn: () => call('schedule:day', { date, ...(leagues ? { leagues } : {}) }),
    placeholderData: keepPreviousData,
    // Leagues still loading: 2 s. Live games refresh every 15 s; otherwise once a minute.
    refetchInterval: (q) => (q.state.data?.pending ? 2_000 : q.state.data?.games.some((g) => g.status === 'live') ? 15_000 : 60_000)
  })
}

export function useGameDetail(gameId: string) {
  return useQuery({
    queryKey: ['game', gameId],
    queryFn: () => call('game:detail', gameId),
    refetchInterval: (q) => {
      const s = q.state.data?.game.status
      return s === 'live' ? 10_000 : s === 'pregame' || s === 'scheduled' ? 60_000 : false
    }
  })
}

export function useStandings(league: LeagueId, season?: number, kind: StandingsKind = 'regular') {
  return useQuery({
    queryKey: ['standings', league, season ?? 'current', kind],
    queryFn: () => call('standings:get', { league, ...(season ? { season } : {}), ...(kind !== 'regular' ? { kind } : {}) }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000
  })
}

export function useTeams(league: LeagueId, season?: number) {
  return useQuery({
    queryKey: ['teams', league, season ?? 'current'],
    queryFn: () => call('teams:list', { league, ...(season ? { season } : {}) }),
    placeholderData: keepPreviousData,
    staleTime: 60 * 60_000
  })
}

export function useTeamPage(league: LeagueId, teamId: string, season?: number) {
  return useQuery({
    queryKey: ['team', league, teamId, season ?? 'current'],
    queryFn: () => call('team:page', { league, teamId, ...(season ? { season } : {}) }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000
  })
}

// ---------------------------------------------------------------- history, playoffs, media

export function useSeasons(league: LeagueId) {
  return useQuery({ queryKey: ['seasons', league], queryFn: () => call('league:seasons', league), staleTime: 6 * 60 * 60_000 })
}

export function useCalendar(league: LeagueId, season: number | undefined) {
  return useQuery({
    queryKey: ['calendar', league, season],
    queryFn: () => call('league:calendar', { league, season }),
    enabled: season !== undefined,
    staleTime: 30 * 60_000
  })
}

export function usePlayoffs(league: LeagueId, season?: number) {
  return useQuery({
    queryKey: ['playoffs', league, season ?? 'current'],
    queryFn: () => call('playoffs:get', { league, ...(season ? { season } : {}) }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.rounds.some((r) => r.series.some((s) => s.status === 'live')) ? 30_000 : false),
    staleTime: 60_000
  })
}

export function useGameMedia(gameId: string, enabled = true) {
  return useQuery({ queryKey: ['media', gameId], queryFn: () => call('game:media', gameId), enabled, staleTime: 10 * 60_000 })
}

/** Pitch-by-pitch steps of a finished game (fetched only when the replay is opened). */
export function useGameReplay(gameId: string, enabled: boolean) {
  return useQuery({ queryKey: ['replay', gameId], queryFn: () => call('game:replay', gameId), enabled, staleTime: 60 * 60_000 })
}

/** Logo colours for a set of teams (main process reads them from the cached logos). */
export function useTeamColors(teamIds: string[]) {
  const ids = [...new Set(teamIds)].sort()
  return useQuery({
    queryKey: ['teamColors', ids.join(',')],
    queryFn: () => call('teams:colors', ids.slice(0, 200)),
    enabled: ids.length > 0,
    staleTime: Infinity,
    placeholderData: keepPreviousData
  })
}

/** A club's titles: loaded apart from the team page (MLB division titles take a few requests the first time). */
export function useTeamTitles(league: LeagueId, teamId: string) {
  return useQuery({
    queryKey: ['team-titles', league, teamId],
    queryFn: () => call('team:titles', { league, teamId }),
    staleTime: 60 * 60_000
  })
}

/** A team's season-by-season record when the team page leaves it out (built from many source pages). */
export function useTeamHistory(league: LeagueId, teamId: string, season: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['team-history', league, teamId, season ?? 'current'],
    queryFn: () => call('team:history', { league, teamId, ...(season ? { season } : {}) }),
    enabled,
    staleTime: 60 * 60_000
  })
}

export function useLeagueAwards(league: LeagueId, season?: number) {
  return useQuery({
    queryKey: ['league-awards', league, season ?? 'current'],
    queryFn: () => call('league:awards', { league, ...(season ? { season } : {}) }),
    staleTime: 60 * 60_000
  })
}

export function useLeagueRecords(league: LeagueId, enabled = true) {
  return useQuery({
    queryKey: ['league-records', league],
    queryFn: () => call('league:records', league),
    enabled,
    staleTime: 6 * 60 * 60_000
  })
}

export function useTeamRecords(league: LeagueId, teamId: string, enabled = true) {
  return useQuery({
    queryKey: ['team-records', league, teamId],
    queryFn: () => call('team:records', { league, teamId }),
    enabled,
    staleTime: 6 * 60 * 60_000
  })
}

export function useLeagueHistory(league: LeagueId, enabled = true) {
  return useQuery({
    queryKey: ['league-history', league],
    queryFn: () => call('league:history', league),
    enabled,
    staleTime: 60 * 60_000
  })
}

/** Ranked news (every league, or one league); `news.json` is rebuilt every 30 minutes. */
export function useNews(league?: LeagueId, limit = 40) {
  return useQuery({
    queryKey: ['news', league ?? 'all', limit],
    queryFn: () => call('news:list', { ...(league ? { league } : {}), limit }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000
  })
}

// ---------------------------------------------------------------- phase 7: Diamond Reference

export function useLeagueStats(league: LeagueId, group: StatGroup, season?: number, enabled = true) {
  return useQuery({
    queryKey: ['stats', league, group, season ?? 'current'],
    queryFn: () => call('stats:league', { league, group, ...(season ? { season } : {}) }),
    placeholderData: keepPreviousData,
    staleTime: 10 * 60_000,
    enabled
  })
}

export function usePlayer(playerId: string) {
  return useQuery({
    queryKey: ['player', playerId],
    queryFn: () => call('player:page', playerId),
    staleTime: 30 * 60_000,
    // The page opens with the player's own data; the slower parts are asked for until they arrive (about 45 s at most).
    refetchInterval: (q) => (q.state.data?.pending && q.state.dataUpdateCount < 20 ? 1_500 : false)
  })
}

export function useGameLog(q: GameLogQuery | null) {
  return useQuery({
    queryKey: ['gameLog', q?.playerId, q?.group, q?.season, q?.level],
    queryFn: () => call('player:gameLog', q!),
    enabled: !!q,
    staleTime: 10 * 60_000
  })
}

export function useSearch(query: string) {
  const q = query.trim()
  return useQuery({
    queryKey: ['search', q.toLowerCase()],
    queryFn: () => call('search:query', q),
    enabled: q.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000
  })
}

/** Tournament Mode: the WBC or a final being played (asOf: replay a past instant). */
export function useTournament(asOf?: string) {
  return useQuery({
    queryKey: ['tournament', asOf ?? 'now'],
    queryFn: () => call('tournament:state', asOf ? { asOf } : {}),
    staleTime: 30_000,
    refetchInterval: asOf ? false : 30_000,
    placeholderData: keepPreviousData
  })
}
