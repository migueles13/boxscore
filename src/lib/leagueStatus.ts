import type { LeagueStatus } from '@shared/types'
import { formatMonthDay } from '@shared/time'
import { t } from '@/i18n'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const withYear = (dateKey: string, today: string): string =>
  dateKey.slice(0, 4) === today.slice(0, 4) ? formatMonthDay(dateKey) : `${formatMonthDay(dateKey)}, ${dateKey.slice(0, 4)}`

/** One-line description of where a league is in its season. */
export function describeStatus(s: LeagueStatus, today: string): string {
  switch (s.phase) {
    case 'regular':
      if (s.postSeasonStart && s.regularSeasonEnd && s.regularSeasonEnd >= today)
        return t('status.regularEnds', { date: withYear(s.regularSeasonEnd, today) })
      return s.source === 'estimate' ? t('status.estimate') : t('phase.regular')
    case 'postseason':
      if (s.postSeasonStart && s.postSeasonStart > today) return t('status.playoffsFrom', { date: withYear(s.postSeasonStart, today) })
      return s.postSeasonEnd ? t('status.playoffsUntil', { date: withYear(s.postSeasonEnd, today) }) : t('phase.postseason')
    case 'preseason':
      return s.nextSeasonStart ? t('status.openingDay', { date: withYear(s.nextSeasonStart, today) }) : t('phase.preseason')
    case 'offseason':
      if (!s.nextSeasonStart) return t('phase.offseason')
      if (s.source === 'estimate') return t('status.returnsInMonth', { month: MONTHS[Number(s.nextSeasonStart.slice(5, 7)) - 1] ?? '' })
      return t('status.returnsOn', { date: withYear(s.nextSeasonStart, today) })
  }
}

export function isActivePhase(s: LeagueStatus | undefined): boolean {
  return s?.phase === 'regular' || s?.phase === 'postseason'
}
