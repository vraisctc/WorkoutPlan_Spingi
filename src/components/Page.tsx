import { useRef, useState, type ReactNode } from 'react'
import { cameBack, cameForward } from '../lib/back'
import { useNavigationType } from 'react-router-dom'
import { enterClass, usePanelNav } from '../lib/panel'
import { useT } from '../lib/i18n'

/**
 * Every screen uses this frame, so titles, padding and the scroll area line up across tabs:
 * a 56px top bar (back button / actions) and a large display title under it.
 * Content scrolls under the floating nav; the bottom padding keeps the last row reachable.
 */
export function Page({
  title,
  back,
  backTo,
  action,
  children,
  compact,
  lead,
  before,
  titleClassName = 'display',
}: {
  title: ReactNode
  back?: boolean
  /** Where Back goes (replacing this screen) instead of one step back in history. */
  backTo?: string
  /** Left end of the top bar when there is no back button (e.g. the logo on Home). */
  lead?: ReactNode
  /** Shown between the top bar and the large title (e.g. the mascot on Home). */
  before?: ReactNode
  action?: ReactNode
  children: ReactNode
  /** Title in the top bar instead of the large heading (detail screens). */
  compact?: boolean
  /** Type of the large heading (profile themes replace the base display face). */
  titleClassName?: string
}) {
  const { back: goBack } = usePanelNav()
  const t = useT()
  const root = useRef<HTMLDivElement>(null)
  const navType = useNavigationType()
  const [enter] = useState(() => enterClass(navType, cameBack() ? 'page-back-in' : cameForward() ? 'page-fwd-in' : 'page-in'))
  return (
    <div ref={root} className={`${enter} mx-auto min-h-dvh max-w-xl px-4 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+48px)]`}>
      <header className="pt-safe sticky top-0 z-20 -mx-4 bg-ink/80 px-4 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2">
          {back ? (
            <button className="btn btn-bar" onClick={() => goBack(backTo, root.current, backTo ? { replace: true } : undefined)}>
              ‹ {t('back')}
            </button>
          ) : (
            lead
          )}
          {compact ? <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1> : <span className="flex-1" />}
          {action}
        </div>
      </header>
      {before}
      {!compact && <h1 className={`${titleClassName} mt-2 mb-4 truncate text-[34px]`}>{title}</h1>}
      {children}
    </div>
  )
}

export function Empty({ title, children, className = 'glass' }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`${className} px-4 py-7 text-center`}>
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mt-2 text-dim">{children}</div>}
    </div>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p role="alert" className="mt-3 rounded-[12px] bg-warn/15 px-4 py-3 text-[15px] text-warn">
      {error instanceof Error ? error.message : String(error)}
    </p>
  )
}

/** Placeholder rows while the first load runs, sized like the real content so nothing jumps. */
export function Skeleton({ rows = 3, height = 84, className = 'glass' }: { rows?: number; height?: number; className?: string }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${className} animate-pulse opacity-60`} style={{ height }} />
      ))}
    </div>
  )
}
