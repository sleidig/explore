import { expect, test, type Page } from '@playwright/test'

const heading = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}, \\d+ of`) })
const place = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true })
const about = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name: `About ${name}`, exact: true })
const position = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
const top = async (page: Page, name: string) => (await heading(page, name).boundingBox())!.y
/** Where the sticky controls end. */
async function controlsEnd(page: Page) {
  const box = (await page.getByRole('searchbox').locator('..').boundingBox())!
  return box.y + box.height
}

const controlsHeight = async (page: Page) =>
  (await page.getByRole('searchbox').locator('..').boundingBox())!.height

async function expectOpen(page: Page, open: string[], folded: string[]) {
  for (const [names, expanded] of [
    [open, 'true'],
    [folded, 'false'],
  ] as const) {
    for (const name of names) {
      await expect(heading(page, name)).toHaveAttribute('aria-expanded', expanded)
    }
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/lists')
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('Name', { exact: true }).fill('World')
  await page.getByRole('checkbox', { name: 'Countries of the world' }).check()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(heading(page, 'Asia')).toBeVisible()
})

test('unfolds continents and regions, and is the same after a page', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(6)
  await expect(place(page, 'Thailand')).toHaveCount(0)
  await heading(page, 'Asia').tap()
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(5)
  await heading(page, 'Southeast Asia').tap()
  await heading(page, 'West Asia').tap()
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(11 + 18)
  await place(page, 'Yemen').check()
  await expect(heading(page, 'West Asia')).toContainText('1 of 18')
  await expect(heading(page, 'Asia')).toContainText('1 of 49')

  await about(page, 'Vietnam').scrollIntoViewIfNeeded()
  const before = await position(page)
  expect(before).toBeGreaterThan(300)
  await about(page, 'Vietnam').tap()
  await expect(page.getByRole('heading', { name: 'Vietnam', level: 1 })).toBeInViewport()
  for (const [name, site] of [
    ['Wikipedia', 'enwiki'],
    ['Wikivoyage', 'enwikivoyage'],
  ] as const) {
    await expect(page.getByRole('link', { name })).toHaveAttribute(
      'href',
      `https://www.wikidata.org/wiki/Special:GoToLinkedPage/${site}/Q881`,
    )
  }
  await page.getByRole('link', { name: 'World', exact: true }).click()
  await expect(about(page, 'Vietnam')).toBeInViewport()
  await expect.poll(() => position(page)).toBe(before)
  await expectOpen(page, ['Asia', 'Southeast Asia', 'West Asia'], ['Africa', 'East Asia'])

  // The name of the region leads to it, and back leads to the page again.
  await about(page, 'Vietnam').tap()
  await page.getByRole('link', { name: 'Southeast Asia' }).click()
  await expect(page.getByRole('button', { name: 'Add note: Cuisine' })).toBeInViewport()
  expect(await top(page, 'Southeast Asia')).toBeGreaterThanOrEqual((await controlsEnd(page)) - 2)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Vietnam', level: 1 })).toBeVisible()
  await page.goBack()
  await expect(about(page, 'Vietnam')).toBeVisible()
})

test('keeps the heading of a region in view, also when it is folded', async ({ page }) => {
  await heading(page, 'Africa').click()
  await heading(page, 'East Africa').click()
  await heading(page, 'West Africa').click()
  await place(page, 'Togo').scrollIntoViewIfNeeded()
  await place(page, 'Benin').evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await place(page, 'Togo').evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const stuck = await top(page, 'West Africa')
  expect(Math.abs(stuck - (await controlsEnd(page)))).toBeLessThan(2)

  await heading(page, 'West Africa').tap()
  await expect(place(page, 'Togo')).toHaveCount(0)
  await expect.poll(() => top(page, 'West Africa')).toBeGreaterThanOrEqual(stuck - 1)
  await expect(heading(page, 'West Africa')).toBeInViewport({ ratio: 1 })
  await expect(heading(page, 'West Africa')).toBeFocused()
})

test('works with the keyboard, and nothing with the focus is covered', async ({ page }) => {
  await heading(page, 'Oceania').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(heading(page, 'Australia and New Zealand')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expectOpen(page, ['Oceania', 'Melanesia'], ['Australia and New Zealand'])
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^About this region/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(place(page, 'Fiji')).toBeFocused()

  // Backwards, rows come from below the sticky heading.
  await place(page, 'Vanuatu').focus()
  await place(page, 'Vanuatu').evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await page.evaluate(() => window.scrollBy(0, 40))
  for (const name of ['Solomon Islands', 'Papua New Guinea', 'Fiji']) {
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(place(page, name)).toBeFocused()
    const box = (await place(page, name).boundingBox())!
    const limit = (await heading(page, 'Melanesia').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(limit.y + limit.height)
  }
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(heading(page, 'Melanesia')).toBeFocused()
  await page.keyboard.press('Enter')
  await expectOpen(page, ['Oceania'], ['Melanesia'])
})

test('has no extra level for a continent that is one region', async ({ page }) => {
  await heading(page, 'South America').click()
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(12)
  await page.getByRole('button', { name: 'About this region: South America' }).click()
  await page.getByRole('button', { name: 'Set as current focus' }).click()
  await expect(heading(page, 'South America')).toHaveAccessibleName(/current focus/)
  await heading(page, 'South America').click()

  await page.getByRole('link', { name: 'Now', exact: true }).click()
  await page.getByRole('link', { name: 'About South America' }).click()
  await expect(page.getByRole('button', { name: 'End focus' })).toBeInViewport()
  await expect(heading(page, 'South America')).toBeFocused()
})

test('searches in all continents, and is as before afterwards', async ({ page }) => {
  const search = page.getByRole('searchbox')
  await heading(page, 'Asia').click()
  await search.fill('viet')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([/Asia/])
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([/Southeast Asia/])
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^About this region/ })).toHaveCount(0)

  // Regions and continents are found with everything in them.
  await search.fill('southeast')
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(11)
  await expect(page.getByRole('button', { name: /^About this region/ })).toHaveCount(1)
  await search.fill('oceania')
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(14)
  await heading(page, 'Oceania').click()
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0)
  await search.fill('atlantis')
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
  await page.getByRole('button', { name: 'Show everything' }).click()

  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(6)
  await expectOpen(page, ['Asia'], ['Africa', 'Oceania', 'Southeast Asia'])
})

test('hides what is explored, and sorts by name', async ({ page }) => {
  await heading(page, 'North America').click()
  await heading(page, 'Northern America').click()
  await place(page, 'Canada').check()
  await page.getByRole('button', { name: 'Hide explored' }).click()
  await expect(place(page, 'Canada')).toHaveCount(0)
  // Not `check`: it would wait for the tick.
  await place(page, 'United States').click()
  await expect(heading(page, 'Northern America')).toHaveCount(0)
  await expect(heading(page, 'Central America')).toBeVisible()

  await page.getByRole('button', { name: 'Sort A–Z' }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(195)
  await expect(page.getByRole('main').getByRole('listitem').first()).toHaveText(
    /^Afghanistan\s*Asia/,
  )
  await page.getByRole('searchbox').fill('northern')
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(10)
  await page.getByRole('searchbox').fill('')
  await page.getByRole('button', { name: 'Sort A–Z' }).click()
  await expectOpen(page, ['North America'], ['Africa', 'Central America'])
})

test('filters the map by continent, which changes nothing in the list', async ({ page }) => {
  await heading(page, 'Asia').click()
  await page.getByRole('link', { name: 'Map', exact: true }).click()
  const filter = page.getByRole('group', { name: 'Show only one group' })
  await filter.getByRole('button', { name: /^Europe/ }).click()
  await expect(filter.getByRole('button', { name: /^Europe/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('link', { name: 'All', exact: true }).click()
  await expect(filter).toBeHidden()
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(6)
  await expectOpen(page, ['Asia'], ['Europe'])
})

test('stays short with many countries in focus, and fits on small phones', async ({ page }) => {
  await page.getByRole('button', { name: 'Sort A–Z' }).click()
  for (const name of ['Albania', 'Algeria', 'Andorra', 'Angola', 'Argentina']) {
    await about(page, name).click()
    await page.getByRole('button', { name: 'Set as current focus' }).click()
    await page.getByRole('link', { name: 'World', exact: true }).click()
  }
  await page.getByRole('link', { name: 'Now', exact: true }).click()
  const folds = page.getByRole('heading', { level: 2 }).getByRole('button')
  await expect(folds).toHaveCount(5)
  await expect(page.getByRole('button', { name: /^Add note: Cuisine/ })).toHaveCount(3)
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 700 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('has its controls in one line from 360 pixels on', async ({ page }) => {
  for (const [width, lines] of [
    [359, 2],
    [360, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 700 })
    await expect
      .poll(async () => Math.round(await controlsHeight(page)))
      .toBe(lines === 1 ? 65 : 117)
  }
})
