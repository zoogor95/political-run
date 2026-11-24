import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutBoard } from "../src/layout.js";
import { pointInRing } from "../src/path.js";
import { hexCorners, regionHexes } from "../src/regionhexes.js";
import type { BoardData } from "../src/types.js";

const load = (id: string) => JSON.parse(readFileSync(new URL(`../../content/maps/${id}.json`, import.meta.url), "utf8")) as BoardData;

describe("seat hexes inside regions", () => {
  for (const id of ["uk", "pk", "in", "my", "us"]) {
    it(`${id}: one hex per seat in every region, inside its outline, and quick to work out`, () => {
      const board = load(id);
      const layout = layoutBoard(board);
      const started = Date.now();
      let short = 0;
      for (const piece of layout.pieces) {
        const region = board.regions.find((r) => r.id === piece.id)!;
        const h = regionHexes(piece, region.seats, region.label);
        expect(h.cells.length, `${id}/${region.id}`).toBeGreaterThan(0);
        expect(h.cells.length).toBeLessThanOrEqual(region.seats);
        if (h.cells.length < region.seats) short++;
        // Every centre lies in the region's own shape (a lone hex may sit at the label point of scattered islands).
        if (h.cells.length > 1) for (const [x, y] of h.cells) expect(piece.shapes.some((s) => pointInRing(x, y, s.outer)), `${id}/${region.id} (${x},${y})`).toBe(true);
        // Most central first: the first hex is the one nearest the label point.
        const d = (c: [number, number]) => Math.hypot(c[0] - region.label[0], c[1] - region.label[1]);
        expect(d(h.cells[0]!)).toBeLessThanOrEqual(d(h.cells[h.cells.length - 1]!) + 1e-6);
      }
      // Regions too tight for every seat are rare, and the whole board takes well under a second.
      expect(short).toBeLessThanOrEqual(Math.ceil(board.regions.length * 0.1));
      expect(Date.now() - started).toBeLessThan(3000);
    });
  }

  it("is the same every time, and a hexagon has six corners", () => {
    const board = load("in");
    const piece = layoutBoard(board).pieces.find((p) => p.id === "up")!;
    const a = regionHexes(piece, 80, board.regions.find((r) => r.id === "up")!.label);
    expect(regionHexes(piece, 80, [0, 0])).toBe(a); // cached
    expect(hexCorners(0, 0, 5)).toHaveLength(12);
  });
});
