import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { FloatingAction, ItemLine, WorkoutCard, exerciseCount } from '../components/WorkoutBits'
import { useAuth } from '../lib/auth'
import { useWorkouts } from '../lib/hooks'
import { copyWorkout } from '../lib/repo'
import type { Workout } from '../lib/types'
import { ShareSheet } from './ShareSheet'

/** Overview (selectable cards) + details of the selected workout + floating "Start workout". */
export default function Workouts() {
  const workouts = useWorkouts()
  const [params, setParams] = useSearchParams()
  const list = workouts.data ?? []
  const selected = list.find((w) => w.id === params.get('w')) ?? list[0]
  const details = useRef<HTMLElement>(null)
  const select = (w: Workout) => {
    setParams({ w: w.id }, { replace: true })
    requestAnimationFrame(() => details.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const mine = list.filter((w) => !w.sharedWithMe)
  const shared = list.filter((w) => w.sharedWithMe)

  return (
    <Page
      title="Workouts"
      action={
        <Link to="/workout/new" className="btn btn-sm -mr-1">
          + New
        </Link>
      }
    >
      <ErrorNote error={workouts.error} />
      {workouts.isLoading && <Skeleton rows={3} height={104} />}
      {workouts.isSuccess && !list.length && (
        <Empty title="No workouts yet">Tap New, give it a name and pick exercises from the library.</Empty>
      )}
      <Group title={shared.length ? 'Yours' : undefined} list={mine} selected={selected} onSelect={select} />
      <Group title="From friends" list={shared} selected={selected} onSelect={select} />

      {selected && <Details ref={details} w={selected} />}
      {selected && <FloatingAction to={`/train/${selected.id}`} label="Start workout" disabled={!exerciseCount(selected)} />}
    </Page>
  )
}

function Group({ title, list, selected, onSelect }: { title?: string; list: Workout[]; selected?: Workout; onSelect: (w: Workout) => void }) {
  if (!list.length) return null
  return (
    <section className="mb-5">
      {title && <h2 className="label mb-2">{title}</h2>}
      <ul className="flex flex-col gap-3">
        {list.map((w) => (
          <li key={w.id}>
            <WorkoutCard w={w} selected={w.id === selected?.id} onSelect={() => onSelect(w)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Details({ w, ref }: { w: Workout; ref: React.Ref<HTMLElement> }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { cloud } = useAuth()
  const [share, setShare] = useState(false)
  const copy = useMutation({
    mutationFn: () => copyWorkout(w, w.title + ' (my copy)'),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['workouts'] })
      nav('/workout/' + c.id + '/edit')
    },
  })
  useEffect(() => setShare(false), [w.id])
  let n = 0
  return (
    <section ref={ref} className="glass mt-2 scroll-mt-20 px-3 pt-4 pb-3">
      <div className="flex items-start gap-2 px-1">
        <div className="min-w-0 flex-1">
          <p className="label">Details</p>
          <h2 className="display mt-1 truncate text-[26px]">{w.title || 'Untitled workout'}</h2>
        </div>
        {w.sharedWithMe ? (
          <button className="btn btn-sm" onClick={() => copy.mutate()} disabled={copy.isPending}>
            Copy
          </button>
        ) : (
          <>
            {cloud && (
              <button className="btn btn-sm" onClick={() => setShare(true)}>
                Share
              </button>
            )}
            <Link className="btn btn-sm" to={`/workout/${w.id}/edit`}>
              Edit
            </Link>
          </>
        )}
      </div>
      {w.description && <p className="mt-2 px-1 text-dim">{w.description}</p>}
      <ErrorNote error={copy.error} />
      <ul className="mt-2">
        {w.items.map((i) => (
          <ItemLine key={i.id} item={i} n={i.kind === 'exercise' ? ++n : n} />
        ))}
      </ul>
      {!w.items.length && <p className="px-1 py-4 text-dim">No exercises yet. Tap Edit to add some.</p>}
      {share && <ShareSheet workout={w} onClose={() => setShare(false)} />}
    </section>
  )
}
