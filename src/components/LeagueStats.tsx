/**
 * League "Stats" tab: leader boards (top 5 of the main categories) and the table of
 * every player of the season, sortable and filterable, with CSV export.
 */
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import { LEADER_CATEGORIES, formatStat, leaders, statDef, statDefs, toCsv, type LeaderCategory } from '@shared/stats'
import type { LeagueStats, StatGroup, StatRow } from '@shared/types'
import { t } from '@/i18n'
import { useLeagueStats } from '@/lib/queries'
import { EASE, Empty, ErrorBox, Led, PlayerName, Segmented, Skeleton, cx } from './ui'

// ---------------------------------------------------------------- leaders

function LeaderCard({ cat, rows, index, accent }: { cat: LeaderCategory; rows: StatRow[]; index: number; accent: string }) {
  const def = statDef(cat.group, cat.key)!
  const top = leaders(rows, cat, 5)
  const first = top[0]
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE, delay: Math.min(index * 0.03, 0.3) }}
      className="hud hud-sm relative flex min-h-[214px] flex-col overflow-hidden px-4 pb-3 pt-3.5"
      aria-label={def.name}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="t-cond text-[15px] text-fg">{def.label}</span>
        <span className="label truncate text-[9px]">{def.name}</span>
      </div>
      {!first ? (
        <p className="mt-auto pb-6 text-[12.5px] text-fg-3">{t('stats.noLeaders')}</p>
      ) : (
        <>
          <div className="mt-2 flex items-end justify-between gap-3 border-b border-line pb-2.5">
            <div className="min-w-0">
              <PlayerName player={first.row.player} className="block truncate t-cond text-[17px] text-fg" />
              <div className="label mt-0.5 text-[9.5px]">{first.row.team?.abbreviation ?? ''}</div>
            </div>
            <Led value={formatStat(cat.group, cat.key, first.value)} className="shrink-0 text-[34px] leading-none" style={{ color: accent }} />
          </div>
          <ol className="mt-1.5 space-y-[3px]">
            {top.slice(1).map((l) => (
              <li key={`${l.row.player.name}-${l.row.team?.abbreviation}`} className="flex items-baseline gap-2 text-[12.5px]">
                <span className="t-mono w-4 text-[10.5px] text-fg-3">{l.rank}</span>
                <PlayerName player={l.row.player} className="min-w-0 flex-1 truncate text-fg-2" />
                <span className="t-mono text-[10px] text-fg-3">{l.row.team?.abbreviation}</span>
                <span className="t-mono w-12 text-right text-[12px] text-fg">{formatStat(cat.group, cat.key, l.value)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </motion.section>
  )
}

function Leaders({ hitting, pitching, accent }: { hitting?: LeagueStats; pitching?: LeagueStats; accent: string }) {
  const groups: [StatGroup, LeagueStats | undefined][] = [
    ['hitting', hitting],
    ['pitching', pitching]
  ]
  return (
    <div className="space-y-5">
      {groups.map(([group, data]) => (
        <div key={group}>
          <h3 className="label mb-2 text-[9.5px]">{t(`stats.${group}`)}</h3>
          {!data ? (
            <Skeleton className="h-[214px]" />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
              {LEADER_CATEGORIES.filter((c) => c.group === group && data.columns.includes(c.key)).map((c, i) => (
                <LeaderCard key={c.key} cat={c} rows={data.rows} index={i} accent={accent} />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- all players

const PAGE = 100

function PlayersTable({ data, accent, league }: { data: LeagueStats; accent: string; league: LeagueDef }) {
  const group = data.group
  const defs = statDefs(group).filter((d) => data.columns.includes(d.key))
  const [pool, setPool] = useState<'qualified' | 'all'>('all')
  const [team, setTeam] = useState('')
  const [pos, setPos] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: group === 'hitting' ? 'pa' : 'ip', desc: true })
  const [shown, setShown] = useState(PAGE)

  const teams = useMemo(() => [...new Map(data.rows.filter((r) => r.team).map((r) => [r.team!.abbreviation, r.team!])).values()].sort((a, b) => a.abbreviation.localeCompare(b.abbreviation)), [data])
  const positions = useMemo(() => [...new Set(data.rows.map((r) => r.position).filter((p): p is string => !!p && p !== 'P'))].sort(), [data])

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const def = statDef(group, sort.key)
    const list = data.rows.filter(
      (r) => (pool === 'all' || r.qualified) && (!team || r.team?.abbreviation === team) && (!pos || r.position === pos) && (!q || r.player.name.toLowerCase().includes(q))
    )
    const dir = sort.desc ? -1 : 1
    return list.sort((a, b) => {
      if (sort.key === 'name') return dir * a.player.name.localeCompare(b.player.name)
      const av = a.stats[sort.key]
      const bv = b.stats[sort.key]
      if (av === undefined && bv === undefined) return 0
      if (av === undefined) return 1
      if (bv === undefined) return -1
      return dir * (av - bv) || (def?.rate ? 0 : 0)
    })
  }, [data, pool, team, pos, filter, sort, group])

  const sortBy = (key: string) => {
    const asc = statDef(group, key)?.asc
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === 'name' ? false : !asc }))
    setShown(PAGE)
  }

  const exportCsv = () => {
    const csv = toCsv(group, rows, data.columns)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${league.shortName.toLowerCase().replace(/\s+/g, '-')}-${data.season}-${group}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const select = 'h-[34px] border border-line bg-bg-deep/60 px-2.5 t-cond text-[13px] text-fg-2 outline-none focus:border-acc'
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented<'qualified' | 'all'>
          id={`pool-${group}`}
          label={t('stats.qualified')}
          value={pool}
          onChange={(v) => {
            setPool(v)
            setShown(PAGE)
          }}
          options={[
            { value: 'all', label: t('stats.all') },
            { value: 'qualified', label: t('stats.qualified') }
          ]}
        />
        <select aria-label={t('stats.team')} className={select} value={team} onChange={(e) => (setTeam(e.target.value), setShown(PAGE))}>
          <option value="">{t('stats.allTeams')}</option>
          {teams.map((tm) => (
            <option key={tm.abbreviation} value={tm.abbreviation}>
              {tm.name ?? tm.abbreviation}
            </option>
          ))}
        </select>
        {group === 'hitting' && positions.length > 0 && (
          <select aria-label={t('stats.position')} className={select} value={pos} onChange={(e) => (setPos(e.target.value), setShown(PAGE))}>
            <option value="">{t('stats.allPositions')}</option>
            {positions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          aria-label={t('stats.search')}
          placeholder={t('stats.search')}
          value={filter}
          onChange={(e) => (setFilter(e.target.value), setShown(PAGE))}
          className="h-[34px] w-[200px] border border-line bg-bg-deep/60 px-3 text-[13px] text-fg outline-none placeholder:text-fg-3 focus:border-acc"
        />
        <span className="label ml-auto text-[9.5px]">{t('stats.rows', { n: rows.length })}</span>
        <button type="button" onClick={exportCsv} className="h-[34px] border border-line px-3 t-cond text-[13px] text-fg-2 transition-colors hover:border-acc hover:text-fg">
          {t('stats.export')}
        </button>
      </div>
      <div className="hud hud-sm overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]" aria-label={t(`stats.${group}`)}>
          <thead className="sticky top-0 z-10 bg-panel">
            <tr className="label text-[9.5px]">
              <th className="w-9 py-2 pl-4 text-left font-medium">{t('stats.rank')}</th>
              <SortHead label={t('stats.player')} k="name" sort={sort} onSort={sortBy} accent={accent} align="left" />
              <th className="px-2 py-2 text-left font-medium">{t('stats.team')}</th>
              {group === 'hitting' && <th className="px-2 py-2 text-left font-medium">{t('stats.pos')}</th>}
              {defs.map((d) => (
                <SortHead key={d.key} label={d.label} title={d.name} k={d.key} sort={sort} onSort={sortBy} accent={accent} />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((r, i) => (
              <tr key={`${r.player.id ?? r.player.name}-${r.team?.abbreviation ?? ''}-${i}`} className="border-t border-line hover:bg-panel-2/60">
                <td className="t-mono py-1.5 pl-4 text-[11px] text-fg-3">{i + 1}</td>
                <td className="whitespace-nowrap py-1.5 pr-3">
                  <PlayerName player={r.player} className="text-[13px] text-fg" />
                  {!r.qualified && pool === 'all' && <span className="sr-only">not qualified</span>}
                </td>
                <td className="t-mono px-2 py-1.5 text-[11.5px] text-fg-2" title={r.team?.name}>
                  {r.team?.abbreviation}
                </td>
                {group === 'hitting' && <td className="t-mono px-2 py-1.5 text-[11.5px] text-fg-3">{r.position ?? ''}</td>}
                {defs.map((d) => (
                  <td key={d.key} className={cx('t-mono px-2 py-1.5 text-right text-[12px]', sort.key === d.key ? 'text-fg' : d.rate ? 'text-fg-2' : 'text-fg-2')}>
                    {formatStat(group, d.key, r.stats[d.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-3 w-full border border-dashed border-line py-2 t-cond text-[13px] text-fg-2 hover:border-acc hover:text-fg">
          {t('stats.showMore', { n: Math.min(PAGE, rows.length - shown) })}
        </button>
      )}
      <p className="label mt-3 normal-case tracking-[0.04em]">{t('stats.qualifier', { rule: data.qualifier })}</p>
    </div>
  )
}

function SortHead({
  label,
  title,
  k,
  sort,
  onSort,
  accent,
  align = 'right'
}: {
  label: string
  title?: string
  k: string
  sort: { key: string; desc: boolean }
  onSort: (k: string) => void
  accent: string
  align?: 'left' | 'right'
}) {
  const on = sort.key === k
  return (
    <th className={cx('px-2 py-0 font-medium', align === 'left' ? 'text-left' : 'text-right')} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" title={title} onClick={() => onSort(k)} className={cx('label py-2 text-[9.5px] hover:text-fg', on && 'text-fg')} style={on ? { color: accent } : undefined}>
        {label}
        {on ? (sort.desc ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  )
}

// ---------------------------------------------------------------- tab

export function LeagueStatsView({ league, season }: { league: LeagueDef; season?: number }) {
  const [group, setGroup] = useState<StatGroup>('hitting')
  const hitting = useLeagueStats(league.id, 'hitting', season)
  const pitching = useLeagueStats(league.id, 'pitching', season)
  const current = group === 'hitting' ? hitting : pitching
  const error = hitting.error ?? pitching.error
  if (error && !hitting.data && !pitching.data) return <ErrorBox error={error} onRetry={() => (hitting.refetch(), pitching.refetch())} />
  const empty = hitting.data && pitching.data && hitting.data.rows.length === 0 && pitching.data.rows.length === 0
  if (empty) return <Empty word={t('stats.noneWord')}>{t('stats.none')}</Empty>
  return (
    <div className={cx('space-y-8', (hitting.isPlaceholderData || pitching.isPlaceholderData) && 'opacity-60')}>
      <section aria-label={t('stats.leaders')}>
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="t-cond text-[18px] text-fg">{t('stats.leaders')}</h2>
          {hitting.data && <span className="label text-[9.5px]">{seasonLabel(league, hitting.data.season)}</span>}
        </div>
        <Leaders hitting={hitting.data} pitching={pitching.data} accent={league.accent} />
      </section>
      <section aria-label={t('stats.allPlayers')}>
        <div className="mb-3 flex flex-wrap items-center gap-4">
          <h2 className="t-cond text-[18px] text-fg">{t('stats.allPlayers')}</h2>
          <Segmented<StatGroup>
            id="stats-group"
            label={t('stats.allPlayers')}
            value={group}
            onChange={setGroup}
            options={[
              { value: 'hitting', label: t('stats.hitting') },
              { value: 'pitching', label: t('stats.pitching') }
            ]}
          />
        </div>
        {current.error && !current.data ? (
          <ErrorBox error={current.error} onRetry={() => current.refetch()} />
        ) : !current.data ? (
          <Skeleton className="h-[480px]" />
        ) : (
          <PlayersTable key={`${group}-${current.data.season}`} data={current.data} accent={league.accent} league={league} />
        )}
      </section>
    </div>
  )
}
