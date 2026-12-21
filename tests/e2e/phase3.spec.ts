import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/**
 * History, calendar, playoffs, highlights, Spring Training and the European leagues,
 * against the real sources.
 */
test('history, calendar, playoffs, highlights and new leagues', async () => {
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()
    await page.waitForTimeout(1500)
    await waitForLogos(page)
    await shot(page, 'phase3-home')

    // Calendar picker on a league's scores.
    await page.evaluate(() => (location.hash = '#/league/lidom'))
    await page.getByRole('button', { name: 'Pick a date' }).click()
    await expect(page.getByRole('dialog', { name: 'Pick a date' })).toBeVisible()
    await shot(page, 'phase3-calendar')
    await page.getByRole('dialog').getByRole('button', { name: /^2026-12-09/ }).click()
    await expect(page.getByText('Wednesday, December 9, 2026')).toBeVisible()

    // Season dropdown: an old LIDOM season opens on its last day of games.
    await page.getByRole('button', { name: 'Choose a season' }).click()
    await expect(page.getByRole('listbox')).toBeVisible()
    await shot(page, 'phase3-seasons')
    await page.getByRole('option', { name: '10–11' }).click()
    await expect(page.getByRole('button', { name: 'Choose a season' })).toContainText('2010–11')
    await expect(page.locator('main a[href^="#/game/ms-"]').first()).toBeVisible({ timeout: 20_000 })
    await waitForLogos(page)
    await shot(page, 'phase3-lidom-2010')

    // LIDOM playoffs: round robin + final.
    await page.evaluate(() => (location.hash = '#/league/lidom?tab=playoffs&season=2025'))
    await expect(page.getByText('Round robin').first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/2025 LIDOM champions/)).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase3-lidom-playoffs')

    // MLB bracket, open the World Series.
    await page.evaluate(() => (location.hash = '#/league/mlb?tab=playoffs&season=2026'))
    await expect(page.getByText('World Series').first()).toBeVisible({ timeout: 20_000 })
    await waitForLogos(page)
    await shot(page, 'phase3-mlb-bracket')
    await page.getByRole('button', { name: /world series/i }).first().click()
    await expect(page.getByText('Game 1').first()).toBeVisible()
    await shot(page, 'phase3-mlb-series')

    // Spring Training standings.
    await page.evaluate(() => (location.hash = '#/league/mlb?tab=standings&kind=spring&season=2026'))
    await expect(page.getByText('Cactus League')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Grapefruit League')).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase3-spring')

    // World Series game 1: highlights player.
    await page.evaluate(() => (location.hash = '#/game/ms-849805'))
    await expect(page.locator('video')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Recap').first()).toBeVisible()
    await page.waitForTimeout(1500)
    await shot(page, 'phase3-game-video')

    // Czech Extraliga (WBSC platform): playoffs and a game with its box score.
    await page.evaluate(() => (location.hash = '#/league/cze?tab=playoffs'))
    await expect(page.getByText(/champions/)).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase3-cze-playoffs')
    await page.evaluate(() => (location.hash = '#/game/cze-207078'))
    await expect(page.getByRole('table', { name: 'Line score' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('tab', { name: 'Box score' })).toBeVisible()
    await shot(page, 'phase3-cze-game')

    // German DBL: standings.
    await page.evaluate(() => (location.hash = '#/league/dbl?tab=standings'))
    await expect(page.locator('main').getByText('South', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await shot(page, 'phase3-dbl-standings')

    // Netherlands and Spain: scores pages load.
    await page.evaluate(() => (location.hash = '#/league/ned?tab=playoffs'))
    await expect(page.getByText(/champions/)).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase3-ned-playoffs')

    // WBC: the sidebar card opens the tournament (last edition: pools and bracket).
    await page.getByRole('link', { name: 'Open the World Baseball Classic' }).click()
    await expect(page.getByRole('heading', { name: 'WBC', level: 1 })).toBeVisible({ timeout: 20_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase4-wbc-scores')
    await page.evaluate(() => (location.hash = '#/league/wbc?tab=standings'))
    await expect(page.getByText('Pool D')).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await shot(page, 'phase4-wbc-pools')
    await page.evaluate(() => (location.hash = '#/league/wbc?tab=playoffs'))
    await expect(page.getByText(/champions/)).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase4-wbc-bracket')

    // Minors: Triple-A from the sidebar group, 2026 standings.
    await page.getByRole('link', { name: /Triple-A/ }).click()
    await page.evaluate(() => (location.hash = '#/league/milb-aaa?tab=standings&season=2026'))
    await expect(page.locator('main table').first()).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase4-minors-aaa')
  } finally {
    await app.close()
  }
})
