import { describe, expect, it } from "vitest";
import { boardStyles, electionStyles, pack, scenarioGame } from "./model";

describe("seat hexes on the board", () => {
  const state = scenarioGame("hung");

  it("draws none when off", () => {
    for (const s of Object.values(boardStyles(state, {}, null, null))) expect(s.hexes).toBeUndefined();
  });

  it("leader: every seat of a region that somebody leads takes that party's colour", () => {
    const styles = boardStyles(state, {}, null, null, null, "leader");
    for (const r of pack.regions) {
      const hexes = styles[r.id]!.hexes!;
      expect(hexes, r.id).toHaveLength(1);
      expect(hexes[0]!.count).toBe(r.seats);
    }
  });

  it("split: the projected seats of each party, biggest first, adding up to the region's seats", () => {
    const styles = boardStyles(state, {}, null, null, null, "split");
    for (const r of pack.regions) {
      const hexes = styles[r.id]!.hexes!;
      expect(hexes.reduce((a, h) => a + h.count, 0), r.id).toBe(r.seats);
      for (let i = 1; i < hexes.length; i++) expect(hexes[i - 1]!.count).toBeGreaterThanOrEqual(hexes[i]!.count);
    }
  });

  it("regions nobody has a step in show empty hexes only", () => {
    const fresh = boardStyles(state, {}, null, null, null, "leader");
    const none = { ...state, meters: Object.fromEntries(Object.entries(state.meters).map(([r, m]) => [r, Object.fromEntries(Object.entries(m).map(([p, x]) => [p, { ...x, steps: 0, entered: false, reached: [] }]))])) };
    const blank = boardStyles(none, {}, null, null, null, "leader");
    expect(Object.values(fresh).every((s) => (s.hexes?.length ?? 0) > 0)).toBe(true);
    expect(Object.values(blank).every((s) => s.hexes?.length === 0)).toBe(true);
  });

  it("election night: called regions get their winner's colour or their seat split, uncalled ones empty hexes", () => {
    const calls = [{ regionId: pack.regions[0]!.id, seats: { you: 30, tea: 27 }, winner: "you" }];
    const leader = electionStyles(state, calls, 1, "leader");
    expect(leader[pack.regions[0]!.id]!.hexes).toEqual([{ color: expect.any(Number), count: pack.regions[0]!.seats }]);
    expect(leader[pack.regions[1]!.id]!.hexes).toEqual([]);
    const split = electionStyles(state, calls, 1, "split");
    expect(split[pack.regions[0]!.id]!.hexes!.map((h) => h.count)).toEqual([30, 27]);
    expect(electionStyles(state, calls, 1)[pack.regions[0]!.id]!.hexes).toBeUndefined();
  });
});
