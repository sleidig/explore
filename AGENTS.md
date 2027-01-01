# Agent guide

Context for AI agents (and humans) continuing work on this repo. Read `README.md` for the architecture; this file holds the decisions behind it, UX learnings from the prototype, and conventions.

## Project in one paragraph

A hobby project: an offline-first web app to tick off places you have explored (Berlin U-/S-Bahn stations first, later countries and regions of the world). Two friends maintain **one joint list** together and sync when convenient. No backend, no accounts. Built with **Vue 3 + TypeScript** (the owner knows Angular well and picked Vue deliberately to learn a new framework, so prefer idiomatic Vue: `<script setup lang="ts">`, composables, Pinia — not Angular-style patterns ported over).

## Decisions so far (and why)

| Decision | Reason | Rejected alternatives |
|---|---|---|
| Lists are data ("list packs", `packs/*.json`), app is generic | Adding a list must not require code | One-off pages per list (fine for 1–2 lists, the prototype did this) |
| Progress in a **Yjs** doc, persisted with `y-indexeddb` | Offline-first, CRDT merge for free, use an existing package rather than custom sync | Automerge (fine too, more server-leaning), RxDB/PouchDB (need a server), hand-rolled event log / LWW map |
| **One joint list** per "space", shared by a few people | Owner's explicit aim: "jointly update and maintain the list" | Separate per-person lists (tried in prototype, not what's wanted) |
| Sync: live **Trystero** when both are online, plus **export/import file or link** | Being online at the same time or syncing explicitly is acceptable; no server to run. Trystero signals through public Nostr relays, with a fixed list of them, as devices only meet on relays that both use. File/link stays as the fallback | y-webrtc (its public signaling servers are down), CouchDB (hosting), Nextcloud Tables API (server-backed, not offline-first, rough API), Nextcloud WebDAV from the browser (CORS/auth issues), TURN server (see below) |
| **Without a direct connection, sync through the same Nostr relays**, encrypted with a key from the list's secret (`sync/relayed.ts`) | Live sync has to work between two phones on mobile data. Needs no new server and no account | TURN server (needs hosting or an account, and its credentials would be public in a static app), storing changes on relays so that people needn't be online together (possible later, but leaves data there) |
| Live sync is **off until an invite is shared or a list joined**, per list and device | It shows the IP address to public servers, so say so first | Always on |
| **Own small sync protocol** on top of Yjs (`sync/exchange.ts`), also for tabs | Has to check updates before applying them, and never touch a list that waits for its first data | y-protocols/sync (applies everything at once), separate code for tabs |
| **QR invites hold ID, secret and name only** | The content would make the code too dense. It follows by live sync | Whole list in the code |
| **`qr`** for showing and scanning codes | One small package without dependencies for both; iPhones have no `BarcodeDetector` | jsQR (unmaintained, scans only), zxing-wasm (about 1 MB) |
| Each space has its **own Yjs doc and IndexedDB database**; `localStorage` only has a registry of IDs | Lists can't mix; deleting one is simple | One database for everything |
| Every export contains the space `secret`, so **any file or link is a full invite** | One concept for backup, sync and invite. The UI says so | Separate invites and backups |
| **Imports are untrusted**: check, load into a temporary doc, preview, then merge | A Yjs merge can't be undone | Merging directly; a snapshot before each merge (an export is the backup) |
| Exported files are `.txt`; no `accept` on the file input | Chrome refuses to share `.json`; iOS greys out files it doesn't recognise | `.json` |
| No migrations while in **alpha**: the storage format may change and ticks may be lost | Owner's call; keeps the code small | Migration code |
| Hosting on **GitHub Pages**, deployed by GitHub Actions from `main` | Static files only, free; publishes exactly the build that passed the tests | Deploying from a branch (built files in git, not tied to the checks) |
| **Relative base** (`base: './'`) and **hash routing** | One build works in a subfolder and at the root of a domain; needs no 404 fallback; keeps invite secrets out of server logs | Fixed base path (rebuild when the address changes), history routing |
| The address is **https://explore.sleidig.de** (custom domain on GitHub Pages) | Independent of where the app is hosted; browser storage belongs to the address, so it must stay the same | `sleidig.github.io/explore/` (now redirects) |
| App updates **ask before reloading** (`registerType: 'prompt'`) | Never interrupts someone who is ticking items | `autoUpdate` (reloads mid-use) |
| Entries have an **optional local time** (`time`), without raising `schemaVersion` | Older apps ignore it. Local like `date`, so that both always belong to the same day | UTC timestamp (may fall on another day than `date`) |
| **Timeline and recent changes are two pages** behind one link and a switch | A story has no unticks and edits, a log needs them. One link keeps the header simple | One page with a filter, two links in the header |
| **Recent changes = latest state** of each tick, note and focus | The document has no history, and doesn't grow | History log |
| Messages about others' changes go by the **Yjs transaction origin and device ID** (`isFromOthers`) | Nicknames can be equal or missing | Comparing `by` |
| **Messages wait while undo is offered**, and 1 s longer; then one message sums up everything | Nothing may move or replace "Undo", or take its place just before a late tap | Stacking them, a queue |
| Map with **MapLibre and the shapes of the packs only**: no tiles, remote styles, fonts or icons | Works offline, and no server learns where someone looks. Fast with 400 detailed areas | Online tiles (network, privacy, terms of use), Leaflet/SVG (slow with this many shapes), bundled tiles (too big) |
| The map is a **part of the list view** (`?view=map`), not an own view | Shares header, filters and search; back button, reload and changing the pack just work | Own route, stored setting |
| On the map, **a tap only selects**; ticking needs the button in the panel | Places are small and close together, so mis-taps are likely | Ticking directly |
| **Map code and shapes are precached** (about 670 KB compressed) | A map that was never opened must work offline | Caching on first use |
| Map tests use an **own build with small packs** (`e2e/packs/`) | Known positions for taps and colours, independent of real data, which stays out of the real build | Test hooks in the app |
| Disputed areas in `countries.json`: **a few changed to follow the UN** (listed in `packs/README.md`), the rest as in Natural Earth | Confirmed by the owner | Natural Earth unchanged, which shows who controls an area |
| No clock-skew handling, no accounts | Hobby project — don't over-engineer | Hybrid logical clocks, auth |
| Notes are **dated entries**, each with an author and a random ID | A journal shows who explored what and when, and two people who write at the same time both keep their text | One text per topic, as in a wiki: a merge keeps only one version, or needs an editor for shared text |
| **Own topics by name**, which exist while they have notes | Nothing to store, sync or clean up. Names that differ in case or accents are the same topic | A list of topics in the document |
| **Regions of the UN** (M49) with common names, next to the **continents**, which stay the groups of the list | Regions have notes of their own. As groups, 22 cards would be too many, and everyone knows the continents | Regions as groups; own regions, which would be a matter of taste |
| With regions, the list is **one outline that unfolds**: continents, regions, countries. Notes about a region are in it | Owner: "so many layers to click through", and each behaved differently. Now there is one rule, and it is always clear where you are | Region pages with the continents as a filter (confusing: a region only showed once a continent was picked); a panel sliding over the list (the layers stay, and it is awkward for writing on iPhones) |
| Links to regions are an **address that the list consumes** (`?region=`) | The same link works from everywhere, also twice, and going back leads to where someone was | Keeping it in the address (going back would unfold and scroll again) |
| **"Now" is a view next to "All" and "Map"**, and opens first if something is in focus. Decided once, then part of the address | Everyday use is a note about what is being explored. With the address, back, reload and pages just work | A box above the list (one more layer to the note); always starting with the list; a stored setting |
| **Unsaved notes are shared** by all places that show a subject (`useNoteForms`) | The list stays alive behind a page, so both can have the same form open | Each place reads them only once (they would overwrite each other) |
| Topics and regions are **data in the pack** | The app stays generic: any pack can have pages | Code for countries only |
| **Joplin later**, if at all (owner: "not yet") | Notes in the app are enough for now | Linking or syncing with Joplin |
| **Several things can be explored at once**, and this is independent of ticks and notes | Owner: months in one region, with one country after another inside it. What is explored can stay in focus | One current country; ending it with the tick |
| Notes and focus came **without a new schema version** | Older versions keep the maps and pass them on, which a test proves | Raising it, which would stop sync until everyone has updated |
| Stable item IDs (slugs, or Wikidata QIDs for new packs) | Progress references IDs; renames must not lose progress | Using display names as keys |

Prior art checked (Dec 2026): AdventureLog (self-hosted Django/Svelte travel tracker with countries/regions; heavy, server-based, no custom lists), goto-eof/been (countries only), pfalcon/visited_places (static D3 map, inactive), Mapsake (iOS, local-first, countries only). None is a generic offline-first checklist with peer sync.

## UX learnings from the prototype

A working single-file prototype exists at `docs/prototype/berlin-checklist.html` (built as a Claude artifact; outside claude.ai it falls back to localStorage). It's the UX reference for the list view. What worked and was asked for:

- **Mobile first.** The owner used it on a phone. Large tap targets (≥44px rows/buttons), 16px inputs (prevents iOS zoom), sticky search/filter bar.
- **Header = progress.** Big "N of M explored" count plus a progress bar, on a coloured band in transit-sign style (BVG dark blue `#0d3b70`, yellow `#f0d722` accent).
- **Per-line progress cards double as filters.** Each line shows a badge in its official colour, `done / total` and a mini bar; tapping filters the list to that line in line order; tapping again clears.
- **Network tabs.** U-Bahn and S-Bahn are separate tabs (one pack each), with an overall "x of 307" line. Stations on both networks (e.g. Alexanderplatz) are ticked separately per network — keep packs independent.
- **List controls:** search (diacritic-insensitive: "schonhauser" and "ß"→"ss" match), "Hide explored", "A–Z" vs line order.
- **Item row:** checkbox, station name in a condensed bold face (Barlow Condensed), line badges for every line serving it (interchanges show several), "Explored 12 Dec 2026" under the name once ticked, ticked rows struck through and muted.
- **Undo toast** for 5 s after every tick/untick — cheap insurance against mis-taps on a phone.
- **Overview of lists** behind "‹ All lists"; a first visit still lands directly in a usable list. Rows say "by Alex" if a nickname is set (optional, asked when first sharing or joining).
- **The way to a page is an own target** at the end of the row (arrow, with the number of notes), apart from the tick. The link back names where it leads.
- **Sync status line** in the header ("Saved on this device only" / "Connected with …") so users know where their data lives.
- **"Now"** is for every day: open the app and add a note with one tap. So each topic in focus has its latest notes and "Add note" right there, and what is rarely needed is small ("End focus", "Add topic", links). Each name folds with the chevron on the left, and the arrow on the right leads to the page, as in the list.
- **Nothing changes by itself while someone is looking** at "Now": the view stays, what others end stays until leaving, and what they add is folded so that it doesn't push the rest down.
- Say "focus", not "exploring": that sounds like the tick "Explored".
- **Outline** (packs with regions): a chevron that turns on the left unfolds in place, an arrow on the right leads to a page. Keep these two apart. The heading of an open region sticks below the search, and stays in view when it is folded there. A search never changes what is unfolded afterwards.
- **"Timeline"** is linked next to the sync status, and "Recent changes" from there and from the message about changes by others. The message goes away by itself after 8 s, but not while the app is in the background. It opens the page if it is about one country or region only, and there is none about a note that appears in view.
- **Changing the date of a tick** is an edge case, so it is only on the page of a place and, for places without one, in the timeline. Keep it out of the list, the map and "Now".
- **Map:** fills what is left of the first screen, as one-finger dragging has to move the map. Header and filters are more compact there, and a strip beside the map always stays free for scrolling the page. Asking for two fingers instead would be tedious for a main view.
- **Map panel** at the bottom, with toasts above it: a new toast must not move the button that was just tapped. The map moves up if the panel would cover the tapped place.
- **Going to a group** leaves out a single huge place among many: with all of Russia in view, the rest of Europe would be tiny.
- **Badge contrast:** light line colours (U4 yellow, S45–S47 tan) need dark text — packs carry `textColor` for these.
- Dark mode via `light-dark()` CSS colours; respect `prefers-reduced-motion`.

## Data notes

See `packs/README.md` for pack format details, sources and how the packs were verified.

**To make or change a list pack, follow [`packs/GUIDE.md`](packs/GUIDE.md)** and run `npm run packs:check`. The rules are only in `packs/scripts/rules.ts`. Ask the owner about the scope of a list before publishing its IDs.

## Conventions

- Read shared documents only through the tolerant functions in `src/sync/space.ts`: their content may come from others.
- Pages of a list are children of `SpaceView` in the router. It opens and closes the list, so live sync stays connected between them.
- `ListView` is kept alive while another page of the list is shown, and in it "Now" and the list while the other one is. So their effects still run there, and what they teleport has to be hidden. `TimelineView` is kept alive too, for what is unfolded.
- What sticks at the top has its height in `--controls` (`PackList.vue`). Change it together with `ListControls.vue`, as scrolling and the focus rely on it.
- Anything set on the MapLibre map from outside its style, like feature states, is lost when the browser takes away the graphics memory. Set it again on `style.load`.
- TypeScript strict mode; Vue SFCs with `<script setup lang="ts">`.
- Keep pack JSON human-diffable (2-space indent, one item per entry).
- Never change a published item or region `id`; retire items with `"retired": true` instead of deleting.
- Prefer small, well-known dependencies; ask before adding anything that needs a server.
