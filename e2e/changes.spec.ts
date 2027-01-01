import { expect, type Locator, type Page } from '@playwright/test'
import {
  button,
  connectedPair,
  explored,
  invite,
  join,
  openPack,
  station,
  status,
  test,
} from './people'

const message = (page: Page) =>
  page.getByRole('status').filter({ has: button(page, 'See changes') })
const undo = (page: Page) => button(page, 'Undo')
async function openChanges(page: Page) {
  await page.getByRole('link', { name: 'Timeline' }).click()
  await page.getByRole('link', { name: 'Recent changes' }).click()
}
const title = (page: Page) => page.getByRole('heading', { name: 'Recent changes' })
const rows = (page: Page) => page.getByRole('main').getByRole('listitem')

/** Every message from now on, also those that are gone again quickly. */
async function recordMessages(page: Page): Promise<string[]> {
  const seen: string[] = []
  await page.exposeFunction('reportMessage', (text: string) => seen.push(text))
  const watch = () => {
    const { reportMessage } = window as unknown as { reportMessage: (text: string) => void }
    const check = () => {
      for (const { textContent: text } of document.querySelectorAll('[role=status]')) {
        if (text.includes('See changes')) reportMessage(text)
      }
    }
    new MutationObserver(check).observe(document, { childList: true, subtree: true })
  }
  // For the page as it is, and after loading it again.
  await page.evaluate(watch)
  await page.addInitScript(watch)
  return seen
}

test('tells what someone else has changed, and leads to all changes', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await station(bob, 'Gleisdreieck').check()
  await expect(message(alice)).toContainText('Bob explored Gleisdreieck')
  await expect(undo(bob)).toBeVisible()
  await expect(message(bob)).toBeHidden()
  await expect(message(alice)).toBeHidden({ timeout: 12_000 })

  await station(bob, 'Alexanderplatz').uncheck()
  await expect(message(alice)).toContainText('Bob unticked Alexanderplatz')
  await button(alice, 'See changes').click()
  await expect(title(alice)).toBeVisible()
  await expect(message(alice)).toBeHidden()
  await expect(rows(alice)).toHaveText([
    /Alexanderplatz\s*Unticked by Bob · Berlin U-Bahn\s*\d\d:\d\d/,
    /Gleisdreieck\s*Explored by Bob · Berlin U-Bahn\s*\d\d:\d\d/,
  ])
})

test('sums up what has happened while offline', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await bob.context().setOffline(true)
  await expect(status(alice)).toContainText('Waiting for others')
  for (const name of ['Uhlandstraße', 'Wittenbergplatz', 'Rathaus Steglitz']) {
    await station(bob, name).check()
  }
  await station(alice, 'Nollendorfplatz').check()
  await expect(undo(alice)).toBeVisible()
  await expect(undo(alice)).toBeHidden({ timeout: 8000 })

  await bob.context().setOffline(false)
  await expect(message(alice)).toContainText('3 changes from Bob')
  await expect(message(bob)).toContainText('Alice explored Nollendorfplatz', { timeout: 10_000 })
})

test('stays silent about everything else', async ({ newPerson }) => {
  const [alice, bob] = [await newPerson(), await newPerson()]
  const seen = await recordMessages(bob)
  const link = await invite(alice, 'Alice')

  // The first content of a list.
  await join(bob, link, 'Bob')
  await openPack(bob)
  await expect(explored(bob)).toHaveCount(1)
  // What is stored on this device.
  await bob.reload()
  await expect(explored(bob)).toHaveCount(1)
  await expect(status(bob)).toContainText('Connected with Alice')
  // Own changes.
  await station(bob, 'Uhlandstraße').check()
  await undo(bob).click()
  await station(bob, 'Uhlandstraße').check()
  // Own changes in another tab. It is connected like another device, too.
  const tab = await bob.context().newPage()
  await tab.goto(bob.url())
  await expect(status(tab)).toContainText('Connected with Alice')
  await station(tab, 'Wittenbergplatz').check()
  await expect(explored(bob)).toHaveCount(3)
  await tab.close()

  // Longer than messages wait for undo.
  await expect(undo(bob)).toBeHidden({ timeout: 8000 })
  await bob.waitForTimeout(1500)
  expect(seen).toEqual([])

  // The recording works.
  await button(alice, 'Close').click()
  await alice.getByRole('link', { name: 'My list' }).click()
  await openPack(alice)
  await expect(status(alice)).toContainText('Connected with Bob')
  await station(alice, 'Nollendorfplatz').check()
  await expect(message(bob)).toBeVisible()
  expect(seen).toHaveLength(1)
})

test('a message waits while undo is offered', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await station(alice, 'Uhlandstraße').check()
  const before = (await undo(alice).boundingBox())!
  await station(bob, 'Wittenbergplatz').check()
  await station(bob, 'Nollendorfplatz').check()
  await expect(explored(alice)).toHaveCount(4)
  await expect(message(alice)).toBeHidden()
  expect(await undo(alice).boundingBox()).toEqual(before)

  // Like a tap that was already on its way.
  await alice.mouse.click(before.x + before.width / 2, before.y + before.height / 2)
  await expect(station(alice, 'Uhlandstraße')).not.toBeChecked()
  await expect(undo(alice)).toBeHidden()
  await expect(message(alice)).toContainText('2 changes from Bob')

  // An own tick takes over again.
  await station(alice, 'Uhlandstraße').check()
  await expect(undo(alice)).toBeVisible()
  await expect(message(alice)).toBeHidden()
})

test('takes a message back if the change is undone', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await station(bob, 'Gleisdreieck').check()
  await expect(message(alice)).toBeVisible()
  await undo(bob).click()
  await expect(message(alice)).toBeHidden({ timeout: 3000 })
  await expect(station(alice, 'Gleisdreieck')).not.toBeChecked()
})

test('stays connected between the list and its changes', async ({ newPerson, relay }) => {
  const { alice, bob } = await connectedPair(newPerson)
  const ids = relay.peerIds()
  const seen = await recordMessages(alice)
  const last = alice.getByText('Uhlandstraße', { exact: true })
  await last.scrollIntoViewIfNeeded()
  await openChanges(alice)
  await expect(title(alice)).toBeVisible()
  await expect(rows(alice)).toHaveCount(1)

  // Without any message, as the page shows it already.
  await station(bob, 'Gleisdreieck').check()
  await expect(rows(alice).first()).toContainText('Gleisdreieck')
  await expect(status(alice)).toContainText('Connected with Bob')

  await alice.getByRole('link', { name: 'My list' }).click()
  await expect(alice.getByRole('heading', { name: '2 of 175 explored' })).toBeVisible()
  await openChanges(alice)
  await expect(rows(alice)).toHaveCount(2)
  await alice.goBack()
  await expect(explored(alice)).toHaveCount(2)
  await expect(status(alice)).toContainText('Connected with Bob')
  await station(alice, 'Uhlandstraße').check()
  await expect(station(bob, 'Uhlandstraße')).toBeChecked()
  expect(relay.peerIds()).toEqual(ids)
  expect(seen).toEqual([])
})

test('shows recent changes without any sync, also when opened directly', async ({ newPerson }) => {
  const page = await newPerson()
  await page.goto('./')
  await page.getByRole('link', { name: 'Berlin S-Bahn' }).click()
  await expect(station(page, 'Wannsee')).toBeEnabled()
  await openChanges(page)
  await expect(page.getByText('Nothing has been ticked yet.')).toBeVisible()

  // Back to the same part of the list, at the same position.
  await page.getByRole('link', { name: 'My list' }).click()
  await station(page, 'Wannsee').check()
  const position = () => page.evaluate(() => Math.round(window.scrollY))
  const before = await position()
  expect(before).toBeGreaterThan(0)
  await page.evaluate(() =>
    [...document.querySelectorAll('a')].find((a) => a.textContent.includes('Timeline'))!.click(),
  )
  await page.getByRole('link', { name: 'Recent changes' }).click()
  await expect(rows(page)).toHaveText(/Wannsee\s*Explored · Berlin S-Bahn\s*\d\d:\d\d/)
  await page.getByRole('link', { name: 'My list' }).click()
  await expect(station(page, 'Wannsee')).toBeChecked()
  await expect.poll(position).toBe(before)

  const other = await page.context().newPage()
  await other.goto(page.url().replace(/[^/]+$/, 'changes'))
  await expect(rows(other)).toHaveCount(1)
  await other.getByRole('link', { name: 'My list' }).click()
  await expect(other.getByRole('heading', { name: /of 1\d\d explored/ })).toBeVisible()
})

test('shows messages above the panel of the map', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await alice.emulateMedia({ reducedMotion: 'reduce' })
  await alice.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(button(alice, 'Zoom in')).toBeVisible()
  await alice.getByRole('searchbox').fill('alexanderplatz')
  const panel = alice.getByRole('region', { name: 'Alexanderplatz', exact: true })
  // Puts the only match in the middle.
  await button(alice, 'Show matches').click()
  await alice.getByRole('region', { name: /^Map of Berlin U-Bahn/ }).click()
  await expect(panel).toContainText(/Explored \d/)
  const bottomOf = async (locator: Locator) => {
    const { y, height } = (await locator.boundingBox())!
    return y + height
  }

  await station(bob, 'Gleisdreieck').check()
  await expect(message(alice)).toContainText('Bob explored Gleisdreieck')
  const panelTop = (await panel.boundingBox())!.y
  expect(await bottomOf(message(alice))).toBeLessThanOrEqual(panelTop)

  await button(alice, 'Untick').click()
  await expect(undo(alice)).toBeVisible()
  await expect(message(alice)).toBeHidden()
  expect(await bottomOf(undo(alice))).toBeLessThanOrEqual(panelTop)
  await expect(station(bob, 'Alexanderplatz')).not.toBeChecked()
})
