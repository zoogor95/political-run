import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutBoard } from "../src/layout.js";
import { parseShapes, pointInRing } from "../src/path.js";
import { regionDots } from "../src/regiondots.js";
import type { BoardData } from "../src/types.js";

const board = JSON.parse(readFileSync(new URL("../../content/maps/id.json", import.meta.url), "utf8")) as BoardData;
const layout = layoutBoard(board);
const JAVA = ["bt", "jk", "jb", "jt", "yo", "ji"];
const GROUPS: Record<string, string[]> = {
  sumatra: ["ac", "su", "sb", "ri", "ja", "ss", "be", "la", "bb", "kr"],
  java: JAVA,
  nusa: ["ba", "nb", "nt"],
  kalimantan: ["ku", "kb", "kt", "ks", "ki"],
  sulawesi: ["sa", "st", "sn", "sg", "go", "sr"],
  maluku: ["ma", "mu"],
  papua: ["pa", "pb", "ps", "pt", "pe", "pd"],
};
const region = (id: string) => board.regions.find((r) => r.id === id)!;
const piece = (id: string) => layout.pieces.find((p) => p.id === id)!;
/** Dot spacing as drawn: an enlarged small region's dots are drawn enlarged too. */
const drawnPitch = (id: string) => regionDots(piece(id), region(id).seats, region(id).label).pitch * (piece(id).enlarge?.k ?? 1);

describe("Indonesia board", () => {
  it("keeps Java's big provinces readable: every seat drawn, dots at least 5 board units apart", () => {
    for (const id of JAVA) {
      const d = regionDots(piece(id), region(id).seats, region(id).label);
      expect(d.cells.length, id).toBe(region(id).seats);
      if (!piece(id).small) expect(d.pitch, id).toBeGreaterThanOrEqual(5);
    }
  });

  it("enlarges the small provinces or gives them room", () => {
    for (const id of ["jk", "yo", "ba", "go", "kr", "bb"]) {
      expect(piece(id).small || drawnPitch(id) >= 5, id).toBe(true);
    }
  });

  it("keeps the island groups apart: enlarged Java and the moved groups never cover each other", () => {
    const shapes = Object.entries(GROUPS).map(([g, ids]) => ({ g, rings: ids.flatMap((id) => parseShapes(region(id).d).map((s) => s.outer)) }));
    for (const a of shapes) {
      for (const c of shapes) {
        if (a === c) continue;
        let inside = 0;
        for (const r of a.rings) for (let i = 0; i < r.length; i += 2) if (c.rings.some((cr) => pointInRing(r[i]!, r[i + 1]!, cr))) inside++;
        expect(inside, `${a.g} points inside ${c.g}`).toBe(0);
      }
    }
  });

  it("credits the regency outlines", () => {
    expect(board.credits).toContain("Indonesia's regency outlines: BPS, WFP and OCHA ROAP, via geoBoundaries (CC BY 3.0 IGO).");
  });
});
