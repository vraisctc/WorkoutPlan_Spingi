import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { DEFAULT_THEME, loadTheme, pickAccent, resolve, THEME_IDS, themeVars } from './registry'
import type { ProfileTheme } from './types'
import { parseTheme, themeErrors } from './validate'

const files = import.meta.glob<{ default: ProfileTheme }>('./themes/*.ts', { eager: true })
const themes = Object.values(files).map((m) => m.default)
const iron = themes.find((t) => t.id === 'iron')!

describe('theme files', () => {
  it('ship Clean Minimal first, then the others', () => {
    expect(THEME_IDS[0]).toBe(DEFAULT_THEME)
    expect([...THEME_IDS].sort()).toEqual(themes.map((t) => t.id).sort())
  })

  it.each(themes.map((t) => [t.id, t] as const))('%s: valid, assets present, textures ≤ 150 KB', (id, t) => {
    expect(themeErrors(t, id)).toEqual([])
    const assets = [...t.fonts.display.files, ...t.fonts.label.files].map((f) => f.url)
    if (t.background.texture) {
      assets.push(t.background.texture.src)
      expect(statSync(`public${t.background.texture.src}`).size).toBeLessThanOrEqual(150 * 1024)
      expect(t.background.texture.src.endsWith('.webp')).toBe(true)
    }
    if (t.styles.banner) assets.push(t.styles.banner.src)
    for (const a of assets) expect(existsSync(`public${a}`), a).toBe(true)
  })

  it.each(themes.map((t) => [t.id, t] as const))('%s: has a name and accent names in the dictionary', (id, t) => {
    expect(en).toHaveProperty(`theme.${id}`)
    for (const a of t.accents) expect(en).toHaveProperty(`accent.${a.id}`)
  })

  it('every theme id is allowed by the database (008_profile_theme.sql)', () => {
    const sql = readFileSync('supabase/migrations/008_profile_theme.sql', 'utf8')
    for (const id of THEME_IDS) expect(sql, id).toContain(`'${id}'`)
  })

  it('Clean Minimal loads no files', () => {
    const clean = themes.find((t) => t.id === 'clean')!
    expect(clean.background.texture).toBeUndefined()
    expect([...clean.fonts.display.files, ...clean.fonts.label.files]).toEqual([])
  })
})

describe('validation and fallbacks', () => {
  const broken = (change: (t: Record<string, any>) => void) => {
    const copy = structuredClone(iron) as unknown as Record<string, any>
    change(copy)
    return parseTheme(copy, 'iron')
  }

  it('rejects broken themes', () => {
    expect(parseTheme(null, 'iron')).toBeNull()
    expect(broken((t) => (t.id = 'other'))).toBeNull()
    expect(broken((t) => (t.colors.text = 'pink'))).toBeNull()
    expect(broken((t) => (t.mode = 'dim'))).toBeNull()
    expect(broken((t) => (t.accents = t.accents.slice(0, 3)))).toBeNull()
    expect(broken((t) => (t.accents[1].id = t.accents[0].id))).toBeNull()
    expect(broken((t) => (t.background.texture.src = 'https://example.com/x.webp'))).toBeNull()
    expect(broken((t) => (t.background.texture.src = '/themes/gymgirl/satin.webp'))).toBeNull()
    expect(broken((t) => (t.fonts.display.files[0].url = '/themes/iron/../../x.woff2'))).toBeNull()
    expect(broken((t) => delete t.styles.banner)).toBeNull()
    expect(broken((t) => (t.colors.accent = '#000000'))).toBeNull()
    expect(broken(() => {})).not.toBeNull()
  })

  it('unknown or missing theme ids fall back to Clean Minimal', async () => {
    expect((await loadTheme('nope')).id).toBe(DEFAULT_THEME)
    expect((await loadTheme(null)).id).toBe(DEFAULT_THEME)
    expect((await loadTheme('iron')).id).toBe('iron')
  })

  it('an unknown accent falls back to the theme default', () => {
    expect(pickAccent(iron, 'nope').id).toBe('yellow')
    expect(pickAccent(iron, null).id).toBe('yellow')
    expect(pickAccent(iron, 'red').id).toBe('red')
  })

  it('writes the accent into the CSS variables (and the numbers when they follow it)', () => {
    const v = themeVars(resolve(iron, 'orange'))
    expect(v['--pt-accent']).toBe('#ff7a1a')
    expect(v['--pt-highlight']).toBe('#ff7a1a')
    expect(v['--pt-texture']).toContain('/themes/iron/concrete.webp')
  })
})
