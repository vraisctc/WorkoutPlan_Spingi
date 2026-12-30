import { useEffect, useState, type ReactNode } from 'react'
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
 * Floating glass pill. A liquid glass bubble sits under the active tab. Pressing a tab sends it
 * there at once and it stays there until the page changes (lifting the finger never pulls it back).
 * Its two edges move separately: the leading edge springs ahead, the trailing edge follows a beat
 * later, so the bubble stretches in proportion to the distance and settles in one continuous motion.
 */
export function BottomNav() {
  const t = useT()
  const hidden = useScrollingDown()
  const { pathname } = useLocation()
  const active = TABS.findIndex((x) => x.match(pathname))
  const [pending, setPending] = useState<number | null>(null)
  const [squeezed, setSqueezed] = useState(false)
  const target = pending ?? active
  useEffect(() => setPending(null), [pathname])

  // Direction of the last move, and a counter that replays the sheen (derived during render).
  const [last, setLast] = useState(target)
  const [move, setMove] = useState({ dir: 0, n: 0 })
  if (last !== target) {
    if (last >= 0 && target >= 0) setMove((m) => ({ dir: Math.sign(target - last), n: m.n + 1 }))
    setLast(target)
  }

  const n = TABS.length
  const at = Math.max(target, 0)
  const slot = `(100% - 12px) / ${n}`
  const lead = '340ms cubic-bezier(0.3, 1.35, 0.5, 1)'
  const trail = '460ms cubic-bezier(0.45, 0, 0.2, 1) 70ms'
  const release = () => setSqueezed(false)
  const cancel = () => (setSqueezed(false), setPending(null))

  return (
    <nav
      aria-label={t('nav.main')}
      className={cx('fixed inset-x-0 bottom-0 z-30 px-4 transition-transform duration-300 ease-out', hidden && 'translate-y-[calc(100%+12px)]')}
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
    >
      <ul className="glass-strong relative mx-auto flex h-[var(--nav-h)] max-w-md items-stretch rounded-full p-1.5" onPointerLeave={cancel}>
        <li
          aria-hidden
          className={cx('nav-bubble', target < 0 && 'opacity-0')}
          style={{
            left: `calc(6px + ${at} * ${slot})`,
            right: `calc(6px + ${n - 1 - at} * ${slot})`,
            transition: `left ${move.dir > 0 ? trail : lead}, right ${move.dir > 0 ? lead : trail}, opacity 200ms ease`,
          }}
        >
          <span key={move.n} className={cx('nav-bubble-body', move.n > 0 && 'is-moving', squeezed && 'is-pressed')} />
        </li>
        {TABS.map((tab, i) => {
          const on = i === target
          return (
            <li key={tab.to} className="relative z-10 flex-1">
              <NavLink
                to={tab.to}
                onPointerDown={() => (setPending(i), setSqueezed(true))}
                onPointerUp={release}
                onPointerCancel={cancel}
                onClick={() => i === active && setPending(null)}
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
