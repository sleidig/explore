import { expect, test, type Page } from '@playwright/test'

const station = (page: Page, name: string) => page.getByRole('checkbox', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const packTabs = (page: Page) =>
  page.getByRole('navigation', { name: 'Parts of this list' }).getByRole('link')
const cards = (page: Page) => page.getByRole('main').getByRole('listitem')

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await station(page, 'Alexanderplatz').check()
  await page.getByRole('link', { name: 'All lists' }).click()
})

async function createList(page: Page, name: string) {
  await button(page, 'New list').click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await expect(page.getByRole('dialog').getByRole('checkbox', { checked: true })).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Berlin U-Bahn' }).check()
  await button(page, 'Save').click()
}

test('keeps several lists apart, also offline and after reloading', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await createList(page, 'Second')
  await expect(page.getByText('0 of 175 explored')).toBeVisible()
  await expect(packTabs(page)).toHaveText(['Berlin U-Bahn'])
  await station(page, 'Uhlandstraße').check()
  await station(page, 'Wittenbergplatz').check()

  await page.reload()
  await expect(station(page, 'Uhlandstraße')).toBeChecked()
  await expect(station(page, 'Alexanderplatz')).not.toBeChecked()

  await page.goto('./')
  await expect(page.getByText('2 of 175 explored')).toBeVisible()
  await page.getByRole('link', { name: 'All lists' }).click()
  await expect(cards(page).filter({ hasText: 'My list' })).toContainText('1 of 307 explored')
  await expect(cards(page).filter({ hasText: 'Second' })).toContainText('2 of 175 explored')

  await page.getByRole('link', { name: 'My list' }).click()
  await expect(station(page, 'Alexanderplatz')).toBeChecked()
  await expect(page.getByText('1 of 307 overall')).toBeVisible()
})

test('renames a list and chooses its packs', async ({ page }) => {
  await button(page, 'Edit My list').click()
  await page.getByLabel('Name', { exact: true }).fill('')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Please enter a name.')
  await page.getByLabel('Name', { exact: true }).fill('Our <b>list</b>')
  await page.getByRole('checkbox', { name: 'Berlin U-Bahn' }).uncheck()
  await button(page, 'Save').click()

  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(button(page, 'Edit Our <b>list</b>')).toBeFocused()
  await expect(cards(page)).toContainText('1 of 132 explored')
  await page.getByRole('link', { name: 'Our <b>list</b>' }).click()
  await expect(packTabs(page)).toHaveText(['Berlin S-Bahn'])
  // An address with a pack that this list doesn't have leads to one that it has.
  await page.goto(page.url().replace('berlin-sbahn', 'berlin-ubahn'))
  await expect(page).toHaveURL(/\/berlin-sbahn$/)
})

test('opens every page at its top', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 300 })
  await page.getByRole('link', { name: 'My list' }).click()
  await station(page, 'Wannsee').scrollIntoViewIfNeeded()
  await page.goto('./#/join')
  await expect(page.getByRole('heading', { name: 'Import or join a list' })).toBeInViewport()
})

test('deletes a list only after confirmation', async ({ page }) => {
  await createList(page, 'Second')
  await station(page, 'Uhlandstraße').check()
  const address = page.url()
  await page.getByRole('link', { name: 'All lists' }).click()

  await button(page, 'Edit Second').click()
  await button(page, 'Delete list…').click()
  await expect(page.getByRole('dialog')).toContainText('“Second” with 1 explored place')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(cards(page)).toHaveCount(2)

  await button(page, 'Edit Second').click()
  await button(page, 'Delete list…').click()
  await button(page, 'Delete from this device').click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('1 of 307 explored')
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBe(1)

  await page.goto(address)
  await expect(page).toHaveURL(/#\/lists$/)
})

test('writes the name of this device next to new ticks', async ({ page }) => {
  await page.getByLabel('Your name (optional)').fill('Alex')
  await page.getByLabel('Your name (optional)').blur()
  await page.getByRole('link', { name: 'My list' }).click()
  await station(page, 'Bellevue').check()
  const rows = page.getByRole('main').locator('label')
  await expect(rows.filter({ hasText: 'Bellevue' })).toContainText(/Explored .* by Alex/)
  await expect(rows.filter({ hasText: 'Alexanderplatz' })).not.toContainText(' by ')
})
