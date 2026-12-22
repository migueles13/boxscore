import { useEffect } from 'react'
import { t } from '@/i18n'

/** The browser tab's title: "LIDOM · Boxscore"; just the site's name on Home and while a page loads. */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${t('app.name')}` : t('app.name')
  }, [title])
}
