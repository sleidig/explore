# explore

A small, offline-first app for **exploration checklists**: tick off every U-Bahn station in Berlin, every country of the world, every region of a country — and keep the list together with a friend.

> Status: live as a test version at <https://explore.sleidig.de>: Berlin U- and S-Bahn, countries of the world, German states and districts as checklists with maps, and pages with notes about countries and regions. It works offline, can be installed, and keeps several lists that sync live between devices, or by file or link. Ticks and notes may still be lost: keep a backup by sharing a list as a file. For what is next, see the [roadmap](#roadmap).
>
> Continuing this work (human or agent)? Read [`AGENTS.md`](AGENTS.md) for decisions, UX learnings and conventions. A working single-file UX prototype is in [`docs/prototype/`](docs/prototype/berlin-checklist.html).

## Goals

- **Generic**: one app, many lists. A new list is a data file, not new code.
- **Offline-first**: works fully without a network; data lives on the device.
- **Shared lists**: two (or a few) people maintain *one* joint list and sync when convenient.
- **No backend to run**: no accounts, no database server. Syncing live when both are online, or explicitly by file/link, is fine.
- **Hobby-sized**: prefer proven libraries over custom sync logic; don't over-engineer.

## Non-goals

- Real-time multi-user collaboration at scale, user accounts, permissions.
- Exact conflict semantics. If two people change the same item while offline, one of the changes wins, not necessarily the later one. Good enough.
- Trip planning, photos, location tracking (see [AdventureLog](https://github.com/seanmorley15/AdventureLog) for that).

## Overview

```mermaid
flowchart LR
  subgraph Device A
    UI_A[Vue PWA] --> S_A[Progress store<br/>Yjs doc]
    S_A <--> IDB_A[(IndexedDB<br/>y-indexeddb)]
    P[List packs<br/>static JSON] --> UI_A
  end
  subgraph Device B
    UI_B[Vue PWA] --> S_B[Progress store<br/>Yjs doc]
    S_B <--> IDB_B[(IndexedDB)]
  end
  S_A <-- live: WebRTC, direct --> S_B
  S_A -. export update file / link .-> F[(Messenger, Nextcloud folder, …)]
  F -. import .-> S_B
  S_A <-. find each other .-> R[Public Nostr relays]
  R <-.-> S_B
```

Two strictly separated kinds of data:

| | List packs | Progress |
|---|---|---|
| What | Reference data: stations, countries, regions | Who ticked what, when; notes |
| Changes | Rarely, by the developer | Constantly, by users |
| Storage | Static JSON shipped with the app (or loaded by URL) | Yjs document in IndexedDB |
| Synced | No (versioned with the app) | Yes |

## List packs

A list pack is a JSON file describing the items to explore. Items have **stable IDs** — progress refers to items by pack ID + item ID only, so renaming or correcting an item never loses progress.

```jsonc
{
  "id": "berlin-ubahn",
  "version": 3,
  "title": "Berlin U-Bahn",
  "description": "All 175 U-Bahn stations (U1–U9)",
  "asOf": "2026-12",                           // when the data was last verified
  "notes": ["…caveats about scope/accuracy…"],
  "groups": [                                  // optional: lines, continents, states …
    { "id": "u1", "name": "U1", "color": "#7DAD4C", "items": ["uhlandstrasse", "…"] },  // items in route order
    { "id": "u4", "name": "U4", "color": "#F0D722", "textColor": "#111111", "items": ["…"] }
  ],
  "items": [
    {
      "id": "warschauer-strasse",              // stable slug or Wikidata QID
      "name": "Warschauer Straße",
      "coords": [13.4491, 52.5059],            // optional [lon, lat]: a dot on the map
      "wikidata": "Q…"                         // optional Wikidata QID
    }
  ],
  "topics": [                                  // optional: every item and region has a page for notes
    { "id": "culture", "name": "Culture", "hint": "Language, film, books, music" }
  ],
  "regions": [                                 // optional, needs topics: several items with a page together
    { "id": "southeast-asia", "name": "Southeast Asia", "wikidata": "Q11708", "items": ["…"] }
  ],
  "geometry": "berlin-ubahn.geojson",           // optional, for the map
  "attribution": "Stations: Wikidata (CC0). …"  // optional: credit for the sources, plain text
}
```

`geometry` names a GeoJSON file next to the pack, as it is only loaded for the map. It is a FeatureCollection in lon/lat, and each feature has `properties.id`:

- **Areas** (countries, districts): one Polygon or MultiPolygon per item, with the item ID. Items that are too small to tap also have `coords`.
- **Lines** (stations have `coords`): `kind: "line"` and the group ID.
- **Background**: `kind: "background"`, e.g. the city boundary, or land that is not on the list.

Rules:

- `id` (pack), `items[].id` and `regions[].id` must never change once published, as ticks and notes refer to them. Region IDs differ from all item IDs of the pack. Item IDs are unique within a pack only: 27 station IDs exist in both Berlin packs. Prefer Wikidata QIDs where they exist, slugs otherwise.
- An item may belong to several groups (interchange stations), but not in packs with `regions`.
- Removed items stay in the pack with `"retired": true` so old progress still resolves. They don't count towards "N of M explored" (neither number), but existing ticks stay visible.
- `npm run packs:check` and the automated tests check every pack: unique IDs, no group references to missing items, no published ID removed, geometry that matches the items, and more (`packs/scripts/rules.ts`).
- No pack may have the ID `timeline` or `changes`: these addresses are taken by the pages about what has happened in a list.
- **New packs**: the [guide](packs/GUIDE.md) goes from the idea to the live app. `npm run packs:new` starts a pack from a list of names, or from a kind of place in an area.
- Small scripts in `packs/scripts/` build the packs from Wikidata and public boundary data, with the output committed. Sources, licences and decisions are in [`packs/README.md`](packs/README.md).

Packs so far: Berlin U-Bahn (175 stations), Berlin S-Bahn (132, within city limits), countries of the world (197, in 22 regions), German states (16) and districts (401). A first visit starts with the two Berlin packs.

## Progress store (Yjs)

Progress is a [Yjs](https://github.com/yjs/yjs) document. Yjs is a CRDT: any two copies can be merged in any order, any number of times, and converge to the same state — no custom merge code, no reliance on device clocks.

Document layout — **one Yjs doc per shared list** ("space"). A space can contain several packs, so the U-Bahn and S-Bahn tabs share one invite, one sync and one overall count:

```ts
// Y.Doc for one space, e.g. "Berlin with Alex"
meta:     Y.Map  { schemaVersion: 1, spaceId: '<uuid>', secret: '<random>', name: 'Berlin with Alex', created: '2026-12-31' }
packs:    Y.Map<packId, true>                 // enabled packs, e.g. 'berlin-ubahn', 'berlin-sbahn'
progress: Y.Map<`${packId}/${itemId}`, { done: boolean; date: string; time?: string; by: string;
            edited?: { date: string; time?: string; by: string } }>
notes:    Y.Map<'<random>', {                 // each note is one entry, and is replaced as a whole
            pack: string; subject: string;    // item or region ID; these never overlap
            topic: string;                    // topic ID of the pack, or the name of an own topic
            text: string; date: string; time?: string; by: string;
            edited?: { date: string; time?: string; by: string } }>
focus:    Y.Map<`${packId}/${item or region ID}`, { on: boolean; date: string; time?: string; by: string }>
```

- Ticking sets the item's `progress` entry; unticking replaces it with `done: false` plus who/when. Only the latest state is kept, not a history. So "Recent changes" shows the latest change of each place.
- The date of a tick can be changed. Then `date` is the day of exploring, without a `time`, `by` is still who ticked, and `edited` says who changed it and when. Unticking ends that. Older app versions just show the new date.
- `focus` is what is being explored for a while. It is written like ticks, so ending it sets `on: false`. Several can be on at once, and ticks and notes don't change it.
- `date` and `time` (`HH:MM:SS`) are local to whoever ticked, so they always fit together. Entries of older app versions have no `time`, and older versions ignore it. Malformed times are ignored, and dates in the future are listed last, as they come from a wrong clock.
- Concurrent edits to the same item: all devices converge on the same value, but it is effectively arbitrary which edit wins, not the later one. Once a device has seen a change, its next edit replaces it as expected.
- Notes have random IDs, so two people who write at the same time both keep theirs. An edit keeps author and date, and says who edited it and when. If one edits a note while another one deletes it, the note stays.
- Own topics aren't stored: one exists while it has notes. Topics are the same if their names only differ in case, accents or punctuation (`notes.ts`).
- Notes and `focus` came later than the rest, without a new `schemaVersion`: older app versions ignore these maps, but keep them and pass them on.
- `meta` is written when a space is created (and `name` when renaming), never as a default on load; otherwise a joining device could overwrite it.
- `secret` is for live sync. It is part of every export and invite, so any of them lets people join. Never log it.
- `schemaVersion` lets an app that is older than the document say "please update" instead of misreading it. Progress and notes for unknown packs or items are kept, just not shown. A topic that the pack no longer has is shown like an own one.
- `by` is a free-text nickname set per device — not an account.
- Documents also come from other people: malformed entries are skipped and texts are shortened when reading (notes: 5,000 characters). Notes are plain text and never become HTML. Only `http(s)` addresses in them become links, which show where they really lead.

A device can hold many spaces (personal list, list shared with a friend, …). Each has its own `Y.Doc` in its own IndexedDB database, `explore:<spaceId>`. `localStorage` holds what only this device needs (`explore:device`): its spaces (ID, a copy of the name, live sync on or off, when last synced), the last opened one, the nickname and a random device ID. The secret of a space is only there while waiting for its first data. Notes that someone is still writing are drafts in `explore:draft/…`, and are never shared.

Why Yjs over the alternatives:

| Option | Verdict |
|---|---|
| **Yjs** | ✅ Mature, small, framework-agnostic; ready-made IndexedDB and WebRTC providers; compact binary updates for file/link sync. |
| Automerge (+ automerge-repo) | Good fit too, nice JSON model and history; P2P less ready-made, leans towards a sync server. |
| TinyBase (MergeableStore) | Pleasant API, but smaller ecosystem. |
| RxDB / PouchDB | Full local DB, but replication expects a server (CouchDB etc.). |
| Hand-rolled event log / LWW map | Simple, but we'd own the sync protocol. |

## Sync

All channels exchange Yjs updates, so they can be mixed freely.

1. **Local persistence (always on)** — `y-indexeddb`. The app is usable offline at all times. Every change is committed at once (`sync/indexeddb.ts`), so that it isn't lost if the app is closed right after a tick.
2. **File / link (explicit)** — the whole document as `{ format, formatVersion, schemaVersion, spaceId, name, update }`, where `update` is `Y.encodeStateAsUpdate(doc)`, compressed (deflate) and base64url-encoded:
   - *File* → via the share sheet or as a download → *Import* on the other device. It is JSON, but named `.txt`: Chrome refuses to share `.json` files.
   - *Link* → `…/#/join?…` with the same content. 100 ticks take about 2,500 characters, all 307 about 6,000–7,300. Above 4,000 the app recommends the file, as Telegram allows 4,096 per message. Notes make links long: 20 notes of 200 characters or 10 of 500 already reach this limit. So with more than a few notes, the file is the better way.
   - *Import* takes a file, an opened link or a pasted link. It never merges blindly, because a Yjs merge can't be undone and would happily mix two unrelated spaces: check format, versions, size and space ID, load into a temporary doc, show a preview ("Adds 12 explored places and 3 notes"), then merge. The backup is an export.
   - Importing is idempotent; importing the same file twice does nothing. Each import goes one way, so the app offers to send your version back if you have changes that the import lacked.
3. **Live peer-to-peer** — the devices of everyone who has the list open connect directly with WebRTC and exchange changes at once. [Trystero](https://github.com/dmotz/trystero) does the connecting: devices find each other through public Nostr relays, in a room made of space ID and secret. If there is no direct connection after a few seconds, the same messages go encrypted through these relays (see [below](#without-a-direct-connection)). (y-webrtc doesn't work without an own server: its public signaling servers are down.)
   - *Off by default*, per list and per device. Sharing an invite or joining a list switches it on, the share dialog switches it off. A list that was never shared connects nowhere.
   - *Invite* → a short link `…/#/join?id=…&name=…&secret=…`, also shown as a QR code. Phone cameras can open it, and so can the scanner on the import page. It has no content: a list joined this way is empty until someone who has it is online too. Until then the app must not write anything into it.
   - *Exchange* (`sync/exchange.ts`) → both sides greet each other (schema version, nickname), send what the other one lacks, and then every change. Changes are passed on, as not all devices may reach each other.
   - *Untrusted data* → every update is tried on a copy first. Updates that are too big, damaged, or change space ID, secret or schema version never reach the list. Devices with different schema versions don't sync.
   - *Messages* → what others change is announced in the open list ("Alex explored Gleisdreieck", "Alex added a note about Vietnam", "12 changes from Alex"), except for deleted notes and for notes that appear in view. A tap leads to the page if it is all about one country or region, and otherwise to "Recent changes". Own changes, also from other tabs, and the first content of a list are not: the origin of each Yjs transaction tells them apart, not the nickname.
   - *Phones* → connects anew after sleep and network changes, and disconnects after 5 minutes in the background.
   - *Tabs* of the same browser use the same exchange through a `BroadcastChannel`, also without live sync.

### Without a direct connection

Mobile networks often don't allow direct connections, and there is no TURN server that could help. So devices then sync through the relays that they are connected with anyway (`sync/relayed.ts`, `sync/packets.ts`):

- *Presence* → every device says "I'm here" when it opens a list and every 25 seconds, and says goodbye when it leaves. If someone is there without a direct connection after 4.5 seconds, a link through the relays starts. It ends 20 seconds after a direct connection works, and comes back when that ends.
- *Encryption* → AES-GCM with a key derived from the list's secret (HKDF). Events are of a kind that relays pass on without storing it, and signed with a new random key each time.
- *Delivery* → relays may lose, repeat or reorder events. So messages are compressed, sent in parts of at most 30 KB through two relays, confirmed, and otherwise sent again through other relays. Changes within 300 ms are sent together, as relays limit the number of events.
- *Trust* → what arrives goes through the same checks as with a direct connection. Sizes and numbers are limited, also for someone who has the secret.

### What others can see

- **Relays** see your IP address, two hashes that stand for the list (always the same, so they can tell which addresses belong together, and when), and random IDs (new ones each time the list is opened). Connection details are encrypted with the list's secret. Without a direct connection, all changes go through relays too, also encrypted: they see how much is sent and when, but not what, nor any names.
- **STUN servers** (Google, Cloudflare) see your IP address, as they are asked for it.
- **People on the list** see your IP address, nickname and everything in the list, including all notes. The same goes for everyone who gets hold of an exported file or a link with the content. Anyone on the list can also edit and delete all notes.

### Limits

- Both people must have the list open at the same time. The overview of all lists doesn't connect.
- Without a direct connection, both people need a version of the app that can sync through relays (from January 2027). Otherwise the app suggests updating, the same Wi-Fi or sending a file.
- Through relays, it takes some seconds longer to connect. Someone who loses the network or whose app is ended by the phone is shown as connected for up to a minute.
- Public relays can refuse or limit traffic at any time. Lists are small: all 307 stations take about 6 KB.
- Two devices only meet on relays that both use, so never replace the whole list of relays (`sync/peers.ts`) at once.

On iPhones, an installed Home Screen app does not share storage with Safari, and a link tapped in a messenger is expected to open in Safari (to be confirmed on a real device). So the page for joining explains this there and offers to copy the link, to be pasted in the installed app. The installed app can also scan the code itself.

## Map

Packs with `geometry` or `coords` have a switch between *List* and *Map*. [MapLibre GL JS](https://maplibre.org) draws the map only from the shapes of the pack: there are no map tiles, and no style, font or icon is loaded from a server. So it works offline and nobody learns what you look at.

- Explored areas and dots are filled, the others are not. Groups and search work as in the list: what doesn't match is dimmed, and the map goes to the matches. "Hide explored" and "A–Z" only exist in the list.
- A tap opens a panel with the name and a button for ticking. The list stays the way to tick with a keyboard or screen reader, and is offered if the map can't be shown (no WebGL).
- `?view=map` in the address keeps the choice when changing the pack, reloading or going back.
- `attribution` of the pack is always shown below the map. Web addresses in it become links.
- Ticks are MapLibre *feature states*: they are redrawn at once, without processing the shapes again.

The service worker stores the map with everything else on the first visit, so that a map that was never opened works offline too. That is most of the download: about 850 KB compressed in total, of which the map library is 420 KB and the shapes are 250 KB. Shapes are built into scripts (`?raw`), as web hosts compress those, but often not `.geojson`.

## Pages with notes

In packs with `topics`, such as the countries, every item has a page (`…/<packId>/about/<ID>`) with links to Wikipedia and Wikivoyage, and dated notes by topic. Regions have the same, but in the list. Together they are a shared journal.

- With `regions`, the list is an outline: continents, in them regions, and in them countries. Tapping a heading unfolds or folds it. At first, everything is folded except what is in focus and where a note about a region isn't saved yet. This stays as it is while the list is open, also behind other pages, but isn't stored.
- The first row in a region, "About this region", unfolds its links and notes. A continent that is one region, such as South America, has no extra level.
- The search shows what it finds with its headings, and everything in a region or continent that matches. "A–Z" shows one list without headings. The map keeps the continents as a filter.
- Ways to a page: the arrow in each row, which also shows how many notes there are, and "About" on the map. Links to a region lead to `…/<packId>?region=<ID>`: the list unfolds and shows it, and then removes this from the address, so that going back works as usual. Old addresses of region pages lead there too.
- A region can't be ticked. It shows how many of its items are.
- "Set as current focus" marks what you are exploring for a while, such as a region and, one after the other, countries in it. It is marked with "Now" in the list.
- Packs with pages have a third view, **Now**, next to the list ("All") and the map. It has everything in focus, latest first and countries below their region, with the tick, the two latest notes of each topic and "Add note". The first three are unfolded. If someone else ends a focus meanwhile, it stays there until you leave the view, so that nothing disappears while you write.
- A list opens with "Now" if something is in focus, and otherwise with "All". This is decided once, and then `?view=now`, `?view=all` or `?view=map` in the address keeps it. If the address names no pack, the first one with something in focus opens.
- "Recent changes" has notes, and what the focus was set on or ended, along with the ticks. Notes that were edited are shown at the time of the edit.
- The links go through Wikidata (`Special:GoToLinkedPage`), so they only need the QID. `noWikivoyage` is set where there is no page.
- Text that isn't saved yet stays on the device until it is saved or cancelled, also after a reload. If someone else changes or deletes a note that is being edited, the form says so and keeps the text.

## Timeline and recent changes

Two pages for the whole list, with all its packs. "Timeline" in the header leads to them, and a switch at the top changes between them.

- **Timeline** tells the story: places on the day they were ticked, and notes on the day they were written, newest first by month and day. What was unticked, edited or in focus isn't there.
- A place with notes from that day is a card with their first lines, and links to the whole text. Other places are small chips, and long days show twelve of them until unfolded.
- Names are only said where they differ: "by Alex" stands for the whole day.
- It ends with the day on which the list was created (`meta.created`), unless something is older.
- **Recent changes** is the log: the latest change of each tick, note and focus.
- On both, dates that can't be right come last.
- **Dates of ticks** can be changed, for older trips: with "Change date" on the page of a country, or by tapping a place without a page in the timeline. It then moves to that day, and "Recent changes" has it at the time of the change.

## App structure (Vue 3 + TypeScript)

- **Vue 3** with `<script setup lang="ts">` single-file components, built with **Vite** (scaffold: `npm create vue@latest` with TypeScript, Router, Pinia, Vitest).
- **Pinia** for app state, **composables** for reusable logic (the Vue counterpart to Angular services).
- Installable **PWA** via `vite-plugin-pwa` for offline use and to keep iOS from evicting storage.
- Yjs ↔ Vue reactivity: observe the `Y.Map` and mirror it into a `shallowRef`, updating on each Yjs change event. Keep each `Y.Doc` out of Vue's deep reactivity (`markRaw()`, or outside Pinia state).
- **Hash routing** (`createWebHashHistory`): works on any static host without a 404 fallback and keeps invite secrets out of server logs. All app links use `#/…`.
- Static hosting only (GitHub Pages or any web server). Browser storage belongs to the web address, so changing it later would mean export and import on every device. The address is <https://explore.sleidig.de>.

```
src/
  packs/        index.ts            – finds all packs/*.json, lookup by pack ID
                filter.ts, count.ts – search, group filter, sorting, counting (plain functions)
                outline.ts          – groups with their regions and items, for the list that unfolds
                subject.ts          – what notes can be about: items and regions, and where they are
  stores/       spaces.ts (Pinia)   – lists on this device, nickname; create, edit, delete, export, import
                progress.ts         – the open list: ticks, notes, focus, undo, counts
  sync/         space.ts            – layout of the Yjs doc, schema version, tolerant reading
                indexeddb.ts        – y-indexeddb provider, one database per space
                envelope.ts         – file and link format, checks on import
                compare.ts          – differences between two states, for previews
                invite.ts           – short link for QR codes
                exchange.ts         – keeps a document in sync over any transport, checks what arrives
                tabs.ts, peers.ts   – transports: other tabs, other devices (Trystero, loaded on demand)
                relayed.ts          – transport through the relays, if there is no direct connection
                packets.ts          – encrypted packets over Nostr relays
                connection.ts       – connects, reconnects and pauses; status for the header
  map/          shapes.ts           – loads the GeoJSON of a pack
                places.ts, box.ts   – where items are, which part of the map to show
                layers.ts           – what is drawn and how
                pick.ts             – which place a tap meant
  notes.ts      topics, and which notes belong to them
  drafts.ts     notes that aren't saved yet, on this device only
  links.ts      web addresses in plain text, for notes and source credits
  focus.ts      what is in focus, by region
  listViews.ts  which views a pack has, and which one to start with
  changes.ts    what someone has changed, in one shape for all kinds; recent changes by day
  timeline.ts   what was explored and written, by month and day
  incoming.ts   collects what others change, and the message about it
  router/       /space/:spaceId/:packId, …/:packId/about/:subject, /space/:spaceId/timeline, …/changes, /lists, /join
  views/        SpaceView.vue       – keeps a list open and connected while switching between its pages
                ListView.vue        – what is in focus, checklist or map
                SubjectView.vue     – page of an item
                TimelineView.vue    – when places were explored and notes written
                ChangesView.vue     – recent changes of a list
                OverviewView.vue    – all lists, nickname
                ImportView.vue      – join or merge from a code, file or link
                StartView.vue       – creates the first list
  composables/  useListFilter.ts    – filter settings of the list view
                useOutline.ts       – what is unfolded in it
                useNoteForms.ts     – open forms for notes, and their drafts
                usePackMap.ts       – draws a pack with MapLibre, loaded on demand
  components/   parts of the views, dialogs, toasts
e2e/            browser tests against the production build
  packs/        small packs for testing the map and the pages
  people.ts     several people with a shared list
  pages.ts      the same for lists with pages
  relay.ts      minimal Nostr relay, so that tests don't need the internet
packs/
  *.json, *.geojson
  GUIDE.md      how to make a new pack
  scripts/      shared.ts           – fetching, matching to Wikidata, simplifying, writing
                rules.ts, check.ts  – what every pack must fulfil; `packs:check`
                new.ts, list.ts     – `packs:new`: starts a pack from a text file or from Wikidata
                berlin.ts, countries.ts, germany.ts – build the packs
scripts/        publish-pack-ids.ts – records IDs of items and regions as published
```

UI is pack-agnostic: the checklist view only knows `items`, `groups` and `regions`. Pack-specific styling (line colours) comes from the pack data.

## Development

Needs the Node version in `.nvmrc`.

```sh
npm ci
npx playwright install chromium   # once, for the browser tests
npm run dev                       # dev server (without offline support)
npm run check                     # everything CI checks; run before pushing
```

- **Checks** (`.github/workflows/ci.yml`): formatting, lint, types, unit tests, build, then browser tests of that build, both at the root of a domain and in a subfolder. `e2e/map.spec.ts`, `e2e/pages.spec.ts` and `e2e/focus.spec.ts` use an own build with the packs in `e2e/packs/` instead (`EXPLORE_PACKS`), so that they know where things are on the map and don't depend on real data.
- **Deployment**: every push to `main` that passes is published to <https://explore.sleidig.de> with GitHub Pages (<https://sleidig.github.io/explore/> redirects there); what goes live is the exact build that was tested. The page footer shows its commit.
- **Updates**: the app looks for a new version when it's opened or brought back to the foreground, and offers a reload. It never reloads by itself.
- **Pull requests** (for later; for now, work happens on `main`): they run the same checks with read-only permissions and never deploy. A new push cancels the older run. To enforce this, protect `main` and require the `check` job.
- **New packs**: see the [guide](packs/GUIDE.md).
- **Rebuilding packs**: `npm run packs:build`, or e.g. `npm run packs:build:berlin`. Downloads are kept in `node_modules/.cache/packs`; delete that folder for newer data.
- **After adding pack items or regions**: run `npm run packs:publish-ids` and commit the result. From then on, a test fails if one of these IDs disappears.

### Own relays

To use other relays than the public ones, set them on every device, in the browser console:

```js
localStorage.setItem('explore:live', '{ "relays": ["wss://relay.example.org"] }')
```

`iceServers` can be set in the same way, e.g. for an own TURN server. The browser tests use this with a local relay.

## Roadmap

1. **MVP** — Vue PWA, Berlin U-/S-Bahn packs in one local space, Yjs + IndexedDB, list view with group filters, search, sorting and undo. **Done.**
2. **File/link sync** — several lists, export/import by file and link with preview, nicknames. **Done.**
3. **Live sync** — Trystero with the shared secret, QR invites with a scanner in the app, sync status. **Done.**
4. **More packs + map view** — countries of the world, German states and districts, with coordinates and shapes for all packs; an offline map that shows progress. **Done.**
5. **Pack tooling** — a [guide](packs/GUIDE.md) for making new list packs, `packs:new` to start one from Wikidata, `packs:check` to check it. **Done.**
6. **Country and region pages** — explore one country or region for a while, and keep a shared journal about it. **Done.**
   - Step 1: pages with topics and dated notes, for countries and the regions of the UN.
   - Step 2: the current focus, messages about notes, and notes in "Recent changes".
   - Step 3: one list that unfolds instead of pages for regions.
   - Step 4: a view with what is in focus and its notes.
7. **Timeline** — what was explored and written when. **Done.**
8. Nice to have — stats/milestones, pack loading from URL (community packs).

## Risks & open questions

- **Live sync may not connect** (relays unavailable) → the app says so, and file/link sync stays as the dependable channel. Without a direct connection, it depends on public relays that we don't control: they could refuse our events. Then others can be added (see Limits).
- **An invite can't be taken back**: whoever has the secret can join for good. Start a new list if one gets into the wrong hands.
- **iOS invite links open outside the installed app** → explained on the join page; still to be tested on a real iPhone.
- **Changing the web address loses local data** → keep <https://explore.sleidig.de>.
- **Data loss** when browser storage is cleared on all devices → encourage periodic export (e.g. into a Nextcloud-synced folder); consider auto-export reminder.
- **iOS storage eviction** → install as PWA; request persistent storage (`navigator.storage.persist()`).
- **Pack updates** → stable IDs + `retired` flag; pack `version` shown in UI.
- **Large packs** (all world regions) → geometry is only loaded for the map, but all of it is downloaded for offline use on the first visit. With many more packs, download it only for the packs in use.
- Open: license; whether to support loading third-party packs by URL.
