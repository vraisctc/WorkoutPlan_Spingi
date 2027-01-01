// Haptic feedback.
// - iPhone: Safari has no vibration API, but since iOS 18 toggling a native switch
//   (<input type="checkbox" switch>) plays the system haptic. A fresh, hidden one is clicked through
//   its label, as the tap happens (it only works inside a tap, and with System Haptics on in iOS
//   Settings → Sounds & Haptics).
// - Android: navigator.vibrate.
// Profile → Settings → Haptics turns it off (stored like the other settings, `setting:haptics`).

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

function iosTick() {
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
      iosTick()
      if (kind === 'success') setTimeout(iosTick, 120)
    } else if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [14, 70, 14] : kind === 'tick' ? 6 : 10)
    }
  } catch {
    /* no haptics */
  }
}
