import { expect, it } from 'vitest'
import router from '..'

it('falls back to the first list for unknown lists, also when switching from a known one', async () => {
  await router.push('/list/unknown')
  expect(router.currentRoute.value.path).toBe('/list/berlin-sbahn')

  await router.push('/list/berlin-ubahn')
  await router.push('/list/unknown')
  expect(router.currentRoute.value.path).toBe('/list/berlin-sbahn')
})
