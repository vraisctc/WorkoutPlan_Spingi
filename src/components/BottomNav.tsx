import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { cx } from '../lib/util'

export function BottomNav() {
  const { isCoach, cloud } = useAuth()
  const tabs = [
    { to: '/', label: 'Today', end: true },
    { to: '/programs', label: 'Programs' },
    { to: '/library', label: 'Library' },
    ...(isCoach && cloud ? [{ to: '/clients', label: 'Clients' }] : []),
    { to: '/settings', label: 'You' },
  ]
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 bg-ink/95 backdrop-blur" style={{ boxShadow: '0 -1px 0 #ffffff10' }}>
      <ul className="mx-auto flex max-w-xl">
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cx('relative block py-3 text-center text-[13px] font-medium', isActive ? 'text-chalk' : 'text-faint')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cx('absolute inset-x-1/4 top-0 h-0.5 rounded-full', isActive ? 'bg-accent' : 'bg-transparent')} />
                  {t.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
