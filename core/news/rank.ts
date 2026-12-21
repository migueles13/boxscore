/**
 * Ranking of the news strip, without Node APIs (runs in the browser on `news.json`).
 */
import { LEAGUES, type LeagueId } from '@shared/leagues'
import type { NewsItem, NewsQuery } from '@shared/types'
import type { FeedDef } from './feeds'

const PRIORITY: Partial<Record<LeagueId, number>> = Object.fromEntries(
  LEAGUES.map((l) => [l.id, l.id === 'wbc' ? 1.4 : l.tier === 1 ? 1.25 : l.tier === 2 ? 1.1 : 1])
)

/** Recency × source weight × league priority × the site's leagues (and clubs, when given). */
export function score(item: NewsItem, ctx: { now: Date; weight: number; leagues: LeagueId[]; teams: string[] }): number {
  const hours = Math.max(0, (ctx.now.getTime() - Date.parse(item.publishedAt)) / 3600_000)
  const recency = 1 / (1 + hours / 10)
  const league = Math.max(...item.leagues.map((l) => PRIORITY[l] ?? 1))
  const followed = item.leagues.some((l) => ctx.leagues.includes(l)) ? 1.2 : 0.8
  const favourite = item.teamIds?.some((t) => ctx.teams.includes(t)) ? 1.4 : 1
  const picture = item.imageUrl ? 1.05 : 1
  return recency * ctx.weight * league * followed * favourite * picture
}

/**
 * The stories to show, best first: English or translated only (never a headline the
 * visitor cannot read), of one league or of the site's leagues.
 */
export function rankNews(
  items: NewsItem[],
  query: NewsQuery,
  ctx: { now: Date; feeds: FeedDef[]; leagues: LeagueId[]; favoriteTeams?: string[] }
): NewsItem[] {
  const weight = (it: NewsItem) => ctx.feeds.find((f) => f.id === it.source.id)?.weight ?? 1
  const ranked = items
    .filter((it) => it.lang === 'en' || !!it.original)
    .filter((it) => (query.league ? it.leagues.includes(query.league) : it.leagues.some((l) => ctx.leagues.includes(l) || l === 'wbc')))
    .map((it) => ({ it, s: score(it, { now: ctx.now, weight: weight(it), leagues: ctx.leagues, teams: ctx.favoriteTeams ?? [] }) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, Math.min(query.limit ?? 40, 100))
    .map(({ it }) => publicItem(it))
  return diversify(ranked)
}

/**
 * Keeps the ranking but spreads the sources: a story whose source already appears
 * twice just above it moves down past stories from other outlets.
 */
export function diversify(items: NewsItem[]): NewsItem[] {
  const rest = [...items]
  const out: NewsItem[] = []
  while (rest.length) {
    const recent = out.slice(-2).map((it) => it.source.id)
    const i = rest.findIndex((it) => !(recent.length === 2 && recent.every((r) => r === it.source.id)))
    out.push(...rest.splice(i < 0 ? 0 : i, 1))
  }
  return out
}

export function publicItem(it: NewsItem): NewsItem {
  const { imageChecked: _ignored, ...rest } = it
  return rest
}
