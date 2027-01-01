import type { TimerMode } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { haptic } from '../lib/haptics'
import { cx } from '../lib/util'

/** Off / Start next right away / Wait for my tap: the player's timer sheet. */
export function TimerModePicker({ mode, onChange }: { mode: TimerMode; onChange: (m: TimerMode) => void }) {
  const { t } = useI18n()
  return (
    <div>
      <p className="mb-3 text-[15px] text-dim">{t('timer.hint')}</p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('timer.title')}>
        {(['off', 'auto', 'wait'] as const).map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} className={cx('tile flex h-[52px] items-center px-4 text-left text-[17px]', mode === m && 'is-selected font-semibold')} onClick={() => (haptic('tap'), onChange(m))}>
            {t(`timer.${m}`)}
          </button>
        ))}
      </div>
    </div>
  )
}
