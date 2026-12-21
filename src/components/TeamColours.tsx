import type { ReactNode } from 'react'
import { useTeamColors } from '@/lib/queries'
import { TeamColoursProvider } from './ui'

const NONE: Record<string, string[]> = {}

/** Loads the logo colours of the given teams once and shares them with the tiles below. */
export function WithTeamColours({ ids, children }: { ids: string[]; children: ReactNode }) {
  const { data } = useTeamColors(ids)
  return <TeamColoursProvider value={data ?? NONE}>{children}</TeamColoursProvider>
}
