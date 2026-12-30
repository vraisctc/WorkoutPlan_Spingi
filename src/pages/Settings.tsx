import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { ErrorNote, Page } from '../components/Page'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { useDefaultRest, useExercises, useUnit } from '../lib/hooks'
import { syncNow, updateProfile } from '../lib/repo'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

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
        <p className="glass px-4 py-3 text-[15px] text-dim">
          On-device mode: everything is saved on this phone only. Connect Supabase (see README) to sign in, add friends and sync.
        </p>
      )}

      <h2 className="label mt-6 mb-2">Training</h2>
      <div className="glass px-4">
        <Row label="Weight unit">
          <select className="field w-auto py-2" value={unit} onChange={(e) => setUnit(e.target.value as 'kg' | 'lb')}>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
        </Row>
        <Row label="Default rest">
          <select className="field w-auto py-2" value={rest} onChange={(e) => setRest(Number(e.target.value))}>
            {[45, 60, 90, 120, 150, 180, 240].map((s) => (
              <option key={s} value={s}>
                {s} s
              </option>
            ))}
          </select>
        </Row>
      </div>

      {cloud && session && (
        <>
          <h2 className="label mt-6 mb-2">Sync</h2>
          <div className="glass px-4">
            <Row label={pending ? `${pending} change${pending === 1 ? '' : 's'} waiting` : 'Everything uploaded'}>
              <button className="btn btn-sm" onClick={() => void syncNow()} disabled={!pending}>
                Sync now
              </button>
            </Row>
          </div>
          <button className="btn btn-ghost mt-3 w-full text-warn" onClick={() => supabase!.auth.signOut()}>
            Sign out
          </button>
        </>
      )}

      <h2 className="label mt-8 mb-2">Install on iPhone</h2>
      <p className="text-[15px] text-dim">Open this page in Safari, tap Share, then Add to Home Screen. SPINGI then opens full screen and works offline in the gym.</p>

      <h2 className="label mt-8 mb-2">Credits</h2>
      <ul className="flex flex-col gap-1.5 text-[13px] text-faint">
        {credits.map((c) => (
          <li key={c}>{c}</li>
        ))}
        <li>Workout flow inspired by My Workouts by Chathushka Imasara (MIT).</li>
      </ul>
    </Page>
  )
}

function ProfileForm({ profile, email }: { profile: Profile; email: string }) {
  const qc = useQueryClient()
  const [name, setName] = useState(profile.displayName)
  useEffect(() => setName(profile.displayName), [profile])
  const save = useMutation({
    mutationFn: () => updateProfile({ displayName: name.trim() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }),
  })
  const dirty = name.trim() !== profile.displayName && name.trim().length > 0
  return (
    <section>
      <p className="label">{email}</p>
      <label className="mt-3 block">
        <span className="label">Name your friends see</span>
        <div className="mt-1 flex gap-2">
          <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} />
          {dirty && (
            <button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
              Save
            </button>
          )}
        </div>
      </label>
      <ErrorNote error={save.error} />
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[56px] items-center justify-between gap-3">
      <span>{label}</span>
      {children}
    </div>
  )
}
