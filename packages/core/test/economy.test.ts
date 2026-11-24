import { baseIncomeFor, groupIncomeFor } from "../src/index.js";
import { describe, expect, it } from "vitest";
import {
  allInContention,
  finishElection,
  groupController,
  paymentOrder,
  resolveTurn,
  stepCost,
  validatePack,
  validatePlan,
} from "../src/index.js";
import { newMatch, richen, setSteps, testPack as pack } from "./fixtures.js";

// Test map: North (10K), South (10K), City (20K).
// State groups: Capital = City; Mainland = North + South + City (40K in campaign cost). National group: Trade unions.
// Leaders: a = Ann (+10% Capital), b = Bob (-10% Mainland), c = Cat (+50% Capital).

describe("test fixture", () => {
  it("is a valid pack", () => {
    expect(validatePack(pack)).toEqual([]);
  });
});

describe("state group control", () => {
  it("goes to whoever leads regions worth more than half the group's campaign cost", () => {
    const s = newMatch();
    setSteps(s, "city", "a", 1); // 20K of Mainland's 40K: exactly half
    expect(groupController(pack, s, "capital")).toBe("a");
    expect(groupController(pack, s, "mainland")).toBeNull();
    setSteps(s, "north", "a", 1); // 30K: over half
    expect(groupController(pack, s, "mainland")).toBe("a");
  });

  it("counts any lead, in contention or not, and the lead can change hands", () => {
    const s = newMatch();
    setSteps(s, "city", "a", 1, 1);
    setSteps(s, "city", "b", 1, 2); // equal steps: a got there first
    expect(groupController(pack, s, "capital")).toBe("a");
    setSteps(s, "city", "b", 2);
    expect(groupController(pack, s, "capital")).toBe("b");
  });
});

describe("national groups", () => {
  it("have their own meter with the same step rules, priced by the group modifier", () => {
    const s = newMatch(["a", "b", "c", "d"]);
    expect(stepCost(pack, s.players[3]!, "unions", 1)).toBe(27_000); // Dev: +10% Trade unions
    expect(validatePlan(pack, s, "a", { steps: { unions: 3 } }).map((i) => i.code)).toEqual(["entry_limit"]);
    richen(s);
    const r = resolveTurn(pack, s, { a: { steps: { unions: 2 } }, b: { steps: { unions: 2 } } });
    expect(r.events.find((e) => e.type === "conflict")).toMatchObject({ regionId: "unions", playerIds: ["a", "b"] });
  });

  it("are controlled by leading with at least 3 steps", () => {
    const s = newMatch();
    setSteps(s, "unions", "a", 2);
    expect(groupController(pack, s, "unions")).toBeNull();
    setSteps(s, "unions", "a", 3);
    expect(groupController(pack, s, "unions")).toBe("a");
  });

  it("don't count toward contention", () => {
    const s = newMatch();
    for (const r of ["north", "south", "city"]) setSteps(s, r, "a", 3);
    expect(allInContention(pack, s)).toBe(true); // nobody is on the Trade unions meter
  });

  it("can't take party members", () => {
    const s = newMatch();
    s.turn = 5;
    setSteps(s, "unions", "a", 2);
    expect(validatePlan(pack, s, "a", { pick: "dev", assign: { dev: "unions" } })[0]!.code).toBe("bad_assign");
  });
});

describe("income", () => {
  it("every step cost and income is a whole number of the money step", () => {
    const s = newMatch();
    for (let step = 1; step <= 15; step++) for (const t of ["north", "south", "city", "unions"]) expect(stepCost(pack, s.players[1]!, t, step) % 1000).toBe(0);
    expect(stepCost({ ...pack, regions: pack.regions.map((r) => ({ ...r, baseCost: 1 })) }, s.players[0]!, "north", 1)).toBe(1000); // never below 1K
  });

  it("pays base money plus each group controlled, adjusted by the player's modifier, into that group's wallet", () => {
    const s = newMatch();
    richen(s, 1_000_000);
    setSteps(s, "city", "a", 1);
    setSteps(s, "north", "a", 1);
    setSteps(s, "unions", "b", 3);
    const { state, events } = resolveTurn(pack, s, {});
    const a = state.players[0]!;
    expect(a.money).toBe(1_000_000 + baseIncomeFor(pack, 3)); // three players: 210K of the pack's 250K
    expect(a.wallets).toMatchObject({ capital: 46_000, mainland: 42_000 }); // group incomes shrink like the base (x0.84 at three players); Ann: +10% Capital
    expect(state.players[1]!.wallets.unions).toBe(34_000);
    expect(events).toContainEqual({ type: "income", playerId: "a", base: baseIncomeFor(pack, 3), groups: { capital: 46_000, mainland: 42_000 } });
  });

  it("GDD example: +25% turns 50K of income into 62.5K, rounded to the nearest 1K: 63K", () => {
    const s = newMatch(["a", "b"]); // two players: group incomes unscaled
    s.players[0]!.leaderId = "cat"; // +50% Capital
    s.players[0]!.members.push({ candidateId: "bob", regionId: null, assignedTurn: null }); // nothing on Capital
    const half = { ...pack, candidates: pack.candidates.map((c) => (c.id === "cat" ? { ...c, modifiers: { capital: 25 } } : c)) };
    setSteps(s, "city", "a", 1);
    expect(resolveTurn(half, s, {}).state.players[0]!.wallets.capital).toBe(63_000);
  });

  it("stops when control is lost, but money already earned stays", () => {
    let s = newMatch();
    richen(s);
    setSteps(s, "city", "a", 1);
    s = resolveTurn(pack, s, {}).state;
    expect(s.players[0]!.wallets.capital).toBe(46_000);
    const r = resolveTurn(pack, s, { b: { steps: { city: 2 } } });
    expect(r.events).toContainEqual({ type: "control_lost", groupId: "capital", playerId: "a" });
    expect(r.events).toContainEqual({ type: "control_gained", groupId: "capital", playerId: "b" });
    expect(r.state.players[0]!.wallets.capital).toBe(46_000);
    expect(r.state.players[1]!.wallets.capital).toBe(42_000); // Bob has no Capital modifier (his -10% is on Mainland)
  });
});

describe("spending", () => {
  it("shares the money out exactly when the usual order would strand it: a region must not use up the national wallet a national meter needs", () => {
    const s = newMatch();
    const a = s.players[0]!;
    a.money = 0;
    // Mainland money (40K) can pay only North, South and City; Trade unions money (30K) can pay anything. The usual order
    // takes the smaller balance first, so North and South would drain the Trade unions wallet and leave its own meter unpaid.
    a.wallets = { capital: 0, mainland: 40_000, unions: 30_000 };
    const plan = { steps: { north: 1, south: 1, unions: 1 } };
    expect(validatePlan(pack, s, "a", plan)).toEqual([]);
    const moved = resolveTurn(pack, s, { a: plan }).events.filter((e) => e.type === "moved");
    const paid = Object.fromEntries(moved.map((e) => [e.regionId, e.paidFrom]));
    expect(paid.unions).toEqual({ unions: 30_000 });
    expect(paid.north).toEqual({ mainland: 10_000 });
    expect(paid.south).toEqual({ mainland: 10_000 });
    // And a plan that really can't be paid is still refused.
    a.wallets = { capital: 0, mainland: 10_000, unions: 30_000 };
    expect(validatePlan(pack, s, "a", { steps: { north: 1, south: 1, unions: 1 } }).map((i) => i.code)).toContain("not_enough_money");
  });

  it("pays from eligible group wallets, smallest balance first, then base money", () => {
    const s = newMatch();
    const a = s.players[0]!;
    a.money = 100_000;
    a.wallets = { capital: 5_000, mainland: 30_000, unions: 2_000 };
    expect(paymentOrder(pack, a, "city")).toEqual(["unions", "capital", "mainland", "base"]);
    expect(paymentOrder(pack, a, "north")).toEqual(["unions", "mainland", "base"]); // Capital money only works in City
    setSteps(s, "city", "a", 1);
    const cost = stepCost(pack, a, "city", 2); // 19,800 with Ann's bonus
    const r = resolveTurn(pack, s, { a: { steps: { city: 2 } } });
    expect(r.events.find((e) => e.type === "moved")).toMatchObject({ cost, paidFrom: { unions: 2_000, capital: 5_000, mainland: cost - 7_000 } });
  });

  it("only counts money that can be spent where the plan spends it", () => {
    const s = newMatch();
    const a = s.players[0]!;
    a.money = 0;
    a.wallets = { capital: 100_000, mainland: 0, unions: 0 };
    expect(validatePlan(pack, s, "a", { steps: { north: 1 } }).map((i) => i.code)).toEqual(["not_enough_money"]);
    expect(validatePlan(pack, s, "a", { steps: { city: 1 } })).toEqual([]);
  });

  it("checks a whole plan the same way it will be paid", () => {
    const s = newMatch();
    const a = s.players[0]!;
    a.money = 10_000;
    a.wallets = { capital: 0, mainland: 0, unions: 10_000 };
    // North is paid first (pack order) from Trade unions money, then South from base money.
    expect(validatePlan(pack, s, "a", { steps: { south: 1, north: 1 } })).toEqual([]);
    const r = resolveTurn(pack, s, { a: { steps: { south: 1, north: 1 } } });
    expect(r.events.filter((e) => e.type === "moved").map((e) => e.type === "moved" && e.paidFrom)).toEqual([{ unions: 10_000 }, { base: 10_000 }]);
    expect(validatePlan(pack, s, "a", { steps: { south: 1, north: 1, city: 1 } }).map((i) => i.code)).toEqual(["not_enough_money"]);
  });

  it("money lost in a conflict comes out of the wallets the same way", () => {
    const s = newMatch();
    s.players[0]!.wallets.unions = 4_000;
    const r = resolveTurn(pack, s, { a: { steps: { north: 1 } }, b: { steps: { north: 1 } } });
    expect(r.state.players[0]!.wallets.unions).toBe(0);
    expect(r.state.players[0]!.money).toBe(baseIncomeFor(pack, 3) - 6_000 + baseIncomeFor(pack, 3));
  });
});

describe("second round", () => {
  it("cuts region pips but leaves national group meters alone", () => {
    const s = newMatch(["a", "b"]);
    setSteps(s, "north", "a", 8);
    setSteps(s, "south", "b", 8);
    setSteps(s, "city", "a", 4);
    setSteps(s, "city", "b", 4);
    setSteps(s, "unions", "a", 6);
    s.phase = "election";
    // North and South get 40 seats each and City an even 76, so this board is a 78-78 tie.
    const evenPack = { ...pack, regions: pack.regions.map((r) => ({ ...r, seats: r.id === "city" ? 76 : 40 })) };
    const { state, result } = finishElection(evenPack, s);
    expect(result.secondRound).toBe(true);
    expect(state.meters.north!.a!.steps).toBe(3);
    expect(state.meters.unions!.a!.steps).toBe(6);
  });
});

describe("calm first turn", () => {
  const plans = { a: { steps: { north: 1 } }, b: { steps: { north: 1 } } };
  it("lets parties aiming at the same step on turn 1 all have it", () => {
    const s = newMatch(["a", "b"]);
    richen(s);
    s.calmStart = true;
    const r = resolveTurn(pack, s, plans);
    expect(r.events.some((e) => e.type === "conflict")).toBe(false);
    expect(r.events.filter((e) => e.type === "moved")).toHaveLength(2);
    expect(r.state.meters.north!.a!.steps).toBe(1);
    expect(r.state.meters.north!.b!.steps).toBe(1);
  });

  it("changes nothing when the option is off, and nothing after turn 1", () => {
    const off = newMatch(["a", "b"]);
    richen(off);
    expect(resolveTurn(pack, off, plans).events.some((e) => e.type === "conflict")).toBe(true);
    const later = newMatch(["a", "b"]);
    richen(later);
    later.calmStart = true;
    later.turn = 2;
    expect(resolveTurn(pack, later, plans).events.some((e) => e.type === "conflict")).toBe(true);
  });
});

describe("group incomes at bigger tables", () => {
  it("shrink by the same ratio as the base income", () => {
    const capital = pack.groups.find((g) => g.id === "capital")!;
    expect(groupIncomeFor(pack, capital, 2)).toBe(capital.income);
    expect(groupIncomeFor(pack, capital, 3)).toBe(42_000); // 210K / 250K of 50K
    expect(groupIncomeFor(pack, capital, 8)).toBeLessThan(groupIncomeFor(pack, capital, 5));
  });
});
