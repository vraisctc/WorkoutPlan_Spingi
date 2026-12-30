import { useEffect, useRef, useState } from 'react'
import { addTime, progress, remainingSec, type TimerState } from '../lib/timer'
import { formatDuration } from '../lib/util'
import { useT } from '../lib/i18n'

let audio: AudioContext | null = null

/** Call from a tap handler: iOS only allows sound from an AudioContext created/resumed in a user gesture. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    /* no audio support */
  }
}

function beep() {
  if (!audio) return
  const t = audio.currentTime
  for (const [i, f] of [880, 880, 1320].entries()) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t + i * 0.22)
    g.gain.exponentialRampToValueAtTime(0.3, t + i * 0.22 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.18)
    o.connect(g).connect(audio.destination)
    o.start(t + i * 0.22)
    o.stop(t + i * 0.22 + 0.2)
  }
}

export function RestTimer({ timer, onChange }: { timer: TimerState | null; onChange: (t: TimerState | null) => void }) {
  const [now, setNow] = useState(Date.now())
  const fired = useRef<number | null>(null)
  const t = useT()

  useEffect(() => {
    if (!timer) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [timer])

  const left = timer ? remainingSec(timer, now) : 0
  useEffect(() => {
    if (timer && left <= 0 && fired.current !== timer.endsAt) {
      fired.current = timer.endsAt
      beep()
      navigator.vibrate?.([200, 100, 200])
      const id = setTimeout(() => onChange(null), 1500)
      return () => clearTimeout(id)
    }
  }, [timer, left, onChange])

  if (!timer) return null
  const done = left <= 0
  return (
    <div className="fixed inset-x-0 bottom-[calc(78px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl px-4">
      <div className="glass-strong relative overflow-hidden rounded-full">
        <div className="absolute inset-y-0 left-0 opacity-30" style={{ width: `${progress(timer, now) * 100}%`, background: 'var(--brand)' }} />
        <div className="relative flex items-center gap-2 py-1.5 pr-1.5 pl-5">
          <span className="label">{t('timer.rest')}</span>
          <span className={`flex-1 font-mono text-[26px] font-semibold tabular-nums ${done ? 'brand-text' : ''}`}>
            {done ? t('timer.go') : formatDuration(left)}
          </span>
          <button className="btn btn-sm" onClick={() => onChange(addTime(timer, 15))}>
            +15s
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>
            {t('timer.skip')}
          </button>
        </div>
      </div>
    </div>
  )
}
