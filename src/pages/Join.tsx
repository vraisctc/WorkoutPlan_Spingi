import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { ItemLine, exerciseCount } from '../components/WorkoutBits'
import { copyWorkout, getSharedWorkout } from '../lib/repo'
import { acceptInvite } from '../lib/repo'
import { estimateMinutes, weekdayLabel } from '../lib/util'

/** /join/:code — become friends with whoever made the invite. */
export function Join() {
  const { code } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const join = useMutation({
    mutationFn: () => acceptInvite(code!),
    onSuccess: () => {
      qc.invalidateQueries()
      setTimeout(() => nav('/friends', { replace: true }), 1200)
    },
  })
  useEffect(() => {
    join.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])
  return (
    <Page title="Join a friend">
      {join.isPending && <p className="text-dim">Connecting…</p>}
      {join.isSuccess && <Empty title="You're friends now">Workouts they share with you appear under Workouts.</Empty>}
      <ErrorNote error={join.error} />
    </Page>
  )
}

/** /import/:token — save your own copy of a shared workout. */
export function ImportWorkout() {
  const { token } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const shared = useQuery({ queryKey: ['shared', token], queryFn: () => getSharedWorkout(token!) })
  const save = useMutation({
    mutationFn: () => copyWorkout(shared.data!),
    onSuccess: (w) => {
      qc.invalidateQueries({ queryKey: ['workouts'] })
      nav(`/workouts?w=${w.id}`, { replace: true })
    },
  })
  const w = shared.data
  let n = 0
  return (
    <Page title="Shared workout">
      <ErrorNote error={shared.error ?? save.error} />
      {shared.isLoading && <Skeleton rows={3} height={72} />}
      {shared.isSuccess && !w && <Empty title="This link no longer works" />}
      {w && (
        <>
          <p className="display text-[28px] leading-none">{w.title}</p>
          <p className="meta mt-1.5">
            {[w.weekdays.length ? weekdayLabel(w.weekdays) : '', `${exerciseCount(w)} exercises`, `~${estimateMinutes(w.items)} min`].filter(Boolean).join(' · ')}
          </p>
          {w.description && <p className="mt-3 text-dim">{w.description}</p>}
          <ul className="glass mt-4 px-3 py-1">
            {w.items.map((i) => (
              <ItemLine key={i.id} item={i} n={i.kind === 'exercise' ? ++n : n} />
            ))}
          </ul>
          <button className="btn btn-primary mt-6 w-full" onClick={() => save.mutate()} disabled={save.isPending}>
            Save a copy to my workouts
          </button>
        </>
      )}
    </Page>
  )
}
