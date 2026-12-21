/**
 * Tournament Mode (plan 4.9): the hero of a final or of the World Baseball Classic, the
 * countdown to the next game, the champion card with confetti, and the replay banner.
 */
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { motion, useReducedMotion } from 'framer-motion'
import { getLeague } from '@shared/leagues'
import type { Game, PlayoffSeries, TeamRef, TournamentEvent } from '@shared/types'
import { dateKeyInTz, formatDateLabel, formatTime } from '@shared/time'
import { t } from '@/i18n'
import { useNow } from '@/lib/useNow'
import { isUnderway, statusLabel } from '@/lib/gameFormat'
import { TeamLogo } from './TeamLogo'
import { ScoreTile } from './ScoreTile'
import { EASE, cx } from './ui'

const THEME_CLASS: Record<TournamentEvent['theme'], string> = { ws: 'tour-ws', js: 'tour-js', wbc: 'tour-wbc', winter: 'tour-winter' }

// ---------------------------------------------------------------- pieces

/** Days, hours, minutes and seconds to `target`, in the LED face. */
function Countdown({ target, now }: { target: string; now: Date }) {
  const ms = Math.max(0, Date.parse(target) - now.getTime())
  const d = Math.floor(ms / 86_400_000)
  const h = Math.floor(ms / 3_600_000) % 24
  const m = Math.floor(ms / 60_000) % 60
  const s = Math.floor(ms / 1000) % 60
  const cells: [number, string][] = [
    [d, t('tournament.days')],
    [h, t('tournament.hours')],
    [m, t('tournament.minutes')],
    [s, t('tournament.seconds')]
  ]
  return (
    <div className="flex items-end gap-3" role="timer" aria-label={t('tournament.countdown')}>
      {cells.map(([v, label]) => (
        <div key={label} className="flex flex-col items-center">
          <span className="led text-[30px] leading-none" style={{ color: 'var(--t-text)', textShadow: '0 0 14px color-mix(in oklab, var(--t1) 45%, transparent)' }}>
            {String(v).padStart(2, '0')}
          </span>
          <span className="label mt-1 text-[8.5px]">{label}</span>
        </div>
      ))}
    </div>
  )
}

/** Wins needed, as lights: lit for every win. */
function Pips({ wins, need, align }: { wins: number; need: number; align: 'left' | 'right' }) {
  return (
    <div className={cx('flex gap-1.5', align === 'right' && 'justify-end')} aria-label={t('tournament.winsOf', { wins, need })}>
      {Array.from({ length: need }, (_, i) => (
        <span
          key={i}
          className="h-2.5 w-5 border"
          style={i < wins ? { background: 'var(--t1)', borderColor: 'var(--t1)', boxShadow: '0 0 10px color-mix(in oklab, var(--t1) 55%, transparent)' } : { borderColor: 'var(--line-strong)' }}
        />
      ))}
    </div>
  )
}

/** One-off burst of confetti in the event's colours (once per event per tab; never with reduced motion). */
function Confetti({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    const key = `boxscore.confetti.${id}`
    if (reduce) return
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      // no storage: play it anyway
    }
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const style = getComputedStyle(canvas)
    const colours = [style.getPropertyValue('--t1').trim() || '#ffd34d', style.getPropertyValue('--t2').trim() || '#1b3a7a', '#ffffff']
    const w = (canvas.width = canvas.offsetWidth)
    const h = (canvas.height = canvas.offsetHeight)
    const bits = Array.from({ length: 170 }, (_, i) => ({
      x: w * (0.15 + Math.random() * 0.7),
      y: h * 0.35,
      vx: (Math.random() - 0.5) * 9,
      vy: -4 - Math.random() * 9,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      s: 4 + Math.random() * 6,
      c: colours[i % colours.length]!
    }))
    let frame = 0
    let raf = 0
    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      for (const b of bits) {
        b.vy += 0.22
        b.vx *= 0.99
        b.x += b.vx
        b.y += b.vy
        b.r += b.vr
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(b.r)
        ctx.globalAlpha = Math.max(0, 1 - frame / 220)
        ctx.fillStyle = b.c
        ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2)
        ctx.restore()
      }
      if (++frame < 220) raf = requestAnimationFrame(draw)
      else ctx.clearRect(0, 0, w, h)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [id, reduce])
  return <canvas ref={ref} aria-hidden className="tour-confetti pointer-events-none absolute inset-0 z-20 h-full w-full" />
}

function ChampionCard({ team, title, season }: { team: TeamRef; title: string; season: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, rotate: -2 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.7, ease: EASE }}
      className="relative flex flex-col items-center gap-3 border-2 px-8 py-6 text-center"
      style={{ borderColor: 'var(--t1)', background: 'linear-gradient(160deg, color-mix(in oklab, var(--t1) 18%, var(--panel)) 0%, var(--panel) 70%)' }}
    >
      <span className="label text-[10px]" style={{ color: 'var(--t-text)' }}>
        {t('tournament.championsOf', { title, season })}
      </span>
      <TeamLogo team={team} size={84} />
      <span className="t-display text-[clamp(22px,2.4vw,34px)] leading-none text-fg">{team.name}</span>
      <span className="t-mono text-[11px] tracking-[0.3em]" style={{ color: 'var(--t-text)' }}>
        ★ {t('tournament.champions').toUpperCase()} ★
      </span>
    </motion.div>
  )
}

/** "MIL lead 3–1", "Series tied 2–2", "MIL win the World Series 4–1", "Starts Fri, Oct 23". */
export function seriesLine(e: TournamentEvent, s: PlayoffSeries): string {
  const [a, b] = s.teams
  if (!a || !b) return ''
  const lead = a.wins === b.wins ? null : a.wins > b.wins ? a : b
  const trail = lead === a ? b : a
  if (e.stage === 'champion' && lead) return t('tournament.won', { team: lead.team.abbreviation, title: e.name, score: `${lead.wins}–${trail.wins}` })
  if (e.stage === 'preview') return t('tournament.starts', { date: formatDateLabel(s.games[0]!.officialDate) })
  if (!lead) return t('tournament.tied', { score: `${a.wins}–${b.wins}` })
  return t('tournament.leads', { team: lead.team.abbreviation, score: `${lead.wins}–${trail.wins}` })
}

function GameChip({ g, n, asOf }: { g: Game; n: number; asOf: Date }) {
  const done = g.status === 'final'
  const live = g.status === 'live'
  const winner = done ? (g.away.isWinner ? g.away : g.home.isWinner ? g.home : null) : null
  return (
    <Link
      to={`/game/${g.id}`}
      className={cx('flex min-w-[92px] flex-col gap-1 border px-3 py-2 max-md:min-w-[calc(50%-4px)] max-md:flex-1 transition-colors hover:bg-panel-3', live ? 'border-live' : 'border-line')}
      title={`${g.away.team.name} @ ${g.home.team.name}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="label text-[9px]">{t('tournament.game', { n })}</span>
        {live && <span className="blip h-1.5 w-1.5 bg-live" />}
      </span>
      {isUnderway(g) ? (
        <span className="t-mono text-[13px] font-bold text-fg">
          {g.away.team.abbreviation} {g.away.score}–{g.home.score} {g.home.team.abbreviation}
        </span>
      ) : (
        <span className="t-mono text-[12px] text-fg-2">{g.startTimeTbd ? formatDateLabel(g.officialDate) : `${formatDateLabel(dateKeyInTz(g.startTime))} ${formatTime(g.startTime)}`}</span>
      )}
      <span className="label text-[8.5px]">{winner ? t('tournament.gameWon', { team: winner.team.abbreviation }) : live ? statusLabel(g) : g.startTime < asOf.toISOString() ? statusLabel(g) : '\u00a0'}</span>
    </Link>
  )
}

function NextGame({ game, now, label }: { game: Game; now: Date; label?: string }) {
  const live = game.status === 'live'
  return (
    <div className="flex flex-wrap items-center justify-between gap-6 border-t border-line px-7 py-5 max-md:gap-4 max-md:px-4">
      <div className="min-w-0">
        <div className="label text-[9.5px]" style={{ color: 'var(--t-text)' }}>
          {live ? t('tournament.liveNow') : t('tournament.nextGame')}
          {label ? ` · ${label}` : ''}
        </div>
        <Link to={`/game/${game.id}`} className="mt-1 flex items-center gap-3 hover:underline">
          <TeamLogo team={game.away.team} size={26} />
          <span className="t-cond text-[18px] text-fg">
            {game.away.team.shortName} <span className="text-fg-3">@</span> {game.home.team.shortName}
          </span>
          <TeamLogo team={game.home.team} size={26} />
        </Link>
        <div className="mt-1 t-mono text-[11px] text-fg-3">
          {live ? `${game.away.score}–${game.home.score} · ${statusLabel(game)}` : `${formatDateLabel(dateKeyInTz(game.startTime))} · ${formatTime(game.startTime)} ${t('tournament.lisbon')}`}
          {game.venue?.name ? ` · ${game.venue.name}` : ''}
        </div>
      </div>
      {!live && !game.startTimeTbd && <Countdown target={game.startTime} now={now} />}
    </div>
  )
}

// ---------------------------------------------------------------- heroes

function FinalHero({ e, compact, now }: { e: TournamentEvent; compact?: boolean; now: Date }) {
  const s = e.series!
  const [top, bottom] = s.teams
  const need = s.bestOf && s.bestOf > 1 ? Math.floor(s.bestOf / 2) + 1 : 4
  // Postponed dates stay in the source's list: one chip per game actually on.
  const played = s.games.filter((g) => g.status !== 'postponed' && g.status !== 'cancelled')
  const league = getLeague(e.league)
  const side = (st: typeof top, align: 'left' | 'right') =>
    st && (
      <Link to={`/team/${e.league}/${st.team.id}?season=${e.season}`} className={cx('flex min-w-0 items-center gap-4 hover:opacity-90 max-md:flex-col max-md:gap-2 max-md:text-center', align === 'right' && 'flex-row-reverse text-right max-md:flex-col max-md:text-center')}>
        <TeamLogo team={st.team} size={compact ? 52 : 76} className="max-md:h-11! max-md:w-11!" />
        <div className="min-w-0">
          <div className={cx('t-cond truncate leading-none', compact ? 'text-[24px]' : 'text-[clamp(26px,2.6vw,40px)]', 'max-md:text-[16px]', e.stage === 'champion' && !st.isWinner ? 'text-fg-3' : 'text-fg')}>{st.team.shortName}</div>
          <div className="mt-2">
            <Pips wins={st.wins} need={need} align={align} />
          </div>
        </div>
      </Link>
    )
  return (
    <section className={cx(THEME_CLASS[e.theme], 'hud hud-lg tour-backdrop relative overflow-hidden')} aria-label={e.name}>
      <div aria-hidden className="tour-stripe absolute inset-x-0 top-0 h-[3px]" />
      {e.stage === 'champion' && !compact && <Confetti id={e.id} />}
      <div className="relative flex items-center justify-between border-b border-line px-7 py-3 max-md:flex-wrap max-md:gap-2 max-md:px-4">
        <div className="flex items-center gap-3">
          <span className="t-display text-[clamp(20px,2vw,28px)] leading-none text-fg">{e.name}</span>
          <span className="t-mono text-[12px] text-fg-3">{e.season}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-2 py-0.5 t-mono text-[10px] font-bold tracking-[0.14em]" style={{ background: 'var(--t1)', color: 'var(--t-ink)' }}>
            {t(`tournament.stage.${e.stage}`).toUpperCase()}
          </span>
          <Link to={`/league/${e.league}?tab=playoffs&season=${e.season}`} className="label hover:text-fg">
            {league?.shortName} · {t('tournament.bracket')} →
          </Link>
        </div>
      </div>
      <div className={cx('relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 px-7 max-md:gap-2 max-md:px-3', compact ? 'py-6' : 'py-9 max-md:py-6')}>
        {side(top, 'left')}
        <div className="flex flex-col items-center gap-2 text-center">
          <div className={cx('t-mono font-bold leading-none text-fg max-md:text-[36px]', compact ? 'text-[40px]' : 'text-[58px]')}>
            {top?.wins ?? 0}
            <span className="mx-2 text-fg-3">–</span>
            {bottom?.wins ?? 0}
          </div>
          <div className="label max-w-[260px] text-[10px]" style={{ color: 'var(--t-text)' }}>
            {seriesLine(e, s)}
          </div>
          {s.bestOf && <div className="t-mono text-[10px] text-fg-3">{t('tournament.bestOf', { n: s.bestOf })}</div>}
        </div>
        {side(bottom, 'right')}
      </div>
      {e.stage === 'champion' && e.champion && !compact && (
        <div className="relative flex justify-center border-t border-line px-7 py-7">
          <ChampionCard team={e.champion} title={e.name} season={e.season} />
        </div>
      )}
      {e.nextGame && <NextGame game={e.nextGame} now={now} label={e.nextGame.seriesGameNumber ? t('tournament.game', { n: e.nextGame.seriesGameNumber }) : undefined} />}
      {!compact && played.length > 0 && (
        <div className="relative flex flex-wrap gap-2 border-t border-line px-7 py-4 max-md:px-4">
          {played.map((g, i) => (
            <GameChip key={g.id} g={g} n={g.seriesGameNumber ?? i + 1} asOf={now} />
          ))}
        </div>
      )}
    </section>
  )
}

function WbcHero({ e, now }: { e: TournamentEvent; now: Date }) {
  return (
    <section className={cx(THEME_CLASS.wbc, 'hud hud-lg tour-backdrop relative overflow-hidden')} aria-label={e.name}>
      <div aria-hidden className="tour-stripe absolute inset-x-0 top-0 h-[3px]" />
      {e.stage === 'champion' && <Confetti id={e.id} />}
      <div className="relative flex items-center justify-between border-b border-line px-7 py-3 max-md:flex-wrap max-md:gap-2 max-md:px-4">
        <div className="flex items-center gap-3">
          <span className="t-display text-[clamp(20px,2vw,28px)] leading-none text-fg">{e.name}</span>
          <span className="t-mono text-[12px] text-fg-3">{e.season}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-2 py-0.5 t-mono text-[10px] font-bold tracking-[0.14em]" style={{ background: 'var(--t1)', color: 'var(--t-ink)' }}>
            {(e.stage === 'champion' ? t('tournament.stage.champion') : (e.stageLabel ?? t('tournament.stage.live'))).toUpperCase()}
          </span>
          <Link to="/league/wbc" className="label hover:text-fg">
            {t('tournament.openWbc')} →
          </Link>
        </div>
      </div>
      {e.stage === 'champion' && e.champion ? (
        <div className="relative flex justify-center px-7 py-8">
          <ChampionCard team={e.champion} title={e.name} season={e.season} />
        </div>
      ) : (
        <>
          {e.nextGame && <NextGame game={e.nextGame} now={now} label={e.nextGame.description?.split(/[,:]/)[0]} />}
          {e.games.length > 0 && (
            <div className="relative grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3 border-t border-line px-7 py-5 max-md:px-4">
              {e.games.map((g) => (
                <ScoreTile key={g.id} game={g} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** The hero of one event; `compact` for the second final when two run at once. */
export function TournamentHero({ event, compact, asOf }: { event: TournamentEvent; compact?: boolean; asOf?: string }) {
  const live = useNow(1000)
  const now = asOf ? new Date(asOf) : live
  if (event.kind === 'wbc') return <WbcHero e={event} now={now} />
  if (!event.series) return null
  return <FinalHero e={event} compact={compact} now={now} />
}

/** Shown on top of a replayed Home: what day it is replaying, and the way back to today. */
export function ReplayBanner({ asOf }: { asOf: string }) {
  return (
    <div className="mb-6 flex items-center justify-between gap-4 border border-volt/40 bg-panel-2 px-5 py-2.5">
      <span className="label text-[10px] text-acc">
        {t('tournament.replay', { date: `${formatDateLabel(dateKeyInTz(asOf))} ${formatTime(asOf)}` })}
      </span>
      <Link to="/" className="label hover:text-fg">
        {t('tournament.backToToday')} →
      </Link>
    </div>
  )
}
