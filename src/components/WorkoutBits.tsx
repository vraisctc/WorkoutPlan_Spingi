import { Link } from 'react-router-dom'
import { useExercises } from '../lib/hooks'
import type { Workout, WorkoutItem } from '../lib/types'
import { cx, estimateMinutes, weekdayLabel } from '../lib/util'
import { ExerciseMedia } from './ExerciseMedia'

export function prescription(i: WorkoutItem) {
  return [
    `${i.sets} × ${i.reps || '—'}`,
    i.rpe && `RPE ${i.rpe}`,
    i.targetWeight != null && `${i.targetWeight}`,
    i.restSec ? `${i.restSec}s rest` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const exerciseCount = (w: Workout) => w.items.filter((i) => i.kind === 'exercise').length

/** Overview card: same height everywhere it appears (Today, Workouts). */
export function WorkoutCard({ w, selected, onSelect }: { w: Workout; selected?: boolean; onSelect: () => void }) {
  const n = exerciseCount(w)
  const min = estimateMinutes(w.items)
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={cx('glass flex h-[104px] w-full flex-col justify-between px-4 py-3 text-left transition-shadow active:opacity-80', selected && 'selected')}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="label truncate">{w.weekdays.length ? weekdayLabel(w.weekdays) : 'Any day'}</span>
        {min > 0 && <span className="label shrink-0 text-dim">~{min} min</span>}
      </span>
      <span className="block truncate text-[21px] leading-tight font-bold">{w.title || 'Untitled workout'}</span>
      <span className="meta truncate">
        {n} exercise{n === 1 ? '' : 's'}
        {w.sharedWithMe && w.ownerName ? ` · from ${w.ownerName}` : ''}
      </span>
    </button>
  )
}

/** One exercise line in a workout's details: thumbnail, name, prescription. */
export function ItemLine({ item, n }: { item: WorkoutItem; n: number }) {
  const { byId } = useExercises()
  if (item.kind === 'divider') return <li className="label px-1 pt-3 pb-1 text-dim">{item.label}</li>
  if (item.kind === 'warmup')
    return (
      <li className="flex h-[56px] items-center gap-3 px-1">
        <span className="label w-[54px] shrink-0 text-center">Warm</span>
        <span className="truncate text-dim">{item.label}</span>
      </li>
    )
  const ex = byId.get(item.exerciseRef)
  return (
    <li>
      <Link to={'/exercise/' + encodeURIComponent(item.exerciseRef)} className="flex h-[72px] items-center gap-3 px-1 active:opacity-75">
        {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-[54px] w-[54px] shrink-0" /> : <span className="h-[54px] w-[54px] shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            <span className="mr-2 font-mono text-[13px] text-faint">{n}</span>
            {ex?.name ?? 'Unknown exercise'}
          </span>
          <span className="meta block truncate">{prescription(item)}</span>
          {item.notes && <span className="block truncate text-[14px] text-faint">{item.notes}</span>}
        </span>
      </Link>
    </li>
  )
}

/** Gradient pill that floats above the nav bar. */
export function FloatingAction({ to, label, disabled }: { to: string; label: string; disabled?: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 z-30 mx-auto flex max-w-md justify-center px-4" style={{ bottom: 'calc(var(--nav-h) + max(env(safe-area-inset-bottom), 12px) + 14px)' }}>
      <Link to={to} aria-disabled={disabled} className={cx('btn btn-primary pointer-events-auto h-14 w-full max-w-xs text-lg', disabled && 'pointer-events-none opacity-40')}>
        {label}
      </Link>
    </div>
  )
}
