import { Link } from 'react-router'
import { t } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'

export function NotFoundRoute() {
  usePageTitle(t('errors.notFoundTitle'))
  return (
    <div className="flex flex-col items-center py-24 text-center">
      <div className="t-display text-[120px] text-transparent [-webkit-text-stroke:1.5px_var(--line-strong)]">404</div>
      <p className="mt-2 text-fg-2">{t('errors.notFound')}</p>
      <Link to="/" className="mt-6 t-cond text-[14px] text-acc hover:text-fg">
        {t('errors.backHome')} →
      </Link>
    </div>
  )
}
