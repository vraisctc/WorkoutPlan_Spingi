import { SEP } from '../lib/util'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { ItemLine, workoutMeta } from '../components/WorkoutBits'
import { useI18n } from '../lib/i18n'
import { acceptInvite, copyWorkout, getSharedWorkout } from '../lib/repo'

/** /join/:code — follow whoever shared their follow link. */
export function Join() {
  const { code } = useParams()
  const { t } = useI18n()
  const qc = useQueryClient()
  const join = useMutation({
    mutationFn: () => acceptInvite(code!),
    onSuccess: () => qc.invalidateQueries(),
  })
  useEffect(() => {
    join.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])
  const who = join.data
  return (
    <Page title={t('join.title')}>
      {join.isPending && <p className="text-dim">{t('join.connecting')}</p>}
      {join.isSuccess && (
        <div className="glass flex flex-col items-center px-4 py-7 text-center">
          {who && <Avatar name={who.displayName || '?'} url={who.avatarUrl} size={72} />}
          <p className="mt-3 text-lg font-semibold">{t('join.done', { name: who?.displayName || t('people.unnamed') })}</p>
          <p className="mt-1 text-dim">{t('join.doneBody')}</p>
          <Link to="/workouts" replace className="btn mt-4">
            {t('nav.workouts')}
          </Link>
        </div>
      )}
      <ErrorNote error={join.error} />
    </Page>
  )
}

/** /import/:token — save your own copy of a shared workout. */
export function ImportWorkout() {
  const { token } = useParams()
  const { t, dayLabel } = useI18n()
  const nav = useNavigate()
  const qc = useQueryClient()
  const shared = useQuery({ queryKey: ['shared', token], queryFn: () => getSharedWorkout(token!) })
  const save = useMutation({
    mutationFn: () => copyWorkout(shared.data!),
    onSuccess: (w) => {
      qc.invalidateQueries({ queryKey: ['workouts'] })
      nav(`/workouts?w=${w.id}&tab=details`, { replace: true })
    },
  })
  const w = shared.data
  let n = 0
  return (
    <Page title={t('import.title')}>
      <ErrorNote error={shared.error ?? save.error} />
      {shared.isLoading && <Skeleton rows={3} height={72} />}
      {shared.isSuccess && !w && <Empty title={t('import.dead')} />}
      {w && (
        <>
          <p className="display text-[28px] leading-none">{w.title}</p>
          <p className="meta mt-1.5">{[dayLabel(w.weekdays), workoutMeta(w, t)].join(SEP)}</p>
          {w.description && <p className="mt-3 text-dim">{w.description}</p>}
          <ul className="glass mt-4 px-3 py-1">
            {w.items.map((i) => (
              <ItemLine key={i.id} item={i} n={i.kind === 'exercise' || i.kind === 'circuit' ? ++n : n} />
            ))}
          </ul>
          <button className="btn btn-primary mt-6 w-full" onClick={() => save.mutate()} disabled={save.isPending}>
            {t('import.save')}
          </button>
        </>
      )}
    </Page>
  )
}
