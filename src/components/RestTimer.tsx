import { useId, type ReactNode } from 'react'
import { addTime, progress, remainingSec, type TimerState } from '../lib/timer'
import { useT } from '../lib/i18n'
import { formatDuration } from '../lib/util'

let audio: AudioContext | null = null

/**
 * Call from a tap handler. iOS only plays Web Audio from a context that a tap created or resumed,
 * and it stops the context again (state "suspended" or "interrupted") after the screen locks, a
 * call, Siri or another app's sound. So every tap in the player calls this: it resumes the context
 * and plays one silent sample inside the tap, which is what lets later, untapped beeps through.
 */
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state !== 'running') void audio.resume().catch(() => {})
    const src = audio.createBufferSource()
    src.buffer = audio.createBuffer(1, 1, 22050)
    src.connect(audio.destination)
    src.start(0)
  } catch {
    /* no audio support */
  }
}

/** Try to wake the context without a tap (works on return to the app on most browsers). */
export function wakeAudio() {
  if (audio && audio.state !== 'running') void audio.resume().catch(() => {})
}

function tone(freqs: number[], gap = 0.22, len = 0.18, vol = 0.3) {
  if (!audio) return
  const ctx = audio
  const play = () => {
    // A little ahead of "now": a start time already in the past is dropped on some devices.
    const t = ctx.currentTime + 0.03
    for (const [i, f] of freqs.entries()) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t + i * gap)
      g.gain.exponentialRampToValueAtTime(vol, t + i * gap + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * gap + len)
      o.connect(g).connect(ctx.destination)
      o.start(t + i * gap)
      o.stop(t + i * gap + len + 0.02)
    }
  }
  if (ctx.state === 'running') play()
  else ctx.resume().then(play, () => {})
}
/** End of a countdown. */
export const beep = () => (tone([880, 880, 1320]), navigator.vibrate?.([200, 100, 200]))
/** One of the last three seconds. */
export const tick = () => tone([660], 0, 0.09, 0.18)

/**
 * The bar above the player's buttons. Shows a work or rest countdown (with +15s and Skip/Stop),
 * a count-up while you do a reps set with the timer on, and at the end of a countdown either
 * "Go!" or the button to continue (Start / Next) when the timer waits for a tap.
 */
export function TimerBar(props: {
  timer: TimerState | null
  now: number
  /** Count-up start (ms) for the set in progress, when no countdown runs. */
  clock: number | null
  onChange: (t: TimerState | null) => void
  /** Ends the countdown now (Skip rest / Stop work). */
  onSkip: () => void
  /** Shown at the end of a countdown that waits for a tap. */
  continueLabel?: string
  onContinue?: () => void
}) {
  const { timer, now, clock } = props
  const t = useT()
  if (!timer && clock == null) return null
  const work = timer?.phase === 'work' || (!timer && clock != null)
  const left = timer ? remainingSec(timer, now) : 0
  const ended = !!timer?.ended
  return (
    <div className="fixed inset-x-0 bottom-[calc(78px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl px-4">
      <div className="glass-strong relative overflow-hidden rounded-full">
        {timer && (
          <div
            className={work ? 'absolute inset-y-0 left-0 opacity-45' : 'absolute inset-y-0 left-0 opacity-30'}
            style={{ width: `${progress(timer, now) * 100}%`, background: work ? 'var(--brand)' : 'var(--color-blue)' }}
          />
        )}
        <div className="relative flex min-h-[54px] items-center gap-2 py-1.5 pr-1.5 pl-5">
          <span className="label">{work ? t('timer.work') : t('timer.rest')}</span>
          <span className={`flex-1 font-label text-[30px] font-semibold tabular-nums ${ended ? 'brand-text' : ''}`}>
            {!timer ? formatDuration((now - clock!) / 1000) : ended && !props.onContinue ? t('timer.go') : formatDuration(left)}
          </span>
          {timer && !ended && (
            <>
              <button className="btn btn-sm" onClick={() => props.onChange(addTime(timer, 15, now))}>
                +15s
              </button>
              <button className="btn btn-ghost btn-sm" onClick={props.onSkip}>
                {work ? '✕' : t('timer.skip')}
              </button>
            </>
          )}
          {ended && props.onContinue && (
            <button className="btn btn-primary btn-sm px-5" onClick={props.onContinue}>
              {props.continueLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const R = 84
const C = 2 * Math.PI * R

/**
 * The big timer that takes the place of the exercise demo: a dark disc with a thin track, an arc
 * that runs down with the time left (brand colours for work, blue for rest) and a dot at its head,
 * large digits in the middle. A count-up (reps set in progress) fills the ring once a minute.
 * `go` shows "Go!" once it ended (timer off: nothing waits for a tap). `children` are the controls laid over its bottom corners.
 */
export function TimerDial(props: { timer: TimerState | null; now: number; clock: number | null; label: string; sub?: string; go?: boolean; children?: ReactNode }) {
  const { timer, now, clock } = props
  const t = useT()
  const id = 'dial' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const ended = !!timer?.ended
  // Rest runs in blue; work, the set clock and "rest over" in the brand colours.
  const rest = !!timer && timer.phase !== 'work' && !ended
  const sec = timer ? remainingSec(timer, now) : (now - (clock ?? now)) / 1000
  // Arc length: the time left (countdown), a full ring when it waits for a tap, the seconds of this minute (count-up).
  const frac = timer ? (ended ? 1 : timer.total > 0 ? Math.min(1, sec / timer.total) : 0) : (sec % 60) / 60
  const a = frac * 2 * Math.PI
  const head = { x: 100 + R * Math.sin(a), y: 100 - R * Math.cos(a) }
  const digits = ended && props.go ? t('timer.go') : formatDuration(timer ? sec : Math.floor(sec))
  return (
    <div
      className="absolute inset-0 flex items-center justify-center"
      style={{
        background: `radial-gradient(70% 60% at 50% 42%, ${rest ? 'rgba(61,107,255,0.22)' : 'rgba(178,60,255,0.2)'}, transparent 70%), radial-gradient(120% 90% at 50% 0%, rgba(255,255,255,0.08), rgba(255,255,255,0.02))`,
      }}
    >
      <div className="relative aspect-square h-[84%]">
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <linearGradient id={id + 'w'} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff3b4e" />
              <stop offset="0.52" stopColor="#b23cff" />
              <stop offset="1" stopColor="#3d6bff" />
            </linearGradient>
            <linearGradient id={id + 'r'} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#9db6ff" />
              <stop offset="1" stopColor="#3d6bff" />
            </linearGradient>
          </defs>
          <circle cx="100" cy="100" r="99" fill="rgba(7,8,12,0.55)" />
          {Array.from({ length: 60 }, (_, i) => {
            const big = i % 5 === 0
            const ang = (i / 60) * 2 * Math.PI
            const r1 = big ? 93 : 95
            return (
              <line
                key={i}
                x1={100 + r1 * Math.sin(ang)}
                y1={100 - r1 * Math.cos(ang)}
                x2={100 + 97.5 * Math.sin(ang)}
                y2={100 - 97.5 * Math.cos(ang)}
                stroke={big ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.1)'}
                strokeWidth={big ? 1.4 : 1}
                strokeLinecap="round"
              />
            )
          })}
          <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          {frac > 0.002 && (
            <>
              <circle
                cx="100"
                cy="100"
                r={R}
                fill="none"
                stroke={`url(#${id}${rest ? 'r' : 'w'})`}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - frac)}
                transform="rotate(-90 100 100)"
                style={{ transition: 'stroke-dashoffset 250ms linear' }}
              />
              {!ended && <circle cx={head.x} cy={head.y} r="7.5" fill="#fff" style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.7))' }} />}
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="label text-dim">{props.label}</span>
          <span className={`display mt-1 text-[64px] tabular-nums ${ended ? 'brand-text' : ''}`}>{digits}</span>
          {props.sub && <span className="meta mt-1.5 max-w-[66%] truncate text-[12px]">{props.sub}</span>}
        </div>
      </div>
      {props.children}
    </div>
  )
}
