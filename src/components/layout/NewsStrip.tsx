import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { useTournamentView } from '@/lib/tournament'
import { AnimatePresence, motion } from 'framer-motion'
import { getLeague, isLeagueId, type LeagueId } from '@shared/leagues'
import type { NewsItem, NewsLang, TranslationStatus } from '@shared/types'
import { t } from '@/i18n'
import { openExternal } from '@/lib/api'
import { useNews } from '@/lib/queries'
import { EASE, Skeleton, cx } from '../ui'

const LANG_NAME: Record<NewsLang, string> = {
  en: 'English',
  es: 'Spanish',
  ja: 'Japanese',
  ko: 'Korean'
}

/** "12m", "3h", "2d" since publication. */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  if (min < 60) return `${Math.max(1, min)}m`
  const h = Math.round(min / 60)
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
}

/** The league the current page is about (league and team pages), for the strip's filter. */
function useRouteLeague(): LeagueId | undefined {
  const { pathname } = useLocation()
  const tour = useTournamentView()
  const m = /^\/(?:league|team)\/([\w-]+)/.exec(pathname)
  const id = m?.[1]
  // World Series / Japan Series on: the Home's news are the final's.
  if (pathname === '/' && tour.exclusive) return tour.state!.exclusiveLeagues[0]
  if (!id || !isLeagueId(id)) return undefined
  // Minor leagues have no news of their own: their parent's.
  const league = getLeague(id)
  return (league?.parent && isLeagueId(league.parent) ? league.parent : id) as LeagueId
}

const openSource = (url: string) => void openExternal(url)

function LangBadge({ item }: { item: NewsItem }) {
  if (!item.original) return null
  return (
    <span
      className="t-mono shrink-0 border border-line px-1 text-[9px] uppercase tracking-[0.08em] text-fg-3"
      title={`Translated from ${LANG_NAME[item.lang]}`}
    >
      {item.lang}→en
    </span>
  )
}

function StripItem({ item, onOpen }: { item: NewsItem; onOpen: () => void }) {
  const accent = getLeague(item.leagues[0] ?? 'mlb')?.accent
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full shrink-0 items-center gap-2.5 border-r border-line px-4 text-left transition-colors hover:bg-panel-2"
    >
      <span className="t-mono text-[10px] uppercase tracking-[0.1em]" style={{ color: accent }}>
        {item.source.name}
      </span>
      <span className="max-w-[520px] truncate text-[13px] text-fg">{item.title}</span>
      <LangBadge item={item} />
      <span className="t-mono text-[10.5px] text-fg-3">{ago(item.publishedAt)}</span>
    </button>
  )
}

/** Footer strip with the latest headlines; opens the news panel. */
export function NewsStrip() {
  const league = useRouteLeague()
  const q = useNews(league)
  const [open, setOpen] = useState<{ focus?: string } | null>(null)
  const items = q.data?.items ?? []
  const loop = items.length >= 4
  const scope = league ? getLeague(league)?.shortName : undefined

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <AnimatePresence>{open && <NewsPanel league={league} focus={open.focus} onClose={() => setOpen(null)} />}</AnimatePresence>
      <div className="relative z-30 flex h-10 shrink-0 items-stretch border-t border-line bg-bg-deep" role="region" aria-label={t('news.strip')}>
        <button
          type="button"
          onClick={() => setOpen(open ? null : {})}
          aria-expanded={!!open}
          className="flex shrink-0 items-center gap-2 border-r border-line px-3 text-fg transition-colors hover:bg-panel-2"
        >
          <span className="h-1.5 w-1.5 bg-acc" />
          <span className="t-mono text-[10px] font-bold tracking-[0.16em]">{t('news.label')}</span>
          {scope && <span className="t-mono text-[10px] tracking-[0.1em] text-fg-3">· {scope.toUpperCase()}</span>}
        </button>
        <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_40px,#000_calc(100%-40px),transparent)]">
          {items.length === 0 ? (
            <div className="label flex h-full items-center px-4">{q.isPending ? '' : t('news.empty')}</div>
          ) : (
            <div
              className={cx('flex h-full w-max', loop && 'ticker-track')}
              style={{
                ['--ticker-duration' as string]: `${Math.max(60, items.length * 9)}s`
              }}
            >
              {(loop ? [...items, ...items] : items).map((it, i) => (
                <StripItem key={`${it.id}-${i}`} item={it} onOpen={() => setOpen({ focus: it.id })} />
              ))}
            </div>
          )}
        </div>
        <TranslationNote status={q.data?.translation} />
      </div>
    </>
  )
}

function TranslationNote({ status }: { status?: TranslationStatus }) {
  if (!status) return null
  const text = status.download
    ? t('news.downloading', {
        progress: Math.round(status.download.progress * 100)
      })
    : status.pending > 0
      ? t('news.translating', { count: status.pending })
      : null
  if (!text) return null
  return (
    <div className="flex shrink-0 items-center gap-2 border-l border-line px-4">
      <span className="blip inline-block h-1.5 w-1.5 bg-acc" />
      <span className="t-mono text-[10.5px] text-fg-3">{text}</span>
    </div>
  )
}

// ---------------------------------------------------------------- panel

function NewsPanel({ league, focus, onClose }: { league?: LeagueId; focus?: string; onClose: () => void }) {
  const q = useNews(league, 60)
  const items = useMemo(() => {
    const list = q.data?.items ?? []
    // The story clicked in the strip comes first.
    const hit = focus ? list.find((it) => it.id === focus) : undefined
    return hit ? [hit, ...list.filter((it) => it !== hit)] : list
  }, [q.data, focus])
  const scope = league ? getLeague(league)?.name : t('news.allLeagues')
  const status = q.data?.translation
  const [lead, ...rest] = items

  return (
    <>
      <motion.button
        type="button"
        aria-label={t('news.close')}
        className="fixed inset-0 z-20 cursor-default bg-bg-deep/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.section
        role="dialog"
        aria-label={t('news.title')}
        className="absolute inset-x-0 bottom-10 z-30 flex max-h-[min(72vh,760px)] flex-col border-t max-md:max-h-[calc(100dvh-100px)] border-line-strong bg-bg"
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0, transition: { duration: 0.15 } }}
        transition={{ duration: 0.3, ease: EASE }}
      >
        <header className="flex shrink-0 items-end justify-between gap-6 border-b border-line px-8 pb-3 pt-5 max-md:gap-3 max-md:px-4 max-md:pt-4">
          <div>
            <div className="label text-[9.5px]">{scope}</div>
            <h2 className="t-display mt-1 text-[30px] leading-none text-fg">{t('news.title')}</h2>
          </div>
          <div className="flex items-center gap-5">
            <p className="t-mono max-w-[520px] text-right text-[10.5px] leading-relaxed text-fg-3 max-md:hidden">
              {status?.engine === 'deepl' ? t('news.engineDeepl') : t('news.engineOffline')}
            </p>
            <button type="button" onClick={onClose} className="label border border-line px-3 py-2 text-[10px] hover:border-line-strong hover:text-fg">
              {t('news.close')} · Esc
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 max-md:px-4 max-md:py-4">
          {q.isPending ? (
            <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-[260px]" />
              ))}
            </div>
          ) : !lead ? (
            <p className="label">{t('news.empty')}</p>
          ) : (
            <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
              <NewsCard item={lead} lead />
              {rest.map((it, i) => (
                <NewsCard key={it.id} item={it} index={i} />
              ))}
            </div>
          )}
        </div>
      </motion.section>
    </>
  )
}

function Picture({ item, className }: { item: NewsItem; className: string }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const accent = getLeague(item.leagues[0] ?? 'mlb')?.accent
  const fallback = (
    <div
      className="absolute inset-0 flex items-center justify-center"
      style={{ background: `linear-gradient(135deg, ${accent}33, transparent 70%)` }}
    >
      <span className="t-display text-[22px] tracking-[0.06em] text-fg-3">{item.source.name.split(/[\s·]/)[0]}</span>
    </div>
  )
  return (
    <div className={cx('relative overflow-hidden bg-panel-2', className)}>
      {(!item.imageUrl || state === 'failed') && fallback}
      {state === 'loading' && item.imageUrl && <div className="skeleton absolute inset-0" />}
      {item.imageUrl && state !== 'failed' && (
        <img
          src={item.imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setState('ok')}
          onError={() => setState('failed')}
          className={cx('absolute inset-0 h-full w-full object-cover transition-opacity duration-500', state === 'ok' ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

export function NewsCard({ item, lead, index = 0 }: { item: NewsItem; lead?: boolean; index?: number }) {
  const [original, setOriginal] = useState(false)
  const title = original && item.original ? item.original.title : item.title
  const summary = original && item.original ? item.original.summary : item.summary
  const league = getLeague(item.leagues[0] ?? 'mlb')
  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index, 12) * 0.03,
        ease: EASE
      }}
      className={cx('hud hud-sm group flex overflow-hidden', lead ? 'col-span-3 flex-row max-md:col-span-1 max-md:flex-col' : 'flex-col')}
    >
      <button
        type="button"
        onClick={() => openSource(item.url)}
        className={cx('block shrink-0 text-left', lead && 'w-[58%] max-md:w-full')}
        aria-label={`${item.title} (${item.source.name})`}
      >
        <Picture item={item} className={cx('w-full', lead ? 'h-full min-h-[300px] max-md:aspect-[16/9] max-md:h-auto max-md:min-h-0' : 'aspect-[16/9]')} />
      </button>
      <div className={cx('flex flex-1 flex-col gap-2', lead ? 'px-7 pb-6 pt-6 max-md:px-4 max-md:pb-4 max-md:pt-3' : 'px-4 pb-4 pt-3')}>
        <div className="flex items-center gap-2">
          <span className="t-mono text-[10px] uppercase tracking-[0.1em]" style={{ color: league?.accent }}>
            {item.source.name}
          </span>
          <span className="t-mono text-[10px] text-fg-3">· {ago(item.publishedAt)}</span>
          <span className="t-mono ml-auto text-[9.5px] uppercase tracking-[0.1em] text-fg-3">
            {item.leagues.map((l) => getLeague(l)?.shortName ?? l).join(' · ')}
          </span>
        </div>
        <button type="button" onClick={() => openSource(item.url)} className="text-left">
          <h3 className={cx('font-serif leading-snug text-fg group-hover:text-acc', lead ? 'text-[26px] max-md:text-[20px]' : 'text-[17px]')} lang={original ? item.lang : 'en'}>
            {title}
          </h3>
        </button>
        {summary && (
          <p
            className={cx('font-serif text-fg-2', lead ? 'text-[15.5px] leading-relaxed' : 'line-clamp-3 text-[13.5px] leading-relaxed')}
            lang={original ? item.lang : 'en'}
          >
            {summary}
          </p>
        )}
        <div className="mt-auto flex items-center gap-3 pt-2">
          {item.original && (
            <>
              <span className="t-mono text-[10px] text-fg-3">{t('news.translatedFrom', { lang: LANG_NAME[item.lang] })}</span>
              <button type="button" onClick={() => setOriginal(!original)} className="t-mono text-[10px] text-acc hover:underline">
                {original ? t('news.showTranslation') : t('news.showOriginal')}
              </button>
            </>
          )}
          <button type="button" onClick={() => openSource(item.url)} className="label ml-auto text-[9.5px] hover:text-fg">
            {t('news.readAtSource')} ↗
          </button>
        </div>
      </div>
    </motion.article>
  )
}
