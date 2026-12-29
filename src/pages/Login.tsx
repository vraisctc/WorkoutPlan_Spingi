import { useState } from 'react'
import { ErrorNote } from '../components/Page'
import { supabase } from '../lib/supabase'

/**
 * Email + password sign-in. No email links involved: on iPhone a link opens Safari,
 * whose login does not carry over to the app installed on the Home Screen.
 * Requires "Confirm email" to be off in Supabase (Authentication → Sign In / Providers → Email).
 */
export default function Login({ reason }: { reason?: string }) {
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
    if (signup && !r.data.session) setNote('Account created, but Supabase is waiting for email confirmation. Ask your coach to turn off "Confirm email".')
  }

  return (
    <div className="pt-safe mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 pb-16">
      <p className="label">Coach</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">{signup ? 'Create your account.' : 'Train smarter.'}</h1>
      <p className="mt-2 text-dim">{reason ?? 'Build programs, share them with clients, log every set.'}</p>

      <form className="mt-8" onSubmit={submit}>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label mt-3 block" htmlFor="password">Password</label>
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
        {signup && <p className="mt-1 text-xs text-faint">At least 8 characters.</p>}
        <button className="btn btn-accent mt-4 w-full" disabled={busy}>
          {busy ? '…' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <button
        type="button"
        className="btn btn-ghost mt-2 w-full text-sm"
        onClick={() => {
          setMode(signup ? 'signin' : 'signup')
          setError(null)
          setNote('')
        }}
      >
        {signup ? 'I already have an account' : 'New here? Create an account'}
      </button>
      {note && <p className="mt-3 rounded-md bg-floor px-3 py-2 text-sm text-dim">{note}</p>}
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
