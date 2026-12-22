import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react'
import { m, type Variants } from 'framer-motion'
import { t } from '@/i18n'
import { Link } from 'react-router'
import { readableOn } from '@shared/colour'
import { usePrefs } from '@/lib/queries'
import { useStaleChunkReload } from '@/lib/staleChunk'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------- motion

export const EASE = [0.2, 0.8, 0.2, 1] as const

/** Parent of a staggered grid/list: children use `item`. */
export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } }
}
export const item: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.38, ease: EASE } }
}

export function Stagger({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <m.div variants={stagger} initial="hidden" animate="show" className={className} style={style}>
      {children}
    </m.div>
  )
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <m.div variants={item} className={className}>
      {children}
    </m.div>
  )
}

// ---------------------------------------------------------------- page structure

/**
 * Page header: a mono kicker line, then a big expanded title. `index` prints a short
 * tag (the parent league of a minor league) in front of the kicker.
 */
export function PageHeader({
  kicker,
  title,
  sub,
  accent,
  right,
  index,
  stripe
}: {
  kicker?: ReactNode
  title: ReactNode
  sub?: ReactNode
  accent?: string
  right?: ReactNode
  index?: string
  /** The league's brand stripe under the title (inside a LeagueBrand). */
  stripe?: boolean
}) {
  return (
    <header className="mb-7 flex items-end justify-between gap-8 max-md:flex-col max-md:items-stretch max-md:gap-4">
      <div className="min-w-0">
        {(kicker || index) && (
          <div className="label mb-3 flex items-center gap-3">
            {index && (
              <AccentText colour={accent ?? 'var(--fg)'} className="text-fg">
                {index}
              </AccentText>
            )}
            {index && kicker && <span className="h-px w-8 bg-line-strong" />}
            {kicker}
          </div>
        )}
        <m.h1
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="t-display text-[clamp(44px,5.4vw,76px)] text-fg max-md:text-[38px] max-md:break-words"
        >
          {title}
        </m.h1>
        {stripe && <div aria-hidden className="brand-stripe mt-3 w-28" />}
        {sub && <div className="mt-3 text-[14px] text-fg-2">{sub}</div>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  )
}

/** Section divider: title, hairline rule, optional right side. */
export function SectionTitle({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-3.5 mt-10 flex items-center gap-4 first:mt-0 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-1', className)}>
      <h2 className="t-cond text-[17px] text-fg">{children}</h2>
      <span className="h-px flex-1 bg-line" />
      {right}
    </div>
  )
}

export function Pane({
  children,
  className,
  size,
  style
}: {
  children: ReactNode
  className?: string
  size?: 'sm' | 'lg'
  style?: CSSProperties
}) {
  return (
    <div className={cx('hud', size === 'sm' && 'hud-sm', size === 'lg' && 'hud-lg', className)} style={style}>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------- controls

export function Toggle({
  checked,
  onChange,
  disabled,
  label
}: {
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative flex h-6 w-[52px] shrink-0 items-center border px-[3px] transition-colors',
        checked ? 'border-volt bg-volt' : 'border-line-strong bg-panel-2',
        disabled && 'opacity-40'
      )}
    >
      <m.span
        layout
        transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        className={cx('h-4 w-5', checked ? 'ml-auto bg-volt-ink' : 'bg-fg-3')}
      />
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  id
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
  id: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border border-line bg-bg-deep/60 p-[3px]">
      {options.map((o) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx('relative px-3.5 py-1.5 t-cond text-[13px] transition-colors', on ? 'text-volt-ink' : 'text-fg-2 hover:text-fg')}
          >
            {on && (
              <m.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 bg-volt"
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Underlined tab strip with a sliding accent bar. */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  id,
  accent
}: {
  value: T
  tabs: { id: T; label: string; badge?: ReactNode }[]
  onChange: (id: T) => void
  id: string
  accent?: string
}) {
  return (
    <div role="tablist" className="no-scrollbar mb-6 flex gap-7 border-b border-line max-md:-mx-4 max-md:gap-5 max-md:overflow-x-auto max-md:px-4">
      {tabs.map((tab) => {
        const on = value === tab.id
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(tab.id)}
            className={cx('relative flex shrink-0 items-center gap-2 whitespace-nowrap pb-3 pt-1 t-cond text-[15px] transition-colors', on ? 'text-fg' : 'text-fg-3 hover:text-fg-2')}
          >
            {tab.label}
            {tab.badge}
            {on && (
              <m.span
                layoutId={`tab-${id}`}
                className="absolute inset-x-0 -bottom-px h-[2px]"
                style={{ background: accent ?? 'var(--acc)' }}
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Button({
  children,
  onClick,
  disabled,
  variant = 'ghost',
  className,
  title,
  type = 'button'
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: 'ghost' | 'solid'
  className?: string
  title?: string
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cx(
        'inline-flex items-center gap-2 px-3.5 py-1.5 t-cond text-[13px] transition-colors disabled:opacity-40',
        variant === 'solid' ? 'bg-volt text-volt-ink hover:brightness-110' : 'border border-line-strong text-fg hover:border-fg-3 hover:bg-panel-2',
        className
      )}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- states

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : String(error)
  useStaleChunkReload(error)
  return (
    <div className="hud hud-sm flex items-center justify-between gap-4 px-5 py-4" style={{ ['--edge' as string]: 'color-mix(in srgb, var(--live) 55%, transparent)' }}>
      <div className="flex items-center gap-4">
        <span className="t-mono text-[11px] text-live">ERR</span>
        <div>
          <div className="t-cond text-[14px] text-fg">{t('errors.generic')}</div>
          <div className="text-[13px] text-fg-2">{message}</div>
        </div>
      </div>
      {onRetry && <Button onClick={onRetry}>{t('errors.retry')}</Button>}
    </div>
  )
}

/** Empty state: big outlined word plus a line of explanation. */
export function Empty({ word, children }: { word: string; children?: ReactNode }) {
  return (
    <div className="hud hatch flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="t-display text-[44px] text-transparent [-webkit-text-stroke:1px_var(--line-strong)]">{word}</div>
      {children && <p className="mt-3 max-w-[460px] text-[14px] text-fg-2">{children}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- team colours

type ColourMap = Record<string, string[]>
const TeamColoursContext = createContext<ColourMap>({})
export const TeamColoursProvider = TeamColoursContext.Provider

/** First logo colour of a team, or the fallback (league accent). */
export function useTeamColour(teamId: string, fallback: string): string {
  return useContext(TeamColoursContext)[teamId]?.[0] ?? fallback
}

/** Route of a team page (season optional: defaults to the league's current one). */
export function teamPath(team: { id: string; league: string }, season?: number): string {
  return `/team/${team.league}/${team.id}${season ? `?season=${season}` : ''}`
}

/** Route of a player page (only MLB Stats players have one in part 1). */
export function playerPath(id: string): string {
  return `/player/${id}`
}

/** MLB Stats players (`ms-…`) and NPB players with an npb.jp page (`npb-p…`). */
export const hasPlayerPage = (id: string | undefined): id is string => !!id && /^(?:ms-\d+|npb-p\d{6,10})$/.test(id)

/** A player's name, linked to the player page when there is one. */
export function PlayerName({ player, className }: { player: { id?: string; name: string }; className?: string }) {
  if (!hasPlayerPage(player.id)) return <span className={className}>{player.name}</span>
  return (
    <Link to={playerPath(player.id)} className={cx(className, 'underline-offset-[3px] decoration-acc/60 hover:text-acc hover:underline')}>
      {player.name}
    </Link>
  )
}

/**
 * A number in the LED face. Doto draws "." as a dot cluster that reads like "+", so the
 * decimal point is set in the mono face instead.
 */
export function Led({ value, className, style }: { value: string; className?: string; style?: CSSProperties }) {
  const parts = value.split('.')
  return (
    <span className={cx('led', className)} style={style}>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="font-mono font-bold">.</span>}
          {p}
        </span>
      ))}
    </span>
  )
}

/** A team colour made readable as text on the current theme (dark navies, greens and browns get lighter). */
export function useReadableColour(colour: string, min = 4.5): string {
  const { data: prefs } = usePrefs()
  const theme = prefs?.theme === 'light' ? 'light' : 'dark'
  return useMemo(() => readableOn(colour, theme, min), [colour, theme, min])
}

/** Text in a league or team colour, kept readable on the current theme. */
export function AccentText({ colour, className, children }: { colour: string | undefined; className?: string; children: ReactNode }) {
  const readable = useReadableColour(colour ?? 'var(--fg-3)')
  return (
    <span className={className} style={{ color: readable }}>
      {children}
    </span>
  )
}

/** The button under a season picker that opens the all-time view (club or league history). */
export function HistoryToggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'flex w-full items-center justify-between gap-3 border px-3 py-1.5 t-cond text-[12.5px] tracking-[0.04em] transition-colors',
        on ? 'border-acc bg-panel-2 text-fg' : 'border-line-strong text-fg-2 hover:border-acc hover:text-fg'
      )}
    >
      <span>{label}</span>
      <span className="t-mono text-[11px] text-fg-3">{on ? '✕' : '↗'}</span>
    </button>
  )
}

/** Title bar of an all-time view, with the way back to the season. */
export function HistoryBar({ title, note, back, onBack }: { title: string; note: string; back: string; onBack: () => void }) {
  return (
    <div className="mb-6 flex items-center gap-4 border-b border-line pb-3">
      <h2 className="t-cond text-[20px] text-fg">{title}</h2>
      <span className="label">{note}</span>
      <span className="flex-1" />
      <button type="button" onClick={onBack} className="label text-acc hover:text-fg">
        ‹ {back}
      </button>
    </div>
  )
}
