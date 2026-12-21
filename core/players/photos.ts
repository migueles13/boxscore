/**
 * Player photos for `logo://player/<mlbamId>`, downloaded once and kept in the
 * visitor's browser (Cache Storage, see `src/data/images.ts`). Sources, best first:
 *  1. the MLB headshot. Since the 2026 off-season MLB serves a generic placeholder for
 *     every active player (mlb.com shows none either; retired players keep theirs). The
 *     placeholder is recognised by its hash (known ones, plus any picture two different
 *     players share);
 *  2. the ESPN headshot, through the player's ESPN id on Wikidata (P3571, looked up by
 *     the MLBAM id, P3541);
 *  3. the player's Wikimedia Commons picture (Wikidata P18), free licence: the author
 *     and licence are kept and shown with the photo.
 * With none of them the card draws its own artwork. Found photos are kept (MLB's
 * headshots are held back during the CBA dispute; going back to them is the owner's
 * call, not automatic); misses are re-checked after 7 days.
 */
import type { PlayerPhotoCredit } from '@shared/types'
import { createLogger } from '../lib/log'

const log = createLogger('photos')
const DAY = 24 * 60 * 60 * 1000

export const mlbPhotoUrl = (mlbamId: number): string => `https://img.mlbstatic.com/mlb-photos/image/upload/w_360,q_auto:good/v1/people/${mlbamId}/headshot/67/current`
export const espnPhotoUrl = (espnId: string): string => `https://a.espncdn.com/i/headshots/mlb/players/full/${espnId}.png`

/** sha1 of MLB's generic headshot at the size above (checked 2026-12-12). */
const KNOWN_GENERIC = ['2874068b37f2e89e35aa09ffe0a0cec030856d4c']

export type PhotoSource = 'mlb' | 'espn' | 'commons'

export interface PhotoInfo {
  file: string
  type: string
  source: PhotoSource
  credit?: PlayerPhotoCredit
}

interface Stored {
  file: string
  type: string
  source: PhotoSource
  at: number
  credit?: PlayerPhotoCredit
}

interface State {
  /** Player id -> when no photo was found. */
  misses: Record<string, number>
  /** MLB hash -> the first player seen with it. */
  hashes: Record<string, string>
  generic: string[]
  photos: Record<string, Stored>
}

export interface WikidataPlayer {
  espn?: string
  /** Commons file name ("Shohei Ohtani on April 23, 2024.jpg"). */
  image?: string
}

/** "<a href=…>All-Pro Reels</a> on <a …>Flickr</a>" -> "All-Pro Reels on Flickr" */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The Commons file name of a `Special:FilePath/…` URL. */
export function commonsFileName(url: string): string {
  return decodeURIComponent(url.replace(/^.*\/Special:FilePath\//, '')).replace(/_/g, ' ')
}

export function parseWikidata(body: unknown): WikidataPlayer {
  const rows = (body as { results?: { bindings?: Record<string, { value: string }>[] } }).results?.bindings ?? []
  const out: WikidataPlayer = {}
  for (const r of rows) {
    if (!out.espn && r.espn?.value && /^\d+$/.test(r.espn.value)) out.espn = r.espn.value
    if (!out.image && r.img?.value) out.image = commonsFileName(r.img.value)
  }
  return out
}

interface CommonsInfo {
  url: string
  credit: PlayerPhotoCredit
}

export function parseCommonsInfo(body: unknown): CommonsInfo | null {
  const pages = (body as { query?: { pages?: Record<string, { imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }> } }).query?.pages
  const ii = pages ? Object.values(pages)[0]?.imageinfo?.[0] : undefined
  const url = ii?.thumburl ?? ii?.url
  if (!ii || !url) return null
  const meta = ii.extmetadata ?? {}
  const author = meta.Artist?.value ? plainText(meta.Artist.value) : undefined
  const license = meta.LicenseShortName?.value ? plainText(meta.LicenseShortName.value) : undefined
  return {
    url,
    credit: {
      source: 'Wikimedia Commons',
      ...(author ? { author: author.slice(0, 120) } : {}),
      ...(license ? { license } : {}),
      ...(ii.descriptionurl ? { url: ii.descriptionurl } : {})
    }
  }
}

/** Where the photos and the store's state live (Cache Storage in the browser, memory in tests). */
export interface PhotoStorage {
  loadState(): Promise<Partial<State> | null>
  saveState(state: State): Promise<void>
  get(file: string): Promise<Blob | null>
  put(file: string, data: Blob): Promise<void>
  remove(file: string): Promise<void>
}

export type { State as PhotoState }

/** Keeps everything in memory (tests, and browsers without Cache Storage). */
export function memoryPhotoStorage(): PhotoStorage {
  let state: Partial<State> | null = null
  const files = new Map<string, Blob>()
  return {
    loadState: async () => state,
    saveState: async (s) => {
      state = JSON.parse(JSON.stringify(s)) as State
    },
    get: async (f) => files.get(f) ?? null,
    put: async (f, d) => {
      files.set(f, d)
    },
    remove: async (f) => {
      files.delete(f)
    }
  }
}

async function sha1(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export class PhotoStore {
  private state: State = { misses: {}, hashes: {}, generic: [...KNOWN_GENERIC], photos: {} }
  private readonly ready: Promise<void>
  private readonly pending = new Map<string, Promise<PhotoInfo | null>>()

  constructor(
    private readonly storage: PhotoStorage = memoryPhotoStorage(),
    private readonly fetcher: (url: string) => Promise<Response> = (url) => fetch(url, { signal: AbortSignal.timeout(20_000) }),
    private readonly now: () => number = () => Date.now()
  ) {
    this.ready = storage
      .loadState()
      .then((s) => {
        if (!s) return
        this.state = { misses: s.misses ?? {}, hashes: s.hashes ?? {}, generic: s.generic ?? [], photos: s.photos ?? {} }
        for (const g of KNOWN_GENERIC) if (!this.state.generic.includes(g)) this.state.generic.push(g)
      })
      .catch(() => undefined)
  }

  private save(): void {
    void this.storage.saveState(this.state).catch(() => undefined)
  }

  private async stored(id: string): Promise<PhotoInfo | null> {
    const s = this.state.photos[id]
    if (!s || !(await this.storage.get(s.file))) return null
    return { file: s.file, type: s.type, source: s.source, ...(s.credit ? { credit: s.credit } : {}) }
  }

  /** The player's photo, downloading it the first time; null when no source has one. */
  async ensure(id: string): Promise<PhotoInfo | null> {
    if (!/^\d{1,9}$/.test(id)) return null
    await this.ready
    let p = this.pending.get(id)
    if (!p) {
      p = (async () => {
        const have = await this.stored(id)
        if (have) return have
        const missed = this.state.misses[id]
        if (missed && this.now() - missed < 7 * DAY) return null
        return this.find(id)
      })().finally(() => this.pending.delete(id))
      this.pending.set(id, p)
    }
    return p
  }

  private async find(id: string): Promise<PhotoInfo | null> {
    try {
      const found = (await this.fromMlb(id)) ?? (await this.fromWikidata(id))
      if (found) return found
      this.state.misses[id] = this.now()
      this.save()
      return null
    } catch (err) {
      log.warn(`photo ${id} failed`, err instanceof Error ? err.message : err)
      return null
    }
  }

  private async keep(id: string, buf: ArrayBuffer, type: string, source: PhotoSource, credit?: PlayerPhotoCredit): Promise<PhotoInfo> {
    const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'
    const file = `${id}.${ext}`
    for (const old of ['png', 'jpg', 'webp']) if (old !== ext) await this.storage.remove(`${id}.${old}`)
    await this.storage.put(file, new Blob([buf], { type }))
    this.state.photos[id] = { file, type, source, at: this.now(), ...(credit ? { credit } : {}) }
    delete this.state.misses[id]
    this.save()
    return { file, type, source, ...(credit ? { credit } : {}) }
  }

  private async image(url: string): Promise<{ buf: ArrayBuffer; type: string } | null> {
    const res = await this.fetcher(url)
    if (!res.ok) return null
    const type = res.headers.get('content-type') ?? 'image/png'
    if (!type.startsWith('image/')) return null
    return { buf: await res.arrayBuffer(), type }
  }

  private async fromMlb(id: string): Promise<PhotoInfo | null> {
    const img = await this.image(mlbPhotoUrl(Number(id)))
    if (!img) return null
    const hash = await sha1(img.buf)
    if (this.state.generic.includes(hash)) return null
    const first = this.state.hashes[hash]
    if (first && first !== id) {
      // Two players, one picture: a placeholder. Forget the first one's copy too.
      this.state.generic.push(hash)
      if (this.state.photos[first]?.source === 'mlb') {
        await this.storage.remove(this.state.photos[first]!.file)
        delete this.state.photos[first]
      }
      log.info(`new generic headshot ${hash.slice(0, 8)}`)
      this.save()
      return null
    }
    this.state.hashes[hash] = id
    return this.keep(id, img.buf, img.type, 'mlb')
  }

  private async fromWikidata(id: string): Promise<PhotoInfo | null> {
    const q = `SELECT ?espn ?img WHERE { ?p wdt:P3541 "${id}" . OPTIONAL { ?p wdt:P3571 ?espn } OPTIONAL { ?p wdt:P18 ?img } } LIMIT 5`
    const res = await this.fetcher(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`)
    if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`)
    const wd = parseWikidata(await res.json())
    if (wd.espn) {
      const img = await this.image(espnPhotoUrl(wd.espn))
      if (img) return this.keep(id, img.buf, img.type, 'espn', { source: 'ESPN' })
    }
    if (wd.image) {
      const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=480&titles=${encodeURIComponent(`File:${wd.image}`)}`
      const info = await this.fetcher(api)
      const c = info.ok ? parseCommonsInfo(await info.json()) : null
      const img = c ? await this.image(c.url) : null
      if (c && img) return this.keep(id, img.buf, img.type, 'commons', c.credit)
    }
    return null
  }

  /** The photo itself, for the page (`null` when there is none). */
  async blob(id: string): Promise<Blob | null> {
    const photo = await this.ensure(id)
    return photo ? this.storage.get(photo.file) : null
  }
}
