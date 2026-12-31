import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { Sheet, useSheetValue } from '../components/Sheet'
import { circuitDose, prescription, workoutMeta } from '../components/WorkoutBits'
import { useAuth } from '../lib/auth'
import { goBack } from '../lib/back'
import { useDefaultRest, useExercises, useUnit } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { deleteWorkout, draftWorkout, getWorkout, saveWorkout } from '../lib/repo'
import type { Exercise, TimerMode, Workout, WorkoutItem } from '../lib/types'
import { flatExercises } from '../lib/workout'
import { cx, uid } from '../lib/util'
import { ShareSheet } from './ShareSheet'

/** /workout/new and /workout/:id/edit. Nothing is stored until Save. */
export default function WorkoutEditor() {
  const { id } = useParams()
  const isNew = !id
  const { t } = useI18n()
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
      <Page title={t('workouts.title')} back compact>
        <Empty title={q.data ? t('editor.readOnly') : t('editor.notFound')}>{q.data && t('editor.readOnlyBody')}</Empty>
      </Page>
    )
  return <Editor key={q.data.id} initial={q.data} isNew={isNew} />
}

const same = (a: Workout, b: Workout) =>
  JSON.stringify([a.title, a.description, a.weekdays, a.timer ?? 'off', a.items]) === JSON.stringify([b.title, b.description, b.weekdays, b.timer ?? 'off', b.items])

function Editor({ initial, isNew }: { initial: Workout; isNew: boolean }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { cloud } = useAuth()
  const [defaultRest] = useDefaultRest()
  const { t, days } = useI18n()
  const [saved, setSaved] = useState<Workout | null>(isNew ? null : initial)
  const [w, setW] = useState(initial)
  // Exercise picker: add exercises, build a new circuit (ordered multi-select), or add to a circuit.
  const [picker, setPicker] = useState<null | { mode: 'add' } | { mode: 'circuit'; sel: string[] } | { mode: 'into'; circuit: string }>(null)
  const [share, setShare] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const dirty = !saved || !same(saved, w)
  const [shareShown, shareOpen] = useSheetValue(share ? saved : null)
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
    if (dirty && (saved || w.items.length || w.title) && !confirm(t('editor.discard'))) return
    goBack(root.current, () => nav(saved ? `/workouts?w=${saved.id}` : '/workouts'))
  }
  const addItem = (item: Partial<WorkoutItem> & Pick<WorkoutItem, 'kind'>) =>
    setW((cur) => ({ ...cur, items: [...cur.items, { id: uid(), exerciseRef: '', sets: 3, reps: '10', restSec: defaultRest, ...item }] }))
  const updateItem = (id: string, patch: Partial<WorkoutItem>) =>
    setW((cur) => ({ ...cur, items: cur.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  const removeItem = (id: string) => setW((cur) => ({ ...cur, items: cur.items.filter((i) => i.id !== id) }))
  const circuitExercise = (exerciseRef: string): WorkoutItem => ({ id: uid(), kind: 'exercise', exerciseRef, sets: 1, reps: '10', restSec: 0 })
  const addCircuit = (refs: string[]) =>
    addItem({ kind: 'circuit', label: '', sets: 3, reps: '', restSec: 90, restBetweenSec: 15, children: refs.map(circuitExercise) })
  const pick = (e: Exercise) => {
    if (!picker) return
    if (picker.mode === 'add') addItem({ kind: 'exercise', exerciseRef: e.id })
    else if (picker.mode === 'circuit')
      setPicker({ ...picker, sel: picker.sel.includes(e.id) ? picker.sel.filter((x) => x !== e.id) : [...picker.sel, e.id] })
    else
      setW((cur) => ({
        ...cur,
        items: cur.items.map((i) => (i.id === picker.circuit ? { ...i, children: [...(i.children ?? []), circuitExercise(e.id)] } : i)),
      }))
  }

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
  const exCount = flatExercises(w.items).length
  let n = 0

  return (
    <div ref={root} className="page-in mx-auto min-h-dvh max-w-xl px-4 pb-16">
      <header className="pt-safe sticky top-0 z-20 -mx-4 bg-ink/80 px-4 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2">
          <button className="btn btn-bar" onClick={leave}>
            ‹ {t('back')}
          </button>
          <span className="meta flex-1 text-center">{save.isPending ? t('saving') : dirty ? t('editor.unsaved') : t('editor.saved')}</span>
          {cloud && (
            <button
              className="btn btn-bar"
              disabled={dirty || !saved}
              title={dirty || !saved ? t('editor.saveFirst') : undefined}
              onClick={() => setShare(true)}
            >
              {t('share')}
            </button>
          )}
          <button className={cx('btn btn-bar', canSave && 'btn-primary')} disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
            {t('save')}
          </button>
        </div>
      </header>

      <ErrorNote error={save.error ?? remove.error} />
      <input
        className="field display mt-2 text-[28px]"
        value={w.title}
        placeholder={t('editor.namePh')}
        autoFocus={isNew}
        onChange={(e) => setW({ ...w, title: e.target.value })}
      />
      <textarea
        className="field mt-3 min-h-[48px]"
        rows={2}
        value={w.description}
        placeholder={t('editor.notesPh')}
        onChange={(e) => setW({ ...w, description: e.target.value })}
      />

      <div className="mt-4 flex items-center justify-between">
        <span className="label">{t('editor.days')}</span>
        {exCount > 0 && <span className="label text-dim">{workoutMeta(w, t)}</span>}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-label="Weekdays">
        {days.map((d, i) => {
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

      <TimerChoice mode={w.timer ?? 'off'} onChange={(timer) => setW((cur) => ({ ...cur, timer }))} />

      <h2 className="label mt-6 mb-2">{t('editor.exercises')}</h2>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={w.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-2">
            {w.items.map((item) => (
              <ItemRow
                key={item.id}
                n={item.kind === 'exercise' || item.kind === 'circuit' ? ++n : n}
                item={item}
                open={open === item.id}
                onToggle={() => setOpen(open === item.id ? null : item.id)}
                onChange={(patch) => updateItem(item.id, patch)}
                onRemove={() => removeItem(item.id)}
                onAddTo={() => setPicker({ mode: 'into', circuit: item.id })}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!w.items.length && <p className="glass px-4 py-6 text-center text-dim">{t('editor.emptyList')}</p>}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button className="btn col-span-3" onClick={() => setPicker({ mode: 'add' })}>
          {t('editor.addExercise')}
        </button>
        <button className="btn btn-sm" onClick={() => addItem({ kind: 'warmup', label: t('editor.warmupDefault'), sets: 1, reps: '', restSec: 0 })}>
          {t('editor.addWarmup')}
        </button>
        <button className="btn btn-sm" onClick={() => addItem({ kind: 'divider', label: t('editor.dividerDefault'), sets: 0, reps: '', restSec: 0 })}>
          {t('editor.addDivider')}
        </button>
        <button className="btn btn-sm" onClick={() => setPicker({ mode: 'circuit', sel: [] })}>
          {t('editor.addCircuit')}
        </button>
      </div>

      {saved && (
        <button className="btn btn-ghost mt-10 w-full text-warn" onClick={() => confirm(t('editor.confirmDelete')) && remove.mutate()}>
          {t('editor.delete')}
        </button>
      )}

      <Sheet open={!!picker} onClose={() => setPicker(null)} title={picker?.mode === 'circuit' ? t('editor.circuitPick') : t('editor.pickTitle')}>
        <ExerciseList
          picked={new Set(flatExercises(w.items).map((i) => i.exerciseRef))}
          order={picker?.mode === 'circuit' ? picker.sel : undefined}
          onPick={pick}
        />
        {picker?.mode === 'circuit' && (
          <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-[#16171f] via-[#16171f]/95 to-transparent px-4 pt-6 pb-1">
            <button
              className="btn btn-primary w-full"
              disabled={picker.sel.length < 3}
              onClick={() => {
                addCircuit(picker.sel)
                setPicker(null)
              }}
            >
              {t('editor.createCircuit', { n: picker.sel.length })}
            </button>
          </div>
        )}
      </Sheet>
      {shareShown && <ShareSheet workout={shareShown} open={shareOpen} onClose={() => setShare(false)} />}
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
  onAddTo: () => void
}) {
  const { item } = props
  const { byId } = useExercises()
  const { t } = useI18n()
  const [unit] = useUnit()
  const ex = byId.get(item.exerciseRef)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }
  const handle = (
    <button className="cursor-grab touch-none px-1.5 py-3 font-mono text-faint" aria-label={t('editor.drag')} {...attributes} {...listeners}>
      ⋮⋮
    </button>
  )
  const remove = (
    <button className="px-2 text-faint" onClick={props.onRemove} aria-label={t('remove')}>
      ✕
    </button>
  )

  if (item.kind === 'circuit')
    return (
      <li ref={setNodeRef} style={style} className={cx('glass pb-3', isDragging && 'opacity-90')}>
        <CircuitEditor item={item} n={props.n} handle={handle} remove={remove} onChange={props.onChange} onAdd={props.onAddTo} />
      </li>
    )

  if (item.kind !== 'exercise')
    return (
      <li ref={setNodeRef} style={style} className="glass flex h-[56px] items-center gap-2 pr-2">
        {handle}
        <span className="label w-16 shrink-0">{item.kind === 'warmup' ? t('editor.warmup') : t('editor.divider')}</span>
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
            {ex?.name ?? t('workout.unknown')}
          </span>
          <span className="meta block truncate">{prescription(item, t)}</span>
        </button>
      </div>
      {props.open && (
        <div className="grid grid-cols-4 gap-2 px-3 pb-3">
          <div className="col-span-4">
            <ModeSwitch item={item} onChange={props.onChange} />
          </div>
          <NumField label={t('editor.sets')} value={item.sets} onChange={(v) => props.onChange({ sets: v })} />
          {item.workSec ? (
            <NumField label={t('editor.workSec')} value={item.workSec} step={5} onChange={(v) => props.onChange({ workSec: Math.max(5, v) })} />
          ) : (
            <TextField label={t('editor.reps')} value={item.reps} onChange={(v) => props.onChange({ reps: v })} />
          )}
          <TextField label={t('editor.rpe')} value={item.rpe ?? ''} onChange={(v) => props.onChange({ rpe: v || undefined })} />
          <TextField label={unit} value={item.targetWeight?.toString() ?? ''} inputMode="decimal" onChange={(v) => props.onChange({ targetWeight: v ? Number(v.replace(',', '.')) || 0 : undefined })} />
          <div className="col-span-4 grid grid-cols-2 items-end gap-2">
            <NumField label={t('editor.restSec')} value={item.restSec} step={15} onChange={(v) => props.onChange({ restSec: v })} />
            <NumField label={t('editor.restAfterEx')} value={item.restAfterSec ?? item.restSec} step={15} onChange={(v) => props.onChange({ restAfterSec: v })} />
          </div>
          <label className="col-span-4">
            <span className="label">{t('editor.notes')}</span>
            <textarea className="field mt-1" rows={2} value={item.notes ?? ''} placeholder={t('editor.itemNotesPh')} onChange={(e) => props.onChange({ notes: e.target.value || undefined })} />
          </label>
          <button className="btn btn-ghost btn-sm col-span-4 text-warn" onClick={props.onRemove}>
            {t('editor.removeExercise')}
          </button>
        </div>
      )}
    </li>
  )
}

/** The workout's timer: Off | Auto | On tap, with a line on what the choice does. */
function TimerChoice({ mode, onChange }: { mode: TimerMode; onChange: (m: TimerMode) => void }) {
  const { t } = useI18n()
  const short: Record<TimerMode, string> = { off: t('timer.off'), auto: t('timer.autoShort'), wait: t('timer.waitShort') }
  return (
    <section className="mt-5">
      <h2 className="label mb-2">{t('timer.title')}</h2>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('timer.title')}>
        {(['off', 'auto', 'wait'] as const).map((m) => (
          <button key={m} aria-pressed={mode === m} className="chip text-center" onClick={() => onChange(m)}>
            {short[m]}
          </button>
        ))}
      </div>
      <p className="meta mt-2">{t(`timer.${mode}Hint`)}</p>
    </section>
  )
}

/** Reps | Time: a timed exercise has a work time per set instead of reps. */
function ModeSwitch({ item, onChange, small }: { item: WorkoutItem; onChange: (p: Partial<WorkoutItem>) => void; small?: boolean }) {
  const { t } = useI18n()
  const timed = !!item.workSec
  const chip = cx('chip flex-1 justify-center', small && 'min-h-0 px-2.5 py-1 text-[13px]')
  return (
    <div className="flex gap-1.5" role="group">
      <button className={chip} aria-pressed={!timed} onClick={() => onChange({ workSec: undefined })}>
        {t('editor.modeReps')}
      </button>
      <button className={chip} aria-pressed={timed} onClick={() => onChange({ workSec: item.workSec || 30 })}>
        {t('editor.modeTime')}
      </button>
    </div>
  )
}

/** A circuit: name, rounds and the two rests, then its exercises (reps or time each), reorderable. */
function CircuitEditor(props: {
  item: WorkoutItem
  n: number
  handle: ReactNode
  remove: ReactNode
  onChange: (p: Partial<WorkoutItem>) => void
  onAdd: () => void
}) {
  const { item, onChange } = props
  const { t } = useI18n()
  const { byId } = useExercises()
  const kids = item.children ?? []
  const setKids = (children: WorkoutItem[]) => onChange({ children })
  const patchKid = (id: string, p: Partial<WorkoutItem>) => setKids(kids.map((k) => (k.id === id ? { ...k, ...p } : k)))
  const move = (i: number, by: number) => setKids(arrayMove(kids, i, i + by))
  return (
    <>
      <div className="flex h-[56px] items-center gap-2 pr-2">
        {props.handle}
        <span className="mr-0.5 font-mono text-[13px] text-faint">{props.n}</span>
        <input
          className="min-w-0 flex-1 bg-transparent font-semibold outline-none placeholder:text-chalk"
          value={item.label ?? ''}
          placeholder={t('circuit.title')}
          aria-label={t('editor.circuitName')}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        {props.remove}
      </div>
      <div className="grid grid-cols-3 items-end gap-2 px-3">
        <NumField label={t('editor.rounds')} value={item.sets} onChange={(v) => onChange({ sets: Math.max(1, v) })} />
        <NumField label={t('editor.restBetween')} value={item.restBetweenSec ?? 0} step={5} onChange={(v) => onChange({ restBetweenSec: v })} />
        <NumField label={t('editor.restAfter')} value={item.restSec} step={15} onChange={(v) => onChange({ restSec: v })} />
      </div>
      <ol className="mt-3 flex flex-col gap-1.5 px-2">
        {kids.map((k, i) => {
          const ex = byId.get(k.exerciseRef)
          return (
            <li key={k.id} className="rounded-[12px] bg-white/5 p-2">
              <div className="flex items-center gap-2">
                {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-10 w-10 shrink-0 rounded-[8px]" /> : <span className="h-10 w-10 shrink-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">
                    <span className="mr-1.5 font-mono text-[12px] text-faint">{String.fromCharCode(97 + i)}</span>
                    {ex?.name ?? t('workout.unknown')}
                  </span>
                  <span className="meta block truncate">{circuitDose(k, t)}</span>
                </span>
                <button className="h-9 w-8 text-faint disabled:opacity-30" disabled={i === 0} aria-label={t('editor.moveUp')} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button className="h-9 w-8 text-faint disabled:opacity-30" disabled={i === kids.length - 1} aria-label={t('editor.moveDown')} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button className="h-9 w-8 text-faint disabled:opacity-30" disabled={kids.length <= 3} aria-label={t('remove')} onClick={() => setKids(kids.filter((x) => x.id !== k.id))}>
                  ✕
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1">
                  <ModeSwitch item={k} small onChange={(p) => patchKid(k.id, p)} />
                </div>
                {k.workSec ? (
                  <input
                    className="field w-20 px-2 py-1.5 text-center font-mono"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    step={5}
                    value={k.workSec}
                    aria-label={t('editor.workSec')}
                    onChange={(e) => patchKid(k.id, { workSec: Math.max(5, Number(e.target.value) || 5) })}
                  />
                ) : (
                  <input
                    className="field w-20 px-2 py-1.5 text-center font-mono"
                    value={k.reps}
                    aria-label={t('editor.reps')}
                    onChange={(e) => patchKid(k.id, { reps: e.target.value })}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {kids.length < 3 && <p className="mt-2 px-3 text-[14px] text-warn">{t('editor.circuitMin')}</p>}
      <div className="mt-2 px-2">
        <button className="btn btn-sm w-full" onClick={props.onAdd}>
          {t('editor.addExercise')}
        </button>
      </div>
    </>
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
