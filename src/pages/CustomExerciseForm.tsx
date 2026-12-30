import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorNote, Page } from '../components/Page'
import { db } from '../lib/db'
import { CUSTOM_PREFIX, facets } from '../lib/exercises'
import { useExercises, useVideoSrc } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { MAX_VIDEO_MB, deleteCustomExercise, saveCustomExercise } from '../lib/repo'
import { cx, uid } from '../lib/util'

export default function CustomExerciseForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const { all } = useExercises()
  const { t, term } = useI18n()
  const existing = useQuery({ queryKey: ['custom', id], queryFn: () => db.customExercises.get(id!).then((x) => x ?? null), enabled: !!id })
  const [name, setName] = useState('')
  const [primary, setPrimary] = useState<string[]>([])
  const [equipment, setEquipment] = useState<string[]>([])
  const [steps, setSteps] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  const savedVideo = useVideoSrc(existing.data?.videoUrl)
  const f = useMemo(() => facets(all), [all])

  useEffect(() => {
    const e = existing.data
    if (!e) return
    setName(e.name)
    setPrimary(e.primary)
    setEquipment(e.equipment)
    setSteps(e.instructions.join('\n'))
  }, [existing.data])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const save = useMutation({
    mutationFn: () =>
      saveCustomExercise(
        {
          id: id ?? uid(),
          name: name.trim(),
          primary,
          equipment,
          instructions: steps.split('\n').map((s) => s.trim()).filter(Boolean),
          videoUrl: existing.data?.videoUrl,
        },
        file,
      ),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['custom-exercises'] })
      nav('/exercise/' + encodeURIComponent(CUSTOM_PREFIX + c.id), { replace: true })
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteCustomExercise(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-exercises'] })
      nav('/library', { replace: true })
    },
  })

  const video = preview ?? savedVideo
  return (
    <Page title={id ? t('custom.titleEdit') : t('custom.titleNew')} back compact>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <label className="mt-2 block">
          <span className="label">{t('custom.name')}</span>
          <input className="field mt-1" required value={name} placeholder={t('custom.namePh')} onChange={(e) => setName(e.target.value)} />
        </label>

        <div className="mt-4">
          <span className="label">{t('custom.video')}</span>
          {video ? (
            <video src={video} className="mt-1 aspect-[4/3] w-full rounded-md bg-black object-contain" controls muted playsInline loop />
          ) : (
            <p className="mt-1 text-[15px] text-dim">{t('custom.videoHint')}</p>
          )}
          <label className="btn mt-2 w-full">
            {video ? t('custom.replaceVideo') : t('custom.recordVideo')}
            <input
              type="file"
              accept="video/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const v = e.target.files?.[0]
                if (v && v.size > MAX_VIDEO_MB * 1024 * 1024) return alert(t('custom.tooBig', { mb: MAX_VIDEO_MB }))
                setFile(v ?? null)
              }}
            />
          </label>
        </div>

        <Picker label={t('custom.primary')} options={f.muscles} value={primary} onChange={setPrimary} term={term} />
        <Picker label={t('custom.equipment')} options={f.equipment} value={equipment} onChange={setEquipment} term={term} />

        <label className="mt-4 block">
          <span className="label">{t('custom.steps')}</span>
          <textarea className="field mt-1" rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={t('custom.stepsPh')} />
        </label>

        <ErrorNote error={save.error ?? remove.error} />
        <button className="btn btn-primary mt-6 w-full" disabled={save.isPending || !name.trim()}>
          {save.isPending ? (file ? t('custom.uploading') : t('saving')) : t('custom.save')}
        </button>
        {id && (
          <button type="button" className="btn btn-ghost mt-2 w-full text-warn" onClick={() => confirm(t('custom.confirmDelete')) && remove.mutate()}>
            {t('custom.delete')}
          </button>
        )}
      </form>
    </Page>
  )
}

function Picker({ label, options, value, onChange, term }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void; term: (v: string) => string }) {
  return (
    <div className="mt-4">
      <span className="label">{label}</span>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o)
          return (
            <button type="button" key={o} className={cx('chip')} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>
              {term(o)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
