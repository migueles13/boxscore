import { Link } from 'react-router'
import { WBC } from '@shared/leagues'
import { dateKeyInTz, diffDays } from '@shared/time'
import { t } from '@/i18n'
import { useTournamentView } from '@/lib/tournament'

/** The eight petal colours of the World Baseball Classic pinwheel (sampled from the official logo). */
const PETALS = ['#FFC20E', '#F2541B', '#EE1450', '#B01E50', '#3F51A3', '#00BFD0', '#00B04F', '#007041']
const WBC_GREEN = '#004B32'

/** Pinwheel mark in the WBC colours: eight overlapping petals turning around a hollow centre. */
function Pinwheel({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-21 -21 42 42" aria-hidden className="shrink-0">
      <circle r="20.5" fill="#F5F4EE" />
      {PETALS.map((c, i) => (
        <path
          key={c}
          d="M0 -6 A6 6 0 0 1 6 0 L18 0 A18 18 0 0 0 0 -18 Z"
          fill={c}
          transform={`rotate(${i * 45 - 90})`}
        />
      ))}
      <circle r="4.6" fill="#F5F4EE" />
    </svg>
  )
}

/** Countdown to the next World Baseball Classic, in the tournament's own colours. */
export function WbcCountdown({ now }: { now: Date }) {
  // While an edition is on, the card says where it stands instead of counting down.
  const wbc = useTournamentView().state?.events.find((e) => e.kind === 'wbc')
  const days = Math.max(0, diffDays(dateKeyInTz(now), wbc?.start ?? WBC.nextEditionEstimatedStart))
  const year = wbc?.season ?? WBC.nextEditionYear
  const on = !!wbc && wbc.stage !== 'preview'
  return (
    <Link
      to="/league/wbc"
      aria-label={t('wbc.open')}
      className="group relative block overflow-hidden border-b border-line px-4 py-3 text-white transition-[filter] hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#FFC20E]"
      style={{ background: `radial-gradient(120% 140% at 0% 0%, #0a6a48 0%, ${WBC_GREEN} 45%, #00281b 100%)` }}
      title={t('wbc.title')}
    >
      {/* Pinwheel colours as a broadcast stripe along the top edge. */}
      <div aria-hidden className="absolute inset-x-0 top-0 flex h-[3px]">
        {PETALS.map((c) => (
          <span key={c} className="flex-1" style={{ background: c }} />
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="transition-transform duration-700 group-hover:rotate-[135deg]"><Pinwheel size={36} /></span>
        <div className="min-w-0 flex-1">
          <div className="label text-[9.5px]" style={{ color: '#9fd8bd' }}>
            {t('wbc.short', { year })}
          </div>
          <div className="t-cond text-[13px] leading-tight text-white">{t('wbc.title')}</div>
        </div>
        {on ? (
          <div className="text-right">
            <div className="flex items-center justify-end gap-1.5 t-mono text-[11px] font-bold tracking-[0.12em]" style={{ color: PETALS[0] }}>
              {wbc.stage === 'live' && <span className="blip inline-block h-1.5 w-1.5" style={{ background: PETALS[2] }} />}
              {wbc.stage === 'champion' ? t('tournament.stage.champion').toUpperCase() : t('wbc.onNow')}
            </div>
            <div className="label max-w-[92px] truncate text-[9px]" style={{ color: '#9fd8bd' }}>
              {wbc.stage === 'champion' ? wbc.champion?.name : wbc.stageLabel}
            </div>
          </div>
        ) : (
          <div className="text-right">
            <div className="led text-[20px] leading-none" style={{ color: PETALS[0], textShadow: '0 0 12px rgb(255 194 14 / 0.45)' }}>
              {days.toLocaleString('en-US')}
            </div>
            <div className="label text-[9px]" style={{ color: '#9fd8bd' }}>
              {t('wbc.days')}
            </div>
          </div>
        )}
      </div>
    </Link>
  )
}
