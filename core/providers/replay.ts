/**
 * Replay for sources that only publish plays (WBSC platform): one step per plate
 * appearance with the score and outs after it, no count or runners.
 */
import type { GameDetail, GameReplay } from '@shared/types'

export function replayFromPlays(detail: GameDetail): GameReplay {
  return {
    gameId: detail.game.id,
    detail: 'play',
    steps: detail.plays.map((p) => ({
      playIndex: p.index,
      inning: p.inning,
      half: p.half,
      kind: 'play' as const,
      text: p.description,
      ...(p.event ? { event: p.event } : {}),
      balls: 0,
      strikes: 0,
      outs: Math.min(p.outsAfter, 3),
      bases: {},
      away: p.awayScore,
      home: p.homeScore,
      ...(p.batter ? { batter: p.batter } : {}),
      ...(p.pitcher ? { pitcher: p.pitcher } : {}),
      ...(p.isScoringPlay ? { isScoring: true } : {})
    }))
  }
}
