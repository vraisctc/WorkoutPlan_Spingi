import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { assetsReady, loadThemeAssets } from '../profile-themes/assets'
import { DEFAULT_THEME, loadTheme, loadedTheme, resolve, themeAttrs, themeVars } from '../profile-themes/registry'
import type { ProfileTheme, ResolvedTheme } from '../profile-themes/types'
import { cx } from '../lib/util'

/** Longest wait for a theme's fonts and texture before showing the screen with the fallbacks. */
const MAX_WAIT_MS = 1500

const Ctx = createContext<ResolvedTheme | null>(null)

/** The theme of the nearest provider (null outside Profile, History and /u/:id). */
export const useProfileTheme = () => useContext(Ctx)

/** A loaded theme with its assets ready, or null while it loads. */
function useReadyTheme(id: string | null | undefined): ProfileTheme | null {
  const key = id || DEFAULT_THEME
  const now = () => {
    const t = loadedTheme(key)
    return t && assetsReady(t) ? t : null
  }
  const [shown, setShown] = useState<ProfileTheme | null>(now)
  useEffect(() => {
    const t = now()
    if (t) return setShown(t)
    let live = true
    void loadTheme(key).then((theme) => {
      const show = () => live && setShown(theme)
      const timer = setTimeout(show, MAX_WAIT_MS)
      void loadThemeAssets(theme).then(() => {
        clearTimeout(timer)
        show()
      })
    })
    return () => {
      live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return shown
}

/**
 * Profile theme for a subtree: writes the theme as --pt-* custom properties on a wrapper, draws the
 * themed background behind the page, and keeps the content hidden until the theme's fonts and
 * texture are in (switching themes keeps showing the previous one until the new one is ready).
 * Used only around Profile, History and /u/:id (and the previews in Customise profile).
 *
 * It sets no text colour: base parts inside (top bar, sheets, error notes) stay base SPINGI.
 * Providers must not nest (style variants match through ancestors): render a sheet with theme
 * previews outside the screen's provider.
 * Themed content opts in with the `.pth-*` classes.
 */
export function ProfileThemeProvider({
  themeId,
  accentId,
  children,
  preview,
  className,
}: {
  themeId: string | null | undefined
  accentId?: string | null
  children: ReactNode
  /** A small inline preview: background on the wrapper instead of behind the whole screen. */
  preview?: boolean
  className?: string
}) {
  const theme = useReadyTheme(themeId)
  if (!theme) return <div className={cx('invisible', className)}>{children}</div>
  const r = resolve(theme, accentId)
  const plain = theme.id === DEFAULT_THEME
  return (
    <Ctx.Provider value={r}>
      <div {...themeAttrs(r)} className={cx(preview && 'pth-preview', className)} style={themeVars(r) as CSSProperties}>
        {/* Clean Minimal keeps the app's own background (ink + brand glows). */}
        {!plain && !preview && <div aria-hidden className="pth-bg" />}
        {children}
      </div>
    </Ctx.Provider>
  )
}
