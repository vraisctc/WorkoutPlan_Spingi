import { useState } from 'react'
import { ErrorNote } from '../components/Page'
import { supabase } from '../lib/supabase'

/**
 * Email one-time code sign-in. A code (not a magic link) is used on purpose: on iPhone a link
 * opens Safari, whose login does not carry over to the app installed on the Home Screen.
 */
export default function Login({ reason }: { reason?: string }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const run = async (fn: () => Promise<{ error: Error | null }>) => {
    setBusy(true)
    setError(null)
    const { error } = await fn()
    setBusy(false)
    if (error) setError(error)
    return !error
  }

  return (
    <div className="pt-safe mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 pb-16">
      <p className="label">Coach</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">Train smarter.</h1>
      <p className="mt-2 text-dim">{reason ?? 'Build programs, share them with clients, log every set.'}</p>
      {!sent ? (
        <form
          className="mt-8"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await run(() => supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }))) setSent(true)
          }}
        >
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn btn-accent mt-3 w-full" disabled={busy}>
            Email me a code
          </button>
        </form>
      ) : (
        <form
          className="mt-8"
          onSubmit={async (e) => {
            e.preventDefault()
            await run(() => supabase!.auth.verifyOtp({ email, token: code.trim(), type: 'email' }))
          }}
        >
          <label className="label" htmlFor="code">Code sent to {email}</label>
          <input
            id="code"
            className="field mt-1 text-center font-mono text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="btn btn-accent mt-3 w-full" disabled={busy}>
            Sign in
          </button>
          <button type="button" className="btn btn-ghost mt-1 w-full text-sm" onClick={() => setSent(false)}>
            Use a different email
          </button>
        </form>
      )}
      <ErrorNote error={error} />
    </div>
  )
}
