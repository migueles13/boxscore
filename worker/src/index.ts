/**
 * Boxscore's source gateway (Cloudflare Worker, free plan). The site runs in the
 * visitor's browser, and browsers may only read sources that allow it (CORS). The
 * MLB Stats API does; npb.jp, beisbolencuba.com, the WBSC federations' sites and BSM
 * do not. For those, the site asks this Worker:
 *
 *   GET /?url=<source URL>&ttl=<seconds>&h=<JSON of request headers>
 *
 * The Worker only reads the hosts listed below, only for the site's own pages (Origin),
 * sends an identifiable User-Agent, and keeps each answer in Cloudflare's cache for
 * `ttl` seconds, so many visitors of one live game still mean one request to the source
 * every few seconds.
 */

interface Env {
  /** Comma-separated origins allowed to use the Worker (the GitHub Pages site, local dev). */
  ALLOWED_ORIGINS: string
}

interface ExecutionContext {
  waitUntil(p: Promise<unknown>): void
}

declare const caches: { default: Cache }

const USER_AGENT = 'Boxscore/0.2 (personal baseball site)'

/** Sources without CORS that the site reads (pages, JSON and logos). */
const HOSTS = new Set([
  'npb.jp',
  'www.npb.jp',
  'www.beisbolencuba.com',
  'beisbolencuba.com',
  'stats.baseball.cz',
  'www.rfebs.es',
  'stats.knbsbstats.nl',
  'stats.britishbaseball.org.uk',
  'col.wbsc.org',
  'static.wbsc.org',
  'bsm.baseball-softball.de',
  'eng.koreabaseball.com',
  '6ptotvmi5753.edge.naverncp.com'
])

/** Request headers the site may set (WBSC's Inertia pages need theirs). */
const FORWARD = new Set(['accept', 'accept-language', 'x-inertia', 'x-inertia-version', 'x-requested-with'])

const MIN_TTL = 5
const MAX_TTL = 7 * 24 * 60 * 60

function allowedOrigin(origin: string | null, env: Env): string | null {
  if (!origin) return null
  const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
  return list.includes(origin) ? origin : null
}

function withCors(res: Response, origin: string | null): Response {
  const out = new Response(res.body, res)
  if (origin) {
    out.headers.set('Access-Control-Allow-Origin', origin)
    out.headers.set('Vary', 'Origin')
    out.headers.set('Access-Control-Expose-Headers', '*')
  }
  return out
}

function fail(status: number, message: string, origin: string | null): Response {
  return withCors(new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } }), origin)
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = allowedOrigin(request.headers.get('Origin'), env)
    if (request.method === 'OPTIONS') {
      return withCors(new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } }), origin)
    }
    if (request.method !== 'GET') return fail(405, 'GET only', origin)
    if (!origin) return fail(403, 'This gateway only serves the Boxscore site', null)

    const params = new URL(request.url).searchParams
    let target: URL
    try {
      target = new URL(params.get('url') ?? '')
    } catch {
      return fail(400, 'Missing or invalid url', origin)
    }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return fail(400, 'Only web pages', origin)
    if (!HOSTS.has(target.hostname)) return fail(403, `Host not allowed: ${target.hostname}`, origin)

    const ttl = Math.min(MAX_TTL, Math.max(MIN_TTL, Math.round(Number(params.get('ttl')) || 30)))
    const headers: Record<string, string> = {}
    try {
      const h = JSON.parse(params.get('h') ?? '{}') as Record<string, unknown>
      for (const [k, v] of Object.entries(h)) if (FORWARD.has(k.toLowerCase()) && typeof v === 'string' && v.length < 300) headers[k] = v
    } catch {
      // no headers
    }

    // One cache entry per source URL and header set (not per visitor).
    const key = new Request(`https://cache.boxscore.invalid/?${new URLSearchParams({ u: target.toString(), h: JSON.stringify(headers) }).toString()}`)
    const cache = caches.default
    const hit = await cache.match(key)
    if (hit) return withCors(hit, origin)

    let upstream: Response
    try {
      upstream = await fetch(target.toString(), { headers: { ...headers, 'User-Agent': USER_AGENT }, redirect: 'follow' })
    } catch (err) {
      return fail(502, `Source unreachable: ${err instanceof Error ? err.message : String(err)}`, origin)
    }

    const res = new Response(upstream.body, upstream)
    res.headers.delete('set-cookie')
    // Good answers live `ttl`; a missing page a minute; source errors are not kept.
    const keep = upstream.ok ? ttl : upstream.status === 404 || upstream.status === 410 ? 60 : 0
    if (keep > 0) {
      res.headers.set('Cache-Control', `public, max-age=${keep}`)
      ctx.waitUntil(cache.put(key, res.clone()))
    } else {
      res.headers.set('Cache-Control', 'no-store')
    }
    return withCors(res, origin)
  }
}
