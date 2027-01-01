import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { button, inviteToOpenList, join, openShareDialog, status, test } from './people'

// Runs on an own build with the small packs in e2e/packs/, see playwright.config.ts.

const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const title = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true })
const topic = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const notes = (page: Page, name: string) => topic(page, name).getByRole('listitem')
const edit = (page: Page) => page.getByRole('button', { name: /^Edit note/ })
const remove = (page: Page) => page.getByRole('button', { name: /^Delete note/ })
const newNote = (page: Page) => page.getByLabel('New note')
const editor = (page: Page) => page.getByLabel('Edit note', { exact: true })

async function createList(page: Page) {
  await page.goto('./#/lists')
  await button(page, 'New list').click()
  await page.getByLabel('Name', { exact: true }).fill('My list')
  await page.getByRole('checkbox', { name: 'Test pages' }).check()
  await button(page, 'Save').click()
  await expect(page.getByRole('checkbox', { name: 'West' })).toBeEnabled()
}

async function addNote(page: Page, name: string, text: string) {
  await button(page, `Add note: ${name}`).click()
  await expect(newNote(page)).toBeFocused()
  await newNote(page).fill(text)
  await button(page, 'Save').click()
  await expect(newNote(page)).toBeHidden()
}

/** Alice and Bob on the same page of a connected list. */
async function connectedPair(newPerson: () => Promise<Page>) {
  const [alice, bob] = [await newPerson(), await newPerson()]
  await createList(alice)
  await join(bob, await inviteToOpenList(alice, 'Alice'), 'Bob')
  await button(alice, 'Close').click()
  await link(alice, 'My list').click()
  for (const page of [alice, bob]) {
    await link(page, 'About West').click()
    await expect(status(page)).toContainText('Connected with')
  }
  return { alice, bob }
}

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

test('leads through regions, and back to the same place', async ({ page }) => {
  await createList(page)
  await expect(link(page, 'About Inner region')).toBeHidden()
  await page.getByRole('button', { name: /^World/ }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([/Inner region/, /Outer region/])
  await page.getByRole('checkbox', { name: 'West' }).check()
  await expect(link(page, 'About Outer region')).toContainText('1 of 2')
  await link(page, 'About Outer region').click()

  await expect(title(page, 'Outer region')).toBeVisible()
  await expect(page.getByText('1 of 2 explored')).toBeVisible()
  await addNote(page, 'Culture', 'Regional')
  await expect(page.getByRole('checkbox')).toHaveCount(2)
  await expect(page.getByRole('checkbox', { name: 'West' })).toBeChecked()
  await link(page, 'About East').click()
  await expect(title(page, 'East')).toBeVisible()
  await expect(notes(page, 'Culture')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Explored' }).check()
  await button(page, 'Undo').click()
  await expect(page.getByRole('checkbox', { name: 'Explored' })).not.toBeChecked()
  await page.getByRole('checkbox', { name: 'Explored' }).check()

  // The link names where it leads: first to the region, then to the list as it was.
  await page.getByRole('banner').getByRole('link', { name: 'Outer region' }).first().click()
  await expect(page.getByText('2 of 2 explored')).toBeVisible()
  await link(page, 'My list').click()
  await expect(link(page, 'About Outer region, 1 note')).toContainText('2 of 2')

  await page.getByRole('searchbox').fill('inner')
  await expect(page.getByText('Nothing matches')).toBeHidden()
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0)
  await link(page, 'About Inner region').click()
  await expect(link(page, 'Wikipedia')).toHaveAttribute(
    'href',
    /Special:GoToLinkedPage\/enwiki\/Q1$/,
  )
  await expect(link(page, 'Wikivoyage')).toBeHidden()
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
  await expect(link(alice, 'About West, 2 notes')).toBeVisible()
  await choose(alice, first)
  await expect(alice.getByText('changes that are missing in what you got')).toBeVisible()
  await bob.context().close()
})
