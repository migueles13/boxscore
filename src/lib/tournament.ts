import { useSyncExternalStore } from 'react'
import type { TournamentState } from '@shared/types'
import { useTournament } from './queries'

/**
 * "Show other leagues": switches the exclusivity of a World Series / Japan Series off for this
 * browser tab (sessionStorage), per event, so the next final is exclusive again.
 */
const KEY = 'boxscore.showOthers'
const listeners = new Set<() => void>()
const read = (): string => {
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function setShowOthers(eventKey: string, on: boolean): void {
  try {
    if (on) sessionStorage.setItem(KEY, eventKey)
    else sessionStorage.removeItem(KEY)
  } catch {
    // private mode: the switch lasts until the page reloads
  }
  for (const l of listeners) l()
}

function useShowOthersKey(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
    () => ''
  )
}

export const eventKey = (s: TournamentState | undefined): string => s?.events.map((e) => e.id).join(',') ?? ''

/** The tournament state with the visitor's "show other leagues" switch applied. */
export function useTournamentView(asOf?: string) {
  const q = useTournament(asOf)
  const shown = useShowOthersKey()
  const key = eventKey(q.data)
  const othersShown = !!key && shown === key
  return {
    state: q.data,
    /** Exclusive and not switched off: only the final(s). */
    exclusive: !!q.data?.exclusive && !othersShown,
    othersShown: !!q.data?.exclusive && othersShown,
    key
  }
}
