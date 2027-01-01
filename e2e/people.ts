import {
  expect,
  test as base,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test'
import { startRelay, type Relay } from './relay'

/** Every person has an own browser context, so they share nothing but the relay. */
export const test = base.extend<{ relay: Relay; newPerson: () => Promise<Page> }>({
  relay: async ({}, use) => {
    const relay = await startRelay()
    await use(relay)
    await relay.stop().catch(() => {})
  },
  newPerson: async ({ browser, relay }, use) => {
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context = await browser.newContext()
      contexts.push(context)
      await useRelay(context, relay.url)
      return context.newPage()
    })
    await Promise.all(contexts.map((context) => context.close()))
  },
})

export function useRelay(context: BrowserContext, url: string) {
  return context.addInitScript(
    (settings) => localStorage.setItem('explore:live', settings),
    JSON.stringify({ relays: [url], iceServers: [] }),
  )
}

export const station = (page: Page, name: string) => page.getByRole('checkbox', { name })
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const status = (page: Page | Locator) =>
  page.getByRole('status').filter({ hasText: /Connect|Waiting|Offline|sync|look for|saved/i })
export const explored = (page: Page) => page.getByRole('main').locator('label.done')
export const waitingPage = (page: Page) =>
  page.getByRole('heading', { name: 'Waiting for someone who has this list' })

export async function openPack(page: Page) {
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
  await expect(station(page, 'Alexanderplatz')).toBeEnabled()
}

export async function openShareDialog(page: Page) {
  await page.getByRole('link', { name: 'All lists' }).click()
  await button(page, 'Share My list').click()
}

/** Creates a list with one tick and invites to it. Leaves the dialog open. Returns the link. */
export async function invite(page: Page, nickname: string): Promise<string> {
  await page.goto('./')
  await openPack(page)
  await station(page, 'Alexanderplatz').check()
  return inviteToOpenList(page, nickname)
}

export async function inviteToOpenList(page: Page, nickname: string): Promise<string> {
  await openShareDialog(page)
  await page.getByRole('dialog').getByLabel('Your name (optional)').fill(nickname)
  await button(page, 'Invite with live sync').click()
  return copyInvite(page)
}

export async function copyInvite(page: Page): Promise<string> {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (document.title = text)
  })
  await button(page, 'Copy invite').click()
  await expect(page).toHaveTitle(/#\/join\?id=/)
  return page.title()
}

export async function join(page: Page, link: string, nickname: string) {
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Join “My list”?' })).toBeVisible()
  await page.getByLabel('Your name (optional)').fill(nickname)
  await button(page, 'Join list').click()
}

export async function backToList(page: Page) {
  await button(page, 'Close').click()
  await page.getByRole('link', { name: 'My list' }).click()
  await openPack(page)
}

/** Alice and Bob, both looking at the same connected list. */
export async function connectedPair(newPerson: () => Promise<Page>) {
  const [alice, bob] = [await newPerson(), await newPerson()]
  const link = await invite(alice, 'Alice')
  await join(bob, link, 'Bob')
  await expect(status(alice)).toContainText('Connected with Bob')
  await backToList(alice)
  await openPack(bob)
  await expect(status(alice)).toContainText('Connected with Bob')
  await expect(status(bob)).toContainText('Connected with Alice')
  return { alice, bob, link }
}
