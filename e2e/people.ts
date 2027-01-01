import {
  expect,
  test as base,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test'
import { startRelay, type Relay } from './relay'

/** Every person has an own browser context, so they share nothing but the relay. */
export const test = base.extend<{
  relay: Relay
  newPerson: () => Promise<Page>
  hasDirectPath: boolean
}>({
  /** False stands for networks that don't allow direct connections, like most mobile ones. */
  hasDirectPath: [true, { option: true }],
  relay: async ({}, use) => {
    const relay = await startRelay()
    await use(relay)
    await relay.stop().catch(() => {})
  },
  newPerson: async ({ browser, relay, hasDirectPath }, use) => {
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context = await browser.newContext()
      contexts.push(context)
      await useRelay(context, relay.url)
      if (!hasDirectPath) await context.addInitScript(blockDirectPath)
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

/** Only a TURN server could connect these browsers, and there is none. */
function blockDirectPath() {
  const Original = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Original {
    constructor(config?: RTCConfiguration) {
      super({ ...config, iceTransportPolicy: 'relay' })
    }
  }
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

/** Ticks all 307 stations, starting from the overview of packs. */
export async function exploreEverything(page: Page) {
  for (const [pack, total] of [
    ['Berlin U-Bahn', 175],
    ['Berlin S-Bahn', 132],
  ] as const) {
    await page.getByRole('link', { name: pack }).click()
    await expect(page.getByRole('heading', { name: `0 of ${total} explored` })).toBeVisible()
    await page.evaluate(() => {
      for (const box of document.querySelectorAll<HTMLElement>('main input[type=checkbox]')) {
        box.click()
      }
    })
    await expect(explored(page)).toHaveCount(total)
  }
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

/** Patient, as it takes a few seconds until the relay is used instead of a direct connection. */
export const expectConnected = (page: Page, name: string) =>
  expect(status(page)).toContainText(`Connected with ${name}`, { timeout: 20_000 })

/** Alice and Bob, both looking at the same connected list. */
export async function connectedPair(newPerson: () => Promise<Page>) {
  const [alice, bob] = [await newPerson(), await newPerson()]
  const link = await invite(alice, 'Alice')
  await join(bob, link, 'Bob')
  await expectConnected(alice, 'Bob')
  await backToList(alice)
  await openPack(bob)
  await expectConnected(alice, 'Bob')
  await expectConnected(bob, 'Alice')
  return { alice, bob, link }
}
