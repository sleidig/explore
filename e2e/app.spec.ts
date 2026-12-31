import { expect, test } from '@playwright/test'

test('keeps ticks after reloading offline', async ({ page, context }) => {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()

  const station = page.getByRole('checkbox', { name: 'Alexanderplatz' })
  await station.check()
  await expect(page.getByRole('heading', { name: '1 of 175 explored' })).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(station).toBeChecked()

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
