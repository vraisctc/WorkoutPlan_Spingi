import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { haptic } from '../lib/haptics'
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

/** Fired when the current tab is tapped again; `App` remounts the screen so its state resets. */
export const TAB_ROOT = 'spingi:tab-root'

const TABS = [
  { to: '/', key: 'today', match: (p: string) => p === '/' },
  { to: '/workouts', key: 'workouts', match: (p: string) => p.startsWith('/workouts') },
  { to: '/library', key: 'library', match: (p: string) => p.startsWith('/library') || p.startsWith('/exercise') },
  // Someone's profile (/u/:id) is reached from your Following / Followers lists.
  { to: '/profile', key: 'profile', match: (p: string) => p.startsWith('/profile') || p.startsWith('/u/') },
] as const

type Lens = { x: number; v: number; target: number; drag: boolean; px: number; tilt: number; tiltTo: number; raf: number; last: number }

/**
 * Floating glass pill with a liquid glass lens, driven by a spring (after "Liquid glass" by me20.studio).
 * - Press and drag along the bar: the lens follows the finger, the bar tilts slightly towards it and
 *   a soft glow sits under the finger. Lifting the finger picks the nearest tab and opens it.
 * - The lens stretches with its speed and settles with a little wobble, the same on short and long moves.
 * - The spring runs in fixed 60 Hz steps, so it feels the same on 60 and 120 Hz screens, and stops when still.
 */
export function BottomNav() {
  const t = useT()
  const hidden = useScrollingDown()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const active = TABS.findIndex((x) => x.match(pathname))
  // Tapping the tab you're on: back to the top of that section's first screen, filters cleared.
  const toRoot = (i: number) => {
    const to = TABS[i].to
    haptic('tap')
    if (pathname !== to || search) navigate(to, { replace: true })
    window.dispatchEvent(new CustomEvent(TAB_ROOT, { detail: to }))
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  }
  const [sel, setSel] = useState(active)
  useEffect(() => setSel(active), [active])

  const track = useRef<HTMLUListElement>(null)
  const lens = useRef<HTMLLIElement>(null)
  const items = useRef<(HTMLLIElement | null)[]>([])
  const st = useRef<Lens>({ x: NaN, v: 0, target: 0, drag: false, px: 0, tilt: 0, tiltTo: 0, raf: 0, last: 0 })

  const centre = (i: number) => {
    const el = items.current[i]
    return el ? el.offsetLeft + el.offsetWidth / 2 : 0
  }
  const nearest = (px: number) => TABS.reduce((best, _, j) => (Math.abs(centre(j) - px) < Math.abs(centre(best) - px) ? j : best), 0)

  const draw = () => {
    const s = st.current
    const el = lens.current
    if (!el) return
    const k = Math.min(0.45, Math.abs(s.v) / 40)
    el.style.transform = `translateX(${s.x - el.offsetWidth / 2}px) scale(${1 + k}, ${1 - k * 0.35})`
    if (track.current) track.current.style.transform = Math.abs(s.tilt) > 0.01 ? `perspective(700px) rotateY(${s.tilt}deg)` : ''
  }
  const tick = (now: number) => {
    const s = st.current
    let steps = Math.min(4, Math.max(1, Math.round((now - s.last) / (1000 / 60))))
    s.last = now
    const k = s.drag ? 0.16 : 0.12
    const damp = s.drag ? 0.72 : 0.68
    while (steps--) {
      s.v = (s.v + (s.target - s.x) * k) * damp
      s.x += s.v
      s.tilt += (s.tiltTo - s.tilt) * 0.12
    }
    const still = !s.drag && Math.abs(s.v) < 0.05 && Math.abs(s.target - s.x) < 0.3 && Math.abs(s.tilt) < 0.02
    if (still) Object.assign(s, { x: s.target, v: 0, tilt: 0, raf: 0 })
    draw()
    if (!still) s.raf = requestAnimationFrame(tick)
  }
  const kick = () => {
    const s = st.current
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(s, { x: s.target, v: 0, tilt: 0, tiltTo: 0 })
      return draw()
    }
    if (s.raf) return
    s.last = performance.now()
    s.raf = requestAnimationFrame(tick)
  }

  // Follow the selected tab; place the lens without animating on first paint and on resize.
  useLayoutEffect(() => {
    const s = st.current
    if (sel < 0) return
    s.target = centre(sel)
    if (Number.isNaN(s.x)) {
      s.x = s.target
      draw()
    } else kick()
  }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = track.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const s = st.current
      if (sel < 0 || s.drag) return
      s.x = s.target = centre(sel)
      draw()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(st.current.raf), [])

  const follow = (e: PointerEvent<HTMLUListElement>) => {
    const el = track.current!
    const r = el.getBoundingClientRect()
    const s = st.current
    s.px = e.clientX - r.left
    s.target = Math.max(centre(0), Math.min(centre(TABS.length - 1), s.px))
    s.tiltTo = (s.px / r.width - 0.5) * 8
    el.style.setProperty('--mx', `${s.px}px`)
    el.style.setProperty('--my', `${e.clientY - r.top}px`)
    el.style.setProperty('--glow', '1')
    kick()
  }
  const settle = (to: number) => {
    const s = st.current
    s.drag = false
    s.tiltTo = 0
    s.target = centre(to)
    track.current?.style.setProperty('--glow', '0')
    kick()
  }

  return (
    <nav
      aria-label={t('nav.main')}
      className={cx('bottom-nav fixed inset-x-0 bottom-0 z-30 px-4 transition-transform duration-300 ease-out', hidden && 'translate-y-[calc(100%+12px)]')}
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
    >
      <ul
        ref={track}
        className="nav-track glass-strong relative mx-auto flex h-[var(--nav-h)] max-w-md items-stretch rounded-full p-1.5"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch {
            // The pointer is already gone (e.g. a very quick tap); following it is optional.
          }
          st.current.drag = true
          follow(e)
        }}
        onPointerMove={(e) => st.current.drag && follow(e)}
        onPointerUp={() => {
          if (!st.current.drag) return
          const i = nearest(st.current.px)
          settle(i)
          setSel(i)
          if (i !== active) {
            haptic('tap')
            navigate(TABS[i].to)
          } else toRoot(i)
        }}
        onPointerCancel={() => st.current.drag && settle(sel)}
      >
        <li ref={lens} aria-hidden className={cx('nav-bubble', sel < 0 && 'opacity-0')} style={{ width: `calc((100% - 12px) / ${TABS.length})` }}>
          <span className="nav-bubble-body" />
        </li>
        {TABS.map((tab, i) => {
          const on = i === sel
          return (
            <li key={tab.to} ref={(el) => void (items.current[i] = el)} className="relative z-10 flex-1">
              <NavLink
                to={tab.to}
                // Taps are handled on the bar (pointer up); keyboard activation (detail 0) still follows the link.
                onClick={(e) => e.detail > 0 && e.preventDefault()}
                aria-current={i === active ? 'page' : undefined}
                draggable={false}
                className={cx(
                  'flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold transition-colors duration-200 select-none',
                  on ? 'text-chalk' : 'text-faint',
                )}
              >
                <span className={cx('nav-icon', on && 'is-on [&_svg]:[stroke:url(#brand-stroke)]')}>{ICONS[tab.key]}</span>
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
