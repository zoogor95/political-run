# Indonesia, part 1: the House by province

Status: draft for approval. Part 1 of 3.

## Intent

The owner wants Indonesia in the game, alongside the UK, Pakistan, Malaysia, India and the US. They asked for three maps, with both
game modes present, in this order:

1. **Indonesia** (this document): the House of Representatives (DPR), 580 seats, counted province by province. Parliamentary mode.
2. **Indonesia presidential**: the presidency. Presidential mode. Its own design, after this one ships.
3. **Indonesia long game**: the House again, but by its 84 electoral districts (the owner's label). Its own design, last, because its
   boundary data is the least certain.

Why, in the owner's words: not given beyond "can we add Indonesia in the game as well". The working assumption is to give players in
the region another country to play, using the same engine as Malaysia and India.

The owner confirmed there is no legal issue with depicting Indonesia's politicians in this game ("this is in no way insulting"), as
they did for India. Record it in the pack README. The trademark check on party emblems is still open for every map.

## Goals

- A new parliamentary pack, id `id`, label "Indonesia": 580 seats over 38 provinces, a majority of 291. Government formation works
  as in the other parliamentary packs.
- A board of the 38 provinces that is readable on a phone, including the small ones (Jakarta, Yogyakarta, Bali, Banten, Gorontalo).
- The same pack content as India: regions with seats, base costs and voters; place groups; kind-of-voter groups; about 16 real
  politicians with bonuses and penalties from public facts only; AI party names; news templates; a README; a balance run.
- Everything a new map touches wired in (see Touch points), with tests, and passing the balance gate in CI (`pnpm balance --pack id`).

## Non-goals

- The presidency and the 84 districts (parts 2 and 3).
- The party list system, the 4% national threshold and open lists. Seats come from the game's meters, as in every pack.
- Groups based on religion or ethnicity. Groups are places, work, age and sex, like the other packs.
- Alliances, translations (the game is English only), new engine rules.

## Anti-goals

- Anything that reads as an insult to a person, party, religion or state body.
- A board where small provinces or the dots are unreadable on a phone.
- A balance result that fails the gate (a strategy winning over 60% of duels, or a custom build over 1.25x).
- Any real party's symbols as emblems.

## Constraints

- GitHub is blocked for the owner's account (flagged), so this is built and committed locally. Nothing is pushed or merged until
  GitHub works again. CI runs (balance matrix, e2e) are run locally meanwhile.
- Only open data. Seats per province: the KPU allocation as printed in the "2024 Indonesian general election" article (38 rows,
  totalling 580). Outlines: see the licence call below.
- The owner's standing instructions: commits authored by the owner and committed by Claude; secrets never in chat.

## Approaches considered (for the outlines, the part with real choices)

1. **Dissolve regency outlines into provinces** (picked). Take the BPS regency outlines (geoBoundaries IDN ADM2, CC BY 3.0 IGO,
   needs only a credit), assign each of the 519 regencies to a province by a point-in-polygon check against Natural Earth's
   provinces (public domain), with explicit name lists for the two cases Natural Earth gets wrong for today's map: North Kalimantan
   (part of East Kalimantan in Natural Earth) and the Papua provinces (it still has two, today there are six). Dissolve per
   province. All 38 outlines come from one source, so borders between neighbours line up.
2. **geoBoundaries province outlines.** Rejected: they come from OpenStreetMap under the ODbL, a share-alike licence that could
   oblige us to publish the board data under it, and they still show only 34 provinces.
3. **Natural Earth provinces plus hand-drawn Papua.** Rejected: 33 provinces only, and hand-drawing four borders is a made-up map.

## What the owner decided

- Three Indonesia maps, in the order above; labels "Indonesia", "Indonesia presidential", "Indonesia long game".
- Both game modes exist (this part parliamentary, part 2 presidential).
- Java may be drawn larger than its real size so its 306 seats are readable ("sure", after the builder check).

## My calls (flagged: change any of them)

- **Ids:** `id` now; `idp` and `idl` for parts 2 and 3. The leaderboard flag and "home country" use country code ID for all three.
- **Seats and majority:** per the KPU table; 291 to win.
- **Voters:** about 204 million (the 2024 electorate, rounded), spread across provinces by seats. Estimates, not rolls, as in India.
- **Money:** rupiah ("Rp"), drafts tuned with the balance simulator. Base income and costs scaled so the game plays like the others.
- **Board:** the other islands in true shape and true relative places, with the gaps between islands tightened. Java is drawn larger
  than its geography, like Alaska and Hawaii on the US board (the owner agreed to this after the builder check showed that on a true-geography
  board four Java provinces hold 277 seats with dots as tightly packed as the most crowded region on any current map). The bar: Java's
  provinces must be at least as readable as the average region on the other boards (dot spacing of about 5 board units or more),
  checked at phone size. Small provinces elsewhere use the existing enlarged-region feature. Part 3 follows the same layout.
- **Groups:** about nine place groups (for example Northern Sumatra, Southern Sumatra, Greater Jakarta and Banten, West Java,
  Central Java and Yogyakarta, East Java, Bali and the Nusa Tenggara, Kalimantan, Sulawesi, Maluku and Papua) and about five kinds
  of voter (urban, farming, young, women, workers or coastal). Final membership and numbers are tuned by the builder.
- **Candidates:** about 16 real politicians chosen from public facts (seat held, province governed, their party's 2024 seats by
  province, which are in the same article). The list is shown to the owner before it is final. Portraits use the existing
  fallback until the owner supplies drawings.
- **AI party names:** light, food and culture jokes in the style of the Malaysian pack, kept inoffensive.
- **Credits:** the Terms page (and the board notes, and the data README) gain: "Indonesia's regency outlines: BPS, WFP and OCHA ROAP,
  via geoBoundaries (CC BY 3.0 IGO)".

## Calls added after the builder check (mine: change any of them)

- **Portraits and the drawn-characters test.** `portrait.test.ts` requires a drawing for every roster politician (added after India's commit,
  #81). Pack `id` goes on an explicit "drawings still to come" list in that test, named in the test and removed when the owner's
  SVGs arrive. The test keeps failing for any other pack that lacks them. Candidate ids are the drawing file names, so they stay stable once chosen.
- **The design document and canvas.** These are the owner's Claude Doc and canvas artifact, not repo files. After the code is done I update
  them with the new map and a new Indonesia board, as was done for India and Malaysia. The repo change list above does not include them.
- **The politician list.** It does not gate the work. The balance run uses a provisional list; the owner sees the list with the finished
  build. If they change it, the balance run is repeated (it is cheap) and the drawing names follow the final ids.
- **Tests do not assert a regency count.** The regency data has 519 polygons, five of which are not regencies (lakes, a forest and
  reservoirs), so the build drops those by name and tests assert the 38 provinces and 580 seats instead.

## Touch points (from the India map's commit, #80)

`packages/content/packs/id/{pack.json,README.md}`, `packages/content/maps/id.json` and its README line, `packages/content/news/id.json`,
tests (`id-pack.test.ts`, `maps.test.ts`, `news.test.ts`), `packages/mapbuild` (`build.ts`, `tables.ts`, data README, the regency
data fetch in `sources.ts`), `apps/web/src/game/model.ts` (MapId, MAPS, isMapId), `quick.ts` (home countries), `results.tsx`,
`packages/server/src` (`api.ts` home country, `room.ts` PACKS, `tournament.ts`), `api.test.ts`, `.github/workflows/ci.yml` (balance
matrix), `docs/balance/id.{md,json}`, an end-to-end spec, the Terms page credits, and the design document and canvas (a new board).

## Left to the builder

Region ids and names, base costs, group membership and incomes, the politicians' modifiers and notes, the news lines, balance
tuning, and how to fetch and cache the regency data.
