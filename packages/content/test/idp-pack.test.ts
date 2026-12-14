import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createMatch, finishElection, majority, planAi, popularCount, resolveTurn, totalSeats, validatePack, type ElectionResult, type MapPack, type Plan } from "@majority-map/core";
import idJson from "../packs/id/pack.json" with { type: "json" };
import idpJson from "../packs/idp/pack.json" with { type: "json" };

const id = idJson as MapPack;
const idp = idpJson as MapPack;
const board = JSON.parse(readFileSync(new URL("../maps/id.json", import.meta.url), "utf8")) as { regions: { id: string; seats: number }[] };
const MONEY_LIMIT = 100_000_000;

describe("Indonesia presidential pack", () => {
  it("validates, and is a presidential race counted by national vote with Indonesia's spread rule", () => {
    expect(validatePack(idp)).toEqual([]);
    expect(idp.gameType).toBe("presidential");
    expect(idp.currency).toBe("Rp");
    expect(popularCount(idp)).toBe(true);
    expect(idp.rules).toMatchObject({ count: "popular", spreadPct: 20, spreadRegions: 20, runningMateTurn: 5, memberPickEvery: 0, memberSharePct: 20, steps: 15, contentionAt: 3, firstEntryMax: 2, costGrowth: 1.1 });
  });

  it("uses the House map's 38 provinces, their seats as vote weight, voters and call order", () => {
    expect(totalSeats(idp)).toBe(580);
    expect(majority(idp)).toBe(291);
    const shape = (p: MapPack) => p.regions.map((r) => ({ id: r.id, name: r.name, seats: r.seats, voters: r.voters }));
    expect(shape(idp)).toEqual(shape(id));
    expect(idp.callOrder).toEqual(id.callOrder);
    expect(Object.fromEntries(idp.regions.map((r) => [r.id, r.seats]))).toEqual(Object.fromEntries(board.regions.map((r) => [r.id, r.seats])));
  });

  it("has the House map's groups and politicians, so drawings and the reviewed list are shared", () => {
    expect(idp.groups.map((g) => g.id)).toEqual(id.groups.map((g) => g.id));
    expect(idp.candidates.map((c) => [c.id, c.name, c.affiliation])).toEqual(id.candidates.map((c) => [c.id, c.name, c.affiliation]));
    const groups = new Set(idp.groups.map((g) => g.id));
    for (const c of idp.candidates) for (const g of Object.keys(c.modifiers)) expect(groups.has(g), `${c.id}: ${g}`).toBe(true);
  });

  it("keeps every amount in the money formatter's range", () => {
    expect(idp.rules.baseIncome).toBeLessThan(MONEY_LIMIT);
    for (const r of idp.regions) expect(r.baseCost).toBeLessThan(MONEY_LIMIT);
    for (const g of idp.groups) {
      expect(g.income).toBeLessThan(MONEY_LIMIT);
      expect(g.baseCost ?? 0).toBeLessThan(MONEY_LIMIT);
    }
  });

  it("plays a full race between Hard AIs to one winner", () => {
    const leaders = idp.candidates.slice(0, 3).map((c) => c.id);
    let s = createMatch(idp, { seed: 11, players: leaders.map((leaderId, i) => ({ id: `p${i}`, leaderId, party: { name: `P${i}`, color: `#00000${i}`, emblem: `e${i}` } })) });
    let rng = 5;
    let last: ElectionResult | null = null;
    for (let guard = 0; guard < 160 && s.phase !== "finished"; guard++) {
      if (s.phase === "election") {
        const done = finishElection(idp, s);
        last = done.result;
        s = done.state;
        continue;
      }
      const plans: Record<string, Plan> = {};
      for (const p of s.players) {
        const r = planAi(idp, s, p.id, "hard", rng);
        rng = r.rng;
        plans[p.id] = r.plan;
      }
      s = resolveTurn(idp, s, plans).state;
    }
    expect(s.phase).toBe("finished");
    expect(last!.government.hasMajority).toBe(true);
  });
});
