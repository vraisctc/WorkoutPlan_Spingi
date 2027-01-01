// Haptic feedback. Android has navigator.vibrate. iPhone Safari doesn't, but since iOS 18 toggling
// a native switch (<input type="checkbox" switch>) plays the system haptic, so a hidden one is
// clicked through its label. That only works inside a tap; elsewhere it does nothing.

type Kind = 'tap' | 'success' | 'tick'

let label: HTMLLabelElement | null = null

function iosSwitch() {
  if (label?.isConnected) return label
  label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;left:-10px;top:0'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.appendChild(input)
  document.body.appendChild(label)
  return label
}

export function haptic(kind: Kind = 'tap') {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [14, 70, 14] : kind === 'tick' ? 6 : 10)
      return
    }
    const l = iosSwitch()
    l.click()
    if (kind === 'success') setTimeout(() => l.click(), 90)
  } catch {
    /* no haptics */
  }
}
