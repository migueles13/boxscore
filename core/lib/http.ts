/**
 * HTTP for the data code. Timeouts, one retry on network errors / 5xx, de-duplication
 * of identical in-flight requests and a small concurrency cap so the site never
 * hammers a source.
 *
 * In Node (the GitHub Action) requests go straight to the source with an identifiable
 * User-Agent. In the browser, sources that allow it (CORS) are asked directly (the
 * browser sets its own User-Agent); the others go through the Cloudflare Worker
 * (`worker/`), which adds the User-Agent and caches the answer at the edge.
 */
import { createLogger } from './log'

const log = createLogger('http')

let userAgent = 'Boxscore/0.1 (personal baseball site)'

const inBrowser = 'document' in globalThis

export interface Routing {
  /** Hosts that answer browsers (CORS) and are asked directly. */
  direct: (host: string) => boolean
  /** The Worker's address (`https://….workers.dev/`); null = everything direct. */
  proxy: string | null
}

let routing: Routing | null = null

/** Browser only: which requests go through the Worker. */
export function setRouting(r: Routing): void {
  routing = r
}

/** Default edge cache of a proxied request, in seconds. */
const DEFAULT_EDGE_TTL = 30

/** The URL actually fetched: the source, or the Worker with the source as a parameter. */
export function routedUrl(url: string, headers: Record<string, string> = {}, edgeTtl = DEFAULT_EDGE_TTL): string {
  if (!routing?.proxy) return url
  const host = new URL(url).hostname
  if (routing.direct(host)) return url
  const q = new URLSearchParams({ url, ttl: String(Math.round(edgeTtl)) })
  const fwd = Object.entries(headers)
  if (fwd.length) q.set('h', JSON.stringify(Object.fromEntries(fwd)))
  return `${routing.proxy.replace(/\/?$/, '/')}?${q.toString()}`
}

export function setUserAgent(ua: string): void {
  userAgent = ua
}

export function getUserAgent(): string {
  return userAgent
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly status: number | null
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

const MAX_CONCURRENT = 6

/** At most `max` at a time; a finished request hands its place to the next in line. */
class Slots {
  private active = 0
  private readonly queue: Array<() => void> = []
  constructor(private readonly max: number) {}

  async acquire(): Promise<void> {
    if (this.active < this.max) this.active++
    else await new Promise<void>((resolve) => this.queue.push(resolve))
  }

  release(): void {
    const next = this.queue.shift()
    if (next) next()
    else this.active--
  }
}

// Apart, so the slower sources behind the Worker never hold up the MLB Stats API.
const directSlots = new Slots(MAX_CONCURRENT)
const proxiedSlots = new Slots(MAX_CONCURRENT)

export interface FetchOptions {
  timeoutMs?: number
  retries?: number
  accept?: string
  headers?: Record<string, string>
  /** Seconds the Worker may keep a proxied answer (browser only; default 30). */
  edgeTtl?: number
  /** A form post (KBO's ASP.NET pages page through months and lists with postbacks). */
  method?: 'GET' | 'POST'
  body?: string
}

type Resolved = Required<Omit<FetchOptions, 'body' | 'edgeTtl'>> & { body?: string; edgeTtl?: number }

async function fetchOnce(url: string, opts: Resolved): Promise<Response> {
  const target = inBrowser ? routedUrl(url, { ...opts.headers, Accept: opts.accept }, opts.edgeTtl) : url
  const proxied = target !== url
  const slots = proxied ? proxiedSlots : directSlots
  await slots.acquire()
  try {
    if (inBrowser) {
      // No custom headers on direct requests: they would cost a CORS preflight. Proxied
      // requests carry theirs as a parameter (the Worker sets them).
      return await fetch(target, {
        method: proxied ? 'GET' : opts.method,
        ...(!proxied && opts.body !== undefined ? { body: opts.body } : {}),
        ...(proxied ? {} : { headers: { Accept: opts.accept } }),
        signal: AbortSignal.timeout(opts.timeoutMs)
      })
    }
    return await fetch(url, {
      method: opts.method,
      ...(opts.body !== undefined ? { body: opts.body } : {}),
      headers: { ...opts.headers, 'User-Agent': userAgent, Accept: opts.accept },
      signal: AbortSignal.timeout(opts.timeoutMs)
    })
  } finally {
    slots.release()
  }
}

async function fetchWithRetry(url: string, options: FetchOptions = {}): Promise<Response> {
  const opts: Resolved = {
    timeoutMs: options.timeoutMs ?? 12_000,
    retries: options.retries ?? 1,
    accept: options.accept ?? 'application/json',
    headers: options.headers ?? {},
    method: options.method ?? 'GET',
    ...(options.body !== undefined ? { body: options.body } : {}),
    ...(options.edgeTtl !== undefined ? { edgeTtl: options.edgeTtl } : {})
  }
  let lastError: unknown
  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    try {
      const res = await fetchOnce(url, opts)
      if (res.status >= 500 && attempt < opts.retries) {
        lastError = new HttpError(`HTTP ${res.status}`, url, res.status)
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
        continue
      }
      return res
    } catch (err) {
      lastError = err
      if (attempt < opts.retries) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError)
  throw lastError instanceof HttpError ? lastError : new HttpError(`Network error: ${message}`, url, null)
}

const inflight = new Map<string, Promise<unknown>>()

export async function fetchJson<T>(url: string, options?: FetchOptions): Promise<T> {
  const existing = inflight.get(url)
  if (existing) return existing as Promise<T>
  const started = Date.now()
  const p = (async () => {
    const res = await fetchWithRetry(url, options)
    if (!res.ok) throw new HttpError(`HTTP ${res.status} for ${url}`, url, res.status)
    const body = (await res.json()) as T
    log.debug(`${res.status} ${url} (${Date.now() - started} ms)`)
    return body
  })()
  inflight.set(url, p)
  try {
    return await p
  } finally {
    inflight.delete(url)
  }
}

/** Lightweight reachability probe: returns latency in ms. */
/** Raw text response (status and headers included) for sources that are not plain JSON APIs. */
export async function fetchText(
  url: string,
  options?: FetchOptions
): Promise<{ status: number; headers: Headers; text: string }> {
  const started = Date.now()
  const res = await fetchWithRetry(url, { timeoutMs: 20_000, ...options })
  // Honour the declared charset (some sources still serve ISO-8859-1).
  const charset = /charset=([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1]?.toLowerCase()
  const text = charset && charset !== 'utf-8' && charset !== 'utf8' ? decodeAs(charset, await res.arrayBuffer()) : await res.text()
  log.debug(`${res.status} ${url} (${Date.now() - started} ms, ${Math.round(text.length / 1024)} KB)`)
  return { status: res.status, headers: res.headers, text }
}

function decodeAs(charset: string, buf: ArrayBuffer): string {
  try {
    return new TextDecoder(charset).decode(buf)
  } catch {
    return new TextDecoder().decode(buf)
  }
}

export async function probe(url: string, timeoutMs = 6000): Promise<number> {
  const started = Date.now()
  const res = await fetchWithRetry(url, { timeoutMs, retries: 0, accept: '*/*' })
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, url, res.status)
  await res.arrayBuffer()
  return Date.now() - started
}
