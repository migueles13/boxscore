import { expect, test, type Page } from '@playwright/test'
import { launchApp, shot } from './helpers'

/** Opens a hash route until `check` passes (data that arrives in the background, like the register). */
async function openUntil(page: Page, hash: string, check: () => Promise<unknown>, timeout: number) {
  const end = Date.now() + timeout
  for (;;) {
    await page.evaluate((h) => (location.hash = h), hash)
    await page.reload()
    try {
      await check()
      return
    } catch (err) {
      if (Date.now() > end) throw err
      await page.waitForTimeout(5000)
    }
  }
}

/** Phase 8: NPB player pages, one career across MLB and NPB, OPS+/ERA+, club records, full team history (real data). */
test('diamond reference part 2', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // An active NPB player (npb.jp English page).
    await page.evaluate(() => (location.hash = '#/player/npb-p51155155'))
    await expect(page.getByRole('heading', { name: /Yuji Akahoshi/ })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('table', { name: 'Standard Pitching' }).getByText('Yomiuri Giants').first()).toBeVisible()
    await page.waitForTimeout(1200)
    await shot(page, 'phase8-npb-player')

    // Club records and the complete season-by-season history (MLB).
    await page.evaluate(() => (location.hash = '#/team/mlb/ms-133?tab=history'))
    const records = page.getByRole('region', { name: 'Club records' })
    await expect(records.getByText('Mark McGwire').first()).toBeVisible({ timeout: 60_000 })
    await records.scrollIntoViewIfNeeded()
    await records.getByRole('tab', { name: 'Single season' }).click()
    await expect(records.getByText('Jimmie Foxx').first()).toBeVisible()
    await expect(records.getByText('1932').first()).toBeVisible()
    await page.waitForTimeout(800)
    await shot(page, 'phase8-club-records')

    // Ohtani: Fighters and MLB in one career, once the Chadwick register is in (downloaded after start-up).
    await openUntil(
      page,
      '#/player/ms-660271',
      () => expect(page.getByRole('table', { name: 'Standard Batting' }).getByText('Hokkaido Nippon-Ham Fighters').first()).toBeVisible({ timeout: 15_000 }),
      240_000
    )
    const batting = page.getByRole('table', { name: 'Standard Batting' })
    await expect(batting.getByRole('columnheader', { name: 'OPS+' })).toBeVisible()
    await expect(page.getByText(/Not adjusted for ballparks/)).toBeVisible()
    await batting.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1200)
    await shot(page, 'phase8-ohtani-career')
    await page.getByRole('tab', { name: 'Standard Pitching' }).click()
    await expect(page.getByRole('table', { name: 'Standard Pitching' }).getByRole('columnheader', { name: 'ERA+' })).toBeVisible()
    await page.waitForTimeout(600)
    await shot(page, 'phase8-ohtani-pitching')

    // A retired NPB-only player: numbers from npb.jp, name from the register, no Japanese text.
    await page.evaluate(() => (location.hash = '#/player/npb-p31935117'))
    await expect(page.getByRole('heading', { name: /Kobayashi/ })).toBeVisible({ timeout: 60_000 })
    expect(await page.locator('main').innerText()).not.toMatch(/[぀-ヿ一-鿿]/)
    await page.waitForTimeout(800)
    await shot(page, 'phase8-npb-retired')

    // Search finds NPB players (register and rosters).
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox').fill('kobayashi masato')
    await expect(page.getByRole('option', { name: /Kobayashi/ }).first()).toBeVisible({ timeout: 20_000 })
    await shot(page, 'phase8-search')
    await page.keyboard.press('Escape')

    // NPB stats table: names link to player pages.
    // (The rosters that link the names are read in the background after the first view.)
    const table = page.getByRole('table', { name: 'Hitting' })
    await openUntil(page, '#/league/npb?tab=stats', () => expect(table.getByRole('link').first()).toBeVisible({ timeout: 60_000 }), 300_000)
    await table.getByRole('link').first().click()
    await expect(page).toHaveURL(/#\/player\/npb-p\d+/)
    await expect(page.getByRole('table', { name: 'Standard Batting' })).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase8-npb-from-stats')

    // NPB team history since 2008 (two standings pages per season, queued).
    await page.evaluate(() => (location.hash = '#/team/npb/npb-g?tab=history'))
    await expect(page.getByRole('table', { name: 'Season by season' }).getByText('2008', { exact: true })).toBeVisible({ timeout: 360_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase8-npb-team-history')
  } finally {
    await app.close()
  }
})
