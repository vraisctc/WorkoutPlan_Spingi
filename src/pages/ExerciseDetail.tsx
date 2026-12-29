import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, Page } from '../components/Page'
import { db } from '../lib/db'
import { CUSTOM_PREFIX } from '../lib/exercises'
import { useExercises } from '../lib/hooks'
import { currentUserId, recentLogs } from '../lib/repo'
import type { Exercise } from '../lib/types'

export default function ExerciseDetail() {
  const id = decodeURIComponent(useParams().id!)
  const { byId, mediaBase, isLoading } = useExercises()
  const e = byId.get(id)
  const me = useQuery({ queryKey: ['me'], queryFn: currentUserId })
  const custom = useQuery({ queryKey: ['custom-owner', id], queryFn: () => db.customExercises.get(id.slice(CUSTOM_PREFIX.length)).then((x) => x ?? null), enabled: id.startsWith(CUSTOM_PREFIX) })

  if (!e) return <Page title="Exercise" back>{isLoading ? null : <Empty title="Exercise not found" />}</Page>
  const canEdit = custom.data && custom.data.ownerId === me.data
  return (
    <Page
      title={e.name}
      back
      action={canEdit && <Link className="btn btn-ghost -mr-3 text-accent" to={`/exercise/edit/${custom.data!.id}`}>Edit</Link>}
    >
      <ExerciseMedia exercise={e} mediaBase={mediaBase} className="aspect-[4/3] w-full" />
      <ExerciseFacts e={e} />
      {e.instructions.length > 0 ? (
        <section className="mt-6">
          <h2 className="label mb-2">How to</h2>
          <ol className="flex flex-col gap-3">
            {e.instructions.map((s, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
                <span className="w-5 shrink-0 font-mono text-sm text-accent">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="mt-6 text-sm text-dim">No written steps for this exercise yet.</p>
      )}
      <History exerciseRef={e.id} />
    </Page>
  )
}

export function ExerciseFacts({ e }: { e: Exercise }) {
  const rows: [string, string][] = [
    ['Primary', e.primary.join(', ')],
    ['Secondary', e.secondary.join(', ')],
    ['Equipment', e.equipment.join(', ')],
    ['Level', e.difficulty],
    ['Type', [e.mechanic, e.force].filter(Boolean).join(' · ')],
  ]
  return (
    <dl className="mt-4 grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-sm">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="label pt-0.5">{k}</dt>
            <dd className="capitalize">{v}</dd>
          </div>
        ))}
    </dl>
  )
}

function History({ exerciseRef }: { exerciseRef: string }) {
  const logs = useQuery({ queryKey: ['logs', exerciseRef], queryFn: () => recentLogs(exerciseRef, 12) })
  if (!logs.data?.length) return null
  const best = Math.max(...logs.data.map((l) => l.weight))
  return (
    <section className="mt-6">
      <h2 className="label mb-2">Your recent sets</h2>
      <ul className="font-mono text-sm">
        {logs.data.map((l) => (
          <li key={l.id} className="flex justify-between py-1 text-dim">
            <span>{new Date(l.doneAt).toLocaleDateString()}</span>
            <span className={l.weight === best ? 'text-accent' : 'text-chalk'}>
              {l.weight} {l.unit} × {l.reps}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
