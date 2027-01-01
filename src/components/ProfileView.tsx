// The themed pieces of a profile, shared by Profile, /u/:id and the Customise previews.
// They read the theme through the `.pth-*` classes (see ProfileTheme.tsx and index.css).
import type { ReactNode } from 'react'
import { en, type Key } from '../i18n/en'
import type { T } from '../lib/i18n'
import { storedTheme } from '../lib/repo'
import type { Profile } from '../lib/types'
import { cx } from '../lib/util'
import { Avatar } from './Avatar'
import { PanelLink } from './PanelLink'
import { useProfileTheme } from './ProfileTheme'

/** `theme.<id>` / `accent.<id>` in the dictionaries, or the id itself for a theme without one. */
export const themeText = (t: T, key: string) => (key in en ? t(key as Key) : key.slice(key.indexOf('.') + 1))

/** My theme: from my profile, or what this device last knew while it loads. */
export function myTheme(profile: Profile | null): { theme: string | null; accent: string | null } {
  if (profile && profile.theme !== undefined) return { theme: profile.theme ?? null, accent: profile.themeAccent ?? null }
  return storedTheme()
}

/** The theme's decorative strip above the header (themes with header style "banner"). */
export function ThemeBanner() {
  const r = useProfileTheme()
  if (r?.theme.styles.header !== 'banner') return null
  return <div aria-hidden className="pth-banner" />
}

/** Photo in the theme's frame, with an optional corner badge. */
export function FramedAvatar({ name, url, size, dim, badge }: { name: string; url?: string | null; size: number; dim?: boolean; badge?: ReactNode }) {
  return (
    <span className="pth-avatar relative block shrink-0 rounded-full">
      <Avatar name={name} url={url} size={size} themed className={dim ? 'opacity-50' : ''} />
      {badge}
    </span>
  )
}

/** Read-only header: photo, name and an optional line under it. */
export function ProfileHeaderView({ name, avatarUrl, sub }: { name: string; avatarUrl?: string | null; sub?: ReactNode }) {
  return (
    <>
      <ThemeBanner />
      <section className="pth-header flex items-center gap-4">
        <FramedAvatar name={name || '?'} url={avatarUrl} size={88} />
        <div className="min-w-0 flex-1">
          <h2 className="pth-display pth-text truncate text-[28px] leading-none">{name}</h2>
          {sub && <p className="pth-meta mt-1.5 truncate">{sub}</p>}
        </div>
      </section>
    </>
  )
}

/** Big number over a label; tappable when there is a list behind it. */
export function Stat({ label, value, to }: { label: string; value?: number | null; to?: string }) {
  const body = (
    <>
      <dd className="pth-display pth-number text-[34px] leading-none">{value ?? '–'}</dd>
      <dt className="pth-label mt-1.5 max-w-full truncate">{label}</dt>
    </>
  )
  const cls = 'pth-stat flex h-[84px] flex-col justify-center px-3'
  return to ? (
    <PanelLink to={to} className={`${cls} active:opacity-75`}>
      {body}
    </PanelLink>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function StatTiles({
  t,
  stats,
  links,
  className,
}: {
  t: T
  stats?: { following?: number | null; followers?: number | null; workoutsDone?: number | null }
  links?: { following?: string; followers?: string; workoutsDone?: string }
  className?: string
}) {
  return (
    <dl className={cx('grid grid-cols-3 gap-2', className)}>
      <Stat label={t('profile.following')} value={stats?.following} to={links?.following} />
      <Stat label={t('profile.followers')} value={stats?.followers} to={links?.followers} />
      <Stat label={t('profile.workoutsDone')} value={stats?.workoutsDone} to={links?.workoutsDone} />
    </dl>
  )
}
