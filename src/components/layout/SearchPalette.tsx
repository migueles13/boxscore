/**
 * Global search (Ctrl+K or the title-bar button): players, teams and leagues in one
 * list, keyboard first (↑ ↓ Enter, Esc closes).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import { getLeague } from '@shared/leagues'
import type { SearchPlayer, TeamRef } from '@shared/types'
import { t } from '@/i18n'
import { useSearch } from '@/lib/queries'
import { setSearchOpen, useSearchOpen } from '@/lib/searchStore'
import { Flag } from '../Flag'
import { TeamLogo } from '../TeamLogo'
import { EASE, cx, playerPath, teamPath } from '../ui'

type Hit = { kind: 'player'; player: SearchPlayer } | { kind: 'team'; team: TeamRef } | { kind: 'league'; id: string }

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

function hitPath(h: Hit): string {
  if (h.kind === 'player') return playerPath(h.player.id)
  if (h.kind === 'team') return teamPath(h.team)
  return `/league/${h.id}`
}

function Palette() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const query = useDebounced(text, 180)
  const q = useSearch(query)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => input.current?.focus(), [])

  const data = text.trim().length >= 2 ? q.data : undefined
  const hits = useMemo<Hit[]>(
    () => (data ? [...data.players.map((player) => ({ kind: 'player' as const, player })), ...data.teams.map((team) => ({ kind: 'team' as const, team })), ...data.leagues.map((id) => ({ kind: 'league' as const, id }))] : []),
    [data]
  )
  useEffect(() => setActive(0), [data])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-hit="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (h: Hit) => {
    setSearchOpen(false)
    navigate(hitPath(h))
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, hits.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && hits[active]) {
      e.preventDefault()
      go(hits[active]!)
    }
  }

  const section = (kind: Hit['kind']) => hits.findIndex((h) => h.kind === kind)
  const heading = (i: number, h: Hit) => (section(h.kind) === i ? <div className="label px-4 pb-1 pt-3 text-[9px]">{t(`search.${h.kind}s`)}</div> : null)

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] max-md:pt-14" role="dialog" aria-modal="true" aria-label={t('search.button')} onKeyDown={(e) => e.key === 'Escape' && setSearchOpen(false)}>
      <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSearchOpen(false)} />
      <motion.div
        className="hud relative w-[640px] max-w-[calc(100vw-80px)] max-md:max-w-[calc(100vw-24px)] overflow-hidden bg-panel shadow-2xl"
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ duration: 0.18, ease: EASE }}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0 text-acc" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="8.5" cy="8.5" r="6" />
            <path d="m13 13 5 5" />
          </svg>
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="search-results"
            aria-activedescendant={hits[active] ? `hit-${active}` : undefined}
            className="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-fg outline-none placeholder:text-fg-3"
          />
          {q.isFetching && text.trim().length >= 2 && <span className="label text-[9px]">{t('search.searching')}</span>}
          <kbd className="label border border-line px-1.5 py-0.5 text-[9px]">Esc</kbd>
        </div>
        <div ref={list} id="search-results" role="listbox" className="max-h-[56vh] overflow-y-auto pb-2">
          {text.trim().length < 2 ? (
            <p className="px-4 py-5 text-[13px] text-fg-3">{t('search.hint')}</p>
          ) : data && hits.length === 0 ? (
            <p className="px-4 py-5 text-[13px] text-fg-3">{t('search.empty', { q: text.trim() })}</p>
          ) : (
            hits.map((h, i) => (
              <div key={`${h.kind}-${h.kind === 'player' ? h.player.id : h.kind === 'team' ? h.team.id : h.id}`}>
                {heading(i, h)}
                <button
                  type="button"
                  id={`hit-${i}`}
                  role="option"
                  aria-selected={i === active}
                  data-hit={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(h)}
                  className={cx('flex w-full items-center gap-3 px-4 py-2 text-left', i === active ? 'bg-panel-2' : '')}
                >
                  <span className={cx('h-5 w-[3px] shrink-0', i === active ? 'bg-acc' : 'bg-transparent')} />
                  {h.kind === 'player' && <PlayerHit p={h.player} />}
                  {h.kind === 'team' && <TeamHit team={h.team} />}
                  {h.kind === 'league' && <LeagueHit id={h.id} />}
                </button>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  )
}

function PlayerHit({ p }: { p: SearchPlayer }) {
  const league = p.league ? getLeague(p.league) : undefined
  return (
    <>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-line t-mono text-[10.5px] text-fg-2">{p.position ?? '?'}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate t-cond text-[15px] text-fg">{p.name}</span>
        <span className="block truncate text-[11.5px] text-fg-3">{[p.team, p.active === false ? `${t('search.retired')}${p.years ? ` · ${p.years}` : ''}` : null].filter(Boolean).join(' · ')}</span>
      </span>
      {league && (
        <span className="label shrink-0 text-[9px]" style={{ color: league.accent }}>
          {league.shortName}
        </span>
      )}
    </>
  )
}

function TeamHit({ team }: { team: TeamRef }) {
  const league = getLeague(team.league)
  return (
    <>
      <TeamLogo team={team} size={30} />
      <span className="min-w-0 flex-1 truncate t-cond text-[15px] text-fg">{team.name}</span>
      <span className="label shrink-0 text-[9px]" style={{ color: league?.accent }}>
        {league?.shortName}
      </span>
    </>
  )
}

function LeagueHit({ id }: { id: string }) {
  const league = getLeague(id)
  if (!league) return null
  return (
    <>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center">
        <Flag country={league.country} />
      </span>
      <span className="min-w-0 flex-1 truncate t-cond text-[15px] text-fg">{league.name}</span>
      <span className="label shrink-0 text-[9px]" style={{ color: league.accent }}>
        {league.shortName}
      </span>
    </>
  )
}

/** Mounted once in the shell: listens for Ctrl+K and renders the palette when open. */
export function SearchPalette() {
  const open = useSearchOpen()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  return <AnimatePresence>{open && <Palette />}</AnimatePresence>
}

/** Title-bar button. */
export function SearchButton() {
  return (
    <button
      type="button"
      onClick={() => setSearchOpen(true)}
      className="no-drag flex shrink-0 items-center gap-2.5 border-l border-line px-4 text-fg-2 transition-colors hover:bg-panel-2 hover:text-fg max-md:px-3.5"
      aria-label={`${t('search.button')} (${t('search.shortcut')})`}
    >
      <svg viewBox="0 0 20 20" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="8.5" cy="8.5" r="6" />
        <path d="m13 13 5 5" />
      </svg>
      <span className="t-cond text-[13px] max-md:hidden">{t('search.button')}</span>
      <kbd className="label border border-line px-1.5 py-[1px] text-[9px] max-md:hidden">{t('search.shortcut')}</kbd>
    </button>
  )
}
