import { useState } from 'react'
import { statDef } from '@shared/stats'
import type { TeamRecords } from '@shared/types'
import { t } from '@/i18n'
import { PlayerName, cx } from './ui'

/** All-time leader boards (a club's or a competition's): career / single season toggle, five per stat. */
export function RecordBoards({ records, colour, title, note }: { records: TeamRecords; colour: string; title: string; note: string }) {
  const scopes = (['career', 'season'] as const).filter((s) => records.boards.some((b) => b.scope === s))
  const [scope, setScope] = useState<'career' | 'season'>(scopes[0] ?? 'career')
  const boards = records.boards.filter((b) => b.scope === scope)
  return (
    <section className="mb-6" aria-label={title}>
      <div className="mb-2.5 flex items-center gap-4">
        <h3 className="label text-[10px] text-fg-2">{title}</h3>
        <div role="tablist" className="flex border border-line">
          {scopes.map((s) => (
            <button
              key={s}
              role="tab"
              type="button"
              aria-selected={s === scope}
              onClick={() => setScope(s)}
              className={cx('t-cond px-3 py-1 text-[11.5px] tracking-[0.04em]', s === scope ? 'bg-panel-2 text-fg' : 'text-fg-3 hover:text-fg')}
              style={s === scope ? { boxShadow: `inset 0 -2px 0 ${colour}` } : undefined}
            >
              {t(s === 'career' ? 'team.recordsCareer' : 'team.recordsSeason')}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3 xl:grid-cols-5">
        {boards.map((b) => {
          const def = statDef(b.group, b.key)
          return (
            <div key={`${b.group}-${b.key}`} className="hud hud-sm border-l-2 px-3.5 py-3" style={{ borderLeftColor: colour }}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="label text-[9.5px]">{def?.label ?? b.key.toUpperCase()}</span>
                <span className="truncate t-cond text-[10.5px] text-fg-3">{def?.name}</span>
              </div>
              <ol className="mt-2 space-y-1">
                {b.leaders.map((l, i) => (
                  <li key={`${l.player.name}-${l.season ?? ''}-${i}`} className="flex items-baseline gap-2 text-[12px]">
                    <span className="t-mono w-3 shrink-0 text-[10.5px] text-fg-3">{l.rank}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <PlayerName player={l.player} className={cx('hover:text-acc', i === 0 ? 'text-fg' : 'text-fg-2')} />
                      {l.season && <span className="t-mono ml-1.5 text-[10.5px] text-fg-3">{l.season}</span>}
                    </span>
                    <span className={cx('t-mono shrink-0 tabular', i === 0 ? 'font-semibold text-fg' : 'text-fg-2')}>{l.value}</span>
                  </li>
                ))}
              </ol>
            </div>
          )
        })}
      </div>
      <p className="t-mono mt-2 text-[10.5px] text-fg-3">{note}</p>
    </section>
  )
}
