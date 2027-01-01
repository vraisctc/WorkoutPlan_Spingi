import { useDeferredValue, useMemo, useState } from 'react'
import { facets, hasMotion, searchExercises } from '../lib/exercises'
import { useExercises, useSetting } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import type { Exercise } from '../lib/types'
import { ExerciseMedia } from './ExerciseMedia'
import { Skeleton } from './Page'
import { SEP, cx } from '../lib/util'

const PAGE = 40
// Gym-floor equipment first in the dropdown; the rest follow alphabetically.
const FEATURED = ['Machine', 'Cable Machine', 'Smith Machine', 'Barbell', 'Dumbbell', 'Kettlebell', 'Bodyweight']

/**
 * Search + two dropdown filters + list. Shared by the Library tab and the "add exercise" sheet.
 * With `order`, rows show their position in a multi-selection (circuit builder) instead of "Added".
 */
export function ExerciseList({ onPick, picked, order }: { onPick: (e: Exercise) => void; picked?: Set<string>; order?: string[] }) {
  const { all, isLoading, error } = useExercises()
  const { t, term } = useI18n()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [equipment, setEquipment] = useState('')
  const [demo, setDemo] = useSetting('demoOnly', false)
  const [limit, setLimit] = useState(PAGE)
  const dq = useDeferredValue(q)
  const f = useMemo(() => facets(all), [all])
  const equipmentOptions = useMemo(
    () => [...FEATURED.filter((x) => f.equipment.includes(x)), ...f.equipment.filter((x) => !FEATURED.includes(x))],
    [f.equipment],
  )
  const results = useMemo(
    () => searchExercises(all, { q: dq, muscle: muscle || undefined, equipment: equipment || undefined, demo, term }),
    [all, dq, muscle, equipment, demo, term],
  )
  const reset = () => setLimit(PAGE)

  if (error) return <p className="py-8 text-dim">{t('library.loadError')}</p>

  return (
    <div>
      <input
        className="field"
        type="search"
        placeholder={all.length ? t('library.search', { n: all.length }) : t('library.searchEmpty')}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          reset()
        }}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label>
          <span className="label">{t('library.equipment')}</span>
          <select className="field mt-1" value={equipment} onChange={(e) => (setEquipment(e.target.value), reset())}>
            <option value="">{t('library.allEquipment')}</option>
            {equipmentOptions.map((v) => (
              <option key={v} value={v}>
                {term(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t('library.muscle')}</span>
          <select className="field mt-1" value={muscle} onChange={(e) => (setMuscle(e.target.value), reset())}>
            <option value="">{t('library.allMuscles')}</option>
            {[...f.muscles]
              .sort((a, b) => term(a).localeCompare(term(b)))
              .map((v) => (
                <option key={v} value={v}>
                  {term(v)}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="mt-4 mb-2 flex items-center justify-between gap-3">
        <p className="label">{isLoading ? t('loading') : t('library.results', { n: results.length })}</p>
        <button className="chip py-1 text-[14px]" aria-pressed={demo} onClick={() => (setDemo(!demo), reset())}>
          {t('library.withDemo')}
        </button>
      </div>
      {isLoading ? (
        <Skeleton rows={6} height={72} />
      ) : (
        <ul className="flex flex-col gap-2">
          {results.slice(0, limit).map((e) => (
            <li key={e.id}>
              <button
                className={cx('glass flex h-[72px] w-full items-center gap-3 px-2.5 text-left active:opacity-75', order?.includes(e.id) && 'selected')}
                aria-pressed={order ? order.includes(e.id) : undefined}
                onClick={() => onPick(e)}
              >
                <ExerciseMedia exercise={e} variant="thumb" className="h-[54px] w-[54px] shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{e.name}</span>
                  <span className="block truncate text-[14px] text-dim">
                    {[e.primary.map(term).join(', '), e.equipment.map(term).join(', ')].filter(Boolean).join(SEP)}
                  </span>
                </span>
                {order ? (
                  order.includes(e.id) ? (
                    <span className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue font-label text-[15px] font-bold text-white">
                      {order.indexOf(e.id) + 1}
                    </span>
                  ) : (
                    <span className="mr-1 h-7 w-7 shrink-0 rounded-full bg-white/10" />
                  )
                ) : picked?.has(e.id) ? (
                  <span className="label pr-1 text-chalk">{t('library.added')}</span>
                ) : (
                  hasMotion(e) && <span className="label pr-1" title={t('library.animated')}>▶</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {results.length > limit && (
        <button className="btn mt-3 w-full" onClick={() => setLimit(limit + PAGE * 2)}>
          {t('library.more')}
        </button>
      )}
    </div>
  )
}
