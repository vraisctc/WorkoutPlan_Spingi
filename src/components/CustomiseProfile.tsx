import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { loadTheme, loadedTheme, pickAccent, THEME_IDS } from '../profile-themes/registry'
import type { ProfileTheme } from '../profile-themes/types'
import { haptic } from '../lib/haptics'
import { useI18n } from '../lib/i18n'
import { setProfileTheme } from '../lib/repo'
import type { Profile } from '../lib/types'
import { cx } from '../lib/util'
import { ErrorNote } from './Page'
import { ProfileThemeProvider } from './ProfileTheme'
import { ProfileHeaderView, StatTiles, themeText } from './ProfileView'
import { Sheet } from './Sheet'

type Stats = { following?: number; followers?: number; workoutsDone?: number }

/**
 * "Customise profile": a live preview of your real header and stats in every theme (tap one to use
 * it), then the accents of the theme in use. The sheet itself is base SPINGI, like every sheet.
 * Changes apply at once (optimistic) and are saved to your profile (cloud) or this device.
 */
export function CustomiseProfile({ open, onClose, profile, email, stats }: { open: boolean; onClose: () => void; profile: Profile; email?: string; stats?: Stats }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const current = profile.theme || 'clean'
  const apply = useMutation({
    mutationFn: ({ theme, accent }: { theme: string; accent: string | null }) => setProfileTheme(theme, accent),
    onMutate: ({ theme, accent }) => {
      const before = qc.getQueriesData<Profile | null>({ queryKey: ['profile'] })
      qc.setQueriesData<Profile | null>({ queryKey: ['profile'] }, (p) => (p ? { ...p, theme, themeAccent: accent } : p))
      return before
    },
    onError: (_e, _v, before) => before?.forEach(([key, data]) => qc.setQueryData(key, data)),
  })
  const pick = (theme: string, accent: string | null) => {
    haptic('tap')
    apply.mutate({ theme, accent })
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('customise.title')}>
      <p className="text-[15px] text-dim">{t('customise.intro')}</p>
      <ErrorNote error={apply.error} />
      <ul className="mt-4 flex flex-col gap-3">
        {THEME_IDS.map((id) => {
          const on = id === current
          return (
            <li key={id}>
              <button
                className={cx('tile block w-full p-2 text-left', on && 'is-selected')}
                aria-pressed={on}
                onClick={() => !on && pick(id, null)}
              >
                {/* Only rendered while the sheet is open: a theme's fonts and texture load when you look at it. */}
                {open && (
                  <ProfileThemeProvider themeId={id} preview className="pointer-events-none overflow-hidden rounded-[12px]">
                    <div inert aria-hidden className="pth-text px-4 pt-3 pb-4 [zoom:0.72]">
                      <ProfileHeaderView name={profile.displayName || t('profile.namePh')} avatarUrl={profile.avatarUrl} sub={email} />
                      <StatTiles t={t} stats={stats} className="mt-4" />
                    </div>
                  </ProfileThemeProvider>
                )}
                <span className="flex min-h-[44px] items-center justify-between px-2 pt-1">
                  <span className="font-semibold">{themeText(t, `theme.${id}`)}</span>
                  {on && <span className="label text-chalk">{t('customise.using')}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <Accents themeId={current} accentId={profile.themeAccent ?? null} onPick={(a) => pick(current, a)} />
    </Sheet>
  )
}

/** The accent swatches of the theme in use (44px targets), labelled by name. */
function Accents({ themeId, accentId, onPick }: { themeId: string; accentId: string | null; onPick: (id: string) => void }) {
  const { t } = useI18n()
  const [theme, setTheme] = useState<ProfileTheme | undefined>(() => loadedTheme(themeId))
  useEffect(() => {
    let live = true
    void loadTheme(themeId).then((x) => live && setTheme(x))
    return () => {
      live = false
    }
  }, [themeId])
  if (!theme) return null
  const selected = pickAccent(theme, accentId).id
  return (
    <>
      <h3 className="label mt-6 mb-2">{t('customise.accent')}</h3>
      <div role="radiogroup" aria-label={t('customise.accent')} className="flex flex-wrap gap-3">
        {theme.accents.map((a) => {
          const on = a.id === selected
          return (
            <button
              key={a.id}
              role="radio"
              aria-checked={on}
              aria-label={themeText(t, `accent.${a.id}`)}
              title={themeText(t, `accent.${a.id}`)}
              className="flex h-11 w-11 items-center justify-center rounded-full"
              onClick={() => !on && onPick(a.id)}
            >
              <span
                aria-hidden
                className="block h-9 w-9 rounded-full"
                style={{
                  background: a.stops ? `linear-gradient(120deg, ${a.stops.join(', ')})` : a.value,
                  boxShadow: on ? '0 0 0 2px var(--color-ink), 0 0 0 4px var(--color-chalk)' : 'inset 0 0 0 1px rgba(255,255,255,0.18)',
                }}
              />
            </button>
          )
        })}
      </div>
      <p className="meta mt-2">{themeText(t, `accent.${selected}`)}</p>
    </>
  )
}
