import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import {
  aboutRegion,
  addNote,
  connectedPair,
  createList,
  heading,
  link,
  newNote,
  title,
  unfold,
} from './pages'
import { button, openShareDialog, status, test } from './people'

// Runs on an own build with the small packs in e2e/packs/, see playwright.config.ts.

const now = (page: Page) => page.locator('[data-subject]').getByRole('link', { name: /^About/ })
const start = (page: Page) => button(page, 'Set as current focus')
const stop = (page: Page) => button(page, 'End focus')
const undo = (page: Page) => button(page, 'Undo')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const rows = (page: Page) => page.getByRole('main').getByRole('listitem')

test('shows what is in focus, apart from ticks', async ({ page }) => {
  await page.clock.install({ time: '2027-02-03T12:00:00' })
  await createList(page)
  await link(page, 'About West').click()
  await addNote(page, 'Culture', 'Hello')
  await start(page).click()
  await expect(page.getByText('Since 3 Feb 2027')).toBeVisible()
  await expect(stop(page)).toBeFocused()
  await expect(toast(page, 'Set the focus on West')).toBeVisible()

  // Each of these is independent of the others.
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await expect(stop(page)).toBeVisible()
  await stop(page).click()
  await expect(page.getByRole('checkbox', { name: 'Explored' })).toBeChecked()
  await expect(start(page)).toBeVisible()
  await undo(page).click()
  await expect(page.getByText('Since 3 Feb 2027')).toBeVisible()
  await expect(undo(page)).toBeHidden()

  await link(page, 'Outer region').click()
  await expect(link(page, 'About West, current focus, 1 note')).toBeVisible()
  await expect(link(page, 'About East')).toBeVisible()
  await start(page).click()
  await expect(stop(page)).toBeFocused()
  await link(page, 'About Middle').click()
  await start(page).click()

  await link(page, 'My list').click()
  // West, Middle and the heading of the region.
  await expect(page.getByRole('main').getByText('Now', { exact: true })).toHaveCount(3)
  await link(page, 'Now').click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Outer region', 'Middle'])
  await expect(page.getByRole('heading', { level: 3 })).toContainText(['West'])
})

test('unfolds what is in focus at first', async ({ page }) => {
  await createList(page)
  await link(page, 'About West').click()
  await start(page).click()
  await link(page, 'My list').click()
  await page.reload()
  await expect(link(page, 'All')).toHaveAttribute('aria-current', 'true')
  await expect(link(page, 'About West, current focus')).toBeVisible()
  await expect(heading(page, 'World')).toHaveAttribute('aria-expanded', 'true')
  await expect(heading(page, 'Outer region')).toHaveAttribute('aria-expanded', 'true')
  await expect(heading(page, 'Inner region')).toHaveAttribute('aria-expanded', 'false')
  await expect(aboutRegion(page)).toHaveAttribute('aria-expanded', 'false')
})

test('tells what others focus on and write, and lists it', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(alice, 'My list').click()
  await start(bob).click()
  await expect(toast(alice, 'Bob set the focus on West')).toBeVisible()
  await expect(link(alice, 'About West, current focus')).toBeVisible()
  await button(alice, 'Open').click()
  await expect(title(alice, 'West')).toBeVisible()
  await expect(toast(alice, 'Bob set the focus')).toBeHidden()
  await expect(alice.getByText(/Since .* by Bob/)).toBeVisible()

  // No message about what has just appeared in view, or about own changes.
  await addNote(bob, 'Food & drink', 'Soup')
  await expect(alice.getByText('Soup')).toBeInViewport()
  await expect(toast(alice, 'added a note')).toBeHidden()
  await expect(toast(bob, 'added a note')).toBeHidden()
  await expect(toast(bob, 'set the focus')).toBeHidden()

  await link(alice, 'My list').click()
  await bob.getByRole('button', { name: /^Edit note/ }).click()
  await bob.getByLabel('Edit note', { exact: true }).fill('Soup with <b>noodles</b>')
  await button(bob, 'Save').click()
  await expect(toast(alice, 'Bob edited a note about West')).toBeVisible()
  await addNote(bob, 'Culture', 'Film')
  await link(bob, 'Outer region').click()
  await start(bob).click()
  await expect(toast(bob, 'Set the focus on Outer region')).toBeVisible()
  await expect(toast(alice, '3 changes from Bob')).toBeVisible()
  await bob.getByRole('checkbox', { name: 'East' }).check()
  await expect(toast(alice, '4 changes from Bob')).toBeVisible()
  await button(alice, 'See changes').click()

  await expect(alice.getByRole('heading', { name: 'Recent changes' })).toBeVisible()
  await expect(rows(alice)).toHaveCount(5)
  await expect(rows(alice).filter({ hasText: 'noodles' })).toHaveText(
    /West\s*Soup with <b>noodles<\/b>\s*Note in Food & drink, edited by Bob · Test pages\s*\d\d:\d\d/,
  )
  for (const text of [
    /East\s*Explored by Bob/,
    /Outer region\s*Focus set by Bob/,
    /West\s*Focus set by Bob/,
    /West\s*Film\s*Note in Culture by Bob/,
  ]) {
    await expect(rows(alice).filter({ hasText: text })).toHaveCount(1)
  }
  await rows(alice).filter({ hasText: 'noodles' }).click()
  await expect(title(alice, 'West')).toBeVisible()
  await link(alice, 'Recent changes').click()
  await expect(rows(alice)).toHaveCount(5)
  await rows(alice).filter({ hasText: 'Outer region' }).click()
  await expect(stop(alice)).toBeVisible()
  await expect(heading(alice, 'Outer region')).toBeInViewport()
  await expect(status(alice)).toContainText('Connected with Bob')

  // The message about a region leads to the list as well.
  await aboutRegion(alice).last().click()
  await link(alice, 'About East').click()
  await addNote(bob, 'Culture', 'Everywhere')
  await expect(toast(alice, 'Bob added a note about Outer region')).toBeVisible()
  await button(alice, 'Open').click()
  await expect(alice.getByText('Everywhere')).toBeInViewport()
  await alice.goBack()
  await expect(title(alice, 'East')).toBeVisible()
})

test('announces a note below what is in view', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await addNote(alice, 'Food & drink', 'A long story\n'.repeat(80))
  await expect(bob.getByText('A long story')).toBeVisible()
  await addNote(alice, 'Culture', 'The end')
  await expect(toast(bob, 'Alice added a note about West')).toBeVisible()
  await button(bob, 'See changes').click()
  await expect(rows(bob)).toHaveCount(2)
})

test('leads from the timeline back to where someone came from', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(alice, 'My list').click()
  await link(alice, 'Timeline').click()
  await link(alice, 'My list').click()
  await link(alice, 'About East').click()
  await addNote(bob, 'Culture', 'Film')
  await bob.getByRole('checkbox', { name: 'Explored' }).check()
  await link(bob, 'My list').click()
  await bob.getByRole('checkbox', { name: 'Middle' }).check()
  await expect(toast(alice, '3 changes from Bob')).toBeVisible()
  await button(alice, 'See changes').click()
  await link(alice, 'Timeline').click()
  await expect(title(alice, 'Timeline')).toBeVisible()
  await link(alice, 'East').click()
  await expect(title(alice, 'East')).toBeVisible()
})

test('messages wait while undo is offered, and own writing goes on', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(bob, 'My list').click()
  await bob.getByRole('checkbox', { name: 'East' }).check()
  await start(alice).click()
  await expect(link(bob, 'About West, current focus')).toBeVisible()
  await expect(toast(bob, 'Alice set the focus')).toBeHidden()
  await undo(bob).click()
  await expect(toast(bob, 'Alice set the focus on West')).toBeVisible()
  // Undone by the other person.
  await undo(alice).click()
  await expect(toast(bob, 'Alice set the focus')).toBeHidden({ timeout: 3000 })
  await expect(link(bob, 'About West')).toBeVisible()
  await button(alice, 'Add note: Culture').click()
  await newNote(alice).fill('Half a th')
  await bob.getByRole('checkbox', { name: 'East' }).check()
  await expect(toast(alice, 'Bob explored East')).toBeVisible()
  await expect(newNote(alice)).toHaveValue('Half a th')
  await expect(newNote(alice)).toBeFocused()
})

test('imports a file that only changes the focus', async ({ page, browser }) => {
  const saveFile = async () => {
    await openShareDialog(page)
    await page.getByText('Send a copy instead').click()
    const download = page.waitForEvent('download')
    await button(page, 'Save file').click()
    const buffer = await readFile(await (await download).path())
    await button(page, 'Close').click()
    await link(page, 'My list').click()
    return { name: 'list.txt', mimeType: 'text/plain', buffer }
  }
  await createList(page)
  const before = await saveFile()
  await unfold(page)
  await link(page, 'About West').click()
  await start(page).click()
  await link(page, 'My list').click()
  const after = await saveFile()

  const context = await browser.newContext()
  const other = await context.newPage()
  const choose = async (file: typeof before) => {
    await other.goto('./#/join')
    await other.getByLabel('Choose file').setInputFiles(file)
  }
  await choose(before)
  await button(other, 'Join list').click()
  await unfold(other)
  await expect(link(other, 'About West')).toBeVisible()
  await choose(after)
  await expect(rows(other)).toHaveText(['Changes the current focus'])
  await button(other, 'Merge').click()
  await expect(link(other, 'Now')).toHaveAttribute('aria-current', 'true')
  await expect(now(other)).toHaveAccessibleName('About West')
  await choose(before)
  await expect(other.getByText('changes that are missing in what you got')).toBeVisible()
  await context.close()
})
