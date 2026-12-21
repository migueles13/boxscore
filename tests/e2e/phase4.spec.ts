import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Team pages (MLB, winter league, WBSC) and the game replay, against the real sources. */
test('team pages and game replay', async () => {
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // From the MLB teams tab to the Athletics page.
    await page.evaluate(() => (location.hash = '#/league/mlb?tab=teams&season=2026'))
    await page.getByRole('link', { name: /Athletics/ }).first().click()
    await expect(page.getByRole('heading', { name: 'ATHLETICS', level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Sutter Health Park', { exact: false })).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase4-team-schedule')

    await page.getByRole('tab', { name: 'Roster' }).click()
    await expect(page.getByRole('table', { name: 'Pitchers' })).toBeVisible()
    await shot(page, 'phase4-team-roster')

    await page.getByRole('button', { name: 'Club history' }).click()
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible()
    await expect(page.getByText('Philadelphia Athletics').first()).toBeVisible()
    await page.waitForTimeout(700)
    await shot(page, 'phase4-team-history')

    // A winter-league team (roster and history from the same source).
    await page.evaluate(() => (location.hash = '#/league/lidom?tab=standings'))
    await page.locator('main table a').first().click()
    await expect(page.getByRole('button', { name: 'Club history' })).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'phase4-team-lidom')

    // Czech Extraliga team: no roster at the source, history from results.
    await page.evaluate(() => (location.hash = '#/league/cze?tab=teams'))
    await page.locator('main a[href*="/team/cze/"]').first().click()
    await expect(page.getByRole('button', { name: 'Club history' })).toBeVisible({ timeout: 45_000 })
    await page.getByRole('button', { name: 'Club history' }).click()
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible({ timeout: 45_000 })
    await shot(page, 'phase4-team-cze')

    // Long team names (Spain) must not push the score out of the tile.
    await page.evaluate(() => (location.hash = '#/league/esp?season=2025&date=2025-07-19'))
    await expect(page.getByText(/NATURAL GREATNESS/i).first()).toBeVisible({ timeout: 45_000 })
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll('main a[href^="#/game/"]')].every((tile) => {
        const box = tile.getBoundingClientRect()
        return [...tile.querySelectorAll('.t-mono')].every((el) => el.getBoundingClientRect().right <= box.right + 0.5)
      })
    )
    expect(fits).toBe(true)
    await shot(page, 'phase4-esp-tiles')

    // Replay of World Series game 1, pitch by pitch.
    await page.evaluate(() => (location.hash = '#/game/ms-849805'))
    await page.getByRole('button', { name: /Replay this game/ }).click()
    const panel = page.getByRole('region', { name: 'Game replay' })
    await expect(panel).toBeVisible({ timeout: 30_000 })
    for (let i = 0; i < 12; i++) await panel.getByRole('button', { name: 'Next play' }).click()
    await panel.getByRole('button', { name: 'Next pitch' }).click()
    await page.waitForTimeout(500)
    await panel.scrollIntoViewIfNeeded()
    await shot(page, 'phase4-replay-mlb')
    await panel.getByRole('button', { name: 'Go to inning 9' }).click()
    await expect(panel.getByText('▲ 9th')).toBeVisible()

    // Replay from plays only (WBSC platform).
    await page.evaluate(() => (location.hash = '#/game/cze-207078'))
    await page.getByRole('button', { name: /Replay this game/ }).click({ timeout: 30_000 })
    await expect(page.getByRole('region', { name: 'Game replay' })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('region', { name: 'Game replay' }).getByRole('button', { name: 'Next play' }).click()
    await page.waitForTimeout(500)
    await shot(page, 'phase4-replay-cze')
  } finally {
    await app.close()
  }
})
