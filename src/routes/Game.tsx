import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { m } from 'framer-motion'
import type { Bases, GameDetail, GameTeam, LiveState } from '@shared/types'
import { getLeague } from '@shared/leagues'
import { formatLongDate, formatTime } from '@shared/time'
import { t } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { useGameDetail, useGameMedia, useGameReplay } from '@/lib/queries'
import { dayOffsetLabel, inningLabel, isUnderway, localTimeTooltip, statusLabel } from '@/lib/gameFormat'
import { TeamLogo } from '@/components/TeamLogo'
import { Field } from '@/components/Field'
import { CountLights } from '@/components/CountLights'
import { LineScore } from '@/components/LineScore'
import { BoxscoreView } from '@/components/Boxscore'
import { PlayList } from '@/components/PlayList'
import { GameMediaSection } from '@/components/GameMedia'
import { ReplayPanel } from '@/components/Replay'
import { GameTypeTag } from '@/components/ScoreTile'
import { WithTeamColours } from '@/components/TeamColours'
import { AccentText, EASE, ErrorBox, Pane, Skeleton, Tabs, cx, teamPath, useTeamColour } from '@/components/ui'

type Tab = 'box' | 'plays' | 'scoring'

function TeamBlock({ side, align, dim, accent }: { side: GameTeam; align: 'left' | 'right'; dim: boolean; accent: string }) {
  const colour = useTeamColour(side.team.id, accent)
  return (
    <m.div
      initial={{ opacity: 0, x: align === 'left' ? -20 : 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className={cx('relative flex min-w-0 items-center gap-5 max-md:flex-col max-md:gap-2 max-md:text-center', align === 'right' && 'flex-row-reverse text-right max-md:flex-col max-md:text-center')}
    >
      <div className="relative">
        <div className="absolute -inset-12 opacity-30" style={{ background: `radial-gradient(closest-side, ${colour}, transparent)` }} />
        <TeamLogo team={side.team} size={88} className="relative max-md:h-12! max-md:w-12!" />
      </div>
      <div className="min-w-0">
        <div className="label">{side.team.locationName ?? ''}</div>
        <Link to={teamPath(side.team)} className={cx(
            't-cond block truncate leading-none hover:underline decoration-2 underline-offset-[6px]',
            // Long club names (Swallows, Golden Eagles) step down instead of being cut.
            side.team.shortName.length > 10 ? 'text-[clamp(22px,2.2vw,34px)]' : side.team.shortName.length > 7 ? 'text-[clamp(24px,2.5vw,38px)]' : 'text-[clamp(28px,3vw,46px)]',
            'max-md:text-[16px]',
            dim ? 'text-fg-3' : 'text-fg'
          )}
          title={side.team.name}>
          {side.team.shortName}
        </Link>
        {side.record && <div className="t-mono mt-1 text-[12px] text-fg-3">{`${side.record.wins}-${side.record.losses}`}</div>}
      </div>
    </m.div>
  )
}

function Scoreboard({ d }: { d: GameDetail }) {
  const g = d.game
  const league = getLeague(g.league)
  const accent = league?.accent ?? '#888'
  const awayColour = useTeamColour(g.away.team.id, accent)
  const homeColour = useTeamColour(g.home.team.id, accent)
  const live = g.status === 'live'
  const final = g.status === 'final'
  const awayDim = final && !g.away.isWinner
  const homeDim = final && !g.home.isWinner
  const offset = dayOffsetLabel(g)
  return (
    <Pane size="lg" className={cx('relative overflow-hidden', live && 'hud-live')}>
      <div className="pointer-events-none absolute inset-0 opacity-[0.18]" style={{ background: `linear-gradient(90deg, ${awayColour}, transparent 38%, transparent 62%, ${homeColour})` }} />
      <div className="relative flex items-center justify-between border-b border-line px-8 py-2.5 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-1 max-md:px-3">
        <AccentText colour={accent} className="t-mono text-[11px] tracking-[0.14em]">
          {league?.name.toUpperCase()}
        </AccentText>
        <GameTypeTag game={g} />
        <span className="label">
          {formatLongDate(g.officialDate)}
          {isUnderway(g) ? ` · ${formatTime(g.startTime)}` : ''}
        </span>
      </div>
      <div className="relative grid grid-cols-[1fr_auto_minmax(150px,auto)_auto_1fr] items-center gap-6 px-8 py-8 max-md:grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] max-md:gap-2 max-md:px-3 max-md:py-5">
        <TeamBlock side={g.away} align="left" dim={awayDim} accent={accent} />
        <div className={cx('w-28 text-right t-mono text-[88px] font-bold leading-none max-md:w-auto max-md:text-[40px]', awayDim ? 'text-fg-3' : 'text-fg')}>{isUnderway(g) ? g.away.score : ''}</div>
        <div className="flex flex-col items-center gap-2 text-center">
          {live && (
            <span className="flex items-center gap-1.5 bg-live px-2 py-0.5 t-mono text-[11px] font-bold tracking-[0.14em] text-white">
              <span className="blip h-1.5 w-1.5 bg-white" />
              {t('game.live').toUpperCase()}
            </span>
          )}
          <span className="t-cond text-[22px] text-fg max-md:text-[15px]" title={localTimeTooltip(g)}>
            {live ? inningLabel(g.inning) || g.statusDetail : statusLabel(g)}
            {offset && !isUnderway(g) && <sup className="ml-0.5 text-[11px] text-acc">{offset}</sup>}
          </span>
          {!isUnderway(g) && <span className="label">{t('game.lisbonTime')}</span>}
          {g.seriesGameNumber && g.gameType === 'postseason' && <span className="label text-gold">{t('game.gameN', { n: g.seriesGameNumber })}</span>}
        </div>
        <div className={cx('w-28 t-mono text-[88px] font-bold leading-none max-md:w-auto max-md:text-[40px]', homeDim ? 'text-fg-3' : 'text-fg')}>{isUnderway(g) ? g.home.score : ''}</div>
        <TeamBlock side={g.home} align="right" dim={homeDim} accent={accent} />
      </div>
      {g.venue && (
        <div className="relative border-t border-line px-8 py-2 text-center label max-md:px-3">
          {g.venue.name}
          {g.venue.city ? ` · ${g.venue.city}` : ''}
        </div>
      )}
    </Pane>
  )
}

/** Infield with lit bases and the runners' names. */
function LiveStrip({ live }: { live: LiveState | null }) {
  if (!live) return null
  return (
    <div className="matrix hud flex flex-wrap items-center gap-8 px-8 py-5 max-md:gap-5 max-md:px-4" style={{ ['--edge' as string]: 'rgb(255 255 255 / 0.1)' }}>
      <Field bases={live.bases} outs={live.outs} />
      <CountLights balls={live.balls} strikes={live.strikes} outs={live.outs} />
      <div className="flex min-w-[280px] flex-1 flex-col gap-3 max-md:min-w-0">
        {live.pitcher && (
          <div className="flex items-baseline gap-3">
            <span className="w-20 t-mono text-[11px] tracking-[0.14em] text-[#7b818c]">{t('game.pitching').toUpperCase()}</span>
            <span className="t-cond text-[19px] text-white">{live.pitcher.name}</span>
            <span className="t-mono text-[11px] text-[#7b818c]">{live.pitcher.pitchHand ? `${live.pitcher.pitchHand}HP` : ''}</span>
          </div>
        )}
        {live.batter && (
          <div className="flex items-baseline gap-3">
            <span className="w-20 t-mono text-[11px] tracking-[0.14em] text-[#d4ff3a]">{t('game.atBat').toUpperCase()}</span>
            <span className="t-cond text-[19px] text-white">{live.batter.name}</span>
            <span className="t-mono text-[11px] text-[#7b818c]">{live.batter.batSide ? `${t('game.bats')} ${live.batter.batSide}` : ''}</span>
          </div>
        )}
        {live.onDeck && (
          <div className="flex items-baseline gap-3">
            <span className="w-20 t-mono text-[11px] tracking-[0.14em] text-[#7b818c]">{t('game.onDeck').toUpperCase()}</span>
            <span className="t-cond text-[15px] text-[#a3a9b3]">{live.onDeck.name}</span>
          </div>
        )}
        {live.lastPlay && <div className="border-t border-white/10 pt-3 text-[13.5px] text-[#cfd3d9]">{live.lastPlay}</div>}
      </div>
    </div>
  )
}

function ReplayLauncher({ pitchByPitch, onOpen }: { pitchByPitch: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hud hud-sm hud-hover group flex items-center gap-4 px-5 py-3 text-left focus-visible:outline-2 focus-visible:outline-volt"
    >
      <span className="flex h-9 w-9 items-center justify-center bg-volt text-[13px] text-volt-ink transition-transform group-hover:scale-110">▶</span>
      <span>
        <span className="t-cond block text-[16px] text-fg">{t('replay.open')}</span>
        <span className="t-mono block text-[11px] text-fg-3">{pitchByPitch ? t('replay.openSub') : t('replay.openSubPlays')}</span>
      </span>
    </button>
  )
}

function PregameCard({ d }: { d: GameDetail }) {
  const g = d.game
  if (isUnderway(g) || (!g.away.probablePitcher && !g.home.probablePitcher)) return null
  return (
    <Pane className="px-6 py-4">
      <h3 className="label mb-3">{t('game.probablePitchers')}</h3>
      <div className="grid grid-cols-2 gap-6">
        {(['away', 'home'] as const).map((k) => (
          <div key={k} className="flex items-center gap-3">
            <TeamLogo team={g[k].team} size={26} />
            <span className="t-cond text-[16px] text-fg">{g[k].probablePitcher?.name ?? t('game.tbdPitcher')}</span>
          </div>
        ))}
      </div>
    </Pane>
  )
}

function GameInfo({ d }: { d: GameDetail }) {
  const items: [string, string][] = []
  const dec = d.game.decisions
  if (dec?.winner) items.push([t('game.win'), dec.winner.name])
  if (dec?.loser) items.push([t('game.loss'), dec.loser.name])
  if (dec?.save) items.push([t('game.save'), dec.save.name])
  if (d.weather) items.push([t('game.weather'), [d.weather.condition, d.weather.temp && `${d.weather.temp}°F`, d.weather.wind].filter(Boolean).join(' · ')])
  if (d.attendance) items.push([t('game.attendance'), d.attendance.toLocaleString('en-US')])
  if (d.durationMinutes) items.push([t('game.duration'), `${Math.floor(d.durationMinutes / 60)}:${String(d.durationMinutes % 60).padStart(2, '0')}`])
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap border-y border-line">
      {items.map(([k, v]) => (
        <div key={k} className="border-r border-line px-5 py-3 last:border-r-0">
          <div className="label">{k}</div>
          <div className="mt-0.5 t-cond text-[14.5px] text-fg">{v}</div>
        </div>
      ))}
    </div>
  )
}

/** The browser tab: "CAR 0-5 ARA" once the game is on, "CAR @ ARA" before. */
function gameTitle(g: GameDetail['game']): string {
  const [a, h] = [g.away.team.abbreviation, g.home.team.abbreviation]
  return isUnderway(g) ? `${a} ${g.away.score ?? 0}-${g.home.score ?? 0} ${h}` : `${a} @ ${h}`
}

export function GameRoute() {
  const { gameId = '' } = useParams()
  const q = useGameDetail(gameId)
  const status = q.data?.game.status
  const media = useGameMedia(gameId, status === 'final' || status === 'live')
  const [tab, setTab] = useState<Tab>('box')
  const [replayOn, setReplayOn] = useState(false)
  const replay = useGameReplay(gameId, replayOn)
  usePageTitle(q.data && gameTitle(q.data.game))

  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!q.data)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-28" />
        <Skeleton className="h-96" />
      </div>
    )

  const d = q.data
  const g = d.game
  const league = getLeague(g.league)
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'box', label: t('game.tab.box'), show: !!d.boxscore },
    { id: 'plays', label: t('game.tab.plays'), show: d.plays.length > 0 },
    { id: 'scoring', label: t('game.tab.scoring'), show: d.plays.some((p) => p.isScoringPlay) }
  ]
  const visible = tabs.filter((x) => x.show)
  const active = visible.find((x) => x.id === tab) ? tab : visible[0]?.id

  return (
    <WithTeamColours ids={[g.away.team.id, g.home.team.id]}>
      <div className="flex flex-col gap-5">
        {league && (
          <Link to={`/league/${league.id}?date=${g.officialDate}`} className="label flex w-fit items-center gap-2 hover:text-fg">
            <span className="text-acc">‹</span> {t('game.backTo', { league: league.shortName })}
          </Link>
        )}
        <Scoreboard d={d} />
        <LiveStrip live={g.status === 'live' ? d.live : null} />
        {g.status === 'final' && d.plays.length > 0 && !replayOn && (
          <ReplayLauncher pitchByPitch={d.capabilities.pitchByPitch} onOpen={() => setReplayOn(true)} />
        )}
        {replayOn && !replay.data && (replay.error ? <ErrorBox error={replay.error} onRetry={() => replay.refetch()} /> : <Skeleton className="h-[330px]" />)}
        {replayOn && replay.data && replay.data.steps.length > 0 && <ReplayPanel game={g} replay={replay.data} onClose={() => setReplayOn(false)} />}
        <PregameCard d={d} />
        {d.linescore && d.linescore.innings.length > 0 && (
          <div className="overflow-x-auto">
            <LineScore game={g} linescore={d.linescore} />
          </div>
        )}
        <GameInfo d={d} />
        <GameMediaSection media={media.data} />

        {visible.length > 0 && active && (
          <div className="mt-4">
            <Tabs<Tab> id="game" value={active} onChange={setTab} accent={league?.accent} tabs={visible.map((x) => ({ id: x.id, label: x.label }))} />
            {active === 'box' && d.boxscore && <BoxscoreView box={d.boxscore} />}
            {active === 'plays' && <PlayList plays={d.plays} game={g} />}
            {active === 'scoring' && <PlayList plays={d.plays} game={g} scoringOnly />}
          </div>
        )}
      </div>
    </WithTeamColours>
  )
}
