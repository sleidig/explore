import { expect, test, type Page } from '@playwright/test'

const names = (page: Page) => page.getByRole('main').locator('.name')
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search this list' })
const card = (page: Page, name: RegExp) =>
  page.getByRole('group', { name: 'Show only one group' }).getByRole('button', { name })
const station = (page: Page, name: string) => page.getByRole('checkbox', { name })

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
  await expect(names(page)).toHaveCount(175)
})

test('has only a list and a map, without pages', async ({ page }) => {
  const views = page.getByRole('navigation', { name: 'View' }).getByRole('link')
  await expect(views).toHaveText(['List', 'Map'])
  await expect(views.first()).toHaveAttribute('aria-current', 'true')
  await expect(page).toHaveURL(/\/berlin-ubahn$/)
})

test('filters by group in route order', async ({ page }) => {
  const u4 = card(page, /^U4 /)
  await u4.click()
  await expect(u4).toHaveAttribute('aria-pressed', 'true')
  await expect(names(page)).toHaveText([
    'Nollendorfplatz',
    'Viktoria-Luise-Platz',
    'Bayerischer Platz',
    'Rathaus Schöneberg',
    'Innsbrucker Platz',
  ])
  await station(page, 'Nollendorfplatz').check()
  await expect(u4).toHaveText(/1 \/ 5/)
  await expect(page.getByText('1 of 307 overall')).toBeVisible()

  await page.getByRole('button', { name: 'Sort A–Z' }).click()
  await expect(names(page).first()).toHaveText('Bayerischer Platz')

  await u4.click()
  await expect(u4).toHaveAttribute('aria-pressed', 'false')
  await expect(names(page)).toHaveCount(175)
})

test('clears the group filter when changing the list', async ({ page }) => {
  await card(page, /^U4 /).click()
  await expect(names(page)).toHaveCount(5)
  await page.getByRole('link', { name: 'Berlin S-Bahn' }).click()
  await expect(names(page)).toHaveCount(132)
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
  await expect(names(page)).toHaveCount(175)
})

test('searches while typing, also with composing keyboards as on Android', async ({ page }) => {
  await search(page).focus()
  const keyboard = await page.context().newCDPSession(page)
  await keyboard.send('Input.imeSetComposition', {
    text: 'schonhauser',
    selectionStart: 11,
    selectionEnd: 11,
  })
  await expect(names(page)).toHaveText(['Schönhauser Allee'])

  await search(page).fill('nowhere')
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
  await page.getByRole('button', { name: 'Show everything' }).click()
  await expect(names(page)).toHaveCount(175)
  await expect(search(page)).toHaveValue('')
})

test('shows the first match when searching from far down the list', async ({ page }) => {
  await station(page, 'Rathaus Steglitz').scrollIntoViewIfNeeded()
  await search(page).fill('platz')
  await expect(names(page).first()).toBeInViewport()
})

test('undoes a tick that "Hide explored" has just hidden', async ({ page }) => {
  await page.getByRole('button', { name: 'Hide explored' }).click()
  await station(page, 'Alexanderplatz').click()
  await expect(names(page)).toHaveCount(174)
  await expect(page.getByRole('status').filter({ hasText: 'Ticked Alexanderplatz' })).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(names(page)).toHaveCount(175)
  await expect(station(page, 'Alexanderplatz')).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeHidden()
})

test('offers undo for 5 seconds after the latest change', async ({ page }) => {
  await page.clock.install({ time: '2026-12-31T12:00:00' })
  await page.clock.pauseAt('2026-12-31T12:01:00')
  const undo = page.getByRole('button', { name: 'Undo' })
  await station(page, 'Uhlandstraße').check()
  await page.clock.runFor(3000)
  await station(page, 'Wittenbergplatz').check()
  await expect(page.getByText('Ticked Wittenbergplatz')).toBeVisible()
  await expect(page.getByText('Ticked Uhlandstraße')).toBeHidden()
  await page.clock.runFor(4900)
  await expect(undo).toBeVisible()
  await page.clock.runFor(200)
  await expect(undo).toBeHidden()
  await expect(station(page, 'Wittenbergplatz')).toBeChecked()
})

test('keeps the last tick even if the page is left at once', async ({ page }) => {
  const url = page.url()
  const leaving = page.waitForURL('about:blank')
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('main input[type=checkbox]')?.click()
    location.href = 'about:blank'
    // Like a slow phone: the browser can't tell the page any more that the change is saved.
    const start = Date.now()
    while (Date.now() - start < 1000);
  })
  await leaving
  await page.goto(url)
  await expect(page.getByRole('main').getByRole('checkbox').first()).toBeChecked()
})
