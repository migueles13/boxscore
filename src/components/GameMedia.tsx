import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import type { GameMedia as GameMediaData, GameMediaLink, GameVideo } from '@shared/types'
import { t } from '@/i18n'
import { openExternal } from '@/lib/api'
import { cx, EASE } from './ui'

const duration = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '')

const KIND_LABEL: Record<GameVideo['kind'], string> = { recap: 'media.recap', condensed: 'media.condensed', clip: 'media.clip' }

function LinkButton({ link }: { link: GameMediaLink }) {
  const icon =
    link.kind === 'youtube' ? (
      <svg viewBox="0 0 20 14" className="h-3.5 w-5" aria-hidden>
        <rect width="20" height="14" rx="3" fill="#ff0033" />
        <path d="M8 4l5 3-5 3z" fill="#fff" />
      </svg>
    ) : link.kind === 'stream' ? (
      <span className="blip h-2 w-2 bg-live" />
    ) : (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <path d="M6 3H3v10h10v-3M9 2h5v5M14 2 7 9" />
      </svg>
    )
  return (
    <button
      type="button"
      onClick={() => void openExternal(link.url)}
      className="flex items-center gap-2.5 border border-line-strong px-3.5 py-2 t-cond text-[13px] text-fg transition-colors hover:border-fg-3 hover:bg-panel-2"
      title={link.url}
    >
      {icon}
      {link.label}
      <span className="t-mono text-[10px] text-fg-3">↗</span>
    </button>
  )
}

/**
 * Highlights: an in-app player for the source's own videos (MLB recap, condensed
 * game and clips) and links (YouTube search, stream, source page) otherwise.
 * Renders nothing when there is nothing to show.
 */
export function GameMediaSection({ media }: { media: GameMediaData | undefined }) {
  const videos = media?.videos ?? []
  const links = media?.links ?? []
  // The condensed game opens first (owner's choice); otherwise the first video of the list.
  const first = videos.find((v) => v.kind === 'condensed') ?? videos[0]
  const [current, setCurrent] = useState<GameVideo | undefined>(first)
  const player = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    setCurrent(first)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media?.gameId, videos.length])

  if (videos.length === 0 && links.length === 0) return null

  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      {videos.length > 0 && current && (
        <div className="hud grid grid-cols-1 overflow-hidden xl:grid-cols-[1fr_340px]">
          <div className="relative bg-black">
            <video
              ref={player}
              key={current.id}
              src={current.url}
              poster={current.poster}
              controls
              preload="metadata"
              className="aspect-video w-full bg-black"
              aria-label={current.title}
            />
            <div className="pointer-events-none absolute left-0 top-0 flex items-center gap-2 bg-black/70 px-3 py-1.5">
              <span className="t-mono text-[9.5px] tracking-[0.14em] text-[#d4ff3a]">{t(KIND_LABEL[current.kind]).toUpperCase()}</span>
              {current.durationSec && <span className="t-mono text-[9.5px] text-white/70">{duration(current.durationSec)}</span>}
            </div>
          </div>
          <div className="flex max-h-[420px] flex-col border-l border-line">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="t-cond text-[14px] text-fg">{t('media.highlights')}</span>
              <span className="label text-[9.5px]">{t('media.count', { count: videos.length })}</span>
            </div>
            <ol className="flex-1 overflow-y-auto">
              {videos.map((v) => {
                const on = v.id === current.id
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => setCurrent(v)}
                      aria-current={on}
                      className={cx('flex w-full gap-3 border-b border-line px-3 py-2.5 text-left transition-colors', on ? 'bg-panel-2' : 'hover:bg-panel-2')}
                    >
                      <div className="relative h-[50px] w-[88px] shrink-0 overflow-hidden bg-black">
                        {v.poster && <img src={v.poster} alt="" className="h-full w-full object-cover" loading="lazy" />}
                        {on && <span className="absolute inset-0 border-2 border-volt" />}
                        {v.durationSec && <span className="absolute bottom-0 right-0 bg-black/80 px-1 t-mono text-[9px] text-white">{duration(v.durationSec)}</span>}
                      </div>
                      <div className="min-w-0">
                        <div className={cx('t-mono text-[9px] tracking-[0.12em]', v.kind === 'clip' ? 'text-fg-3' : 'text-acc')}>{t(KIND_LABEL[v.kind]).toUpperCase()}</div>
                        <div className={cx('line-clamp-2 text-[12.5px] leading-snug', on ? 'text-fg' : 'text-fg-2')}>{v.title}</div>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}
      {links.length > 0 && (
        <div className={cx('flex flex-wrap items-center gap-2.5', videos.length > 0 && 'mt-3')}>
          {videos.length === 0 && <span className="label mr-2">{t('media.watch')}</span>}
          {links.map((l) => (
            <LinkButton key={l.url} link={l} />
          ))}
        </div>
      )}
    </motion.section>
  )
}
