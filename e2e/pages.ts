import { expect, type Page } from '@playwright/test'
import { button, inviteToOpenList, join, status } from './people'

// For tests with the small pack in e2e/packs/test-pages.json.

export const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
export const title = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true })
/** What unfolds a group or region in the list. */
export const heading = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name},`) })
export const aboutRegion = (page: Page) => page.getByRole('button', { name: /^About this region/ })
/** What has the notes about an item or region under "Now". */
export const inFocus = (page: Page, name: string) =>
  page.locator('[data-subject]').filter({ has: button(page, name) })
export const newNote = (page: Page) => page.getByLabel('New note')

export async function createList(page: Page) {
  await page.goto('./#/lists')
  await button(page, 'New list').click()
  await page.getByLabel('Name', { exact: true }).fill('My list')
  await page.getByRole('checkbox', { name: 'Test pages' }).check()
  await button(page, 'Save').click()
  await unfold(page)
}

/** In the whole list, only what is in focus is unfolded at first. */
export async function unfold(page: Page) {
  await link(page, 'All').click()
  for (const name of ['World', 'Inner region', 'Outer region']) {
    const part = heading(page, name)
    await expect(part).toBeEnabled()
    if ((await part.getAttribute('aria-expanded')) === 'false') await part.click()
  }
  await expect(page.getByRole('checkbox', { name: 'West' })).toBeEnabled()
}

export async function addNote(page: Page, name: string, text: string) {
  await button(page, `Add note: ${name}`).click()
  await expect(newNote(page)).toBeFocused()
  await newNote(page).fill(text)
  await button(page, 'Save').click()
  await expect(newNote(page)).toBeHidden()
}

/** Alice and Bob on the same page of a connected list. */
export async function connectedPair(newPerson: () => Promise<Page>) {
  const [alice, bob] = [await newPerson(), await newPerson()]
  await createList(alice)
  await join(bob, await inviteToOpenList(alice, 'Alice'), 'Bob')
  await unfold(bob)
  await button(alice, 'Close').click()
  await link(alice, 'My list').click()
  await unfold(alice)
  for (const page of [alice, bob]) {
    await link(page, 'About West').click()
    await expect(status(page)).toContainText('Connected with')
  }
  return { alice, bob }
}
