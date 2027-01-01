import { useMutation } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { ErrorNote, Page } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { deleteAccount } from '../lib/account'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { HAPTICS_KEY, haptic } from '../lib/haptics'
import { useDefaultRest, useExercises, useSetting, useUnit } from '../lib/hooks'
import { LANGS, useI18n, type Lang } from '../lib/i18n'
import { syncNow } from '../lib/repo'
import { supabase } from '../lib/supabase'
import { cx, formatSec } from '../lib/util'

/** /profile/settings, behind the gear on Profile. Always base SPINGI (never themed). */
export default function Settings() {
  const { cloud, session } = useAuth()
  const { t, lang, setLang } = useI18n()
  const [unit, setUnit] = useUnit()
  const [rest, setRest] = useDefaultRest()
  const [buzz, setBuzz] = useSetting(HAPTICS_KEY, true)
  const { credits } = useExercises()
  const pending = useLiveQuery(() => db.outbox.count()) ?? 0

  return (
    <Page title={t('profile.settings')} back backTo="/profile">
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
        <Row label={t('profile.rest')}>
          <select className="field w-auto py-2" value={rest} onChange={(e) => setRest(Number(e.target.value))}>
            {[45, 60, 90, 120, 150, 180, 240].map((s) => (
              <option key={s} value={s}>
                {formatSec(s)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t('profile.haptics')}>
          <button
            role="switch"
            aria-checked={buzz}
            aria-label={t('profile.haptics')}
            className="flex h-11 items-center"
            onClick={() => {
              if (!buzz) haptic('tap', true)
              setBuzz(!buzz)
            }}
          >
            <span className={cx('switch', buzz && 'is-on')} aria-hidden />
          </button>
        </Row>
        {cloud && session && (
          <Row label={pending ? t('profile.pending', { n: pending }) : t('profile.synced')}>
            <button className="btn btn-sm" onClick={() => void syncNow()} disabled={!pending}>
              {t('profile.syncNow')}
            </button>
          </Row>
        )}
      </div>
      {cloud && session && (
        <button className="btn btn-ghost mt-3 w-full" onClick={() => supabase!.auth.signOut()}>
          {t('profile.signOut')}
        </button>
      )}
      {(!cloud || session) && <DeleteAccount cloud={cloud} />}

      <h2 className="label mt-8 mb-2">{t('profile.credits')}</h2>
      <p className="text-[15px] font-semibold text-chalk">{t('profile.creator')}</p>
      <Credits lines={[...credits, t('profile.creditsIt'), t('profile.inspired')]} />
    </Page>
  )
}

/** The data and inspiration credits, folded under a "More…" button. */
function Credits({ lines }: { lines: string[] }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <button className="btn btn-ghost btn-sm -ml-3 mt-1 text-dim" aria-expanded={false} onClick={() => setOpen(true)}>
        {t('profile.more')}
      </button>
    )
  return (
    <ul className="appear mt-2 flex flex-col gap-1.5 text-[13px] text-faint">
      {lines.map((c) => (
        <li key={c}>{c}</li>
      ))}
    </ul>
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

/**
 * Delete the account (cloud) or erase this phone's data (on-device mode): what goes, then type
 * DELETE / ELIMINA to unlock the button. The app reloads to the sign-in screen afterwards.
 */
function DeleteAccount({ cloud }: { cloud: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const del = useMutation({ mutationFn: deleteAccount, onSuccess: () => location.replace(cloud ? '/?deleted=1' : '/') })
  const word = t('delete.word')
  const ok = typed.trim().toLocaleUpperCase() === word
  const k = cloud ? 'delete' : 'erase'
  const items = cloud
    ? [t('delete.i1'), t('delete.i2'), t('delete.i3'), t('delete.i4'), t('delete.i5')]
    : [t('erase.i1'), t('erase.i2'), t('erase.i3')]
  const close = () => {
    if (del.isPending) return
    setOpen(false)
    setTyped('')
    del.reset()
  }

  return (
    <>
      <button
        className="btn btn-ghost mt-1 w-full text-warn"
        onClick={() => {
          haptic('tap')
          setOpen(true)
        }}
      >
        {t(`${k}.button`)}
      </button>
      <Sheet open={open} onClose={close} title={t(`${k}.title`)}>
        <p className="text-[15px] text-dim">{t(`${k}.intro`)}</p>
        <ul className="mt-3 flex flex-col gap-2 text-[15px]">
          {items.map((i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
              {i}
            </li>
          ))}
        </ul>
        {cloud && <p className="mt-3 text-[14px] text-faint">{t('delete.kept')}</p>}
        <p className="mt-3 text-[15px] font-semibold text-chalk">{t('delete.permanent')}</p>
        <label className="label mt-5 block" htmlFor="confirm-delete">
          {t('delete.type', { word })}
        </label>
        <input
          id="confirm-delete"
          className="field mt-1.5"
          value={typed}
          placeholder={word}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button
          className="btn mt-4 w-full bg-warn font-semibold text-ink disabled:opacity-40"
          disabled={!ok || del.isPending}
          onClick={() => {
            haptic('success')
            del.mutate()
          }}
        >
          {del.isPending ? t('delete.working') : t(`${k}.confirm`)}
        </button>
        <ErrorNote error={del.error} />
      </Sheet>
    </>
  )
}
