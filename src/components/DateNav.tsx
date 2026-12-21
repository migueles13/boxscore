import { useMemo } from 'react'
import type { CalendarDay } from '@shared/types'
import { addDays, formatDateLabel } from '@shared/time'
import { t } from '@/i18n'
import { CalendarPicker } from './CalendarPicker'
import { cx } from './ui'

/** Day strip centred on the selected date, arrows, calendar popover and "today". */
export function DateNav({
  date,
  today,
  days,
  onChange
}: {
  date: string
  today: string
  days?: CalendarDay[]
  onChange: (date: string) => void
}) {
  const strip = [-3, -2, -1, 0, 1, 2, 3].map((d) => addDays(date, d))
  const byDate = useMemo(() => new Map(days?.map((d) => [d.date, d])), [days])
  const arrow = 'flex h-[46px] w-9 items-center justify-center border border-line-strong text-fg-2 transition-colors hover:bg-panel-2 hover:text-fg'
  return (
    <div className="flex items-center gap-2 max-md:flex-wrap">
      <button type="button" onClick={() => onChange(addDays(date, -1))} aria-label={t('dates.previous')} className={arrow}>
        ‹
      </button>
      <div className="flex border border-line bg-panel">
        {strip.map((d, i) => {
          const [wd, md] = formatDateLabel(d).split(', ')
          const selected = d === date
          const info = byDate.get(d)
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              aria-pressed={selected}
              className={cx(
                'relative flex h-[44px] w-[70px] flex-col items-center justify-center border-r border-line last:border-r-0 transition-colors max-md:w-[60px]',
                // Phone: three days around the selected one.
                Math.abs(i - 3) > 1 && 'max-md:hidden',
                selected ? 'bg-volt text-volt-ink' : info || !days ? 'text-fg hover:bg-panel-2' : 'text-fg-3 hover:bg-panel-2'
              )}
            >
              <span className={cx('t-mono text-[9.5px] tracking-[0.14em]', !selected && d === today && 'text-acc')}>
                {(d === today ? t('dates.today') : wd!).toUpperCase()}
              </span>
              <span className="t-cond text-[14px]">{md}</span>
              {info && (
                <span
                  className="absolute bottom-[3px] h-[2px] w-4"
                  style={{
                    background: selected ? 'var(--volt-ink)' : info.types.includes('postseason') ? 'var(--gold)' : info.types.includes('spring') ? 'var(--acc)' : 'var(--fg-3)'
                  }}
                />
              )}
            </button>
          )
        })}
      </div>
      <button type="button" onClick={() => onChange(addDays(date, 1))} aria-label={t('dates.next')} className={arrow}>
        ›
      </button>
      <CalendarPicker date={date} today={today} days={days} onChange={onChange} />
      {date !== today && (
        <button type="button" onClick={() => onChange(today)} className="ml-1 px-2 t-cond text-[13px] text-acc hover:text-fg">
          {t('dates.backToToday')}
        </button>
      )}
    </div>
  )
}
