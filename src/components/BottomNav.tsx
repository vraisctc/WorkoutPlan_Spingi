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

type Lens = { x: number; v: number; target: number; drag: boolean; moved: boolean; slid: boolean; downX: number; px: number; raf: number; last: number }

/** Beyond this many pixels a press is a slide along the bar, not a tap. */
const SLIDE = 10

/**
 * Floating glass pill with a liquid glass lens, driven by a spring (after "Liquid glass" by me20.studio).
 * - A tap opens the tab. It goes through the link's click, so the iPhone haptic switch laid over the
 *   tab (lib/haptics) passes it on like any other button.
 * - Press and slide along the bar: the lens follows the finger with a soft glow under it; lifting the
 *   finger opens the tab under it.
 * - The lens stretches with its speed and settles with a little wobble, the same on short and long moves.
 * - The spring runs in fixed 60 Hz steps, so it feels the same on 60 and 120 Hz screens, and stops when
 *   still. Only the lens moves (transform): the blurred bar itself is never redrawn while it runs.
 */
export function BottomNav() {
  const t = useT()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const hidden = useScrollingDown(pathname)
  const active = TABS.findIndex((x) => x.match(pathname))
  const [sel, setSel] = useState(active)
  const selRef = useRef(sel)
  selRef.current = sel
  useEffect(() => setSel(active), [active])

  /** Open tab `i`. The tab you're on: back to the top, then (tapped again at the top) to its first screen, filters cleared. */
  const open = (i: number) => {
    window.clearTimeout(tapWait.current)
    // A second tap while the tab is still opening is part of the same tap.
    const now = performance.now()
    if (lastOpen.current.i === i && now - lastOpen.current.at < 350) return
    lastOpen.current = { i, at: now }
    haptic('tap')
    setSel(i)
    const to = TABS[i].to
    // The address bar, not the last render: a heavy screen may still be rendering after the previous tap.
    const { pathname, search } = window.location
    if (!TABS[i].match(pathname)) return navigate(to)
    const atRoot = pathname === to && !search
    if (atRoot && window.scrollY > 4) return window.scrollTo({ top: 0, behavior: 'smooth' })
    if (!atRoot) navigate(to, { replace: true })
    window.dispatchEvent(new CustomEvent(TAB_ROOT, { detail: to }))
    requestAnimationFrame(() => window.scrollTo({ top: 0 }))
  }

  const track = useRef<HTMLUListElement>(null)
  const lens = useRef<HTMLLIElement>(null)
  const items = useRef<(HTMLLIElement | null)[]>([])
  const tapWait = useRef(0)
  const lastOpen = useRef({ i: -1, at: 0 })
  const st = useRef<Lens>({ x: NaN, v: 0, target: 0, drag: false, moved: false, slid: false, downX: 0, px: 0, raf: 0, last: 0 })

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
    el.style.transform = `translate3d(${s.x - el.offsetWidth / 2}px, 0, 0) scale(${1 + k}, ${1 - k * 0.35})`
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
    }
    const still = !s.drag && Math.abs(s.v) < 0.05 && Math.abs(s.target - s.x) < 0.3
    if (still) Object.assign(s, { x: s.target, v: 0, raf: 0 })
    draw()
    if (!still) s.raf = requestAnimationFrame(tick)
  }
  const kick = () => {
    const s = st.current
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(s, { x: s.target, v: 0 })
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
      if (selRef.current < 0 || s.drag) return
      s.x = s.target = centre(selRef.current)
      draw()
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(st.current.raf)
      window.clearTimeout(tapWait.current)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const follow = (e: PointerEvent<HTMLUListElement>) => {
    const el = track.current!
    const r = el.getBoundingClientRect()
    const s = st.current
    s.px = e.clientX - r.left
    s.target = Math.max(centre(0), Math.min(centre(TABS.length - 1), s.px))
    el.style.setProperty('--mx', `${s.px}px`)
    el.style.setProperty('--my', `${e.clientY - r.top}px`)
    el.style.setProperty('--glow', '1')
    kick()
  }
  const settle = (to: number) => {
    const s = st.current
    s.drag = false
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
        // No pointer capture: a touch stays with the tab it started on anyway, and the click must reach the link.
        onPointerDown={(e) => {
          if (e.button !== 0) return
          Object.assign(st.current, { drag: true, moved: false, slid: false, downX: e.clientX })
          follow(e)
        }}
        onPointerMove={(e) => {
          const s = st.current
          if (!s.drag) return
          if (Math.abs(e.clientX - s.downX) > SLIDE) s.moved = true
          follow(e)
        }}
        onPointerUp={() => {
          const s = st.current
          if (!s.drag) return
          const i = nearest(s.px)
          settle(i)
          if (s.moved) {
            // A slide: open the tab under the finger. The browser may still send this touch's click; it's ignored.
            s.slid = true
            open(i)
          } else {
            // A tap: the link's click opens it. If no click comes (the system took the touch), go back.
            window.clearTimeout(tapWait.current)
            tapWait.current = window.setTimeout(() => settle(selRef.current), 450)
          }
        }}
        onPointerCancel={() => st.current.drag && settle(selRef.current)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && st.current.drag && settle(selRef.current)}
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
                // Taps, the haptic switch passing a tap on, and the keyboard all arrive here.
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return
                  e.preventDefault()
                  if (st.current.slid) st.current.slid = false
                  else open(i)
                }}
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
