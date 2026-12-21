import type { ReactNode } from 'react'
import type { BatterLine, Boxscore as BoxscoreData, PitcherLine, TeamBoxscore } from '@shared/types'
import { t } from '@/i18n'
import { TeamLogo } from './TeamLogo'
import { PlayerName, cx } from './ui'

const th = 'w-14 px-2 py-2 text-right font-medium'
const td = 'px-2 py-1.5 text-right t-mono text-[12px] text-fg-2'

type Col<T> = { key: string; label: string; cell: (row: T) => ReactNode; className?: string; total?: (box: TeamBoxscore) => ReactNode }

const BATTING: Col<BatterLine>[] = [
  { key: 'AB', label: 'AB', cell: (b) => b.ab, total: (x) => x.totals.ab },
  { key: 'R', label: 'R', cell: (b) => b.r, total: (x) => x.totals.r },
  { key: 'H', label: 'H', cell: (b) => <span className={b.h > 0 ? 'text-fg' : undefined}>{b.h}</span>, total: (x) => x.totals.h },
  { key: 'RBI', label: 'RBI', cell: (b) => b.rbi, total: (x) => x.totals.rbi },
  { key: 'BB', label: 'BB', cell: (b) => b.bb, total: (x) => x.totals.bb },
  { key: 'SO', label: 'SO', cell: (b) => b.so, total: (x) => x.totals.so },
  { key: 'HR', label: 'HR', cell: (b) => <span className={b.hr > 0 ? 'text-acc' : undefined}>{b.hr}</span>, total: (x) => x.totals.hr },
  { key: 'LOB', label: 'LOB', cell: (b) => b.lob, total: (x) => x.totals.lob },
  { key: 'AVG', label: 'AVG', cell: (b) => b.avg ?? '', className: 'text-fg-3' },
  { key: 'OPS', label: 'OPS', cell: (b) => b.ops ?? '', className: 'text-fg-3' }
]

const PITCHING: Col<PitcherLine>[] = [
  { key: 'P.IP', label: 'IP', cell: (p) => p.ip, className: 'text-fg' },
  { key: 'P.H', label: 'H', cell: (p) => p.h },
  { key: 'P.R', label: 'R', cell: (p) => p.r },
  { key: 'P.ER', label: 'ER', cell: (p) => p.er },
  { key: 'P.BB', label: 'BB', cell: (p) => p.bb },
  { key: 'P.SO', label: 'SO', cell: (p) => <span className={p.so > 0 ? 'text-fg' : undefined}>{p.so}</span> },
  { key: 'P.HR', label: 'HR', cell: (p) => p.hr },
  { key: 'PC', label: 'PC', cell: (p) => (p.pitches !== undefined ? `${p.pitches}${p.strikes !== undefined ? `-${p.strikes}` : ''}` : '') },
  { key: 'ERA', label: 'ERA', cell: (p) => p.era ?? '', className: 'text-fg-3' }
]

function BattingTable({ box, hidden }: { box: TeamBoxscore; hidden: Set<string> }) {
  const cols = BATTING.filter((c) => !hidden.has(c.key))
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="label text-[9.5px]">
          <th className="py-2 pl-5 text-left font-medium">{t('box.batters')}</th>
          {cols.map((c, i) => (
            <th key={c.key} className={cx(th, i === cols.length - 1 && 'pr-5')}>
              {t(`box.col.${c.label}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {box.batters.map((b) => (
          <tr key={b.player.id} className="border-t border-line">
            <td className={cx('py-1.5 pl-5', b.isSubstitute && 'pl-9')}>
              <PlayerName player={b.player} className="text-[13.5px] text-fg" />
              <span className="ml-2 t-mono text-[10px] text-fg-3">{b.position}</span>
            </td>
            {cols.map((c, i) => (
              <td key={c.key} className={cx(td, c.className, i === cols.length - 1 && 'pr-5')}>
                {c.cell(b)}
              </td>
            ))}
          </tr>
        ))}
        <tr className="border-t border-line-strong">
          <td className="py-1.5 pl-5 label">{t('box.totals')}</td>
          {cols.map((c, i) => (
            <td key={c.key} className={cx(td, i === cols.length - 1 && 'pr-5')}>
              {c.total?.(box) ?? ''}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  )
}

function PitchingTable({ box, hidden }: { box: TeamBoxscore; hidden: Set<string> }) {
  const cols = PITCHING.filter((c) => !hidden.has(c.key))
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="label text-[9.5px]">
          <th className="py-2 pl-5 text-left font-medium">{t('box.pitchers')}</th>
          {cols.map((c, i) => (
            <th key={c.key} className={cx(th, i === cols.length - 1 && 'pr-5')}>
              {t(`box.col.${c.label}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {box.pitchers.map((p) => (
          <tr key={p.player.id} className="border-t border-line">
            <td className="py-1.5 pl-5">
              <PlayerName player={p.player} className="text-[13.5px] text-fg" />
              {p.note && <span className="ml-2 t-mono text-[10.5px] text-gold">{p.note}</span>}
            </td>
            {cols.map((c, i) => (
              <td key={c.key} className={cx(td, c.className, i === cols.length - 1 && 'pr-5')}>
                {c.cell(p)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function TeamBox({ box, hidden }: { box: TeamBoxscore; hidden: Set<string> }) {
  return (
    <section className="hud overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line px-5 py-3">
        <TeamLogo team={box.team} size={26} />
        <h3 className="t-cond text-[17px] text-fg">{box.team.name}</h3>
      </header>
      <BattingTable box={box} hidden={hidden} />
      <div className="h-3" />
      <PitchingTable box={box} hidden={hidden} />
      {box.notes.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[12.5px]">
          {box.notes.map((n, i) => (
            <div key={i} className="contents">
              <dt className="label pt-0.5 text-[9.5px]">{n.label}</dt>
              <dd className="text-fg-2">{n.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

export function BoxscoreView({ box }: { box: BoxscoreData }) {
  const hidden = new Set(box.hidden ?? [])
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <TeamBox box={box.away} hidden={hidden} />
        <TeamBox box={box.home} hidden={hidden} />
      </div>
      {box.info.length > 0 && (
        <section className="hud px-5 py-4">
          <h3 className="label mb-2">{t('box.gameInfo')}</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
            {box.info.map((n, i) => (
              <div key={i} className="contents">
                <dt className="label pt-0.5 text-[9.5px]">{n.label}</dt>
                <dd className="text-fg-2">{n.value.replace(/\.$/, '')}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}
