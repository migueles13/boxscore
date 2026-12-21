import type { CSSProperties, ReactNode } from 'react'
import { useMemo } from 'react'
import type { LeagueDef } from '@shared/leagues'
import { contrast, readableOn } from '@shared/colour'
import { usePrefs } from '@/lib/queries'

/**
 * A league's pages in its own colours (phase 15): inside, the site accent (fills such as the
 * active tab and today's date, accent text) becomes the league's colour, kept readable in both
 * themes, and --brand-1 / --brand-2 hold its brand colours for the stripe under the title.
 * Tailwind's colour utilities read --color-*, so both names are set.
 */
export function LeagueBrand({ league, children, className }: { league: LeagueDef; children: ReactNode; className?: string }) {
  const { data: prefs } = usePrefs()
  const theme = prefs?.theme === 'light' ? 'light' : 'dark'
  const style = useMemo(() => brandStyle(league, theme), [league, theme])
  return (
    <div data-league={league.id} className={className} style={style}>
      {children}
    </div>
  )
}

export function brandStyle(league: Pick<LeagueDef, 'accent' | 'brand'>, theme: 'dark' | 'light'): CSSProperties {
  const fill = league.accent
  const text = readableOn(fill, theme)
  const ink = contrast(fill, '#0b0d00') >= contrast(fill, '#ffffff') ? '#0b0d00' : '#ffffff'
  return {
    ['--acc' as string]: text,
    ['--color-acc' as string]: text,
    ['--volt' as string]: fill,
    ['--color-volt' as string]: fill,
    ['--volt-ink' as string]: ink,
    ['--color-volt-ink' as string]: ink,
    ['--brand-1' as string]: league.brand[0],
    ['--brand-2' as string]: league.brand[1]
  }
}

