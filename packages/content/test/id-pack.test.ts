import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countElection, createMatch, finishElection, majority, planAi, resolveTurn, totalSeats, validatePack, type MapPack, type Plan } from "@majority-map/core";
import idJson from "../packs/id/pack.json" with { type: "json" };

const id = idJson as MapPack;
const board = JSON.parse(readFileSync(new URL("../maps/id.json", import.meta.url), "utf8")) as { regions: { id: string; seats: number }[] };
/** The money formatter shows millions with two decimals; amounts from 100M up would read badly. */
const MONEY_LIMIT = 100_000_000;

describe("Indonesia pack", () => {
  it("validates", () => {
    expect(validatePack(id)).toEqual([]);
  });

  it("has the House's 580 seats in 38 provinces and needs 291 for a majority", () => {
    expect(id.regions).toHaveLength(38);
    expect(totalSeats(id)).toBe(580);
    expect(majority(id)).toBe(291);
  });

  it("has the board's regions and seat counts", () => {
    expect(Object.fromEntries(id.regions.map((r) => [r.id, r.seats]))).toEqual(Object.fromEntries(board.regions.map((r) => [r.id, r.seats])));
  });

  it("puts every region in at least one state group", () => {
    const grouped = new Set(id.groups.filter((g) => g.kind === "state").flatMap((g) => g.regions));
    expect(id.regions.filter((r) => !grouped.has(r.id)).map((r) => r.id)).toEqual([]);
  });

  it("spreads about 204 million voters across the regions by seats", () => {
    const total = id.regions.reduce((a, r) => a + (r.voters ?? 0), 0);
    expect(Math.abs(total - 204_000_000)).toBeLessThan(1_000_000);
  });

  it("uses no religious or ethnic groups: groups are places and kinds of work, age or sex", () => {
    expect(id.groups.map((g) => g.id).sort()).toEqual([
      "bali-nusa", "farmers", "java-central-east", "java-west", "kalimantan", "maluku", "papua", "sulawesi", "sumatra-north", "sumatra-south", "urban", "women", "workers", "youth",
    ]);
    const states = Object.fromEntries(id.groups.filter((g) => g.kind === "state").map((g) => [g.id, g.regions]));
    expect(states).toEqual({
      "sumatra-north": ["ac", "su", "sb", "ri"],
      "sumatra-south": ["ja", "ss", "be", "la", "bb", "kr"],
      "java-west": ["jk", "bt", "jb"],
      "java-central-east": ["jt", "yo", "ji"],
      "bali-nusa": ["ba", "nb", "nt"],
      kalimantan: ["ku", "kb", "kt", "ks", "ki"],
      sulawesi: ["sa", "st", "sn", "sg", "go", "sr"],
      maluku: ["ma", "mu"],
      papua: ["pa", "pb", "ps", "pt", "pe", "pd"],
    });
  });

  it("has 16 candidates with stable ids, a party each and modifiers for real groups", () => {
    expect(id.candidates).toHaveLength(16);
    const groups = new Set(id.groups.map((g) => g.id));
    for (const c of id.candidates) {
      expect(c.id).toMatch(/^[a-z-]+$/);
      expect(c.affiliation).not.toBe("");
      for (const g of Object.keys(c.modifiers)) expect(groups.has(g), `${c.id}: ${g}`).toBe(true);
    }
  });

  it("keeps every amount in the money formatter's range", () => {
    expect(id.rules.baseIncome).toBeLessThan(MONEY_LIMIT);
    for (const r of id.regions) expect(r.baseCost).toBeLessThan(MONEY_LIMIT);
    for (const g of id.groups) {
      expect(g.income).toBeLessThan(MONEY_LIMIT);
      expect(g.baseCost ?? 0).toBeLessThan(MONEY_LIMIT);
    }
  });

  it("plays a full match between Hard AIs to a 580-seat result", () => {
    const leaders = id.candidates.slice(0, 3).map((c) => c.id);
    let s = createMatch(id, { seed: 11, players: leaders.map((leaderId, i) => ({ id: `p${i}`, leaderId, party: { name: `P${i}`, color: `#00000${i}`, emblem: `e${i}` } })) });
    let rng = 5;
    for (let guard = 0; guard < 120 && s.phase !== "finished"; guard++) {
      if (s.phase === "election") {
        const count = countElection(id, s);
        expect(Object.values(count.seats).reduce((a, b) => a + b, 0)).toBe(580);
        s = finishElection(id, s).state;
        continue;
      }
      const plans: Record<string, Plan> = {};
      for (const p of s.players) {
        const r = planAi(id, s, p.id, "hard", rng);
        rng = r.rng;
        plans[p.id] = r.plan;
      }
      s = resolveTurn(id, s, plans).state;
    }
    expect(s.phase).toBe("finished");
  });
});
