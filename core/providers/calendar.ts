import type { CalendarDay, Game, GameType } from '@shared/types'

/** Days with games, from a full list of a season's games. */
export function mapCalendarFromGames(games: Game[]): CalendarDay[] {
  const byDate = new Map<string, { games: number; types: Set<GameType> }>()
  for (const g of games) {
    if (!g.officialDate) continue
    const e = byDate.get(g.officialDate) ?? { games: 0, types: new Set<GameType>() }
    e.games++
    e.types.add(g.gameType)
    byDate.set(g.officialDate, e)
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, e]) => ({ date, games: e.games, types: [...e.types] }))
}
