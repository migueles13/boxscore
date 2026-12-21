/**
 * From raw feed entries to NewsItems: league tagging, canonical URLs, de-duplication
 * (same link, or nearly the same title) and the ranking used by the Home strip.
 */
import { createHash } from 'node:crypto'
import { LEAGUES, type LeagueId } from '@shared/leagues'
import type { NewsItem } from '@shared/types'
import { LEAGUE_KEYWORDS, type FeedDef } from './feeds'
import type { RawNews } from './parse'

/** Stories older than this are not kept. */
export const MAX_AGE_MS = 7 * 24 * 3600_000

/** Link without tracking parameters, fragment or trailing slash. */
export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url)
    u.hash = ''
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref|src|cmp|ncid|soc_)/i.test(k)) u.searchParams.delete(k)
    u.protocol = 'https:'
    u.hostname = u.hostname.replace(/^www\./, '')
    return u.toString().replace(/\/$/, '')
  } catch {
    return url
  }
}

export function newsId(url: string): string {
  return createHash('sha1').update(canonicalUrl(url)).digest('hex').slice(0, 16)
}

/** Leagues of a story, or null when a general feed's story is not about baseball. */
export function tagStory(feed: FeedDef, raw: RawNews): LeagueId[] | null {
  const text = `${raw.title} ${raw.summary ?? ''} ${raw.categories.join(' ')}`
  if (feed.require && !feed.require.test(text)) return null
  if (feed.exclude && feed.exclude.test(`${raw.title} ${raw.categories.join(' ')}`)) return null
  // A category that says MLB in a Japanese/Korean feed is an MLB story, not an NPB one.
  const mlbCategory = feed.lang !== 'en' && raw.categories.some((c) => /^(MLB|メジャー|メジャーリーグ|메이저리그)$/i.test(c.trim()))
  const leagues = new Set<LeagueId>(mlbCategory ? ['mlb'] : feed.leagues)
  for (const { league, re } of LEAGUE_KEYWORDS) {
    // "MLB" alone in a story of a winter league is about the player's past, not about MLB.
    if (league === 'mlb' && leagues.size && !mlbCategory) continue
    if (re.test(text)) leagues.add(league)
  }
  return leagues.size ? [...leagues] : null
}

const ES_WORDS = /\b(el|la|los|las|del|que|con|para|por|una|sus|tras|como|más|también|está|será)\b/gi
const EN_WORDS = /\b(the|and|of|to|with|for|his|her|after|from|will|is|are|was)\b/gi

/** Some English feeds carry Spanish stories (ESPN): read the words, not the feed. */
export function detectLang(feedLang: NewsItem['lang'], text: string): NewsItem['lang'] {
  if (feedLang !== 'en') return feedLang
  const es = (text.match(ES_WORDS) ?? []).length + (/[¿¡ñ]/.test(text) ? 2 : 0)
  const en = (text.match(EN_WORDS) ?? []).length
  return es >= 3 && es > en * 1.5 ? 'es' : 'en'
}

export function toItem(feed: FeedDef, raw: RawNews, now: Date): NewsItem | null {
  const leagues = tagStory(feed, raw)
  if (!leagues) return null
  const published = raw.publishedAt ? Date.parse(raw.publishedAt) : now.getTime()
  if (now.getTime() - published > MAX_AGE_MS) return null
  return {
    id: newsId(raw.url),
    leagues,
    ...(feed.teamIds ? { teamIds: feed.teamIds } : {}),
    title: raw.title,
    ...(raw.summary ? { summary: raw.summary } : {}),
    ...(raw.imageUrl ? { imageUrl: raw.imageUrl } : {}),
    url: raw.url,
    source: { id: feed.id, name: feed.name },
    lang: detectLang(feed.lang, `${raw.title} ${raw.summary ?? ''}`),
    // Future dates (wrong time zones) are capped at now.
    publishedAt: new Date(Math.min(published, now.getTime())).toISOString()
  }
}

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  )

/** Jaccard similarity of two titles' words. */
export function titleSimilarity(a: string, b: string): number {
  const x = words(a)
  const y = words(b)
  if (!x.size || !y.size) return a === b ? 1 : 0
  let common = 0
  for (const w of x) if (y.has(w)) common++
  return common / (x.size + y.size - common)
}

/**
 * Same story twice: same canonical link, or titles at least 80% alike (wire stories
 * syndicated by several outlets). The first one wins, so pass the best sources first;
 * leagues and clubs of the duplicates are merged into it.
 */
export function dedupe(items: NewsItem[]): NewsItem[] {
  const out: NewsItem[] = []
  for (const item of items) {
    const twin = out.find((o) => o.id === item.id || (o.lang === item.lang && titleSimilarity(o.title, item.title) >= 0.8))
    if (!twin) {
      out.push(item)
      continue
    }
    twin.leagues = [...new Set([...twin.leagues, ...item.leagues])]
    if (item.teamIds) twin.teamIds = [...new Set([...(twin.teamIds ?? []), ...item.teamIds])]
    if (!twin.imageUrl && item.imageUrl) twin.imageUrl = item.imageUrl
  }
  return out
}

export { score } from './rank'
