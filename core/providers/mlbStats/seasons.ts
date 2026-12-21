import { WBC } from '@shared/leagues'
/**
 * Season phase for leagues served by the MLB Stats API, from the season date info
 * returned by v1/league and v1/seasons.
 */
import { addDays } from '@shared/time'
import type { LeagueDef } from '@shared/leagues'
import type { LeagueStatus, SeasonPhase } from '@shared/types'
import type { RawSeasonDateInfo } from './raw'

const shiftYear = (dateKey: string, years: number): string =>
  `${Number(dateKey.slice(0, 4)) + years}${dateKey.slice(4)}`

/**
 * @param current  date info of the league's current season
 * @param next     date info of the following season, when the source already has it
 * @param today    Lisbon calendar date, YYYY-MM-DD
 */
export function mapLeagueStatus(
  league: LeagueDef,
  current: RawSeasonDateInfo | undefined,
  next: RawSeasonDateInfo | undefined,
  today: string
): LeagueStatus {
  if (!current?.regularSeasonStartDate) return estimateLeagueStatus(league, today)

  const regStart = current.regularSeasonStartDate
  const regEnd = current.regularSeasonEndDate ?? current.seasonEndDate ?? regStart
  const postStart = current.postSeasonStartDate
  const postEnd = current.postSeasonEndDate ?? current.seasonEndDate
  const seasonEnd = postEnd ?? regEnd

  let phase: SeasonPhase
  let nextSeasonStart: string | undefined
  if (today < regStart) {
    // Within ~6 weeks of opening day it counts as pre-season.
    phase = today >= addDays(regStart, -42) ? 'preseason' : 'offseason'
    nextSeasonStart = regStart
  } else if (today <= regEnd) {
    phase = 'regular'
  } else if (postStart && today <= seasonEnd) {
    phase = 'postseason'
  } else {
    phase = 'offseason'
    // Tournaments every few years (WBC): the next edition, not "next year".
    nextSeasonStart = league.id === 'wbc' ? WBC.nextEditionEstimatedStart : (next?.regularSeasonStartDate ?? shiftYear(regStart, 1))
  }

  return {
    league: league.id,
    season: current.seasonId ? Number(current.seasonId) : Number(regStart.slice(0, 4)),
    phase,
    regularSeasonStart: regStart,
    regularSeasonEnd: regEnd,
    postSeasonStart: postStart,
    postSeasonEnd: postEnd,
    nextSeasonStart,
    source: 'api'
  }
}

/** Fallback for leagues without season dates (NPB/KBO until their providers exist). */
export function estimateLeagueStatus(league: LeagueDef, today: string): LeagueStatus {
  const month = Number(today.slice(5, 7))
  const year = Number(today.slice(0, 4))
  const { startMonth, endMonth } = league.approxSeason
  const inWindow =
    startMonth <= endMonth ? month >= startMonth && month <= endMonth : month >= startMonth || month <= endMonth
  const nextYear = month >= startMonth ? year + 1 : year
  return {
    league: league.id,
    season: null,
    phase: inWindow ? 'regular' : 'offseason',
    nextSeasonStart: inWindow ? undefined : `${nextYear}-${String(startMonth).padStart(2, '0')}-01`,
    source: 'estimate'
  }
}
