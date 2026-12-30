import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { FloatingAction, WorkoutCard } from '../components/WorkoutBits'
import { db } from '../lib/db'
import { useWorkouts } from '../lib/hooks'
import { WEEKDAYS, isoWeekday } from '../lib/util'

export default function Today() {
  const workouts = useWorkouts()
  const nav = useNavigate()
  const active = useLiveQuery(() => db.active.get('active'))
  const recent = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(8).toArray()) ?? []
  const [params] = useSearchParams()
  const justDone = params.get('done')
  const finishedSets = useLiveQuery(() => (justDone ? db.logs.where('sessionId').equals(justDone).count() : 0), [justDone])
  const wd = isoWeekday()
  const list = workouts.data ?? []
  const today = list.filter((w) => w.weekdays.includes(wd) && w.items.length)
  const [pick, setPick] = useState<string | null>(null)
  const selected = today.find((w) => w.id === pick) ?? today[0]
  const resume = active && !active.session.finishedAt ? active.session : null

  return (
    <Page title={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}>
      <ErrorNote error={workouts.error} />
      {justDone && (
        <div className="glass mb-3 px-4 py-3">
          <p className="display brand-text text-[24px]">Workout done</p>
          <p className="meta">{finishedSets ?? 0} sets logged. Nice work.</p>
        </div>
      )}
      {resume && (
        <Link to={`/train/${resume.workoutId}`} className="glass selected mb-3 flex h-[72px] items-center justify-between px-4">
          <span className="min-w-0">
            <span className="label block">In progress</span>
            <span className="block truncate text-lg font-semibold">{resume.title}</span>
          </span>
          <span className="btn btn-sm">Resume</span>
        </Link>
      )}

      <h2 className="label mb-2">Scheduled · {WEEKDAYS[wd - 1]}</h2>
      {workouts.isLoading && !list.length ? (
        <Skeleton rows={2} height={104} />
      ) : today.length ? (
        <ul className="flex flex-col gap-3">
          {today.map((w) => (
            <li key={w.id}>
              <WorkoutCard w={w} selected={w.id === selected?.id} onSelect={() => (w.id === selected?.id ? nav(`/workouts?w=${w.id}`) : setPick(w.id))} />
            </li>
          ))}
        </ul>
      ) : list.length ? (
        <div className="glass flex h-[72px] items-center justify-between px-4">
          <span className="text-dim">Rest day.</span>
          <Link to="/workouts" className="btn btn-sm">
            Pick a workout
          </Link>
        </div>
      ) : (
        <Empty title="Nothing to train yet">
          <Link className="text-chalk underline" to="/workout/new">
            Build a workout
          </Link>{' '}
          or ask a friend to share one.
        </Empty>
      )}

      {recent.some((s) => s.finishedAt) && (
        <section className="mt-8">
          <h2 className="label mb-2">History</h2>
          <ul className="glass px-4 py-1">
            {recent
              .filter((s) => s.finishedAt)
              .map((s) => (
                <li key={s.id} className="flex h-11 items-center justify-between gap-3 text-[15px]">
                  <span className="truncate">{s.title}</span>
                  <span className="meta shrink-0">{new Date(s.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {selected && !resume && <FloatingAction to={`/train/${selected.id}`} label="Start workout" />}
    </Page>
  )
}
