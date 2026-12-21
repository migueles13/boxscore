import { useSyncExternalStore } from 'react'

/** Phone layout: whether the league list (the sidebar, as a drawer) is open. */
let open = false
const listeners = new Set<() => void>()

export function setNavOpen(value: boolean): void {
  if (open === value) return
  open = value
  for (const l of listeners) l()
}

export function useNavOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => open
  )
}
