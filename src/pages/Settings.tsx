import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { ErrorNote, Page } from '../components/Page'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { useDefaultRest, useExercises, useUnit } from '../lib/hooks'
import { syncNow, updateProfile } from '../lib/repo'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'
import { cx } from '../lib/util'

export default function Settings() {
  const { cloud, session, profile } = useAuth()
  const [unit, setUnit] = useUnit()
  const [rest, setRest] = useDefaultRest()
  const { credits } = useExercises()
  const pending = useLiveQuery(() => db.outbox.count()) ?? 0

  return (
    <Page title="You">
      {cloud && session && profile && <ProfileForm profile={profile} email={session.user.email ?? ''} />}
      {!cloud && (
        <p className="mt-2 rounded-md bg-floor px-3 py-2 text-sm text-dim">
          On-device mode: everything is saved on this phone only. Connect Supabase (see README) to sign in, invite clients and sync.
        </p>
      )}

      <section className="mt-6">
        <h2 className="label mb-2">Training</h2>
        <Row label="Weight unit">
          <Segmented value={unit} options={['kg', 'lb']} onChange={(v) => setUnit(v as 'kg' | 'lb')} />
        </Row>
        <Row label="Default rest for new exercises">
          <Segmented value={String(rest)} options={['60', '90', '120', '180']} onChange={(v) => setRest(Number(v))} suffix="s" />
        </Row>
      </section>

      {cloud && session && (
        <section className="mt-6">
          <h2 className="label mb-2">Sync</h2>
          <Row label={pending ? `${pending} change${pending === 1 ? '' : 's'} waiting to upload` : 'All workouts uploaded'}>
            <button className="btn px-3 py-1.5 text-sm" onClick={() => void syncNow()} disabled={!pending}>
              Sync now
            </button>
          </Row>
          <button className="btn btn-ghost mt-3 w-full text-warn" onClick={() => supabase!.auth.signOut()}>
            Sign out
          </button>
        </section>
      )}

      <section className="mt-8">
        <h2 className="label mb-2">Install on iPhone</h2>
        <p className="text-sm text-dim">Open this page in Safari, tap Share, then Add to Home Screen. It then opens full screen and works offline in the gym.</p>
      </section>

      <section className="mt-8">
        <h2 className="label mb-2">Credits</h2>
        <ul className="flex flex-col gap-1 text-xs text-faint">
          {credits.map((c) => (
            <li key={c}>{c}</li>
          ))}
          <li>Workout flow inspired by My Workouts by Chathushka Imasara (MIT).</li>
        </ul>
      </section>
    </Page>
  )
}

function ProfileForm({ profile, email }: { profile: Profile; email: string }) {
  const qc = useQueryClient()
  const [name, setName] = useState(profile.displayName)
  const [role, setRole] = useState(profile.role)
  useEffect(() => {
    setName(profile.displayName)
    setRole(profile.role)
  }, [profile])
  const save = useMutation({ mutationFn: () => updateProfile({ displayName: name.trim(), role }), onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }) })
  const dirty = name.trim() !== profile.displayName || role !== profile.role
  return (
    <section className="mt-2">
      <p className="font-mono text-xs text-faint">{email}</p>
      <label className="mt-3 block">
        <span className="label">Name your clients see</span>
        <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <Row label="I am a coach">
        <Segmented value={role} options={['client', 'coach']} onChange={(v) => setRole(v as Profile['role'])} />
      </Row>
      {profile.coachId && role === 'client' && <p className="text-xs text-dim">Connected to a coach.</p>}
      {dirty && (
        <button className="btn btn-accent mt-2 w-full" onClick={() => save.mutate()} disabled={save.isPending}>
          Save profile
        </button>
      )}
      <ErrorNote error={save.error} />
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-[15px]">{label}</span>
      {children}
    </div>
  )
}

function Segmented({ value, options, onChange, suffix = '' }: { value: string; options: string[]; onChange: (v: string) => void; suffix?: string }) {
  return (
    <div className="flex rounded-md bg-plate p-0.5">
      {options.map((o) => (
        <button key={o} className={cx('rounded px-2.5 py-1 font-mono text-xs capitalize', o === value ? 'bg-accent font-bold text-accent-ink' : 'text-dim')} onClick={() => onChange(o)}>
          {o}
          {suffix}
        </button>
      ))}
    </div>
  )
}
