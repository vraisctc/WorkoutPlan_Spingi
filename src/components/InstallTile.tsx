import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../lib/i18n'

const KEY = 'install-tile-hidden'
const EVENT = 'spingi:show-install'

/** Running from the Home Screen already? Then there is nothing to teach. */
export const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches

const ua = () => navigator.userAgent
const isIOS = () => /iPhone|iPad|iPod/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isIOSSafari = () => isIOS() && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua())
const isAndroid = () => /Android/.test(ua())

/** Profile → "How to install" brings the tile back. */
export function showInstallTile() {
  localStorage.removeItem(KEY)
  window.dispatchEvent(new Event(EVENT))
}

// iOS-style glyphs, drawn here in the same 1.8 stroke as the nav (no Apple assets copied).
const Glyph = ({ children }: { children: ReactNode }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-[#4f8cff]">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  </span>
)
const ShareGlyph = () => (
  <Glyph>
    <path d="M8.5 9.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2h-1.5" />
    <path d="M12 14.5V3M8.5 6.5 12 3l3.5 3.5" />
  </Glyph>
)
const AddGlyph = () => (
  <Glyph>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </Glyph>
)
const AppGlyph = () => <img src="/icons/pwa-64x64.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-[9px]" />

/**
 * Welcome tile for people still in the browser: a small version of the login art and the three
 * steps to put SPINGI on the Home Screen, each next to the icon they will look for.
 */
export function InstallTile() {
  const { t } = useI18n()
  const [hidden, setHidden] = useState(() => isInstalled() || localStorage.getItem(KEY) === '1')
  useEffect(() => {
    const show = () => setHidden(isInstalled())
    window.addEventListener(EVENT, show)
    return () => window.removeEventListener(EVENT, show)
  }, [])
  if (hidden) return null

  const hide = () => {
    localStorage.setItem(KEY, '1')
    setHidden(true)
  }
  const steps: [ReactNode, string][] = [
    [<ShareGlyph key="s" />, t('install.step1')],
    [<AddGlyph key="a" />, t('install.step2')],
    [<AppGlyph key="o" />, t('install.step3')],
  ]

  return (
    <section className="glass page-in relative mb-4 overflow-hidden p-3" aria-labelledby="install-title">
      <button onClick={hide} aria-label={t('install.hide')} className="absolute top-1 right-1 flex h-10 w-10 items-center justify-center text-faint active:text-chalk">
        <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M2 2l10 10M12 2 2 12" />
        </svg>
      </button>
      <div className="flex gap-3 pr-8">
        <img src="/brand/login.webp" alt="" width={64} height={86} className="h-[86px] w-16 shrink-0 rounded-[10px] object-cover" />
        <div className="min-w-0 pt-0.5">
          <h2 id="install-title" className="display text-[22px] leading-[1.05]">
            {t('install.title')}
          </h2>
          <p className="mt-1.5 text-[14px] leading-snug text-dim">{t('install.sub')}</p>
        </div>
      </div>
      {isIOSSafari() ? (
        <ol className="mt-3 flex flex-col gap-1">
          {steps.map(([icon, text], i) => (
            <li key={i} className="flex h-12 items-center gap-3 rounded-[10px] bg-white/[0.04] pr-3 pl-1.5">
              <span className="w-4 text-center font-mono text-[13px] text-faint">{i + 1}</span>
              {icon}
              <span className="min-w-0 flex-1 text-[15px] leading-tight">{text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 rounded-[10px] bg-white/[0.04] px-3 py-3 text-[15px]">{isAndroid() ? t('install.android') : t('install.safari')}</p>
      )}
    </section>
  )
}
