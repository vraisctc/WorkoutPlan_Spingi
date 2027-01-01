// WCAG AA for every profile theme and every accent option, measured on what is actually on screen:
// the texture's darkest and lightest tones (2nd / 98th percentile) under the readability overlay,
// then the cards over that. Body text 4.5:1; big numbers and UI (accents, rules, frames) 3:1;
// text on an accent 4.5:1. Also the base nav's dimmest label over each theme's bottom backing.
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { contrast, over, type RGBA } from './color'
import type { ProfileTheme } from './types'
import { themeErrors } from './validate'

const files = import.meta.glob<{ default: ProfileTheme }>('./themes/*.ts', { eager: true })
const themes = Object.values(files).map((m) => m.default)

const INK = '#07080c'
/** The app's own background under Clean Minimal: ink plus the brand glows (index.css body::before). */
const BASE_BG: RGBA[] = [over(INK, INK), over('rgba(61, 107, 255, 0.22)', INK), over('rgba(255, 59, 78, 0.18)', INK)]
/** BottomNav: `.glass-strong` with inactive tabs in `--color-faint`. */
const NAV_GLASS = 'rgba(22, 24, 32, 0.62)'
const NAV_LABEL = '#6c7282'
/** `[data-pt-mode='light'] > .pth-bg::after`, at its lightest point under the nav. */
const LIGHT_SCRIM = 'rgba(7, 8, 12, 0.88)'

/** The darkest and lightest tones of a texture (2nd and 98th luminance percentile). */
async function textureExtremes(src: string): Promise<RGBA[]> {
  const { data, info } = await sharp(readFileSync(`public${src}`)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const px: { l: number; c: RGBA }[] = []
  for (let i = 0; i < data.length; i += info.channels * 7) {
    const c: RGBA = [data[i], data[i + 1], data[i + 2], 1]
    px.push({ l: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], c })
  }
  px.sort((a, b) => a.l - b.l)
  return [px[Math.floor(px.length * 0.02)].c, px[Math.floor(px.length * 0.98)].c]
}

async function backgrounds(t: ProfileTheme): Promise<RGBA[]> {
  if (t.id === 'clean') return BASE_BG
  const under = t.background.texture ? await textureExtremes(t.background.texture.src) : [over(t.background.color, INK)]
  return under.map((c) => over(t.background.overlay, c))
}

const worst = (fg: string | RGBA, bgs: RGBA[]) => Math.min(...bgs.map((b) => contrast(fg, b)))

describe.each(themes.map((t) => [t.id, t] as const))('%s', (_id, t) => {
  it('is a valid theme file', () => expect(themeErrors(t, t.id)).toEqual([]))

  it('text and dim text reach 4.5:1 on the background, cards and buttons', async () => {
    const bgs = await backgrounds(t)
    const cards = bgs.map((b) => over(t.colors.surface, b))
    const buttons = bgs.map((b) => over(t.colors.button, b))
    for (const [name, fg] of [['text', t.colors.text], ['textDim', t.colors.textDim]] as const) {
      expect(worst(fg, bgs), `${name} on background`).toBeGreaterThanOrEqual(4.5)
      expect(worst(fg, cards), `${name} on cards`).toBeGreaterThanOrEqual(4.5)
    }
    expect(worst(t.colors.text, buttons), 'text on buttons').toBeGreaterThanOrEqual(4.5)
  })

  it('big numbers reach 3:1 (large text) on tiles and background', async () => {
    const bgs = await backgrounds(t)
    const tiles = [...bgs, ...bgs.map((b) => over(t.colors.surface, b))]
    const numbers = t.colors.highlightFollowsAccent ? t.accents.map((a) => a.value) : [t.colors.highlight]
    for (const n of numbers) expect(worst(n, tiles), `highlight ${n}`).toBeGreaterThanOrEqual(3)
  })

  it.each(t.accents.map((a) => [a.id, a] as const))('accent %s: 3:1 as UI, 4.5:1 for text on it', async (_a, a) => {
    const bgs = await backgrounds(t)
    const surfaces = [...bgs, ...bgs.map((b) => over(t.colors.surface, b))]
    expect(worst(a.value, surfaces), 'accent against background and cards').toBeGreaterThanOrEqual(3)
    for (const fill of [a.value, ...(a.stops ?? [])]) expect(contrast(a.onAccent, fill), `onAccent on ${fill}`).toBeGreaterThanOrEqual(4.5)
  })

  it('the base nav stays readable over it (3:1 for its dimmest label)', async () => {
    const bgs = await backgrounds(t)
    const behind = t.mode === 'light' ? bgs.map((b) => over(LIGHT_SCRIM, b)) : bgs
    expect(worst(NAV_LABEL, behind.map((b) => over(NAV_GLASS, b)))).toBeGreaterThanOrEqual(3)
  })
})

it('light themes never put pale text on their light background', async () => {
  for (const t of themes.filter((x) => x.mode === 'light')) {
    const bgs = await backgrounds(t)
    // Pale pink on pink fails 4.5:1 by construction; make the rule explicit for every text colour.
    for (const fg of [t.colors.text, t.colors.textDim, t.colors.highlight]) expect(worst(fg, bgs)).toBeGreaterThanOrEqual(4.5)
  }
})
