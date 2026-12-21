import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { NewsItem } from '@shared/types'
import { FEEDS, type FeedDef } from '../../core/news/feeds'
import { ogImage, parseFeed, plainText, shorten } from '../../core/news/parse'
import { canonicalUrl, dedupe, detectLang, tagStory, titleSimilarity, toItem } from '../../core/news/normalize'
import { protect } from '../../core/news/glossary'
import { Translator, cacheKey, type HttpPost, type OfflineEngine, type TranslationCache } from '../../core/news/translate'
import { NewsService, diversify, type NewsStore } from '../../core/news/service'
import { isAllowed, parseRobots } from '../../core/lib/robots'

const feedXml = (id: string) => readFileSync(resolve(__dirname, '../fixtures/news', `${id}.xml`), 'utf8')
const feed = (id: string) => FEEDS.find((f) => f.id === id)!
// The fixtures were recorded on 2026-12-11.
const NOW = new Date('2026-12-11T18:00:00Z')

describe('feed parsing', () => {
  it('reads every recorded feed: titles, links, dates, and pictures where the feed has them', () => {
    for (const f of FEEDS) {
      const items = parseFeed(feedXml(f.id))
      expect(items.length, f.id).toBeGreaterThan(0)
      for (const it of items) {
        expect(it.title, f.id).not.toMatch(/<|&[a-z]+;|CDATA/)
        expect(it.url, f.id).toMatch(/^https?:\/\//)
        if (it.summary) expect(it.summary.length, f.id).toBeLessThanOrEqual(262)
      }
      expect(items.filter((it) => it.publishedAt).length, f.id).toBe(items.length)
    }
  })

  it('finds the picture in each format: <image href>, enclosure, media:content, <img> in the HTML', () => {
    expect(parseFeed(feedXml('mlbcom'))[0]?.imageUrl).toMatch(/^https:\/\/img\.mlbstatic\.com\//)
    expect(parseFeed(feedXml('cbs'))[0]?.imageUrl).toMatch(/cbsistatic\.com/)
    expect(parseFeed(feedXml('yonhap-en'))[0]?.imageUrl).toMatch(/img\.yna\.co\.kr/)
    expect(parseFeed(feedXml('fullcount'))[0]?.imageUrl).toMatch(/full-count\.jp\/wp-content/)
  })

  it('reads Atom entries (link href, published, summary)', () => {
    const items = parseFeed(feedXml('nikkan'))
    expect(items[0]?.url).toMatch(/^https:\/\/www\.nikkansports\.com\/baseball\//)
    expect(items[0]?.summary).toBeTruthy()
    expect(items[0]?.categories).toContain('プロ野球')
  })

  it('keeps only a short summary, never the article', () => {
    expect(shorten('a'.repeat(60) + '. ' + 'b '.repeat(200), 100)).toBe('a'.repeat(60) + '.')
    expect(plainText('<p>Caracas.- Harold &amp; <b>Castro</b></p> [&#8230;]')).toBe('Caracas.- Harold & Castro…')
  })

  it('reads og:image', () => {
    expect(ogImage('<head><meta property="og:image" content="https://a.com/x.jpg"></head>')).toBe('https://a.com/x.jpg')
    expect(ogImage('<meta content="http://a.com/y.jpg" name="twitter:image">')).toBe('https://a.com/y.jpg')
  })
})

describe('tagging, language and de-duplication', () => {
  it('keeps only baseball stories from general sports feeds', () => {
    const dl = feed('diariolibre')
    const all = parseFeed(feedXml('diariolibre'))
    const kept = all.filter((r) => tagStory(dl, r))
    expect(kept.length).toBeLessThan(all.length)
    expect(kept.every((r) => /b[ée]isbol|lidom|mlb|jonr|lanzador|grandes ligas|pelota/i.test(`${r.title} ${r.summary} ${r.categories.join(' ')}`))).toBe(true)
  })

  it('tags winter-league stories by club names and moves MLB stories out of NPB', () => {
    const lvbp = feed('lvbp')
    const tags = tagStory(lvbp, { title: 'Leones del Caracas ganan', url: 'https://x', categories: [] })
    expect(tags).toEqual(['lvbp'])
    const espnDep = feed('espndeportes')
    expect(tagStory(espnDep, { title: 'Licey vence a las Águilas en el béisbol dominicano', url: 'https://x', categories: [] })).toContain('lidom')
    expect(tagStory(espnDep, { title: 'El Real Madrid gana', url: 'https://x', categories: [] })).toBeNull()
    const fc = feed('fullcount')
    expect(tagStory(fc, { title: '大谷', url: 'https://x', categories: ['MLB'] })).toEqual(['mlb'])
    expect(tagStory(fc, { title: '高校野球の決勝', url: 'https://x', categories: [] })).toBeNull()
  })

  it('spots Spanish stories in English feeds', () => {
    expect(detectLang('en', 'MLB y MLBPA se reúnen, sin avance en el tope salarial para la próxima temporada')).toBe('es')
    expect(detectLang('en', 'Red Sox acquire Danny Serretti as the PTBNL in the Johan Oviedo trade')).toBe('en')
  })

  it('drops stories older than a week', () => {
    const old = toItem(feed('mlbcom'), { title: 'Old', url: 'https://mlb.com/a', categories: [], publishedAt: '2026-11-01T00:00:00Z' }, NOW)
    expect(old).toBeNull()
  })

  it('merges the same story from two outlets', () => {
    expect(canonicalUrl('http://www.mlb.com/news/x/?utm_source=rss#top')).toBe('https://mlb.com/news/x')
    expect(titleSimilarity('Red Sox acquire Danny Serretti in Oviedo trade', 'Red Sox Acquire Danny Serretti In Johan Oviedo Trade')).toBeGreaterThan(0.6)
    const a = toItem(feed('mlbtr'), { title: 'Eagles sign own free agent pitcher Park Sang-won', url: 'https://a.com/1', categories: [] }, NOW)!
    const b = toItem(feed('kherald'), { title: 'Eagles sign own free agent pitcher Park Sang-won', url: 'https://b.com/2', categories: [], imageUrl: 'https://b.com/i.jpg' }, NOW)
    const c = toItem(feed('yonhap-en'), { title: 'Something else entirely about baseball', url: 'https://c.com/3', categories: [] }, NOW)!
    const out = dedupe([a, ...(b ? [b] : []), c])
    expect(out).toHaveLength(2)
    expect(out[0]?.imageUrl).toBe('https://b.com/i.jpg')
  })

  it('spreads the sources in the ranking', () => {
    const it = (id: string, src: string) => ({ id, source: { id: src, name: src } }) as NewsItem
    const out = diversify([it('1', 'y'), it('2', 'y'), it('3', 'y'), it('4', 'm'), it('5', 'y')]).map((x) => x.id)
    expect(out).toEqual(['1', '2', '4', '3', '5'])
  })
})

describe('translation', () => {
  it('protects club names, people and terms from the offline model', () => {
    const p = protect('es', 'Grand Slam de Moisés Ballesteros dejó a los Leones del Caracas como punteros con un jonrón')
    expect(p.text).not.toMatch(/Moisés|Leones|jonrón/)
    expect(p.text).toMatch(/ZX\d+Q/)
    // What the model gives back, tokens kept.
    const fake = p.text.replace('dejó a los', 'left the').replace('como punteros con un', 'as leaders with a')
    expect(p.restore(fake)).toContain('Moisés Ballesteros')
    expect(p.restore(fake)).toContain('Leones del Caracas')
    expect(p.restore(fake)).toContain('home run')
    // A dateline glued to a club's city never nests tokens; countries are translated.
    const dateline = protect('es', 'Caracas.- Harold Castro renovó con los Tigres de Kia y seguirá en Corea del Sur', ['Caracas', 'Tigres'])
    expect(dateline.text).not.toMatch(/ZX\d+ZX/)
    expect(dateline.restore(dateline.text)).toBe('Caracas.- Harold Castro renovó con los Tigres de Kia y seguirá en South Korea')
    // Plural tokens ("the ZX2Qs") lose the English s.
    expect(protect('es', 'los Leones').restore('the ZX1Qs')).toBe('the Leones')
  })

  const memoryCache = (): TranslationCache & { map: Map<string, string> } => {
    const map = new Map<string, string>()
    return { map, get: (k) => map.get(k), put: (k, _l, t) => void map.set(k, t) }
  }
  const offline: OfflineEngine = { langs: ['es'], translate: async (_l, texts) => texts.map((t) => `EN(${t})`) }

  it('uses the offline model for Spanish only, and caches', async () => {
    const cache = memoryCache()
    const post: HttpPost = async () => {
      throw new Error('no network in tests')
    }
    const tr = new Translator(cache, { deeplKey: () => null, post, offline })
    expect(tr.canTranslate('es')).toBe(true)
    // Offline Japanese/Korean models are not good enough: no DeepL, no translation.
    expect(tr.canTranslate('ja')).toBe(false)
    expect(tr.status().engine).toBe('opus-mt')
    const out = await tr.translate('es', ['hola mundo'])
    expect(out[0]).toEqual({ text: 'EN(hola mundo)', engine: 'opus-mt' })
    expect(cache.map.get(cacheKey('es', 'hola mundo'))).toBe('EN(hola mundo)')
    // Second time from the cache.
    const again = await new Translator(cache, { deeplKey: () => null, post, offline: { langs: ['es'], translate: async () => ['x'] } }).translate('es', ['hola mundo'])
    expect(again[0]?.text).toBe('EN(hola mundo)')
  })

  it('uses DeepL with a key, and leaves it from 90% of the quota', async () => {
    const calls: string[] = []
    let used = 100
    const post: HttpPost = async (url, init) => {
      calls.push(url)
      if (url.endsWith('/v2/usage')) return { status: 200, json: async () => ({ character_count: used, character_limit: 500_000 }) }
      const body = JSON.parse(init.body!) as { text: string[]; source_lang: string }
      expect(init.headers.Authorization).toBe('DeepL-Auth-Key k:fx')
      return { status: 200, json: async () => ({ translations: body.text.map((t) => ({ text: `DL[${body.source_lang}](${t})` })) }) }
    }
    let now = 0
    const tr = new Translator(memoryCache(), { deeplKey: () => 'k:fx', post, offline, now: () => now })
    expect(tr.canTranslate('ja')).toBe(true)
    const out = await tr.translate('ja', ['巨人が勝利'])
    expect(out[0]?.text).toBe('DL[JA](Giantsが勝利)')
    expect(calls[0]).toBe('https://api-free.deepl.com/v2/usage')
    expect(tr.status().usage?.limit).toBe(500_000)
    used = 460_000
    now = 11 * 60_000
    const es = await tr.translate('es', ['adiós'])
    expect(es[0]).toEqual({ text: 'EN(adiós)', engine: 'opus-mt' })
  })
})

describe('NewsService', () => {
  const memoryStore = (): NewsStore & { saved: NewsItem[] } => {
    let saved: NewsItem[] = []
    return {
      get saved() {
        return saved
      },
      all: () => saved,
      save: (items) => {
        const ids = new Set(items.map((i) => i.id))
        saved = [...saved.filter((s) => !ids.has(s.id)), ...items]
      },
      prune: () => undefined
    }
  }

  it('fetches, tags, translates and ranks; untranslated stories stay hidden', async () => {
    const feeds: FeedDef[] = ['mlbcom', 'mlbcom-ath', 'lvbp', 'nikkan', 'japantimes'].map(feed)
    const fetcher = async (url: string) => {
      const f = feeds.find((x) => x.url === url)
      if (f) return { status: 200, text: feedXml(f.id) }
      if (url.endsWith('/robots.txt')) return { status: 404, text: '' }
      return { status: 200, text: '<meta property="og:image" content="https://img.example/og.jpg">' }
    }
    const translator = new Translator(
      { get: () => undefined, put: () => undefined },
      { deeplKey: () => null, post: async () => ({ status: 500, json: async () => ({}) }), offline: { langs: ['es'], translate: async (_l, t) => t.map((x) => `EN ${x}`) } }
    )
    const store = memoryStore()
    const svc = new NewsService(store, translator, fetcher, {
      prefs: () => ({ leagues: ['mlb', 'npb', 'lvbp'], favoriteTeams: ['ms-133'] }),
      now: () => NOW,
      feeds
    })
    await svc.refresh()
    const all = svc.list({ limit: 100 })
    expect(all.items.length).toBeGreaterThan(20)
    // Japanese stories need DeepL: none of them shows.
    expect(all.items.some((it) => it.lang === 'ja')).toBe(false)
    // Spanish (LVBP) stories are translated, with the original kept.
    const es = all.items.filter((it) => it.lang === 'es')
    expect(es.length).toBeGreaterThan(0)
    expect(es[0]?.title.startsWith('EN ')).toBe(true)
    expect(es[0]?.original?.title).toBeTruthy()
    expect(es[0]?.translatedBy).toBe('opus-mt')
    // League filter.
    const lvbp = svc.list({ league: 'lvbp' })
    expect(lvbp.items.every((it) => it.leagues.includes('lvbp'))).toBe(true)
    const npb = svc.list({ league: 'npb' })
    expect(npb.items.every((it) => it.source.id === 'japantimes')).toBe(true)
    // Athletics stories carry the club and rank high for an A's fan.
    expect(all.items.slice(0, 15).some((it) => it.teamIds?.includes('ms-133'))).toBe(true)
    // Stored for the next start, without the internal flag in the answer.
    expect(store.saved.length).toBeGreaterThan(20)
    expect(all.items.every((it) => it.imageChecked === undefined)).toBe(true)
  })
})

describe('robots.txt', () => {
  it('reads the * group with Allow/Disallow and wildcards', () => {
    const rules = parseRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /search\nDisallow: /*.pdf$\nAllow: /search/about\n')
    expect(isAllowed(rules, '/news/a')).toBe(true)
    expect(isAllowed(rules, '/search?q=x')).toBe(false)
    expect(isAllowed(rules, '/search/about')).toBe(true)
    expect(isAllowed(rules, '/doc.pdf')).toBe(false)
  })
})
