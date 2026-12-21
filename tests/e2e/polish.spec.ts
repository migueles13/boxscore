import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Before phase 9: one-game rounds in the WBC bracket, readable team colours, the club history view. */
test('bracket games, readable colours, club history view', async () => {
  test.setTimeout(300_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // WBC: one-game rounds show the game and open its page (no "1-0").
    await page.evaluate(() => (location.hash = '#/league/wbc?tab=playoffs&season=2026'))
    const games = page.locator('main a[href*="#/game/"]')
    await expect(games.first()).toBeVisible({ timeout: 60_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'polish-wbc-bracket')
    await games.first().click()
    await expect(page).toHaveURL(/#\/game\/ms-\d+/)

    // An Athletics player: the dark green summary numbers are lightened to read.
    await page.evaluate(() => (location.hash = '#/player/ms-667670'))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 60_000 })
    const led = page.locator('[aria-label="Career"] .led').first()
    await expect(led).toBeVisible()
    const colour = await led.evaluate((el) => getComputedStyle(el).color)
    expect(colour).not.toBe('rgb(0, 56, 49)')
    await page.waitForTimeout(800)
    await shot(page, 'polish-player-colours')

    // Rays: season tabs, then the club history as a view of its own.
    await page.evaluate(() => (location.hash = '#/team/mlb/ms-139'))
    await expect(page.getByRole('tab', { name: 'Schedule' })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('tab', { name: 'History' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Club history' }).click()
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('tab', { name: 'Schedule' })).toHaveCount(0)
    await page.waitForTimeout(800)
    await shot(page, 'polish-club-history')
    // A season row opens that season (its schedule).
    await page.getByRole('table', { name: 'Season by season' }).getByText('2008', { exact: true }).click()
    await expect(page.getByRole('tab', { name: 'Schedule' })).toBeVisible()
    await expect(page).toHaveURL(/season=2008/)
    await expect(page).not.toHaveURL(/view=history/)
    await page.waitForTimeout(800)
    await shot(page, 'polish-season-from-history')
  } finally {
    await app.close()
  }
})
