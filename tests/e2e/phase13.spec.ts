import { expect, test } from '@playwright/test'
import { SITE, launchApp, shot } from './helpers'

test('about the league: story, rules, ballparks, greats and clubs', async () => {
  test.setTimeout(120_000)
  const { app, page } = await launchApp()
  try {
    const main = page.locator('main')
    await page.goto(`${SITE}#/league/npb`)
    await main.getByRole('button', { name: /About the league/ }).click()
    await expect(page).toHaveURL(/view=about/)
    const article = main.getByRole('article', { name: 'About NPB' })
    await expect(article.getByText('The story')).toBeVisible({ timeout: 30_000 })
    await expect(article.getByText('Ties after 12 innings')).toBeVisible()
    await expect(article.getByText('Hanshin Koshien Stadium')).toBeVisible()
    await expect(article.getByText('Sadaharu Oh', { exact: true })).toBeVisible()
    // The clubs come from the source, with links to their pages.
    await expect(article.locator('a[href*="#/team/npb/"]').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(800)
    await shot(page, 'about-npb')

    // Back to the season.
    await main.getByRole('button', { name: /Back to the/ }).click()
    await expect(page).not.toHaveURL(/view=about/)
    await expect(main.getByRole('tab', { name: 'Scores' })).toBeVisible()

    // A league with a shorter page, and the WBC.
    await page.goto(`${SITE}#/league/cze?view=about`)
    await expect(main.getByText('Amateurs at the top')).toBeVisible({ timeout: 30_000 })
    await page.goto(`${SITE}#/league/wbc?view=about`)
    await expect(main.getByText('Mercy rule')).toBeVisible({ timeout: 30_000 })
    await shot(page, 'about-wbc')

    // The Minors have no About page.
    await page.goto(`${SITE}#/league/milb-aaa`)
    await expect(main.getByRole('tab', { name: 'Scores' })).toBeVisible({ timeout: 30_000 })
    await expect(main.getByRole('button', { name: /About the league/ })).toHaveCount(0)
  } finally {
    await app.close()
  }
})
