import { describe, expect, it } from "vitest";
import {
  PARLIAMENTARY_RULES,
  countElection,
  createMatch,
  electionCalls,
  finishElection,
  playerById,
  popularCount,
  popularVote,
  projectedSeats,
  spreadCount,
  validatePack,
  votesCast,
  type GameState,
  type MapPack,
} from "../src/index.js";
import { setSteps, testPack } from "./fixtures.js";

/**
 * A small Presidential map counted by national vote (Indonesia's rule): 100 votes over five regions. A ticket wins outright
 * with more than half the votes cast and at least 20% in 3 regions; otherwise the top two go to a runoff.
 */
export const popularPack: MapPack = {
  ...testPack,
  id: "test-popular",
  name: "Testland (national vote)",
  gameType: "presidential",
  currency: "$",
  rules: { ...PARLIAMENTARY_RULES, memberPickEvery: 0, runningMateTurn: 5, count: "popular", spreadPct: 20, spreadRegions: 3 },
  regions: [
    { id: "r1", name: "One", seats: 30, baseCost: 10_000, voters: 3000 },
    { id: "r2", name: "Two", seats: 25, baseCost: 10_000, voters: 2500 },
    { id: "r3", name: "Three", seats: 20, baseCost: 10_000, voters: 2000 },
    { id: "r4", name: "Four", seats: 15, baseCost: 10_000, voters: 1500 },
    { id: "r5", name: "Five", seats: 10, baseCost: 10_000, voters: 1000 },
  ],
  groups: [
    { id: "capital", name: "Capital", kind: "state", regions: ["r1"], income: 50_000 },
    { id: "mainland", name: "Mainland", kind: "state", regions: ["r1", "r2", "r3", "r4", "r5"], income: 50_000 },
    { id: "unions", name: "Trade unions", kind: "national", regions: [], income: 40_000, baseCost: 30_000 },
  ],
};

function match(players = ["a", "b", "c"]): GameState {
  const leaders = ["ann", "bob", "cat", "dev", "eve"];
  return createMatch(popularPack, {
    seed: 7,
    players: players.map((id, i) => ({ id, leaderId: leaders[i]!, party: { name: `${id} Party`, color: `#00000${i}`, emblem: `e${i}` } })),
  });
}

function atElection(steps: Record<string, Record<string, number>>, players?: string[]): GameState {
  const s = match(players);
  for (const [region, byPlayer] of Object.entries(steps)) for (const [id, n] of Object.entries(byPlayer)) setSteps(s, region, id, n, 1);
  s.phase = "election";
  s.turn = 9;
  return s;
}

describe("Popular count: rules", () => {
  it("validates the count settings", () => {
    expect(validatePack(popularPack)).toEqual([]);
    expect(popularCount(popularPack)).toBe(true);
    const paths = (p: MapPack) => validatePack(p).map((i) => i.path);
    expect(paths({ ...testPack, rules: { ...testPack.rules, count: "popular", spreadPct: 20, spreadRegions: 1 } })).toContain("rules.count");
    expect(paths({ ...popularPack, rules: { ...popularPack.rules, count: "x" as "popular" } })).toContain("rules.count");
    expect(paths({ ...popularPack, rules: { ...popularPack.rules, spreadRegions: 6 } })).toContain("rules.spreadRegions");
    expect(paths({ ...popularPack, rules: { ...popularPack.rules, spreadPct: 0 } })).toContain("rules.spreadPct");
  });

  it("splits each region's votes by pip share, not leader takes all", () => {
    const s = atElection({ r3: { a: 3, b: 1 } });
    expect(projectedSeats(popularPack, s)).toEqual({ a: 15, b: 5, c: 0 });
  });

  it("counts regions at 20% or more for the spread rule, exactly 20% included", () => {
    const s = atElection({ r1: { a: 4, b: 1 }, r3: { b: 4, a: 1 }, r4: { a: 1, c: 5 } });
    expect(spreadCount(popularPack, s)).toEqual({ a: 2, b: 2, c: 1 });
  });
});

describe("Popular count: winning and the runoff", () => {
  it("ends the match when a ticket has more than half the votes and 20% in enough regions", () => {
    const s = atElection({ r1: { a: 4, b: 1 }, r2: { a: 4, b: 1 }, r3: { b: 4, a: 1 }, r4: { a: 1, c: 3 }, r5: { c: 4 } });
    const { state, result } = finishElection(popularPack, s);
    expect(result.seats).toEqual({ a: 52, b: 27, c: 21 });
    expect(result.spread).toEqual({ a: 4, b: 3, c: 2 });
    expect(result.runoff).toBe(false);
    expect(result.cut).toEqual([]);
    expect(result.ranking[0]).toBe("a");
    expect(result.government.hasMajority).toBe(true);
    expect(state.phase).toBe("finished");
  });

  it("sends the top two to a runoff when the leader misses the spread rule, and cuts the rest", () => {
    const s = atElection({ r1: { a: 5 }, r2: { a: 5 }, r3: { b: 4 }, r4: { c: 4 }, r5: { b: 2, c: 2 } });
    s.locked.r4 = "c";
    const { state, result } = finishElection(popularPack, s);
    expect(result.seats).toEqual({ a: 55, b: 25, c: 20 });
    expect(result.runoff).toBe(true);
    expect(result.cut).toEqual(["c"]);
    expect(result.eliminated).toBe("c");
    expect(result.government.hasMajority).toBe(false);
    expect(playerById(state, "c").eliminated).toBe(9);
    expect(state.meters.r4!.c!.steps).toBe(0);
    expect(state.locked.r4).toBeUndefined();
    expect(state.round).toBe(2);
    expect(state.phase).toBe("campaign"); // r4 is empty now, so out of contention
  });

  it("with two tickets, a missed spread rule means a runoff with both, decided on votes alone", () => {
    const s = atElection({ r1: { a: 5 }, r2: { a: 5 }, r3: { b: 4 }, r4: { b: 4 }, r5: { b: 2 } }, ["a", "b"]);
    const first = finishElection(popularPack, s);
    expect(first.result.runoff).toBe(true);
    expect(first.result.cut).toEqual([]);
    expect(first.result.eliminated).toBeNull();
    expect(first.state.players.every((p) => p.eliminated === undefined)).toBe(true);
    expect(first.state.round).toBe(2);
    // The runoff's count: the spread rule no longer applies.
    const again = finishElection(popularPack, { ...first.state, phase: "election" });
    expect(again.result.runoff).toBe(false);
    expect(again.result.ranking[0]).toBe("a");
    expect(again.state.phase).toBe("finished");
  });

  it("cuts everyone outside the top two at once; a tie for second goes to more pips, then more money spent", () => {
    // a 55 (r1, r2); b 20 (r3, 4 pips); c 20 (r4 and half of r5, 5 pips); d 5.
    const s = atElection({ r1: { a: 5 }, r2: { a: 5 }, r3: { b: 4 }, r4: { c: 4 }, r5: { c: 1, d: 1 } }, ["a", "b", "c", "d"]);
    const r = countElection(popularPack, s);
    expect(r.seats).toEqual({ a: 55, b: 20, c: 20, d: 5 });
    expect(r.ranking).toEqual(["a", "c", "b", "d"]);
    expect(r.cut).toEqual(["b", "d"]);
    const after = finishElection(popularPack, s).state;
    expect(after.players.filter((p) => p.eliminated !== undefined).map((p) => p.id)).toEqual(["b", "d"]);

    const t = atElection({ r1: { a: 5 }, r2: { a: 5 }, r3: { b: 5 }, r4: { c: 4 }, r5: { c: 1, d: 1 } }, ["a", "b", "c", "d"]);
    playerById(t, "b").spent = 90_000;
    playerById(t, "c").spent = 60_000;
    expect(countElection(popularPack, t).cut).toEqual(["c", "d"]);
  });

  it("counts only regions where someone campaigned, so a short race still has a winner", () => {
    const s = atElection({ r1: { a: 3, b: 2 }, r2: { a: 3, b: 2 } }, ["a", "b"]);
    expect(votesCast(popularPack, s)).toBe(55);
    const first = finishElection(popularPack, s);
    expect(first.result.seats).toEqual({ a: 33, b: 22 });
    expect(first.result.runoff).toBe(true); // a is at 20% in only 2 regions
    const again = finishElection(popularPack, { ...first.state, phase: "election" });
    expect(again.result.ranking[0]).toBe("a");
    expect(again.state.phase).toBe("finished");
    expect(popularVote(popularPack, s)).toEqual({ a: 3300, b: 2200 });
  });

  it("calls regions one by one and agrees with the count", () => {
    const s = atElection({ r1: { a: 4, b: 1 }, r2: { a: 4, b: 1 }, r3: { b: 4, a: 1 }, r4: { a: 1, c: 3 }, r5: { c: 4 } });
    expect(electionCalls(popularPack, s).at(-1)!.totals).toEqual(countElection(popularPack, s).seats);
  });
});
