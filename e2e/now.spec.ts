import { expect, type Page } from '@playwright/test'
import {
  aboutRegion,
  addNote,
  connectedPair,
  createList,
  heading,
  inFocus,
  link,
  newNote,
  title,
  unfold,
} from './pages'
import { button, test } from './people'

// Runs on an own build with the small packs in e2e/packs/, see playwright.config.ts.

const undo = (page: Page) => button(page, 'Undo')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const expectView = (page: Page, name: string) =>
  expect(link(page, name)).toHaveAttribute('aria-current', 'true')
const fold = (page: Page, name: string) => inFocus(page, name).getByRole('button', { name }).first()
const notes = (page: Page, name: string) => inFocus(page, name).getByRole('listitem')

/** Starts in the whole list and ends in "Now". The last one is the latest. */
async function setFocus(page: Page, ...names: string[]) {
  for (const name of names) {
    await link(page, 'All').click()
    await page.getByRole('link', { name: new RegExp(`^About ${name}`) }).click()
    await button(page, 'Set as current focus').click()
    await link(page, 'My list').click()
  }
  await link(page, 'Now').click()
}

/** As if the app was started again. */
async function reopen(page: Page) {
  await page.goto('about:blank')
  await page.goto('./')
}

test('explains what a focus is, and leads to the list', async ({ page }) => {
  await createList(page)
  await expectView(page, 'All')
  await link(page, 'Now').click()
  await expect(page.getByRole('heading', { name: 'Nothing is in focus' })).toBeVisible()
  await page.reload()
  await expectView(page, 'Now')
  await link(page, 'Choose in “All”').click()
  await expect(heading(page, 'World')).toBeVisible()
  await page.goBack()
  await expectView(page, 'Now')

  await reopen(page)
  await expectView(page, 'All')
  await expect(page).toHaveURL(/\?view=all$/)
})

test('opens with what is in focus, where a note takes one tap', async ({ page }) => {
  await createList(page)
  await setFocus(page, 'West')
  await reopen(page)
  await expectView(page, 'Now')
  await expect(heading(page, 'World')).toBeHidden()
  await addNote(page, 'Culture, West', 'Hello')
  await expect(notes(page, 'West')).toBeFocused()
  await expect(notes(page, 'West')).toContainText('Hello')
  await page.getByRole('checkbox', { name: 'Explored: West' }).check()
  await undo(page).click()
  await expect(page.getByRole('checkbox', { name: 'Explored: West' })).not.toBeChecked()

  // The choice stays in the address.
  await link(page, 'About West, 1 note').click()
  await expect(title(page, 'West')).toBeVisible()
  await expect(page.getByText('Hello')).toBeVisible()
  await link(page, 'My list').click()
  await expectView(page, 'Now')
  await link(page, 'All').click()
  await page.reload()
  await expectView(page, 'All')
  await link(page, 'Map').click()
  await expect(button(page, 'Zoom in')).toBeVisible()
  await link(page, 'Now').click()
  await expect(button(page, 'Zoom in')).toBeHidden()
  await expect(notes(page, 'West')).toContainText('Hello')
  await page.goBack()
  await expect(button(page, 'Zoom in')).toBeVisible()
})

test('opens the part of the list in which something is in focus', async ({ page }) => {
  await createList(page)
  await link(page, 'All lists').click()
  await button(page, 'Edit My list').click()
  await page.getByRole('checkbox', { name: 'Test areas' }).check()
  await button(page, 'Save').click()
  await link(page, 'My list').click()
  await expect(link(page, 'Test areas')).toHaveAttribute('aria-current', 'page')
  await expect(link(page, 'Now')).toHaveCount(0)

  await link(page, 'Test pages').click()
  await unfold(page)
  await setFocus(page, 'West')
  await reopen(page)
  await expect(link(page, 'Test pages')).toHaveAttribute('aria-current', 'page')
  await expectView(page, 'Now')
  await link(page, 'Test areas').click()
  await expectView(page, 'List')
  await link(page, 'Test pages').click()
  await expectView(page, 'Now')
})

test('has the same unsaved text as the page', async ({ page }) => {
  await createList(page)
  await setFocus(page, 'West')
  await button(page, 'Add note: Culture, West').click()
  await expect(newNote(page)).toBeFocused()
  await newNote(page).fill('Half a th')
  await page.reload()
  await expect(newNote(page)).toHaveValue('Half a th')
  await expect(newNote(page)).not.toBeFocused()

  await link(page, 'About West').click()
  await expect(newNote(page)).toHaveValue('Half a th')
  await newNote(page).fill('Half a thought')
  await link(page, 'My list').click()
  await expect(newNote(page)).toHaveValue('Half a thought')
  await link(page, 'About West').click()
  await button(page, 'Save').click()
  await link(page, 'My list').click()
  await expect(newNote(page)).toHaveCount(0)
  await expect(notes(page, 'West')).toHaveCount(1)
})

test('shows the latest notes, and the others on demand', async ({ page }) => {
  await page.clock.install({ time: '2027-02-03T12:00:00' })
  await createList(page)
  await setFocus(page, 'West')
  for (const text of ['One', 'Two', 'Three']) {
    await addNote(page, 'Culture, West', text)
    await page.clock.fastForward(2000)
  }
  await expect(notes(page, 'West')).toContainText(['Three', 'Two'])
  await expect(notes(page, 'West')).toHaveCount(2)
  await button(page, 'Show all 3 notes').click()
  await expect(notes(page, 'West')).toContainText(['Three', 'Two', 'One'])
  await expect(button(page, 'Show less')).toBeFocused()
  await button(page, 'Show less').click()
  await expect(notes(page, 'West')).toHaveCount(2)

  await addNote(page, 'Food & drink, West', 'A long story\n'.repeat(40))
  const long = page.getByText('A long story')
  expect((await long.boundingBox())!.height).toBeLessThan(160)
  await button(page, 'Show more').click()
  expect((await long.boundingBox())!.height).toBeGreaterThan(900)
})

test('has places below their region, and folds them', async ({ page }) => {
  await createList(page)
  // The order follows from the time, which has no fractions of a second.
  for (const [second, name] of ['West', 'Middle', 'East', 'Tiny'].entries()) {
    await page.clock.setFixedTime(`2027-02-03T12:00:0${second}`)
    await setFocus(page, name)
  }
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Tiny',
    'East',
    'Middle',
    'West',
  ])
  await link(page, 'About Middle').click()
  await link(page, 'Inner region').click()
  await button(page, 'Set as current focus').click()
  await reopen(page)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Inner region', 'East', 'West'])
  await expect(page.getByRole('heading', { level: 3 }).getByRole('button')).toHaveText([
    'Tiny',
    'Middle',
  ])
  for (const [name, open] of [
    ['Inner region', true],
    ['Tiny', true],
    ['Middle', true],
    ['East', false],
    ['West', false],
  ] as const) {
    await expect(fold(page, name)).toHaveAttribute('aria-expanded', String(open))
  }
  await fold(page, 'Tiny').press('Enter')
  await expect(fold(page, 'Tiny')).toBeFocused()
  await expect(button(page, 'Add note: Culture, Tiny')).toBeHidden()
  await fold(page, 'East').click()
  await expect(button(page, 'Add note: Culture, East')).toBeVisible()

  // A region leads to its place in the whole list. Everything is as before when coming back.
  await link(page, 'About Inner region').click()
  await expectView(page, 'All')
  await expect(aboutRegion(page).first()).toHaveAttribute('aria-expanded', 'true')
  await expect(heading(page, 'Inner region')).toBeFocused()
  await page.goBack()
  await expectView(page, 'Now')
  await expect(fold(page, 'Tiny')).toHaveAttribute('aria-expanded', 'false')
  await expect(fold(page, 'East')).toHaveAttribute('aria-expanded', 'true')
})

test('ends a focus, which can be undone', async ({ page }) => {
  await createList(page)
  await setFocus(page, 'West', 'East')
  await addNote(page, 'Culture, West', 'Hello')
  await button(page, 'End focus: East').click()
  await expect(toast(page, 'Ended the focus on East')).toBeVisible()
  await expect(inFocus(page, 'East')).toHaveCount(0)
  await expect(fold(page, 'West')).toBeFocused()
  await button(page, 'End focus: West').click()
  await expect(toast(page, 'Ended the focus on West. Its notes stay.')).toBeVisible()
  await expectView(page, 'Now')
  await expect(link(page, 'Choose in “All”')).toBeFocused()
  await undo(page).click()
  await expect(notes(page, 'West')).toContainText('Hello')
  await expect(page.getByText('Nothing is in focus')).toBeHidden()
})

test('takes in what others do, without moving away', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await button(bob, 'Set as current focus').click()
  await expect(toast(alice, 'Bob set the focus on West')).toBeVisible()
  await link(alice, 'My list').click()
  await expectView(alice, 'All')
  await link(alice, 'Now').click()

  await addNote(bob, 'Culture', 'From Bob')
  await expect(notes(alice, 'West').filter({ hasText: 'From Bob' })).toBeInViewport()
  await expect(toast(alice, 'added a note')).toBeHidden()

  // Ended while Alice writes: nothing disappears until she leaves.
  await button(alice, 'Add note: Food & drink, West').click()
  await newNote(alice).pressSequentially('Half a ')
  await button(bob, 'End focus').click()
  await expect(alice.getByText('Bob has ended this focus')).toBeVisible()
  await expect(newNote(alice)).toBeFocused()
  await alice.keyboard.type('thought')
  await button(alice, 'Save').click()
  await expect(bob.getByText('Half a thought')).toBeVisible()
  await expectView(alice, 'Now')
  await link(alice, 'All').click()
  await link(alice, 'Now').click()
  await expect(alice.getByText('Nothing is in focus')).toBeVisible()

  // The first one is open, and others don't push it down.
  await button(bob, 'Set as current focus').click()
  await expect(button(alice, 'Add note: Culture, West')).toBeVisible()
  await link(bob, 'Outer region').click()
  await button(bob, 'Set as current focus').click()
  await expect(fold(alice, 'Outer region')).toHaveAttribute('aria-expanded', 'false')
  await expect(button(alice, 'Add note: Culture, West')).toBeVisible()
  await expectView(alice, 'Now')
})
