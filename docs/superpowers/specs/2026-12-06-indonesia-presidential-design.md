# Indonesia, part 2: the presidency

Status: draft for approval. Part 2 of 3. The owner picked approach 1 (the real rule) on 2026-12-06. Part 1 (`id`, the House by province) is merged (#95) and live.

## Intent

The owner asked for three Indonesia maps with both game modes present: the House by province (part 1, done), the presidency
(this part), and the House by 84 districts (part 3). This part gives Indonesia a presidential race, so a player can run for
president on the same 38-province board they already know from the House map.

Indonesia does not elect its president with an electoral college. It is a national popular vote: a ticket wins outright with more
than 50% of the valid votes **and** at least 20% of the vote in more than half of the provinces (20 of 38). Otherwise the top two
tickets go to a runoff, which a simple majority wins. (Law 7/2017 on General Elections; see IFES's 2024 Indonesia election FAQ and
IDEA's electoral system entry.) The game today only knows the US way (each region's leader takes all its electoral votes).

## Goals

- A new presidential pack, id `idp`, label "Indonesia presidential", on the part 1 board (`maps/id.json`, unchanged).
- Counted the Indonesian way (pending the owner's pick, see Approaches): national vote, the 20%-in-20-provinces spread rule,
  and a top-two runoff.
- Running mates, as on the US map: Indonesia elects president and vice president as a ticket.
- The same content as other packs: groups, about 16 candidates (part 1's politicians, same ids so drawings are shared), AI party
  names, news, README, a balance run that passes the gate (`pnpm balance --pack idp`), and everything wired in.

## Non-goals

- Changing the `id` pack, its board or its balance numbers. Part 1 barely passes the gate (seed 1, 58.7%), so nothing shared moves.
- Changing how the US map counts or plays. The new count is switched on by a pack setting; the US pack does not set it.
- The nomination threshold (20% of House seats to nominate), coalitions of parties behind a ticket, and the regional head elections.
- Religion or ethnicity groups; translations; new art beyond the existing portrait fallback.

## Anti-goals

- Anything insulting to a person, party, religion or state body (same bar as part 1).
- A runoff that feels like a reset: players must keep what they built, as in the existing second round and elimination rules.
- A rule players can't see: the spread rule must be shown in the top bar, the region panel and on election night, or it will feel
  like the game cheated them out of a win.
- A balance result that fails the gate, or any change to `id`'s or `us`'s balance results.

## Constraints

- Same standing rules as part 1: only open data; commits authored by the owner, committed by Claude; English only; no real party
  symbols as emblems; the owner's legal confirmation for Indonesian politicians covers this pack too.
- The board stays `maps/id.json` with one dot per House seat (580). No new board build.

## Approaches (owner picked 1)

1. **The real rule, behind a pack setting** (recommended). A new `rules.count: "popular"` for presidential packs (default stays the
   US way). Each province's vote is split by pip share, as the House map splits seats. The province's 580 House seats act as its
   vote weight: House seats are already allotted by population, so one dot is about 350,000 voters and the board needs no change.
   A ticket wins with more than half of all vote weight (291 of 580) **and** at least 20% of the vote in 20 or more provinces.
   Otherwise everyone but the top two is eliminated at once and the campaign goes on to a runoff, decided by plain majority.
   Trade-off: new engine code in the count, election night, the AI's valuation and a few UI labels; more tests; its own balance
   tuning. It plays differently from both the US map (no winner takes all) and the House map (a spread rule and a runoff).
2. **US-style electoral votes.** Each province's leader takes its House seats as electoral votes; 291 of 580 wins; eliminations as on
   the US map. No engine change, ships fastest. Trade-off: it is not how Indonesia votes, and on this board Java's six provinces
   (306 seats) alone are a majority, so the race collapses into a fight for Java.
3. Rejected: weighting provinces by their 2024 electorate instead of House seats. The two are nearly proportional, and it would
   need a second set of dots on the board.

## How the popular count works (approach 1)

- **Vote share.** In each province, each candidate's share is their pips over all pips there. National share = the sum over
  provinces of share times the province's weight (its `seats`), over the weight of provinces where anyone has a pip (votes
  cast: an untouched province casts no valid votes, which can happen when the turn cap starts the election early). Shown as percentages. Election night still calls
  province by province, adding vote weight to running totals, and shows each province's percentages.
- **Winning outright.** More than 50% of the votes cast nationally and at least 20% in 20 or more provinces
  (`rules.spreadPct: 20`, `rules.spreadRegions: 20`). Both numbers are pack settings.
- **Runoff.** If nobody wins outright in the first count, every candidate outside the top two (by national share; ties by pips,
  then more money spent, then the earlier seat, as the US count ranks today) is eliminated at once, using the existing `eliminate` (their pips come off, their locks open).
  With only two candidates, both go on. The runoff then plays out like the US map after an elimination: a final turn if every
  province is in contention, otherwise campaign until it is. At the runoff's count, a plain majority of vote weight wins; the
  spread rule no longer applies, so the higher share of votes cast wins. An exact tie uses the same order as above.
- **Display.** The top bar shows "50% + 20% IN 20 PROVINCES" in the first round and "50% TO WIN" in the runoff, and a count of
  provinces where you hold 20%. The region panel shows your share and whether it clears 20%. Election night shows national
  percentages and the spread count, and says why a runoff happens ("No ticket cleared 20% in 20 provinces").
- **AI.** Values steps by vote share (as on parliamentary maps), plus a bonus for crossing 20% in a province while short of 20
  provinces. In a runoff it plays for share only.
- **Popular vote on results.** Uses each province's `voters` split by pip share (as parliamentary maps do), not winner takes all.

## Pack content (both approaches)

- `regions`: part 1's 38 ids, names, seats (as vote weight or electoral votes) and voters. Costs and incomes tuned separately for
  this pack (start from `id`'s and adjust in the balance run). `callOrder` west to east, as in `id`.
- `groups`: part 1's nine island groups and five national groups (urban, farmers, women, workers, youth).
- `candidates`: part 1's 16 politicians with the same ids (drawings stay shared), each with `affiliation` = party, which the
  presidential screens show. Modifiers start from part 1's; notes may mention past presidential runs (public record only, e.g.
  2014, 2019 and 2024 results by province). Default leader `prabowo-subianto`. The list stays provisional until the owner reviews it.
- Meter rules from `id` (15 steps, contention at 3, costs growing 1.1x a step): finer steps suit a share count and make 20%
  a real target. Base income and costs start from `id`'s and are tuned in the balance run.
- `rules.runningMateTurn: 5` and `memberSharePct: 20`, as on the US map: the running mate adds 20% of their bonuses and penalties.
- `news/idp.json`: reuse part 1's Indonesian headlines and add presidential and runoff lines (`second_round`, `race_leader`,
  `race_close`, `member_picked` reworded for running mates). At least 150 headlines, 4 per kind.
- README like part 1's, with the counting rule and its sources.

## Touch points

From part 1's list: `packages/content/packs/idp/{pack.json,README.md}`, `packages/content/news/idp.json`, content tests
(`idp-pack.test.ts`, `news.test.ts`), `apps/web/src/game/model.ts` (MapId, MAPS with board `id.json`, isMapId), `quick.ts` (home
country ID), `results.tsx`, `packages/server/src` (`room.ts` PACKS, `api.ts`, `tournament.ts`), server tests, `portrait.test.ts`
(drawings-to-come list gains `idp`), `.github/workflows/ci.yml` balance matrix, `docs/balance/idp.{md,json}`, an end-to-end spec,
and the owner's design document and canvas. Approach 1 adds: `packages/core/src` (`types.ts`, `pack.ts` validation,
`election.ts`, `standing.ts`, `ai-smart.ts`), `packages/balance` if it reads the count, and the web panels, election night and
results screens.

## My calls (change any of them)

- Id `idp`, label "Indonesia presidential", home country ID, shared board `id`. Branch `indonesia-presidential`.
- House seats as vote weight (approach 1) or electoral votes (approach 2): no new board, about 350,000 voters a dot.
- The spread rule counts provinces where share is at least 20% (not "more than"), and needs 20 provinces ("more than half" of 38).
- Running mate on turn 5, as on the US map, rather than party members every few turns as on the House map.
- Same 16 politicians as part 1, so the owner reviews one list for both maps.
- Words: "Provinces" on presidential screens for this pack, not "States" (the US screens say States today).

## Calls added after the builder check (mine: change any of them)

- Ties rank as the US count does today (more pips, then more money spent, then the earlier seat), so both presidential maps break
  ties the same way.
- Shares are of votes cast, not of all 580: an untouched province casts no votes, so a race cut short by the turn cap still has a
  winner.
- Meter rules come from the House map, not the US map (see Pack content).
- The luck factor stays off, as for every presidential map.

## Left to the builder

Costs, incomes and AI tuning for the gate; the exact UI wording within the Display rules above; the news lines; the shape of the
count code, as long as the US pack's behaviour and balance results stay identical (its tests and `docs/balance/us.json` unchanged).
