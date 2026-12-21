import { useMemo, useState } from 'react'
import { AnimatePresence, m as motion } from 'framer-motion'
import type { CalendarDay } from '@shared/types'
import { formatMonthDay } from '@shared/time'
import { t } from '@/i18n'
import { usePopover } from '@/lib/usePopover'
import { cx, EASE } from './ui'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const pad = (n: number) => String(n).padStart(2, '0')
const monthKey = (d: string) => d.slice(0, 7)

function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const i = y * 12 + (m - 1) + by
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`
}

/** Days of a month laid out Monday-first, with leading blanks. */
function monthGrid(ym: string): (string | null)[] {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const lead = (first + 6) % 7
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${pad(i + 1)}`)]
}

/**
 * Calendar popover: days with games are lit (count underneath); Spring Training
 * and postseason days get their own colour and a legend.
 */
export function CalendarPicker({
  date,
  today,
  days,
  onChange
}: {
  date: string
  today: string
  days: CalendarDay[] | undefined
  onChange: (date: string) => void
}) {
  const { open, setOpen, ref } = usePopover()
  const [month, setMonth] = useState(monthKey(date))
  const byDate = useMemo(() => new Map(days?.map((d) => [d.date, d])), [days])
  const first = days?.[0]?.date
  const last = days?.at(-1)?.date
  const hasSpring = days?.some((d) => d.types.includes('spring'))
  const hasPost = days?.some((d) => d.types.includes('postseason'))

  const toggle = () => {
    if (!open) setMonth(monthKey(date))
    setOpen(!open)
  }
  const [y, m] = month.split('-').map(Number) as [number, number]

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('dates.pick')}
        className={cx('flex h-[46px] items-center gap-2 border px-3 transition-colors', open ? 'border-volt bg-volt text-volt-ink' : 'border-line-strong text-fg hover:bg-panel-2')}
      >
        <CalendarIcon />
        <span className="t-cond text-[13px] max-md:sr-only">{t('dates.calendar')}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={t('dates.pick')}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="hud absolute left-0 top-[54px] z-40 w-[340px] p-4 max-md:fixed max-md:inset-x-3 max-md:top-28 max-md:w-auto shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)]"
            style={{ ['--edge' as string]: 'var(--line-strong)', background: 'var(--panel-2)' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <button type="button" className="px-2 py-1 text-fg-2 hover:text-fg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('dates.prevMonth')}>
                ‹
              </button>
              <div className="t-cond text-[15px] text-fg">
                {MONTHS[m - 1]} <span className="t-mono text-fg-3">{y}</span>
              </div>
              <button type="button" className="px-2 py-1 text-fg-2 hover:text-fg" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t('dates.nextMonth')}>
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((w) => (
                <div key={w} className="label pb-1 text-center text-[9.5px]">
                  {w}
                </div>
              ))}
              {monthGrid(month).map((d, i) => {
                if (!d) return <div key={`b${i}`} />
                const info = byDate.get(d)
                const selected = d === date
                const kind = info?.types.includes('postseason') ? 'post' : info?.types.includes('spring') ? 'spring' : info ? 'regular' : null
                const colour = kind === 'post' ? 'var(--gold)' : kind === 'spring' ? 'var(--acc)' : 'var(--fg)'
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      onChange(d)
                      setOpen(false)
                    }}
                    aria-pressed={selected}
                    aria-label={`${d}${info ? `, ${t(info.games === 1 ? 'dates.gamesOne' : 'dates.games', { count: info.games })}` : ''}`}
                    className={cx(
                      'relative flex h-10 flex-col items-center justify-center border transition-colors',
                      selected ? 'border-volt bg-volt text-volt-ink' : info ? 'border-line hover:border-line-strong hover:bg-panel-3' : 'border-transparent text-fg-3 hover:bg-panel-3',
                      d === today && !selected && 'border-acc'
                    )}
                  >
                    <span className={cx('t-mono text-[12.5px]', info && !selected && 'font-semibold')} style={info && !selected ? { color: colour } : undefined}>
                      {Number(d.slice(8))}
                    </span>
                    {info && (
                      <span className={cx('t-mono text-[8.5px] leading-none', selected ? 'text-volt-ink' : 'text-fg-3')}>{info.games}</span>
                    )}
                  </button>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3">
              {first && last && (
                <span className="label text-[9.5px]">
                  {t('dates.seasonRange', { from: `${formatMonthDay(first)} ${first.slice(0, 4)}`, to: `${formatMonthDay(last)} ${last.slice(0, 4)}` })}
                </span>
              )}
              {hasSpring && <Legend colour="var(--acc)" label={t('game.springTraining')} />}
              {hasPost && <Legend colour="var(--gold)" label={t('phase.postseason')} />}
            </div>
            <div className="mt-2 flex gap-2">
              {first && (
                <button type="button" className="label hover:text-fg" onClick={() => setMonth(monthKey(first))}>
                  {t('dates.firstDay')}
                </button>
              )}
              {last && (
                <button type="button" className="label hover:text-fg" onClick={() => setMonth(monthKey(last))}>
                  {t('dates.lastDay')}
                </button>
              )}
              <button type="button" className="label ml-auto text-acc hover:text-fg" onClick={() => setMonth(monthKey(today))}>
                {t('dates.today')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Legend({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="label flex items-center gap-1.5 text-[9.5px]">
      <span className="h-1.5 w-1.5" style={{ background: colour }} />
      {label}
    </span>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <rect x="3" y="4.5" width="14" height="12" />
      <path d="M3 8.5h14M7 2.5v4M13 2.5v4" />
      <rect x="6" y="11" width="2.5" height="2.5" fill="currentColor" stroke="none" />
    </svg>
  )
}
