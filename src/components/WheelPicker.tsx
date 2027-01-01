import { useEffect, useRef } from 'react'
import { haptic } from '../lib/haptics'

export const ROW = 44
const VISIBLE = 5

/** Index of the row under the centre band for a scroll offset, kept inside the list. */
export const rowAt = (scrollTop: number, count: number) => Math.min(count - 1, Math.max(0, Math.round(scrollTop / ROW)))

/**
 * One iOS-style wheel: rows snap under the centre band, a light haptic tick on each change.
 * Keyboard: arrow keys, Page Up/Down, Home/End.
 */
function Wheel<V extends number>(props: { values: V[]; value: V; onChange: (v: V) => void; format: (v: V) => string; label: string; unit?: string }) {
  const { values, value, onChange } = props
  const box = useRef<HTMLDivElement>(null)
  const shown = useRef(-1)
  /** The last value this wheel reported itself: when it comes back as `value`, leave the scroll alone. */
  const own = useRef<number | null>(null)

  // The first render and outside changes move the wheel; our own scrolling doesn't fight it.
  useEffect(() => {
    const el = box.current
    const i = values.indexOf(value)
    if (!el || i < 0 || value === own.current) return
    shown.current = i
    el.scrollTo({ top: i * ROW })
  }, [value, values])

  const emit = (i: number) => {
    shown.current = i
    own.current = values[i]
    onChange(values[i])
  }
  const onScroll = () => {
    const i = rowAt(box.current!.scrollTop, values.length)
    if (i === shown.current) return
    haptic('tick')
    emit(i)
  }
  const step = (by: number) => {
    const i = Math.min(values.length - 1, Math.max(0, values.indexOf(value) + by))
    box.current?.scrollTo({ top: i * ROW, behavior: 'smooth' })
  }

  return (
    <div className="relative flex-1">
      <div
        ref={box}
        role="spinbutton"
        tabIndex={0}
        aria-label={props.label}
        aria-valuenow={value}
        aria-valuetext={props.format(value) + (props.unit ? ' ' + props.unit : '')}
        aria-valuemin={values[0]}
        aria-valuemax={values[values.length - 1]}
        className="wheel no-scrollbar relative z-10 overflow-y-scroll outline-none"
        style={{ height: ROW * VISIBLE, paddingBlock: ROW * 2 }}
        onScroll={onScroll}
        onKeyDown={(e) => {
          const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5, Home: -values.length, End: values.length }[e.key]
          if (by == null) return
          e.preventDefault()
          step(by)
        }}
      >
        {values.map((v, i) => (
          <div
            key={v}
            className="wheel-row flex items-center justify-center font-label text-[24px] font-semibold tabular-nums"
            style={{ height: ROW }}
            onClick={() => box.current?.scrollTo({ top: i * ROW, behavior: 'smooth' })}
          >
            {props.format(v)}
          </div>
        ))}
      </div>
      {props.unit && (
        <span className="pointer-events-none absolute top-1/2 right-3 z-10 -translate-y-1/2 font-label text-[15px] font-semibold text-dim">{props.unit}</span>
      )}
    </div>
  )
}

/** Side-by-side wheels over one shared centre band. */
export function WheelPicker({ columns }: { columns: Parameters<typeof Wheel<number>>[0][] }) {
  return (
    <div className="relative flex gap-1 px-2 select-none">
      <div aria-hidden className="pointer-events-none absolute inset-x-2 rounded-[12px] bg-white/[0.08]" style={{ top: ROW * 2, height: ROW }} />
      {columns.map((c) => (
        <Wheel key={c.label} {...c} />
      ))}
    </div>
  )
}
