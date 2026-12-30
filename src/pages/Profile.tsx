import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { showInstallTile } from '../components/InstallTile'
import { ErrorNote, Page } from '../components/Page'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { useDefaultRest, useExercises, useTimerMode, useUnit, type TimerMode } from '../lib/hooks'
import { LANGS, useI18n, type Lang } from '../lib/i18n'
import { createInvite, getStats, syncNow, updateProfile, uploadAvatar } from '../lib/repo'
import { supabase } from '../lib/supabase'
import type { Profile as ProfileT } from '../lib/types'
import { shareOrCopy } from './ShareSheet'

export default function Profile() {
  const { cloud, session, profile } = useAuth()
  const { t, lang, setLang } = useI18n()
  const [unit, setUnit] = useUnit()
  const [rest, setRest] = useDefaultRest()
  const [timerMode, setTimerMode] = useTimerMode()
  const { credits } = useExercises()
  const pending = useLiveQuery(() => db.outbox.count()) ?? 0
  const finishedHere = useLiveQuery(() => db.sessions.filter((s) => !!s.finishedAt).count())
  const stats = useQuery({ queryKey: ['stats', finishedHere], queryFn: getStats })

  return (
    <Page title={t('profile.title')}>
      {profile && <Header profile={profile} email={session?.user.email} />}
      <dl className="mt-5 grid grid-cols-3 gap-2">
        <Stat label={t('profile.following')} value={stats.data?.following} to={cloud ? '/profile/following' : undefined} />
        <Stat label={t('profile.followers')} value={stats.data?.followers} to={cloud ? '/profile/followers' : undefined} />
        <Stat label={t('profile.workoutsDone')} value={stats.data?.workoutsDone} />
      </dl>
      {cloud ? <FollowLink /> : <p className="glass mt-3 px-4 py-3 text-[15px] text-dim">{t('profile.onDevice')}</p>}

      <h2 className="label mt-8 mb-2">{t('profile.settings')}</h2>
      <div className="glass px-4">
        <Row label={t('profile.language')}>
          <select className="field w-auto py-2" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t('profile.unit')}>
          <select className="field w-auto py-2" value={unit} onChange={(e) => setUnit(e.target.value as 'kg' | 'lb')}>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
        </Row>
        <Row label={t('timer.title')}>
          <select className="field w-auto max-w-[190px] py-2" value={timerMode} onChange={(e) => setTimerMode(e.target.value as TimerMode)}>
            {(['off', 'auto', 'wait'] as const).map((m) => (
              <option key={m} value={m}>
                {t(`timer.${m}`)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t('profile.rest')}>
          <select className="field w-auto py-2" value={rest} onChange={(e) => setRest(Number(e.target.value))}>
            {[45, 60, 90, 120, 150, 180, 240].map((s) => (
              <option key={s} value={s}>
                {s} s
              </option>
            ))}
          </select>
        </Row>
        {cloud && session && (
          <Row label={pending ? t('profile.pending', { n: pending }) : t('profile.synced')}>
            <button className="btn btn-sm" onClick={() => void syncNow()} disabled={!pending}>
              {t('profile.syncNow')}
            </button>
          </Row>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <Link to="/" className="btn btn-ghost flex-1" onClick={showInstallTile}>
          {t('profile.install')}
        </Link>
        {cloud && session && (
          <button className="btn btn-ghost flex-1 text-warn" onClick={() => supabase!.auth.signOut()}>
            {t('profile.signOut')}
          </button>
        )}
      </div>

      <h2 className="label mt-8 mb-2">{t('profile.credits')}</h2>
      <p className="mb-2 text-[15px] font-semibold text-chalk">{t('profile.creator')}</p>
      <ul className="flex flex-col gap-1.5 text-[13px] text-faint">
        {credits.map((c) => (
          <li key={c}>{c}</li>
        ))}
        <li>{t('profile.creditsIt')}</li>
        <li>{t('profile.inspired')}</li>
      </ul>
    </Page>
  )
}

/** Photo (tap to change) and name (edit in place). */
function Header({ profile, email }: { profile: ProfileT; email?: string }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(profile.displayName)
  useEffect(() => setName(profile.displayName), [profile.displayName])
  const refresh = () => qc.invalidateQueries({ queryKey: ['profile'] })
  const photo = useMutation({ mutationFn: uploadAvatar, onSuccess: refresh })
  const save = useMutation({ mutationFn: () => updateProfile({ displayName: name.trim() }), onSuccess: refresh })
  const dirty = name.trim() !== profile.displayName && name.trim().length > 0

  return (
    <section className="flex items-center gap-4">
      <button className="relative shrink-0 rounded-full active:opacity-80" onClick={() => input.current?.click()} aria-label={t('profile.changePhoto')} disabled={photo.isPending}>
        <Avatar name={name || email || '?'} url={profile.avatarUrl} size={88} className={photo.isPending ? 'opacity-50' : ''} />
        <span className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#2a2d38] text-chalk shadow-[0_2px_6px_rgba(0,0,0,.5)]">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
            <circle cx="12" cy="12.5" r="3.4" />
          </svg>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) photo.mutate(f)
          e.target.value = ''
        }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <input
            className="display min-w-0 flex-1 bg-transparent text-[28px] leading-none outline-none placeholder:text-faint"
            value={name}
            placeholder={t('profile.namePh')}
            aria-label={t('profile.namePh')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && dirty && save.mutate()}
          />
          {dirty && (
            <button className="btn btn-primary btn-sm" onClick={() => save.mutate()} disabled={save.isPending}>
              {t('save')}
            </button>
          )}
        </div>
        {email && <p className="meta mt-1.5 truncate">{email}</p>}
        <ErrorNote error={photo.error ? new Error(t('profile.photoError')) : save.error} />
      </div>
    </section>
  )
}

/** Big number over a mono label; tappable when there is a list behind it. */
function Stat({ label, value, to }: { label: string; value?: number; to?: string }) {
  const body = (
    <>
      <dd className="display text-[34px] leading-none">{value ?? '–'}</dd>
      <dt className="label mt-1.5 truncate">{label}</dt>
    </>
  )
  const cls = 'glass flex h-[84px] flex-col justify-center px-3'
  return to ? (
    <Link to={to} className={`${cls} active:opacity-75`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function FollowLink() {
  const { t } = useI18n()
  const [url, setUrl] = useState('')
  const [note, setNote] = useState('')
  const invite = useMutation({
    mutationFn: async () => {
      const u = `${location.origin}/join/${await createInvite()}`
      setUrl(u)
      return shareOrCopy(u, t('profile.inviteText'))
    },
    onSuccess: (r) => setNote(r === 'copied' ? t('profile.linkCopied') : ''),
  })
  return (
    <div className="mt-3">
      <button className="btn w-full" onClick={() => invite.mutate()} disabled={invite.isPending}>
        {t('profile.shareLink')}
      </button>
      {url && (
        <div className="glass mt-2 px-4 py-3">
          <p className="label">{t('profile.linkValid')}</p>
          <p className="mt-1 font-mono text-[14px] break-all select-all">{url}</p>
          {note && <p className="meta mt-1">{note}</p>}
        </div>
      )}
      <ErrorNote error={invite.error} />
    </div>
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
