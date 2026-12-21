import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Last round before phase 9: career league records, and the Awards tab (MLB, a winter league, NPB). */
test('league records by career, season awards', async () => {
  test.setTimeout(480_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // MLB league records: career boards first (Pete Rose's hits), single season on the toggle.
    await page.evaluate(() => (location.hash = '#/league/mlb?view=history'))
    const records = page.getByRole('region', { name: 'League records' })
    await expect(records).toBeVisible({ timeout: 60_000 })
    await expect(records.getByRole('tab', { name: 'Career' })).toHaveAttribute('aria-selected', 'true')
    await expect(records.getByText('Pete Rose').first()).toBeVisible()
    await expect(records.getByText('Hank Aaron').first()).toBeVisible()
    await records.getByRole('tab', { name: 'Single season' }).click()
    await expect(records.getByText('Hack Wilson').first()).toBeVisible()

    // MLB 2025 awards.
    await page.evaluate(() => (location.hash = '#/league/mlb?season=2025&tab=awards'))
    await expect(page.getByRole('tab', { name: 'Awards' })).toHaveAttribute('aria-selected', 'true')
    const major = page.getByRole('region', { name: 'Major awards' })
    await expect(major).toBeVisible({ timeout: 90_000 })
    await expect(major.getByText('Aaron Judge').first()).toBeVisible()
    await expect(major.getByText('Tarik Skubal')).toBeVisible()
    await expect(major.getByText('Cy Young Award')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Gold Glove' }).getByText('Bobby Witt Jr.')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Silver Slugger' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'All-Stars' })).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'awards-mlb-2025')
    await page.getByRole('region', { name: 'Gold Glove' }).scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await shot(page, 'awards-mlb-2025-gloves')

    // LIDOM 2025-26 (catalogue awards).
    await page.evaluate(() => (location.hash = '#/league/lidom?season=2025&tab=awards'))
    const lidom = page.getByRole('region', { name: 'Season awards' })
    await expect(lidom).toBeVisible({ timeout: 60_000 })
    await expect(lidom.getByText('Bryan De La Cruz').first()).toBeVisible()
    await expect(lidom.getByText('Finals MVP')).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'awards-lidom-2025')

    // NPB 2025: npb.jp award pages, English names only.
    await page.evaluate(() => (location.hash = '#/league/npb?season=2025&tab=awards'))
    const npb = page.getByRole('region', { name: 'Major awards' })
    await expect(npb).toBeVisible({ timeout: 180_000 })
    await expect(npb.getByText('Teruaki Sato').first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'Best Nine' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Golden Glove' })).toBeVisible()
    expect(await page.locator('main').innerText()).not.toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/)
    await waitForLogos(page)
    await page.waitForTimeout(600)
    await shot(page, 'awards-npb-2025')

    // No awards tab where the source has none.
    await page.evaluate(() => (location.hash = '#/league/cuba'))
    await expect(page.getByRole('tab', { name: 'Scores' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Awards' })).toHaveCount(0)
  } finally {
    await app.close()
  }
})
