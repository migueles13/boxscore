import { motion } from 'framer-motion'
import type { Bases } from '@shared/types'
import { basesLabel } from './MiniDiamond'

/** Infield diagram: lit bases with the runners' surnames (live strip and replay). */
export function Field({ bases, outs }: { bases: Bases; outs: number }) {
  const base = (x: number, y: number, on: boolean) => (
    <motion.rect
      x={x - 9}
      y={y - 9}
      width="18"
      height="18"
      transform={`rotate(45 ${x} ${y})`}
      animate={{ fill: on ? '#d4ff3a' : 'rgba(0,0,0,0)' }}
      stroke={on ? '#d4ff3a' : '#5a606a'}
      strokeWidth={on ? 2 : 1.4}
      style={on ? { filter: 'drop-shadow(0 0 6px #d4ff3a)' } : undefined}
    />
  )
  const name = (p: Bases['first'], x: number, y: number, anchor: 'start' | 'middle' | 'end') =>
    p ? (
      <text x={x} y={y} textAnchor={anchor} className="t-mono" fontSize="10" fill="#eceef1">
        {p.name.split(' ').slice(-1)[0]}
      </text>
    ) : null
  return (
    <svg viewBox="0 0 200 150" className="h-[150px] w-[200px]" role="img" aria-label={basesLabel(bases, outs)}>
      <path d="M100 18 172 90 100 140 28 90Z" fill="none" stroke="rgb(255 255 255 / 0.12)" />
      <path d="M100 140 L100 118" stroke="rgb(255 255 255 / 0.12)" />
      {base(100, 30, !!bases.second)}
      {base(160, 90, !!bases.first)}
      {base(40, 90, !!bases.third)}
      <path d="M93 132h14v6l-7 6-7-6z" fill="#cfd3d9" />
      {name(bases.second, 100, 12, 'middle')}
      {name(bases.first, 196, 116, 'end')}
      {name(bases.third, 4, 116, 'start')}
    </svg>
  )
}

