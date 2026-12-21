import { useEffect, useState } from 'react'
import type { PlayerPhotoCredit } from '@shared/types'
import { images } from '@/data/runtime'

/**
 * `logo://team/<id>` / `logo://player/<id>` -> an object URL from the browser's image
 * store; `undefined` while it loads, `null` when there is no picture. Other URLs pass through.
 */
export function useImage(url: string | null | undefined): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(() => (url && !url.startsWith('logo://') ? url : url ? undefined : null))
  useEffect(() => {
    if (!url) return setSrc(null)
    if (!url.startsWith('logo://')) return setSrc(url)
    let alive = true
    setSrc(undefined)
    void images.resolve(url).then((s) => alive && setSrc(s))
    return () => {
      alive = false
    }
  }, [url])
  return src
}

/**
 * The photo credit, when the page came without one: the first visit asks the sources while
 * the page is already shown (Commons pictures must always carry their author and licence).
 */
export function usePhotoCredit(url: string | null | undefined, known: PlayerPhotoCredit | undefined): PlayerPhotoCredit | undefined {
  const [credit, setCredit] = useState<PlayerPhotoCredit | undefined>(known)
  useEffect(() => {
    setCredit(known)
    if (known || !url) return
    let alive = true
    void images.photoCredit(url).then((c) => alive && c && setCredit(c))
    return () => {
      alive = false
    }
  }, [url, known])
  return credit
}
