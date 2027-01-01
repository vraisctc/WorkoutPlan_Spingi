import type { ReactNode } from 'react'
import { PanelLink } from './PanelLink'
import { useExercises } from '../lib/hooks'
import { useI18n, type T } from '../lib/i18n'
import type { Exercise, Workout, WorkoutItem } from '../lib/types'
import { cx, estimateMinutes, formatSec, isoWeekday } from '../lib/util'
import { flatExercises } from '../lib/workout'
import { Avatar } from './Avatar'
import { ExerciseMedia } from './ExerciseMedia'

/** What one exercise asks for in a circuit round: "12 reps" or "30s". */
export const circuitDose = (i: WorkoutItem, t: T) => (i.workSec ? formatSec(i.workSec) : t('circuit.reps', { reps: i.reps || '—' }))

/** "Circuit · 3 rounds · 15s / 90s rest" */
export const circuitMeta = (c: WorkoutItem, t: T) =>
  [c.label || t('circuit.title'), t('circuit.roundsN', { n: c.sets }), t('circuit.rests', { a: formatSec(c.restBetweenSec ?? 0), b: formatSec(c.restSec) })].join(' · ')

export function prescription(i: WorkoutItem, t: T) {
  return [
    `${i.sets} × ${i.workSec ? formatSec(i.workSec) : i.reps || '—'}`,
    i.rpe && `RPE ${i.rpe}`,
    i.targetWeight != null && `${i.targetWeight}`,
    i.restSec ? t('workout.rest', { n: formatSec(i.restSec) }) : null,
    i.restAfterSec != null && i.restAfterSec !== i.restSec ? t('workout.restAfter', { n: formatSec(i.restAfterSec) }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const exerciseCount = (w: Workout) => flatExercises(w.items).length

/** "~45 min · 8 exercises" */
export function workoutMeta(w: Workout, t: T) {
  const min = estimateMinutes(w.items)
  return [min > 0 && t('workout.min', { n: min }), t('workout.exercises', { n: exerciseCount(w) })].filter(Boolean).join(' · ')
}

/** The muscles a workout trains most, by how many of its exercises target them. */
function topMuscles(w: Workout, byId: Map<string, Exercise>, max = 3) {
  const count = new Map<string, number>()
  for (const i of flatExercises(w.items)) for (const m of byId.get(i.exerciseRef)?.primary ?? []) count.set(m, (count.get(m) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, max).map(([m]) => m)
}

/**
 * Overview card: a soft round tile with the name (and a "Today" tag when it is scheduled today),
 * time and count, then a row with a round picture and two lines, like an appointment card:
 * the first exercise with the training days and main muscles, or the person who shared it.
 * The selected card turns into frosted blue glass.
 */
export function WorkoutCard({
  w,
  selected,
  onSelect,
  onMore,
  tag,
  meta,
  action,
}: {
  w: Workout
  selected?: boolean
  onSelect: () => void
  onMore?: () => void
  /** Pill next to the name; defaults to "Today" when the workout is scheduled today. */
  tag?: string
  /** Line under the name; defaults to time and exercise count. */
  meta?: string
  /** Shown at the right end of the bottom row (e.g. a Resume pill). */
  action?: ReactNode
}) {
  const { t, dayLabel, term } = useI18n()
  const { byId } = useExercises()
  const first = flatExercises(w.items)[0]
  const ex = first && byId.get(first.exerciseRef)
  const pill = tag ?? (w.weekdays.includes(isoWeekday()) ? t('workouts.todayTag') : null)
  const shared = w.sharedWithMe && w.ownerName
  const muscles = topMuscles(w, byId).map(term).join(' · ')
  return (
    <div className={cx('workout-card relative', selected && 'is-selected')}>
      <button onClick={onSelect} aria-pressed={selected} className={cx('block w-full px-5 pt-4 pb-4 text-left', onMore && 'pr-12')}>
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[21px] leading-tight font-semibold">{w.title || t('workout.untitled')}</span>
          {pill && <span className="shrink-0 rounded-full bg-white/90 px-2.5 py-0.5 text-[13px] font-semibold text-ink">{pill}</span>}
        </span>
        <span className={cx('mt-1 block truncate text-[16px]', selected ? 'text-chalk/80' : 'text-dim')}>{meta ?? workoutMeta(w, t)}</span>
        <span className="mt-4 flex min-w-0 items-center gap-3">
          {shared ? (
            <Avatar name={w.ownerName!} url={w.ownerAvatar} size={48} />
          ) : ex ? (
            <span className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white">
              <ExerciseMedia exercise={ex} variant="thumb" className="h-full w-full rounded-none" />
            </span>
          ) : (
            <span className="display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-[22px] text-dim">
              {(w.title || '?').charAt(0)}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold">{shared ? w.ownerName : dayLabel(w.weekdays)}</span>
            <span className={cx('block truncate text-[15px]', selected ? 'text-chalk/75' : 'text-dim')}>
              {shared ? t('workouts.shared') : muscles || ex?.name || t('workouts.noExercisesShort')}
            </span>
          </span>
          {action}
        </span>
      </button>
      {onMore && (
        <button
          onClick={onMore}
          aria-label={t('workouts.more')}
          className="absolute top-2.5 right-2 flex h-10 w-10 items-center justify-center rounded-full text-dim active:bg-white/10 active:text-chalk"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="12" cy="5" r="1.9" />
            <circle cx="12" cy="12" r="1.9" />
            <circle cx="12" cy="19" r="1.9" />
          </svg>
        </button>
      )}
    </div>
  )
}

/** One exercise line in a workout's details: thumbnail, name, prescription. A circuit shows as a block. */
export function ItemLine({ item, n }: { item: WorkoutItem; n: number }) {
  const { t } = useI18n()
  if (item.kind === 'divider') return <li className="label px-1 pt-3 pb-1 text-dim">{item.label}</li>
  if (item.kind === 'warmup')
    return (
      <li className="flex h-[56px] items-center gap-3 px-1">
        <span className="label w-[54px] shrink-0 text-center">{t('workout.warm')}</span>
        <span className="truncate text-dim">{item.label}</span>
      </li>
    )
  if (item.kind === 'circuit')
    return (
      <li className="my-1.5 rounded-[14px] bg-white/5 px-1 pt-2.5 pb-1">
        <p className="label px-2 text-chalk/80">{circuitMeta(item, t)}</p>
        <ul>
          {(item.children ?? []).map((c, i) => (
            <ExerciseLine key={c.id} item={c} n={`${n}${String.fromCharCode(97 + i)}`} detail={circuitDose(c, t)} />
          ))}
        </ul>
      </li>
    )
  return <ExerciseLine item={item} n={String(n)} detail={prescription(item, t)} />
}

function ExerciseLine({ item, n, detail }: { item: WorkoutItem; n: string; detail: string }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  const ex = byId.get(item.exerciseRef)
  return (
    <li>
      <PanelLink to={'/exercise/' + encodeURIComponent(item.exerciseRef)} className="flex h-[72px] items-center gap-3 px-1 active:opacity-75">
        {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-[54px] w-[54px] shrink-0 rounded-[10px]" /> : <span className="h-[54px] w-[54px] shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            <span className="mr-2 font-label text-[15px] text-faint">{n}</span>
            {ex?.name ?? t('workout.unknown')}
          </span>
          <span className="meta block truncate">{detail}</span>
          {item.notes && <span className="block truncate text-[14px] text-faint">{item.notes}</span>}
        </span>
      </PanelLink>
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
      <PanelLink to={to} aria-disabled={disabled} className={cx('btn btn-primary pointer-events-auto h-12 px-6 text-[16px]', disabled && 'pointer-events-none opacity-40')}>
        {label}
      </PanelLink>
    </div>
  )
}
