// Which themes exist, loading them, and turning one into CSS custom properties (--pt-*).
// Every file in ./themes/ is a theme: adding one needs no change here. Clean Minimal ships in the
// main bundle; the others are loaded (and validated) the first time they are used.
import clean from './themes/clean'
import type { Accent, ProfileTheme, ResolvedTheme } from './types'
import { parseTheme } from './validate'

export const DEFAULT_THEME = 'clean'

const files = import.meta.glob<{ default: unknown }>(['./themes/*.ts', '!./themes/clean.ts'])
const idOf = (path: string) => path.slice('./themes/'.length, -'.ts'.length)
const loaders = new Map(Object.entries(files).map(([path, load]) => [idOf(path), load]))

/** Every theme id, default first. */
export const THEME_IDS: string[] = [DEFAULT_THEME, ...[...loaders.keys()].sort((a, b) => ORDER(a) - ORDER(b))]
function ORDER(id: string) {
  const i = ['iron', 'gymgirl'].indexOf(id)
  return i < 0 ? 99 : i
}

const loaded = new Map<string, ProfileTheme>([[DEFAULT_THEME, clean]])

/** The theme if it is already loaded (synchronous), else undefined. */
export const loadedTheme = (id: string | null | undefined) => loaded.get(id || DEFAULT_THEME)

/** Load and validate a theme. An unknown id or a broken file gives Clean Minimal. */
export async function loadTheme(id: string | null | undefined): Promise<ProfileTheme> {
  const key = id || DEFAULT_THEME
  const have = loaded.get(key)
  if (have) return have
  const load = loaders.get(key)
  if (!load) return clean
  try {
    const theme = parseTheme((await load()).default, key)
    if (!theme) {
      console.warn(`Profile theme "${key}" is invalid: using Clean Minimal`)
      return clean
    }
    loaded.set(key, theme)
    return theme
  } catch {
    return clean
  }
}

/** The chosen accent, or the theme's default when it is unknown. */
export const pickAccent = (theme: ProfileTheme, accentId: string | null | undefined): Accent =>
  theme.accents.find((a) => a.id === accentId) ?? theme.accents[0]

export const resolve = (theme: ProfileTheme, accentId?: string | null): ResolvedTheme => ({ theme, accent: pickAccent(theme, accentId) })

const fontStack = (f: ProfileTheme['fonts']['display']) => `${f.family}, ${f.fallback}`

function shadow(t: ProfileTheme) {
  if (t.shape.elevation === 'none') return 'none'
  if (t.shape.elevation === 'hard') return '4px 4px 0 rgba(0, 0, 0, 0.9)'
  return t.mode === 'dark' ? 'var(--glass-shadow)' : '0 6px 18px rgba(120, 20, 60, 0.12), 0 1px 2px rgba(120, 20, 60, 0.08)'
}

/** The CSS custom properties the profile components read (`.pth-*` in index.css). */
export function themeVars({ theme: t, accent }: ResolvedTheme): Record<string, string> {
  const fill = accent.stops ? `linear-gradient(120deg, ${accent.stops.join(', ')})` : accent.value
  const v: Record<string, string> = {
    '--pt-bg': t.background.color,
    '--pt-overlay': t.background.overlay,
    '--pt-texture': t.background.texture ? `url("${t.background.texture.src}")` : 'none',
    '--pt-texture-size': !t.background.texture ? 'auto' : t.background.texture.size === 'cover' ? 'cover' : `${t.background.texture.size}px`,
    '--pt-surface': t.colors.surface,
    // Clean Minimal renders the app's real glass; the flat colour above is only for contrast tests.
    '--pt-surface-fill': t.shape.blur ? 'var(--glass)' : t.colors.surface,
    '--pt-blur': t.shape.blur ? 'blur(20px) saturate(160%)' : 'none',
    '--pt-text': t.colors.text,
    '--pt-text-dim': t.colors.textDim,
    '--pt-button': t.colors.button,
    '--pt-accent': accent.value,
    '--pt-accent-fill': fill,
    '--pt-on-accent': accent.onAccent,
    '--pt-highlight': t.colors.highlightFollowsAccent ? accent.value : t.colors.highlight,
    '--pt-display-font': fontStack(t.fonts.display),
    '--pt-display-weight': String(t.fonts.display.weight),
    '--pt-display-style': t.fonts.display.style,
    '--pt-display-transform': t.fonts.display.transform,
    '--pt-display-spacing': t.fonts.display.spacing,
    '--pt-label-font': fontStack(t.fonts.label),
    '--pt-label-weight': String(t.fonts.label.weight),
    '--pt-label-style': t.fonts.label.style,
    '--pt-label-transform': t.fonts.label.transform,
    '--pt-label-spacing': t.fonts.label.spacing,
    '--pt-radius': `${t.shape.radius}px`,
    '--pt-border': `${t.shape.borderWidth}px`,
    '--pt-shadow': shadow(t),
  }
  const b = t.styles.header === 'banner' ? t.styles.banner : undefined
  if (b) {
    v['--pt-banner'] = `url("${b.src}")`
    v['--pt-banner-h'] = `${b.height}px`
    v['--pt-banner-repeat'] = b.repeat ? 'repeat-x' : 'no-repeat'
    v['--pt-banner-pos'] = `${b.position} center`
  }
  return v
}

/** Data attributes that pick the style variants (`[data-pt-tile='rule'] .pth-stat` …). */
export const themeAttrs = ({ theme: t }: ResolvedTheme) => ({
  'data-pt': t.id,
  'data-pt-mode': t.mode,
  'data-pt-header': t.styles.header,
  'data-pt-frame': t.styles.avatarFrame,
  'data-pt-tile': t.styles.statTile,
  'data-pt-section': t.styles.sectionTitle,
})
