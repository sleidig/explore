# List packs

**To make a new one, follow the [guide](GUIDE.md).** This file explains the fields and the data of the existing packs.

Each `*.json` file is one list pack (format: see the main `README.md`, section "List packs"). A `*.geojson` file of the same name has its shapes for the map, one feature per line.

`npm run packs:build` rebuilds everything with the scripts in `packs/scripts/`. They refuse to write a pack that breaks the rules in `packs/scripts/rules.ts`, such as one that lacks a published item. `npm run packs:check` checks the same. Running them again gives the same files unless a source has changed, so look at the diff.

## Fields

| Field | Notes |
|---|---|
| `id`, `version`, `title`, `description` | Pack identity; bump `version` when items change |
| `asOf` | Month the data was last verified (`YYYY-MM`) |
| `notes` | Free-text caveats about scope and accuracy |
| `geometry`, `attribution` | File with the shapes; credit for the sources |
| `groups[]` | `id`, `name`, `color`, optional `textColor` (for light colours), `items` = item IDs, for lines **in route order** (terminus to terminus) |
| `topics[]` | `id`, `name`, optional `hint`. With topics, every item has a page for notes |
| `regions[]` | `id`, `name`, `items`; optional `wikidata`, `noWikivoyage`. Each can have notes too. Needs `topics`, and every item in exactly one group |
| `items[]` | `id`, `name`; optional `coords`, `wikidata`, `noWikivoyage`, `retired` |

Pages link to Wikipedia and Wikivoyage by QID: `wikidata` if there is one, otherwise the ID. `noWikivoyage: true` means that Wikivoyage has no page for it. An item is in one region at most, and region IDs are permanent slugs that no item has.

Item IDs of the Berlin packs are slugs of the station name: lowercase, diacritics stripped, `ß` → `ss`, non-alphanumerics → `-` (e.g. `Rüdesheimer Platz` → `rudesheimer-platz`). All other packs use Wikidata QIDs. IDs are unique within a pack only, and stay the same when a name changes.

## Sources and licences

| Data | Source | Licence |
|---|---|---|
| QIDs, station coordinates | Wikidata | CC0 |
| Berlin boundary | Geoportal Berlin, ALKIS | dl-de/zero-2-0 |
| Countries | Natural Earth 5.1.2, 1:50m | Public domain |
| German states and districts | BKG, VG2500, as of 1 January 2026 | dl-de/by-2-0 |

The BKG licence demands the credit in `attribution` wherever the shapes are shown, including that they were changed. On a website, "BKG" and "dl-de/by-2-0" should link to the addresses given there. The year is that of the last download.

OpenStreetMap is only used to compare station coordinates. Nothing from it is stored, as that would bring its licence (ODbL) with it.

## Berlin packs

Names, lines and their order are curated by hand in the JSON files; `packs/scripts/berlin.ts` adds the rest. A new station needs only ID and name: the script finds its QID by name, or asks for it if that is ambiguous.

### `berlin-ubahn.json` — 175 stations, U1–U9
- 175 unique stations matches the official network size.
- Includes the U5 extension stations (Unter den Linden, Museumsinsel, Rotes Rathaus, opened 2020–21) and current names such as `Freie Universität (Thielplatz)`, `Kienberg (Gärten der Welt)`, `Kochstraße/Checkpoint Charlie`.
- `Anton-Wilhelm-Amo-Straße` = former Mohrenstraße (renamed 2025). Its ID stays `mohrenstrasse`.
- Not included: U3 extension Krumme Lanke → Mexikoplatz (under construction, opening planned around 2030).

### `berlin-sbahn.json` — 132 stations within Berlin
- The network has 168 stations, 36 of them in Brandenburg; this pack covers the 132 inside the city limits (Ahrensfelde counted as Berlin).
- Station set cross-checked one by one against https://berlin.kauperts.de/adressen/s-bahnhoefe/ — exact match.
- `Johannisthal` = former Betriebsbahnhof Schöneweide (renamed Dec 2023), `Messe Nord/ZOB` = former Messe Nord/ICC (renamed Dec 2024, ID stays `messe-nord-icc`). Both `Yorckstraße` and `Yorckstraße (Großgörschenstraße)` are separate stations.
- **Line membership is simplified**: ring as one group `S41/S42`; S15, S26, S85 and short-route variants omitted.

### How verified (January 2027)
- Every station has its own QID, for the U- or S-Bahn part of an interchange where Wikidata has one, and lies inside the city boundary.
- Coordinates are at most 200 m from the mean of the stops in OpenStreetMap (median 25 m; platforms are long). The one exception is the S-Bahn station Karl-Bonhoeffer-Nervenklinik with 234 m: Wikidata has the eastern end of the station.
- The order of all lines was compared with the routes in OpenStreetMap, except for S45, which has none there: no wrong stop or order. S47 continues to Südkreuz and S75 to Ostbahnhof there, which the groups leave out.
- Lines on the map are straight from station to station, so S9 passes Ostkreuz at a distance.

## `countries.json` — 197 countries
- 193 UN members, the 2 observer states (Vatican City, Palestine), Taiwan and Kosovo. Compared with Wikidata's list of UN members: same QIDs. For Denmark and the Netherlands, the QID is that of the country, not of the kingdom with its overseas parts.
- Names are the common English ones from Natural Earth, with a few changes in the script.
- Groups are continents, one per country, following the UN regions (so Turkey, Cyprus and the Caucasus are in Asia, Russia in Europe). Only `groups` and `groupOf` in `packs/scripts/countries.ts` define them; progress doesn't depend on groups.
- **Regions** are the 22 subregions of the UN (M49), from `SUBREGION` in Natural Earth, with common names such as "Southeast Asia" for "South-eastern Asia" or "Central Africa" for "Middle Africa". Compared with the [list of the UN](https://unstats.un.org/unsd/methodology/m49/overview/) in January 2027, country by country: all 195 are the same. Taiwan and Kosovo aren't in that list. They are in East Asia and Southern Europe, as in Natural Earth. Each region lies within one continent.
- **Links**: in January 2027, every country and region had a page in the English Wikipedia, and all but four in Wikivoyage. West Asia, Northern Europe, Western Europe and Northern America have `noWikivoyage`. Southern Europe leads to "Mediterranean Europe" there. Palestine has `wikidata`, as its ID is the QID of the geographic region, which Wikivoyage doesn't have.
- **Territories**: what Natural Earth has separately, such as Greenland, Puerto Rico or New Caledonia, is background and can't be ticked. What it counts as part of the country stays there, such as French Guiana, Svalbard or Hawaii. Hong Kong and Macau belong to China, and Åland to Finland.
- **Disputed areas**: Natural Earth shows who controls an area. Changed to follow the UN: Crimea is in Ukraine, the Golan Heights in Syria, Northern Cyprus in Cyprus and Somaliland in Somalia. Western Sahara and the Siachen Glacier are background, like Antarctica. Everything else, such as Kashmir, is as in Natural Earth.
- Countries below 10,000 km² have `coords` for a dot. Many small islands are lost in simplifying, but every country keeps a shape.

## `german-states.json`, `german-districts.json` — 16 states, 401 districts
- 294 Landkreise (including Kreise and similar) and 107 kreisfreie Städte. It was 400 until Hanau left the Main-Kinzig-Kreis on 1 January 2026.
- Codes and names compared with the Gemeindeverzeichnis of the Federal Statistical Office as of 30 September 2026: all 401 match. No later change is known.
- QIDs are matched by the official district code. Hanau isn't there yet and is set in the script. Checked by location: the coordinates in Wikidata lie in the shape, or, for six districts, in or next to the city that they surround.
- Names are the official ones with abbreviations written out (`Neumarkt in der Oberpfalz`). "(Stadt)" or "(Landkreis)" is added where a city and its district share a name.
- VG2500 is made for small scales and has no sea areas. When zooming in far, boundaries are only approximate.
