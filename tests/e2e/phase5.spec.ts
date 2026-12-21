import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Phase 5: NPB and the NPB farm leagues from npb.jp (real pages). */
test('NPB: scores, game page, standings, playoffs, team page and farm', async () => {
  test.setTimeout(240_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // Scores of a September day.
    await page.evaluate(() => (location.hash = '#/league/npb?season=2026&date=2026-09-15'))
    await expect(page.getByRole('heading', { name: 'NPB', level: 1 })).toBeVisible()
    await expect(page.getByText('Swallows').first()).toBeVisible({ timeout: 90_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase5-npb-scores')

    // Game page: line score and box score from the English box score page.
    await page.evaluate(() => (location.hash = '#/game/npb-20260915-s-c'))
    await expect(page.getByText('Jingu').first()).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase5-npb-game')

    // Standings (computed from the results, ties included) and the postseason.
    await page.evaluate(() => (location.hash = '#/league/npb?tab=standings&season=2026'))
    await expect(page.getByText('Central League').first()).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Pacific League').first()).toBeVisible()
    await page.waitForTimeout(600)
    await shot(page, 'phase5-npb-standings')

    await page.evaluate(() => (location.hash = '#/league/npb?tab=playoffs&season=2026'))
    await expect(page.getByText('Japan Series').first()).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(600)
    await shot(page, 'phase5-npb-playoffs')

    // Team page: roster (English roster page) and history with titles.
    await page.evaluate(() => (location.hash = '#/team/npb/npb-g'))
    await expect(page.getByRole('heading', { name: /GIANTS/i, level: 1 })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Tokyo Dome').first()).toBeVisible()
    await page.getByRole('tab', { name: 'Roster' }).click()
    await expect(page.getByRole('table', { name: 'Pitchers' })).toBeVisible()
    await shot(page, 'phase5-npb-team-roster')
    await page.getByRole('button', { name: 'Club history' }).click()
    await expect(page.getByRole('region', { name: 'Titles' })).toBeVisible({ timeout: 90_000 })
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible()
    await page.waitForTimeout(600)
    await shot(page, 'phase5-npb-team-history')

    // Farm: three divisions in 2026.
    await page.evaluate(() => (location.hash = '#/league/npb-farm?tab=standings&season=2026'))
    await expect(page.getByText('Central Division').first()).toBeVisible({ timeout: 90_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase5-farm-standings')
  } finally {
    await app.close()
  }
})
