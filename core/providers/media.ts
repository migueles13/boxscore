import type { LeagueDef } from '@shared/leagues'
import { formatMonthDay } from '@shared/time'
import type { Game, GameMediaLink } from '@shared/types'

/**
 * A YouTube search for the game's highlights. Only a link: the app never scrapes
 * YouTube, and the user opens the results in the browser.
 */
export function youtubeSearchLink(league: LeagueDef, game: Game): GameMediaLink {
  const year = game.officialDate.slice(0, 4)
  const q = `${game.away.team.name} vs ${game.home.team.name} ${formatMonthDay(game.officialDate)} ${year} ${league.highlightsQuery ?? 'highlights'}`
  return {
    label: 'Search highlights on YouTube',
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    kind: 'youtube'
  }
}
