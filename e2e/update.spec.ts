import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { expect, test } from '@playwright/test'

const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

let dir: string
let server: Server

// Serve a private copy of the build, so that the test can "deploy" a new version of it.
test.beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'explore-e2e-'))
  await cp('dist', dir, { recursive: true })
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname
    const file = path === '/' ? '/index.html' : path
    try {
      const body = await readFile(join(dir, file))
      res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
})

test.afterEach(async () => {
  server.closeAllConnections()
  server.close()
  await rm(dir, { recursive: true })
})

async function replaceIn(file: string, search: RegExp, replacement: string) {
  const before = await readFile(join(dir, file), 'utf8')
  const after = before.replace(search, replacement)
  expect(after, `${file} changed`).not.toBe(before)
  await writeFile(join(dir, file), after)
}

for (const visit of ['first', 'later']) {
  test(`offers a new version when returning to the app on a ${visit} visit and keeps ticks`, async ({
    page,
  }) => {
    const { port } = server.address() as AddressInfo
    await page.goto(`http://localhost:${port}`)
    await page.getByRole('link', { name: 'Berlin U-Bahn' }).click()
    await page.evaluate(() => navigator.serviceWorker.ready)
    // The service worker only controls the page from the second load on.
    // eslint-disable-next-line playwright/no-conditional-in-test
    if (visit === 'later') await page.reload()
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller)
    expect(controlled).toBe(visit === 'later')

    const station = page.getByRole('checkbox', { name: 'Alexanderplatz' })
    await station.check()

    await replaceIn('index.html', /<title>.*<\/title>/, '<title>Explore v2</title>')
    await replaceIn('sw.js', /(url:"index\.html",revision:")[^"]+/, '$1v2')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

    const reload = page.getByRole('button', { name: 'Reload' })
    await expect(reload).toBeVisible()
    await expect(page).toHaveTitle('Explore')

    // Both toasts at once: undo must stay reachable, and so must the update.
    await page.getByRole('checkbox', { name: 'Uhlandstraße' }).check()
    const undoBox = (await page.getByRole('button', { name: 'Undo' }).boundingBox())!
    const reloadBox = (await reload.boundingBox())!
    expect(reloadBox.y + reloadBox.height).toBeLessThanOrEqual(undoBox.y)

    await reload.click()
    await expect(page).toHaveTitle('Explore v2')
    await expect(station).toBeChecked()
  })
}
