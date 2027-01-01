import type { Pack, PackItem, PackRegion } from './types'

/** What a page with notes can be about. */
export type Subject = PackItem | PackRegion

export const isQid = (text: string) => /^Q[1-9]\d*$/.test(text)

export const isRegion = (subject: Subject): subject is PackRegion => 'items' in subject

export const hasPages = (pack: Pack) => !!pack.topics?.length

/** Region IDs differ from all item IDs, so an ID alone says which one is meant. */
export function findSubject(pack: Pack, id: string): Subject | undefined {
  const isIt = (subject: Subject) => subject.id === id
  return pack.items.find(isIt) ?? pack.regions?.find(isIt)
}

/** Where to read and write about it: items have a page, and regions a place in the list. */
export function placeOf(packId: string, subject: Subject) {
  const { id } = subject
  return isRegion(subject)
    ? { name: 'list', params: { packId }, query: { region: id } }
    : { name: 'about', params: { packId, subject: id } }
}

export function regionOf(pack: Pack, itemId: string): PackRegion | undefined {
  return pack.regions?.find((region) => region.items.includes(itemId))
}

/** Wikidata knows the addresses of the pages, also after they have been renamed. */
export function wikiLinks({ id, wikidata = id, noWikivoyage }: Subject) {
  if (!isQid(wikidata)) return []
  const link = (name: string, site: string) => ({
    name,
    url: `https://www.wikidata.org/wiki/Special:GoToLinkedPage/${site}/${wikidata}`,
  })
  const wikipedia = link('Wikipedia', 'enwiki')
  return noWikivoyage ? [wikipedia] : [wikipedia, link('Wikivoyage', 'enwikivoyage')]
}
