import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/**
 * Phase 2 against the real MLB Stats API: today's winter games, a league's scores by
 * date, standings (winter league + MLB), teams and a full game page.
 */
test('phase 2: real schedule, standings, teams and game page', async () => {
  const { app, page } = await launchApp()
  try {
    // Home: today's games grouped by league, straight from the API.
    await expect(page.getByText("Today's games")).toBeVisible()
    await expect(page.locator('a[href^="#/game/ms-"]').first()).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase2-home')

    // League page, previous date (a finished slate).
    await page.evaluate(() => (location.hash = '#/league/lidom?date=2026-12-09'))
    await expect(page.getByRole('tab', { name: 'Scores' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('main').getByText('Final').first()).toBeVisible()
    await expect(page.locator('a[href="#/game/ms-851496"]')).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase2-lidom-scores')

    // Standings of a winter league, with the playoff cut line.
    await page.getByRole('tab', { name: 'Standings' }).click()
    await expect(page.getByText('Top 4 advance')).toBeVisible()
    await expect(page.getByText('Estrellas Orientales')).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase2-lidom-standings')

    // Teams
    await page.getByRole('tab', { name: 'Teams' }).click()
    await expect(page.locator('main').getByText('Tigres del Licey').first()).toBeVisible()

    // Game page: scoreboard, manual line score, box score and plays.
    await page.evaluate(() => (location.hash = '#/game/ms-851496'))
    await expect(page.getByText('Gigantes', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('table', { name: 'Line score' })).toBeVisible()
    await expect(page.getByText('Enoli Paredes').first()).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase2-game-final')
    await page.getByRole('tab', { name: 'Scoring plays' }).click()
    await expect(page.locator('li').filter({ hasText: /scores/ }).first()).toBeVisible()
    await shot(page, 'phase2-game-scoring')

    // MLB standings (off-season: last season's final table, six divisions).
    await page.evaluate(() => (location.hash = '#/league/mlb?tab=standings'))
    await expect(page.getByText('AL East')).toBeVisible()
    await expect(page.getByText('NL West')).toBeVisible()
    await expect(page.locator('main').getByText('Athletics', { exact: true })).toBeVisible()
    await waitForLogos(page)
    await shot(page, 'phase2-mlb-standings')

    // A live game, if there is one right now.
    const live = page.locator('main a[href^="#/game/ms-"]').filter({ hasText: 'Live' })
    await page.evaluate(() => (location.hash = '#/'))
    await page.waitForTimeout(1500)
    if ((await live.count()) > 0) {
      await live.first().click()
      await expect(page.getByText('At bat')).toBeVisible()
      await waitForLogos(page)
      await shot(page, 'phase2-game-live')
    }
  } finally {
    await app.close()
  }
})
