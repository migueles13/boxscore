import type { Game, InningMarker } from '@shared/types'
import { formatTime, formatVenueTime, lisbonDayOffset } from '@shared/time'
import { t } from '@/i18n'

/** "▲ 7th", "Mid 7th", "▼ 9th", "End 3rd" */
export function inningLabel(inning: InningMarker | null | undefined): string {
  if (!inning) return ''
  switch (inning.state) {
    case 'top':
      return `▲ ${inning.ordinal}`
    case 'bottom':
      return `▼ ${inning.ordinal}`
    case 'middle':
      return t('game.mid', { inning: inning.ordinal })
    case 'end':
      return t('game.end', { inning: inning.ordinal })
  }
}

/** Status line for a scoreboard tile. */
export function statusLabel(game: Game): string {
  switch (game.status) {
    case 'live':
      return game.statusDetail.startsWith('Delayed') ? game.statusDetail : inningLabel(game.inning)
    case 'final': {
      const n = game.linescore?.innings.length ?? game.scheduledInnings
      return n !== game.scheduledInnings && n > 0 ? t('game.finalExtra', { innings: n }) : t('game.final')
    }
    case 'postponed':
      return t('game.postponed')
    case 'suspended':
      return t('game.suspended')
    case 'cancelled':
      return t('game.cancelled')
    case 'pregame':
    case 'scheduled':
      return game.startTimeTbd ? t('game.tbd') : formatTime(game.startTime)
  }
}

/** "+1" when the first pitch is already the next calendar day in Lisbon. */
export function dayOffsetLabel(game: Game): string | null {
  const off = lisbonDayOffset(game.startTime, game.officialDate)
  return off === 0 ? null : off > 0 ? `+${off}` : String(off)
}

/** Tooltip: local time at the ballpark. */
export function localTimeTooltip(game: Game): string | undefined {
  if (!game.venue?.timeZone || game.startTimeTbd) return undefined
  return t('game.localTime', { time: formatVenueTime(game.startTime, game.venue.timeZone), venue: game.venue.name })
}

export const isUnderway = (g: Game): boolean => g.status === 'live' || g.status === 'final' || g.status === 'suspended'
