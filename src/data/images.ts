/**
 * Team logos and player photos in the browser (the desktop app's `logo://` protocol):
 * fetched once from their public source (directly when it allows it, else through the
 * Worker), cleaned (traced SVGs lose their white canvas), kept in Cache Storage and
 * handed to <img> as object URLs. A logo that does not
 * exist is asked again after a day, a failed download after minutes (`core/lib/misses.ts`). The store also
 * knows each logo's main colours (for tinted score tiles).
 */
import type { PlayerPhotoCredit } from '@shared/types'
import { routedUrl } from '@core/lib/http'
import { canRetry, missed, type Miss } from '@core/lib/misses'
import { bitmapColours, optimizeSvg, svgColours } from '@core/lib/svg'
import { PhotoStore, memoryPhotoStorage, type PhotoState, type PhotoStorage } from '@core/players/photos'
import { logoSources } from '@core/services/logoSources'

const DAY = 24 * 60 * 60 * 1000
const CACHE = 'boxscore-images-v3'
const MISSES = 'boxscore.logoMisses.v2'
const KEY = (path: string) => `https://cache.boxscore.invalid/${path}`
const TEAM_ID = /^[a-z]+-[a-z0-9][\w-]{0,23}$/

function readLocal<T extends object>(key: string): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as T
  } catch {
    return {} as T
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // full: not critical
  }
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE)
  } catch {
    return null
  }
}

/** A few downloads at a time: a standings page has 30 logos. */
function limiter(max: number) {
  let active = 0
  const queue: (() => void)[] = []
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((r) => queue.push(r))
    active++
    try {
      return await fn()
    } finally {
      active--
      queue.shift()?.()
    }
  }
}

async function rasterColours(blob: Blob): Promise<string[]> {
  try {
    const bmp = await createImageBitmap(blob)
    const w = 48
    const h = Math.max(1, Math.round((bmp.height / bmp.width) * w))
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d')
    if (!ctx) return []
    ctx.drawImage(bmp, 0, 0, w, h)
    return bitmapColours(ctx.getImageData(0, 0, w, h).data, 2, 'rgba')
  } catch {
    return []
  }
}

/** Photos and their state in Cache Storage (memory when the browser has none). */
function cachePhotoStorage(): PhotoStorage {
  const mem = memoryPhotoStorage()
  return {
    async loadState() {
      const c = await openCache()
      const res = c ? await c.match(KEY('players/state.json')) : undefined
      return res ? ((await res.json()) as Partial<PhotoState>) : mem.loadState()
    },
    async saveState(state) {
      const c = await openCache()
      if (c) await c.put(KEY('players/state.json'), new Response(JSON.stringify(state), { headers: { 'content-type': 'application/json' } }))
      else await mem.saveState(state)
    },
    async get(file) {
      const c = await openCache()
      const res = c ? await c.match(KEY(`players/${file}`)) : undefined
      return res ? res.blob() : mem.get(file)
    },
    async put(file, data) {
      const c = await openCache()
      if (c) await c.put(KEY(`players/${file}`), new Response(data, { headers: { 'content-type': data.type } }))
      else await mem.put(file, data)
    },
    async remove(file) {
      const c = await openCache()
      if (c) await c.delete(KEY(`players/${file}`))
      else await mem.remove(file)
    }
  }
}

export class ImageStore {
  private readonly urls = new Map<string, Promise<string | null>>()
  private readonly misses = readLocal<Record<string, Miss>>(MISSES)
  private readonly colours = readLocal<Record<string, string[]>>('boxscore.logoColours')
  private readonly limit = limiter(6)
  readonly photos: PhotoStore

  constructor() {
    try {
      // Old format: every failure lasted a day.
      localStorage.removeItem('boxscore.logoMisses')
    } catch {
      // private window
    }
    this.photos = new PhotoStore(cachePhotoStorage(), (url) => fetch(routedUrl(url, {}, DAY / 1000), { signal: AbortSignal.timeout(20_000) }))
  }

  /** `logo://team/<id>` and `logo://player/<id>` -> an object URL (null when there is none); other URLs as they are. */
  resolve(url: string): Promise<string | null> {
    const m = /^logo:\/\/(team|player)\/(.+)$/.exec(url)
    if (!m) return Promise.resolve(url)
    const key = `${m[1]}/${m[2]}`
    let p = this.urls.get(key)
    if (!p) {
      p = (m[1] === 'team' ? this.teamLogo(m[2]!) : this.photos.blob(m[2]!)).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null)
      this.urls.set(key, p)
      // No picture now: the next time it is shown asks again (when its wait is over).
      void p.then((src) => {
        if (src === null) this.urls.delete(key)
      })
    }
    return p
  }

  /** Credit of a `logo://player/<id>` photo (author, licence, source), once it is downloaded. */
  async photoCredit(url: string): Promise<PlayerPhotoCredit | null> {
    const m = /^logo:\/\/player\/(\d+)$/.exec(url)
    if (!m) return null
    const info = await this.photos.ensure(m[1]!).catch(() => null)
    return info?.credit ?? null
  }

  private async teamLogo(teamId: string): Promise<Blob | null> {
    if (!TEAM_ID.test(teamId)) return null
    const cache = await openCache()
    const hit = await cache?.match(KEY(`logos/${teamId}`))
    if (hit) return hit.blob()
    if (!canRetry(this.misses[teamId], Date.now())) return null
    const src = logoSources.get(teamId)
    if (!src) return null
    return this.limit(() => this.download(teamId, src, cache))
  }

  /** `gone`: the source says there is no such logo. */
  private miss(teamId: string, gone: boolean): void {
    this.misses[teamId] = missed(this.misses[teamId], Date.now(), gone)
    writeLocal(MISSES, this.misses)
  }

  private async download(teamId: string, src: string, cache: Cache | null): Promise<Blob | null> {
    try {
      const res = await fetch(routedUrl(src, {}, DAY / 1000), { signal: AbortSignal.timeout(25_000) })
      const type = (res.headers.get('content-type') ?? '').toLowerCase()
      const kind = type.includes('svg') ? 'image/svg+xml' : type.includes('png') ? 'image/png' : type.includes('jpeg') || type.includes('jpg') ? 'image/jpeg' : type.includes('webp') ? 'image/webp' : null
      if (!res.ok || !kind) {
        this.miss(teamId, res.status === 404 || res.status === 410 || res.ok)
        return null
      }
      let blob: Blob
      if (kind === 'image/svg+xml') {
        const { svg } = optimizeSvg(await res.text())
        blob = new Blob([svg], { type: kind })
        this.colours[teamId] = svgColours(svg)
      } else {
        blob = new Blob([await res.arrayBuffer()], { type: kind })
        this.colours[teamId] = await rasterColours(blob)
      }
      writeLocal('boxscore.logoColours', this.colours)
      if (this.misses[teamId]) {
        delete this.misses[teamId]
        writeLocal(MISSES, this.misses)
      }
      await cache?.put(KEY(`logos/${teamId}`), new Response(blob, { headers: { 'content-type': kind } }))
      return blob
    } catch {
      // A network failure, or a missing mlbstatic logo (its 404 comes without CORS, so the browser
      // cannot tell them apart): ask again soon, then less and less often.
      this.miss(teamId, false)
      return null
    }
  }

  async coloursOf(teamId: string): Promise<string[]> {
    const brand = logoSources.coloursOf(teamId)
    if (brand) return brand
    if (this.colours[teamId]) return this.colours[teamId]
    const blob = await this.teamLogo(teamId)
    if (!blob) return []
    if (!this.colours[teamId]) {
      this.colours[teamId] = blob.type.includes('svg') ? svgColours(await blob.text()) : await rasterColours(blob)
      writeLocal('boxscore.logoColours', this.colours)
    }
    return this.colours[teamId] ?? []
  }
}
