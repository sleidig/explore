import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { addNote, connectedPair, createList, link, newNote, title } from './pages'
import { button, openShareDialog, status, test } from './people'

// Runs on an own build with the small packs in e2e/packs/, see playwright.config.ts.

const section = (page: Page) => page.getByRole('region', { name: 'Exploring now' })
const start = (page: Page) => button(page, 'Start exploring')
const stop = (page: Page) => button(page, 'Stop exploring')
const undo = (page: Page) => button(page, 'Undo')
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })
const rows = (page: Page) => page.getByRole('main').getByRole('listitem')

test('shows what is being explored now, apart from ticks', async ({ page }) => {
  await page.clock.install({ time: '2027-02-03T12:00:00' })
  await createList(page)
  await expect(section(page)).toBeHidden()
  await link(page, 'About West').click()
  await addNote(page, 'Culture', 'Hello')
  await start(page).click()
  await expect(page.getByText('Since 3 Feb 2027')).toBeVisible()
  await expect(stop(page)).toBeFocused()
  await expect(toast(page, 'Started exploring West')).toBeVisible()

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
  await expect(link(page, 'About West, exploring now, 1 note')).toBeVisible()
  await expect(link(page, 'About East')).toBeVisible()
  await start(page).click()
  await link(page, 'West').click()
  await link(page, 'My list').click()
  await link(page, 'About Middle').click()
  await start(page).click()

  await link(page, 'My list').click()
  await expect(section(page).getByRole('link')).toHaveText([
    /^Outer region/,
    /^West\s*1/,
    /^Middle/,
  ])
  const list = section(page).getByRole('listitem')
  await expect(list.filter({ hasText: 'Outer region' }).getByRole('listitem')).toHaveText([/West/])
  await expect(page.getByRole('main').getByText('Now', { exact: true })).toHaveCount(2)
  await link(page, 'Map').click()
  await expect(section(page)).toBeHidden()
  await link(page, 'List').click()

  await section(page)
    .getByRole('link', { name: /West, 1 note/ })
    .click()
  await stop(page).click()
  await link(page, 'My list').click()
  await expect(section(page).getByRole('link')).toHaveText([/^Outer region/, /^Middle/])
})

test('tells what others explore and write, and lists it', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(alice, 'My list').click()
  await start(bob).click()
  await expect(toast(alice, 'Bob is exploring West now')).toBeVisible()
  await expect(section(alice).getByRole('link', { name: 'About West' })).toBeVisible()
  await button(alice, 'Open').click()
  await expect(title(alice, 'West')).toBeVisible()
  await expect(toast(alice, 'Bob is exploring')).toBeHidden()
  await expect(alice.getByText(/Since .* by Bob/)).toBeVisible()

  // No message about what has just appeared in view, or about own changes.
  await addNote(bob, 'Food & drink', 'Soup')
  await expect(alice.getByText('Soup')).toBeInViewport()
  await expect(toast(alice, 'added a note')).toBeHidden()
  await expect(toast(bob, 'added a note')).toBeHidden()
  await expect(toast(bob, 'is exploring')).toBeHidden()

  await link(alice, 'My list').click()
  await bob.getByRole('button', { name: /^Edit note/ }).click()
  await bob.getByLabel('Edit note', { exact: true }).fill('Soup with <b>noodles</b>')
  await button(bob, 'Save').click()
  await expect(toast(alice, 'Bob edited a note about West')).toBeVisible()
  await addNote(bob, 'Culture', 'Film')
  await link(bob, 'Outer region').click()
  await start(bob).click()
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
    /Outer region\s*Exploring started by Bob/,
    /West\s*Exploring started by Bob/,
    /West\s*Film\s*Note in Culture by Bob/,
  ]) {
    await expect(rows(alice).filter({ hasText: text })).toHaveCount(1)
  }
  await rows(alice).filter({ hasText: 'noodles' }).click()
  await expect(title(alice, 'West')).toBeVisible()
  await link(alice, 'Recent changes').click()
  await expect(rows(alice)).toHaveCount(5)
  await link(alice, 'My list').click()
  await expect(section(alice).getByRole('link')).toHaveCount(2)
  await expect(status(alice)).toContainText('Connected with Bob')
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

test('messages wait while undo is offered, and own writing goes on', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await link(bob, 'My list').click()
  await bob.getByRole('checkbox', { name: 'East' }).check()
  await start(alice).click()
  await expect(section(bob)).toBeVisible()
  await expect(toast(bob, 'Alice is exploring')).toBeHidden()
  await undo(bob).click()
  await expect(toast(bob, 'Alice is exploring West now')).toBeVisible()
  // Undone by the other person.
  await undo(alice).click()
  await expect(toast(bob, 'Alice is exploring')).toBeHidden({ timeout: 3000 })
  await expect(section(bob)).toBeHidden()
  await button(alice, 'Add note: Culture').click()
  await newNote(alice).fill('Half a th')
  await bob.getByRole('checkbox', { name: 'East' }).check()
  await expect(toast(alice, 'Bob explored East')).toBeVisible()
  await expect(newNote(alice)).toHaveValue('Half a th')
  await expect(newNote(alice)).toBeFocused()
})

test('imports a file that only changes what is being explored', async ({ page, browser }) => {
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
  await expect(link(other, 'About West')).toBeVisible()
  await choose(after)
  await expect(rows(other)).toHaveText(['Changes what you are exploring now'])
  await button(other, 'Merge').click()
  await expect(section(other).getByRole('link')).toHaveText([/^West/])
  await choose(before)
  await expect(other.getByText('changes that are missing in what you got')).toBeVisible()
  await context.close()
})
