import { expect } from '@playwright/test'
import {
  backToList,
  button,
  connectedPair,
  copyInvite,
  expectConnected,
  explored,
  exploreEverything,
  join,
  openPack,
  openShareDialog,
  station,
  status,
  test,
} from './people'

/** Larger than saying "I'm here", and smaller than everything else that goes through the relay. */
const PRESENCE_LENGTH = 300

test('nothing but presence goes through the relay when connected directly', async ({
  newPerson,
  relay,
}) => {
  const { alice, bob } = await connectedPair(newPerson)
  await expect(status(alice)).toHaveText(/Connected with Bob$/)
  await station(alice, 'Uhlandstraße').check()
  await expect(station(bob, 'Uhlandstraße')).toBeChecked()
  // Longer than it would take to give up on a direct connection.
  await alice.waitForTimeout(7000)
  await station(bob, 'Wittenbergplatz').check()
  await expect(station(alice, 'Wittenbergplatz')).toBeChecked()
  expect(relay.relayed().length).toBeGreaterThan(1)
  expect(Math.max(...relay.relayed())).toBeLessThan(PRESENCE_LENGTH)
})

test.describe('without a direct connection', () => {
  test.use({ hasDirectPath: false })

  test('keeps a list together through the relay', async ({ newPerson, relay }) => {
    test.slow()
    const { alice, bob } = await connectedPair(newPerson)
    await expect(status(alice)).toHaveText(/Connected with Bob through a server$/)
    await expect(status(bob)).toHaveText(/Connected with Alice through a server$/)
    await expect(station(bob, 'Alexanderplatz')).toBeChecked()
    await station(alice, 'Uhlandstraße').check()
    await expect(explored(bob).filter({ hasText: 'Uhlandstraße' })).toContainText('by Alice')
    await station(bob, 'Wittenbergplatz').check()
    await expect(explored(alice).filter({ hasText: 'Wittenbergplatz' })).toContainText('by Bob')
    expect(Math.max(...relay.relayed())).toBeGreaterThan(PRESENCE_LENGTH)

    await bob.context().setOffline(true)
    await expect(status(bob)).toContainText('Offline')
    await station(bob, 'Rathaus Steglitz').check()
    await station(bob, 'Alexanderplatz').uncheck()
    await station(alice, 'Nollendorfplatz').check()
    await bob.context().setOffline(false)
    await expect(explored(bob)).toHaveCount(4, { timeout: 20_000 })
    await expect(explored(alice)).toHaveText(await explored(bob).allInnerTexts(), {
      useInnerText: true,
    })

    // Longer than a failed attempt to connect directly takes, which must not be reported.
    await alice.waitForTimeout(25_000)
    await expect(status(alice)).toHaveText(/Connected with Bob through a server$/)
  })

  test('transfers a full list', async ({ newPerson }) => {
    const [alice, bob] = [await newPerson(), await newPerson()]
    await alice.goto('./')
    await exploreEverything(alice)
    await openShareDialog(alice)
    await button(alice, 'Invite with live sync').click()
    await join(bob, await copyInvite(alice), 'Bob')
    await expect(bob.getByText('307 of 307 overall')).toBeVisible({ timeout: 20_000 })
    await openPack(bob)
    await station(bob, 'Alexanderplatz').uncheck()
    await backToList(alice)
    await expect(explored(alice)).toHaveCount(174, { timeout: 20_000 })
  })

  test('ends when live sync is switched off', async ({ newPerson, relay }) => {
    const { alice, bob } = await connectedPair(newPerson)
    await openShareDialog(bob)
    await button(bob, 'Switch off live sync').click()
    await expect.poll(relay.connected).toBe(1)
    await expect(status(alice)).toContainText('Waiting for others')
    await button(bob, 'Close').click()
    await station(alice, 'Uhlandstraße').check()
    await bob.getByRole('link', { name: 'My list' }).click()
    await openPack(bob)
    await expect(status(bob)).toContainText('Live sync is off.')
    await expect(explored(alice)).toHaveCount(2)
    await expect(explored(bob)).toHaveCount(1)
  })

  test('a second tab is not mistaken for another person', async ({ newPerson }) => {
    const { alice, bob } = await connectedPair(newPerson)
    const second = await alice.context().newPage()
    await second.goto(alice.url())
    await expectConnected(second, 'Bob')
    await station(second, 'Uhlandstraße').check()
    await expect(station(bob, 'Uhlandstraße')).toBeChecked()
    await bob.close()
    await expect(status(alice)).toContainText('Waiting for others')
    await expect(status(second)).toContainText('Waiting for others')
  })
})
