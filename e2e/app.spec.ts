import { expect, test, type Page } from '@playwright/test'

/** Fonts in use that have really been loaded, e.g. "Barlow 400". */
function loadedFonts(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready
    const loaded = [...document.fonts].filter((font) => font.status === 'loaded')
    return loaded.map((font) => `${font.family.replaceAll('"', '')} ${font.weight}`).sort()
  })
}

test('keeps ticks and fonts after reloading offline', async ({ page, context }) => {
  const requested = new Set<string>()
  page.on('request', (request) => requested.add(new URL(request.url()).origin))
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()

  const station = page.getByRole('checkbox', { name: 'Alexanderplatz' })
  await station.check()
  await expect(page.getByRole('heading', { name: '1 of 175 explored' })).toBeVisible()

  await context.setOffline(true)
  // Only what the service worker has stored may be used, not the browser's HTTP cache.
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  await page.reload()
  await expect(station).toBeChecked()
  expect(await loadedFonts(page)).toEqual(['Barlow 400', 'Barlow Condensed 700'])
  expect([...requested]).toEqual([new URL(page.url()).origin])

  await page.getByRole('link', { name: 'Berlin S-Bahn' }).click()
  await expect(page.getByRole('heading', { name: '0 of 132 explored' })).toBeVisible()
})

test('has a valid web app manifest with reachable icons', async ({ page, request }) => {
  await page.goto('./')
  const href = await page.locator('link[rel=manifest]').evaluate((el: HTMLLinkElement) => el.href)
  const manifest = await (await request.get(href)).json()
  expect(new URL(manifest.start_url, href).href).toBe(new URL('./', page.url()).href)
  for (const icon of manifest.icons) {
    const response = await request.get(new URL(icon.src, href).href)
    expect(response.headers()['content-type']).toBe('image/png')
  }
})
