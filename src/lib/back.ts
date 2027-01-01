// CSS fallback for panel transitions (see panel.ts), for browsers without View Transitions.
// Back: the current screen slides off to the right, then navigates; the screen it lands on reads
// the flag and slides in from the left (`page-back-in`). Forward: the new screen slides in from the
// right (`page-fwd-in`).

let backAt = 0
let fwdAt = 0

/** Whether the screen mounting now was reached with a back button (within the last second). */
export const cameBack = () => Date.now() - backAt < 1000
/** Whether the screen mounting now was reached by going deeper (within the last second). */
export const cameForward = () => Date.now() - fwdAt < 1000
export const markForward = () => void (fwdAt = Date.now())

const OUT_MS = 150 // .page-out in index.css

/** Animate `el` out, then run `go` (the navigation). */
export function goBack(el: HTMLElement | null, go: () => void) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    backAt = Date.now()
    go()
    return
  }
  el.classList.add('page-out')
  setTimeout(() => {
    backAt = Date.now()
    go()
  }, OUT_MS)
}
