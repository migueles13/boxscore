/**
 * Team colours as text: many clubs have a navy, a dark green or a brown that vanishes
 * on the dark theme (and yellows on the light one). `readableOn` mixes the colour
 * towards white (dark theme) or black (light theme) until it reaches 4.5:1 against
 * the page background, so the hue stays recognisable.
 */

const BG = { dark: '#0d0f13', light: '#fbfbf9' } as const

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

function luminance([r, g, b]: [number, number, number]): number {
  const ch = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}

export function contrast(a: string, b: string): number {
  const x = rgb(a)
  const y = rgb(b)
  if (!x || !y) return 21
  const [l1, l2] = [luminance(x), luminance(y)].sort((p, q) => q - p)
  return (l1! + 0.05) / (l2! + 0.05)
}

const hex = (c: number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The colour, lightened (dark theme) or darkened (light theme) just enough to read as text. Non-hex values (CSS variables) pass through. */
export function readableOn(colour: string, theme: 'dark' | 'light', min = 4.5): string {
  const c = rgb(colour)
  if (!c) return colour
  const bg = BG[theme]
  if (contrast(colour, bg) >= min) return colour
  const target = theme === 'dark' ? 255 : 0
  for (let t = 0.1; t <= 1.0001; t += 0.05) {
    const mixed = hex(c.map((v) => v + (target - v) * t))
    if (contrast(mixed, bg) >= min) return mixed
  }
  return theme === 'dark' ? '#ffffff' : '#000000'
}
