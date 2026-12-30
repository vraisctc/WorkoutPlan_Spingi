import { useState } from 'react'
import { ErrorNote } from '../components/Page'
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

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-sm flex-col items-center px-6">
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
          <button className="btn btn-primary h-14 w-full text-lg" onClick={() => setStage('form')} autoFocus>
            Spingiamo!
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
    if (r.error) return setError(friendly(r.error.message))
    // With email confirmation still on in Supabase, sign-up returns no session.
    if (signup && !r.data.session) setNote('Account created, but Supabase is waiting for email confirmation. Turn off "Confirm email" in Supabase.')
  }

  return (
    <div className="intro-form w-full pt-4 pb-12">
      <h1 className="display text-center text-[28px]">{signup ? 'Create your account' : 'Welcome back'}</h1>
      <p className="mt-1 text-center text-dim">{reason ?? 'Build workouts, share them with friends, log every set.'}</p>

      <form className="glass mt-5 px-4 pt-4 pb-4" onSubmit={submit}>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input id="email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label mt-3 block" htmlFor="password">
          Password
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
        {signup && <p className="mt-1 text-[13px] text-faint">At least 8 characters.</p>}
        <button className="btn btn-primary mt-4 w-full" disabled={busy}>
          {busy ? '…' : signup ? 'Create account' : 'Sign in'}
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
        {signup ? 'I already have an account' : 'New here? Create an account'}
      </button>
      {note && <p className="glass mt-3 px-4 py-3 text-[15px] text-dim">{note}</p>}
      <ErrorNote error={error} />
    </div>
  )
}

function friendly(msg: string) {
  if (/invalid login credentials/i.test(msg)) return 'Wrong email or password.'
  if (/already registered/i.test(msg)) return 'That email already has an account. Sign in instead.'
  if (/email not confirmed/i.test(msg)) return 'This account is waiting for email confirmation. Turn off "Confirm email" in Supabase.'
  return msg
}
