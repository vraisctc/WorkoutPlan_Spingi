// Checks a theme file when it loads. A theme that fails is never rendered: the app falls back to
// Clean Minimal (see registry.ts). Returns the reasons so the tests can show what is wrong.
import { isColor } from './color'
import type { FontSpec, ProfileTheme } from './types'

const ID = /^[a-z0-9-]{1,24}$/
const CSS_FAMILY = /^[\w\s'",.-]{1,120}$/
const SPACING = /^-?\d*\.?\d+(em|px)$|^0$/

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

/** Errors in `raw` as a theme named `id` (empty = valid). */
export function themeErrors(raw: unknown, id: string): string[] {
  const e: string[] = []
  const asset = (v: unknown, what: string) => {
    if (typeof v !== 'string' || !v.startsWith(`/themes/${id}/`) || !/^[\w/.-]+\.(webp|svg|woff2)$/.test(v) || v.includes('..'))
      e.push(`${what}: must be a file under /themes/${id}/`)
  }
  const color = (v: unknown, what: string) => void (isColor(v) || e.push(`${what}: not a colour`))

  if (!isObj(raw)) return ['not an object']
  if (raw.id !== id || !ID.test(id)) e.push(`id: must be "${id}" ([a-z0-9-])`)
  if (!oneOf(raw.mode, ['dark', 'light'] as const)) e.push('mode: dark | light')

  const bg = raw.background
  if (!isObj(bg)) e.push('background: missing')
  else {
    color(bg.color, 'background.color')
    color(bg.overlay, 'background.overlay')
    if (bg.texture !== undefined) {
      if (!isObj(bg.texture)) e.push('background.texture: object')
      else {
        asset(bg.texture.src, 'background.texture.src')
        if (bg.texture.size !== 'cover' && !num(bg.texture.size, 32, 2048)) e.push('background.texture.size: cover | 32–2048')
      }
    }
  }

  const c = raw.colors
  if (!isObj(c)) e.push('colors: missing')
  else {
    for (const k of ['surface', 'text', 'textDim', 'button', 'accent', 'onAccent', 'highlight']) color(c[k], `colors.${k}`)
    if (c.highlightFollowsAccent !== undefined && typeof c.highlightFollowsAccent !== 'boolean') e.push('colors.highlightFollowsAccent: boolean')
  }

  const font = (f: unknown, what: string) => {
    if (!isObj(f)) return void e.push(`${what}: missing`)
    const s = f as Partial<FontSpec>
    if (typeof s.family !== 'string' || !CSS_FAMILY.test(s.family)) e.push(`${what}.family`)
    if (typeof s.fallback !== 'string' || !CSS_FAMILY.test(s.fallback)) e.push(`${what}.fallback`)
    if (!num(s.weight, 100, 900)) e.push(`${what}.weight`)
    if (!oneOf(s.style, ['normal', 'italic'] as const)) e.push(`${what}.style`)
    if (!oneOf(s.transform, ['none', 'uppercase'] as const)) e.push(`${what}.transform`)
    if (typeof s.spacing !== 'string' || !SPACING.test(s.spacing)) e.push(`${what}.spacing`)
    if (!Array.isArray(s.files)) e.push(`${what}.files: array`)
    else
      s.files.forEach((file, i) => {
        if (!isObj(file)) return void e.push(`${what}.files[${i}]`)
        asset(file.url, `${what}.files[${i}].url`)
        if (!num(file.weight, 100, 900)) e.push(`${what}.files[${i}].weight`)
        if (file.style !== undefined && !oneOf(file.style, ['normal', 'italic'] as const)) e.push(`${what}.files[${i}].style`)
      })
  }
  if (!isObj(raw.fonts)) e.push('fonts: missing')
  else {
    font(raw.fonts.display, 'fonts.display')
    font(raw.fonts.label, 'fonts.label')
  }

  const sh = raw.shape
  if (!isObj(sh)) e.push('shape: missing')
  else {
    if (!num(sh.radius, 0, 40)) e.push('shape.radius: 0–40')
    if (!num(sh.borderWidth, 0, 8)) e.push('shape.borderWidth: 0–8')
    if (!oneOf(sh.elevation, ['none', 'soft', 'hard'] as const)) e.push('shape.elevation')
    if (sh.blur !== undefined && typeof sh.blur !== 'boolean') e.push('shape.blur: boolean')
  }

  const st = raw.styles
  if (!isObj(st)) e.push('styles: missing')
  else {
    if (!oneOf(st.header, ['plain', 'rule', 'banner'] as const)) e.push('styles.header')
    if (st.header === 'banner') {
      const b = st.banner
      if (!isObj(b)) e.push('styles.banner: required for header "banner"')
      else {
        asset(b.src, 'styles.banner.src')
        if (!num(b.height, 4, 64)) e.push('styles.banner.height: 4–64')
        if (typeof b.repeat !== 'boolean') e.push('styles.banner.repeat')
        if (!oneOf(b.position, ['left', 'center', 'right'] as const)) e.push('styles.banner.position')
      }
    }
    if (!oneOf(st.avatarFrame, ['none', 'square', 'glossy'] as const)) e.push('styles.avatarFrame')
    if (!oneOf(st.statTile, ['glass', 'rule', 'pill'] as const)) e.push('styles.statTile')
    if (!oneOf(st.sectionTitle, ['label', 'bar', 'pill'] as const)) e.push('styles.sectionTitle')
  }

  const acc = raw.accents
  if (!Array.isArray(acc) || acc.length < 4 || acc.length > 5) e.push('accents: 4–5 options')
  else {
    const seen = new Set<string>()
    acc.forEach((a, i) => {
      if (!isObj(a)) return void e.push(`accents[${i}]`)
      if (typeof a.id !== 'string' || !ID.test(a.id) || seen.has(a.id)) e.push(`accents[${i}].id: unique [a-z0-9-]`)
      else seen.add(a.id)
      color(a.value, `accents[${i}].value`)
      color(a.onAccent, `accents[${i}].onAccent`)
      if (a.stops !== undefined && (!Array.isArray(a.stops) || a.stops.length < 2 || a.stops.length > 3 || !a.stops.every(isColor))) e.push(`accents[${i}].stops: 2–3 colours`)
    })
    if (isObj(c) && isObj(acc[0]) && (acc[0].value !== c.accent || acc[0].onAccent !== c.onAccent)) e.push('accents[0] must match colors.accent / colors.onAccent')
  }
  if (raw.unlockCondition !== undefined && typeof raw.unlockCondition !== 'string') e.push('unlockCondition: string')
  return e
}

/** The theme, or null when it is not a valid theme named `id`. */
export function parseTheme(raw: unknown, id: string): ProfileTheme | null {
  return themeErrors(raw, id).length ? null : (raw as ProfileTheme)
}
