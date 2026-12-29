import { useEffect, useRef, useState } from 'react'
import { addTime, progress, remainingSec, type TimerState } from '../lib/timer'
import { formatDuration } from '../lib/util'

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
    <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl px-3">
      <div className="relative overflow-hidden rounded-md bg-rack shadow-[0_8px_24px_#0008]">
        <div className="absolute inset-y-0 left-0 bg-accent/15" style={{ width: `${progress(timer, now) * 100}%` }} />
        <div className="relative flex items-center gap-2 px-3 py-2">
          <span className="label">Rest</span>
          <span className={`flex-1 font-mono text-2xl font-semibold tabular-nums ${done ? 'text-accent' : ''}`}>
            {done ? 'Go' : formatDuration(left)}
          </span>
          <button className="btn px-3 py-1.5 text-sm" onClick={() => onChange(addTime(timer, 15))}>
            +15s
          </button>
          <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => onChange(null)}>
            Skip
          </button>
        </div>
      </div>
    </div>
  )
}
