import { useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import { getLeague } from '@shared/leagues'
import type { Game, PlayoffRound, PlayoffSeries, Playoffs, RoundRobinRow, SeriesTeam } from '@shared/types'
import { formatDateLabel } from '@shared/time'
import { t } from '@/i18n'
import { ScoreTile } from './ScoreTile'
import { TeamLogo } from './TeamLogo'
import { cx, EASE, Stagger, StaggerItem, useTeamColour } from './ui'

function SeriesRow({ s, side, leader }: { s: PlayoffSeries; side: SeriesTeam; leader: boolean }) {
  const colour = useTeamColour(side.team.id, getLeague(side.team.league)?.accent ?? '#888')
  const lost = s.status === 'complete' && !side.isWinner
  const need = s.bestOf ? Math.floor(s.bestOf / 2) + 1 : 0
  return (
    <div className="relative flex h-9 items-center gap-2.5 pl-3.5 pr-3">
      <span className="absolute inset-y-1.5 left-0 w-[3px]" style={{ background: colour, opacity: lost ? 0.35 : 1 }} />
      <TeamLogo team={side.team} size={20} className={lost ? 'opacity-50' : undefined} />
      <span className={cx('min-w-0 flex-1 truncate t-cond text-[14px]', lost ? 'text-fg-3' : 'text-fg')}>{side.team.shortName}</span>
      {need > 1 && need <= 5 && (
        <span className="flex gap-[3px]" aria-hidden>
          {Array.from({ length: need }, (_, i) => (
            <span key={i} className={cx('h-[7px] w-[7px]', i < side.wins ? (lost ? 'bg-fg-3' : 'bg-volt') : 'border border-line-strong')} />
          ))}
        </span>
      )}
      <span className={cx('w-5 text-right t-mono text-[16px] font-bold', leader && !lost ? 'text-fg' : 'text-fg-3')}>{side.wins}</span>
    </div>
  )
}

/** A round of one game (WBC): no series score, just the game. */
export const isSingleGame = (s: PlayoffSeries): boolean => s.bestOf === 1 || (!s.bestOf && s.games.length === 1 && s.status === 'complete')

function GameRow({ side, final, winner }: { side: Game['home']; final: boolean; winner: boolean }) {
  const colour = useTeamColour(side.team.id, getLeague(side.team.league)?.accent ?? '#888')
  const lost = final && !winner
  return (
    <div className="relative flex h-9 items-center gap-2.5 pl-3.5 pr-3">
      <span className="absolute inset-y-1.5 left-0 w-[3px]" style={{ background: colour, opacity: lost ? 0.35 : 1 }} />
      <TeamLogo team={side.team} size={20} className={lost ? 'opacity-50' : undefined} />
      <span className={cx('min-w-0 flex-1 truncate t-cond text-[14px]', lost ? 'text-fg-3' : 'text-fg')}>{side.team.shortName}</span>
      <span className={cx('w-7 text-right t-mono text-[16px] font-bold', lost ? 'text-fg-3' : 'text-fg')}>{side.score ?? ''}</span>
    </div>
  )
}

/** A one-game round: the teams with that game's runs; a click opens the game page. */
function SingleGameCard({ s }: { s: PlayoffSeries }) {
  const g = s.games[0]
  if (!g) return null
  const live = g.status === 'live'
  const final = g.status === 'final'
  const awayWon = final && (g.away.isWinner ?? (g.away.score ?? 0) > (g.home.score ?? 0))
  const state = final ? t('playoffs.final') : live ? t('game.live') : formatDateLabel(g.officialDate)
  return (
    <Link to={`/game/${g.id}`} className={cx('hud hud-sm hud-hover block w-full text-left', live && 'hud-live')}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-1.5">
        <span className="truncate t-mono text-[9.5px] tracking-[0.12em] text-fg-3">{s.name.toUpperCase()}</span>
        <span className={cx('shrink-0 t-mono text-[9.5px] tracking-[0.1em]', live ? 'text-live' : final ? 'text-fg-2' : 'text-acc')}>
          {live && <span className="blip mr-1 inline-block h-1.5 w-1.5 bg-live align-middle" />}
          {state.toUpperCase()}
        </span>
      </div>
      <GameRow side={g.away} final={final} winner={awayWon} />
      <GameRow side={g.home} final={final} winner={final && !awayWon} />
    </Link>
  )
}

function SeriesCard({ s, selected, onSelect }: { s: PlayoffSeries; selected: boolean; onSelect: () => void }) {
  const [a, b] = s.teams
  const live = s.status === 'live'
  const state =
    s.status === 'complete'
      ? t('playoffs.final')
      : live
        ? t('game.live')
        : s.status === 'upcoming'
          ? s.games[0]
            ? formatDateLabel(s.games[0].officialDate)
            : t('playoffs.upcoming')
          : a.wins === b.wins
            ? t('playoffs.tied', { n: a.wins })
            : t('playoffs.leads', { team: (a.wins > b.wins ? a : b).team.abbreviation, score: `${Math.max(a.wins, b.wins)}-${Math.min(a.wins, b.wins)}` })
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cx('hud hud-sm hud-hover block w-full text-left', live && 'hud-live')}
      style={selected ? { ['--edge' as string]: 'var(--acc)', background: 'var(--panel-2)' } : undefined}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-1.5">
        <span className="truncate t-mono text-[9.5px] tracking-[0.12em] text-fg-3">{s.name.toUpperCase()}</span>
        <span className={cx('shrink-0 t-mono text-[9.5px] tracking-[0.1em]', live ? 'text-live' : s.status === 'complete' ? 'text-fg-2' : 'text-acc')}>
          {live && <span className="blip mr-1 inline-block h-1.5 w-1.5 bg-live align-middle" />}
          {state.toUpperCase()}
          {s.bestOf ? ` · BO${s.bestOf}` : ''}
        </span>
      </div>
      <SeriesRow s={s} side={a} leader={a.wins >= b.wins} />
      <SeriesRow s={s} side={b} leader={b.wins >= a.wins} />
    </button>
  )
}

function RoundRobinTable({ rows }: { rows: RoundRobinRow[] }) {
  return (
    <div className="hud hud-sm overflow-hidden">
      <table className="w-full border-collapse">
        <thead>
          <tr className="label text-[9.5px]">
            <th className="py-2 pl-4 text-left font-medium">{t('standings.team')}</th>
            {['W', 'L', 'PCT', 'GB'].map((c) => (
              <th key={c} className="px-3 py-2 text-right font-medium last:pr-4">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team.id} className="border-t border-line">
              <td className="py-2 pl-4">
                <div className="flex items-center gap-2.5">
                  <span className="t-mono w-4 text-[10.5px] text-fg-3">{i + 1}</span>
                  <TeamLogo team={r.team} size={20} />
                  <span className="t-cond text-[14px] text-fg">{r.team.shortName}</span>
                </div>
              </td>
              <td className="px-3 py-2 text-right t-mono text-[12.5px] text-fg">{r.wins}</td>
              <td className="px-3 py-2 text-right t-mono text-[12.5px] text-fg">{r.losses}</td>
              <td className="px-3 py-2 text-right t-mono text-[12.5px] text-fg-2">{r.pct}</td>
              <td className="px-3 py-2 pr-4 text-right t-mono text-[12.5px] text-fg-2">{r.gb}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function GamesList({ title, games, onClose }: { title: string; games: Game[]; onClose: () => void }) {
  return (
    <motion.section
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.3, ease: EASE }}
      className="overflow-hidden"
    >
      <div className="mt-6 border-t border-acc pt-4">
        <div className="mb-3 flex items-center gap-4">
          <span className="t-mono text-[11px] text-acc">▸</span>
          <h3 className="t-cond text-[17px] text-fg">{title}</h3>
          <span className="label">{t(games.length === 1 ? 'dates.gamesOne' : 'dates.games', { count: games.length })}</span>
          <span className="h-px flex-1 bg-line" />
          <button type="button" onClick={onClose} className="label hover:text-fg">
            {t('playoffs.close')} ✕
          </button>
        </div>
        {games.length === 0 ? (
          <p className="text-fg-3">{t('playoffs.noGames')}</p>
        ) : (
          <Stagger className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
            {games.map((g, i) => (
              <StaggerItem key={g.id}>
                <div className="label mb-1.5 text-[9.5px]">{t('game.gameN', { n: g.seriesGameNumber ?? i + 1 })}</div>
                <ScoreTile game={g} />
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>
    </motion.section>
  )
}

/**
 * Playoff bracket: one column per round, series cards with win pips; clicking a
 * series (or a round-robin stage) opens its games underneath.
 */
export function Bracket({ playoffs, accent }: { playoffs: Playoffs; accent: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const seriesRounds = playoffs.rounds.filter((r) => r.kind === 'series' && r.series.length > 0)
  const robinRounds = playoffs.rounds.filter((r) => r.kind === 'roundRobin')
  const allSeries = playoffs.rounds.flatMap((r) => r.series)
  const selected = allSeries.find((s) => s.id === open)
  const selectedRobin = robinRounds.find((r) => r.id === open)
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id))
  const champion = playoffs.champion

  return (
    <div>
      {champion && <ChampionBanner team={champion} season={playoffs.season} accent={accent} />}

      {robinRounds.map((r) => (
        <RobinStage key={r.id} round={r} open={open === r.id} onToggle={() => toggle(r.id)} />
      ))}

      {seriesRounds.length > 0 && (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-max items-stretch xl:min-w-0">
            {seriesRounds.map((round, ri) => (
              <div key={round.id} className={cx('flex items-stretch', ri < seriesRounds.length - 1 ? 'max-w-[388px] flex-[1.12]' : 'max-w-[360px] flex-1')}>
                <div className="flex min-w-[220px] max-w-[360px] flex-1 flex-col">
                  <div className="mb-3 flex items-baseline gap-2.5">
                    <span className="t-mono text-[10.5px] text-acc">R{ri + 1}</span>
                    <span className="t-cond text-[15px] text-fg">{round.name}</span>
                  </div>
                  <Stagger className="flex flex-1 flex-col justify-around gap-3">
                    {round.series.map((s) => (
                      <StaggerItem key={s.id}>
                        {isSingleGame(s) ? <SingleGameCard s={s} /> : <SeriesCard s={s} selected={open === s.id} onSelect={() => toggle(s.id)} />}
                      </StaggerItem>
                    ))}
                  </Stagger>
                </div>
                {ri < seriesRounds.length - 1 && <Connector from={round.series.length} to={seriesRounds[ri + 1]!.series.length} />}
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {selected && <GamesList key={selected.id} title={selected.name} games={selected.games} onClose={() => setOpen(null)} />}
        {selectedRobin && <GamesList key={selectedRobin.id} title={selectedRobin.name} games={selectedRobin.games ?? []} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </div>
  )
}

/** Hairline connectors between two bracket columns (pairs merge when the next round halves). */
function Connector({ from, to }: { from: number; to: number }) {
  const merge = to > 0 && from === to * 2
  return (
    <div className="relative mt-[34px] w-7 shrink-0" aria-hidden>
      {merge ? (
        <div className="flex h-full flex-col justify-around">
          {Array.from({ length: to }, (_, i) => (
            <div key={i} className="relative" style={{ height: `${100 / (to * 2)}%` }}>
              <div className="absolute inset-y-0 left-0 w-1/2 border-y border-r border-line-strong" />
              <div className="absolute left-1/2 top-1/2 h-px w-1/2 bg-line-strong" />
            </div>
          ))}
        </div>
      ) : from === to ? (
        <div className="flex h-full flex-col justify-around gap-3">
          {Array.from({ length: to }, (_, i) => (
            <div key={i} className="flex flex-1 items-center">
              <div className="h-px w-full bg-line-strong" />
            </div>
          ))}
        </div>
      ) : (
        <div className="absolute left-0 right-0 top-1/2 h-px bg-line-strong" />
      )}
    </div>
  )
}

function RobinStage({ round, open, onToggle }: { round: PlayoffRound; open: boolean; onToggle: () => void }) {
  return (
    <div className="mb-8">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="t-mono text-[10.5px] text-acc">RR</span>
        <span className="t-cond text-[15px] text-fg">{round.name}</span>
        {!/round.?robin/i.test(round.name) && <span className="label">{t('playoffs.roundRobin')}</span>}
        <span className="h-px flex-1 self-center bg-line" />
        <button type="button" onClick={onToggle} className="label text-acc hover:text-fg" aria-expanded={open}>
          {open ? t('playoffs.hideGames') : t('playoffs.showGames', { count: round.games?.length ?? 0 })}
        </button>
      </div>
      {round.table && (
        <div className="max-w-[560px]">
          <RoundRobinTable rows={round.table} />
        </div>
      )}
    </div>
  )
}

function ChampionBanner({ team, season, accent }: { team: SeriesTeam['team']; season: number; accent: string }) {
  const colour = useTeamColour(team.id, accent)
  const label = getLeague(team.league)
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="hud hud-lg relative mb-8 flex items-center gap-6 overflow-hidden px-8 py-6 max-md:gap-3 max-md:px-4 max-md:py-4"
      style={{ ['--edge' as string]: 'color-mix(in srgb, var(--gold) 55%, transparent)' }}
    >
      <div className="pointer-events-none absolute inset-0 opacity-25" style={{ background: `linear-gradient(100deg, ${colour}, transparent 55%)` }} />
      <TeamLogo team={team} size={76} className="relative max-md:h-12! max-md:w-12!" />
      <div className="relative min-w-0">
        <div className="label text-gold">{t('playoffs.champion', { season: String(season), league: label?.shortName ?? '' })}</div>
        <div className="t-display mt-1 text-[40px] text-fg max-md:text-[22px] max-md:leading-tight">{team.name}</div>
      </div>
      <svg viewBox="0 0 40 40" className="relative ml-auto h-14 w-14 shrink-0 text-gold max-md:hidden" aria-hidden>
        <path d="M10 6h20v8a10 10 0 0 1-20 0zM10 9H5a5 5 0 0 0 5 7M30 9h5a5 5 0 0 1-5 7M16 24h8l1 6h-10zM12 33h16v3H12z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </motion.div>
  )
}
