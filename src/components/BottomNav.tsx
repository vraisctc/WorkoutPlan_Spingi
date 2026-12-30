import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useScrollingDown } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { cx } from '../lib/util'

// One stroke weight, one size: navigation is the one place icons earn their keep.
const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
)
const ICONS: Record<string, ReactNode> = {
  today: (
    <Icon>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </Icon>
  ),
  workouts: (
    <Icon>
      <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />
    </Icon>
  ),
  library: (
    <Icon>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </Icon>
  ),
  profile: (
    <Icon>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20c.9-3.6 3.9-5.6 7.5-5.6s6.6 2 7.5 5.6" />
    </Icon>
  ),
}

const TABS = [
  { to: '/', key: 'today', match: (p: string) => p === '/' },
  { to: '/workouts', key: 'workouts', match: (p: string) => p.startsWith('/workouts') },
  { to: '/library', key: 'library', match: (p: string) => p.startsWith('/library') || p.startsWith('/exercise') },
  { to: '/profile', key: 'profile', match: (p: string) => p.startsWith('/profile') },
] as const

/**
 * Floating glass pill. A liquid glass bubble sits under the active tab: pressing a tab pulls it
 * there at once, it stretches while it travels, springs into place and catches a highlight.
 */
export function BottomNav() {
  const t = useT()
  const hidden = useScrollingDown()
  const { pathname } = useLocation()
  const active = TABS.findIndex((x) => x.match(pathname))
  const [pressed, setPressed] = useState<number | null>(null)
  const target = pressed ?? active
  const [moving, setMoving] = useState(0)
  const last = useRef(target)

  // Replay the stretch every time the bubble changes tab.
  useEffect(() => {
    if (target < 0 || last.current === target) return
    if (last.current >= 0) setMoving((m) => m + 1)
    last.current = target
  }, [target])
  useEffect(() => setPressed(null), [pathname])

  return (
    <nav
      aria-label={t('nav.main')}
      className={cx('fixed inset-x-0 bottom-0 z-30 px-4 transition-transform duration-300 ease-out', hidden && 'translate-y-[calc(100%+12px)]')}
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
    >
      <ul className="glass-strong relative mx-auto flex h-[var(--nav-h)] max-w-md items-stretch rounded-full p-1.5" onPointerLeave={() => setPressed(null)}>
        <li
          aria-hidden
          className={cx('nav-bubble', target < 0 && 'opacity-0')}
          style={{ width: `calc((100% - 12px) / ${TABS.length})`, transform: `translateX(${Math.max(target, 0) * 100}%)` }}
        >
          <span key={moving} className={cx('nav-bubble-body', moving > 0 && 'is-moving', pressed != null && 'is-pressed')} />
        </li>
        {TABS.map((tab, i) => {
          const on = i === target
          return (
            <li key={tab.to} className="relative z-10 flex-1">
              <NavLink
                to={tab.to}
                onPointerDown={() => setPressed(i)}
                onPointerUp={() => setPressed(null)}
                onPointerCancel={() => setPressed(null)}
                aria-current={i === active ? 'page' : undefined}
                className={cx(
                  'flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold transition-colors duration-200 select-none',
                  on ? 'text-chalk' : 'text-faint',
                )}
              >
                <span className={cx('transition-transform duration-300', on && 'scale-110 [&_svg]:[stroke:url(#brand-stroke)]')}>{ICONS[tab.key]}</span>
                {t(`nav.${tab.key}`)}
              </NavLink>
            </li>
          )
        })}
      </ul>
      {/* Gradient used by the active tab's icon stroke. */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <linearGradient id="brand-stroke" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff3b4e" />
            <stop offset="0.5" stopColor="#b23cff" />
            <stop offset="1" stopColor="#3d6bff" />
          </linearGradient>
        </defs>
      </svg>
    </nav>
  )
}
