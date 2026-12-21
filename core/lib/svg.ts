/**
 * Pure helpers for team logo SVGs: shrink auto-traced files, drop the white
 * canvas some of them carry, and pick the main colours (for tinted score tiles).
 */

type Rgb = [number, number, number]

function hexToRgb(hex: string): Rgb | null {
  let h = hex.replace('#', '').trim()
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

const toHex = ([r, g, b]: Rgb): string => `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`

const isNearWhite = ([r, g, b]: Rgb, min = 236): boolean => r >= min && g >= min && b >= min

/** Not white, not black, not grey: a colour that says something about the team. */
export function isBrandColour([r, g, b]: Rgb): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max < 40) return false
  if (min > 225) return false
  return max - min >= 30
}

function viewBoxOf(svg: string): { w: number; h: number } | null {
  const vb = /viewBox\s*=\s*"\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)\s*"/i.exec(svg)
  if (!vb) return null
  const w = Number(vb[3])
  const h = Number(vb[4])
  return w > 0 && h > 0 ? { w, h } : null
}

function fillOf(tag: string): string | undefined {
  return /\sfill\s*=\s*"(#[0-9a-f]{3,6})"/i.exec(tag)?.[1] ?? /fill\s*:\s*(#[0-9a-f]{3,6})/i.exec(tag)?.[1]
}

/** Absolute coordinates of a path (good enough for M/L/C/Q/S/T paths written with absolute commands). */
function points(d: string): [number, number][] {
  const nums = d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? []
  const out: [number, number][] = []
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i]!, nums[i + 1]!])
  return out
}

/** A near-white path that reaches a corner of the canvas is background, not logo. */
function isCanvasBackground(tag: string, box: { w: number; h: number }): boolean {
  const fill = fillOf(tag)
  const rgb = fill ? hexToRgb(fill) : null
  if (!rgb || !isNearWhite(rgb)) return false
  const d = /\sd\s*=\s*"([^"]*)"/i.exec(tag)?.[1]
  // Only absolute paths (upper-case commands): relative ones need a full path walk.
  if (!d || /[mlhvcsqta]/.test(d.replace(/\d[eE]-?\d/g, ''))) return false
  const tolX = box.w * 0.015
  const tolY = box.h * 0.015
  return points(d).some(
    ([x, y]) => (x <= tolX || x >= box.w - tolX) && (y <= tolY || y >= box.h - tolY)
  )
}

/** Round long decimals (traced SVGs carry six digits) and squeeze whitespace. */
function roundNumbers(svg: string, decimals: number): string {
  const f = 10 ** decimals
  // Not after a digit or dot: in "1.311.426" the ".426" is its own number and must not be read as "426.x".
  return svg.replace(/(?<![\d.])(-?\d+)\.(\d{2,})/g, (m, int: string, dec: string, at: number, all: string) => {
    const n = Math.round(Number(`${int}.${dec}`) * f) / f
    const text = Number.isInteger(n) ? String(n) : n.toFixed(decimals)
    // A whole number followed by ".455" would merge into "-1.455": keep them apart.
    return Number.isInteger(n) && all[at + m.length] === '.' ? `${text} ` : text
  })
}

export interface OptimizedSvg {
  svg: string
  removedBackground: boolean
}

/**
 * Shrinks a logo SVG and removes a white canvas behind auto-traced logos (several
 * winter-league logos are traced images: 1-2.5 MB with a white rectangle behind).
 */
export function optimizeSvg(input: string): OptimizedSvg {
  let svg = input.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?xml[^>]*>/g, '')
  const box = viewBoxOf(svg)
  let removed = false
  if (box) {
    svg = svg.replace(/<path\b[^>]*\/>|<path\b[^>]*>\s*<\/path>/gi, (tag) => {
      if (isCanvasBackground(tag, box)) {
        removed = true
        return ''
      }
      return tag
    })
  }
  // Big canvases (traced images are 600-2900 units wide) need no decimals at all.
  svg = roundNumbers(svg, box && Math.max(box.w, box.h) >= 1000 ? 0 : 1).replace(/[\t\r\n]+/g, ' ').replace(/ {2,}/g, ' ').replace(/>\s+</g, '><').trim()
  return { svg, removedBackground: removed }
}

/** Up to two main brand colours of a logo, weighted by how much path data uses each. */
export function svgColours(svg: string, max = 2): string[] {
  const weights = new Map<string, { rgb: Rgb; w: number }>()
  const tagRe = /<(path|polygon|rect|circle|ellipse|polyline)\b[^>]*>/gi
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(svg))) {
    const tag = m[0]
    const fill = fillOf(tag)
    const rgb = fill ? hexToRgb(fill) : null
    if (!rgb || !isBrandColour(rgb)) continue
    const d = /\s(d|points)\s*=\s*"([^"]*)"/i.exec(tag)?.[2] ?? ''
    const weight = Math.max(40, d.length)
    addWeight(weights, rgb, weight)
  }
  // <style> blocks with classes: count each colour once with a modest weight.
  for (const c of svg.match(/fill\s*:\s*#[0-9a-f]{3,6}/gi) ?? []) {
    const rgb = hexToRgb(c.split(':')[1]!)
    if (rgb && isBrandColour(rgb)) addWeight(weights, rgb, 200)
  }
  return pickColours(weights, max)
}

function addWeight(weights: Map<string, { rgb: Rgb; w: number }>, rgb: Rgb, w: number): void {
  for (const entry of weights.values()) {
    const dist = Math.hypot(entry.rgb[0] - rgb[0], entry.rgb[1] - rgb[1], entry.rgb[2] - rgb[2])
    if (dist < 48) {
      entry.w += w
      return
    }
  }
  weights.set(toHex(rgb), { rgb, w })
}

function pickColours(weights: Map<string, { rgb: Rgb; w: number }>, max: number): string[] {
  return [...weights.values()]
    .sort((a, b) => b.w - a.w)
    .slice(0, max)
    .map((e) => toHex(e.rgb))
}

/** Main colours of a raw BGRA bitmap (Electron nativeImage.toBitmap()). */
export function bitmapColours(px: Uint8Array | Uint8ClampedArray, max = 2, order: 'bgra' | 'rgba' = 'bgra'): string[] {
  const weights = new Map<string, { rgb: Rgb; w: number }>()
  const [r, b] = order === 'rgba' ? [0, 2] : [2, 0]
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3]! < 200) continue
    const rgb: Rgb = [px[i + r]! & 0xf0, px[i + 1]! & 0xf0, px[i + b]! & 0xf0]
    if (!isBrandColour(rgb)) continue
    addWeight(weights, rgb, 1)
  }
  return pickColours(weights, max)
}
