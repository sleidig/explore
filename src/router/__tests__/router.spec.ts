import { beforeEach, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { findPack } from '@/packs'
import router from '..'

const path = () => router.currentRoute.value.fullPath

function store(spaceIds: string[], lastOpened: string | null = null) {
  const spaces = spaceIds.map((id) => ({ id, name: id }))
  localStorage.setItem('explore:device', JSON.stringify({ spaces, lastOpened }))
  setActivePinia(createPinia())
}

beforeEach(async () => {
  store([])
  await router.push('/join')
})

it('starts with the last opened list', async () => {
  store(['a', 'b'], 'b')
  await router.push('/')
  expect(path()).toBe('/space/b')
})

it('starts with the overview if it is unclear which list to open', async () => {
  store(['a', 'b'], 'deleted')
  await router.push('/')
  expect(path()).toBe('/lists')
})

it('starts by creating a list only if there is none', async () => {
  await router.push('/unknown')
  expect(path()).toBe('/')
})

it('does not create a list when opening an invite', async () => {
  await router.push('/join?update=abc')
  expect(path()).toBe('/join?update=abc')
})

it('leads to the overview for unknown lists, also when switching from a known one', async () => {
  store(['a'])
  await router.push('/space/a/pack')
  expect(path()).toBe('/space/a/pack')
  await router.push('/space/unknown/pack')
  expect(path()).toBe('/lists')
})

it.each(['timeline', 'changes'])('has a page for %s, which no pack hides', async (name) => {
  store(['a'])
  await router.push(`/space/a/${name}`)
  expect(router.currentRoute.value.name).toBe(name)
  await router.push(`/space/unknown/${name}`)
  expect(path()).toBe('/lists')
  expect(findPack(name)).toBeUndefined()
})

it('leads from old addresses of regions to the list', async () => {
  store(['a'])
  await router.push('/space/a/countries/about/southeast-asia')
  expect(path()).toBe('/space/a/countries?region=southeast-asia')
  await router.push('/space/a/countries/about/Q869')
  expect(path()).toBe('/space/a/countries/about/Q869')
})
