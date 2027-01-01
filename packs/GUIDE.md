# Making a new list pack

From the idea to the live app. The fields of a pack are explained in [`README.md`](README.md) here, and the format in the [main README](../README.md#list-packs). A pack is only data: the app finds new files in `packs/` by itself.

The short version:

1. [Decide](#1-decide-what-is-on-the-list) what is on the list, before collecting anything.
2. Make the pack: [a plain list](#2a-a-plain-list), [places as dots](#2b-places-as-dots) or [areas](#2c-areas).
3. Run `npm run packs:check` and do what it says.
4. [Compare](#3-check-it) with an official list and look at it in the app.
5. [Publish](#4-publish-it). Only from then on are the item IDs permanent.

## 1. Decide what is on the list

**Which kind of pack?**

| Kind | Examples | How |
|---|---|---|
| Plain list, no map | dishes, books | names in a text file, `packs:new --slugs` |
| Places as dots | museums, national parks | `packs:new`, from Wikidata |
| Areas | regions, countries | a short script with boundaries |
| Lines with stations | U-Bahn | special case: see `packs/scripts/berlin.ts`. Names and order are written by hand |

Areas look best on the map, but are the most work. Dots are fine for everything that you would mark with a pin.

**Where does the list end?** Answer these questions first and write the answers into `notes` of the pack. Ask the owner if it isn't obvious. Changing your mind later is hard, as published items can't be removed.

- What counts? Is a collection or a memorial a museum?
- Closed, former, planned or temporarily closed places?
- Territories, exclaves, disputed areas? Whose view do you follow? See how `countries.json` does it.
- Places on the border, or in two areas?
- Is it a list that someone can finish? 20 to 400 items work well.
- Which language do the names have? Use one for the whole pack.

**Is there an official list?** Find one that you can compare with, at least its number of items.

### Sources and licences

The app is public, so everything in a pack is republished. In practice:

| Licence | What it means here |
|---|---|
| CC0, public domain, dl-de/zero | Use it freely. Name the source anyway |
| dl-de/by, CC BY | Use it, with the credit in the exact form that the source asks for. Say that the shapes were changed (simplified) |
| ODbL (OpenStreetMap) | Don't store it. A database with parts of it has to be offered under the ODbL as well. Comparing with it is fine |
| Non-commercial, or no licence given | Avoid it. Being visible on a website is not a permission |

`attribution` is the credit. It is shown below the map and in "About this list". Web addresses in it become links. It is required as soon as a pack has shapes.

## 2a. A plain list

Write one name per line to `packs/<id>.txt`. Git ignores this file. Then run:

```sh
npm run packs:new -- german-dishes --slugs
```

This makes `packs/german-dishes.json`. The IDs are made of the names: `Grüne Soße` becomes `grune-sosse`. Without `--slugs`, the names are looked up in Wikidata as described below. That is better if most items have an entry there, as QIDs are unambiguous.

Go on with [groups and colours](#groups-and-colours), or [check it](#3-check-it).

## 2b. Places as dots

You need the QIDs (the IDs in Wikidata) of a kind of place and of an area. Search for both on <https://www.wikidata.org>: "national park" is `Q46169`, Austria is `Q40`. Then:

```console
$ npm run packs:new -- austrian-parks --class Q46169 --in Q40
Looking for "national park" in "Austria". This may take a minute.
Created packs/austrian-parks.txt with 9 items.

To decide:
  Q123614565 has no name in "en". Write one before the QID, or remove the line:
    … | Q123614565
    https://www.wikidata.org/wiki/Q123614565
  …
Nothing written yet: 2 open. Change packs/austrian-parks.txt and run this again.
```

The text file now has everything that Wikidata knows, with its description. **Go through all of it**, not only the questions: Wikidata is often incomplete, and generous about what belongs to a class.

```
Kalkalpen National Park | Q686047 # national park
National Park Thayatal | Q612901 # national park in Austria
Salzburger Lungau and Kärntner Nockberge | Q700204 # biosphere reserve in Austria
```

- Remove lines that don't belong there. Here these are the biosphere reserve and the two without a name. `CLOSED` in a comment is a hint.
- Change names as you like. Here, `National Park Thayatal` becomes `Thayatal National Park` like the others.
- Add what is missing. A name is enough.

Run the same command again. It doesn't search for everything anew, but reads your file, and writes `packs/austrian-parks.json` once nothing is open. The result has 6 parks, as many as [Nationalparks Austria](https://www.nationalparksaustria.at/en/) lists.

**With your own list of names**, write `packs/<id>.txt` yourself and run the command without `--class` and `--in`, or with them to narrow the search. A name that exactly one item has is taken, and listed under "Matched by name": check the descriptions. Otherwise you get the candidates as lines to copy:

```
"Neues Museum" is the name of 3 items. Use one of these lines:
    Neues Museum | Q157316 # Name eines der Museumsgebäude auf der Museumsinsel in Berlin
    Neues Museum | Q63532863 # Hauptgebäude des Focke-Museums in Bremen-Schwachausen
    …
```

Case and accents don't matter, and aliases work too. Other punctuation does, as Wikidata's search needs it: it finds "St. Ann's Head Lighthouse", but nothing for "St Ann's Head Lighthouse". So if a name isn't found, try it with and without dots, or open the search link.

Lines of the text file:

| Line | Meaning |
|---|---|
| `Name` | look it up |
| `Name \| Q123` | this item in Wikidata |
| `Name \| Q123 \| 13.3777, 52.5163` | with own coordinates: **longitude first**, the other way round than in most map apps |
| `Name \| -` | has no item in Wikidata, so the ID is made of the name |

More to know:

- `--language de` is for German names and descriptions.
- Once the pack exists, `--overwrite` replaces its items. Title, notes, groups and shapes stay.
- If Wikidata is busy, the command says so, waits and goes on by itself.
- If Wikidata takes too long, choose a smaller area or a more specific class.
- Answers are kept in `node_modules/.cache/packs`. Delete this folder if you have changed something in Wikidata.
- Any other selection, such as World Heritage Sites, is possible with an own query on <https://query.wikidata.org>. Put the QIDs into the text file, one per line: the names are added.

**A background** is optional. Without one, the dots are on a plain surface. For a border around them, add a script such as `packs/scripts/austrian-parks.ts`:

```ts
import { download, mapshaper, readPack, writePack } from './shared.ts'

const source =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson'
const [country] = mapshaper(3, await download(source), '-filter', 'ADM0_A3 == "AUT"')
writePack(
  {
    ...readPack('austrian-parks'),
    geometry: 'austrian-parks.geojson',
    attribution: 'Places: Wikidata (CC0). Border: made with Natural Earth.',
  },
  [
    {
      type: 'Feature',
      properties: { id: 'austria', kind: 'background' },
      geometry: country!.geometry,
    },
  ],
)
```

Add `"packs:build:austrian-parks": "node packs/scripts/austrian-parks.ts"` to `package.json` and run it with `npm run packs:build:austrian-parks`. `npm run packs:build` then includes it. It reads the pack and only changes the background and the credit, so it can run again at any time.

Natural Earth has these files for borders, all at the same address:

| File | Has | Filter, for example |
|---|---|---|
| `ne_50m_admin_0_countries.geojson` | countries | `ADM0_A3 == "AUT"` |
| `ne_10m_admin_0_map_units.geojson` | also parts of countries, such as Wales | `GU_A3 == "WLS"` |
| `ne_10m_admin_1_states_provinces.geojson` | states and provinces | `iso_3166_2 == "AT-7"` |

Everything outside the background looks like water. If that misleads, add the neighbours as further features. For Wales, these are England and, across the sea, Ireland:

```ts
const lands = mapshaper(
  3,
  await download(source),
  ...['-filter', '["WLS", "ENG", "IRL"].includes(GU_A3)'],
  ...['-simplify', 'weighted', 'keep-shapes', '30%', '-clean'],
)
// In writePack:
lands.map(({ geometry, properties }) => ({
  type: 'Feature',
  properties: { id: properties.GU_A3 as string, kind: 'background' },
  geometry,
}))
```

## 2c. Areas

**Find boundaries:**

| Source | Good for | Licence |
|---|---|---|
| [Natural Earth](https://www.naturalearthdata.com/downloads/) | countries, states and provinces of the whole world, with QIDs. Less precise, and some provinces are out of date | public domain |
| Mapping or statistics agency of the country, such as the [BKG](https://gdz.bkg.bund.de) for Germany | official and current boundaries | differs, often with credit |
| [GISCO](https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units) (Eurostat) | regions of Europe (NUTS). These are for statistics and not always what people call a region | only non-commercial, with credit. Prefer another source |

Prefer files made for small scales (1:1 million or less): they are smaller and already simplified well. Use the address of a fixed version, so that the result stays the same.

To see which fields a GeoJSON file has, with the values of its first shape:

```sh
curl -sL <address> | npx --yes mapshaper@0.8.23 - -filter 'adm0_a3 == "ITA"' -info
```

Leave out `-filter …` if you don't know the fields yet. With `-o - format=csv` instead of `-info`, you get the fields of all shapes as a table. Download zipped shapefiles first, and give the file name instead of `-`. To look at the shapes, drop the file on <https://mapshaper.org>.

**Write a script.** This is a complete one, for the states of Austria:

```ts
// States of Austria, from Natural Earth (public domain).
import { byName, download, mapshaper, writePack } from './shared.ts'

// A fixed version, so that the result stays the same.
const source =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson'

const shapes = mapshaper(
  3,
  await download(source),
  ...['-filter', 'adm0_a3 == "AUT"'],
  ...['-simplify', 'weighted', 'keep-shapes', '40%', '-clean'],
)
const states = shapes
  .map(({ geometry, properties }) => ({
    id: properties.wikidataid as string,
    name: properties.name_en as string,
    geometry,
  }))
  .sort(byName('en'))

writePack(
  {
    id: 'austrian-states',
    version: 1,
    title: 'Austrian states',
    description: `The ${states.length} states of Austria`,
    asOf: '2027-01',
    geometry: 'austrian-states.geojson',
    attribution: 'Made with Natural Earth.',
    items: states.map(({ id, name }) => ({ id, name })),
  },
  states.map(({ id, geometry }) => ({ type: 'Feature', properties: { id }, geometry })),
)
```

Save it as `packs/scripts/austria.ts`, add `"packs:build:austria": "node packs/scripts/austria.ts"` to `package.json`, and run it:

```console
$ npm run packs:build:austria
austrian-states: 9 items, 9 features
```

`mapshaper` takes the same commands as the [program of this name](https://github.com/mbloch/mapshaper/wiki/Command-Reference) and is downloaded on first use. Often needed:

- `-proj wgs84` if the source isn't in degrees. `packs:check` notices that.
- `-dissolve` to merge smaller areas, see below.
- No QIDs in the source? Match by an official code, see below. Avoid matching by name.
- Areas that are too small to tap need `coords` as well. `packs/scripts/countries.ts` shows how.
- Land that isn't on the list, but belongs on the map: `kind: 'background'`.

**Merging areas and finding QIDs.** Natural Earth has the provinces of Italy, but not its regions. `-dissolve` merges all areas with the same value of a field. It drops all other fields, unless `copy-fields` names them. So merge by the code and copy the name:

```ts
const shapes = mapshaper(
  3,
  await download(source),
  ...['-filter', 'adm0_a3 == "ITA"', '-dissolve', 'region_cod', 'copy-fields=region'],
  ...['-simplify', 'weighted', 'keep-shapes', '20%', '-clean'],
)
/** Natural Earth has these in English, but the others in Italian. */
const names: Record<string, string> = { 'IT-75': 'Puglia', 'IT-82': 'Sicilia' }

// P300 is the property for ISO 3166-2 codes in Wikidata.
const qidByCode = await wikidataByCode('P300')
const regions = shapes
  .map(({ geometry, properties }) => {
    const code = properties.region_cod as string
    return { id: qidByCode(code), name: names[code] ?? (properties.region as string), geometry }
  })
  .sort(byName('it'))
```

- `wikidataByCode` is asynchronous and returns a function that gives the QID of a code. That function fails if there is none or more than one. Then look it up yourself and pass it as an exception: `wikidataByCode('P440', { '06415': 'Q3802' })`. `packs/scripts/germany.ts` does this.
- Look at all names. After merging, and if the source mixes languages, a few often need a table by hand like `names` above. `packs/scripts/countries.ts` and `packs/scripts/germany.ts` have one too.

**How much detail?** Everyone downloads the shapes of all packs on the first visit, also those who never open the map. All packs together have about 250 KB compressed now. `packs:check` shows the size. Aim for 30 KB for a few dozen areas and at most 100 KB for hundreds. Lower the percentage of `-simplify` until you see it at the zoom level of a whole screen, then go back a step. Three decimals (the first argument of `mapshaper`) are about 100 m and enough for anything bigger than a city.

## Groups and colours

`groups` are optional. They become cards with an own progress bar that filter the list, or headings that unfold if there are `regions`. Use them for 3 to 20 groups that people know, such as states or continents. Nobody loses ticks if groups change later.

- For a few groups, edit the JSON. For many, make them in a script, as in `packs/scripts/countries.ts`.
- `packs:check` tells if an item is in no group or a colour is hard to read. Dark colours with white text work best. Light ones need `"textColor": "#111111"`. In a script, `textColor(color)` does this.
- Use official colours where there are any, such as those of lines. Otherwise choose ones that are easy to tell apart.

## Topics and regions

Both are optional. With `topics`, every item gets a page where people write notes, which suits places that you explore for weeks, such as countries, but not stations. Three or four topics are enough, as people can add own ones. `regions` need topics: with them, the list unfolds from groups to regions to items, and people can also write notes about a region, such as Southeast Asia. Each item belongs to exactly one group then, and to one region at most, and each region lies in one group. A group that is one region as a whole gets no extra level. IDs of regions are as permanent as item IDs, as notes refer to them. So decide on them before publishing. Copy the fields from `countries.json`, or make them in a script as in `packs/scripts/countries.ts`. Check that the links to Wikipedia and Wikivoyage work, and set `"noWikivoyage": true` where that page is missing.

## 3. Check it

1. Edit `title`, `description` and `notes` in the JSON, or in the script if there is one.
2. `npm run packs:check -- <id>` checks the pack without network. Errors must be fixed. Warnings may be fine, but need a reason.
3. Compare with the official list: the number of items first, then the names. Doing this one by one is worth it, as ticks depend on it.
4. Look at it with `npm run dev`. Create a new list with the pack. Try the search, every group, and the map on a narrow window: zoom in, tap the smallest places, and look for dots in the wrong country.
5. Add sources, decisions and what you compared with to [`README.md`](README.md). For a region, you can also add its limits to `bounds` in `src/packs/__tests__/packs.spec.ts`, which finds misplaced items later.

## 4. Publish it

**The IDs of items, regions and the pack are permanent from here on.** Ticks and notes only refer to them. Before this step, everything can still be changed or deleted.

```sh
npm run packs:publish-ids   # records the IDs in src/packs/__tests__/published-ids.json
npm run format              # puts scripts and package.json into the usual format
npm run check               # everything that CI checks
```

`packs:publish-ids` takes all packs in the folder, so remove experiments first. It says how many IDs are new in each pack. Look at the diff, then commit the pack, its shapes, its script and `published-ids.json` together. Change `README.md` (packs so far) as well.

**Published too early?** As long as nothing was pushed, you can go back, also after a commit. Then correct the pack and publish again:

```sh
git restore --source=origin/main src/packs/__tests__/published-ids.json
```

After a push to `main`, CI runs the same checks and puts the app online. It never builds packs or asks Wikidata: what is committed counts. The app then offers a reload to everyone. The new pack isn't in existing lists: people add it by editing a list.

## 5. Change it later

Edit the JSON, or the script if there is one. Increase `version`, update `asOf`, then run `packs:check`, and `packs:publish-ids` if there are new items.

| Change | What to do |
|---|---|
| New name | Change only `name`. The ID stays, even if it is a slug of the old name |
| New item | Add it, also to its group. Get QID and coordinates from its page in Wikidata |
| Item no longer exists | Add `"retired": true`. It stays in the file, and ticks stay visible. It needs no shape anymore |
| Two items become one | Retire both and add the new one. Or keep one of them, if most people would say it is the same |
| Wrong QID as ID | Leave it. If it matters, retire the item and add the right one, but its ticks don't move |
| Wrong coordinates | Correct them in Wikidata too, so that they don't come back |
| New version of the boundaries | Change the address in the script. If an area is gone, the script refuses until the retired item is in `items` |
