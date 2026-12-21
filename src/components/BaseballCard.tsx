/**
 * The player page header: a trading card. Front: photo (or drawn artwork when the
 * source has none), number, position, team. Click or press the button to flip it:
 * the back carries the recent seasons and the career line, like the classic cards.
 * The card tilts toward the pointer with a holographic sheen (off with reduced motion).
 */
import { useState, type PointerEvent } from 'react'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { formatStat } from '@shared/stats'
import type { PlayerPage, PlayerPhotoCredit, PlayerSeasonRow, StatGroup } from '@shared/types'
import type { LeagueId } from '@shared/leagues'
import { t } from '@/i18n'
import { TeamLogo } from './TeamLogo'
import { Led, cx, useReadableColour } from './ui'
import { openExternal } from '@/lib/api'
import { useImage, usePhotoCredit } from '@/lib/useImage'

const W = 300
const H = 420
const CLIP = 'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)'

const BACK_KEYS: Record<StatGroup, string[]> = {
  hitting: ['g', 'h', 'hr', 'rbi', 'sb', 'avg', 'ops'],
  pitching: ['g', 'w', 'l', 'era', 'ip', 'so', 'whip']
}
const BACK_LABELS: Record<string, string> = { g: 'G', h: 'H', hr: 'HR', rbi: 'RBI', sb: 'SB', avg: 'AVG', ops: 'OPS', w: 'W', l: 'L', era: 'ERA', ip: 'IP', so: 'SO', whip: 'WHIP' }

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /^\p{Lu}/u.test(w))
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
}

function Artwork({ player, colour }: { player: PlayerPage; colour: string }) {
  // No photo: the jersey number, huge and outlined, over the team colour.
  const mark = player.number ?? initials(player.name)
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: `radial-gradient(120% 90% at 30% 20%, color-mix(in srgb, ${colour} 55%, #0b0d12) 0%, #07080b 75%)` }} />
      <div className="hatch absolute inset-0 opacity-40" />
      <div
        className="t-display absolute -right-3 bottom-4 select-none leading-none text-transparent"
        style={{ fontSize: mark.length > 2 ? 150 : 230, WebkitTextStroke: `2px color-mix(in srgb, ${colour} 70%, white)`, opacity: 0.9 }}
      >
        {mark}
      </div>
      <svg viewBox="0 0 120 160" className="absolute bottom-0 left-4 h-[78%] opacity-[0.22]" fill="currentColor" style={{ color: colour }}>
        {/* A batter's silhouette: cap, head, shoulders. */}
        <path d="M60 18c-14 0-24 9-26 20l-6 2v6h8c2 10 11 18 24 18s22-8 24-18h2v-8c-2-11-12-20-26-20Zm-46 142c2-34 20-58 46-62 26 4 44 28 46 62Z" />
      </svg>
    </div>
  )
}

function Front({ player, colour, mainTeam }: { player: PlayerPage; colour: string; mainTeam?: { id?: string; name: string; league?: LeagueId } }) {
  const [photoOk, setPhotoOk] = useState(!!player.photoUrl)
  const [loaded, setLoaded] = useState(false)
  const photo = useImage(player.photoUrl)
  const last = player.lastName ?? player.name.split(' ').slice(-1)[0] ?? player.name
  const first = player.firstName ?? player.name.replace(last, '').trim()
  // Retired: the club of most of his career (logo only; the line below says "Retired").
  const team = player.currentTeam ?? (mainTeam?.id ? { id: mainTeam.id, name: mainTeam.name, league: mainTeam.league } : undefined)
  return (
    <div className="absolute inset-0 [backface-visibility:hidden]" style={{ clipPath: CLIP, background: colour }}>
      <div className="absolute inset-[3px] overflow-hidden bg-bg-deep" style={{ clipPath: CLIP }}>
        <Artwork player={player} colour={colour} />
        {photoOk && photo && (
          <img
            src={photo}
            alt=""
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setPhotoOk(false)}
            className={cx('absolute inset-x-0 top-0 h-[78%] w-full object-cover object-top transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0')}
          />
        )}
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="bg-volt px-2 py-0.5 t-cond text-[13px] text-volt-ink">{player.position}</span>
          {player.number && <span className="border border-white/25 bg-black/40 px-1.5 py-0.5 t-mono text-[12px] text-white">#{player.number}</span>}
          {player.hallOfFame && <span className="bg-gold px-1.5 py-0.5 t-cond text-[12px] tracking-[0.06em] text-black">★ HOF</span>}
        </div>
        {team && (
          <div className="absolute right-3 top-3 rounded-full bg-black/35 p-1.5 backdrop-blur-sm">
            <TeamLogo team={{ id: team.id, abbreviation: '', name: team.name, league: team.league ?? 'mlb', logoUrl: 'source' }} size={38} />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-10" style={{ background: 'linear-gradient(to top, #07080b 55%, transparent)' }}>
          <div className="label text-[10px] text-white/70">{first}</div>
          <div className="t-display truncate text-[34px] text-white" style={{ textShadow: `0 2px 18px color-mix(in srgb, ${colour} 60%, transparent)` }}>
            {last}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="truncate t-cond text-[12.5px] text-white/80">{player.currentTeam?.name ?? (player.active ? '' : t('player.retired'))}</span>
            <span className="label shrink-0 text-[8.5px] text-white/45">Boxscore · {new Date().getFullYear()}</span>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: colour }} />
      </div>
    </div>
  )
}

function backRows(player: PlayerPage, group: StatGroup): PlayerSeasonRow[] {
  return player[group].rows.slice(-7)
}

function Back({ player, colour }: { player: PlayerPage; colour: string }) {
  const group = player.primary
  const keys = BACK_KEYS[group]
  const rows = backRows(player, group)
  const text = useReadableColour(colour, 7)
  const totals = player[group].totals
  const bio = [player.bats && player.throws ? `B/T ${player.bats}/${player.throws}` : null, player.height, player.weight ? `${player.weight} lb` : null].filter(Boolean).join(' · ')
  return (
    <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]" style={{ clipPath: CLIP, background: colour }}>
      <div className="absolute inset-[3px] flex flex-col overflow-hidden bg-panel px-3.5 pb-3 pt-3" style={{ clipPath: CLIP }}>
        <div
          className="absolute inset-0"
          aria-hidden
          style={{ backgroundImage: 'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)', backgroundSize: '14px 14px', opacity: 0.35 }}
        />
        <div className="relative flex items-start gap-2.5 border-b pb-2" style={{ borderColor: colour }}>
          <Led value={player.number ?? '--'} className="text-[30px] leading-none" style={{ color: text }} />
          <div className="min-w-0">
            <div className="t-cond truncate text-[16px] text-fg">{player.name}</div>
            <div className="label truncate text-[8.5px]">
              {player.positionName ?? player.position}
              {bio ? ` · ${bio}` : ''}
            </div>
          </div>
        </div>
        <table className="relative mt-2 w-full text-[10.5px]">
          <thead>
            <tr className="label text-[8px]">
              <th className="pb-1 text-left font-medium">Yr</th>
              <th className="pb-1 text-left font-medium">Lg</th>
              {keys.map((k) => (
                <th key={k} className="pb-1 text-right font-medium">
                  {BACK_LABELS[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="t-mono">
            {rows.map((r, i) => (
              <tr key={`${r.season}-${r.level}-${r.team?.id}-${i}`} className="text-fg-2">
                <td className="py-[1.5px]">{String(r.season).slice(2)}</td>
                <td className="max-w-[42px] truncate py-[1.5px] text-fg-3">{r.level}</td>
                {keys.map((k) => (
                  <td key={k} className="py-[1.5px] text-right">
                    {formatStat(group, k, r.stats[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tbody className="t-mono">
            {totals.map((tot) => (
              <tr key={tot.label} className="border-t text-fg" style={{ borderColor: 'var(--line-strong)' }}>
                <td colSpan={2} className="truncate py-[2px] t-cond text-[10.5px]">
                  {tot.label}
                </td>
                {keys.map((k) => (
                  <td key={k} className="py-[2px] text-right">
                    {formatStat(group, k, tot.stats[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="relative mt-auto space-y-1 border-t border-line pt-2 text-[10.5px] text-fg-2">
          {player.birthDate && (
            <p>
              <span className="label mr-1.5 text-[8px]">{t('player.born')}</span>
              {player.birthDate}
              {player.birthPlace ? ` · ${player.birthPlace}` : ''}
            </p>
          )}
          {player.mlbDebut && (
            <p>
              <span className="label mr-1.5 text-[8px]">{t('player.debut')}</span>
              {player.mlbDebut}
            </p>
          )}
          {player.awards[0] && (
            <p className="truncate">
              <span className="label mr-1.5 text-[8px]" style={{ color: text }}>
                ★
              </span>
              {player.awards[0].season} {player.awards[0].name}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export function BaseballCard({ player, colour, mainTeam }: { player: PlayerPage; colour: string; mainTeam?: { id?: string; name: string; league?: LeagueId } }) {
  const [flipped, setFlipped] = useState(false)
  const credit = usePhotoCredit(player.photoUrl, player.photoCredit)
  const reduce = useReducedMotion()
  const mx = useMotionValue(0.5)
  const my = useMotionValue(0.5)
  const rx = useSpring(useTransform(my, [0, 1], [7, -7]), { stiffness: 220, damping: 22 })
  const ry = useSpring(useTransform(mx, [0, 1], [-9, 9]), { stiffness: 220, damping: 22 })
  const glareX = useTransform(mx, [0, 1], ['0%', '100%'])
  const glareY = useTransform(my, [0, 1], ['0%', '100%'])
  const glare = useTransform([glareX, glareY], ([x, y]) => `radial-gradient(circle at ${x} ${y}, rgba(255,255,255,0.22), transparent 45%), linear-gradient(115deg, transparent 30%, color-mix(in srgb, ${colour} 30%, transparent) 50%, transparent 70%)`)

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce) return
    const r = e.currentTarget.getBoundingClientRect()
    mx.set((e.clientX - r.left) / r.width)
    my.set((e.clientY - r.top) / r.height)
  }
  const onLeave = () => {
    mx.set(0.5)
    my.set(0.5)
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {/* The shadow sits outside the 3D chain: a filter inside it would flatten the flip. */}
      <div style={{ perspective: 1100, width: W, height: H, filter: `drop-shadow(0 18px 40px color-mix(in srgb, ${colour} 35%, transparent))` }} onPointerMove={onMove} onPointerLeave={onLeave}>
        <motion.div className="relative h-full w-full" style={{ rotateX: reduce ? 0 : rx, rotateY: reduce ? 0 : ry, transformStyle: 'preserve-3d' }}>
          <motion.button
            type="button"
            aria-label={t('player.flip')}
            aria-pressed={flipped}
            onClick={() => setFlipped((f) => !f)}
            className="absolute inset-0 cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--acc)]"
            style={{ transformStyle: 'preserve-3d' }}
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 160, damping: 20 }}
          >
            <Front player={player} colour={colour} mainTeam={mainTeam} />
            <Back player={player} colour={colour} />
          </motion.button>
          {!reduce && <motion.div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ background: glare, clipPath: CLIP }} />}
        </motion.div>
      </div>
      <button type="button" onClick={() => setFlipped((f) => !f)} className="label text-[9.5px] hover:text-fg">
        ⟲ {flipped ? t('player.front') : t('player.back')}
      </button>
      {credit && player.photoUrl && <PhotoCredit credit={credit} />}
    </div>
  )
}

/** "Photo: All-Pro Reels · CC BY-SA 2.0 · Wikimedia Commons" (free licences ask for it). */
function PhotoCredit({ credit }: { credit: PlayerPhotoCredit }) {
  const text = [credit.author, credit.license, credit.source].filter(Boolean).join(' · ')
  const label = `${t('player.photo')}: ${text}`
  return credit.url ? (
    <button type="button" onClick={() => void openExternal(credit.url!)} title={label} className="max-w-[300px] truncate text-[10.5px] text-fg-3 hover:text-fg-2 hover:underline">
      {label}
    </button>
  ) : (
    <span className="max-w-[300px] truncate text-[10.5px] text-fg-3" title={label}>
      {label}
    </span>
  )
}
