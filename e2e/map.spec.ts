import { expect, test, type Page } from '@playwright/test'

// Runs on an own build with the small packs in e2e/packs/, see playwright.config.ts.

const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page, name: RegExp) =>
  page.getByRole('group', { name: 'Show only one group' }).getByRole('button', { name })
const canvas = (page: Page) => page.getByRole('region', { name: /^Map of / })
const title = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

const EXPLORED = 'rgb(42, 138, 62)'
const LAND = 'rgb(255, 255, 255)'

// Places in the test packs, in pixels from the middle of the map.
type Offset = [x: number, y: number]
const middle: Offset = [0, 0]
/** In the middle square, away from its name and the tiny one, also if the map moves up for the panel. */
const besideName: Offset = [-45, -20]
/** Only inside a square that fills the map. */
const wide: Offset = [-100, -100]
const outside: Offset = [0, -150]
const west = async (page: Page): Promise<Offset> => [-(await squareSize(page)), 0]
const tiny = async (page: Page): Promise<Offset> => [0, -0.35 * (await squareSize(page))]

/** Three squares fill the width, except for 28 pixels on each side. */
async function squareSize(page: Page) {
  return ((await canvas(page).boundingBox())!.width - 56) / 3
}

async function position(page: Page, [x, y]: Offset) {
  const box = (await canvas(page).boundingBox())!
  return { x: box.x + box.width / 2 + x, y: box.y + box.height / 2 + y }
}

async function tap(page: Page, offset: Offset) {
  const { x, y } = await position(page, offset)
  await page.touchscreen.tap(x, y)
}

/** What is really drawn there. */
async function color(page: Page, offset: Offset): Promise<string> {
  const clip = { ...(await position(page, offset)), width: 1, height: 1 }
  const image = (await page.screenshot({ clip, scale: 'css' })).toString('base64')
  return page.evaluate(async (data) => {
    const picture = new Image()
    picture.src = `data:image/png;base64,${data}`
    await picture.decode()
    const context = document.createElement('canvas').getContext('2d')!
    context.drawImage(picture, 0, 0)
    return `rgb(${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`
  }, image)
}

const expectColor = (page: Page, offset: Offset, expected: string) =>
  expect.poll(() => color(page, offset)).toBe(expected)

/** A list with all test packs. */
async function createList(page: Page) {
  await page.goto('./#/lists')
  await button(page, 'New list').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill('Test')
  for (const name of ['Test areas', 'Test points', 'Test stations', 'Test without a map']) {
    await dialog.getByRole('checkbox', { name }).check()
  }
  await button(page, 'Save').click()
  await expect(link(page, 'Test areas')).toHaveAttribute('aria-current', 'page')
}

async function openMap(page: Page) {
  await link(page, 'Map').click()
  await expect(button(page, 'Zoom in')).toBeVisible()
}

test.use({
  contextOptions: { reducedMotion: 'reduce' },
  colorScheme: 'light',
  // Faster without a graphics card.
  deviceScaleFactor: 1,
})

test.beforeEach(({ page }) => createList(page))

test('switches between list and map, also with back, reload and other packs', async ({ page }) => {
  await openMap(page)
  await expect(link(page, 'Map')).toHaveAttribute('aria-current', 'true')
  await expect(link(page, 'List')).not.toHaveAttribute('aria-current')
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0)
  await expect(button(page, 'Hide explored')).toBeHidden()
  await expect(link(page, 'example.org')).toHaveAttribute('href', 'https://example.org/a/long/path')

  await link(page, 'Test stations').click()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test stations/)
  await page.reload()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test stations/)

  await link(page, 'Test without a map').click()
  await expect(page.getByRole('checkbox', { name: 'One' })).toBeVisible()
  await expect(link(page, 'Map')).toBeHidden()

  await link(page, 'Test areas').click()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test areas/)
  await link(page, 'List').click()
  await expect(page.getByRole('checkbox', { name: 'West' })).toBeVisible()
  await page.goBack()
  await expect(canvas(page)).toBeVisible()
})

test('ticks an area in the panel and undoes it', async ({ page }) => {
  await openMap(page)
  await expectColor(page, besideName, LAND)
  await tap(page, middle)
  await expect(title(page, 'Middle')).toBeVisible()
  await expect(page.getByText('Not explored yet')).toBeVisible()
  await expect(page.getByRole('heading', { name: '0 of 4 explored' })).toBeVisible()

  await button(page, 'Tick as explored').click()
  await expect(page.getByText(/^Explored \d/)).toBeVisible()
  await expect(page.getByRole('heading', { name: '1 of 4 explored' })).toBeVisible()
  const undo = (await button(page, 'Undo').boundingBox())!
  const heading = (await title(page, 'Middle').boundingBox())!
  expect(undo.y + undo.height).toBeLessThan(heading.y)
  await expectColor(page, besideName, EXPLORED)

  await button(page, 'Undo').click()
  await expect(page.getByText('Not explored yet')).toBeVisible()
  await expectColor(page, besideName, LAND)

  await button(page, 'Close').click()
  await expect(title(page, 'Middle')).toBeHidden()
})

test('picks the place that was meant, or none', async ({ page }) => {
  await openMap(page)
  await tap(page, await tiny(page))
  await expect(title(page, 'Tiny')).toBeVisible()
  await tap(page, outside)
  await expect(title(page, 'Tiny')).toBeHidden()
  // The map may have made room for the panel.
  await button(page, 'Show all').click()
  await tap(page, await west(page))
  await expect(page.getByRole('region', { name: 'West', exact: true })).toContainText('Outer')

  await link(page, 'Test stations').click()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test stations/)
  await expect(button(page, 'Zoom in')).toBeVisible()
  await tap(page, [15, 12])
  await expect(title(page, 'Birkenplatz')).toBeVisible()
  await button(page, 'Tick as explored').click()
  await button(page, 'Close').click()
  await button(page, 'Show all').click()
  await expectColor(page, middle, EXPLORED)
})

test('shows places that have only coordinates', async ({ page }) => {
  await link(page, 'Test points').click()
  await openMap(page)
  await tap(page, middle)
  await expect(title(page, 'Centre')).toBeVisible()
  await button(page, 'Tick as explored').click()
  await button(page, 'Close').click()
  await button(page, 'Show all').click()
  await expectColor(page, middle, EXPLORED)
  await expect(page.getByRole('heading', { name: '1 of 4 explored' })).toBeVisible()

  // Without coordinates, a place is only in the list.
  await link(page, 'List').click()
  await expect(page.getByRole('checkbox', { name: 'Centre' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Nowhere' })).toBeVisible()
})

test('keeps the selected tab in view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await openMap(page)
  const stations = link(page, 'Test stations')
  const areas = link(page, 'Test areas')
  await expect(stations).not.toBeInViewport({ ratio: 1 })
  await stations.click()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test stations/)
  await expect(stations).toBeInViewport({ ratio: 1 })

  await page.reload()
  await expect(stations).toBeInViewport({ ratio: 1 })
  await expect(areas).not.toBeInViewport({ ratio: 1 })

  await page.goBack()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test areas/)
  await expect(areas).toBeInViewport({ ratio: 1 })

  // Only the row may move: someone who has scrolled down to the map stays there.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(areas).not.toBeInViewport()
  await page.reload()
  await expect(button(page, 'Zoom in')).toBeVisible()
  await expect(areas).not.toBeInViewport()
})

test('goes to the selected group and ignores the rest', async ({ page }) => {
  await openMap(page)
  const right = card(page, /^Right /)
  await right.click()
  await expect(async () => {
    await tap(page, middle)
    await expect(title(page, 'East')).toBeVisible({ timeout: 500 })
  }).toPass()
  await button(page, 'Tick as explored').click()
  await expect(right).toHaveText(/1 \/ 1/)
  await expectColor(page, besideName, EXPLORED)

  // Shows everything again. What doesn't match stays, but can't be selected.
  await right.click()
  await expect(title(page, 'East')).toBeVisible()
  await expectColor(page, besideName, LAND)
  await page.getByRole('searchbox').fill('west')
  await expect(title(page, 'East')).toBeHidden()
  await page.getByRole('searchbox').fill('nowhere')
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
  await tap(page, middle)
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
  await button(page, 'Show everything').click()
  await expect(page.getByText('Nothing matches your search.')).toBeHidden()
})

test('shows ticks from elsewhere at once', async ({ page, context }) => {
  await openMap(page)
  await expectColor(page, besideName, LAND)

  const other = await context.newPage()
  await other.goto(page.url().replace('?view=map', ''))
  await other.getByRole('checkbox', { name: 'Middle' }).check()
  await expect.poll(() => color(page, besideName)).toBe(EXPLORED)
})

test('works offline without having been opened before, and asks no other server', async ({
  page,
  context,
}) => {
  const requested = new Set<string>()
  context.on('request', (request) => {
    // Everything else comes from inside the page.
    if (/^(http|ws)/.test(request.url())) requested.add(new URL(request.url()).origin)
  })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  // Only what the service worker has stored may be used, not the browser's HTTP cache.
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  await page.reload()

  await openMap(page)
  await tap(page, middle)
  await button(page, 'Tick as explored').click()
  await expectColor(page, besideName, EXPLORED)
  await link(page, 'Test stations').click()
  await expect(canvas(page)).toHaveAccessibleName(/^Map of Test stations/)
  await expect(button(page, 'Zoom in')).toBeVisible()
  expect([...requested]).toEqual([new URL(page.url()).origin])
})

test('keeps filter, selection and position while looking at recent changes', async ({ page }) => {
  await openMap(page)
  await card(page, /^Right /).click()
  await expect(async () => {
    await tap(page, middle)
    await expect(title(page, 'East')).toBeVisible({ timeout: 500 })
  }).toPass()
  await button(page, 'Tick as explored').click()
  await expectColor(page, wide, EXPLORED)

  await link(page, 'Recent changes').click()
  await expect(title(page, 'Recent changes')).toBeVisible()
  await expect(title(page, 'East')).toBeHidden()
  await link(page, 'Test').click()
  await expect(title(page, 'East')).toBeVisible()
  await expect(card(page, /^Right /)).toHaveAttribute('aria-pressed', 'true')
  await expectColor(page, wide, EXPLORED)
})

test('recovers when the browser takes away the graphics memory', async ({ page }) => {
  await openMap(page)
  await tap(page, middle)
  await button(page, 'Tick as explored').click()
  await expectColor(page, besideName, EXPLORED)
  await button(page, 'Close').click()
  await button(page, 'Show all').click()

  await canvas(page).evaluate((element: HTMLCanvasElement) => {
    const extension = element.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
    element.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext()))
    extension.loseContext()
  })
  await expectColor(page, besideName, EXPLORED)
  await expect.poll(() => color(page, [100, -20])).toBe(LAND)
})

test('offers the list if the map cannot be shown', async ({ page }) => {
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await link(page, 'Map').click()
  await expect(page.getByRole('alert')).toContainText('can’t be shown')
  await link(page, 'Open the list').click()
  await expect(page.getByRole('checkbox', { name: 'West' })).toBeVisible()
})

test.describe('without a service worker', () => {
  // It would serve the files that are meant to be missing.
  test.use({ serviceWorkers: 'block' })

  for (const file of ['PackMap', 'maplibre-gl-worker', 'test-areas']) {
    test(`offers the list if ${file} cannot be loaded`, async ({ page }) => {
      await page.route(`**/assets/${file}*`, (route) => route.abort())
      await link(page, 'Map').click()
      await expect(page.getByRole('alert')).toContainText('can’t be shown')
    })
  }
})
