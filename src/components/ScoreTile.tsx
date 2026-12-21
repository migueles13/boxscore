import { Link } from 'react-router'
import { motion } from 'framer-motion'
import type { Game, GameTeam } from '@shared/types'
import { getLeague } from '@shared/leagues'
import { t } from '@/i18n'
import { dayOffsetLabel, isUnderway, localTimeTooltip, statusLabel } from '@/lib/gameFormat'
import { MiniDiamond } from './MiniDiamond'
import { TeamLogo } from './TeamLogo'
import { cx, useTeamColour } from './ui'

function TeamRow({ side, game, isWinner, accent }: { side: GameTeam; game: Game; isWinner: boolean; accent: string }) {
  const colour = useTeamColour(side.team.id, accent)
  const dim = game.status === 'final' && !isWinner
  return (
    <div className="relative flex h-10 items-center gap-3 pl-4 pr-4">
      <span className="absolute inset-y-1.5 left-0 w-[3px]" style={{ background: colour }} />
      <TeamLogo team={side.team} size={26} />
      <div className="min-w-0 flex-1">
        <div className={cx('truncate t-cond text-[16px] leading-tight', dim ? 'text-fg-3' : 'text-fg')} title={side.team.name}>
          {side.team.shortName}
        </div>
      </div>
      {side.record && <span className="t-mono shrink-0 text-[10.5px] text-fg-3">{`${side.record.wins}-${side.record.losses}`}</span>}
      {isUnderway(game) && (
        <motion.span
          key={side.score}
          initial={{ y: -8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3 }}
          className={cx('w-8 shrink-0 text-right t-mono text-[24px] font-bold leading-none', dim ? 'text-fg-3' : 'text-fg')}
        >
          {side.score ?? 0}
        </motion.span>
      )}
      {isWinner && game.status === 'final' && <span className="absolute right-0 h-0 w-0 border-y-[5px] border-r-[6px] border-y-transparent border-r-acc" aria-hidden />}
    </div>
  )
}

/** Small tag for game types that are not regular season. */
export function GameTypeTag({ game }: { game: Game }) {
  if (game.gameType === 'spring') return <span className="t-mono text-[10px] tracking-[0.12em] text-acc">{t('game.springTraining').toUpperCase()}</span>
  if (game.gameType === 'postseason' && game.seriesDescription)
    return (
      <span className="truncate t-mono text-[10px] tracking-[0.1em] text-gold">
        {game.seriesDescription.toUpperCase()}
        {game.seriesGameNumber && game.gamesInSeries !== 1 ? ` · G${game.seriesGameNumber}` : ''}
      </span>
    )
  if (game.gameType === 'exhibition') return <span className="t-mono text-[10px] tracking-[0.12em] text-fg-3">{t('game.exhibition').toUpperCase()}</span>
  if (game.gameType === 'allstar') return <span className="t-mono text-[10px] tracking-[0.12em] text-gold">{t('game.allStar').toUpperCase()}</span>
  return null
}

/** Scoreboard tile for one game; links to the game page. */
export function ScoreTile({ game, showLeague }: { game: Game; showLeague?: boolean }) {
  const live = game.status === 'live'
  const league = getLeague(game.league)
  const accent = league?.accent ?? '#888'
  const offset = dayOffsetLabel(game)
  const awayWins = game.away.isWinner ?? (game.status === 'final' && (game.away.score ?? 0) > (game.home.score ?? 0))
  const homeWins = game.home.isWinner ?? (game.status === 'final' && (game.home.score ?? 0) > (game.away.score ?? 0))
  const footer =
    game.status === 'final' && game.decisions
      ? [
          game.decisions.winner && `W ${game.decisions.winner.name}`,
          game.decisions.loser && `L ${game.decisions.loser.name}`,
          game.decisions.save && `S ${game.decisions.save.name}`
        ]
          .filter(Boolean)
          .join('   ')
      : (game.status === 'scheduled' || game.status === 'pregame') && (game.away.probablePitcher || game.home.probablePitcher)
        ? `${game.away.probablePitcher?.name ?? t('game.tbdPitcher')}  vs  ${game.home.probablePitcher?.name ?? t('game.tbdPitcher')}`
        : null

  return (
    <Link to={`/game/${game.id}`} className={cx('hud hud-sm hud-hover group flex h-full min-w-0 flex-col', live && 'hud-live')}>
      <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-3">
        <div className="flex items-center gap-2">
          {live && (
            <span className="flex items-center gap-1.5 bg-live px-1.5 py-[1px] t-mono text-[10px] font-bold tracking-[0.12em] text-white">
              <span className="blip h-1.5 w-1.5 bg-white" />
              {t('game.live').toUpperCase()}
            </span>
          )}
          <span className={cx('t-mono text-[11.5px] tracking-[0.06em]', live ? 'text-fg' : 'text-fg-2')} title={localTimeTooltip(game)}>
            {statusLabel(game).toUpperCase()}
            {offset && !isUnderway(game) && <sup className="ml-0.5 text-[9px] text-acc">{offset}</sup>}
          </span>
        </div>
        <div className="min-w-0 flex items-center gap-2">
          <GameTypeTag game={game} />
          {showLeague && league && (
            <span className="t-mono text-[10px] tracking-[0.12em]" style={{ color: accent }}>
              {league.shortName.toUpperCase()}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center pb-2">
        <div className="flex flex-1 flex-col">
          <TeamRow side={game.away} game={game} isWinner={awayWins} accent={accent} />
          <TeamRow side={game.home} game={game} isWinner={homeWins} accent={accent} />
        </div>
        {live && game.situation && (
          <div className="mr-4 flex flex-col items-center gap-1 border-l border-line pl-3">
            <MiniDiamond bases={game.situation.bases} outs={game.situation.outs} />
            <span className="t-mono text-[11px] text-fg-2">
              {game.situation.balls}-{game.situation.strikes}
            </span>
          </div>
        )}
      </div>

      {footer && <div className="mt-auto truncate border-t border-line px-4 py-2 t-mono text-[10.5px] text-fg-3">{footer}</div>}
    </Link>
  )
}
