/**
 * "About the league" (plan 4.6): the league's story, how its season and postseason work, its own
 * rules, ballparks and greats. Written for Boxscore, in English (`src/content/about/`).
 */
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { LeagueDef } from '@shared/leagues'
import { loadAbout } from '@/content/about'
import { t } from '@/i18n'
import { Empty, ErrorBox, SectionTitle, Skeleton } from './ui'

function Prose({ paragraphs, lead }: { paragraphs: string[]; lead?: boolean }) {
  return (
    <div className="flex flex-col gap-3.5">
      {paragraphs.map((p, i) => (
        <p key={i} className={lead && i === 0 ? 'font-serif text-[17px] leading-relaxed text-fg' : 'font-serif text-[15.5px] leading-relaxed text-fg-2'}>
          {p}
        </p>
      ))}
    </div>
  )
}

export function LeagueAboutView({ league, clubs }: { league: LeagueDef; clubs?: ReactNode }) {
  const q = useQuery({ queryKey: ['about', league.id], queryFn: () => loadAbout(league.id), staleTime: Infinity })
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (q.isPending) return <Skeleton className="h-[420px]" />
  const a = q.data
  if (!a) return <Empty word={t('about.noneWord')}>{t('about.none')}</Empty>
  let n = 0
  const num = () => String(++n).padStart(2, '0')
  return (
    <article aria-label={t('about.title', { league: league.shortName })} style={{ ['--lg' as string]: league.accent }}>
      <p className="t-display mb-6 max-w-[980px] text-[clamp(20px,2vw,28px)] leading-[1.15] text-fg">{a.tagline}</p>

      <dl className="hud hud-sm mb-10 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        {a.facts.map((f) => (
          <div key={f.label} className="border-l-2 px-4 py-3 first:border-l-2" style={{ borderColor: 'var(--lg)' }}>
            <dt className="label text-[9.5px]">{f.label}</dt>
            <dd className="mt-1 t-cond text-[15px] leading-snug text-fg">{f.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-10 max-[1300px]:grid-cols-1">
        <div>
          <SectionTitle n={num()}>{t('about.history')}</SectionTitle>
          <Prose paragraphs={a.history} lead />
          <SectionTitle n={num()}>{t('about.format')}</SectionTitle>
          <Prose paragraphs={a.format} />
          <SectionTitle n={num()}>{t('about.postseason')}</SectionTitle>
          <Prose paragraphs={a.postseason} />
        </div>
        <aside>
          {a.rules.length > 0 && (
            <>
              <SectionTitle n={num()}>{t('about.rules')}</SectionTitle>
              <div className="flex flex-col gap-2.5">
                {a.rules.map((r) => (
                  <div key={r.title} className="hud hud-sm border-l-2 px-4 py-3" style={{ borderLeftColor: 'var(--lg)' }}>
                    <h3 className="t-cond text-[15px] text-fg">{r.title}</h3>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">{r.text}</p>
                  </div>
                ))}
              </div>
            </>
          )}
          {a.legends.length > 0 && (
            <>
              <SectionTitle n={num()}>{a.legendsTitle ?? t('about.legends')}</SectionTitle>
              <ol className="flex flex-col">
                {a.legends.map((l) => (
                  <li key={l.name} className="border-t border-line py-2.5 first:border-t-0">
                    <div className="t-cond text-[15px] text-fg">{l.name}</div>
                    <div className="text-[13px] leading-snug text-fg-3">{l.note}</div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </aside>
      </div>

      {a.venues.length > 0 && (
        <>
          <SectionTitle n={num()} className="mt-12">
            {t('about.venues')}
          </SectionTitle>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
            {a.venues.map((v) => (
              <div key={v.name} className="hud hud-sm flex flex-col gap-1 px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="t-cond text-[16px] leading-tight text-fg">{v.name}</h3>
                  {v.opened && <span className="t-mono text-[11px] text-fg-3">{v.opened}</span>}
                </div>
                <div className="label text-[9.5px]">
                  {v.city}
                  {v.home ? ` · ${v.home}` : ''}
                </div>
                {v.note && <p className="mt-1 text-[13px] leading-snug text-fg-2">{v.note}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {clubs && (
        <>
          <SectionTitle n={num()} className="mt-12">
            {t('about.clubs')}
          </SectionTitle>
          {clubs}
        </>
      )}

      <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
        <span className="label text-[9.5px]">{t('about.credit')}</span>
        <span className="flex gap-4">
          {a.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="label text-acc hover:text-fg">
              {l.label} ↗
            </a>
          ))}
        </span>
      </footer>
    </article>
  )
}
