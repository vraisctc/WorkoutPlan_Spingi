import { Link } from 'react-router-dom'
import { useExercises } from '../lib/hooks'
import { useI18n, type T } from '../lib/i18n'
import type { Workout, WorkoutItem } from '../lib/types'
import { cx, estimateMinutes } from '../lib/util'
import { Avatar } from './Avatar'
import { ExerciseMedia } from './ExerciseMedia'

export function prescription(i: WorkoutItem, t: T) {
  return [
    `${i.sets} × ${i.reps || '—'}`,
    i.rpe && `RPE ${i.rpe}`,
    i.targetWeight != null && `${i.targetWeight}`,
    i.restSec ? t('workout.rest', { n: i.restSec }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const exerciseCount = (w: Workout) => w.items.filter((i) => i.kind === 'exercise').length

/** "~45 min · 8 exercises" */
export function workoutMeta(w: Workout, t: T) {
  const min = estimateMinutes(w.items)
  return [min > 0 && t('workout.min', { n: min }), t('workout.exercises', { n: exerciseCount(w) })].filter(Boolean).join(' · ')
}

/** 56px picture of a workout: its first four exercises as a 2×2 mosaic, or the first one alone. */
function Mosaic({ w }: { w: Workout }) {
  const { byId } = useExercises()
  const refs = [...new Set(w.items.filter((i) => i.kind === 'exercise').map((i) => i.exerciseRef))]
  const ex = refs.map((r) => byId.get(r)).filter((e) => !!e)
  if (!ex.length)
    return (
      <span className="display flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-white/8 text-[26px] text-dim">
        {(w.title || '?').charAt(0)}
      </span>
    )
  if (ex.length < 4) return <ExerciseMedia exercise={ex[0]} variant="thumb" className="h-14 w-14 shrink-0 rounded-[10px]" />
  return (
    <span className="grid h-14 w-14 shrink-0 grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-white">
      {ex.slice(0, 4).map((e) => (
        <ExerciseMedia key={e.id} exercise={e} variant="thumb" className="h-full w-full rounded-none" />
      ))}
    </span>
  )
}

/** Overview card, as in the Workouts reference: picture, day tag, name, time and count, ⋯ menu. */
export function WorkoutCard({ w, selected, onSelect, onMore }: { w: Workout; selected?: boolean; onSelect: () => void; onMore?: () => void }) {
  const { t, dayLabel } = useI18n()
  return (
    <div className={cx('glass flex h-[88px] items-center transition-colors', selected && 'selected')}>
      <button onClick={onSelect} aria-pressed={selected} className="flex h-full min-w-0 flex-1 items-center gap-3 pl-3 text-left active:opacity-80">
        <Mosaic w={w} />
        <span className="min-w-0 flex-1">
          <span className={cx('label block truncate', selected && 'text-chalk')}>{dayLabel(w.weekdays)}</span>
          <span className="mt-0.5 block truncate text-[19px] leading-tight font-semibold">{w.title || t('workout.untitled')}</span>
          <span className="meta mt-0.5 flex items-center gap-1.5 truncate">
            {w.sharedWithMe && w.ownerName && <Avatar name={w.ownerName} url={w.ownerAvatar} size={16} />}
            <span className="truncate">
              {workoutMeta(w, t)}
              {w.sharedWithMe && w.ownerName ? ` · ${t('workout.from', { name: w.ownerName })}` : ''}
            </span>
          </span>
        </span>
      </button>
      {onMore && (
        <button onClick={onMore} aria-label={t('workouts.more')} className="flex h-full w-11 shrink-0 items-start justify-center pt-3 text-dim active:text-chalk">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
      )}
    </div>
  )
}

/** One exercise line in a workout's details: thumbnail, name, prescription. */
export function ItemLine({ item, n }: { item: WorkoutItem; n: number }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  if (item.kind === 'divider') return <li className="label px-1 pt-3 pb-1 text-dim">{item.label}</li>
  if (item.kind === 'warmup')
    return (
      <li className="flex h-[56px] items-center gap-3 px-1">
        <span className="label w-[54px] shrink-0 text-center">{t('workout.warm')}</span>
        <span className="truncate text-dim">{item.label}</span>
      </li>
    )
  const ex = byId.get(item.exerciseRef)
  return (
    <li>
      <Link to={'/exercise/' + encodeURIComponent(item.exerciseRef)} className="flex h-[72px] items-center gap-3 px-1 active:opacity-75">
        {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-[54px] w-[54px] shrink-0 rounded-[10px]" /> : <span className="h-[54px] w-[54px] shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            <span className="mr-2 font-mono text-[13px] text-faint">{n}</span>
            {ex?.name ?? t('workout.unknown')}
          </span>
          <span className="meta block truncate">{prescription(item, t)}</span>
          {item.notes && <span className="block truncate text-[14px] text-faint">{item.notes}</span>}
        </span>
      </Link>
    </li>
  )
}

/** Compact gradient pill at the lower right, above the nav bar (as in the reference). */
export function FloatingAction({ to, label, disabled }: { to: string; label: string; disabled?: boolean }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-30 mx-auto flex max-w-xl justify-end px-4"
      style={{ bottom: 'calc(var(--nav-h) + max(env(safe-area-inset-bottom), 12px) + 14px)' }}
    >
      <Link to={to} aria-disabled={disabled} className={cx('btn btn-primary pointer-events-auto h-12 px-6 text-[16px]', disabled && 'pointer-events-none opacity-40')}>
        {label}
      </Link>
    </div>
  )
}
