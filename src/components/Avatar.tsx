import { useState } from 'react'
import { cx } from '../lib/util'

/**
 * Round profile picture; falls back to initials on a quiet tonal disc (no per-person colours).
 * `themed`: inside a profile theme, the initials take the theme's fonts and colours.
 */
export function Avatar({ name, url, size = 40, className, themed }: { name: string; url?: string | null; size?: number; className?: string; themed?: boolean }) {
  const [broken, setBroken] = useState(false)
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('') || '?'
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) }
  if (url && !broken)
    return <img src={url} alt="" width={size} height={size} style={style} onError={() => setBroken(true)} className={cx('shrink-0 rounded-full object-cover', className)} />
  return (
    <span
      style={style}
      aria-hidden
      className={cx(
        themed
          ? 'pth-display pth-avatar-initials flex shrink-0 items-center justify-center rounded-full not-italic'
          : 'display flex shrink-0 items-center justify-center rounded-full bg-white/12 text-chalk not-italic',
        className,
      )}
    >
      {initials}
    </span>
  )
}
