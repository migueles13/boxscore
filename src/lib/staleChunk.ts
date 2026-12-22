import { useEffect } from 'react'
import { shouldReload } from '@shared/staleChunk'

/**
 * A new version of the site deletes the files of the old one. A tab left open then asks for a
 * page's file that is gone: reloading brings the new version, at the same address.
 */
const KEY = 'boxscore.reloadedAt'

export function useStaleChunkReload(error: unknown): void {
  useEffect(() => {
    try {
      const now = Date.now()
      if (!shouldReload(error, Number(sessionStorage.getItem(KEY)) || 0, now, navigator.onLine)) return
      sessionStorage.setItem(KEY, String(now))
      window.location.reload()
    } catch {
      // No sessionStorage: nothing would stop a reload loop, so the visitor reloads by hand.
    }
  }, [error])
}
