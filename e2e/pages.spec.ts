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

const topic = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const notes = (page: Page, name: string) => topic(page, name).getByRole('listitem')
const edit = (page: Page) => page.getByRole('button', { name: /^Edit note/ })
const remove = (page: Page) => page.getByRole('button', { name: /^Delete note/ })
const editor = (page: Page) => page.getByLabel('Edit note', { exact: true })

test('adds, edits and deletes notes', async ({ page }) => {
  // The order follows from the time, which has no fractions of a second.
  await page.clock.setFixedTime('2027-02-03T12:00:00')
  await createList(page)
  await link(page, 'About West').click()
  await expect(title(page, 'West')).toBeVisible()
  await expect(page.getByText('Film, books, music')).toBeVisible()

  await addNote(page, 'Food & drink', 'First <b>soup</b>\n\nwith noodles')
  await expect(notes(page, 'Food & drink')).toHaveCount(1)
  await expect(notes(page, 'Food & drink')).toBeFocused()
  await expect(notes(page, 'Food & drink').locator('.text')).toHaveText(
    /^First <b>soup<\/b>\n\nwith noodles$/,
    { useInnerText: true },
  )
  await page.clock.setFixedTime('2027-02-03T12:00:01')
  await addNote(page, 'Food & drink', 'Second')
  await expect(notes(page, 'Food & drink')).toContainText(['Second', 'First'])
  await expect(notes(page, 'Culture')).toHaveCount(0)

  await edit(page).first().click()
  await expect(editor(page)).toBeFocused()
  await editor(page).fill(' ')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Please write something.')
  await editor(page).fill('x'.repeat(5001))
  await expect(page.getByText('1 character too long')).toBeVisible()
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toContainText('Please shorten the text')
  await editor(page).fill('Third')
  await button(page, 'Save').click()
  await expect(notes(page, 'Food & drink')).toContainText(['Third', 'First'])
  await edit(page).first().click()
  await editor(page).fill('Nothing')
  await button(page, 'Cancel').click()
  await expect(notes(page, 'Food & drink').first()).toBeFocused()
  await expect(notes(page, 'Food & drink')).toContainText(['Third', 'First'])

  await remove(page).first().click()
  await expect(notes(page, 'Food & drink')).toHaveCount(1)
  await expect(button(page, 'Add note: Food & drink')).toBeFocused()
  await button(page, 'Undo').click()
  await expect(notes(page, 'Food & drink')).toContainText(['Third', 'First'])

  await page.reload()
  await expect(notes(page, 'Food & drink')).toContainText(['Third', 'First'])
  await link(page, 'My list').click()
  await unfold(page)
  await expect(link(page, 'About West, 2 notes')).toBeVisible()
  await expect(link(page, 'About East')).toBeVisible()
})

test('makes only web addresses tappable', async ({ page }) => {
  await createList(page)
  await link(page, 'About West').click()
  await addNote(
    page,
    'Culture',
    'See https://a.example/wiki/Soup_(dish)?x=1. Not javascript:alert(1), <a href="//b.example">',
  )
  const links = notes(page, 'Culture').getByRole('link')
  await expect(links).toHaveText(['a.example'])
  await expect(links).toHaveAttribute('href', 'https://a.example/wiki/Soup_(dish)?x=1')
  await expect(links).toHaveAttribute('rel', 'noopener noreferrer')
})

test('has own topics as long as they have notes', async ({ page }) => {
  await page.clock.setFixedTime('2027-02-03T12:00:00')
  await createList(page)
  await link(page, 'About West').click()
  const addTopic = async (name: string, text: string) => {
    await button(page, 'Add topic').click()
    await expect(page.getByLabel('Topic')).toBeFocused()
    await page.getByLabel('First note').fill(text)
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toHaveText('Please enter a name for the topic.')
    await page.getByLabel('Topic').fill(name)
    await button(page, 'Save').click()
    await expect(page.getByLabel('Topic')).toBeHidden()
  }
  await addTopic('Música', 'Fado')
  // The first note decides how it is written.
  await page.clock.setFixedTime('2027-02-03T12:00:01')
  await addTopic('musica', 'Samba')
  await addTopic('CULTURE', 'Masks')
  await expect(notes(page, 'Música')).toHaveCount(2)
  await expect(notes(page, 'Culture')).toHaveCount(1)
  await addNote(page, 'Música', 'Forró')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Food & drink',
    'Culture',
    'Música',
  ])

  for (const count of [2, 1, 0]) {
    await topic(page, 'Música')
      .getByRole('button', { name: /^Delete/ })
      .first()
      .click()
    await expect(notes(page, 'Música')).toHaveCount(count)
  }
  await expect(topic(page, 'Música')).toBeHidden()
  await expect(button(page, 'Add topic')).toBeFocused()
  await button(page, 'Undo').click()
  await expect(notes(page, 'Música')).toHaveCount(1)
})

test('keeps text that is not saved yet', async ({ page }) => {
  await createList(page)
  await link(page, 'About West').click()
  await addNote(page, 'Culture', 'Saved')
  await edit(page).click()
  await editor(page).fill('Changed')
  await button(page, 'Add note: Food & drink').click()
  await newNote(page).fill('Half a th')
  await button(page, 'Add topic').click()
  await page.getByLabel('Topic').fill('Trains')

  const expectDrafts = async () => {
    await expect(newNote(page)).toHaveValue('Half a th')
    await expect(editor(page)).toHaveValue('Changed')
    await expect(page.getByLabel('Topic')).toHaveValue('Trains')
  }
  await page.reload()
  await expectDrafts()
  await expect(newNote(page)).not.toBeFocused()
  await link(page, 'My list').click()
  await unfold(page)
  await link(page, 'About East').click()
  await expect(newNote(page)).toBeHidden()
  await page.goBack()
  await link(page, 'About West, 1 note').click()
  await expectDrafts()

  await topic(page, 'Food & drink').getByRole('button', { name: 'Save' }).click()
  await topic(page, 'Culture').getByRole('button', { name: 'Cancel' }).click()
  await button(page, 'Cancel').click()
  await page.reload()
  await expect(notes(page, 'Food & drink')).toContainText('Half a th')
  await expect(notes(page, 'Culture')).toContainText('Saved')
  await expect(page.getByRole('textbox')).toHaveCount(0)
})

test('has notes about a region in the list', async ({ page }) => {
  await createList(page)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([/World/])
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([/Inner region/, /Outer region/])
  await page.getByRole('checkbox', { name: 'West' }).check()
  await expect(heading(page, 'Outer region')).toContainText('1 of 2')
  await expect(aboutRegion(page)).toHaveCount(2)
  await aboutRegion(page).last().click()
  await addNote(page, 'Culture', 'Regional')
  await expect(notes(page, 'Culture')).toBeFocused()
  await expect(heading(page, 'Outer region')).toHaveAccessibleName(/, 1 of 2 explored, 1 note$/)
  await expect(aboutRegion(page).last()).toHaveAccessibleName(/: Outer region, 1 note$/)

  // A page has only its own notes, and leads back to where someone was.
  await link(page, 'About East').click()
  await expect(title(page, 'East')).toBeVisible()
  await expect(notes(page, 'Culture')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await button(page, 'Undo').click()
  await expect(page.getByRole('checkbox', { name: 'Explored' })).not.toBeChecked()
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await link(page, 'My list').click()
  await expect(heading(page, 'Outer region')).toContainText('2 of 2')
  await expect(page.getByText('Regional')).toBeVisible()

  await aboutRegion(page).last().click()
  await expect(page.getByText('Regional')).toBeHidden()
  await aboutRegion(page).first().click()
  await expect(link(page, 'Wikipedia')).toHaveAttribute(
    'href',
    /Special:GoToLinkedPage\/enwiki\/Q1$/,
  )
  await expect(link(page, 'Wikivoyage')).toBeHidden()
})

test('unfolds a region again if something about it is not saved yet', async ({ page }) => {
  await createList(page)
  await aboutRegion(page).last().click()
  await button(page, 'Add note: Culture').click()
  await newNote(page).fill('Half a th')
  // It is also there when going away and back, or folding everything meanwhile.
  await link(page, 'About East').click()
  await link(page, 'My list').click()
  await expect(newNote(page)).toHaveValue('Half a th')
  await heading(page, 'World').click()
  await expect(newNote(page)).toBeHidden()
  await heading(page, 'World').click()
  await expect(newNote(page)).toHaveValue('Half a th')

  await page.reload()
  await expect(newNote(page)).toHaveValue('Half a th')
  await expect(newNote(page)).not.toBeFocused()
  await expect(heading(page, 'Inner region')).toHaveAttribute('aria-expanded', 'false')
  await button(page, 'Save').click()
  await expect(notes(page, 'Culture')).toContainText('Half a th')
  await page.reload()
  await expect(heading(page, 'World')).toHaveAttribute('aria-expanded', 'false')
})

test('leads to a region in the list, also from its old address', async ({ page }) => {
  await createList(page)
  await heading(page, 'Outer region').click()
  await link(page, 'About Middle').click()
  const address = page.url()
  await page.getByRole('searchbox').waitFor({ state: 'hidden' })
  await page.getByRole('banner').getByRole('link', { name: 'Inner region' }).click()
  await expect(aboutRegion(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(heading(page, 'Inner region')).toBeInViewport()
  await expect(heading(page, 'Inner region')).toBeFocused()
  await expect(page).toHaveURL(/\/test-pages\?view=all$/)
  await page.goBack()
  await expect(title(page, 'Middle')).toBeVisible()
  await link(page, 'My list').click()
  await expect(heading(page, 'Outer region')).toHaveAttribute('aria-expanded', 'false')

  // Neither a search nor another order is in the way, nor that everything there is explored.
  for (const name of ['East', 'West']) {
    await page.getByRole('searchbox').fill(name)
    await page.getByRole('checkbox', { name }).check()
  }
  await button(page, 'Hide explored').click()
  await button(page, 'Sort A–Z').click()
  await expect(page.getByText('Everything here is explored')).toBeHidden()
  await page.goto(address.replace('/middle', '/outer-region'))
  await expect(heading(page, 'Outer region')).toHaveAttribute('aria-expanded', 'true')
  await expect(aboutRegion(page).last()).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('searchbox')).toHaveValue('')
  await expect(page).toHaveURL(/\/test-pages\?view=all$/)
  await page.reload()
  await expect(heading(page, 'World')).toHaveAttribute('aria-expanded', 'false')

  // Also when the app starts with it.
  await page.goto('about:blank')
  await page.goto(address.replace('/middle', '/outer-region'))
  await expect(aboutRegion(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(heading(page, 'Inner region')).toHaveAttribute('aria-expanded', 'false')
})

test('leads from the map to a page and back', async ({ page }) => {
  await createList(page)
  await page.getByRole('searchbox').fill('middle')
  await link(page, 'Map').click()
  await expect(button(page, 'Zoom in')).toBeVisible()
  const panel = page.getByRole('region', { name: 'Middle', exact: true })
  await expect(async () => {
    await page.getByRole('region', { name: /^Map of/ }).tap()
    await expect(panel).toBeVisible({ timeout: 500 })
  }).toPass()
  await link(page, 'About Middle').click()
  await expect(title(page, 'Middle')).toBeVisible()
  await expect(panel).toBeHidden()
  await expect(link(page, 'Wikivoyage')).toHaveAttribute('href', /enwikivoyage\/Q3$/)
  await link(page, 'My list').click()
  await expect(panel).toBeVisible()
})

test('says so if there is no such page', async ({ page }) => {
  await createList(page)
  await link(page, 'About West').click()
  const address = page.url()
  for (const wrong of [
    address.replace('/west', '/nowhere'),
    address.replace('/test-pages/', '/test-areas/'),
  ]) {
    await page.goto(wrong)
    await expect(title(page, 'Nothing here')).toBeVisible()
    await expect(page.getByRole('main')).toContainText('no page at this address')
  }
})

test('shows notes of others at once, without disturbing an open form', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await button(bob, 'Add note: Culture').click()
  await newNote(bob).pressSequentially('From ')
  await addNote(alice, 'Culture', 'By Alice')
  await expect(notes(bob, 'Culture')).toContainText('By Alice')
  await expect(newNote(bob)).toBeFocused()
  await bob.keyboard.type('Bob')
  await button(bob, 'Save').click()
  await expect(notes(alice, 'Culture')).toHaveCount(2)
  await expect(notes(alice, 'Culture').filter({ hasText: 'From Bob' })).toContainText('by Bob')

  // Both edit the same note.
  const shared = notes(bob, 'Culture').filter({ hasText: 'By Alice' })
  await shared.getByRole('button', { name: /^Edit/ }).click()
  await editor(bob).fill('Bob’s version')
  await notes(alice, 'Culture')
    .filter({ hasText: 'By Alice' })
    .getByRole('button', { name: /^Edit/ })
    .click()
  await editor(alice).fill('Alice’s version')
  await button(alice, 'Save').click()
  await expect(bob.getByRole('status').filter({ hasText: 'Alice has changed' })).toContainText(
    'Alice’s version',
  )
  await expect(editor(bob)).toBeFocused()
  await expect(editor(bob)).toHaveValue('Bob’s version')
  await button(bob, 'Save').click()
  await expect(notes(alice, 'Culture').filter({ hasText: 'Bob’s version' })).toContainText(
    /by Alice · edited by Bob/,
  )

  // One edits what the other one deletes.
  await notes(bob, 'Culture')
    .filter({ hasText: 'From Bob' })
    .getByRole('button', { name: /^Edit/ })
    .click()
  await editor(bob).fill('Still here')
  await notes(alice, 'Culture')
    .filter({ hasText: 'From Bob' })
    .getByRole('button', { name: /^Delete/ })
    .click()
  await expect(notes(alice, 'Culture')).toHaveCount(1)
  await expect(bob.getByText('Someone has deleted this note')).toBeVisible()
  await expect(editor(bob)).toBeFocused()
  await bob.reload()
  await expect(editor(bob)).toHaveValue('Still here')
  await expect(status(bob)).toContainText('Connected with')
  await button(bob, 'Save').click()
  await expect(notes(alice, 'Culture').filter({ hasText: 'Still here' })).toBeVisible()
  await expect(notes(alice, 'Culture')).toHaveCount(2)
  // What came back must not be undone by accident.
  await expect(button(alice, 'Undo')).toBeHidden()
})

test('imports a file that adds only notes, and prefers files to long links', async ({
  page: alice,
  browser,
}) => {
  const saveFile = async (page: Page) => {
    await openShareDialog(page)
    await page.getByText('Send a copy instead').click()
    const download = page.waitForEvent('download')
    await button(page, 'Save file').click()
    const text = await readFile(await (await download).path())
    const isLong = await page.getByText('too long for a link').isVisible()
    await button(page, 'Close').click()
    return { file: { name: 'list.txt', mimeType: 'text/plain', buffer: text }, isLong }
  }
  const choose = async (page: Page, { file }: Awaited<ReturnType<typeof saveFile>>) => {
    await page.goto('./#/join')
    await page.getByLabel('Choose file').setInputFiles(file)
  }
  await createList(alice)
  await link(alice, 'About West').click()
  await addNote(alice, 'Culture', 'Hello')
  await link(alice, 'My list').click()
  const first = await saveFile(alice)
  expect(first.isLong).toBe(false)

  const bob = await (await browser.newContext()).newPage()
  await choose(bob, first)
  await expect(bob.getByText('0 of 4 explored, 1 note')).toBeVisible()
  await button(bob, 'Join list').click()
  await unfold(bob)
  await link(bob, 'About West, 1 note').click()
  // Text that can't be compressed well.
  const long = Array.from({ length: 2500 }, (_, i) => ((i * 7919) % 46_649).toString(36)).join(' ')
  await addNote(bob, 'Culture', long.slice(0, 4900))
  await link(bob, 'My list').click()
  const second = await saveFile(bob)
  expect(second.isLong).toBe(true)

  await choose(alice, second)
  await expect(alice.getByRole('main').getByRole('listitem')).toHaveText(['Adds 1 note'])
  await button(alice, 'Merge').click()
  await unfold(alice)
  await expect(link(alice, 'About West, 2 notes')).toBeVisible()
  await choose(alice, first)
  await expect(alice.getByText('changes that are missing in what you got')).toBeVisible()
  await bob.context().close()
})
