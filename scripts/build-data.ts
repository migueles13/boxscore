/**
 * Data files the site serves next to its pages, built by the GitHub Action (every 30
 * minutes) and, for local development, by hand:
 *
 *   node .data-build/build-data.mjs news       -> public/data/news.json
 *   node .data-build/build-data.mjs register   -> public/data/register.json
 *
 * (`npm run data:news` / `npm run data:register` bundle this script first.)
 *
 * news: the desktop app's pipeline (feeds -> tag -> de-duplicate -> og:image ->
 * translate), run once. Stories and translations are kept between runs in
 * DATA_STATE_DIR (restored by the Action's cache; without it the published news.json
 * at SITE_URL seeds the run). DeepL with DEEPL_API_KEY; Spanish also offline (opus-mt).
 *
 * register: the Chadwick register's people with an NPB id (romanised names, MLB ids),
 * read again every 30 days (kept in DATA_STATE_DIR in between).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { LEAGUES } from '@shared/leagues'
import type { NewsItem } from '@shared/types'
import { TtlCache } from '@core/lib/cache'
import { fetchText, getUserAgent, setUserAgent } from '@core/lib/http'
import { createOfflineEngine } from '@core/news/offline'
import { NewsService, type NewsStore } from '@core/news/service'
import { Translator, type HttpPost, type TranslationCache } from '@core/news/translate'
import { PlayerRegister, type RegisterEntry, type RegisterStore } from '@core/players/register'
import { MlbStatsClient } from '@core/providers/mlbStats/client'
import { ProviderRegistry } from '@core/providers/registry'

const OUT = resolve(process.env.DATA_OUT_DIR ?? 'public/data')
const STATE = resolve(process.env.DATA_STATE_DIR ?? '.data-state')
const SITE_URL = process.env.SITE_URL?.replace(/\/?$/, '/') ?? null

setUserAgent(`Boxscore/${process.env.npm_package_version ?? '0.2'} (personal baseball site)`)
mkdirSync(OUT, { recursive: true })
mkdirSync(STATE, { recursive: true })

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, JSON.stringify(value))
  console.log(`wrote ${file} (${Math.round(JSON.stringify(value).length / 1024)} KB)`)
}

async function news(): Promise<void> {
  const itemsFile = join(STATE, 'news-items.json')
  let items = readJson<NewsItem[]>(itemsFile, [])
  if (!items.length && SITE_URL) {
    // No saved state (first run, or the Action's cache was evicted): start from what is published.
    try {
      const res = await fetch(`${SITE_URL}data/news.json`, { headers: { 'User-Agent': getUserAgent() } })
      if (res.ok) items = ((await res.json()) as { items?: NewsItem[] }).items ?? []
      console.log(`seeded ${items.length} stories from the published news.json`)
    } catch {
      // nothing published yet
    }
  }
  const store: NewsStore = {
    all: () => items,
    save: (list) => {
      const byId = new Map(items.map((it) => [it.id, it]))
      for (const it of list) byId.set(it.id, it)
      items = [...byId.values()]
    },
    prune: (before) => {
      items = items.filter((it) => Date.parse(it.publishedAt) >= before)
    }
  }

  const translationsFile = join(STATE, 'translations.json')
  const translations = readJson<Record<string, string>>(translationsFile, {})
  const cache: TranslationCache = {
    get: (key) => translations[key],
    put: (key, _lang, text) => {
      translations[key] = text
    }
  }

  const post: HttpPost = async (url, init) => {
    const res = await fetch(url, {
      method: init.method ?? 'POST',
      headers: { ...init.headers, 'User-Agent': getUserAgent() },
      ...(init.body ? { body: init.body } : {}),
      signal: AbortSignal.timeout(20_000)
    })
    return { status: res.status, json: () => res.json() }
  }

  // Club names of the Spanish-language leagues stay as they are in translations.
  const registry = new ProviderRegistry(new MlbStatsClient(new TtlCache()), new TtlCache())
  const protectedNames = async (): Promise<string[]> => {
    const ids = LEAGUES.filter((l) => l.available && ['lidom', 'lvbp', 'lbprc', 'lmp', 'cuba', 'col', 'esp'].includes(l.id)).map((l) => l.id)
    const lists = await Promise.allSettled(ids.map((id) => registry.get(id)!.getTeams()))
    return lists.flatMap((r) => (r.status === 'fulfilled' ? r.value.flatMap((t) => [t.name, t.shortName]) : []))
  }

  const deeplKey = process.env.DEEPL_API_KEY?.trim() || null
  const translator = new Translator(cache, {
    deeplKey: () => deeplKey,
    post,
    offline: createOfflineEngine(process.env.MODELS_DIR ?? join(STATE, 'models'), getUserAgent()),
    protectedNames
  })

  const service = new NewsService(
    store,
    translator,
    (url) => fetchText(url, { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5', retries: 0 }),
    { prefs: () => ({ leagues: LEAGUES.filter((l) => l.available).map((l) => l.id) }) }
  )
  await service.refresh()

  const all = service.all()
  writeJson(itemsFile, all)
  writeJson(translationsFile, translations)
  const status = translator.status()
  writeJson(join(OUT, 'news.json'), {
    updatedAt: new Date().toISOString(),
    translation: { ...status, pending: 0 },
    // English and translated stories only: the site never shows a headline it cannot read.
    items: all.filter((it) => it.lang === 'en' || !!it.original)
  })
}

async function register(): Promise<void> {
  // Read again once a month; in between the saved copy is published as it is.
  const saved = join(STATE, 'register.json')
  const keep = readJson<{ updatedAt?: string; entries?: RegisterEntry[] }>(saved, {})
  if (keep.updatedAt && keep.entries?.length && Date.now() - Date.parse(keep.updatedAt) < 30 * 24 * 60 * 60 * 1000) {
    writeJson(join(OUT, 'register.json'), keep)
    return
  }
  let entries: RegisterEntry[] = []
  const store: RegisterStore = {
    replace: (list) => {
      entries = list
    },
    byNpb: () => null,
    byMlbam: () => null,
    count: () => entries.length,
    getMeta: () => null,
    setMeta: () => undefined
  }
  await new PlayerRegister(store, null).refresh()
  if (entries.length < 1000) {
    if (keep.entries?.length) {
      console.warn(`register: only ${entries.length} entries; keeping the previous copy`)
      writeJson(join(OUT, 'register.json'), keep)
      return
    }
    throw new Error(`register: only ${entries.length} entries`)
  }
  const file = { updatedAt: new Date().toISOString(), entries }
  writeJson(saved, file)
  writeJson(join(OUT, 'register.json'), file)
}

const task = process.argv[2]
const run = task === 'news' ? news : task === 'register' ? register : null
if (!run) {
  console.error('usage: build-data.mjs news|register')
  process.exit(2)
}
run().then(
  () => process.exit(0),
  (err) => {
    console.error(err)
    process.exit(1)
  }
)
