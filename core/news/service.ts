/**
 * News pipeline (plan section 2.4), in the main process: every 12 minutes fetch the
 * feeds -> parse -> tag by league -> de-duplicate -> pictures for stories without one
 * (og:image, robots.txt respected) -> keep -> translate what is not English. It runs in
 * the GitHub Action (`scripts/build-news.ts`), which publishes the stories as `news.json`;
 * the site ranks them in the browser (`rank.ts`).
 */
import type { LeagueId } from '@shared/leagues'
import type { NewsFeed, NewsItem, NewsQuery } from '@shared/types'
import { createLogger } from '../lib/log'
import { RobotsCache } from '../lib/robots'
import { FEEDS, type FeedDef } from './feeds'
import { MAX_AGE_MS, dedupe, toItem } from './normalize'
import { rankNews } from './rank'
export { diversify } from './rank'
import { ogImage, parseFeed } from './parse'
import type { ForeignLang, Translator } from './translate'

const log = createLogger('news')

export interface NewsStore {
  all(): NewsItem[]
  save(items: NewsItem[], fetchedAt: number): void
  /** Removes stories published before the given time. */
  prune(before: number): void
}

export type TextFetcher = (url: string) => Promise<{ status: number; text: string }>

export const REFRESH_MS = 12 * 60_000
/** Article pages read for a picture per run (one at a time). */
const OG_PER_RUN = 16
/** Newest stories kept from each feed per run. */
const MAX_PER_FEED = 30

export class NewsService {
  private items: NewsItem[]
  private updatedAt: string | null = null
  private running: Promise<void> | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly robots: RobotsCache
  /** Feeds that failed, and until when they are left alone. */
  private readonly backoff = new Map<string, number>()

  constructor(
    private readonly store: NewsStore,
    private readonly translator: Translator,
    private readonly fetchText: TextFetcher,
    private readonly ctx: {
      prefs: () => { leagues: LeagueId[]; favoriteTeams?: string[] }
      onUpdate?: () => void
      now?: () => Date
      feeds?: FeedDef[]
    }
  ) {
    this.items = store.all()
    this.robots = new RobotsCache(fetchText, () => this.now().getTime())
  }

  private now(): Date {
    return this.ctx.now?.() ?? new Date()
  }

  private get feeds(): FeedDef[] {
    return this.ctx.feeds ?? FEEDS
  }

  start(): void {
    if (this.timer) return
    setTimeout(() => void this.refresh(), 4000)
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** One run at a time; a second call waits for the running one. */
  refresh(): Promise<void> {
    this.running ??= this.run().finally(() => (this.running = null))
    return this.running
  }

  private async run(): Promise<void> {
    const now = this.now()
    const fresh: NewsItem[] = []
    const feeds = this.feeds.filter((f) => (this.backoff.get(f.id) ?? 0) <= now.getTime())
    // A few feeds at a time; each host gets one request per run.
    for (let i = 0; i < feeds.length; i += 4) {
      const batch = await Promise.all(feeds.slice(i, i + 4).map((f) => this.readFeed(f, now)))
      for (const items of batch) fresh.push(...items)
    }
    const known = new Map(this.items.map((it) => [it.id, it]))
    // Already-known stories keep their translation and picture.
    const merged = fresh.map((it) => {
      const old = known.get(it.id)
      return old ? { ...it, ...pick(old) } : it
    })
    const byWeight = (it: NewsItem) => this.feeds.find((f) => f.id === it.source.id)?.weight ?? 1
    const all = dedupe(
      [...merged, ...this.items.filter((it) => !merged.some((m) => m.id === it.id))].sort(
        (a, b) => byWeight(b) - byWeight(a) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      )
    ).filter((it) => now.getTime() - Date.parse(it.publishedAt) <= MAX_AGE_MS)
    await this.pictures(all)
    this.items = all
    this.store.save(all, now.getTime())
    this.store.prune(now.getTime() - MAX_AGE_MS)
    this.updatedAt = now.toISOString()
    this.ctx.onUpdate?.()
    await this.translateAll()
  }

  private async readFeed(feed: FeedDef, now: Date): Promise<NewsItem[]> {
    try {
      const res = await this.fetchText(feed.url)
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`)
      return parseFeed(res.text)
        .slice(0, MAX_PER_FEED)
        .map((raw) => toItem(feed, raw, now))
        .filter((it): it is NewsItem => it !== null)
    } catch (e) {
      log.warn(`feed ${feed.id} failed`, e)
      this.backoff.set(feed.id, now.getTime() + 60 * 60_000)
      return []
    }
  }

  /** og:image of the newest stories without a picture (robots.txt respected). */
  private async pictures(items: NewsItem[]): Promise<void> {
    const missing = items
      .filter((it) => !it.imageUrl && it.imageChecked !== true)
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .slice(0, OG_PER_RUN)
    for (const it of missing) {
      it.imageChecked = true
      try {
        if (!(await this.robots.allowed(it.url))) continue
        const res = await this.fetchText(it.url)
        const img = res.status === 200 ? ogImage(res.text) : undefined
        if (img) it.imageUrl = img
      } catch {
        // No picture: the card shows the source's monogram.
      }
    }
  }

  /** Translates the stories still in their source language, newest first. */
  private async translateAll(): Promise<void> {
    const todo = this.items.filter((it) => it.lang !== 'en' && !it.original && this.translator.canTranslate(it.lang))
    this.translator.setPending(todo.length)
    const byLang = new Map<ForeignLang, NewsItem[]>()
    for (const it of todo) byLang.set(it.lang as ForeignLang, [...(byLang.get(it.lang as ForeignLang) ?? []), it])
    for (const [lang, list] of byLang) {
      list.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      // Small batches, so the strip fills as the translations come in.
      for (let i = 0; i < list.length; i += 8) {
        const batch = list.slice(i, i + 8)
        const texts = batch.flatMap((it) => [it.title, it.summary ?? ''])
        const out = await this.translator.translate(lang, texts)
        let changed = false
        batch.forEach((it, j) => {
          const title = out[j * 2]
          const summary = out[j * 2 + 1]
          if (!title?.text) return
          it.original = { title: it.title, ...(it.summary ? { summary: it.summary } : {}) }
          it.title = title.text
          if (it.summary && summary?.text) it.summary = summary.text
          it.translatedBy = title.engine ?? summary?.engine ?? it.translatedBy ?? 'opus-mt'
          changed = true
        })
        if (!changed) break
        this.store.save(batch, this.now().getTime())
        this.translator.setPending(Math.max(0, todo.length - i - batch.length))
        this.ctx.onUpdate?.()
      }
    }
    this.translator.setPending(0)
  }

  list(query: NewsQuery = {}): NewsFeed {
    return { items: rankNews(this.items, query, { now: this.now(), feeds: this.feeds, ...this.ctx.prefs() }), translation: this.translator.status(), updatedAt: this.updatedAt }
  }

  /** Every story kept, as stored (the GitHub Action writes them to `news.json`). */
  all(): NewsItem[] {
    return this.items
  }
}

/** Fields a story keeps from its previous run. */
function pick(old: NewsItem): Partial<NewsItem> {
  return {
    ...(old.original ? { original: old.original, title: old.title, summary: old.summary, translatedBy: old.translatedBy } : {}),
    ...(old.imageUrl ? { imageUrl: old.imageUrl } : {}),
    ...(old.imageChecked ? { imageChecked: true } : {})
  }
}
