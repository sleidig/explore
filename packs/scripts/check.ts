// Checks packs without any network: `npm run packs:check`, or for one pack `npm run packs:check -- <id>`.
import process from 'node:process'
import { checkPackFile, packIds, readPack, readPublishedIds, shapesSize } from './shared.ts'

const wanted = process.argv.slice(2)
const all = packIds()
const unknown = wanted.filter((id) => !all.includes(id))
for (const id of unknown) console.error(`There is no packs/${id}.json. Packs: ${all.join(', ')}`)
const undoPublishing = 'git restore --source=origin/main src/packs/__tests__/published-ids.json'
let failed = unknown.length > 0

for (const id of wanted.length ? wanted.filter((id) => all.includes(id)) : all) {
  const { errors, warnings, unpublished } = checkPackFile(id)
  console.log(`${id}: ${errors.length ? 'needs work' : `OK, ${summary(id)}`}`)
  for (const error of errors) console.log(`  error: ${error}`)
  for (const warning of warnings) console.log(`  warning: ${warning}`)
  if (unpublished.length && !errors.length) {
    console.log(
      `  new: ${unpublished.length} IDs are not published yet. First compare the pack with an official list and look at it in the app (packs/GUIDE.md, section 3). Only then run \`npm run packs:publish-ids\`, as it makes the IDs permanent`,
    )
  }
  failed ||= errors.length > 0
}

if (!wanted.length) {
  for (const id of Object.keys(readPublishedIds()).filter((id) => !all.includes(id))) {
    console.log(
      `${id}: needs work\n  error: This pack was published, but packs/${id}.json is gone. Put it back. If it was never pushed, run \`${undoPublishing}\` instead`,
    )
    failed = true
  }
}
process.exitCode = failed ? 1 : 0

function summary(id: string): string {
  const { items, geometry } = readPack(id)
  const size = geometry && `shapes of ${Math.ceil(shapesSize(geometry) / 1000)} KB compressed`
  const dots = items.some((item) => item.coords) && 'dots on the map'
  return [`${items.length} items`, size || dots || 'no map'].join(', ')
}
