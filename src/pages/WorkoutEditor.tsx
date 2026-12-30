import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { prescription } from '../components/WorkoutBits'
import { useAuth } from '../lib/auth'
import { useDefaultRest, useExercises } from '../lib/hooks'
import { deleteWorkout, draftWorkout, getWorkout, saveWorkout } from '../lib/repo'
import type { Workout, WorkoutItem } from '../lib/types'
import { WEEKDAYS, cx, estimateMinutes, uid } from '../lib/util'
import { ShareSheet } from './ShareSheet'

/** /workout/new and /workout/:id/edit. Nothing is stored until Save. */
export default function WorkoutEditor() {
  const { id } = useParams()
  const isNew = !id
  const q = useQuery({
    queryKey: ['workout-edit', id ?? 'new'],
    queryFn: () => (isNew ? draftWorkout() : getWorkout(id!)),
    staleTime: Infinity,
    gcTime: 0,
  })
  if (q.isLoading)
    return (
      <Page title="" back compact>
        <Skeleton rows={4} height={72} />
      </Page>
    )
  if (!q.data || q.data.sharedWithMe)
    return (
      <Page title="Workout" back compact>
        <Empty title={q.data ? 'Shared workouts are read-only' : 'Workout not found'}>{q.data && 'Copy it from the Workouts tab to edit your own version.'}</Empty>
      </Page>
    )
  return <Editor key={q.data.id} initial={q.data} isNew={isNew} />
}

const same = (a: Workout, b: Workout) =>
  JSON.stringify([a.title, a.description, a.weekdays, a.items]) === JSON.stringify([b.title, b.description, b.weekdays, b.items])

function Editor({ initial, isNew }: { initial: Workout; isNew: boolean }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { cloud } = useAuth()
  const [defaultRest] = useDefaultRest()
  const [saved, setSaved] = useState<Workout | null>(isNew ? null : initial)
  const [w, setW] = useState(initial)
  const [picker, setPicker] = useState(false)
  const [share, setShare] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const dirty = !saved || !same(saved, w)
  const canSave = dirty && w.title.trim().length > 0

  // Warn before closing the tab/app with unsaved edits.
  useEffect(() => {
    if (!dirty || (!saved && !w.items.length && !w.title)) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, saved, w])

  const save = useMutation({
    mutationFn: () => saveWorkout({ ...w, title: w.title.trim() }),
    onSuccess: (s) => {
      setSaved(s)
      setW(s)
      qc.setQueryData<Workout[]>(['workouts'], (list) => [s, ...(list ?? []).filter((x) => x.id !== s.id)])
      qc.invalidateQueries({ queryKey: ['workouts'] })
      if (isNew) nav(`/workout/${s.id}/edit`, { replace: true })
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteWorkout(w.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workouts'] })
      nav('/workouts', { replace: true })
    },
  })

  const leave = () => {
    if (dirty && (saved || w.items.length || w.title) && !confirm('Discard your unsaved changes?')) return
    nav(saved ? `/workouts?w=${saved.id}` : '/workouts')
  }
  const addItem = (item: Partial<WorkoutItem> & Pick<WorkoutItem, 'kind'>) =>
    setW((cur) => ({ ...cur, items: [...cur.items, { id: uid(), exerciseRef: '', sets: 3, reps: '10', restSec: defaultRest, ...item }] }))
  const updateItem = (id: string, patch: Partial<WorkoutItem>) =>
    setW((cur) => ({ ...cur, items: cur.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  const removeItem = (id: string) => setW((cur) => ({ ...cur, items: cur.items.filter((i) => i.id !== id) }))

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    setW((cur) => {
      const from = cur.items.findIndex((i) => i.id === e.active.id)
      const to = cur.items.findIndex((i) => i.id === e.over!.id)
      return { ...cur, items: arrayMove(cur.items, from, to) }
    })
  }
  const min = estimateMinutes(w.items)
  let n = 0

  return (
    <div className="page-in mx-auto min-h-dvh max-w-xl px-4 pb-16">
      <header className="pt-safe sticky top-0 z-20 -mx-4 px-4">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink via-ink/90 to-transparent" />
        <div className="flex h-14 items-center gap-2">
          <button className="btn btn-ghost btn-sm -ml-3" onClick={leave}>
            ‹ Back
          </button>
          <span className="meta flex-1 text-center">{save.isPending ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
          {cloud && (
            <button
              className="btn btn-sm"
              disabled={dirty || !saved}
              title={dirty || !saved ? 'Save first to share' : undefined}
              onClick={() => setShare(true)}
            >
              Share
            </button>
          )}
          <button className={cx('btn btn-sm', canSave && 'btn-primary')} disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
            Save
          </button>
        </div>
      </header>

      <ErrorNote error={save.error ?? remove.error} />
      <input
        className="field display mt-2 text-[28px]"
        value={w.title}
        placeholder="Workout name"
        autoFocus={isNew}
        onChange={(e) => setW({ ...w, title: e.target.value })}
      />
      <textarea
        className="field mt-3 min-h-[48px]"
        rows={2}
        value={w.description}
        placeholder="Goal or notes (optional)"
        onChange={(e) => setW({ ...w, description: e.target.value })}
      />

      <div className="mt-4 flex items-center justify-between">
        <span className="label">Days</span>
        {min > 0 && <span className="label text-dim">~{min} min · {w.items.filter((i) => i.kind === 'exercise').length} exercises</span>}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-label="Weekdays">
        {WEEKDAYS.map((d, i) => {
          const on = w.weekdays.includes(i + 1)
          return (
            <button
              key={d}
              aria-pressed={on}
              className="chip px-0 text-center font-mono text-[13px]"
              onClick={() =>
                setW((cur) => ({
                  ...cur,
                  weekdays: cur.weekdays.includes(i + 1) ? cur.weekdays.filter((x) => x !== i + 1) : [...cur.weekdays, i + 1].sort((a, b) => a - b),
                }))
              }
            >
              {d.slice(0, 2)}
            </button>
          )
        })}
      </div>

      <h2 className="label mt-6 mb-2">Exercises</h2>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={w.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-2">
            {w.items.map((item) => (
              <ItemRow
                key={item.id}
                n={item.kind === 'exercise' ? ++n : n}
                item={item}
                open={open === item.id}
                onToggle={() => setOpen(open === item.id ? null : item.id)}
                onChange={(patch) => updateItem(item.id, patch)}
                onRemove={() => removeItem(item.id)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!w.items.length && <p className="glass px-4 py-6 text-center text-dim">Add exercises from the library.</p>}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="btn col-span-2" onClick={() => setPicker(true)}>
          + Exercise
        </button>
        <button className="btn btn-sm" onClick={() => addItem({ kind: 'warmup', label: '5 min easy cardio', sets: 1, reps: '', restSec: 0 })}>
          + Warmup
        </button>
        <button className="btn btn-sm" onClick={() => addItem({ kind: 'divider', label: 'Superset', sets: 0, reps: '', restSec: 0 })}>
          + Divider
        </button>
      </div>

      {saved && (
        <button className="btn btn-ghost mt-10 w-full text-warn" onClick={() => confirm('Delete this workout?') && remove.mutate()}>
          Delete workout
        </button>
      )}

      <Sheet open={picker} onClose={() => setPicker(false)} title="Add exercises">
        <ExerciseList picked={new Set(w.items.map((i) => i.exerciseRef))} onPick={(e) => addItem({ kind: 'exercise', exerciseRef: e.id })} />
      </Sheet>
      {share && saved && <ShareSheet workout={saved} onClose={() => setShare(false)} />}
    </div>
  )
}

function ItemRow(props: {
  n: number
  item: WorkoutItem
  open: boolean
  onToggle: () => void
  onChange: (p: Partial<WorkoutItem>) => void
  onRemove: () => void
}) {
  const { item } = props
  const { byId } = useExercises()
  const ex = byId.get(item.exerciseRef)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }
  const handle = (
    <button className="cursor-grab touch-none px-1.5 py-3 font-mono text-faint" aria-label="Drag to reorder" {...attributes} {...listeners}>
      ⋮⋮
    </button>
  )
  const remove = (
    <button className="px-2 text-faint" onClick={props.onRemove} aria-label="Remove">
      ✕
    </button>
  )

  if (item.kind !== 'exercise')
    return (
      <li ref={setNodeRef} style={style} className="glass flex h-[56px] items-center gap-2 pr-2">
        {handle}
        <span className="label w-16 shrink-0">{item.kind === 'warmup' ? 'Warmup' : 'Divider'}</span>
        <input className="min-w-0 flex-1 bg-transparent outline-none" value={item.label ?? ''} onChange={(e) => props.onChange({ label: e.target.value })} />
        {remove}
      </li>
    )

  return (
    <li ref={setNodeRef} style={style} className={cx('glass', isDragging && 'opacity-90')}>
      <div className="flex h-[72px] items-center gap-2 pr-2">
        {handle}
        {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-[54px] w-[54px] shrink-0" /> : <span className="h-[54px] w-[54px]" />}
        <button className="min-w-0 flex-1 text-left" onClick={props.onToggle}>
          <span className="block truncate font-semibold">
            <span className="mr-2 font-mono text-[13px] text-faint">{props.n}</span>
            {ex?.name ?? 'Unknown exercise'}
          </span>
          <span className="meta block truncate">{prescription(item)}</span>
        </button>
      </div>
      {props.open && (
        <div className="grid grid-cols-4 gap-2 px-3 pb-3">
          <NumField label="Sets" value={item.sets} onChange={(v) => props.onChange({ sets: v })} />
          <TextField label="Reps" value={item.reps} onChange={(v) => props.onChange({ reps: v })} />
          <TextField label="RPE" value={item.rpe ?? ''} onChange={(v) => props.onChange({ rpe: v || undefined })} />
          <NumField label="Rest s" value={item.restSec} step={15} onChange={(v) => props.onChange({ restSec: v })} />
          <div className="col-span-4">
            <TextField label="Target weight" value={item.targetWeight?.toString() ?? ''} inputMode="decimal" onChange={(v) => props.onChange({ targetWeight: v ? Number(v.replace(',', '.')) || 0 : undefined })} />
          </div>
          <label className="col-span-4">
            <span className="label">Notes</span>
            <textarea className="field mt-1" rows={2} value={item.notes ?? ''} placeholder="Tempo, cues, machine setting…" onChange={(e) => props.onChange({ notes: e.target.value || undefined })} />
          </label>
          <button className="btn btn-ghost btn-sm col-span-4 text-warn" onClick={props.onRemove}>
            Remove exercise
          </button>
        </div>
      )}
    </li>
  )
}

function NumField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label>
      <span className="label">{label}</span>
      <input className="field mt-1 px-2 text-center font-mono" type="number" inputMode="numeric" min={0} step={step} value={value} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
    </label>
  )
}

function TextField(props: { label: string; value: string; onChange: (v: string) => void; inputMode?: 'decimal' | 'text' }) {
  return (
    <label>
      <span className="label">{props.label}</span>
      <input className="field mt-1 px-2 text-center font-mono" value={props.value} inputMode={props.inputMode} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  )
}
