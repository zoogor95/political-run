# Indonesia (presidential) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the map "Indonesia presidential" (`idp`): a presidential race on the part 1 board, counted by national vote share with Indonesia's 20%-in-20-provinces spread rule and a top-two runoff.

**Architecture:** A new presidential count mode, `rules.count: "popular"`, in `@majority-map/core`, switched on only by packs that set it (the US pack doesn't, so it is untouched). Province vote weight is the province's `seats`, split by pip share like the parliamentary count; the spread rule reads pip shares. Then a data pack like part 1's, wired into the app and the server, with UI wording for the new mode and its own balance run.

**Tech Stack:** TypeScript, pnpm workspaces, vitest, Playwright, the balance simulator (`pnpm balance`).

**Spec:** `docs/superpowers/specs/2026-12-06-indonesia-presidential-design.md` (approved by the owner 2026-12-14). Part 1's plan, `docs/superpowers/plans/2026-12-05-indonesia-house.md`, lists the wiring touch points.

## Global Constraints

- Pack id `idp`, label "Indonesia presidential", `gameType` "presidential", `currency` "Rp", board `packages/content/maps/id.json` (unchanged), home country `ID`, default leader `prabowo-subianto`.
- `rules`: `count: "popular"`, `spreadPct: 20`, `spreadRegions: 20`, `runningMateTurn: 5`, `memberPickEvery: 0`, `memberSharePct: 20`, and `id`'s meter rules (`steps: 15`, `contentionAt: 3`, `firstEntryMax: 2`, `costGrowth: 1.1`).
- Regions: part 1's 38 ids, names, seats (580 in all) and voters, in `id`'s `callOrder`. Groups: part 1's nine island groups and five national groups (same ids). Candidates: part 1's 16 ids, names and affiliations.
- A share in a province counts for the spread rule when it is at least `spreadPct` (pips over all pips there, compared as `100 * pips >= spreadPct * total`).
- Shares are of votes cast: only provinces where someone has a pip count toward the total.
- First count: win = more than half of votes cast **and** `spreadRegions` or more provinces at the spread share. Otherwise keep the top two, eliminate the rest at once (none with two left), `round += 1`, and campaign on. At any later count (`state.round > 1`): the higher vote total wins.
- Ranking and every tie: vote weight, then more pips, then more money spent, then the earlier seat (the US comparator).
- Never change `packages/content/packs/id/pack.json` or `us/pack.json`. `docs/balance/us.json` and `docs/balance/id.json` must come out identical if re-run.
- No luck factor for presidential maps (already the case).
- Words for this pack: "province(s)", "votes"; the US keeps "state(s)", "electoral votes".
- Commits: author Muhammad Emad Khan `<49183030+zoogor95@users.noreply.github.com>` (`GIT_AUTHOR_NAME`/`GIT_AUTHOR_EMAIL`), committer Claude `<noreply@anthropic.com>`, message ending with the session's two attribution lines. Branch `indonesia-presidential`.

## Review Focus

1. A race ending at the turn cap with untouched provinces: they must not count as votes, and the runoff must still produce a winner. Pinned in Task 1.
2. Two candidates where one has over 50% but fails the spread rule: no elimination, the runoff goes on with both, and the next count is decided on votes alone. Pinned in Task 1.
3. Three or more candidates cut to two at once, with a tie for second place: the tie order decides who goes on, and every cut candidate's locks open. Pinned in Task 1.
4. Election night or the results screen showing "electoral votes" or "States" on `idp`, or a runoff screen that says "Nobody reaches 291" when the real reason was the spread rule. Pinned in Task 4.
5. The US map's count, AI and balance quietly changing because shared code moved. Pinned in Tasks 1, 2 and 5 (the existing presidential tests and the US balance JSON).

---

### Task 1: Popular count in the engine

**Files:**
- Modify: `packages/core/src/types.ts`, `packages/core/src/pack.ts`, `packages/core/src/standing.ts`, `packages/core/src/election.ts`, `packages/core/src/index.ts` (exports)
- Test: `packages/core/test/popular.test.ts` (create)

**Interfaces:**
- Produces:
  - `RulesConfig.count?: "electoral" | "popular"`, `RulesConfig.spreadPct?: number`, `RulesConfig.spreadRegions?: number`. `validatePack`: `count` other than those two is an issue; `count: "popular"` on a parliamentary pack is an issue; with `"popular"`, `spreadPct` must be in 1..100 and `spreadRegions` a whole number from 0 to the region count.
  - `popularCount(pack: MapPack): boolean` in `standing.ts` (presidential and `rules.count === "popular"`).
  - `regionSeats` and `countedSeats`: popular packs split each province's `seats` by pip share (`splitSeats`), never leader-takes-all and never drawn.
  - `spreadCount(pack: MapPack, state: GameState): Record<string, number>`: provinces where each player is at the spread share.
  - `votesCast(pack: MapPack, state: GameState): number`: total `seats` of provinces where anyone has a pip.
  - `ElectionResult` gains `runoff: boolean` (this count sends the race to another round with no winner) and `cut: string[]` (everyone eliminated by this count; for the US count `[eliminated]` or `[]`), and optional `spread?: Record<string, number>` (popular only). `eliminated` keeps its meaning for the US and is `cut[cut.length - 1] ?? null` for popular.
  - `finishElection`: eliminates every id in `result.cut`; on `runoff` (or any cut) goes on exactly as the US elimination does today (round + 1, `final` if all in contention else `campaign`, income granted).
  - `popularVote`: popular packs split `voters` by pip share.
  - `majority(pack)` is unchanged (291 on `idp`); the UI uses `votesCast` for the live line.

- [ ] **Step 1: Write the failing tests** in `popular.test.ts`, with a fixture like `presidential.test.ts`'s but `rules: { ...PARLIAMENTARY_RULES, memberPickEvery: 0, runningMateTurn: 5, count: "popular", spreadPct: 20, spreadRegions: 3 }` over five regions (seats 30, 25, 20, 15, 10):
  - `validatePack` passes for the fixture and reports `rules.count` for `count: "popular"` on a parliamentary pack and for `count: "x"`; reports `rules.spreadRegions` for 6.
  - `projectedSeats` splits by pip share (a 3 vs b 1 in the 20-seat region gives 15 and 5) instead of 20 and 0.
  - Outright win: a has 60% of votes and is at 20% in 3 regions: `finishElection` gives `phase === "finished"`, `runoff === false`, `cut` empty, `ranking[0] === "a"`, `government.hasMajority === true`.
  - Spread fails: a has 60% but 20% in only 2 regions, three players: `runoff === true`, `cut` is the third-placed id, `phase` is `final` or `campaign`, `round === 2`, the cut player's pips are 0 and its locks gone.
  - Two players, a over 50% but spread fails: `runoff === true`, `cut` empty, both active, `round === 2`; the next count (round 2) with a still ahead finishes with a the winner even though the spread still fails.
  - Four players, tie for second on votes: the one with more pips goes on; with equal pips, more money spent goes on.
  - Untouched regions: only two regions have pips; `votesCast` equals their seats; a with 60% of those wins on the second count; `popularVote` ignores untouched regions.
  - `electionCalls` totals at the last call equal `countElection(...).seats`.
  - The existing `presidential.test.ts` passes unchanged (US behaviour).
- [ ] **Step 2: Run** `pnpm --filter @majority-map/core test` (expect FAIL in `popular.test.ts`: `popularCount`/`spreadCount` not exported).
- [ ] **Step 3: Implement** the interfaces above. `countPresidential` branches on `popularCount`; keep the US branch's code path byte-for-byte in behaviour.
- [ ] **Step 4: Run** the core tests (expect PASS, including `presidential.test.ts` and `election.test.ts`).
- [ ] **Step 5: Commit** "Popular count for presidential maps: vote share, spread rule and runoff".

### Task 2: Computer players for the popular count

**Files:**
- Modify: `packages/core/src/ai-smart.ts` (and `packages/core/src/ai.ts` only if Easy reads the count)
- Test: `packages/core/test/popular.test.ts`

**Interfaces:**
- Consumes: `popularCount`, `spreadCount` (Task 1).
- Produces: on popular packs a step's region value uses the vote-share gain (the parliamentary `share` path, not `hold`), plus, in round 1 while the player is at the spread share in fewer than `spreadRegions` provinces, a bonus for the step that first takes their share in a province to the spread share (size left to the implementer, tuned in Task 5).

- [ ] **Step 1: Failing tests:** `it.each(["easy", "normal", "hard"])` plays whole three-player matches on the fixture to `phase === "finished"` with valid plans (`validatePlan` empty every turn), a running mate picked on turn 5, and a single winner; on a board where the player is short of the spread, Hard's plan puts at least one step into a province where it is below 20% and one step would reach it.
- [ ] **Step 2: Run** the core tests (expect FAIL on the spread test).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the core tests (expect PASS) and `pnpm balance --pack us --games 4000`; its strategy and leader numbers must equal those in `docs/balance/us.json` (ignore dates or timings).
- [ ] **Step 5: Commit** "Computer players play for vote share and the spread rule".

### Task 3: The pack and its news

**Files:**
- Create: `packages/content/packs/idp/pack.json`, `packages/content/packs/idp/README.md`, `packages/content/news/idp.json`, `packages/content/test/idp-pack.test.ts`
- Modify: `packages/content/test/news.test.ts`, `packages/content/test/packs.test.ts` if it lists packs

**Interfaces:**
- Consumes: `count` rules (Task 1); `maps/id.json`; `packs/id/pack.json` (read, never changed).
- Produces: a valid `idp` pack per Global Constraints; `news/idp.json`.

- [ ] **Step 1: Failing test** `idp-pack.test.ts`, modelled on `id-pack.test.ts`: validates; `gameType` presidential, rules as Global Constraints; regions (ids, names, seats, voters) and `callOrder` equal `id`'s; group ids equal `id`'s; candidate ids and affiliations equal `id`'s; every modifier key exists; no money value of 100,000,000 or more; a three-Hard match plays to `finished` with a winner. In `news.test.ts`, add `["Indonesia presidential", idpNews]` (at least 150 headlines, 4 per kind, existing checks).
- [ ] **Step 2: Run** `pnpm --filter @majority-map/content test` (expect FAIL: no pack).
- [ ] **Step 3: Write `pack.json`** from `id`'s, with the presidential rules, costs and incomes copied as the starting point (tuned in Task 5), notes that may cite 2014, 2019 and 2024 presidential results by province (public record only), eight AI party names in part 1's style. **Write `news/idp.json`** from `news/id.json` plus presidential lines: `second_round` lines about a runoff, `member_picked` lines about running mates, `race_leader` and `race_close` in vote-share terms; no real person, party or religion in the jokes. **Write the README** like part 1's: the counting rule with its source (Law 7/2017; IFES 2024 FAQ), House seats as vote weight, running mates, the owner's legal confirmation and the open trademark check.
- [ ] **Step 4: Run** the content tests (expect PASS).
- [ ] **Step 5: Commit** "Indonesia presidential: pack and news".

### Task 4: Wiring and screens

**Files:**
- Modify: `apps/web/src/game/model.ts` (`MapId` gains `"idp"`, `MAPS.idp` with `board: idBoard`, `isMapId`, `describe` line "Presidential · national vote" for popular packs, `votesWord()` "votes" for popular, new `placeWord(plural?: boolean)` "province"/"state"/"region"), `apps/web/src/game/quick.ts` (`{ code: "ID", map: "idp" }`), `results.tsx`, `election.tsx`, `panels.tsx`, `recap.tsx`, `Leaderboards.tsx` and `Menu.tsx` where they say "State(s)" or "electoral votes"; `apps/web/src/game/portrait.test.ts` (`DRAWINGS_TO_COME` gains `"idp"`); `packages/server/src/room.ts` (`PACKS.idp`), `api.ts` (`HOME_COUNTRY.idp = "ID"`), `tournament.ts` (`MAP_NAME.idp`); `apps/web/src/game/useGame.ts` (the campaign goes on when `result.runoff` or `result.cut.length`, not only on `eliminated`)
- Test: `packages/server/test/api.test.ts`, `packages/server/test/room.test.ts`, `apps/web/e2e/indonesia-presidential.spec.ts` (create)

**Interfaces:**
- Consumes: `popularCount`, `spreadCount`, `votesCast`, `ElectionResult.runoff/cut/spread` (Task 1); the pack (Task 3).
- Produces the screens per the spec's Display section:
  - Top bar: round 1 "50% + 20% IN 20 PROVINCES", later "50% TO WIN"; each candidate's projected national share as a percentage of votes cast; your count of provinces at 20% ("12 of 20 provinces").
  - Region panel: "VOTE SHARE FROM PIPS" with your share and whether it clears 20%.
  - Election night: provinces "called west to east"; tally as percentages; the end card names the reason for a runoff: "No ticket cleared 20% in 20 provinces" or "No ticket won more than half the vote", then who is eliminated (all cut names), or "the runoff goes on with both" with two.
  - Results: "Provinces", "Votes" column as percentages.

- [ ] **Step 1: Failing tests.** Server: `checkSetup` accepts map `"idp"`; the leaderboard route accepts `map=idp&country=ID` (200). E2E `indonesia-presidential.spec.ts`, modelled on `indonesia.spec.ts`: pick `map-idp`; setup shows "Indonesia presidential · Presidential"; first leader `prabowo-subianto`; in a match the top bar contains "20% IN 20 PROVINCES" and "Rp", and the page has no "electoral votes" or "State"; then a prepared election (use the existing scenario helper pattern in `model.ts`, adding an `idp` runoff scenario) shows "cleared 20% in 20 provinces" and an elimination.
- [ ] **Step 2: Run** `pnpm --filter @majority-map/server test` and `pnpm --filter @majority-map/web exec playwright test --trace off e2e/indonesia-presidential.spec.ts` (expect FAIL).
- [ ] **Step 3: Implement.** Find every map-id list with `grep -rn '"id"' apps packages --include=*.ts --include=*.tsx` and part 1's commit (`git show 4881635 --stat`) as the checklist.
- [ ] **Step 4: Run** `pnpm -r typecheck`, `pnpm lint`, server, web and content unit tests, the new e2e spec and `e2e/us.spec.ts` to show the US screens still say "electoral votes" (expect PASS).
- [ ] **Step 5: Commit** "Indonesia presidential: wire into the app and the server, screens for the national vote".

### Task 5: Balance and finish

**Files:**
- Modify: `packages/content/packs/idp/pack.json` (costs, incomes, `aiTuning`, `customPrices`), `.github/workflows/ci.yml` (matrix gains `idp`), `packages/content/packs/idp/README.md` (balance table)
- Create: `docs/balance/idp.md`, `docs/balance/idp.json`

- [ ] **Step 1: Run** `pnpm balance --pack idp --games 4000` (expect a first result that may fail the gate).
- [ ] **Step 2: Tune** the pack (and the Task 2 spread bonus if the AI ignores the rule: check the share of first counts that go to a runoff is between 30% and 80%, reported in `idp.md`) until the gate passes with at least 2 points of margin, and also passes with seed 2 (part 1 passed only seed 1).
- [ ] **Step 3: Run** `pnpm balance --pack us` and `--pack id` and confirm their strategy and leader numbers equal the committed JSON files.
- [ ] **Step 4: Full pass:** `pnpm -r typecheck`, `pnpm lint`, every package's tests, the whole Playwright suite (expect all green).
- [ ] **Step 5: Commit** "Indonesia presidential: balance". Push, open the PR (attribution lines first), assign and request review from the owner.

### After the code (not repository files)

Update the owner's design document and canvas with the presidential map (as part 1 did), and show the owner the candidate notes for the presidential pack with the PR.
