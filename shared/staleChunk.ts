/** When a failed page should reload itself (see `src/lib/staleChunk.ts`). */
const AGAIN_AFTER = 60_000

/** The browser could not load a piece of the site's own code (Chrome, Firefox, Safari, Vite's CSS). */
export function isStaleChunk(error: unknown): boolean {
  return error instanceof Error && /dynamically imported module|importing a module script failed|unable to preload css/i.test(error.message)
}

/** Reload once; if it fails again right away, reloading is not the cure and the error is shown. */
export function shouldReload(error: unknown, lastReload: number, now: number, online: boolean): boolean {
  return online && isStaleChunk(error) && now - lastReload > AGAIN_AFTER
}
