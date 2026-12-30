import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useScrollingDown } from '../lib/hooks'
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
  friends: (
    <Icon>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.5 19c.6-3 2.9-4.8 5.5-4.8s4.9 1.8 5.5 4.8" />
      <circle cx="17" cy="8" r="2.4" />
      <path d="M16.5 13.4c2.1.2 3.7 1.7 4.1 4.1" />
    </Icon>
  ),
  you: (
    <Icon>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20c.9-3.6 3.9-5.6 7.5-5.6s6.6 2 7.5 5.6" />
    </Icon>
  ),
}

export function BottomNav() {
  const { cloud } = useAuth()
  const hidden = useScrollingDown()
  const tabs = [
    { to: '/', label: 'Today', icon: 'today', end: true },
    { to: '/workouts', label: 'Workouts', icon: 'workouts' },
    { to: '/library', label: 'Library', icon: 'library' },
    ...(cloud ? [{ to: '/friends', label: 'Friends', icon: 'friends' }] : []),
    { to: '/settings', label: 'You', icon: 'you' },
  ]
  return (
    <nav
      aria-label="Main"
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 px-4 transition-transform duration-300 ease-out',
        hidden && 'translate-y-[calc(100%+12px)]',
      )}
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
    >
      <ul className="glass-strong mx-auto flex h-[var(--nav-h)] max-w-md items-stretch rounded-full p-1.5">
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cx(
                  'flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold transition-colors duration-150',
                  isActive ? 'bg-white/10 text-chalk' : 'text-faint active:text-dim',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={isActive ? 'text-[var(--color-red)] [&_svg]:[stroke:url(#brand-stroke)]' : ''}>{ICONS[t.icon]}</span>
                  {t.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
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
