import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Phase 10: Great Britain's NBL and Colombia (WBSC platform). The KBO is on "Soon" since 2026-12-18 (its adapter is unit-tested). */
test('NBL and Colombia pages', async () => {
  test.setTimeout(900_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.locator('aside a[href="#/league/gbr"]')).toBeVisible({ timeout: 30_000 })

    // Great Britain: the 2026 groups and the play-offs.
    await page.evaluate(() => (location.hash = '#/league/gbr?season=2026&tab=standings'))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('NBL')
    await expect(page.locator('main').getByText('London Mets').first()).toBeVisible({ timeout: 120_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase10-gbr-standings')
    await page.evaluate(() => (location.hash = '#/league/gbr?season=2026&tab=playoffs'))
    await expect(page.locator('main').getByText('Final').first()).toBeVisible({ timeout: 120_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase10-gbr-playoffs')

    // Colombia: the season under way (span season label) and its standings.
    await page.evaluate(() => (location.hash = '#/league/col?tab=standings'))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Colombia')
    await expect(page.locator('main').getByText('Caimanes').first()).toBeVisible({ timeout: 120_000 })
    await expect(page.getByText('2026–27', { exact: false }).first()).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase10-col-standings')
    await page.evaluate(() => (location.hash = '#/league/col'))
    await expect(page.locator('main a[href*="#/game/"]').first()).toBeVisible({ timeout: 120_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase10-col-scores')
  } finally {
    await app.close()
  }
})
