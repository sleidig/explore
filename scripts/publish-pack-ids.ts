// Records the IDs of all items and regions as published. Only ever adds: a test fails if a published ID disappears.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { permanentIds } from '../packs/scripts/rules.ts'
import type { Pack } from '../src/packs/types.ts'

const packsDir = new URL('../packs/', import.meta.url)
const target = new URL('../src/packs/__tests__/published-ids.json', import.meta.url)

function readJson(url: URL) {
  return JSON.parse(readFileSync(url, 'utf8'))
}

let published: Record<string, string[]> = {}
try {
  published = readJson(target)
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

for (const file of readdirSync(packsDir).filter((name) => name.endsWith('.json'))) {
  const pack: Pack = readJson(new URL(file, packsDir))
  const known = published[pack.id] ?? []
  const ids = new Set([...known, ...permanentIds(pack)])
  published[pack.id] = [...ids].sort()
  const added = ids.size - known.length
  console.log(`${pack.id}: ${added ? `${added} new IDs` : 'nothing new'}`)
}

writeFileSync(target, JSON.stringify(published, null, 2) + '\n')
