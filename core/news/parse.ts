/**
 * RSS 2.0 / Atom parsing with regexes (feeds are small and regular enough), pure and
 * tested with recorded feeds. Only the title, a short summary, the image and the link
 * are kept: the article body (content:encoded) is read for its first image, never shown.
 */

export interface RawNews {
  title: string
  url: string
  summary?: string
  imageUrl?: string
  publishedAt?: string
  categories: string[]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' }

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

const unCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')

/** Markup to plain text: tags out, entities decoded, spaces collapsed. */
export function plainText(html: string): string {
  let s = decodeEntities(unCdata(html))
  // Encoded HTML inside the element ("&lt;p&gt;") decodes into tags: strip after decoding.
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  return decodeEntities(s).replace(/\s+/g, ' ').replace(/\s*\[(…|&#8230;|\.\.\.)\]\s*$/, '…').trim()
}

/** Shortens to about `max` characters at a sentence or word boundary. */
export function shorten(text: string, max = 260): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  // Japanese/Korean have no spaces: a full stop is the best boundary there.
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('。'), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1).trim()
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trim()}…`
}

function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block)
  return m ? m[1] : undefined
}

function attr(block: string, element: string, name: string, where?: (el: string) => boolean): string | undefined {
  const re = new RegExp(`<${element}\\b[^>]*>`, 'gi')
  for (const m of block.matchAll(re)) {
    if (where && !where(m[0])) continue
    const a = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(m[0])
    if (a) return decodeEntities(a[2] ?? a[3] ?? '')
  }
  return undefined
}

const isImage = (el: string) => !/type\s*=\s*["'](?!image)/i.test(el) && !/medium\s*=\s*["'](?!image)/i.test(el)

function imageOf(block: string): string | undefined {
  const found =
    attr(block, 'image', 'href') ??
    attr(block, 'media:content', 'url', isImage) ??
    attr(block, 'media:thumbnail', 'url') ??
    attr(block, 'enclosure', 'url', (el) => /type\s*=\s*["']image/i.test(el)) ??
    imgInHtml(tag(block, 'description') ?? tag(block, 'summary') ?? '') ??
    imgInHtml(tag(block, 'content:encoded') ?? tag(block, 'content') ?? '')
  const url = found?.trim()
  return url && /^https?:\/\//.test(url) ? url.replace(/^http:\/\//, 'https://') : undefined
}

function imgInHtml(html: string): string | undefined {
  const s = decodeEntities(unCdata(html))
  const m = /<img\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/i.exec(s)
  // Tracking pixels and emoji are not pictures.
  return m && !/(pixel|emoji|\.gif)(\?|$)/i.test(m[1]!) ? m[1] : undefined
}

function dateOf(block: string): string | undefined {
  const raw = tag(block, 'pubDate') ?? tag(block, 'published') ?? tag(block, 'updated') ?? tag(block, 'dc:date')
  if (!raw) return undefined
  const text = plainText(raw)
    // "Fri, 11 Dec 2026 08:28:32 EST": Date.parse knows EST/EDT/GMT but not every zone.
    .replace(/\s+(JST|KST)$/i, (_m, z: string) => (z.toUpperCase() === 'JST' ? ' +0900' : ' +0900'))
  const t = Date.parse(text)
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined
}

export function parseFeed(xml: string): RawNews[] {
  const out: RawNews[] = []
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = m[0]
    const title = plainText(tag(block, 'title') ?? '')
    const link =
      attr(block, 'link', 'href', (el) => !/rel\s*=\s*["'](?!alternate)/i.test(el)) ??
      plainText(tag(block, 'link') ?? '') ??
      ''
    const url = link.trim()
    if (!title || !/^https?:\/\//.test(url)) continue
    const summaryRaw = plainText(tag(block, 'description') ?? tag(block, 'summary') ?? '')
    const categories = [
      ...[...block.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)].map((c) => plainText(c[1]!)),
      ...[...block.matchAll(/<category\b[^>]*\sterm\s*=\s*["']([^"']+)["'][^>]*\/?>/gi)].map((c) => decodeEntities(c[1]!))
    ].filter(Boolean)
    const image = imageOf(block)
    const date = dateOf(block)
    out.push({
      title,
      url,
      ...(summaryRaw && summaryRaw !== title ? { summary: shorten(summaryRaw) } : {}),
      ...(image ? { imageUrl: image } : {}),
      ...(date ? { publishedAt: date } : {}),
      categories
    })
  }
  return out
}

/** `og:image` of an article page (for stories whose feed has no picture). */
export function ogImage(html: string): string | undefined {
  const head = html.slice(0, 200_000)
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const el = m[0]
    if (!/(property|name)\s*=\s*["'](og:image|twitter:image)(:src)?["']/i.test(el)) continue
    const c = /\scontent\s*=\s*["']([^"']+)["']/i.exec(el)
    if (c && /^https?:\/\//.test(c[1]!)) return decodeEntities(c[1]!).replace(/^http:\/\//, 'https://')
  }
  return undefined
}
