/**
 * The offline engine as the Translator sees it: opus-mt (Spanish -> English) run with
 * transformers.js in this process. It runs in the GitHub Action (a batch job, so no
 * worker thread is needed); the model is downloaded once into `modelsDir` (kept by the
 * Action's cache).
 */
import type { ForeignLang, OfflineEngine } from './translate'

const MODELS: Record<string, string> = { es: 'Xenova/opus-mt-es-en' }

type Translate = (text: string, options: Record<string, unknown>) => Promise<{ translation_text: string }[]>

export function createOfflineEngine(modelsDir: string, userAgent: string): OfflineEngine {
  const loaded = new Map<string, Promise<Translate>>()

  const model = (lang: string, onProgress: (p: number) => void): Promise<Translate> => {
    const name = MODELS[lang]
    if (!name) return Promise.reject(new Error(`No offline model for ${lang}`))
    let p = loaded.get(lang)
    if (!p) {
      p = (async () => {
        const { pipeline, env } = await import('@huggingface/transformers')
        env.cacheDir = modelsDir
        env.allowLocalModels = false
        // Model downloads carry the site's User-Agent like every other request.
        env.fetch = (input: string | URL, init?: RequestInit) =>
          fetch(input, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), 'User-Agent': userAgent } })
        const files = new Map<string, number>()
        const tr = await pipeline('translation', name, {
          dtype: 'q8',
          progress_callback: (e: { status: string; file?: string; progress?: number }) => {
            if (e.status === 'progress' && e.file) {
              files.set(e.file, (e.progress ?? 0) / 100)
              const values = [...files.values()]
              onProgress(values.reduce((a, b) => a + b, 0) / values.length)
            }
          }
        })
        return tr as unknown as Translate
      })()
      loaded.set(lang, p)
      p.catch(() => loaded.delete(lang))
    }
    return p
  }

  return {
    langs: ['es'],
    async translate(lang: ForeignLang, texts: string[], onProgress: (p: number) => void): Promise<string[]> {
      const tr = await model(lang, onProgress)
      const result: string[] = []
      for (const text of texts) {
        // A bound on the output length stops the rare repetition loop.
        const out = await tr(text, { max_new_tokens: Math.min(256, Math.ceil(text.length * 1.5) + 16), no_repeat_ngram_size: 4 })
        result.push(out[0]?.translation_text ?? '')
      }
      return result
    }
  }
}
