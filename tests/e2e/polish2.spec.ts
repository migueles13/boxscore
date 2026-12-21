import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Before phase 9, round two: sidebar order, league history view with records, Hall of Fame, the Cuban league. */
test('sidebar, league history and records, Hall of Fame, Cuba', async () => {
  test.setTimeout(480_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // Sidebar: the owner's order, no rank numbers.
    const order = await page.locator('aside a[href*="#/league/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!.replace(/.*#\/league\//, '')))
    // Great Britain and Colombia in the places the owner chose (2026-12-14); KBO and Taiwan at the end, on "Soon" (2026-12-18).
    expect(order.slice(0, 14)).toEqual(['mlb', 'npb', 'lidom', 'lvbp', 'lbprc', 'lmp', 'cuba', 'abl', 'ned', 'cze', 'gbr', 'dbl', 'col', 'esp'])
    await expect(page.locator('aside a[href="#/league/kbo"]')).toHaveCount(0)
    await expect(page.locator('aside').getByText('Taiwan')).toBeVisible()
    await expect(page.locator('aside').getByText('01', { exact: true })).toHaveCount(0)

    // MLB: the history is a view of its own, records first.
    await page.evaluate(() => (location.hash = '#/league/mlb'))
    await expect(page.getByRole('tab', { name: 'History' })).toHaveCount(0)
    await page.getByRole('button', { name: 'League history' }).click()
    const records = page.getByRole('region', { name: 'League records' })
    await expect(records).toBeVisible({ timeout: 60_000 })
    await expect(records.getByText('Barry Bonds').first()).toBeVisible()
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible({ timeout: 180_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'polish2-mlb-history')
    await page.getByRole('button', { name: /Back to the/ }).click()
    await expect(page.getByRole('tab', { name: 'Scores' })).toBeVisible()

    // Babe Ruth: Hall of Fame, his clubs instead of a current team, metric units.
    await page.evaluate(() => (location.hash = '#/player/ms-121578'))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Babe Ruth', { timeout: 60_000 })
    await expect(page.getByText('HALL OF FAME', { exact: true })).toBeVisible()
    await expect(page.getByText('Inducted 1936')).toBeVisible()
    await expect(page.getByText('Current team')).toHaveCount(0)
    const teams = page.getByLabel('Teams')
    await expect(teams.getByText('New York Yankees')).toBeVisible()
    await expect(teams.getByText('(1920–1934)')).toBeVisible()
    await expect(page.getByText(/\(188 cm\).*\(98 kg\)/)).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(900)
    await shot(page, 'polish2-ruth')

    // Cuba: a day of the repechage, its box score, the standings, the stats and the history.
    await page.evaluate(() => (location.hash = '#/league/cuba?season=2026&date=2026-12-07'))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cuba')
    const game = page.locator('main a[href*="#/game/cuba-"]').first()
    await expect(game).toBeVisible({ timeout: 120_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'polish2-cuba-scores')
    await game.click()
    // Box score from the game page (winning pitcher of Granma 11, Holguín 9).
    await expect(page.locator('main').getByText('Manuel Ernesto').first()).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('main').getByText('Holguín').first()).toBeVisible()
    await page.waitForTimeout(1500)
    await shot(page, 'polish2-cuba-game')

    await page.evaluate(() => (location.hash = '#/league/cuba?tab=standings'))
    await expect(page.getByText('Western Group')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('2026–27 season', { exact: false }).first()).toBeVisible()
    await expect(page.getByText('Eastern Group')).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'polish2-cuba-standings')

    await page.evaluate(() => (location.hash = '#/league/cuba?tab=stats'))
    // The first visit reads every team's list (32 pages, one at a time).
    await expect(page.locator('main').getByText('Dennis Laza').first()).toBeVisible({ timeout: 150_000 })
    await page.waitForTimeout(800)
    await shot(page, 'polish2-cuba-stats')

    await page.evaluate(() => (location.hash = '#/league/cuba?view=history'))
    await expect(page.getByRole('table', { name: 'Season by season' })).toBeVisible({ timeout: 240_000 })
    await expect(page.getByRole('table', { name: 'Season by season' }).getByText('2009–10')).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'polish2-cuba-history')
  } finally {
    await app.close()
  }
})
