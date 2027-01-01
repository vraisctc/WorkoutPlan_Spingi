import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { PanelLink } from '../components/PanelLink'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, Page, Skeleton } from '../components/Page'
import { db } from '../lib/db'
import { CUSTOM_PREFIX } from '../lib/exercises'
import { useExerciseDetails, useExercises } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { currentUserId, recentLogs } from '../lib/repo'
import type { Exercise, ExerciseDetails } from '../lib/types'

export default function ExerciseDetail() {
  const id = decodeURIComponent(useParams().id!)
  const { byId, isLoading } = useExercises()
  const e = byId.get(id)
  const details = useExerciseDetails(id)
  const { t } = useI18n()
  const me = useQuery({ queryKey: ['me'], queryFn: currentUserId })
  const custom = useQuery({
    queryKey: ['custom-owner', id],
    queryFn: () => db.customExercises.get(id.slice(CUSTOM_PREFIX.length)).then((x) => x ?? null),
    enabled: id.startsWith(CUSTOM_PREFIX),
  })

  if (!e)
    return (
      <Page title={t('exercise.title')} back compact>
        {isLoading ? <Skeleton rows={1} height={280} /> : <Empty title={t('exercise.notFound')} />}
      </Page>
    )
  const canEdit = custom.data && custom.data.ownerId === me.data
  return (
    <Page
      title=""
      back
      compact
      action={
        canEdit && (
          <PanelLink className="btn btn-bar" to={`/exercise/edit/${custom.data!.id}`}>
            {t('edit')}
          </PanelLink>
        )
      }
    >
      <ExerciseMedia exercise={e} className="aspect-square w-full rounded-[16px]" />
      <h1 className="display mt-4 text-[30px] leading-none">{e.name}</h1>
      <ExerciseFacts e={e} d={details} />
      {details === undefined ? (
        <div className="mt-6">
          <Skeleton rows={1} height={120} />
        </div>
      ) : details.instructions.length > 0 ? (
        <section className="mt-6">
          <h2 className="label mb-2">{t('exercise.howTo')}</h2>
          <ol className="glass flex flex-col gap-3 px-4 py-4">
            {details.instructions.map((s, i) => (
              <li key={i} className="flex gap-3 leading-relaxed">
                <span className="w-5 shrink-0 pt-0.5 font-label text-[16px] text-faint">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="mt-6 text-dim">{t('exercise.noSteps')}</p>
      )}
      <History exerciseRef={e.id} />
    </Page>
  )
}

export function ExerciseFacts({ e, d }: { e: Exercise; d?: ExerciseDetails }) {
  const { t, term } = useI18n()
  const level = e.difficulty && ['beginner', 'intermediate', 'advanced', 'expert'].includes(e.difficulty) ? t(`level.${e.difficulty}` as 'level.beginner') : ''
  const rows: [string, string][] = [
    [t('exercise.primary'), e.primary.map(term).join(', ')],
    [t('exercise.secondary'), e.secondary.map(term).join(', ')],
    [t('exercise.equipment'), e.equipment.map(term).join(', ')],
    [t('exercise.level'), level],
    [t('exercise.type'), [d?.mechanic, d?.force].filter((x): x is string => !!x).map(term).join(' · ')],
  ]
  return (
    <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[15px]">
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
  const { t, lang } = useI18n()
  if (!logs.data?.length) return null
  const best = Math.max(...logs.data.map((l) => l.weight))
  return (
    <section className="mt-6">
      <h2 className="label mb-2">{t('exercise.recent')}</h2>
      <ul className="glass px-4 py-1 font-label text-[17px]">
        {logs.data.map((l) => (
          <li key={l.id} className="flex h-10 items-center justify-between text-dim">
            <span>{new Date(l.doneAt).toLocaleDateString(lang)}</span>
            <span className={l.weight === best ? 'brand-text font-bold' : 'text-chalk'}>
              {l.weight} {l.unit} × {l.reps}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
