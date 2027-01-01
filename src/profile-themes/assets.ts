// Fonts and images of a theme, loaded only when the theme is used (never precached; the service
// worker keeps them after the first time, see vite.config.ts). A screen waits for them before it
// shows, so it never appears half-themed.
import { loadTheme } from './registry'
import type { ProfileTheme } from './types'

const themes = new Map<string, Promise<void>>()
const fonts = new Map<string, Promise<unknown>>()
const ready = new Set<string>()

function font(family: string, url: string, weight: number, style = 'normal') {
  let p = fonts.get(url)
  if (!p) {
    // FontFace wants the bare family name; the theme file writes it quoted for CSS.
    const face = new FontFace(family.replace(/['"]/g, ''), `url("${url}") format("woff2")`, { weight: String(weight), style, display: 'block' })
    p = face.load().then((f) => document.fonts.add(f))
    fonts.set(url, p)
  }
  return p
}

function image(src: string) {
  const img = new Image()
  img.src = src
  return img.decode()
}

/** Resolves once the theme's fonts and images are loaded (or failed: the fallbacks take over). */
export function loadThemeAssets(t: ProfileTheme): Promise<void> {
  let p = themes.get(t.id)
  if (!p) {
    const jobs: Promise<unknown>[] = []
    for (const spec of [t.fonts.display, t.fonts.label]) for (const f of spec.files) jobs.push(font(spec.family, f.url, f.weight, f.style))
    if (t.background.texture) jobs.push(image(t.background.texture.src))
    if (t.styles.header === 'banner' && t.styles.banner) jobs.push(image(t.styles.banner.src))
    p = Promise.allSettled(jobs).then(() => void ready.add(t.id))
    themes.set(t.id, p)
  }
  return p
}

/** True when the theme has nothing left to load. */
export const assetsReady = (t: ProfileTheme) =>
  ready.has(t.id) || (!t.background.texture && t.styles.header !== 'banner' && !t.fonts.display.files.length && !t.fonts.label.files.length)

/** Warm a theme up while the phone is idle (your own theme, so Profile opens at once). */
export function prefetchTheme(id: string | null | undefined) {
  if (!id || id === 'clean') return
  const run = () => void loadTheme(id).then(loadThemeAssets)
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 1500)
}
