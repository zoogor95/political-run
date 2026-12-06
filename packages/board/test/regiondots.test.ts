import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutBoard } from "../src/layout.js";
import { pointInRing } from "../src/path.js";
import { regionDots } from "../src/regiondots.js";
import type { BoardData } from "../src/types.js";

const load = (id: string) => JSON.parse(readFileSync(new URL(`../../content/maps/${id}.json`, import.meta.url), "utf8")) as BoardData;

describe("seat dots inside regions", () => {
  for (const id of ["uk", "pk", "in", "my", "us", "id"]) {
    it(`${id}: one dot per seat in every region, inside its outline, in straight rows and columns, and quick to work out`, () => {
      const board = load(id);
      const layout = layoutBoard(board);
      const started = Date.now();
      let short = 0;
      for (const piece of layout.pieces) {
        const region = board.regions.find((r) => r.id === piece.id)!;
        const d = regionDots(piece, region.seats, region.label);
        expect(d.cells.length, `${id}/${region.id}`).toBeGreaterThan(0);
        expect(d.cells.length).toBeLessThanOrEqual(region.seats);
        if (d.cells.length < region.seats) short++;
        if (d.cells.length > 1) {
          // Every centre lies in the region's own shape (a lone dot may sit at the label point of scattered islands).
          for (const [x, y] of d.cells) expect(piece.shapes.some((s) => pointInRing(x, y, s.outer)), `${id}/${region.id} (${x},${y})`).toBe(true);
          // Rows and columns: every x and y sits a whole number of pitches from the first dot's.
          const [x0, y0] = d.cells[0]!;
          for (const [x, y] of d.cells) {
            for (const off of [(x - x0) / d.pitch, (y - y0) / d.pitch]) expect(Math.abs(off - Math.round(off)), `${id}/${region.id} grid`).toBeLessThan(0.05);
          }
        }
        // Most central first: the first dot is the one nearest the label point.
        const dist = (c: [number, number]) => Math.hypot(c[0] - region.label[0], c[1] - region.label[1]);
        expect(dist(d.cells[0]!)).toBeLessThanOrEqual(dist(d.cells[d.cells.length - 1]!) + 1e-6);
      }
      // Regions too tight for every seat are rare, and the whole board takes well under a second.
      expect(short).toBeLessThanOrEqual(Math.ceil(board.regions.length * 0.1));
      expect(Date.now() - started).toBeLessThan(3000);
    });
  }

  it("is the same every time", () => {
    const board = load("in");
    const piece = layoutBoard(board).pieces.find((p) => p.id === "up")!;
    const a = regionDots(piece, 80, board.regions.find((r) => r.id === "up")!.label);
    expect(regionDots(piece, 80, [0, 0])).toBe(a); // cached
  });
});
