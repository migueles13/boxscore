import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Competition history tab and title cards on team pages (real data). */
test('competition history and team titles', async () => {
  test.setTimeout(300_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    for (const [league, champ, name] of [
      ['mlb', 'Champion', 'mlb'],
      ['lidom', 'Champion', 'lidom'],
      ['npb', 'Champion', 'npb'],
      ['esp', 'Champion', 'spain']
    ] as const) {
      await page.evaluate((l) => (location.hash = `#/league/${l}?tab=history`), league)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText({ mlb: 'MLB', lidom: 'LIDOM', npb: 'NPB', esp: 'Spain' }[league])
      await expect(page.getByRole('region', { name: 'Most titles' })).toBeVisible({ timeout: 120_000 })
      await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible({ timeout: 180_000 })
      void champ
      await waitForLogos(page)
      await page.waitForTimeout(900)
      await shot(page, `history-${name}`)
    }

    // AFL is gone from the sidebar.
    await expect(page.getByText('Arizona Fall League')).toHaveCount(0)

    // Athletics: World Series titles, AL pennants, division titles.
    await page.evaluate(() => (location.hash = '#/team/mlb/ms-133?tab=history'))
    await expect(page.getByRole('region', { name: 'Titles' })).toBeVisible({ timeout: 120_000 })
    await expect(page.getByText('World Series titles')).toBeVisible()
    await expect(page.getByText('Division titles')).toBeVisible({ timeout: 120_000 })
    await page.waitForTimeout(800)
    await shot(page, 'history-team-athletics')

    // A winter club.
    await page.evaluate(() => (location.hash = '#/team/lidom/ms-670?tab=history'))
    await expect(page.getByRole('region', { name: 'Titles' })).toBeVisible({ timeout: 120_000 })
    await page.waitForTimeout(800)
    await shot(page, 'history-team-lidom')
  } finally {
    await app.close()
  }
})
