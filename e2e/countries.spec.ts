import { expect, test } from '@playwright/test'

test('goes from a continent to a region and back to the same place', async ({ page }) => {
  await page.goto('./#/lists')
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name', { exact: true }).fill('World')
  await page.getByRole('checkbox', { name: 'Countries of the world' }).check()
  await page.getByRole('button', { name: 'Save' }).click()

  await page.getByRole('button', { name: /^Asia/ }).click()
  await page.getByRole('checkbox', { name: 'Yemen' }).check()
  const region = page.getByRole('link', { name: 'About Southeast Asia' })
  await expect(region).toContainText('0 of 11')
  await region.scrollIntoViewIfNeeded()
  const position = () => page.evaluate(() => Math.round(window.scrollY))
  const before = await position()
  expect(before).toBeGreaterThan(500)

  await region.click()
  await expect(page.getByRole('heading', { name: 'Southeast Asia', level: 1 })).toBeInViewport()
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(11)
  await page.getByRole('link', { name: 'About Thailand' }).click()
  await expect(page.getByRole('heading', { name: 'Thailand', level: 1 })).toBeInViewport()
  for (const [name, site] of [
    ['Wikipedia', 'enwiki'],
    ['Wikivoyage', 'enwikivoyage'],
  ] as const) {
    await expect(page.getByRole('link', { name })).toHaveAttribute(
      'href',
      `https://www.wikidata.org/wiki/Special:GoToLinkedPage/${site}/Q869`,
    )
  }
  await page.getByRole('link', { name: 'Southeast Asia' }).first().click()
  await page.getByRole('link', { name: 'World', exact: true }).click()
  await expect(region).toBeInViewport()
  await expect.poll(position).toBe(before)
  await expect(page.getByRole('button', { name: /^Asia/ })).toHaveAttribute('aria-pressed', 'true')
})

test('keeps the list in reach while many countries are explored', async ({ page }) => {
  await page.goto('./#/lists')
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name', { exact: true }).fill('World')
  await page.getByRole('checkbox', { name: 'Countries of the world' }).check()
  await page.getByRole('button', { name: 'Save' }).click()
  const names = ['Albania', 'Algeria', 'Andorra', 'Angola', 'Argentina', 'Armenia', 'Australia']
  for (const name of names) {
    await page
      .getByRole('main')
      .getByRole('link', { name: `About ${name}` })
      .click()
    await page.getByRole('button', { name: 'Set as current focus' }).click()
    await page.getByRole('link', { name: 'World', exact: true }).click()
  }
  const section = page.getByRole('region', { name: 'Current focus' })
  await expect(section.getByRole('link')).toHaveCount(5)
  await section.getByRole('button', { name: 'Show all 7' }).click()
  await expect(section.getByRole('link')).toHaveCount(7)
  await section.getByRole('button', { name: 'Show fewer' }).click()
  await expect(section.getByRole('link')).toHaveCount(5)
})
