import { addTime, progress, remainingSec, type TimerState } from '../lib/timer'
import { useT } from '../lib/i18n'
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

function tone(freqs: number[], gap = 0.22, len = 0.18, vol = 0.3) {
  if (!audio) return
  const t = audio.currentTime
  for (const [i, f] of freqs.entries()) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t + i * gap)
    g.gain.exponentialRampToValueAtTime(vol, t + i * gap + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * gap + len)
    o.connect(g).connect(audio.destination)
    o.start(t + i * gap)
    o.stop(t + i * gap + len + 0.02)
  }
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
          <span className={`flex-1 font-mono text-[26px] font-semibold tabular-nums ${ended ? 'brand-text' : ''}`}>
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
