import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { cx } from '../lib/util'

/** Matches `.sheet.is-closing` in index.css. */
const CLOSE_MS = 220

/**
 * Bottom sheet. Slides up when it opens and back down when it closes: it stays mounted for the
 * closing animation, showing what it showed last (the parent may already have cleared it).
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useT()
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const last = useRef({ title, children })
  if (open) last.current = { title, children }
  const closing = mounted && !open

  useEffect(() => {
    if (!closing) return
    const id = setTimeout(() => setMounted(false), CLOSE_MS)
    return () => clearTimeout(id)
  }, [closing])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', esc)
    }
  }, [open, onClose])
  if (!mounted) return null
  return (
    <div className={cx('sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55', closing && 'is-closing pointer-events-none')} onClick={onClose}>
      <div
        role="dialog"
        aria-label={last.current.title}
        className={cx('sheet glass-strong pb-safe flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-[22px]', closing && 'is-closing')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" />
        <div className="flex items-center justify-between px-4 pt-2 pb-2">
          <h2 className="text-lg font-semibold">{last.current.title}</h2>
          <button className="btn btn-bar" onClick={onClose}>
            {t('done')}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{last.current.children}</div>
      </div>
    </div>
  )
}

/**
 * For a sheet shown while `value` is set: the value to show, kept through the closing animation,
 * and whether the sheet is open. Render the sheet while the first is set; pass the second as `open`.
 */
export function useSheetValue<T>(value: T | null): [T | null, boolean] {
  const [last, setLast] = useState(value)
  if (value && value !== last) setLast(value)
  return [value ?? last, !!value]
}
