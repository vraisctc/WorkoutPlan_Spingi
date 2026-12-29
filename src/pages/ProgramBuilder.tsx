import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, ErrorNote, Page } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { useAuth } from '../lib/auth'
import { useDefaultRest, useExercises } from '../lib/hooks'
import { copyProgram, deleteProgram, getProgram, saveProgram } from '../lib/repo'
import type { Program, ProgramDay, ProgramItem } from '../lib/types'
import { WEEKDAYS, cx, uid } from '../lib/util'
import { ShareSheet } from './ShareSheet'

export default function ProgramBuilder() {
  const { id } = useParams()
  const q = useQuery({ queryKey: ['program', id], queryFn: () => getProgram(id!).then((p) => p ?? null) })
  if (q.isLoading) return <Page title="" back>{null}</Page>
  if (!q.data) return <Page title="Program" back><Empty title="Program not found" /></Page>
  return <Editor key={q.data.id} initial={q.data} />
}

function Editor({ initial }: { initial: Program }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { isCoach, cloud } = useAuth()
  const [p, setP] = useState(initial)
  const [dayId, setDayId] = useState(initial.days[0]?.id)
  const [picker, setPicker] = useState(false)
  const [share, setShare] = useState(false)
  const [defaultRest] = useDefaultRest()
  const readOnly = !!initial.assigned
  const day = p.days.find((d) => d.id === dayId) ?? p.days[0]

  // Autosave edits after a short pause.
  const save = useMutation({
    mutationFn: saveProgram,
    onSuccess: (saved) => {
      qc.setQueryData(['program', saved.id], saved)
      qc.invalidateQueries({ queryKey: ['programs'] })
    },
  })
  const first = useRef(true)
  useEffect(() => {
    if (readOnly) return
    if (first.current) return void (first.current = false)
    const t = setTimeout(() => save.mutate(p), 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p])

  const copy = useMutation({ mutationFn: () => copyProgram(p, p.title + ' (my copy)'), onSuccess: (c) => nav('/program/' + c.id, { replace: true }) })
  const remove = useMutation({
    mutationFn: () => deleteProgram(p.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['programs'] })
      nav('/programs', { replace: true })
    },
  })

  const setDay = useCallback(
    (fn: (d: ProgramDay) => ProgramDay) => setP((cur) => ({ ...cur, days: cur.days.map((d) => (d.id === day?.id ? fn(d) : d)) })),
    [day?.id],
  )
  const addDay = () => {
    const d: ProgramDay = { id: uid(), name: `Day ${p.days.length + 1}`, weekdays: [], items: [] }
    setP({ ...p, days: [...p.days, d] })
    setDayId(d.id)
  }
  const duplicateDay = () => {
    if (!day) return
    const d = { ...day, id: uid(), name: day.name + ' copy', weekdays: [], items: day.items.map((i) => ({ ...i, id: uid() })) }
    setP({ ...p, days: [...p.days, d] })
    setDayId(d.id)
  }
  const removeDay = () => {
    if (!day || !confirm(`Delete "${day.name}"?`)) return
    const days = p.days.filter((d) => d.id !== day.id)
    setP({ ...p, days })
    setDayId(days[0]?.id)
  }
  const addItem = (item: Partial<ProgramItem> & Pick<ProgramItem, 'kind'>) =>
    setDay((d) => ({ ...d, items: [...d.items, { id: uid(), exerciseRef: '', sets: 3, reps: '10', restSec: defaultRest, ...item }] }))

  return (
    <Page
      title={readOnly ? p.title : <span className="text-dim">{save.isPending ? 'Saving…' : 'Edit program'}</span>}
      back
      action={
        !readOnly && isCoach && cloud && (
          <button className="btn btn-ghost -mr-3 text-accent" onClick={() => setShare(true)}>
            Share
          </button>
        )
      }
    >
      <ErrorNote error={save.error ?? copy.error ?? remove.error} />
      {readOnly ? (
        <>
          {p.description && <p className="text-dim">{p.description}</p>}
          <p className="mt-1 font-mono text-xs text-faint">Assigned by {p.ownerName ?? 'your coach'}</p>
        </>
      ) : (
        <>
          <input className="field mt-1 text-xl font-bold" value={p.title} placeholder="Program name" onChange={(e) => setP({ ...p, title: e.target.value })} />
          <textarea
            className="field mt-2 min-h-[44px] text-sm"
            rows={2}
            value={p.description}
            placeholder="Goal, notes for the client…"
            onChange={(e) => setP({ ...p, description: e.target.value })}
          />
        </>
      )}

      <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
        {p.days.map((d) => (
          <button key={d.id} className="chip" aria-pressed={d.id === day?.id} onClick={() => setDayId(d.id)}>
            {d.name || 'Untitled'}
          </button>
        ))}
        {!readOnly && (
          <button className="chip text-accent" onClick={addDay}>
            + Day
          </button>
        )}
      </div>

      {day ? (
        <DayEditor
          day={day}
          readOnly={readOnly}
          setDay={setDay}
          onStart={() => nav(`/workout/${p.id}/${day.id}`)}
          onDuplicate={duplicateDay}
          onRemove={removeDay}
          onAddExercise={() => setPicker(true)}
          onAddWarmup={() => addItem({ kind: 'warmup', label: '5 min easy cardio', sets: 1, reps: '', restSec: 0 })}
          onAddDivider={() => addItem({ kind: 'divider', label: 'Superset', sets: 0, reps: '', restSec: 0 })}
        />
      ) : (
        <Empty title="No days yet" />
      )}

      <div className="mt-10 flex flex-col gap-2">
        {readOnly && (
          <button className="btn w-full" onClick={() => copy.mutate()} disabled={copy.isPending}>
            Make my own editable copy
          </button>
        )}
        {!readOnly && (
          <button className="btn btn-ghost w-full text-warn" onClick={() => confirm('Delete this program?') && remove.mutate()}>
            Delete program
          </button>
        )}
      </div>

      <Sheet open={picker} onClose={() => setPicker(false)} title={`Add to ${day?.name ?? ''}`}>
        <ExerciseList
          picked={new Set(day?.items.map((i) => i.exerciseRef))}
          onPick={(e) => addItem({ kind: 'exercise', exerciseRef: e.id })}
        />
      </Sheet>
      {share && <ShareSheet program={p} onClose={() => setShare(false)} />}
    </Page>
  )
}

interface DayProps {
  day: ProgramDay
  readOnly: boolean
  setDay: (fn: (d: ProgramDay) => ProgramDay) => void
  onStart: () => void
  onDuplicate: () => void
  onRemove: () => void
  onAddExercise: () => void
  onAddWarmup: () => void
  onAddDivider: () => void
}

function DayEditor({ day, readOnly, setDay, ...a }: DayProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const [open, setOpen] = useState<string | null>(null)
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    setDay((d) => {
      const from = d.items.findIndex((i) => i.id === e.active.id)
      const to = d.items.findIndex((i) => i.id === e.over!.id)
      return { ...d, items: arrayMove(d.items, from, to) }
    })
  }
  const updateItem = (id: string, patch: Partial<ProgramItem>) =>
    setDay((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  const removeItem = (id: string) => setDay((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }))
  const exerciseCount = day.items.filter((i) => i.kind === 'exercise').length

  return (
    <section className="mt-3">
      {!readOnly && (
        <input className="field font-semibold" value={day.name} placeholder="Day name (Push, Legs…)" onChange={(e) => setDay((d) => ({ ...d, name: e.target.value }))} />
      )}
      <div className="mt-2 flex gap-1" role="group" aria-label="Scheduled weekdays">
        {WEEKDAYS.map((w, i) => {
          const on = day.weekdays.includes(i + 1)
          return (
            <button
              key={w}
              disabled={readOnly}
              aria-pressed={on}
              className={cx('flex-1 rounded-md py-1.5 font-mono text-xs', on ? 'bg-accent font-bold text-accent-ink' : 'bg-plate text-faint', readOnly && !on && 'opacity-50')}
              onClick={() => setDay((d) => ({ ...d, weekdays: on ? d.weekdays.filter((x) => x !== i + 1) : [...d.weekdays, i + 1].sort() }))}
            >
              {w.slice(0, 2)}
            </button>
          )
        })}
      </div>

      <button className="btn btn-accent mt-3 w-full" onClick={a.onStart} disabled={!exerciseCount}>
        Start {day.name || 'workout'}
      </button>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={day.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="mt-4 flex flex-col">
            {day.items.map((item, idx) => (
              <ItemRow
                key={item.id}
                n={day.items.slice(0, idx + 1).filter((i) => i.kind === 'exercise').length}
                item={item}
                readOnly={readOnly}
                open={open === item.id}
                onToggle={() => setOpen(open === item.id ? null : item.id)}
                onChange={(patch) => updateItem(item.id, patch)}
                onRemove={() => removeItem(item.id)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!day.items.length && <p className="py-6 text-center text-sm text-dim">{readOnly ? 'Rest day.' : 'Add exercises from the library.'}</p>}

      {!readOnly && (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button className="btn col-span-3" onClick={a.onAddExercise}>
              + Exercise
            </button>
            <button className="btn text-sm" onClick={a.onAddWarmup}>
              + Warmup
            </button>
            <button className="btn text-sm" onClick={a.onAddDivider}>
              + Divider
            </button>
            <button className="btn text-sm" onClick={a.onDuplicate}>
              Copy day
            </button>
          </div>
          <button className="btn btn-ghost mt-1 w-full text-sm" onClick={a.onRemove}>
            Delete this day
          </button>
        </>
      )}
    </section>
  )
}

function ItemRow(props: {
  n: number
  item: ProgramItem
  readOnly: boolean
  open: boolean
  onToggle: () => void
  onChange: (p: Partial<ProgramItem>) => void
  onRemove: () => void
}) {
  const { item, readOnly } = props
  const { byId, mediaBase } = useExercises()
  const ex = byId.get(item.exerciseRef)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: readOnly })
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }
  const handle = !readOnly && (
    <button
      className="-ml-1 cursor-grab touch-none px-1 py-2 font-mono text-faint"
      aria-label="Drag to reorder"
      {...attributes}
      {...listeners}
    >
      ⋮⋮
    </button>
  )

  if (item.kind === 'divider')
    return (
      <li ref={setNodeRef} style={style} className="flex items-center gap-2 pt-4 pb-1">
        {handle}
        {readOnly ? (
          <span className="label text-accent">{item.label}</span>
        ) : (
          <input className="label flex-1 bg-transparent text-accent outline-none" value={item.label ?? ''} onChange={(e) => props.onChange({ label: e.target.value })} />
        )}
        {!readOnly && (
          <button className="text-sm text-faint" onClick={props.onRemove} aria-label="Remove divider">
            ✕
          </button>
        )}
      </li>
    )

  if (item.kind === 'warmup')
    return (
      <li ref={setNodeRef} style={style} className="flex items-center gap-2 py-2" >
        {handle}
        <span className="label w-14 shrink-0">Warmup</span>
        {readOnly ? (
          <span className="flex-1 text-sm">{item.label}</span>
        ) : (
          <input className="flex-1 bg-transparent text-sm outline-none" value={item.label ?? ''} onChange={(e) => props.onChange({ label: e.target.value })} />
        )}
        {!readOnly && (
          <button className="text-sm text-faint" onClick={props.onRemove} aria-label="Remove warmup">
            ✕
          </button>
        )}
      </li>
    )

  return (
    <li ref={setNodeRef} style={style} className={cx('bg-ink', isDragging && 'opacity-80 shadow-lg')}>
      <div className="flex items-center gap-2 py-2">
        {handle}
        <span className="w-4 shrink-0 text-right font-mono text-xs text-faint">{props.n}</span>
        {ex && (
          <Link to={'/exercise/' + encodeURIComponent(ex.id)} className="shrink-0">
            <ExerciseMedia exercise={ex} mediaBase={mediaBase} className="h-12 w-12" animate={false} />
          </Link>
        )}
        <button className="min-w-0 flex-1 text-left" onClick={props.onToggle}>
          <span className="block truncate font-medium">{ex?.name ?? 'Unknown exercise'}</span>
          <span className="block truncate font-mono text-xs text-dim">{prescription(item)}</span>
          {item.notes && !props.open && <span className="block truncate text-xs text-faint">{item.notes}</span>}
        </button>
      </div>
      {props.open && (
        <div className="mb-3 ml-7 grid grid-cols-4 gap-2 rounded-md bg-floor p-3">
          <NumField label="Sets" value={item.sets} disabled={readOnly} onChange={(v) => props.onChange({ sets: v })} />
          <TextField label="Reps" value={item.reps} disabled={readOnly} onChange={(v) => props.onChange({ reps: v })} />
          <TextField label="RPE" value={item.rpe ?? ''} disabled={readOnly} onChange={(v) => props.onChange({ rpe: v || undefined })} />
          <NumField label="Rest s" value={item.restSec} step={15} disabled={readOnly} onChange={(v) => props.onChange({ restSec: v })} />
          <div className="col-span-4">
            <TextField label="Target weight" value={item.targetWeight?.toString() ?? ''} inputMode="decimal" disabled={readOnly} onChange={(v) => props.onChange({ targetWeight: v ? Number(v) || 0 : undefined })} />
          </div>
          <label className="col-span-4">
            <span className="label">Notes</span>
            <textarea className="field mt-1 text-sm" rows={2} value={item.notes ?? ''} disabled={readOnly} placeholder="Tempo, cues, machine setting…" onChange={(e) => props.onChange({ notes: e.target.value || undefined })} />
          </label>
          {!readOnly && (
            <button className="btn btn-ghost col-span-4 text-sm text-warn" onClick={props.onRemove}>
              Remove exercise
            </button>
          )}
        </div>
      )}
    </li>
  )
}

export function prescription(i: ProgramItem) {
  return [
    `${i.sets} × ${i.reps || '—'}`,
    i.rpe && `RPE ${i.rpe}`,
    i.targetWeight != null && `${i.targetWeight}`,
    i.restSec ? `${i.restSec}s rest` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function NumField({ label, value, onChange, step = 1, disabled }: { label: string; value: number; onChange: (v: number) => void; step?: number; disabled?: boolean }) {
  return (
    <label>
      <span className="label">{label}</span>
      <input
        className="field mt-1 px-2 text-center font-mono"
        type="number"
        inputMode="numeric"
        min={0}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
    </label>
  )
}

function TextField(props: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; inputMode?: 'decimal' | 'text' }) {
  return (
    <label>
      <span className="label">{props.label}</span>
      <input className="field mt-1 px-2 text-center font-mono" value={props.value} inputMode={props.inputMode} disabled={props.disabled} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  )
}
