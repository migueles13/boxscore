/**
 * News in the browser: the GitHub Action collects and translates the stories every
 * 30 minutes into `news.json`; the site ranks them here (by league, recency, source).
 */
import { FEEDS } from '@core/news/feeds'
import { rankNews } from '@core/news/rank'
import type { LeagueId } from '@shared/leagues'
import type { NewsFeed, NewsItem, NewsQuery, TranslationStatus } from '@shared/types'

export interface NewsFile {
  updatedAt: string | null
  translation: TranslationStatus
  items: NewsItem[]
}

const EMPTY: NewsFile = { updatedAt: null, translation: { engine: 'none', hasDeeplKey: false, pending: 0 }, items: [] }
const REFRESH_MS = 5 * 60_000

export function staticNews(url: string, leagues: () => LeagueId[]) {
  let file: NewsFile | null = null
  let at = 0
  let loading: Promise<NewsFile> | null = null
  const load = (): Promise<NewsFile> => {
    if (file && Date.now() - at < REFRESH_MS) return Promise.resolve(file)
    loading ??= fetch(url, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<NewsFile>) : (file ?? EMPTY)))
      .catch(() => file ?? EMPTY)
      .then((f) => {
        file = f
        at = Date.now()
        return f
      })
      .finally(() => (loading = null))
    return loading
  }
  return {
    async list(query: NewsQuery): Promise<NewsFeed> {
      const f = await load()
      return { items: rankNews(f.items, query, { now: new Date(), feeds: FEEDS, leagues: leagues() }), translation: f.translation, updatedAt: f.updatedAt }
    }
  }
}
