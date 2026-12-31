// The back transition. A back button slides the current screen off to the right, then navigates;
// the screen it lands on reads the flag and slides in from the left (`page-back-in`).

let backAt = 0

/** Whether the screen mounting now was reached with a back button (within the last second). */
export const cameBack = () => Date.now() - backAt < 1000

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
