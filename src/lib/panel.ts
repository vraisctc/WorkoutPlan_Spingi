// Panel transitions, like a native navigation stack. Going deeper, the new screen slides in from
// the right over the old one; going back, it slides away to the right and uncovers the one below.
// Uses the View Transitions API (Safari 18+, Chrome): the browser snapshots the old screen, the
// update navigates, and `App` tells us when the new screen is in the DOM (`panelCommitted`).
// Without it, or with Reduce Motion, the CSS slides of `back.ts` are used.
import { useNavigate, type To } from 'react-router-dom'
import { cameBack, goBack, markForward } from './back'

type Dir = 'forward' | 'back'

let pending: (() => void) | null = null

/**
 * Is a panel slide running? A screen mounted during one must not play its own entrance: the slide
 * is its entrance, and a CSS animation held back until the slide ends would replay then (a flicker).
 */
export const inPanel = () => !!document.documentElement.dataset.panel

/**
 * The entrance class for a screen that just mounted: none during a panel slide, none after a
 * history pop that isn't ours (the iPhone back swipe already animated it; a fade on top flickers),
 * else the given one.
 */
export function enterClass(navType: string, fallback: string) {
  if (inPanel()) return ''
  if (navType === 'POP' && !cameBack()) return ''
  return fallback
}

/** Called by `App` in a layout effect whenever the location changes. */
export function panelCommitted() {
  pending?.()
  pending = null
}

const canPanel = () => typeof document.startViewTransition === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches

function run(dir: Dir, go: () => void) {
  const root = document.documentElement
  root.dataset.panel = dir
  const vt = document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        pending = resolve
        go()
        // Same URL (nothing re-renders) or a slow screen: don't hold the old picture for long.
        setTimeout(resolve, 600)
      }),
  )
  vt.finished.finally(() => {
    if (root.dataset.panel === dir) delete root.dataset.panel
  })
}

export function usePanelNav() {
  const navigate = useNavigate()
  /** Go one level deeper (a card's editor, the player, an exercise, a list of people…). */
  const forward = (to: To, opts?: { replace?: boolean }) => {
    if (canPanel()) run('forward', () => navigate(to, opts))
    else {
      markForward()
      navigate(to, opts)
    }
  }
  /**
   * Go back: to `to`, or one step back in history (Home if there is none). `el` is the screen to
   * slide out when the browser has no View Transitions.
   */
  const back = (to?: To, el?: HTMLElement | null, opts?: { replace?: boolean }) => {
    const go = () => (to != null ? navigate(to, opts) : history.length > 1 ? navigate(-1) : navigate('/'))
    if (canPanel()) run('back', go)
    else goBack(el ?? null, go)
  }
  return { forward, back }
}
