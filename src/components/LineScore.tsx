import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import type { Game, LineScore as LineScoreData } from '@shared/types'
import { t } from '@/i18n'
import { cx } from './ui'

function Cell({ children, wide, on, strong }: { children: ReactNode; wide?: boolean; on?: boolean; strong?: boolean }) {
  return (
    <div
      className={cx(
        'flex h-10 items-center justify-center border-l border-white/[0.06] t-mono text-[19px] leading-none',
        wide ? 'w-12' : 'w-10',
        on && 'bg-[color-mix(in_srgb,var(--volt)_16%,transparent)] text-[#d4ff3a]',
        strong ? 'font-bold text-white' : !on && 'text-[#cfd3d9]'
      )}
    >
      <motion.span key={String(children)} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
        {children}
      </motion.span>
    </div>
  )
}

/** Inning-by-inning board (dot-matrix), current half-inning lit; R H E on the right. */
export function LineScore({ game, linescore }: { game: Game; linescore: LineScoreData }) {
  const count = Math.max(linescore.scheduledInnings, linescore.innings.length)
  const innings = Array.from({ length: count }, (_, i) => linescore.innings[i])
  const current = game.status === 'live' ? game.inning : null
  const cell = (side: 'away' | 'home', i: number) => {
    const inn = innings[i]
    if (!inn) return ''
    const runs = inn[side].runs
    if (runs !== null) return runs
    if (side === 'home' && game.status === 'final' && i === innings.length - 1) return 'X'
    return ''
  }
  const rows = [
    { side: 'away' as const, team: game.away.team },
    { side: 'home' as const, team: game.home.team }
  ]
  return (
    <div className="matrix hud inline-block min-w-full" role="table" aria-label={t('game.linescore')} style={{ ['--edge' as string]: 'rgb(255 255 255 / 0.1)' }}>
      <div className="flex items-center border-b border-white/[0.08]" role="row">
        <div className="w-28 px-4 py-2 t-mono text-[9.5px] tracking-[0.14em] text-[#7b818c]" role="columnheader">
          {t('game.inn')}
        </div>
        {innings.map((_, i) => (
          <div key={i} className="w-10 border-l border-white/[0.06] py-2 text-center t-mono text-[10.5px] text-[#7b818c]" role="columnheader">
            {i + 1}
          </div>
        ))}
        {['R', 'H', 'E'].map((h) => (
          <div key={h} className={cx('w-12 border-l py-2 text-center t-mono text-[10.5px] font-bold text-[#a3a9b3]', h === 'R' ? 'border-white/20' : 'border-white/[0.06]')} role="columnheader">
            {h}
          </div>
        ))}
      </div>
      {rows.map(({ side, team }) => (
        <div key={side} className="flex items-center border-b border-white/[0.05] last:border-b-0" role="row">
          <div className="w-28 truncate px-4 t-cond text-[19px] text-white" role="rowheader">
            {team.abbreviation}
          </div>
          {innings.map((_, i) => (
            <Cell key={i} on={!!current && current.number === i + 1 && (current.half === 'top') === (side === 'away')}>
              {cell(side, i)}
            </Cell>
          ))}
          <div className="border-l border-white/20">
            <Cell wide strong>
              {linescore.totals[side].runs}
            </Cell>
          </div>
          <Cell wide>{linescore.totals[side].hits}</Cell>
          <Cell wide>{linescore.totals[side].errors}</Cell>
        </div>
      ))}
    </div>
  )
}
