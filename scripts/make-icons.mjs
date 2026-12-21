/**
 * Generates the site icon procedurally (no image tools needed):
 *   resources/icon.png   512 px
 *   public/favicon.png   the same, served as the site's favicon
 * Run: node scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

// ---------------------------------------------------------------- colours
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const NIGHT_TOP = hex('#1A2742')
const NIGHT_BOTTOM = hex('#0B1220')
const CHALK = hex('#F4F1E8')
const STITCH = hex('#D2312E')
const LED = hex('#FFB547')

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const clamp01 = (v) => Math.max(0, Math.min(1, v))

/** Distance from point p to segment ab. */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * Colour of one sample at normalised coords (0..1). Returns [r,g,b,a] in 0..255 / 0..1.
 * @param tile  draw the rounded night tile behind the ball
 * @param detail draw chevron stitches (large sizes) instead of plain seams
 */
function sample(x, y, { tile, detail }) {
  const cx = 0.5
  const cy = 0.5
  let col = null
  let alpha = 0

  if (tile) {
    const r = 0.2
    const qx = Math.max(Math.abs(x - 0.5) - (0.5 - r), 0)
    const qy = Math.max(Math.abs(y - 0.5) - (0.5 - r), 0)
    if (Math.hypot(qx, qy) <= r) {
      col = mix(NIGHT_TOP, NIGHT_BOTTOM, y)
      // floodlight glow from the top
      const glow = Math.max(0, 1 - Math.hypot(x - 0.5, y + 0.15) / 0.75)
      col = mix(col, LED, glow * 0.18)
      alpha = 1
    }
  }

  const R = tile ? 0.33 : 0.47
  const d = Math.hypot(x - cx, y - cy)
  if (d <= R) {
    // ball with soft shading towards the lower right
    const shade = clamp01(Math.hypot(x - (cx - R * 0.35), y - (cy - R * 0.35)) / (R * 1.9))
    col = mix(CHALK, mix(CHALK, [150, 150, 145], 1), shade * 0.45)
    alpha = 1

    // seams: two arcs bulging towards the centre
    const rs = 0.78 * R
    const off = 1.2 * R
    for (const side of [-1, 1]) {
      const ax = cx + side * off
      const ay = cy
      const da = Math.hypot(x - ax, y - ay)
      const u = da - rs // radial offset from the seam
      if (d > R * 0.96) continue
      if (!detail) {
        if (Math.abs(u) < R * 0.055) col = STITCH
        continue
      }
      const theta = Math.atan2(y - ay, x - ax)
      const t = theta * rs // arc length along the seam
      const spacing = R * 0.17
      const k = Math.round(t / spacing)
      const tl = t - k * spacing
      const a = R * 0.1
      const c = R * 0.055 * side
      const dist = Math.min(segDist(u, tl, -a, 0, 0, c), segDist(u, tl, 0, c, a, 0))
      if (dist < R * 0.028) col = STITCH
    }
  }
  return col ? [...col, alpha] : [0, 0, 0, 0]
}

function render(size, opts) {
  const ss = 4
  const px = Buffer.alloc(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sj = 0; sj < ss; sj++) {
        for (let si = 0; si < ss; si++) {
          const [cr, cg, cb, ca] = sample((i + (si + 0.5) / ss) / size, (j + (sj + 0.5) / ss) / size, opts)
          r += cr * ca
          g += cg * ca
          b += cb * ca
          a += ca
        }
      }
      const o = (j * size + i) * 4
      const n = ss * ss
      px[o] = a ? Math.round(r / a) : 0
      px[o + 1] = a ? Math.round(g / a) : 0
      px[o + 2] = a ? Math.round(b / a) : 0
      px[o + 3] = Math.round((a / n) * 255)
    }
  }
  return encodePng(size, px)
}

// ---------------------------------------------------------------- PNG / ICO encoding
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}


mkdirSync(join(root, 'public'), { recursive: true })

const appOpts = (size) => ({ tile: true, detail: size >= 48 })
writeFileSync(join(root, 'resources/icon.png'), render(512, appOpts(512)))
writeFileSync(join(root, 'public/favicon.png'), render(512, appOpts(512)))
console.log('icons written to resources/icon.png and public/favicon.png')
