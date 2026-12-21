import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { LeagueSeasons } from '@shared/types'
import { t } from '@/i18n'
import { usePopover } from '@/lib/usePopover'
import { cx, EASE } from './ui'

/**
 * Season dropdown. Seasons are grouped by decade in a grid, newest first; the
 * current season is marked and is the default.
 */
export function SeasonPicker({
  seasons,
  value,
  onChange,
  accent
}: {
  seasons: LeagueSeasons | undefined
  value: number | undefined
  onChange: (season: number) => void
  accent: string
}) {
  const { open, setOpen, ref } = usePopover()
  const selectedRef = useRef<HTMLButtonElement>(null)
  const list = seasons?.seasons ?? []
  const current = list.find((s) => s.season === value) ?? list[0]
  const decades = new Map<number, typeof list>()
  for (const s of list) {
    const d = Math.floor(s.season / 10) * 10
    decades.set(d, [...(decades.get(d) ?? []), s])
  }

  useEffect(() => {
    if (open) selectedRef.current?.scrollIntoView({ block: 'center' })
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={!seasons}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('season.choose')}
        className={cx('group flex items-stretch border transition-colors', open ? 'border-fg-3' : 'border-line-strong hover:border-fg-3')}
      >
        <span className="flex flex-col justify-center border-r border-line px-3 py-1.5 text-left">
          <span className="label text-[9px]">{t('season.label')}</span>
          <span className="t-display text-[20px] text-fg">{current?.label ?? '····'}</span>
        </span>
        <span className="flex w-9 items-center justify-center text-fg-2" style={open ? { background: accent, color: '#000' } : undefined}>
          <svg viewBox="0 0 12 12" className={cx('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden>
            <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE }}
            role="listbox"
            aria-label={t('season.choose')}
            className="hud absolute right-0 top-[calc(100%+8px)] z-40 max-h-[440px] w-[380px] overflow-y-auto p-3 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)]"
            style={{ ['--edge' as string]: 'var(--line-strong)', background: 'var(--panel-2)' }}
          >
            <div className="label mb-2 flex justify-between px-1 text-[9.5px]">
              <span>{t('season.count', { count: list.length })}</span>
              {list.length > 0 && <span>{`${list.at(-1)!.label} – ${list[0]!.label}`}</span>}
            </div>
            {[...decades.entries()].map(([decade, items]) => (
              <div key={decade} className="flex items-start gap-3 border-t border-line py-2">
                <span className="t-mono w-12 pt-1.5 text-[10.5px] text-fg-3">{decade}s</span>
                <div className="grid flex-1 grid-cols-5 gap-1">
                  {items.map((s) => {
                    const on = s.season === current?.season
                    return (
                      <button
                        key={s.season}
                        ref={on ? selectedRef : undefined}
                        type="button"
                        role="option"
                        aria-selected={on}
                        onClick={() => {
                          onChange(s.season)
                          setOpen(false)
                        }}
                        className={cx('relative py-1.5 t-mono text-[11.5px] transition-colors', on ? 'text-black' : 'text-fg-2 hover:bg-panel-3 hover:text-fg')}
                        style={on ? { background: accent } : undefined}
                        title={s.season === seasons?.current ? t('season.current') : undefined}
                      >
                        {s.label.length > 4 ? s.label.slice(2) : s.label}
                        {s.season === seasons?.current && !on && <span className="absolute right-1 top-1 h-1 w-1 bg-acc" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
