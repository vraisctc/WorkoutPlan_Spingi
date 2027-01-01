// Haptic feedback.
//
// iPhone: Safari has no vibration API. Toggling a native switch (<input type="checkbox" switch>)
// plays the system haptic, but since iOS 26.5 only when the finger itself taps the switch: a
// script clicking a hidden one no longer works. So when a finger goes down on a button or link,
// an invisible native switch is laid exactly over it (`installTapHaptics`). The tap lands on the
// switch (haptic), which then passes the click on to the button. If the tap turns into a scroll,
// the switch goes away and nothing happens. Older iOS (18–26.4) also gets the scripted tick.
//
// Android: navigator.vibrate.
// Profile → Settings → Haptics turns it all off (`setting:haptics`).

type Kind = 'tap' | 'success' | 'tick'

export const HAPTICS_KEY = 'haptics'

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const hapticsOn = () => {
  try {
    return localStorage.getItem('setting:' + HAPTICS_KEY) !== 'false'
  } catch {
    return true
  }
}

/** When the last tap went through the switch overlay (that tap already buzzed). */
let overlayAt = 0

/** Scripted tick for iOS before 26.5 (ignored by newer versions). */
function scriptedTick() {
  const label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.display = 'none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  label.appendChild(input)
  document.head.appendChild(label)
  label.click()
  label.remove()
}

export function haptic(kind: Kind = 'tap', force = false) {
  if (!force && !hapticsOn()) return
  try {
    if (isIOS()) {
      if (Date.now() - overlayAt < 600) return
      scriptedTick()
      if (kind === 'success') setTimeout(scriptedTick, 120)
    } else if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [14, 70, 14] : kind === 'tick' ? 6 : 10)
    }
  } catch {
    /* no haptics */
  }
}

/** What gets a tap haptic: buttons and links (not fields, not drag handles, not disabled). */
const TAPPABLE = 'button, a[href], [role="button"], [role="tab"], [role="switch"]'

/** Lay a native switch over whatever the finger presses. Call once at start-up (iPhone only). */
export function installTapHaptics() {
  if (typeof document === 'undefined' || !isIOS()) return
  const cover = document.createElement('label')
  cover.setAttribute('aria-hidden', 'true')
  cover.style.cssText = 'position:fixed;z-index:2147483647;display:none;opacity:0.011;overflow:hidden;-webkit-tap-highlight-color:transparent;margin:0;padding:0'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  input.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0.011'
  cover.appendChild(input)
  document.body.appendChild(cover)

  let target: HTMLElement | null = null
  let hideTimer = 0
  let downX = 0
  let downY = 0
  const hide = () => {
    window.clearTimeout(hideTimer)
    cover.style.display = 'none'
    target = null
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' || !e.isPrimary || !hapticsOn()) return
      const el = (e.target as Element | null)?.closest<HTMLElement>(TAPPABLE)
      if (!el || el.closest('[data-no-haptic]') || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) return
      target = el
      downX = e.clientX
      downY = e.clientY
      Object.assign(cover.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    },
    true,
  )
  // A scroll or a drag cancels the tap; a tap that doesn't reach the switch shouldn't leave it there
  // (it would catch the next tap on that spot).
  document.addEventListener('pointercancel', hide, true)
  document.addEventListener(
    'pointermove',
    (e) => {
      if (target && e.isPrimary && Math.hypot(e.clientX - downX, e.clientY - downY) > 10) hide()
    },
    { capture: true, passive: true },
  )
  document.addEventListener('pointerup', () => (hideTimer = window.setTimeout(hide, 450)), true)
  window.addEventListener('scroll', hide, { passive: true, capture: true })

  input.addEventListener('change', () => {
    const el = target
    hide()
    input.blur()
    if (!el) return
    overlayAt = Date.now()
    el.click()
  })
}
