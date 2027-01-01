import { haptic } from '../lib/haptics'
import { useI18n } from '../lib/i18n'
import { cx, formatSec, toMinSec } from '../lib/util'
import { WheelPicker } from './WheelPicker'

const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const SECONDS = Array.from({ length: 12 }, (_, i) => i * 5)
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * A settings row for a duration: label on the left, the value on the right ("1:30", "5 min",
 * "None"). Tapping it opens a minutes : seconds wheel underneath, like a watch's workout editor.
 * The parent keeps which row is open, so only one wheel shows at a time.
 */
export function DurationRow(props: {
  label: string
  value: number
  onChange: (sec: number) => void
  open: boolean
  onToggle: () => void
  /** What 0 reads as: "None" (rests) or "No timer" (warm-up). */
  zero?: 'none' | 'noTimer'
  /** Smallest value allowed (work time: 5 s). */
  min?: number
}) {
  const { t } = useI18n()
  const { value, min = 0 } = props
  const [m, s] = toMinSec(value)
  const set = (total: number) => props.onChange(Math.max(min, total))
  const shown = value > 0 ? formatSec(value) : t(props.zero === 'noTimer' ? 'duration.noTimer' : 'duration.none')

  return (
    <div>
      <button
        type="button"
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3 text-left active:bg-white/[0.04]"
        aria-expanded={props.open}
        onClick={() => {
          haptic('tap')
          props.onToggle()
        }}
      >
        <span className="text-[15px]">{props.label}</span>
        <span className={cx('flex items-center gap-1.5 font-label text-[20px] font-semibold', props.open ? 'text-blue' : value > 0 ? 'text-chalk' : 'text-dim')}>
          {shown}
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx('transition-transform duration-200', props.open && 'rotate-90')}>
            <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
          </svg>
        </span>
      </button>
      {props.open && (
        <div className="appear pb-2">
          <WheelPicker
            columns={[
              { label: `${props.label}: ${t('wheel.min')}`, unit: t('wheel.min'), values: MINUTES, value: m, format: String, onChange: (v) => set(v * 60 + s) },
              { label: `${props.label}: ${t('wheel.sec')}`, unit: t('wheel.sec'), values: SECONDS, value: s, format: pad, onChange: (v) => set(m * 60 + v) },
            ]}
          />
        </div>
      )}
    </div>
  )
}
