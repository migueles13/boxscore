import { useSyncExternalStore } from 'react'

/** Open/closed state of the global search palette (Ctrl+K), shared by the title bar and the shell. */
let open = false
const listeners = new Set<() => void>()

export function setSearchOpen(value: boolean): void {
  if (open === value) return
  open = value
  for (const l of listeners) l()
}

export function useSearchOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => open
  )
}
