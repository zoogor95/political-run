# Indonesia (House, by province) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Indonesia as the sixth map: a parliamentary pack `id` for the 580-seat House (DPR) over 38 provinces, with a board, news, tests, balance run and wiring.

**Architecture:** A data pack like India's and Malaysia's. The board is built by `packages/mapbuild` from regency outlines dissolved into provinces (province assignment by a point check against Natural Earth, with explicit name lists for North Kalimantan and the six Papua provinces), with Java drawn larger. The web app and the server learn the new map id in the same places India was added.

**Tech Stack:** TypeScript, pnpm workspaces, vitest, Playwright, d3-geo and topojson (mapbuild), the balance simulator (`pnpm balance`).

**Spec:** `docs/superpowers/specs/2026-12-05-indonesia-house-design.md`

## Global Constraints

- Pack id `id`, label "Indonesia", `gameType` "parliamentary", currency `"Rp"`. Later parts use `idp` and `idl`; do not use those ids here.
- 38 regions, 580 seats, majority 291. Region ids are the lowercase ISO 3166-2:ID codes. Seats (id: seats):
  ac 13, su 30, sb 14, ri 13, ja 8, ss 17, be 4, la 20, bb 3, kr 4, jk 21, jb 91, jt 77, yo 8, ji 87, bt 22, ba 9, nb 11, nt 13, ku 3, kb 12, kt 6, ks 11, ki 8, sa 6, st 7, sn 24, sg 6, go 3, sr 4, ma 4, mu 3, pa 3, pb 3, ps 3, pt 3, pe 3, pd 3.
  Names: Aceh, North Sumatra, West Sumatra, Riau, Jambi, South Sumatra, Bengkulu, Lampung, Bangka Belitung Islands, Riau Islands, Jakarta, West Java, Central Java, Yogyakarta, East Java, Banten, Bali, West Nusa Tenggara, East Nusa Tenggara, North Kalimantan, West Kalimantan, Central Kalimantan, South Kalimantan, East Kalimantan, North Sulawesi, Central Sulawesi, South Sulawesi, Southeast Sulawesi, Gorontalo, West Sulawesi, Maluku, North Maluku, Papua, West Papua, South Papua, Central Papua, Highland Papua, Southwest Papua (in the same order as the ids above).
- Java is `bt jk jb jt yo ji` (306 seats). Board layout groups: sumatra `ac su sb ri ja ss be la bb kr`; java as above; nusa `ba nb nt`; kalimantan `ku kb kt ks ki`; sulawesi `sa st sn sg go sr`; maluku `ma mu`; papua `pa pb ps pt pe pd`.
- Voters: about 204 million in total (2024 electorate, rounded), spread across regions by seats.
- Money stays in the magnitude the other packs use (millions; default money step), so the existing formatter shows "Rp 5.40M". Do not change `money()`.
- Groups are places, work, age and sex. No religion or ethnicity groups.
- Outlines come only from the BPS regency outlines (geoBoundaries IDN ADM2, CC BY 3.0 IGO) and Natural Earth. Never the geoBoundaries ADM1 file (OpenStreetMap, ODbL).
- Credit line, verbatim, on the board, the data README and the Terms page: `Indonesia's regency outlines: BPS, WFP and OCHA ROAP, via geoBoundaries (CC BY 3.0 IGO).`
- English only. No real party's symbols as emblems. Commits: author Muhammad Emad Khan `<49183030+zoogor95@users.noreply.github.com>` (use `GIT_AUTHOR_NAME`/`GIT_AUTHOR_EMAIL`), committer Claude `<noreply@anthropic.com>`, message ending with the two attribution lines the session gives. Push when GitHub access works.
- Work on branch `indonesia-house`.

## Review Focus

1. Java's four big provinces unreadably dense (dot pitch under 5 board units). Pinned in Task 3.
2. Lakes, a forest and reservoirs in the regency data turning up as regions or holes. Pinned in Task 2.
3. A regency matched to the wrong province (North Kalimantan inside East Kalimantan; the Papua split). Pinned in Task 2.
4. Region ids or seat counts drifting between the board, the pack and the server. Pinned in Tasks 3 and 4.
5. Money too large for the formatter ("Rp 1000.00M"). Pinned in Task 4.

---

### Task 1: Seat table, expected total and the regency data source

**Files:**
- Modify: `packages/mapbuild/src/tables.ts` (add `INDONESIA`, update `EXPECTED_SEATS`), `packages/mapbuild/src/sources.ts`
- Test: `packages/mapbuild/test/indonesia.test.ts` (create)

**Interfaces:**
- Produces: `INDONESIA: [id: string, name: string, seats: number][]` (38 rows, ids and names as in Global Constraints); `EXPECTED_SEATS.id === 580`; a source with `id: "geoboundaries-idn-adm2"` readable through `source("geoboundaries-idn-adm2")` with the CC BY 3.0 IGO credit line.

- [ ] **Step 1: Write the failing test** in `indonesia.test.ts`: `INDONESIA` has 38 rows with unique ids, the seats sum to 580, the Java ids sum to 306, every id matches `/^[a-z]{2}$/`; `EXPECTED_SEATS.id` is 580; `source("geoboundaries-idn-adm2").licence` is `"CC BY 3.0 IGO"` and its `credit` equals the Global Constraints credit line.
- [ ] **Step 2: Run** `pnpm --filter @majority-map/mapbuild test` (expect FAIL: `INDONESIA` not exported).
- [ ] **Step 3: Implement** the table and the source. The source file is `geoBoundaries-IDN-ADM2_simplified.geojson` from the same pinned geoBoundaries commit the Pakistan source uses (`8ce2700661a28ee944350e2b329bbabb58d2ff83`, path `releaseData/gbOpen/IDN/ADM2/`, host `media.githubusercontent.com`). Download it once, compute its sha256, put it in the entry. If the `_simplified` file does not exist at that path, use the full ADM2 file instead and say so in a comment.
- [ ] **Step 4: Run** the mapbuild tests (expect PASS) and `pnpm --filter @majority-map/mapbuild fetch` (expect `saved` for the new file and `ok` for the others).
- [ ] **Step 5: Commit** "Indonesia: seat table and regency data source".

### Task 2: Province assignment and dissolve

**Files:**
- Create: `packages/mapbuild/src/indonesia.ts`
- Test: `packages/mapbuild/test/indonesia.test.ts`

**Interfaces:**
- Consumes: `INDONESIA` (Task 1); `Shape` and `RegionFeature` from `geometry.ts`.
- Produces:
  - `NON_REGENCIES: string[]` = `["Danau", "Danau Toba", "Hutan", "Waduk Cirata", "Wadung Kedungombo"]` (polygon `shapeName`s that are not regencies; dropped).
  - `NE_PROVINCE_IDS: Record<string, string>`: Natural Earth admin-1 `name` to region id for the 31 non-Papua provinces it has (for example `"Jawa Barat"` to `"jb"`, `"Jakarta Raya"` to `"jk"`, `"Kalimantan Timur"` to `"ki"`).
  - `OVERRIDES: Record<string, string[]>`: region id to regency `shapeName`s that win over the point check: `ku` Bulungan, Malinau, Nunukan, Tana Tidung (spelling as in the data), Kota Tarakan; `ps` Merauke, Boven Digoel, Mappi, Asmat; `pt` Nabire, Paniai, Mimika, Puncak, Puncak Jaya, Dogiyai, Intan Jaya, Deiyai; `pe` Jayawijaya, Lanny Jaya, Mamberamo Tengah, Nduga, Pegunungan Bintang, Tolikara, Yalimo, Yahukimo; `pa` Jayapura, Kota Jayapura, Keerom, Sarmi, Mamberamo Raya, Waropen, Biak Numfor, Supiori, Kepulauan Yapen; `pb` Fakfak, Kaimana, Teluk Wondama, Teluk Bintuni, Manokwari, Manokwari Selatan, Pegunungan Arfak; `pd` Raja Ampat, Sorong, Sorong Selatan, Maybrat, Tambrauw, Kota Sorong.
  - `assignProvinces(regencies: FeatureCollection, ne: FeatureCollection): Map<string, string>`: keyed by the regency's `properties.shapeID`, value a region id. Skips `NON_REGENCIES`; an override wins; otherwise the regency's centroid is tested against Natural Earth provinces with `adm0_a3 === "IDN"` and mapped through `NE_PROVINCE_IDS`; a regency that matches nothing throws an `Error` whose message names it.
  - `dissolveProvinces(regencies: FeatureCollection, byRegency: Map<string, string>): Map<string, Shape>`: one merged shape per region id (use `topojson-server` `topology` and `topojson-client` `merge`, as the India build does); throws if any id in `INDONESIA` ends up with no regency.

- [ ] **Step 1: Write failing tests** with tiny synthetic feature collections (squares): a regency whose centroid is inside the NE "Jawa Barat" square gets `"jb"`; a regency named "Bulungan" inside the NE "Kalimantan Timur" square gets `"ku"` (override wins); a polygon named "Danau Toba" is absent from the result; an unmatched regency throws an error containing its name; no regency name appears in two `OVERRIDES` lists; `OVERRIDES` has exactly 7 keys (`ku` and the six Papua provinces) covering 47 names: 5 for `ku` and the 42 Papua-region regencies; `dissolveProvinces` returns one shape per assigned id and throws when an id is missing.
- [ ] **Step 2: Run** (expect FAIL: module not found).
- [ ] **Step 3: Implement** `indonesia.ts`. Centroid by averaging the bounding box of the polygon's largest ring is enough.
- [ ] **Step 4: Run** the tests (expect PASS). Then run a one-off script (not committed) that loads the cached ADM2 and Natural Earth files and prints any regency `assignProvinces` cannot place, and the count per region id. Fix the override spellings until none are unplaced and every region id has at least one regency (the subagent that reviewed the spec found 7 of 519 centroids outside every Natural Earth province: they must be covered by `OVERRIDES` or a small centroid tweak, and each fix commented).
- [ ] **Step 5: Commit** "Indonesia: assign regencies to provinces and dissolve".

### Task 3: The board, with Java drawn larger

**Files:**
- Modify: `packages/mapbuild/src/geometry.ts` (add `scaleAbout`), `packages/mapbuild/src/build.ts`, `packages/mapbuild/src/tables.ts` (layout groups), `packages/content/test/maps.test.ts`, `packages/board/test/regiondots.test.ts`
- Test: `packages/mapbuild/test/geometry.test.ts`, `packages/mapbuild/test/indonesia.test.ts`, `packages/board/test/indonesia-board.test.ts` (create)
- Output: `packages/content/maps/id.json`; update `packages/content/maps/README.md` and `packages/mapbuild/data/README.md`

**Interfaces:**
- Consumes: `assignProvinces`, `dissolveProvinces`, `INDONESIA` (Tasks 1 and 2).
- Produces: `scaleAbout(g: Shape, k: number, about: [number, number]): Shape` in `geometry.ts` (scales longitude and latitude by `k` about a point); `INDONESIA_LAYOUT: Record<string, string[]>` (the island groups in Global Constraints) in `tables.ts`; the board `id` in `packages/content/maps/id.json` with `regions[].id` equal to the 38 ids, `seats` equal to the table, and credits including the Global Constraints credit line.

- [ ] **Step 1: Write failing tests.**
  - `geometry.test.ts`: `scaleAbout` of a square by 2 about its centre doubles each side, and the anchor point stays fixed.
  - `indonesia.test.ts`: `INDONESIA_LAYOUT` covers all 38 ids exactly once.
  - `maps.test.ts`: add `id: 580` to `EXPECTED` (the existing `describe.each` then checks totals, unique lowercase ids, geometry and credits).
  - `indonesia-board.test.ts` (board package): load `../../content/maps/id.json` the way `regiondots.test.ts` does; for each Java id, `layoutBoard(board)` piece and `regionDots(piece, seats, label).pitch` are at least 5; the six Java regions have one dot per seat; the island groups' bounding boxes (from the board's region paths) do not overlap each other; every region with fewer than `small` area is flagged `small` and `jk`, `yo`, `ba`, `go`, `kr`, `bb` are either flagged `small` or have a dot pitch of at least 5; the board's `credits` contain the credit line.
  - `regiondots.test.ts`: add `"id"` to the list of boards it loops over.
- [ ] **Step 2: Run** `pnpm --filter @majority-map/mapbuild test` and `pnpm --filter @majority-map/board test` (expect FAIL: no `id.json`).
- [ ] **Step 3: Implement** `scaleAbout` and the table, then in `build.ts` add the Indonesia board: load the cached ADM2 and Natural Earth files, `assignProvinces`, `dissolveProvinces`, build `RegionFeature`s from `INDONESIA`, then lay out before projecting: scale the Java shapes by `JAVA_SCALE` about Java's centre, and shift the other island groups sideways (`shiftLongitude`) so the group boxes stay apart and the gaps are tighter. Start with `JAVA_SCALE = 1.8`; tune the scale and shifts until the Step 1 tests pass. Use `buildBoard("id", features, { width: 1000, height: 460, pad: 14, weight: 0.8, speck: 3, small: 250 }, { credits: [credit, ne], notes: [...] })` as a starting point and adjust. `notes` say Java is drawn larger and the gaps between islands are not to scale. `EXPECTED_SEATS` already holds 580.
- [ ] **Step 4: Run** `pnpm --filter @majority-map/mapbuild build` (expect `ok  id: 38 regions, 580 seats`), then both test suites (expect PASS), then render the board at phone size with Playwright (a throwaway script) and look at it; adjust and rebuild if Java still looks cramped or a small province is hidden.
- [ ] **Step 5: Commit** "Indonesia: board with Java drawn larger".

### Task 4: The pack

**Files:**
- Create: `packages/content/packs/id/pack.json`, `packages/content/packs/id/README.md`, `packages/content/test/id-pack.test.ts`

**Interfaces:**
- Consumes: the board `id.json` (Task 3).
- Produces: `packages/content/packs/id/pack.json` valid for `validatePack`, with `id: "id"`, `name: "Indonesia"`, `gameType: "parliamentary"`, `currency: "Rp"`.

- [ ] **Step 1: Write the failing test** `id-pack.test.ts`, modelled on `in-pack.test.ts`: validates; 38 regions, `totalSeats` 580, `majority` 291; regions and seats equal the board's; every region is in at least one state group; voters total within 1,000,000 of 204,000,000; groups are exactly (sorted ids) `bali-nusa`, `farmers`, `java-central-east`, `java-west`, `kalimantan`, `maluku`, `papua`, `sulawesi`, `sumatra-north`, `sumatra-south`, `urban`, `women`, `workers`, `youth`, with state groups covering the regions as `sumatra-north` `ac su sb ri`; `sumatra-south` `ja ss be la bb kr`; `java-west` `jk bt jb`; `java-central-east` `jt yo ji`; `bali-nusa` `ba nb nt`; `kalimantan` `ku kb kt ks ki`; `sulawesi` `sa st sn sg go sr`; `maluku` `ma mu`; `papua` `pa pb ps pt pe pd`; every candidate id matches `/^[a-z-]+$/`, has a non-empty `affiliation` and only modifiers keyed by group or region ids that exist; 16 candidates; no region baseCost, group income or `baseIncome` is 100,000,000 or more (the money formatter's range); a full match between three Hard AIs (first three candidates) plays to `phase === "finished"` with seats summing to 580 at every election count, as the India test does.
- [ ] **Step 2: Run** `pnpm --filter @majority-map/content test` (expect FAIL: no pack).
- [ ] **Step 3: Write `pack.json`.** Copy the structure of `packs/in/pack.json`. Regions: ids, names and seats from Global Constraints; `voters` = seats times 204,000,000 / 580, rounded to the nearest thousand; `baseCost` about 160,000 plus 14,000 per seat as India's, to be tuned in Task 7. Rules: start from India's `rules` block. Groups and `callOrder` (all 38 ids, grouped by island) as in the test. 16 candidates, provisional (facts only, checked against the 2024 results table and public records; where a person's party is unclear, swap them for another politician and say so in the README): prabowo-subianto, gibran-rakabuming-raka, megawati-soekarnoputri, puan-maharani, anies-baswedan, ganjar-pranowo, muhaimin-iskandar, airlangga-hartarto, surya-paloh, agus-harimurti-yudhoyono, zulkifli-hasan, ahmad-syaikhu, ridwan-kamil, khofifah-indar-parawansa, tri-rismaharini, sandiaga-uno. Modifiers and notes come from public facts: the seat held, the province governed, and their party's seats per province in the "2024 Indonesian general election" article's by-province table. Eight `aiPartyNames` in the Malaysian pack's style (food and culture jokes, inoffensive).
- [ ] **Step 4: Write `README.md`** like India's: seats, voters, money, groups, candidates, board, and the owner's legal confirmation ("The owner has confirmed there is no legal issue with the Indonesia board or pack, since it is in no way insulting."), plus "A trademark check on party emblems is still needed."
- [ ] **Step 5: Run** the content tests (expect PASS).
- [ ] **Step 6: Commit** "Indonesia: pack".

### Task 5: News

**Files:**
- Create: `packages/content/news/id.json`
- Modify: `packages/content/test/news.test.ts`

**Interfaces:**
- Consumes: the news template format (`NewsTemplates`, `HEADLINE_KINDS`, `PLACEHOLDERS` from `@majority-map/core`).
- Produces: `news/id.json` with at least 150 headlines and at least 4 of every kind.

- [ ] **Step 1: Failing test:** add `["Indonesia", idNews as NewsTemplates]` (import `../news/id.json`) to `PACKS` in `news.test.ts`. The existing checks (counts, blanks, banned words, length) apply.
- [ ] **Step 2: Run** the content tests (expect FAIL: file missing).
- [ ] **Step 3: Write `id.json`** in the voice of `news/in.json` and `news/my.json`: light and inoffensive; places, food, weather, traffic and everyday life in Indonesia; no real party, person or religion in the jokes.
- [ ] **Step 4: Run** the tests (expect PASS). **Step 5: Commit** "Indonesia: news".

### Task 6: Wire the map into the app and the server

**Files:**
- Modify: `apps/web/src/game/model.ts` (the `MapId` type, `MAPS`, `isMapId`; import the pack, board and news), `apps/web/src/game/quick.ts` (`HOME_COUNTRIES`: `{ code: "ID", map: "id" }`), `apps/web/src/game/results.tsx` (`CHAMBER`: `id: "House of Representatives"`), `apps/web/src/game/portrait.test.ts`, `packages/server/src/api.ts` (`HOME_COUNTRY`: `id: "ID"`), `packages/server/src/room.ts` (`PACKS`), `packages/server/src/tournament.ts` (`MAP_NAME`: `id: "Indonesia"`), `packages/core/src/countries.ts` if `ID` is missing from `COUNTRY_CODES`
- Test: `packages/server/test/api.test.ts`, `packages/server/test/room.test.ts`, `apps/web/src/game/portrait.test.ts`

**Interfaces:**
- Consumes: pack, board and news (Tasks 3 to 5).
- Produces: `MAPS.id` with `defaultLeader: "prabowo-subianto"`; `isMapId("id") === true`; a server that accepts `setup.map === "id"` and a home country of `ID` for that map.

- [ ] **Step 1: Failing tests.** `room.test.ts` or `api.test.ts`: `checkSetup` accepts a setup on map `"id"` with two human seats; the leaderboard route accepts `map=id` and a `country=ID` filter and returns 200; `portrait.test.ts`: the "drawn characters" test allows pack `id` to have no drawings yet through an explicit `DRAWINGS_TO_COME = ["id"]` list defined in the test (the test still fails for any other pack that lacks a drawing, and fails if a file exists for a candidate of a pack on that list so the exception is removed when drawings arrive).
- [ ] **Step 2: Run** `pnpm --filter @majority-map/server test` and `pnpm --filter @majority-map/web test` (expect FAIL).
- [ ] **Step 3: Implement** the wiring above. Search for any other list of map ids (`grep -rn '"my"' apps packages --include=*.ts --include=*.tsx`) and update each; the India commit (`git show 5b8f6c6 --stat`) is the checklist.
- [ ] **Step 4: Run** typecheck (`pnpm -r typecheck`), lint (`pnpm lint`) and the server, web and content tests (expect PASS).
- [ ] **Step 5: Commit** "Indonesia: wire into the app and the server".

### Task 7: Balance

**Files:**
- Modify: `packages/content/packs/id/pack.json` (costs, incomes), `.github/workflows/ci.yml` (matrix `pack: [uk, pk, my, in, us, id]`)
- Create: `docs/balance/id.md`, `docs/balance/id.json`

- [ ] **Step 1: Run** `pnpm balance --pack id --games 4000` (expect a first result that probably fails the gate: a strategy winning more than 60% of duels, or a custom build over 1.25x).
- [ ] **Step 2: Tune** `baseCost`, group incomes and national-group costs in the pack (India's tuning in `docs/balance/in.md` shows which knobs move which strategy) and rerun until the gate passes with a margin of at least 2 points under the limits; rerun the pack tests after each change.
- [ ] **Step 3: Commit** the pack, the CI matrix and the two balance files ("Indonesia: balance").

### Task 8: End to end

**Files:**
- Create: `apps/web/e2e/indonesia.spec.ts`

- [ ] **Step 1: Write the test** modelled on `e2e/india.spec.ts`: choose Indonesia in setup (`map-id`); the setup shows "Indonesia · Parliamentary · 580 seats"; the first leader is `prabowo-subianto`; start a match; `packId` is `"id"`; the top bar contains "291 FOR A MAJORITY"; the page contains "Rp". Add a second test that opens the board in a phone viewport and checks West Java's seat dots are visible (the region element exists and has a non-zero size).
- [ ] **Step 2: Run** `pnpm --filter @majority-map/web exec playwright test --trace off e2e/indonesia.spec.ts` (expect FAIL until Task 6 is in, then PASS); then the board, menu and game specs (`e2e/board.spec.ts e2e/menu.spec.ts`) to catch anything the new map breaks, adding `"id"` to any board list in `board.spec.ts`.
- [ ] **Step 3: Commit** "Indonesia: end-to-end test".

### Task 9: Credits and notes

**Files:**
- Modify: `apps/web/public/terms.html`, `apps/web/src/game/legal.test.ts`, `packages/mapbuild/data/README.md`, `packages/content/maps/README.md`

- [ ] **Step 1: Failing test:** in `legal.test.ts`, the Terms page text contains the Global Constraints credit line.
- [ ] **Step 2: Run** `pnpm --filter @majority-map/web test` (expect FAIL).
- [ ] **Step 3: Implement:** add the credit to the Terms page's credits list, and document the Indonesia sources in the two READMEs (the licence of each file and why the ADM1 file is not used).
- [ ] **Step 4: Run** the web tests, then a full local pass: `pnpm -r typecheck`, `pnpm lint`, every package's tests, and the Playwright suite (`pnpm --filter @majority-map/web exec playwright test --trace off`) (expect all green).
- [ ] **Step 5: Commit** "Indonesia: credits and notes".

### After the code (not repository files)

Update the owner's design document (Claude Doc `07dc8e46-ffc7-467e-a9bf-64d746030f55`, tab node `1eef8d8d-9f92`) and the canvas artifact (`a4d26a29-4a69-406e-87d2-e51ef1589d5c`) with the Indonesia map and an `IndonesiaBoard` artboard, as was done for India. Show the owner the final politician list. When GitHub works again: push `indonesia-house`, open the PR, wait for CI, merge on the owner's word, deploy the API and the site.
