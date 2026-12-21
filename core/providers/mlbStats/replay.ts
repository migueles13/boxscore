/**
 * Replay steps from the MLB Stats live feed: every pitch and action with the
 * count, outs, runners and score at that moment, then the result of each plate
 * appearance. Pure function, tested against a recorded final feed.
 */
import type { Bases, ReplayStep } from '@shared/types'
import type { RawFeed, RawPlay } from './raw'
import { mapPerson } from './mappers'

const hand = <T extends string>(code: string | undefined, allowed: readonly T[]): T | undefined => (allowed.includes(code as T) ? (code as T) : undefined)

function basesAfter(p: RawPlay): Bases {
  const out: Bases = {}
  const first = mapPerson(p.matchup.postOnFirst)
  const second = mapPerson(p.matchup.postOnSecond)
  const third = mapPerson(p.matchup.postOnThird)
  if (first) out.first = first
  if (second) out.second = second
  if (third) out.third = third
  return out
}

export function mapReplay(feed: RawFeed): ReplayStep[] {
  const steps: ReplayStep[] = []
  let bases: Bases = {}
  let away = 0
  let home = 0
  let half = ''
  for (const p of feed.liveData.plays.allPlays) {
    if (p.about.isComplete === false) break
    const key = `${p.about.inning}-${p.about.halfInning}`
    if (key !== half) {
      half = key
      bases = {}
    }
    const batterRef = mapPerson(p.matchup.batter)
    const pitcherRef = mapPerson(p.matchup.pitcher)
    const batSide = hand(p.matchup.batSide?.code, ['L', 'R', 'S'] as const)
    const pitchHand = hand(p.matchup.pitchHand?.code, ['L', 'R'] as const)
    const batter = batterRef ? { ...batterRef, ...(batSide ? { batSide } : {}) } : undefined
    const pitcher = pitcherRef ? { ...pitcherRef, ...(pitchHand ? { pitchHand } : {}) } : undefined
    const base = { playIndex: p.about.atBatIndex, inning: p.about.inning, half: p.about.halfInning, ...(batter ? { batter } : {}), ...(pitcher ? { pitcher } : {}) }

    let outs = steps.length && steps.at(-1)!.half === p.about.halfInning && steps.at(-1)!.inning === p.about.inning ? steps.at(-1)!.outs : 0
    for (const e of p.playEvents ?? []) {
      const text = e.details?.description
      if (!text) continue
      const count = e.count ?? { balls: 0, strikes: 0, outs }
      // The pitch that ends the plate appearance is shown by the result step.
      if (e.isPitch && e.details?.isInPlay) continue
      outs = count.outs
      const speed = (e.pitchData as { startSpeed?: number } | undefined)?.startSpeed
      steps.push({
        ...base,
        kind: e.isPitch ? 'pitch' : 'action',
        text,
        balls: Math.min(count.balls, 3),
        strikes: Math.min(count.strikes, 2),
        outs: count.outs,
        bases,
        away,
        home,
        ...(e.isPitch ? { pitch: { ...(e.details?.type?.description ? { type: e.details.type.description } : {}), ...(speed ? { speed } : {}), ...(e.pitchNumber ? { number: e.pitchNumber } : {}) } } : {})
      })
    }

    away = p.result.awayScore ?? away
    home = p.result.homeScore ?? home
    bases = basesAfter(p)
    const last = steps.at(-1)
    const sameAb = last?.playIndex === p.about.atBatIndex
    steps.push({
      ...base,
      kind: 'play',
      text: p.result.description ?? p.result.event ?? '',
      ...(p.result.event ? { event: p.result.event } : {}),
      balls: sameAb ? last!.balls : 0,
      strikes: sameAb ? last!.strikes : 0,
      outs: p.count.outs,
      bases: p.count.outs >= 3 ? {} : bases,
      away,
      home,
      ...(p.about.isScoringPlay ? { isScoring: true } : {})
    })
  }
  return steps
}
