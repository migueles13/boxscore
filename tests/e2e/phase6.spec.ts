import { expect, test } from '@playwright/test'
import { launchApp, shot } from './helpers'

/** News strip, news panel and league filter, from `data/news.json` (built by `npm run data:news`). */
test('news: strip, panel, league filter, translated stories', async () => {
  const { app, page } = await launchApp()
  try {
    await expect(page.getByText("Today's games")).toBeVisible()
    const strip = page.getByRole('region', { name: 'News headlines' })
    await expect(strip).toBeVisible()
    await expect(strip.getByRole('button').nth(3)).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    await shot(page, 'phase6-home-strip')

    // The panel: lead story and cards, each with its source link.
    await strip.getByRole('button', { name: /NEWS/ }).click()
    const panel = page.getByRole('dialog', { name: 'News' })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('article').first()).toBeVisible()
    await expect(panel.getByText('Read at source').first()).toBeVisible()
    await page.waitForTimeout(2500)
    await shot(page, 'phase6-news-panel')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()

    // LVBP: only its stories, Spanish ones translated by the GitHub Action.
    await page.evaluate(() => (location.hash = '#/league/lvbp'))
    await expect(strip.getByText('· LVBP')).toBeVisible()
    await expect(strip.getByText('es→en').first()).toBeVisible({ timeout: 30_000 })
    await strip.getByRole('button', { name: /NEWS/ }).click()
    await expect(panel.getByText('Translated from Spanish').first()).toBeVisible()
    await panel.getByRole('button', { name: 'Show original' }).first().click()
    await expect(panel.getByRole('button', { name: 'Show translation' }).first()).toBeVisible()
    await page.waitForTimeout(2000)
    await shot(page, 'phase6-lvbp-panel')
    await page.keyboard.press('Escape')

  } finally {
    await app.close()
  }
})
