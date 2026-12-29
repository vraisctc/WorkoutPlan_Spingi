import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

export function Page({ title, back, action, children }: { title: ReactNode; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const nav = useNavigate()
  return (
    <div className="mx-auto max-w-xl px-4 pb-32">
      <header className="pt-safe sticky top-0 z-20 -mx-4 flex items-center gap-2 bg-ink/95 px-4 pb-2 backdrop-blur">
        {back && (
          <button className="btn btn-ghost -ml-3 px-3" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label="Back">
            ‹ Back
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight">{title}</h1>
        {action}
      </header>
      {children}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-dim">{children}</div>}
    </div>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  return <p className="mt-3 rounded-md bg-warn/15 px-3 py-2 text-sm text-warn">{error instanceof Error ? error.message : String(error)}</p>
}
