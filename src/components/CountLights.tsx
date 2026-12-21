import { motion } from 'framer-motion'
import { t } from '@/i18n'

function Row({ label, count, max, color }: { label: string; count: number; max: number; color: string }) {
  return (
    <div className="flex items-center gap-2.5" aria-label={`${label} ${count}`}>
      <span className="w-3 t-mono text-[12px] font-bold text-[#a3a9b3]">{label}</span>
      {Array.from({ length: max }, (_, i) => (
        <motion.span
          key={i}
          animate={{ opacity: i < count ? 1 : 0.22 }}
          transition={{ duration: 0.25 }}
          className="h-3.5 w-3.5"
          style={{
            background: i < count ? color : 'transparent',
            border: `1.5px solid ${color}`,
            boxShadow: i < count ? `0 0 12px ${color}` : 'none'
          }}
        />
      ))}
    </div>
  )
}

/** Ball-strike-out lamps on a dot-matrix board. */
export function CountLights({ balls, strikes, outs }: { balls: number; strikes: number; outs: number }) {
  return (
    <div className="matrix flex flex-col gap-2 px-4 py-3">
      <Row label={t('game.ballsShort')} count={balls} max={3} color="#3ddc97" />
      <Row label={t('game.strikesShort')} count={strikes} max={2} color="#ffb547" />
      <Row label={t('game.outsShort')} count={outs} max={2} color="#ff4130" />
    </div>
  )
}
