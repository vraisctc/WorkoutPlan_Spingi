import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { CustomiseProfile } from '../components/CustomiseProfile'
import { PanelLink } from '../components/PanelLink'
import { ErrorNote, Page } from '../components/Page'
import { ProfileThemeProvider } from '../components/ProfileTheme'
import { FramedAvatar, StatTiles, ThemeBanner, myTheme } from '../components/ProfileView'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { haptic } from '../lib/haptics'
import { useI18n } from '../lib/i18n'
import { createInvite, getStats, updateProfile, uploadAvatar } from '../lib/repo'
import type { Profile as ProfileT } from '../lib/types'
import { shareOrCopy } from './ShareSheet'

/**
 * Your profile, in the theme you picked (Customise profile). Settings, sign out, delete and credits
 * live behind the gear (/profile/settings), always in the base design.
 */
export default function Profile() {
  const { cloud, session, profile } = useAuth()
  const { t } = useI18n()
  const finishedHere = useLiveQuery(() => db.sessions.filter((s) => !!s.finishedAt).count())
  const stats = useQuery({ queryKey: ['stats', finishedHere], queryFn: getStats })
  const [customise, setCustomise] = useState(false)
  const mine = myTheme(profile)

  return (
    <>
      <ProfileThemeProvider themeId={mine.theme} accentId={mine.accent}>
        <Page title={t('profile.title')} titleClassName="pth-display pth-text" action={<SettingsButton />}>
          <div className="pth-text">
            {profile && <Header profile={profile} email={session?.user.email} />}
            <StatTiles
              t={t}
              className="mt-5"
              stats={stats.data}
              links={{ following: cloud ? '/profile/following' : undefined, followers: cloud ? '/profile/followers' : undefined, workoutsDone: '/profile/history' }}
            />
            {cloud ? <FollowLink /> : <p className="pth-card pth-dim mt-3 px-4 py-3 text-[15px]">{t('profile.onDevice')}</p>}
            <button
              className="btn pth-btn mt-3 w-full"
              onClick={() => {
                haptic('tap')
                setCustomise(true)
              }}
            >
              {t('profile.customise')}
            </button>
          </div>
        </Page>
      </ProfileThemeProvider>
      {/* Outside the provider: its previews are providers of their own, and providers must not nest. */}
      {profile && <CustomiseProfile open={customise} onClose={() => setCustomise(false)} profile={profile} email={session?.user.email} stats={stats.data} />}
    </>
  )
}

/** Gear at the right of the top bar: opens Settings. Base SPINGI, like the rest of the top bar. */
function SettingsButton() {
  const { t } = useI18n()
  return (
    <PanelLink to="/profile/settings" className="btn btn-bar w-11 px-0" aria-label={t('profile.settings')}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    </PanelLink>
  )
}

/** Photo (tap to change) and name (edit in place). */
function Header({ profile, email }: { profile: ProfileT; email?: string }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(profile.displayName)
  useEffect(() => setName(profile.displayName), [profile.displayName])
  const refresh = () => qc.invalidateQueries({ queryKey: ['profile'] })
  const photo = useMutation({ mutationFn: uploadAvatar, onSuccess: refresh })
  const save = useMutation({ mutationFn: () => updateProfile({ displayName: name.trim() }), onSuccess: refresh })
  const dirty = name.trim() !== profile.displayName && name.trim().length > 0

  return (
    <>
      <ThemeBanner />
      <section className="pth-header flex items-center gap-4">
        <button
          className="relative shrink-0 rounded-full active:opacity-80"
          onClick={() => input.current?.click()}
          aria-label={t('profile.changePhoto')}
          disabled={photo.isPending}
        >
          <FramedAvatar
            name={name || email || '?'}
            url={profile.avatarUrl}
            size={88}
            dim={photo.isPending}
            badge={
              <span className="pth-badge absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full shadow-[0_2px_6px_rgba(0,0,0,.5)]">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
                  <circle cx="12" cy="12.5" r="3.4" />
                </svg>
              </span>
            }
          />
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
              ref={nameField}
              className="pth-display min-w-0 flex-1 bg-transparent text-[28px] leading-none outline-none placeholder:text-[var(--pt-text-dim)]"
              value={name}
              placeholder={t('profile.namePh')}
              aria-label={t('profile.namePh')}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && dirty && save.mutate()}
            />
            {dirty ? (
              <button className="btn btn-sm pth-btn-accent" onClick={() => save.mutate()} disabled={save.isPending}>
                {t('save')}
              </button>
            ) : (
              <button
                className="pth-dim -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                aria-label={t('profile.editName')}
                onClick={() => {
                  const el = nameField.current
                  el?.focus()
                  el?.setSelectionRange(el.value.length, el.value.length)
                }}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 20h4.2L19.3 8.9a2.1 2.1 0 0 0 0-3L18.1 4.7a2.1 2.1 0 0 0-3 0L4 15.8z" />
                  <path d="m13.6 6.2 4.2 4.2" />
                </svg>
              </button>
            )}
          </div>
          {email && <p className="pth-meta mt-1.5 truncate">{email}</p>}
          <ErrorNote error={photo.error ? new Error(t('profile.photoError')) : save.error} />
        </div>
      </section>
    </>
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
      <button className="btn pth-btn w-full" onClick={() => invite.mutate()} disabled={invite.isPending}>
        {t('profile.shareLink')}
      </button>
      {url && (
        <div className="pth-card mt-2 px-4 py-3">
          <p className="pth-label">{t('profile.linkValid')}</p>
          <p className="mt-1 font-mono text-[14px] break-all select-all">{url}</p>
          {note && <p className="pth-meta mt-1">{note}</p>}
        </div>
      )}
      <ErrorNote error={invite.error} />
    </div>
  )
}
