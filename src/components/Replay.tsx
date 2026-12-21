import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Game, GameReplay, ReplayStep } from '@shared/types'
import { getLeague } from '@shared/leagues'
import { t } from '@/i18n'
import { Field } from './Field'
import { CountLights } from './CountLights'
import { TeamLogo } from './TeamLogo'
import { EASE, Segmented, cx, useTeamColour } from './ui'

type Speed = '1' | '2' | '4'

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** Milliseconds a step stays on screen at 1x: results linger longer than pitches. */
const dwell = (s: ReplayStep): number => (s.kind === 'play' ? (s.isScoring ? 3200 : 2300) : s.kind === 'action' ? 1600 : 1100)

/** First step of every half-inning, for the inning jump buttons and scrubber ticks. */
function halfStarts(steps: ReplayStep[]): { index: number; inning: number; half: ReplayStep['half'] }[] {
  const out: { index: number; inning: number; half: ReplayStep['half'] }[] = []
  steps.forEach((s, i) => {
    const prev = steps[i - 1]
    if (!prev || prev.inning !== s.inning || prev.half !== s.half) out.push({ index: i, inning: s.inning, half: s.half })
  })
  return out
}

function ScoreChip({ team, runs, batting }: { team: Game['away']['team']; runs: number; batting: boolean }) {
  const colour = useTeamColour(team.id, getLeague(team.league)?.accent ?? '#888')
  return (
    <div className={cx('flex items-center gap-2.5 border-l-2 px-3 py-1.5', batting ? 'bg-white/[0.06]' : '')} style={{ borderColor: colour }}>
      <TeamLogo team={team} size={22} />
      <span className="t-cond w-12 text-[15px] text-white">{team.abbreviation}</span>
      <motion.span key={runs} initial={{ scale: 1.5, color: '#d4ff3a' }} animate={{ scale: 1, color: '#ffffff' }} transition={{ duration: 0.6 }} className="t-mono w-7 text-right text-[20px] tabular">
        {runs}
      </motion.span>
    </div>
  )
}

function IconButton({ label, onClick, children, primary }: { label: string; onClick: () => void; children: React.ReactNode; primary?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        'flex h-9 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-volt',
        primary ? 'w-12 bg-volt text-volt-ink hover:brightness-110' : 'w-9 border border-white/15 text-[#cfd3d9] hover:border-white/40 hover:text-white'
      )}
    >
      {children}
    </button>
  )
}

/**
 * Replay of a finished game: steps through every pitch (or plate appearance)
 * with the count, outs, runners and score as they were at that moment.
 */
export function ReplayPanel({ game, replay, onClose }: { game: Game; replay: GameReplay; onClose: () => void }) {
  const steps = replay.steps
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>('1')
  const starts = useMemo(() => halfStarts(steps), [steps])
  const step = steps[Math.min(index, steps.length - 1)]
  const panel = useRef<HTMLDivElement>(null)

  // Autoplay: wait the step's dwell time (divided by the speed), then advance.
  useEffect(() => {
    if (!playing || !step) return
    if (index >= steps.length - 1) {
      setPlaying(false)
      return
    }
    const id = window.setTimeout(() => setIndex((i) => Math.min(i + 1, steps.length - 1)), dwell(step) / Number(speed))
    return () => window.clearTimeout(id)
  }, [playing, index, speed, step, steps.length])

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(steps.length - 1, i))), [steps.length])
  const nextPlay = useCallback(() => {
    const i = steps.findIndex((s, j) => j > index && s.kind === 'play')
    go(i === -1 ? steps.length - 1 : i)
  }, [steps, index, go])
  const prevPlay = useCallback(() => {
    let i = index - 1
    while (i > 0 && steps[i]!.kind !== 'play') i--
    // Already on a result: go to the one before it.
    if (i === index - 1 && steps[index]?.kind === 'play') {
      i--
      while (i > 0 && steps[i]!.kind !== 'play') i--
    }
    go(i)
  }, [steps, index, go])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === ' ') {
      e.preventDefault()
      setPlaying((p) => !p)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      if (e.shiftKey) nextPlay()
      else go(index + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (e.shiftKey) prevPlay()
      else go(index - 1)
    } else if (e.key === 'Escape') onClose()
  }

  useEffect(() => panel.current?.focus(), [])

  if (!step) return null
  const top = step.half === 'top'
  const recent = steps.slice(0, index + 1).filter((s) => s.kind === 'play').slice(-4).reverse()
  const pct = steps.length > 1 ? (index / (steps.length - 1)) * 100 : 0

  return (
    <motion.section
      ref={panel}
      tabIndex={-1}
      onKeyDown={onKey}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      aria-label={t('replay.title')}
      className="matrix hud outline-none"
      style={{ ['--edge' as string]: 'rgb(212 255 58 / 0.35)' }}
    >
      {/* Header: replay badge, inning, running score. */}
      <div className="flex flex-wrap items-center gap-4 border-b border-white/10 px-6 py-3">
        <span className="t-mono bg-volt px-2 py-0.5 text-[10px] tracking-[0.18em] text-volt-ink">{t('replay.badge')}</span>
        <span className="t-cond text-[18px] text-white">
          {top ? '▲' : '▼'} {ordinal(step.inning)}
        </span>
        <div className="flex gap-1">
          <ScoreChip team={game.away.team} runs={step.away} batting={top} />
          <ScoreChip team={game.home.team} runs={step.home} batting={!top} />
        </div>
        <span className="t-mono ml-auto text-[10.5px] text-[#7b818c]">
          {replay.detail === 'pitch' ? t('replay.pitchByPitch') : t('replay.playByPlay')} · {index + 1}/{steps.length}
        </span>
        <button type="button" onClick={onClose} className="t-mono text-[10.5px] tracking-[0.14em] text-[#a3a9b3] hover:text-white" aria-label={t('replay.close')}>
          ✕ {t('replay.close').toUpperCase()}
        </button>
      </div>

      {/* Field, count and the moment itself. */}
      <div className="flex flex-wrap items-center gap-8 px-8 py-5">
        <Field bases={step.bases} outs={step.outs} />
        <CountLights balls={step.balls} strikes={step.strikes} outs={step.outs} />
        <div className="flex min-w-[300px] flex-1 flex-col gap-2.5">
          {step.pitcher && (
            <div className="flex items-baseline gap-3">
              <span className="w-20 t-mono text-[9.5px] tracking-[0.14em] text-[#7b818c]">{t('game.pitching').toUpperCase()}</span>
              <span className="t-cond text-[18px] text-white">{step.pitcher.name}</span>
            </div>
          )}
          {step.batter && (
            <div className="flex items-baseline gap-3">
              <span className="w-20 t-mono text-[9.5px] tracking-[0.14em] text-[#d4ff3a]">{t('game.atBat').toUpperCase()}</span>
              <span className="t-cond text-[18px] text-white">{step.batter.name}</span>
            </div>
          )}
          <div className="min-h-[56px] border-t border-white/10 pt-3">
            <AnimatePresence mode="wait">
              <motion.div key={index} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                {step.kind === 'play' && step.event && (
                  <span className={cx('t-mono mr-2 px-1.5 py-0.5 text-[10px] tracking-[0.12em]', step.isScoring ? 'bg-volt text-volt-ink' : 'bg-white/10 text-white')}>{step.event.toUpperCase()}</span>
                )}
                {step.pitch && (
                  <span className="t-mono mr-2 text-[11px] text-[#a3a9b3]">
                    {step.pitch.number ? `#${step.pitch.number} ` : ''}
                    {step.pitch.type ?? ''}
                    {step.pitch.speed ? ` · ${step.pitch.speed.toFixed(1)} mph` : ''}
                  </span>
                )}
                <span className={cx('text-[14px]', step.kind === 'play' ? 'text-white' : 'text-[#cfd3d9]')}>{step.text}</span>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <ol className="hidden w-[300px] flex-col gap-1.5 self-stretch border-l border-white/10 pl-5 xl:flex" aria-label={t('replay.recent')}>
          {recent.map((s) => (
            <li key={s.playIndex} className="text-[12px] leading-snug text-[#a3a9b3]">
              <span className={cx('t-mono mr-1.5 text-[10px]', s.isScoring ? 'text-[#d4ff3a]' : 'text-[#7b818c]')}>
                {s.half === 'top' ? '▲' : '▼'}
                {s.inning}
              </span>
              {s.text}
            </li>
          ))}
        </ol>
      </div>

      {/* Scrubber: half-innings as segments, scoring plays as volt marks. */}
      <div className="border-t border-white/10 px-6 pb-4 pt-3">
        <div className="relative h-7">
          <div className="absolute inset-x-0 top-3 h-[3px] bg-white/10" />
          <motion.div className="absolute left-0 top-3 h-[3px] bg-volt" animate={{ width: `${pct}%` }} transition={{ duration: 0.2 }} />
          {starts.map((s) => (
            <span key={s.index} className="absolute top-1 h-[11px] w-px bg-white/25" style={{ left: `${(s.index / Math.max(1, steps.length - 1)) * 100}%` }}>
              {s.half === 'top' && <span className="t-mono absolute left-1 top-[13px] text-[9px] text-[#7b818c]">{s.inning}</span>}
            </span>
          ))}
          {steps.map((s, i) =>
            s.isScoring ? <span key={i} className="absolute top-[9px] h-[9px] w-[9px] -translate-x-1/2 rotate-45 bg-volt" style={{ left: `${(i / Math.max(1, steps.length - 1)) * 100}%` }} /> : null
          )}
          <input
            type="range"
            min={0}
            max={steps.length - 1}
            value={index}
            onChange={(e) => go(Number(e.target.value))}
            aria-label={t('replay.position')}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <IconButton label={t('replay.prevPlay')} onClick={prevPlay}>
            ⏮
          </IconButton>
          <IconButton label={t('replay.prevStep')} onClick={() => go(index - 1)}>
            ‹
          </IconButton>
          <IconButton label={playing ? t('replay.pause') : t('replay.play')} onClick={() => setPlaying((p) => !p)} primary>
            {playing ? '❚❚' : '▶'}
          </IconButton>
          <IconButton label={t('replay.nextStep')} onClick={() => go(index + 1)}>
            ›
          </IconButton>
          <IconButton label={t('replay.nextPlay')} onClick={nextPlay}>
            ⏭
          </IconButton>
          <div className="ml-3">
            <Segmented<Speed> id="replay-speed" label={t('replay.speed')} value={speed} onChange={setSpeed} options={[{ value: '1', label: '1×' }, { value: '2', label: '2×' }, { value: '4', label: '4×' }]} />
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1" role="group" aria-label={t('replay.jump')}>
            <span className="label mr-1 text-[9px]">{t('replay.inning')}</span>
            {starts
              .filter((s) => s.half === 'top')
              .map((s) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => go(s.index)}
                  className={cx('t-mono h-7 w-7 text-[11px] transition-colors', step.inning === s.inning ? 'bg-white/15 text-white' : 'text-[#7b818c] hover:text-white')}
                  aria-label={t('replay.toInning', { inning: s.inning })}
                >
                  {s.inning}
                </button>
              ))}
          </div>
        </div>
        <p className="t-mono mt-2 text-[9.5px] text-[#5a606a]">{t('replay.keys')}</p>
      </div>
    </motion.section>
  )
}
