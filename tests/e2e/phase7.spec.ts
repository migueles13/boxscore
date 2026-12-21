import { expect, test } from '@playwright/test'
import { launchApp, shot, waitForLogos } from './helpers'

/** Phase 7: league stats (MLB Stats, NPB, WBSC), player page with the card, global search (real data). */
test('diamond reference: stats, leaders, player page, search', async () => {
  test.setTimeout(420_000)
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()

    // MLB: leaders and the table of every player of the last season.
    await page.evaluate(() => (location.hash = '#/league/mlb?tab=stats'))
    const leaders = page.getByRole('region', { name: 'Leaders' })
    await expect(leaders.getByRole('region', { name: 'Home runs' })).toBeVisible({ timeout: 60_000 })
    await expect(leaders.getByRole('region', { name: 'Earned run average' })).toBeVisible({ timeout: 60_000 })
    const table = page.getByRole('table', { name: 'Hitting' })
    await expect(table.getByRole('row').nth(20)).toBeVisible()
    await page.waitForTimeout(1200)
    await shot(page, 'phase7-mlb-leaders')
    await table.scrollIntoViewIfNeeded()
    await table.getByRole('button', { name: /^HR/ }).click()
    await page.getByRole('radio', { name: 'Qualified' }).click()
    await page.waitForTimeout(600)
    await shot(page, 'phase7-mlb-table')

    // LIDOM (winter league, this season) and its pitching table.
    await page.evaluate(() => (location.hash = '#/league/lidom?tab=stats'))
    await expect(page.getByRole('region', { name: 'Leaders' }).getByRole('region', { name: 'Home runs' })).toBeVisible({ timeout: 60_000 })
    await page.getByRole('radio', { name: 'Pitching' }).click()
    await expect(page.getByRole('table', { name: 'Pitching' }).getByRole('row').nth(5)).toBeVisible()
    await page.waitForTimeout(800)
    await shot(page, 'phase7-lidom-stats')

    // NPB (npb.jp team pages) and the Czech Extraliga (WBSC API).
    await page.evaluate(() => (location.hash = '#/league/npb?tab=stats'))
    await expect(page.getByRole('region', { name: 'Leaders' }).getByRole('region', { name: 'Batting average' }).getByText(/^\.\d{3}$/).first()).toBeVisible({ timeout: 120_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase7-npb-stats')
    await page.evaluate(() => (location.hash = '#/league/cze?tab=stats'))
    await expect(page.getByRole('region', { name: 'Leaders' }).getByRole('region', { name: 'Home runs' })).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase7-cze-stats')

    // Player page: card, career at every level (Adael Amador: Rockies, PCL, LIDOM).
    await page.evaluate(() => (location.hash = '#/player/ms-691182'))
    await expect(page.getByRole('heading', { name: 'Adael Amador' })).toBeVisible({ timeout: 30_000 })
    const batting = page.getByRole('table', { name: 'Standard Batting' })
    await expect(batting.getByText('LIDOM').first()).toBeVisible()
    await expect(batting.getByText('AAA').first()).toBeVisible()
    await expect(batting.getByText('MLB').first()).toBeVisible()
    // Minor league rows carry their MLB organisation.
    await expect(batting.getByRole('row').filter({ hasText: 'Fresno Grizzlies' }).first().getByRole('link', { name: 'Affiliate of the Colorado Rockies' })).toBeVisible()
    await waitForLogos(page)
    await page.waitForTimeout(1500)
    await shot(page, 'phase7-player')
    await page.getByRole('button', { name: 'Flip card' }).click()
    await page.waitForTimeout(1200)
    await shot(page, 'phase7-player-card-back')
    // A season row opens its game log.
    await batting.getByRole('row').filter({ hasText: /\d{4}[–-]\d{2}/ }).filter({ hasText: 'LIDOM' }).last().click()
    await expect(page.getByRole('table', { name: 'Game log' }).getByRole('row').nth(3)).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(500)
    await shot(page, 'phase7-player-gamelog')

    // A pitcher with an MLB career and a photo-less card (Shohei Ohtani: two-way).
    await page.evaluate(() => (location.hash = '#/player/ms-660271'))
    await expect(page.getByRole('heading', { name: 'Shohei Ohtani' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('AL MVP').first()).toBeVisible()
    // MLB serves a placeholder for active players: the card shows the ESPN or Commons photo, credited.
    await expect(page.getByText(/^Photo: /)).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('main img[src^="blob:"]').first()).toBeVisible()
    await page.waitForTimeout(1500)
    await shot(page, 'phase7-player-ohtani')

    // Minor league standings, teams and a team page show the parent club.
    await page.evaluate(() => (location.hash = '#/league/milb-aaa?tab=standings'))
    await expect(page.getByRole('link', { name: 'Affiliate of the Los Angeles Dodgers' }).first()).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(800)
    await shot(page, 'phase7-aaa-standings')
    await page.evaluate(() => (location.hash = '#/team/milb-aaa/ms-238'))
    await expect(page.getByText('MLB affiliate of')).toBeVisible({ timeout: 30_000 })
    await waitForLogos(page)
    await page.waitForTimeout(800)
    await shot(page, 'phase7-aaa-team')

    // Global search: Ctrl+K, a player and a team.
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Search' })
    await expect(dialog).toBeVisible()
    await page.keyboard.type('soto')
    await expect(dialog.getByRole('option', { name: /Juan Soto/ }).first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(500)
    await shot(page, 'phase7-search-player')
    await dialog.getByRole('combobox').fill('licey')
    await expect(dialog.getByRole('option', { name: /Tigres del Licey/ }).first()).toBeVisible({ timeout: 30_000 })
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(page).toHaveURL(/team\/lidom\/ms-672/)

    // Roster names link to player pages.
    await page.getByRole('tab', { name: 'Roster' }).click()
    await page.locator('main a[href^="#/player/ms-"]').first().click()
    await expect(page.getByRole('table', { name: /Standard (Batting|Pitching)/ })).toBeVisible({ timeout: 30_000 })
  } finally {
    await app.close()
  }
})
