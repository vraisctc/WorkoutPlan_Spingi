import { useDeferredValue, useMemo, useState } from 'react'
import { facets, searchExercises } from '../lib/exercises'
import { useExercises } from '../lib/hooks'
import type { Exercise } from '../lib/types'
import { ExerciseMedia } from './ExerciseMedia'

const PAGE = 40

/** Search + filters + list, shared by the Library tab and the "add exercise" picker. */
export function ExerciseList({ onPick, picked }: { onPick: (e: Exercise) => void; picked?: Set<string> }) {
  const { all, mediaBase, isLoading, error } = useExercises()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<string>()
  const [equipment, setEquipment] = useState<string>()
  const [animatedOnly, setAnimatedOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const dq = useDeferredValue(q)
  const f = useMemo(() => facets(all), [all])
  const results = useMemo(
    () => searchExercises(all, { q: dq, muscle, equipment, animatedOnly }),
    [all, dq, muscle, equipment, animatedOnly],
  )

  if (error) return <p className="py-8 text-dim">Could not load exercises. Check your connection and reload.</p>

  return (
    <div>
      <input
        className="field"
        type="search"
        placeholder={`Search ${all.length || ''} exercises`}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setLimit(PAGE)
        }}
      />
      <ChipRow label="Equipment" values={f.equipment} value={equipment} onChange={setEquipment} featured={['Machine', 'Cable Machine', 'Barbell', 'Dumbbell', 'Bodyweight']} />
      <ChipRow label="Muscle" values={f.muscles} value={muscle} onChange={setMuscle} />
      <div className="mt-2 flex items-center justify-between">
        <span className="label">{isLoading ? 'Loading' : `${results.length} results`}</span>
        <button className="chip" aria-pressed={animatedOnly} onClick={() => setAnimatedOnly(!animatedOnly)}>
          Animated only
        </button>
      </div>
      <ul className="mt-2 flex flex-col">
        {results.slice(0, limit).map((e) => (
          <li key={e.id}>
            <button className="flex w-full items-center gap-3 py-2 text-left active:opacity-70" onClick={() => onPick(e)}>
              <ExerciseMedia exercise={e} mediaBase={mediaBase} className="h-14 w-14 shrink-0" animate={false} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.name}</span>
                <span className="block truncate text-[13px] text-dim">
                  {[e.primary.join(', '), e.equipment.join(', ')].filter(Boolean).join(' · ')}
                </span>
              </span>
              {picked?.has(e.id) && <span className="font-mono text-xs text-accent">ADDED</span>}
            </button>
          </li>
        ))}
      </ul>
      {results.length > limit && (
        <button className="btn mt-2 w-full" onClick={() => setLimit(limit + PAGE * 2)}>
          Show more
        </button>
      )}
    </div>
  )
}

function ChipRow(props: { label: string; values: string[]; value?: string; onChange: (v?: string) => void; featured?: string[] }) {
  const ordered = props.featured
    ? [...props.featured.filter((v) => props.values.includes(v)), ...props.values.filter((v) => !props.featured!.includes(v))]
    : props.values
  return (
    <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4" role="group" aria-label={props.label}>
      <button className="chip" aria-pressed={!props.value} onClick={() => props.onChange(undefined)}>
        All {props.label.toLowerCase()}
      </button>
      {ordered.map((v) => (
        <button key={v} className="chip" aria-pressed={props.value === v} onClick={() => props.onChange(props.value === v ? undefined : v)}>
          {v}
        </button>
      ))}
    </div>
  )
}
