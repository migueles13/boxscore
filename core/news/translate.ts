/**
 * News translation to English (plan section 2.4).
 *  - DeepL API Free when the user has a key (Spanish, Japanese, Korean). The usage is
 *    checked and DeepL is left alone from 90% of the monthly quota.
 *  - Offline Helsinki-NLP opus-mt (es-en) otherwise, in a worker thread. The offline
 *    Japanese and Korean models were tested on real headlines (2026-12-11) and produce
 *    nonsense ("ヤクルト・塩見、契約更改でファンに感謝" -> "I'm glad you're here"), so
 *    without DeepL those stories are not shown: a wrong headline is worse than none.
 * Every translation is cached (never the same text twice).
 */
import { createHash } from 'node:crypto'
import type { NewsLang, TranslationStatus } from '@shared/types'
import { createLogger } from '../lib/log'
import { protect } from './glossary'

const log = createLogger('translate')

export interface TranslationCache {
  get(key: string): string | undefined
  put(key: string, lang: string, text: string, engine: string): void
}

export type ForeignLang = Exclude<NewsLang, 'en'>

/** The offline engine (a worker in the app, a fake in tests). */
export interface OfflineEngine {
  langs: ForeignLang[]
  translate(lang: ForeignLang, texts: string[], onProgress: (p: number) => void): Promise<string[]>
}

export type HttpPost = (url: string, init: { headers: Record<string, string>; body?: string; method?: string }) => Promise<{ status: number; json: () => Promise<unknown> }>

export function cacheKey(lang: string, text: string): string {
  return createHash('sha1').update(`${lang}\u0000${text}`).digest('hex')
}

const DEEPL_LANG: Record<ForeignLang, string> = { es: 'ES', ja: 'JA', ko: 'KO' }

export class Translator {
  private usage: { used: number; limit: number; at: number } | null = null
  private download: TranslationStatus['download']
  private error: string | undefined
  private pendingCount = 0
  private deeplDisabledUntil = 0

  constructor(
    private readonly cache: TranslationCache,
    private readonly deps: {
      deeplKey: () => string | null
      post: HttpPost
      offline: OfflineEngine | null
      /** Club names that must stay as they are (from the providers' team lists). */
      protectedNames?: () => Promise<string[]>
      onChange?: () => void
      now?: () => number
    }
  ) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private deeplBase(key: string): string {
    return key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com'
  }

  /** DeepL usable: a key, under 90% of the quota, not failing right now. */
  private async deeplReady(): Promise<string | null> {
    const key = this.deps.deeplKey()
    if (!key || this.now() < this.deeplDisabledUntil) return null
    if (!this.usage || this.now() - this.usage.at > 10 * 60_000) {
      try {
        const res = await this.deps.post(`${this.deeplBase(key)}/v2/usage`, { method: 'GET', headers: { Authorization: `DeepL-Auth-Key ${key}` } })
        if (res.status === 403) {
          this.error = 'The DeepL key was refused.'
          this.deeplDisabledUntil = this.now() + 30 * 60_000
          return null
        }
        const body = (await res.json()) as { character_count?: number; character_limit?: number }
        this.usage = { used: body.character_count ?? 0, limit: body.character_limit ?? 500_000, at: this.now() }
      } catch (e) {
        log.warn('DeepL usage check failed', e)
        return null
      }
    }
    return this.usage.used < this.usage.limit * 0.9 ? key : null
  }

  /** Whether stories in this language can be shown (translated) at all. */
  canTranslate(lang: NewsLang): boolean {
    if (lang === 'en') return true
    if (this.deps.deeplKey() && this.now() >= this.deeplDisabledUntil) return true
    return !!this.deps.offline?.langs.includes(lang)
  }

  setPending(n: number): void {
    this.pendingCount = n
  }

  status(): TranslationStatus {
    const key = !!this.deps.deeplKey()
    return {
      engine: key && this.now() >= this.deeplDisabledUntil ? 'deepl' : this.deps.offline ? 'opus-mt' : 'none',
      hasDeeplKey: key,
      ...(this.usage && key ? { usage: { used: this.usage.used, limit: this.usage.limit } } : {}),
      ...(this.download ? { download: this.download } : {}),
      pending: this.pendingCount,
      ...(this.error ? { error: this.error } : {})
    }
  }

  /** Clears the cached usage (new key). */
  reset(): void {
    this.usage = null
    this.error = undefined
    this.deeplDisabledUntil = 0
  }

  /**
   * Translates texts of one language. Returns null for the texts it could not
   * translate now (they are tried again on the next run).
   */
  async translate(lang: ForeignLang, texts: string[]): Promise<{ text: string | null; engine?: 'deepl' | 'opus-mt' }[]> {
    const out: { text: string | null; engine?: 'deepl' | 'opus-mt' }[] = texts.map((t) => {
      const hit = this.cache.get(cacheKey(lang, t))
      return hit !== undefined ? { text: hit } : { text: null }
    })
    const todo = texts.map((t, i) => ({ t, i })).filter(({ i }) => out[i]!.text === null)
    if (!todo.length) return out
    const names = (await this.deps.protectedNames?.().catch(() => [])) ?? []
    const prepared = todo.map(({ t }) => protect(lang, t, names))

    const key = await this.deeplReady()
    let engine: 'deepl' | 'opus-mt' | null = null
    let results: string[] | null = null
    if (key) {
      try {
        results = await this.deepl(key, lang, prepared.map((p) => p.text))
        engine = 'deepl'
      } catch (e) {
        log.warn('DeepL failed, trying offline', e)
        this.deeplDisabledUntil = this.now() + 10 * 60_000
      }
    }
    if (!results && this.deps.offline?.langs.includes(lang)) {
      try {
        results = await this.deps.offline.translate(lang, prepared.map((p) => p.text), (p) => {
          this.download = p < 1 ? { lang, progress: p } : undefined
          this.deps.onChange?.()
        })
        engine = 'opus-mt'
        this.download = undefined
        this.error = undefined
      } catch (e) {
        this.download = undefined
        this.error = 'The offline translation model is not available.'
        log.warn('offline translation failed', e)
      }
    }
    if (!results || !engine) return out
    todo.forEach(({ t, i }, j) => {
      const text = prepared[j]!.restore(results![j] ?? '').trim()
      if (!text) return
      this.cache.put(cacheKey(lang, t), lang, text, engine!)
      out[i] = { text, engine: engine! }
    })
    return out
  }

  private async deepl(key: string, lang: ForeignLang, texts: string[]): Promise<string[]> {
    const res = await this.deps.post(`${this.deeplBase(key)}/v2/translate`, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: texts, source_lang: DEEPL_LANG[lang], target_lang: 'EN-US' })
    })
    if (res.status === 456) {
      // Quota exhausted.
      this.usage = { used: 1, limit: 1, at: this.now() }
      throw new Error('DeepL quota exhausted')
    }
    if (res.status !== 200) throw new Error(`DeepL HTTP ${res.status}`)
    const body = (await res.json()) as { translations?: { text: string }[] }
    if (this.usage) this.usage.used += texts.reduce((n, t) => n + t.length, 0)
    return (body.translations ?? []).map((t) => t.text)
  }
}
