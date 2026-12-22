import { Link, useRouteError } from 'react-router'
import { t } from '@/i18n'
import { useStaleChunkReload } from '@/lib/staleChunk'
import { usePageTitle } from '@/lib/usePageTitle'
import { Button } from '@/components/ui'

/** A page that broke or whose file could not be downloaded (after a new version it reloads by itself). */
export function RouteError() {
  const error = useRouteError()
  useStaleChunkReload(error)
  usePageTitle(t('errors.generic'))
  return (
    <div role="alert" className="flex flex-col items-center px-4 py-24 text-center">
      <div className="t-display text-[64px] text-transparent [-webkit-text-stroke:1.5px_var(--line-strong)] max-md:text-[40px]">{t('errors.generic')}</div>
      <p className="mt-4 text-fg-2">
        {t('errors.pageFailed')}. {t('errors.pageFailedHint')}
      </p>
      <div className="mt-6 flex items-center gap-5">
        <Button onClick={() => window.location.reload()}>{t('errors.reload')}</Button>
        <Link to="/" className="t-cond text-[14px] text-acc hover:text-fg">
          {t('errors.backHome')} →
        </Link>
      </div>
    </div>
  )
}
