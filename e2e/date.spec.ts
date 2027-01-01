import { expect, type Page } from '@playwright/test'
import { link, title } from './pages'
import { button, connectedPair, station, test } from './people'

const months = (page: Page) => page.getByRole('heading', { level: 2 })
const date = (page: Page) => page.getByRole('dialog').getByLabel('Date', { exact: true })
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const chip = (page: Page, name: string) => button(page, `${name}, change date`)
const rows = (page: Page) => page.getByRole('main').getByRole('listitem')

async function createList(page: Page, pack: string) {
  await page.goto('./#/lists')
  await button(page, 'New list').click()
  await page.getByLabel('Name', { exact: true }).fill('Trips')
  await page.getByRole('checkbox', { name: pack }).check()
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: /^0 of \d+ explored/ })).toBeVisible()
}

test('changes the date on the page of a country', async ({ page }) => {
  await page.clock.setFixedTime('2027-01-05T10:00:00')
  await createList(page, 'Countries of the world')
  await page.getByRole('searchbox').fill('Laos')
  await link(page, 'About Laos').click()
  const tick = page.getByRole('checkbox', { name: 'Explored' })
  await expect(tick).not.toBeChecked()
  await expect(button(page, 'Change date')).toBeHidden()
  await tick.check()
  await button(page, 'Change date').click()
  await expect(page.getByRole('dialog', { name: 'When did you explore Laos?' })).toBeVisible()
  await expect(date(page)).toHaveValue('2027-01-05')

  const problem = page.getByRole('alert')
  for (const wrong of ['2027-01-06', '1899-12-31']) {
    await date(page).fill(wrong)
    await button(page, 'Save').click()
    await expect(problem).toHaveText('Please choose a day between 1900 and today.')
  }
  await date(page).fill('')
  await button(page, 'Save').click()
  await expect(problem).toHaveText('Please enter a date.')
  await button(page, 'Cancel').click()
  await expect(page.getByText('5 Jan 2027', { exact: true })).toBeVisible()

  await button(page, 'Change date').click()
  await date(page).fill('2019-07-03')
  await button(page, 'Save').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(button(page, 'Change date')).toBeFocused()
  await expect(page.getByText('3 Jul 2019')).toBeVisible()
  await expect(tick).toBeChecked()
  await expect(toast(page, 'Changed the date of Laos')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(page.getByText('5 Jan 2027', { exact: true })).toBeVisible()

  await button(page, 'Change date').click()
  await date(page).fill('2019-07-03')
  await date(page).press('Enter')
  await expect(page.getByText('3 Jul 2019')).toBeVisible()
  await page.reload()
  await expect(page.getByText('3 Jul 2019')).toBeVisible()

  await link(page, 'Trips').click()
  await link(page, 'Timeline').click()
  await expect(months(page)).toHaveText(['July 2019'])
  // The list is younger than that.
  await expect(page.getByText('List started on')).toBeHidden()
  await link(page, 'Recent changes').click()
  await expect(months(page)).toHaveText(['5 Jan 2027'])
  await expect(rows(page)).toHaveText(
    /Laos\s*Date changed to 3 Jul 2019 · Countries of the world\s*10:00/,
  )
})

test('changes the date of a station in the timeline', async ({ page }) => {
  await page.clock.setFixedTime('2040-01-01T10:00:00')
  await createList(page, 'Berlin U-Bahn')
  await station(page, 'Wittenbergplatz').check()
  await page.clock.setFixedTime('2027-01-05T10:00:00')
  for (const name of ['Uhlandstraße', 'Gleisdreieck', 'Nollendorfplatz']) {
    await station(page, name).check()
  }
  await link(page, 'Timeline').click()
  await expect(months(page)).toHaveText(['January 2027', 'Date unclear'])

  // With the same time, they are sorted by name.
  await chip(page, 'Gleisdreieck').press('Enter')
  await date(page).fill('2019-07-03')
  await button(page, 'Save').click()
  await expect(months(page)).toHaveText(['January 2027', 'July 2019', 'Date unclear'])
  await expect(chip(page, 'Nollendorfplatz')).toBeFocused()
  await expect(toast(page, 'Changed the date of Gleisdreieck')).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  await chip(page, 'Wittenbergplatz').press('Enter')
  await expect(date(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(chip(page, 'Wittenbergplatz')).toBeFocused()
  await chip(page, 'Wittenbergplatz').click()
  await date(page).fill('2019-07-02')
  await button(page, 'Save').click()
  await expect(months(page)).toHaveText(['January 2027', 'July 2019'])
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([/^5/, /^3/, /^2/])
})

test('tells others about the new date, and never ticks again', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(alice, 'Timeline').click()
  await chip(alice, 'Alexanderplatz').click()
  await date(alice).fill('2019-07-03')
  await button(alice, 'Save').click()
  await expect(toast(bob, 'Alice changed the date of Alexanderplatz')).toBeVisible()
  await expect(bob.getByText('Explored 3 Jul 2019')).toBeVisible()

  await chip(alice, 'Alexanderplatz').click()
  await date(alice).fill('2018-07-03')
  await station(bob, 'Alexanderplatz').uncheck()
  await expect(alice.getByText('This place was unticked meanwhile')).toBeVisible()
  await expect(button(alice, 'Save')).toBeHidden()
  await button(alice, 'Close').click()
  await expect(alice.getByText('Your story starts')).toBeVisible()
  await expect(link(alice, 'Go to the list')).toBeFocused()
  await expect(station(bob, 'Alexanderplatz')).not.toBeChecked()
})

test('stays at the same position when a place moves up', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  await createList(page, 'Berlin U-Bahn')
  for (const day of ['2027-01-01', '2026-12-01', '2026-11-01']) {
    await page.clock.setFixedTime(`${day}T10:00:00`)
    await page.evaluate(() => {
      const boxes = document.querySelectorAll<HTMLElement>('main label:not(.done) input')
      for (const box of [...boxes].slice(0, 12)) box.click()
    })
  }
  await page.clock.setFixedTime('2027-01-05T10:00:00')
  await link(page, 'Timeline').click()
  const all = page.getByRole('button', { name: /, change date$/ })
  await expect(all).toHaveCount(36)
  await all.nth(20).evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const next = chip(page, (await all.nth(21).innerText()).trim())
  const { y } = (await next.boundingBox())!
  await all.nth(20).press('Enter')
  await date(page).fill('2027-01-04')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText(/^4/)
  await expect(next).toBeFocused()
  // Browsers scroll by whole pixels.
  expect(Math.abs((await next.boundingBox())!.y - y)).toBeLessThanOrEqual(1)
})

test('closes the dialog when leaving the timeline', async ({ page }) => {
  await createList(page, 'Berlin U-Bahn')
  await station(page, 'Uhlandstraße').check()
  await link(page, 'Timeline').click()
  await chip(page, 'Uhlandstraße').click()
  await expect(date(page)).toBeVisible()
  await page.goBack()
  await expect(station(page, 'Uhlandstraße')).toBeVisible()
  await link(page, 'Timeline').click()
  await expect(title(page, 'Timeline')).toBeVisible()
  await expect(date(page)).toBeHidden()
  await chip(page, 'Uhlandstraße').click()
  await expect(date(page)).toBeVisible()
})
