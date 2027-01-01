// Colour maths for the themes: parsing, alpha compositing and WCAG 2 contrast.

export type RGBA = [r: number, g: number, b: number, a: number]

const HEX = /^#([0-9a-f]{6})$/i
const RGBA_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1|0?\.\d+|1\.0+)\s*)?\)$/i

/** `#rrggbb` or `rgb(a)(r, g, b[, a])` → [r, g, b, a], or null. */
export function parseColor(c: string): RGBA | null {
  const h = HEX.exec(c)
  if (h) {
    const n = parseInt(h[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
  }
  const m = RGBA_RE.exec(c)
  if (!m) return null
  const [r, g, b] = [m[1], m[2], m[3]].map(Number)
  if (r > 255 || g > 255 || b > 255) return null
  return [r, g, b, m[4] == null ? 1 : Number(m[4])]
}

export const isColor = (c: unknown): c is string => typeof c === 'string' && parseColor(c) !== null

function must(c: string | RGBA): RGBA {
  if (typeof c !== 'string') return c
  const p = parseColor(c)
  if (!p) throw new Error(`Not a colour: ${c}`)
  return p
}

/** `top` laid over `bottom` (the result is opaque when `bottom` is). */
export function over(top: string | RGBA, bottom: string | RGBA): RGBA {
  const t = must(top)
  const b = must(bottom)
  const a = t[3] + b[3] * (1 - t[3])
  if (a === 0) return [0, 0, 0, 0]
  const ch = (i: number) => (t[i] * t[3] + b[i] * b[3] * (1 - t[3])) / a
  return [ch(0), ch(1), ch(2), a]
}

/** WCAG relative luminance of an opaque colour. */
export function luminance(c: string | RGBA): number {
  const [r, g, b] = must(c).map((v, i) => {
    if (i === 3) return v
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio; a translucent foreground is composited over the background first. */
export function contrast(fg: string | RGBA, bg: string | RGBA): number {
  const b = must(bg)
  const f = over(fg, b)
  const [l1, l2] = [luminance(f), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

export const toCss = ([r, g, b, a]: RGBA) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+a.toFixed(3)})`
