import type { ReactNode } from 'react'
import type { ThemeMode } from '@shared/types'
import { t } from '@/i18n'
import { useAppInfo, usePrefs, useSetPrefs } from '@/lib/queries'
import { PageHeader, Pane, Segmented, Skeleton } from '@/components/ui'

function Row({ label, hint, children }: { label: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line px-6 py-4 last:border-b-0">
      <div>
        <div className="text-[14.5px] text-fg">{label}</div>
        {hint && <div className="mt-0.5 max-w-[760px] text-[12.5px] text-fg-3">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function Group({ title, n, children }: { title: string; n: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 flex items-center gap-3">
        <span className="t-mono text-[11px] text-acc">{n}</span>
        <span className="t-cond text-[16px] text-fg">{title}</span>
        <span className="h-px flex-1 bg-line" />
      </h2>
      <Pane>{children}</Pane>
    </section>
  )
}

const built = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

export function SettingsRoute() {
  const { data: prefs } = usePrefs()
  const setPrefs = useSetPrefs()
  const info = useAppInfo()

  if (!prefs) return <Skeleton className="h-96" />

  return (
    <div className="max-w-[1120px]">
      <PageHeader index="SYS" kicker={t('settings.subtitle')} title={t('settings.title')} />

      <Group n="01" title={t('settings.appearance')}>
        <Row label={t('settings.theme')} hint={t('settings.themeHint')}>
          <Segmented<ThemeMode>
            id="theme"
            label={t('settings.theme')}
            value={prefs.theme}
            onChange={(theme) => setPrefs.mutate({ theme })}
            options={[
              { value: 'dark', label: t('settings.themeDark') },
              { value: 'light', label: t('settings.themeLight') }
            ]}
          />
        </Row>
      </Group>

      <Group n="02" title={t('settings.about')}>
        <Row label={t('settings.aboutSite')} hint={t('settings.aboutSiteText')} />
        <Row label={t('settings.sources')} hint={t('settings.sourcesText')} />
        <Row label={t('settings.news')} hint={t('settings.newsText')} />
        {info.data && (
          <Row label={t('settings.version')}>
            <span className="t-mono text-right text-[12.5px] text-fg-2">
              {info.data.name} {info.data.version}
              {info.data.commit ? ` · ${info.data.commit}` : ''}
              <span className="block text-[11px] text-fg-3">
                {t('settings.built')} {built(info.data.builtAt)}
              </span>
            </span>
          </Row>
        )}
      </Group>
    </div>
  )
}
