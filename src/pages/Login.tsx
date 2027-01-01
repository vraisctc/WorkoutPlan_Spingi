import { useState } from 'react'
import { InstallTile } from '../components/InstallTile'
import { ErrorNote } from '../components/Page'
import { LANGS, useI18n, type T } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { cx } from '../lib/util'

/**
 * Intro (art card → SPINGI wordmark → "Spingiamo!") then email + password sign-in.
 * No email links involved: on iPhone a link opens Safari, whose login does not carry over
 * to the app installed on the Home Screen.
 * Requires "Confirm email" to be off in Supabase (Authentication → Sign In / Providers → Email).
 */
export default function Login({ reason }: { reason?: string }) {
  const [stage, setStage] = useState<'intro' | 'form'>('intro')
  const intro = stage === 'intro'
  const { t, lang, setLang } = useI18n()
  // After "Delete account" the app reloads here with ?deleted=1: say so once.
  const [deleted] = useState(() => {
    const on = new URLSearchParams(location.search).has('deleted')
    if (on) history.replaceState(history.state, '', location.pathname)
    return on
  })

  return (
    <div className="pt-safe pb-safe relative mx-auto flex min-h-dvh max-w-sm flex-col items-center px-6">
      <div className="absolute top-[max(env(safe-area-inset-top),12px)] right-4 z-10 flex rounded-full bg-white/8 p-0.5" role="group" aria-label={t('profile.language')}>
        {LANGS.map((l) => (
          <button
            key={l}
            aria-pressed={l === lang}
            onClick={() => setLang(l)}
            className={cx('h-8 rounded-full px-3 font-label text-[14px] uppercase', l === lang ? 'bg-white/15 text-chalk' : 'text-faint')}
          >
            {l}
          </button>
        ))}
      </div>
      <div className={cx('flex w-full flex-col items-center', intro ? 'flex-1 justify-center' : 'pt-8')}>
        <div
          className={cx('intro-card glass-strong overflow-hidden p-1.5', intro ? 'rounded-[28px]' : 'rounded-[20px]')}
          style={{ width: intro ? 'min(78vw, 300px)' : 116 }}
        >
          <img src="/brand/login.webp" alt="" width={864} height={1152} className={cx('block aspect-[3/4] w-full object-cover', intro ? 'rounded-[22px]' : 'rounded-[15px]')} />
        </div>
        <img
          src="/brand/wordmark.webp"
          alt="SPINGI"
          width={960}
          height={540}
          className={cx('intro-word block mix-blend-screen select-none', intro ? '-my-[6%]' : '-mt-[5%] mb-1')}
          style={{ width: intro ? 'min(86vw, 340px)' : 200 }}
          draggable={false}
        />
      </div>

      {intro ? (
        <div className="intro-cta w-full pt-2 pb-12">
          {deleted && (
            <p className="glass mb-3 px-4 py-3 text-center text-[15px] text-dim" role="status">
              {t('login.deleted')}
            </p>
          )}
          <button className="btn btn-primary h-14 w-full text-lg" onClick={() => setStage('form')} autoFocus>
            {t('login.cta')}
          </button>
        </div>
      ) : (
        <AuthForm reason={reason} />
      )}
    </div>
  )
}

function AuthForm({ reason }: { reason?: string }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [note, setNote] = useState('')
  const signup = mode === 'signup'
  const { t } = useI18n()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNote('')
    const auth = supabase!.auth
    const r = signup
      ? await auth.signUp({ email: email.trim(), password })
      : await auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (r.error) return setError(friendly(r.error.message, t))
    // With email confirmation still on in Supabase, sign-up returns no session.
    if (signup && !r.data.session) setNote(t('login.pending'))
  }

  return (
    <div className="intro-form w-full pt-4 pb-12">
      {/* New people, still in Safari: install first (a Safari sign-in doesn't reach the Home Screen app). */}
      {signup && <InstallTile first />}
      <h1 className="display text-center text-[28px]">{signup ? t('login.create') : t('login.welcome')}</h1>
      <p className="mt-1 text-center text-dim">{reason ?? t('login.tagline')}</p>

      <form className="glass mt-5 px-4 pt-4 pb-4" onSubmit={submit}>
        <label className="label" htmlFor="email">
          {t('login.email')}
        </label>
        <input id="email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label mt-3 block" htmlFor="password">
          {t('login.password')}
        </label>
        <input
          id="password"
          className="field mt-1"
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          minLength={signup ? 8 : undefined}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {signup && <p className="mt-1 text-[13px] text-faint">{t('login.min8')}</p>}
        <button className="btn btn-primary mt-4 w-full" disabled={busy}>
          {busy ? '…' : signup ? t('login.signUp') : t('login.signIn')}
        </button>
      </form>

      <button
        type="button"
        className="btn btn-ghost mt-2 w-full"
        onClick={() => {
          setMode(signup ? 'signin' : 'signup')
          setError(null)
          setNote('')
        }}
      >
        {signup ? t('login.haveAccount') : t('login.newHere')}
      </button>
      {note && <p className="glass mt-3 px-4 py-3 text-[15px] text-dim">{note}</p>}
      <ErrorNote error={error} />
    </div>
  )
}

function friendly(msg: string, t: T) {
  if (/invalid login credentials/i.test(msg)) return t('login.errInvalid')
  if (/already registered/i.test(msg)) return t('login.errRegistered')
  if (/email not confirmed/i.test(msg)) return t('login.errUnconfirmed')
  return msg
}
