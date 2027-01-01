import type { Pack } from './types'

// Every packs/*.json file is picked up automatically: a new list needs no code.
// (@packs is packs/, except in the browser tests of the map, see vite.config.ts.)
const modules = import.meta.glob<Pack>('@packs/*.json', { eager: true, import: 'default' })

export const packs: Pack[] = Object.values(modules).sort((a, b) => a.title.localeCompare(b.title))

export function findPack(id: string): Pack | undefined {
  return packs.find((pack) => pack.id === id)
}

/** The packs with these IDs that this app version knows, in the usual order. */
export function selectPacks(ids: string[]): Pack[] {
  return packs.filter((pack) => ids.includes(pack.id))
}
