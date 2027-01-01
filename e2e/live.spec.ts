import { writeFile } from 'node:fs/promises'
import {
  chromium,
  expect,
  test as base,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test'
import { startRelay, type Relay } from './relay'

/** Every person has an own browser context, so they share nothing but the relay. */
const test = base.extend<{ relay: Relay; newPerson: () => Promise<Page> }>({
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

function useRelay(context: BrowserContext, url: string) {
  return context.addInitScript(
    (settings) => localStorage.setItem('explore:live', settings),
    JSON.stringify({ relays: [url], iceServers: [] }),
  )
}

const station = (page: Page, name: string) => page.getByRole('checkbox', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const status = (page: Page | Locator) =>
  page.getByRole('status').filter({ hasText: /Connect|Waiting|Offline|sync|look for|saved/i })
const explored = (page: Page) => page.getByRole('main').locator('label.done')
const waitingPage = (page: Page) =>
  page.getByRole('heading', { name: 'Waiting for someone who has this list' })

async function openPack(page: Page) {
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
  await expect(station(page, 'Alexanderplatz')).toBeEnabled()
}

async function openShareDialog(page: Page) {
  await page.getByRole('link', { name: 'All lists' }).click()
  await button(page, 'Share My list').click()
}

/** Creates a list with one tick and invites to it. Leaves the dialog open. Returns the link. */
async function invite(page: Page, nickname: string): Promise<string> {
  await page.goto('./')
  await openPack(page)
  await station(page, 'Alexanderplatz').check()
  await openShareDialog(page)
  await page.getByRole('dialog').getByLabel('Your name (optional)').fill(nickname)
  await button(page, 'Invite with live sync').click()
  return copyInvite(page)
}

async function copyInvite(page: Page): Promise<string> {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (document.title = text)
  })
  await button(page, 'Copy invite').click()
  await expect(page).toHaveTitle(/#\/join\?id=/)
  return page.title()
}

async function join(page: Page, link: string, nickname: string) {
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Join “My list”?' })).toBeVisible()
  await page.getByLabel('Your name (optional)').fill(nickname)
  await button(page, 'Join list').click()
}

async function backToList(page: Page) {
  await button(page, 'Close').click()
  await page.getByRole('link', { name: 'My list' }).click()
  await openPack(page)
}

/** Alice and Bob, both looking at the same connected list. */
async function connectedPair(newPerson: () => Promise<Page>) {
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

test('keeps a list together, live and after editing apart', async ({ newPerson }) => {
  const { alice, bob, link } = await connectedPair(newPerson)
  expect(link.length).toBeLessThan(200)
  await expect(station(bob, 'Alexanderplatz')).toBeChecked()

  await station(alice, 'Uhlandstraße').check()
  await expect(explored(bob).filter({ hasText: 'Uhlandstraße' })).toContainText('by Alice')
  await station(bob, 'Wittenbergplatz').check()
  await expect(explored(alice).filter({ hasText: 'Wittenbergplatz' })).toContainText('by Bob')

  await bob.context().setOffline(true)
  await expect(status(bob)).toContainText(/Offline.* Last synced today at \d\d:\d\d/)
  await expect(status(alice)).toContainText(/Waiting for others.* Last synced today/)
  await station(bob, 'Rathaus Steglitz').check()
  await station(bob, 'Alexanderplatz').uncheck()
  await station(alice, 'Rathaus Steglitz').check()
  await station(alice, 'Nollendorfplatz').check()
  await expect(explored(alice)).toHaveCount(5)
  await expect(explored(bob)).toHaveCount(3)

  await bob.context().setOffline(false)
  await expect(status(bob)).toContainText('Connected with Alice')
  await expect(explored(bob)).toHaveCount(4)
  await expect(explored(alice)).toHaveText(await explored(bob).allInnerTexts(), {
    useInnerText: true,
  })
})

test('comes back under a new ID after closing the list', async ({ newPerson, relay }) => {
  // With the old ID, messages that a slow relay delivers late can block the new connection.
  const { alice, bob } = await connectedPair(newPerson)
  const before = relay.peerIds()
  await alice.getByRole('link', { name: 'All lists' }).click()
  await expect(status(bob)).toContainText('Waiting for others')
  await alice.getByRole('link', { name: 'My list' }).click()
  await expect(status(alice)).toContainText('Connected with Bob')
  await expect(status(bob)).toContainText('Connected with Alice')
  expect(relay.peerIds()).toHaveLength(before.length + 1)
})

test('waits for the first data, also after a reload', async ({ newPerson }) => {
  const [alice, bob] = [await newPerson(), await newPerson()]
  const link = await invite(alice, 'Alice')
  await alice.goto('./#/lists')
  await alice.reload()

  await join(bob, link, 'Bob')
  await expect(waitingPage(bob)).toBeVisible()
  await expect(bob.getByRole('main').getByRole('checkbox')).toHaveCount(0)
  // Neither the address nor the history keep the invite.
  expect(bob.url()).not.toContain('secret')
  await bob.reload()
  await expect(waitingPage(bob)).toBeVisible()
  await bob.getByRole('link', { name: 'All lists' }).click()
  await expect(bob.getByRole('listitem')).toContainText('Waiting for someone who has this list')
  await bob.getByRole('link', { name: 'My list' }).click()

  await alice.getByRole('link', { name: 'My list' }).click()
  await expect(waitingPage(bob)).toBeHidden()
  await openPack(bob)
  await expect(explored(bob)).toHaveCount(1)

  // The content is stored now, so nobody else is needed any more.
  await alice.close()
  await bob.reload()
  await expect(explored(bob)).toHaveCount(1)
  const settings = await bob.evaluate(() => localStorage.getItem('explore:device'))
  expect(settings).not.toContain('secret')
})

test('also transfers a full list, which takes several messages', async ({ newPerson }) => {
  const [alice, bob] = [await newPerson(), await newPerson()]
  await alice.goto('./')
  for (const [pack, total] of [
    ['Berlin U-Bahn', 175],
    ['Berlin S-Bahn', 132],
  ] as const) {
    await alice.getByRole('link', { name: pack }).click()
    await expect(alice.getByRole('heading', { name: `0 of ${total} explored` })).toBeVisible()
    await alice.evaluate(() => {
      for (const box of document.querySelectorAll<HTMLElement>('main input[type=checkbox]')) {
        box.click()
      }
    })
    await expect(explored(alice)).toHaveCount(total)
  }
  await openShareDialog(alice)
  await button(alice, 'Invite with live sync').click()
  await join(bob, await copyInvite(alice), 'Bob')
  await expect(bob.getByText('307 of 307 overall')).toBeVisible()
  await openPack(bob)
  await station(bob, 'Alexanderplatz').uncheck()
  await button(alice, 'Close').click()
  await expect(alice.getByText('306 of 307 explored')).toBeVisible()
})

test('cancels joining without leaving anything behind', async ({ newPerson }) => {
  const [alice, bob] = [await newPerson(), await newPerson()]
  const link = await invite(alice, 'Alice')
  await alice.close()
  await join(bob, link, '')
  await button(bob, 'Cancel joining').click()
  await expect(bob.getByText('There are no lists on this device yet.')).toBeVisible()
  const databases = () => bob.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))
  // Trystero's own database stays, but is empty.
  await expect.poll(databases).not.toContainEqual(expect.stringMatching(/^explore:/))
})

test('opens a list that is already here when invited again', async ({ newPerson }) => {
  const { bob, link } = await connectedPair(newPerson)
  await openShareDialog(bob)
  await button(bob, 'Switch off live sync').click()
  await button(bob, 'Close').click()
  await bob.goto(link)
  await openPack(bob)
  await expect(status(bob)).toContainText('Connected with Alice')
  await bob.getByRole('link', { name: 'All lists' }).click()
  await expect(bob.getByRole('main').getByRole('listitem')).toHaveCount(1)
})

test('ends all connections when live sync is switched off', async ({ newPerson, relay }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await openShareDialog(bob)
  await expect(status(bob.getByRole('dialog'))).toContainText('Connected with Alice')
  await button(bob, 'Switch off live sync').click()
  await expect(button(bob, 'Switch on live sync')).toBeVisible()
  await expect.poll(relay.connected).toBe(1)
  await expect(status(alice)).toContainText('Waiting for others')

  await button(bob, 'Close').click()
  await bob.reload()
  await bob.getByRole('link', { name: 'My list' }).click()
  await openPack(bob)
  await expect(status(bob)).toContainText('Live sync is off.')
  await station(alice, 'Uhlandstraße').check()
  await station(bob, 'Wittenbergplatz').check()
  expect(relay.connected()).toBe(1)
  await expect(explored(alice)).toHaveCount(2)
  await expect(explored(bob)).toHaveCount(2)
})

test('connects nowhere before a list is shared', async ({ newPerson, relay }) => {
  const page = await newPerson()
  await page.addInitScript(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    for (const name of ['WebSocket', 'RTCPeerConnection'] as const) {
      const Original = window[name] as new (...args: unknown[]) => object
      const Recorded = function (...args: unknown[]) {
        opened.push(name)
        return new Original(...args)
      }
      Object.assign(window, { [name]: Object.assign(Recorded, { OPEN: 1 }) })
    }
  })
  const opened = () => page.evaluate(() => (window as unknown as { opened: string[] }).opened)
  const requested = new Set<string>()
  page.on('request', (request) => requested.add(new URL(request.url()).origin))

  await page.goto('./')
  await openPack(page)
  await station(page, 'Alexanderplatz').check()
  await expect(status(page)).toContainText('Saved on this device only')
  await openShareDialog(page)
  await expect(button(page, 'Invite with live sync')).toBeEnabled()
  await page.getByText('Send a copy instead').click()
  await expect(button(page, 'Copy link')).toBeEnabled()
  expect(await opened()).toEqual([])
  expect([...requested]).toEqual([new URL(page.url()).origin])
  expect(relay.traffic().connections).toBe(0)

  // The recording works.
  await button(page, 'Invite with live sync').click()
  await expect.poll(opened).toContain('WebSocket')
})

test('undo leaves alone what someone else has changed meanwhile', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  await station(alice, 'Uhlandstraße').check()
  await expect(button(alice, 'Undo')).toBeVisible()
  await expect(station(bob, 'Uhlandstraße')).toBeChecked()
  await station(bob, 'Uhlandstraße').uncheck()
  await expect(station(alice, 'Uhlandstraße')).not.toBeChecked()
  await expect(button(alice, 'Undo')).toBeHidden()

  // Changes to other places don't matter.
  await station(alice, 'Wittenbergplatz').check()
  await station(bob, 'Nollendorfplatz').check()
  await expect(station(alice, 'Nollendorfplatz')).toBeChecked()
  await button(alice, 'Undo').click()
  await expect(station(bob, 'Wittenbergplatz')).not.toBeChecked()
  await expect(station(bob, 'Nollendorfplatz')).toBeChecked()
})

test('says when others can’t be looked for, and recovers', async ({ newPerson, relay }) => {
  const alice = await newPerson()
  await invite(alice, 'Alice')
  await expect(status(alice.getByRole('dialog'))).toContainText('Waiting for others')
  await relay.stop()
  await expect(status(alice.getByRole('dialog'))).toContainText('Can’t look for others', {
    timeout: 20_000,
  })

  const restarted = await startRelay(Number(new URL(relay.url).port))
  await alice.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(status(alice.getByRole('dialog'))).toContainText('Waiting for others')
  await restarted.stop()
})

test('tabs of the same browser stay in sync without live sync', async ({ newPerson, relay }) => {
  const page = await newPerson()
  await page.goto('./')
  await openPack(page)
  const other = await page.context().newPage()
  await other.goto(page.url())
  await station(page, 'Alexanderplatz').check()
  await expect(station(other, 'Alexanderplatz')).toBeChecked()
  await station(other, 'Uhlandstraße').check()
  await expect(explored(page)).toHaveCount(2)

  // Also what is changed without opening the list.
  await other.getByRole('link', { name: 'All lists' }).click()
  await button(other, 'Edit My list').click()
  await other.getByLabel('Name', { exact: true }).fill('Renamed')
  await button(other, 'Save').click()
  await expect(page.getByText('Renamed', { exact: true })).toBeVisible()
  expect(relay.traffic().connections).toBe(0)
})

test('a second tab is not mistaken for another person', async ({ newPerson }) => {
  const { alice, bob } = await connectedPair(newPerson)
  const second = await alice.context().newPage()
  await second.goto(alice.url())
  await expect(status(second)).toContainText('Connected with Bob')
  await station(second, 'Uhlandstraße').check()
  await expect(station(bob, 'Uhlandstraße')).toBeChecked()
  await expect(station(alice, 'Uhlandstraße')).toBeChecked()

  await bob.close()
  await expect(status(alice)).toContainText('Waiting for others')
  await expect(status(second)).toContainText('Waiting for others')
})

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  })

  test('explains before joining that the installed app has its own lists', async ({
    newPerson,
  }) => {
    const [alice, bob] = [await newPerson(), await newPerson()]
    const link = await invite(alice, 'Alice')
    await bob.goto(link)
    await expect(bob.getByText('Is this app on your Home Screen?')).toBeVisible()
    await button(bob, 'Join here').click()
    await expect(status(bob)).toContainText('Connected with Alice')
  })
})

test.describe('scanning', () => {
  test('joins with the code that another device shows', async ({ newPerson, relay, baseURL }) => {
    const alice = await newPerson()
    await invite(alice, 'Alice')
    const code = await alice.getByRole('img', { name: 'QR code with the invite' }).screenshot()

    const file = test.info().outputPath('camera.y4m')
    await writeFile(file, await toVideo(alice, code))
    const phone = await chromium.launch({
      args: [
        ...test.info().project.use.launchOptions!.args!,
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-video-capture=${file}`,
      ],
    })
    try {
      const context = await phone.newContext({ baseURL })
      await useRelay(context, relay.url)
      const bob = await context.newPage()
      await bob.goto('./#/join')
      await button(bob, 'Scan code').click()
      await expect(bob.getByRole('heading', { name: 'Join “My list”?' })).toBeVisible()
      await expect(bob.locator('video')).toBeHidden()
      await button(bob, 'Join list').click()
      await expect(status(bob)).toContainText('Connected with Alice')
      await openPack(bob)
      await expect(station(bob, 'Alexanderplatz')).toBeChecked()
    } finally {
      await phone.close()
    }
  })

  test('explains what to do when the camera may not be used', async ({ newPerson }) => {
    const page = await newPerson()
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('', 'NotAllowedError'))
    })
    await page.goto('./#/join')
    await button(page, 'Scan code').click()
    await expect(page.getByRole('status').first()).toHaveText(
      /may not use the camera.*paste the link/,
    )
    await expect(page.getByLabel('Or paste a link')).toBeVisible()
    await button(page, 'Close').click()
    await expect(button(page, 'Scan code')).toBeVisible()
  })

  test('switches the camera off when leaving, even before it has started', async ({
    newPerson,
  }) => {
    const page = await newPerson()
    await page.addInitScript(() => {
      const tracks: MediaStreamTrack[] = []
      Object.assign(window, { tracks })
      navigator.mediaDevices.getUserMedia = async () => {
        await new Promise((resolve) => Object.assign(window, { allow: resolve }))
        const stream = document.createElement('canvas').captureStream(5)
        tracks.push(...stream.getTracks())
        return stream
      }
    })
    const allow = () => page.evaluate(() => (window as unknown as { allow: () => void }).allow())
    const states = () =>
      page.evaluate(() =>
        (window as unknown as { tracks: MediaStreamTrack[] }).tracks.map((t) => t.readyState),
      )
    await page.goto('./#/join')
    await button(page, 'Scan code').click()
    await page.getByRole('link', { name: 'All lists' }).click()
    await allow()
    await expect.poll(states).toEqual(['ended'])

    await page.goto('./#/join')
    await button(page, 'Scan code').click()
    await allow()
    await expect.poll(states).toEqual(['ended', 'live'])
    await button(page, 'Stop scanning').click()
    await expect.poll(states).toEqual(['ended', 'ended'])
  })
})

/** What a camera would see: the picture on a grey background, as an uncompressed Y4M video. */
async function toVideo(page: Page, picture: Buffer): Promise<Buffer> {
  const [width, height] = [640, 480]
  const base64 = await page.evaluate(
    async ([png, w, h]) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob()
      const image = await createImageBitmap(blob)
      const canvas = new OffscreenCanvas(w, h)
      const context = canvas.getContext('2d')!
      context.fillStyle = '#777'
      context.fillRect(0, 0, w, h)
      // Slightly turned, as nobody holds a phone straight.
      context.translate(w / 2, h / 2)
      context.rotate(0.1)
      context.drawImage(image, -170, -170, 340, 340)
      const { data } = context.getImageData(0, 0, w, h)
      let luma = ''
      for (let i = 0; i < data.length; i += 4) luma += String.fromCharCode(data[i]!)
      return btoa(luma)
    },
    [picture.toString('base64'), width, height] as const,
  )
  const grey = Buffer.alloc((width * height) / 2, 128)
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(base64, 'base64'), grey])
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420mpeg2\n`)
  return Buffer.concat([header, frame, frame])
}
