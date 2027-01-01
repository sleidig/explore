import { expect, type Page } from '@playwright/test'
import { addNote, link, title } from './pages'
import { button, connectedPair, station, status, test } from './people'

const months = (page: Page) => page.getByRole('heading', { level: 2 })
const days = (page: Page) => page.getByRole('heading', { level: 3 })
/** Places that were only ticked. */
const chips = (page: Page) => page.getByRole('list', { name: 'Explored' }).getByRole('listitem')
const message = (page: Page) =>
  page.getByRole('status').filter({ has: button(page, 'See changes') })

async function createList(page: Page, ...packs: string[]) {
  await page.goto('./#/lists')
  await button(page, 'New list').click()
  await page.getByLabel('Name', { exact: true }).fill('Trips')
  for (const pack of packs) await page.getByRole('checkbox', { name: pack }).check()
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: /^0 of \d+ explored/ })).toBeVisible()
}

/** Ticks as many places as this, from the top of the list. */
async function tickFirst(page: Page, count: number) {
  await page.evaluate((end) => {
    const boxes = document.querySelectorAll<HTMLElement>('main input[type=checkbox]')
    for (const box of [...boxes].slice(0, end)) box.click()
  }, count)
  await expect(page.getByRole('heading', { name: `${count} of` })).toBeVisible()
}

async function openCountry(page: Page, name: string) {
  await link(page, 'Countries of the world').click()
  await page.getByRole('searchbox').fill(name)
  await link(page, `About ${name}`).click()
  await expect(title(page, name)).toBeVisible()
}

test('tells by month and day what was explored and written', async ({ page }) => {
  await page.clock.setFixedTime('2026-12-12T10:00:00')
  await createList(page, 'Berlin U-Bahn', 'Countries of the world')
  await station(page, 'Gleisdreieck').check()
  await openCountry(page, 'Laos')
  await addNote(page, 'Cuisine', 'Sticky <b>rice</b>')
  await page.clock.setFixedTime('2026-12-24T10:00:00')
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await page.clock.setFixedTime('2027-01-05T10:00:00')
  await page.getByRole('button', { name: /^Edit note/ }).click()
  await page.getByLabel('Edit note', { exact: true }).fill('Sticky <b>rice</b> with mango')
  await button(page, 'Save').click()
  await addNote(page, 'Culture', 'A film')
  await link(page, 'Trips').click()
  await link(page, 'Timeline').click()

  // The edit is no new entry.
  const expectStory = async () => {
    await expect(title(page, 'Timeline')).toBeVisible()
    await expect(months(page)).toHaveText(['January 2027', 'December 2026'])
    await expect(page.getByText('2 explored · 1 note', { exact: true })).toBeVisible()
    await expect(days(page)).toHaveText([/^5\s*Tue$/, /^24\s*Thu$/, /^12\s*Sat$/])
    await expect(chips(page)).toHaveText([/^Laos$/, /^U1\s*U2\s*U3\s*Gleisdreieck$/])
    await expect(page.getByText('List started on 12 Dec 2026')).toBeVisible()
  }
  await expectStory()
  await page.reload()
  await expectStory()

  // The link covers the whole card.
  await expect(page.getByText('Sticky <b>rice</b> with mango')).toBeVisible()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Sticky' })
    .last()
    .click({ position: { x: 20, y: 60 } })
  await expect(title(page, 'Laos')).toBeVisible()
  await link(page, 'Timeline').click()
  await expectStory()
  await chips(page).getByRole('link', { name: 'Laos' }).click()
  await expect(title(page, 'Laos')).toBeVisible()
})

test('switches to recent changes without a detour on the way back', async ({ page }) => {
  await createList(page, 'Berlin U-Bahn', 'Berlin S-Bahn')
  await link(page, 'Berlin S-Bahn').click()
  await station(page, 'Wannsee').check()
  await link(page, 'Timeline').click()
  await expect(title(page, 'Timeline')).toBeVisible()
  await expect(link(page, 'Timeline')).toHaveAttribute('aria-current', 'page')
  await link(page, 'Recent changes').click()
  await expect(title(page, 'Recent changes')).toBeVisible()
  await expect(link(page, 'Recent changes')).toHaveAttribute('aria-current', 'page')
  await link(page, 'Timeline').click()
  await link(page, 'Recent changes').click()
  await expect(title(page, 'Recent changes')).toBeVisible()
  await page.goBack()
  await expect(station(page, 'Wannsee')).toBeChecked()

  await link(page, 'Timeline').click()
  await link(page, 'Recent changes').click()
  await link(page, 'Trips').click()
  await expect(station(page, 'Wannsee')).toBeChecked()
})

test('unfolds a long day, and keeps it so behind a page', async ({ page }) => {
  await createList(page, 'Countries of the world')
  await button(page, 'Sort A–Z').click()
  await tickFirst(page, 30)
  await link(page, 'Timeline').click()
  await expect(chips(page)).toHaveCount(12)
  await button(page, 'and 18 more').press('Enter')
  await expect(chips(page)).toHaveCount(30)
  await expect(chips(page).nth(12)).toBeFocused()

  const last = chips(page).last()
  // In the middle, so that the click doesn't scroll to get away from messages at the bottom.
  await last.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const { y } = (await last.boundingBox())!
  await last.getByRole('link').click()
  await expect(page.getByRole('checkbox', { name: 'Explored' })).toBeChecked()
  await link(page, 'Timeline').click()
  await expect(chips(page)).toHaveCount(30)
  await expect.poll(async () => (await last.boundingBox())?.y).toBeCloseTo(y, 0)
})

test('shows at once what someone else ticks', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  // The first tick was without a name.
  await station(alice, 'Alexanderplatz').uncheck()
  await station(alice, 'Alexanderplatz').check()
  await alice.getByRole('searchbox').fill('platz')
  await expect(station(alice, 'Uhlandstraße')).toBeHidden()
  await alice.evaluate(() => {
    const boxes = document.querySelectorAll<HTMLElement>('main label:not(.done) input')
    for (const box of [...boxes].slice(0, 19)) box.click()
  })
  await link(alice, 'Timeline').click()
  await expect(chips(alice)).toHaveCount(12)
  await expect(alice.getByText('by Alice', { exact: true })).toBeVisible()
  await button(alice, 'and 8 more').click()
  await expect(chips(alice)).toHaveCount(20)

  await station(bob, 'Uhlandstraße').check()
  await expect(chips(alice)).toHaveCount(21)
  await expect(chips(alice).filter({ hasText: 'Uhlandstraße' })).toBeVisible()
  // Within the same second, the order of both is that of the places.
  await expect(alice.getByText(/explored by (Alice and Bob|Bob and Alice)/)).toBeVisible()
  await station(bob, 'Uhlandstraße').uncheck()
  await expect(chips(alice)).toHaveCount(20)
  await expect(status(alice)).toContainText('Connected with Bob')
  await expect(message(alice)).toBeHidden()
})

test('invites to start while there is nothing to tell', async ({ page }) => {
  await createList(page, 'Berlin U-Bahn')
  await link(page, 'Timeline').click()
  await expect(page.getByText('Your story starts with the first place you tick.')).toBeVisible()
  await expect(months(page)).toHaveCount(0)
  await link(page, 'Go to the list').click()
  await station(page, 'Gleisdreieck').check()
  await station(page, 'Gleisdreieck').uncheck()
  await link(page, 'Timeline').click()
  await expect(page.getByText('Your story starts')).toBeVisible()
})

test('fits on small phones, also with a wrong clock', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await page.clock.setFixedTime('2026-12-12T10:00:00')
  await createList(page, 'Berlin S-Bahn', 'Countries of the world')
  await station(page, 'Ostkreuz').check()
  await openCountry(page, 'Laos')
  await addNote(page, 'Cuisine', 'x'.repeat(900))
  await page.clock.setFixedTime('2040-01-01T10:00:00')
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await page.clock.setFixedTime('2026-12-13T10:00:00')
  await page.reload()
  await link(page, 'Trips').click()
  await link(page, 'Timeline').click()

  await expect(months(page)).toHaveText(['December 2026', 'Date unclear'])
  await expect(chips(page)).toHaveText([/Ostkreuz$/, /^Laos$/])
  const width = () => page.evaluate(() => document.documentElement.scrollWidth)
  expect(await width()).toBe(320)
  // Cut off after a few lines.
  const { height } = (await page.getByText('xxx').boundingBox())!
  expect(height).toBeLessThan(150)
  await link(page, 'Recent changes').click()
  await expect(title(page, 'Recent changes')).toBeVisible()
  expect(await width()).toBe(320)
})
