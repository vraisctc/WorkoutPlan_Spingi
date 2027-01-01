import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useNavigationType, useParams } from 'react-router-dom'
import { DurationRow } from '../components/DurationRow'
import { ExerciseList } from '../components/ExerciseList'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { Sheet, useSheetValue } from '../components/Sheet'
import { circuitDose, prescription, workoutMeta } from '../components/WorkoutBits'
import { useAuth } from '../lib/auth'
import { enterClass, usePanelNav } from '../lib/panel'
import { haptic } from '../lib/haptics'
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
  const panel = usePanelNav()
  const navType = useNavigationType()
  const [enter] = useState(() => enterClass(navType, 'page-in'))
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
      panel.back('/workouts', root.current, { replace: true })
    },
  })

  const leave = () => {
    if (dirty && (saved || w.items.length || w.title) && !confirm(t('editor.discard'))) return
    panel.back(saved ? `/workouts?w=${saved.id}` : '/workouts', root.current)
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
    <div ref={root} className={cx(enter, 'mx-auto min-h-dvh max-w-xl px-4 pb-16')}>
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
              className="chip px-0 text-center font-label text-[15px]"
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
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => haptic('tap')} onDragEnd={onDragEnd}>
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
  // Which duration wheel is open (one at a time).
  const [row, setRow] = useState<string | null>(null)
  const toggle = (k: string) => setRow((r) => (r === k ? null : k))
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }
  const handle = (
    <button data-no-haptic className="cursor-grab touch-none px-1.5 py-3 font-label text-faint" aria-label={t('editor.drag')} {...attributes} {...listeners}>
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
        <CircuitEditor item={item} n={props.n} handle={handle} remove={remove} onChange={props.onChange} onAdd={props.onAddTo} row={row} toggle={toggle} />
      </li>
    )

  if (item.kind !== 'exercise')
    return (
      <li ref={setNodeRef} style={style} className="glass">
        <div className="flex h-[56px] items-center gap-2 pr-2">
          {handle}
          <span className="label w-16 shrink-0">{item.kind === 'warmup' ? t('editor.warmup') : t('editor.divider')}</span>
          <input className="min-w-0 flex-1 bg-transparent outline-none" value={item.label ?? ''} onChange={(e) => props.onChange({ label: e.target.value })} />
          {remove}
        </div>
        {item.kind === 'warmup' && (
          <div className="mx-2 mb-2 overflow-hidden rounded-[12px] bg-white/[0.04]">
            <DurationRow
              label={t('editor.time')}
              zero="noTimer"
              value={item.workSec ?? 0}
              open={row === 'time'}
              onToggle={() => toggle('time')}
              onChange={(v) => props.onChange({ workSec: v || undefined })}
            />
          </div>
        )}
      </li>
    )

  return (
    <li ref={setNodeRef} style={style} className={cx('glass', isDragging && 'opacity-90')}>
      <div className="flex h-[72px] items-center gap-2 pr-2">
        {handle}
        {ex ? <ExerciseMedia exercise={ex} variant="thumb" className="h-[54px] w-[54px] shrink-0" /> : <span className="h-[54px] w-[54px]" />}
        <button className="min-w-0 flex-1 text-left" onClick={props.onToggle}>
          <span className="block truncate font-semibold">
            <span className="mr-2 font-label text-[15px] text-faint">{props.n}</span>
            {ex?.name ?? t('workout.unknown')}
          </span>
          <span className="meta block truncate">{prescription(item, t)}</span>
        </button>
      </div>
      {props.open && (
        <div className="appear px-2 pb-3">
          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-[14px] bg-white/[0.04]">
            <SettingRow label={t('editor.goal')}>
              <div className="w-[168px]">
                <ModeSwitch item={item} small onChange={(p) => (setRow(p.workSec ? 'work' : null), props.onChange(p))} />
              </div>
            </SettingRow>
            <SettingRow label={t('editor.sets')}>
              <Stepper value={item.sets} min={1} onChange={(v) => props.onChange({ sets: v })} />
            </SettingRow>
            {item.workSec ? (
              <DurationRow label={t('editor.workSec')} min={5} value={item.workSec} open={row === 'work'} onToggle={() => toggle('work')} onChange={(v) => props.onChange({ workSec: v })} />
            ) : (
              <SettingRow label={t('editor.reps')}>
                <ValueInput value={item.reps} placeholder="8-12" onChange={(v) => props.onChange({ reps: v })} />
              </SettingRow>
            )}
            <SettingRow label={t('editor.weight')}>
              <ValueInput
                value={item.targetWeight?.toString() ?? ''}
                inputMode="decimal"
                suffix={unit}
                onChange={(v) => props.onChange({ targetWeight: v ? Number(v.replace(',', '.')) || 0 : undefined })}
              />
            </SettingRow>
            <DurationRow label={t('editor.restSec')} value={item.restSec} open={row === 'rest'} onToggle={() => toggle('rest')} onChange={(v) => props.onChange({ restSec: v })} />
            <DurationRow
              label={t('editor.restAfterEx')}
              value={item.restAfterSec ?? item.restSec}
              open={row === 'after'}
              onToggle={() => toggle('after')}
              onChange={(v) => props.onChange({ restAfterSec: v })}
            />
            <SettingRow label={t('editor.rpe')}>
              <ValueInput value={item.rpe ?? ''} placeholder="—" onChange={(v) => props.onChange({ rpe: v || undefined })} />
            </SettingRow>
            <label className="block px-3 pt-3 pb-3">
              <span className="text-[15px]">{t('editor.notes')}</span>
              <textarea className="field mt-2" rows={2} value={item.notes ?? ''} placeholder={t('editor.itemNotesPh')} onChange={(e) => props.onChange({ notes: e.target.value || undefined })} />
            </label>
          </div>
          <button className="btn btn-ghost btn-sm mt-2 w-full text-warn" onClick={props.onRemove}>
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
          <button key={m} aria-pressed={mode === m} className="chip text-center" onClick={() => (haptic('tap'), onChange(m))}>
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
      <button className={chip} aria-pressed={!timed} onClick={() => (haptic('tap'), onChange({ workSec: undefined }))}>
        {t('editor.modeReps')}
      </button>
      <button className={chip} aria-pressed={timed} onClick={() => (haptic('tap'), onChange({ workSec: item.workSec || 30 }))}>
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
  row: string | null
  toggle: (k: string) => void
}) {
  const { item, onChange, row, toggle } = props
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
        <span className="mr-0.5 font-label text-[15px] text-faint">{props.n}</span>
        <input
          className="min-w-0 flex-1 bg-transparent font-semibold outline-none placeholder:text-chalk"
          value={item.label ?? ''}
          placeholder={t('circuit.title')}
          aria-label={t('editor.circuitName')}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        {props.remove}
      </div>
      <div className="mx-2 divide-y divide-white/[0.06] overflow-hidden rounded-[14px] bg-white/[0.04]">
        <SettingRow label={t('editor.rounds')}>
          <Stepper value={item.sets} min={1} onChange={(v) => onChange({ sets: v })} />
        </SettingRow>
        <DurationRow label={t('editor.restBetween')} value={item.restBetweenSec ?? 0} open={row === 'short'} onToggle={() => toggle('short')} onChange={(v) => onChange({ restBetweenSec: v })} />
        <DurationRow label={t('editor.restAfter')} value={item.restSec} open={row === 'round'} onToggle={() => toggle('round')} onChange={(v) => onChange({ restSec: v })} />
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
                    <span className="mr-1.5 font-label text-[14px] text-faint">{String.fromCharCode(97 + i)}</span>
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
                  <ModeSwitch item={k} small onChange={(p) => (p.workSec && row !== 'kid:' + k.id && toggle('kid:' + k.id), patchKid(k.id, p))} />
                </div>
                {!k.workSec && (
                  <input
                    className="field w-20 px-2 py-1.5 text-center font-label text-[19px] font-semibold"
                    value={k.reps}
                    aria-label={t('editor.reps')}
                    onChange={(e) => patchKid(k.id, { reps: e.target.value })}
                  />
                )}
              </div>
              {!!k.workSec && (
                <div className="-mx-2 -mb-2 mt-1">
                  <DurationRow
                    label={t('editor.workSec')}
                    min={5}
                    value={k.workSec}
                    open={row === 'kid:' + k.id}
                    onToggle={() => toggle('kid:' + k.id)}
                    onChange={(v) => patchKid(k.id, { workSec: v })}
                  />
                </div>
              )}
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

/** A settings row: label on the left, its control on the right. */
function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 px-3">
      <span className="text-[15px]">{label}</span>
      {children}
    </div>
  )
}

/** − n + */
function Stepper({ value, onChange, min = 0, max = 99 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const { t } = useI18n()
  const set = (v: number) => {
    haptic('tick')
    onChange(Math.min(max, Math.max(min, v)))
  }
  const btn = 'flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-[20px] leading-none active:bg-white/15 disabled:opacity-30'
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btn} aria-label={t('editor.fewer')} disabled={value <= min} onClick={() => set(value - 1)}>
        −
      </button>
      <span className="w-9 text-center font-label text-[22px] font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} aria-label={t('editor.more')} disabled={value >= max} onClick={() => set(value + 1)}>
        +
      </button>
    </div>
  )
}

/** A bare input on the right of a row ("8-12", "60 kg"). */
function ValueInput(props: { value: string; onChange: (v: string) => void; placeholder?: string; suffix?: string; inputMode?: 'decimal' | 'text' }) {
  return (
    <label className="flex items-baseline gap-1">
      <input
        className="w-24 bg-transparent text-right font-label text-[20px] font-semibold outline-none placeholder:text-faint focus:text-blue"
        value={props.value}
        placeholder={props.placeholder ?? '0'}
        inputMode={props.inputMode}
        onFocus={(e) => e.target.select()}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.suffix && <span className="font-label text-[15px] font-semibold text-dim">{props.suffix}</span>}
    </label>
  )
}
