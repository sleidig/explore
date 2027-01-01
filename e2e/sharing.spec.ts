import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

const station = (page: Page, name: string) => page.getByRole('checkbox', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const explored = (page: Page) => page.getByRole('main').locator('label.done')

/** Another person: nothing is shared with the other pages. */
async function newPerson(browser: Browser) {
  const context = await browser.newContext()
  return context.newPage()
}

/** Opens the app like a new visitor, showing a pack without any setup. */
async function start(page: Page) {
  await page.goto('./')
  await openPack(page)
}

async function openPack(page: Page) {
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
  await expect(station(page, 'Alexanderplatz')).toBeEnabled()
}

async function openShareDialog(page: Page, list = 'My list') {
  await page.getByRole('link', { name: 'All lists' }).click()
  await button(page, `Share ${list}`).click()
  await dialog(page).getByText('Send a copy instead').click()
  await expect(dialog(page)).toContainText('Anyone with this file or link can see and join')
}

async function saveFile(page: Page): Promise<string> {
  const download = page.waitForEvent('download')
  await button(page, 'Save file').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^explore-[a-z-]+-\d{4}-\d\d-\d\d\.txt$/)
  return file.path()
}

/** Copies the link. Browsers under test can't all read the clipboard, so record what is written. */
async function copyLink(page: Page, trigger: Locator): Promise<string> {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (document.title = text)
  })
  await trigger.click()
  await expect(page).toHaveTitle(/#\/join\?/)
  return page.title()
}

async function openImport(page: Page) {
  await page.goto('./#/lists')
  await page.getByRole('link', { name: 'Import or join a list' }).click()
}

async function chooseFile(page: Page, file: string) {
  await openImport(page)
  await page.getByLabel('Choose file').setInputFiles(file)
}

async function paste(page: Page, text: string) {
  await openImport(page)
  await page.getByLabel('Or paste a link').fill(text)
  await button(page, 'Open link').click()
}

test('two people keep one list by exchanging files', async ({ page: alice, browser }) => {
  await start(alice)
  await station(alice, 'Alexanderplatz').check()
  await openShareDialog(alice)
  await dialog(alice).getByLabel('Your name (optional)').fill('Alice')
  const invite = await saveFile(alice)
  await button(alice, 'Close').click()
  await expect(alice.getByLabel('Your name (optional)')).toHaveValue('Alice')

  const bob = await newPerson(browser)
  await start(bob)
  await chooseFile(bob, invite)
  await expect(bob.getByRole('heading', { name: 'Join “My list”?' })).toBeVisible()
  await expect(bob.getByText('1 of 307 explored')).toBeVisible()
  await bob.getByLabel('Your name (optional)').fill('Bob')
  await button(bob, 'Join list').click()
  await openPack(bob)
  await expect(explored(bob)).toHaveCount(1)

  // Both go on separately, also with the same station.
  await station(bob, 'Uhlandstraße').check()
  await station(bob, 'Rathaus Steglitz').check()
  await expect(explored(bob).filter({ hasText: 'Uhlandstraße' })).toContainText(/\d{4} by Bob/)
  await alice.getByRole('link', { name: 'My list' }).click()
  await openPack(alice)
  await station(alice, 'Rathaus Steglitz').check()
  await station(alice, 'Wittenbergplatz').check()
  await station(alice, 'Alexanderplatz').uncheck()

  await openShareDialog(alice)
  // The name is only asked for once.
  await expect(dialog(alice).getByLabel('Your name (optional)')).toBeHidden()
  const fromAlice = await saveFile(alice)

  await chooseFile(bob, fromAlice)
  await expect(bob.getByText('Adds 1 explored place')).toBeVisible()
  await expect(bob.getByText('Unticks 1 place')).toBeVisible()
  // Which of the two ticks for the same station wins is arbitrary. Nothing is said about no changes.
  await expect(bob.getByText(/ 0 /)).toBeHidden()
  await button(bob, 'Merge').click()
  await expect(bob.getByText('Send your version back?')).toBeVisible()
  await button(bob, 'Send my version').click()
  const fromBob = await saveFile(bob)
  await button(bob, 'Close').click()
  await button(bob, 'Open list').click()
  await openPack(bob)
  await expect(explored(bob)).toHaveCount(3)

  await button(alice, 'Close').click()
  await chooseFile(alice, fromBob)
  await button(alice, 'Merge').click()
  await openPack(alice)
  await expect(explored(alice)).toHaveCount(3)
  await expect(explored(alice)).toHaveText(await explored(bob).allInnerTexts(), {
    useInnerText: true,
  })

  // Everything is there already, so importing again offers nothing.
  await chooseFile(alice, fromBob)
  await expect(alice.getByText('You already have everything in it.')).toBeVisible()
  await expect(button(alice, 'Merge')).toBeHidden()
  await button(alice, 'Open list').click()
  await openPack(alice)
  await expect(explored(alice)).toHaveCount(3)
})

test('joins by link without creating another list or keeping the link', async ({
  page: alice,
  browser,
}) => {
  await start(alice)
  await station(alice, 'Alexanderplatz').check()
  await openShareDialog(alice)
  const link = await copyLink(alice, button(alice, 'Copy link'))
  await expect(dialog(alice).getByText('Link copied.')).toBeVisible()

  const bob = await newPerson(browser)
  await bob.goto(link)
  await expect(bob.getByRole('heading', { name: 'Join “My list”?' })).toBeVisible()
  // Nothing is stored before the decision, and reloading keeps the invite.
  await bob.reload()
  await button(bob, 'Join list').click()
  await openPack(bob)
  await expect(station(bob, 'Alexanderplatz')).toBeChecked()
  expect(new URL(bob.url()).hash).toMatch(/^#\/space\/[\w-]+\/berlin-ubahn$/)
  const spaceId = new URL(bob.url()).hash.split('/')[2]
  expect(link).toContain(`spaceId=${spaceId}`)

  await bob.goBack()
  await bob.goBack().catch(() => {})
  expect(bob.url()).not.toContain('update=')
  await bob.goto('./')
  await bob.getByRole('link', { name: 'All lists' }).click()
  await expect(bob.getByRole('main').getByRole('listitem')).toHaveCount(1)

  // Pasting works too, also with text around the link.
  await paste(bob, `Our list: ${link}. See you!`)
  await expect(bob.getByText('You already have everything in it.')).toBeVisible()
})

test('changes nothing when an invite is declined or unusable', async ({ page, browser }) => {
  await start(page)
  await station(page, 'Alexanderplatz').check()
  await openShareDialog(page)
  const link = await copyLink(page, button(page, 'Copy link'))

  const bob = await newPerson(browser)
  await start(bob)
  await bob.goto(link)
  await button(bob, 'Cancel').click()
  await openPack(bob)
  await expect(explored(bob)).toHaveCount(0)
  expect(bob.url()).not.toContain('update=')

  await bob.goto(link.slice(0, -10))
  await expect(bob.getByRole('alert')).toContainText('incomplete or damaged')
  await paste(bob, 'something else')
  await expect(bob.getByRole('alert')).toContainText('not a list from this app')
  await paste(bob, link.replace('formatVersion=1', 'formatVersion=2'))
  await expect(bob.getByRole('alert')).toContainText('update the app')

  await bob.getByRole('link', { name: 'All lists' }).click()
  await expect(bob.getByRole('main').getByRole('listitem')).toHaveCount(1)
  await expect(bob.getByText('0 of 307 explored')).toBeVisible()
})

test('uses the share sheet if there is one, with a file type that Chrome accepts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const shared: unknown[] = []
    Object.assign(navigator, {
      canShare: () => true,
      share: async ({ files, url }: ShareData) => {
        const file = files?.[0]
        shared.push(file ? { name: file.name, type: file.type, text: await file.text() } : url)
      },
    })
    Object.assign(window, { shared })
  })
  await start(page)
  await openShareDialog(page)
  await button(page, 'Send file').click()
  await button(page, 'Send link').click()
  const shared = () => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)
  await expect.poll(shared).toEqual([
    {
      name: expect.stringMatching(/\.txt$/),
      type: 'text/plain',
      text: expect.stringContaining('"format": "explore-list"'),
    },
    expect.stringContaining('#/join?format=explore-list'),
  ])
})

test('saves the file if the browser refuses to share it', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, {
      canShare: () => true,
      share: () => Promise.reject(new DOMException('', 'NotAllowedError')),
    })
  })
  await start(page)
  await openShareDialog(page)
  const download = page.waitForEvent('download')
  await button(page, 'Send file').click()
  expect(await readFile(await (await download).path(), 'utf8')).toContain('explore-list')
})

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  })

  test('explains that the installed app has its own lists', async ({ page, browser }) => {
    await start(page)
    await openShareDialog(page)
    const link = await copyLink(page, button(page, 'Copy link'))

    const bob = await newPerson(browser)
    await bob.goto(link)
    await expect(bob.getByText('Is this app on your Home Screen?')).toBeVisible()
    expect(await copyLink(bob, button(bob, 'Copy link'))).toBe(link)
    await button(bob, 'Join here').click()
    await openPack(bob)
  })
})
