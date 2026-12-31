# List packs

Each `*.json` file is one list pack (format: see the main `README.md`, section "List packs").

## Fields used so far

| Field | Notes |
|---|---|
| `id`, `version`, `title`, `description` | Pack identity; bump `version` when items change |
| `asOf` | Month the data was last verified (`YYYY-MM`) |
| `notes` | Free-text caveats about scope and accuracy |
| `groups[]` | `id`, `name`, `color`, optional `textColor` (for light colours), `items` = item IDs **in route order** (terminus to terminus) |
| `items[]` | `id` (stable slug), `name`; later optional `coords`, `wikidata`, `retired` |

Item IDs are slugs of the station name: lowercase, diacritics stripped, `ß` → `ss`, non-alphanumerics → `-` (e.g. `Rüdesheimer Platz` → `rudesheimer-platz`, `Messe Nord/ICC` → `messe-nord-icc`). They are unique within a pack only.

## Berlin packs (Dec 2026)

### `berlin-ubahn.json` — 175 stations, U1–U9
- Hand-curated line by line; 175 unique stations matches the official network size.
- Includes the U5 extension stations (Unter den Linden, Museumsinsel, Rotes Rathaus, opened 2020–21) and current names such as `Freie Universität (Thielplatz)`, `Kienberg (Gärten der Welt)`, `Kochstraße/Checkpoint Charlie`.
- `Anton-Wilhelm-Amo-Straße` = former Mohrenstraße (renamed 2025). Its ID stays `mohrenstrasse`.
- Not included: U3 extension Krumme Lanke → Mexikoplatz (under construction, opening planned around 2030).

### `berlin-sbahn.json` — 132 stations within Berlin
- The network has 168 stations, 36 of them in Brandenburg; this pack covers the 132 inside the city limits (Ahrensfelde counted as Berlin).
- Station set cross-checked one by one against https://berlin.kauperts.de/adressen/s-bahnhoefe/ — exact match.
- `Johannisthal` = former Betriebsbahnhof Schöneweide (renamed Dec 2023). Both `Yorckstraße` and `Yorckstraße (Großgörschenstraße)` are separate stations.
- **Line membership is simplified**: ring as one group `S41/S42`; S85, S26 and short-route variants omitted. Station list is complete; groups are approximate and may need correction against the current S-Bahn network map.

### Possible improvements
- Add `coords` and `wikidata` per station (e.g. via a Wikidata SPARQL query for Berlin U-/S-Bahn stations) to enable a map view, then put that query into `packs/scripts/`.
- Verify S-Bahn line groups against the official network map.
