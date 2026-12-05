import { describe, expect, it } from "vitest";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import { NON_REGENCIES, OVERRIDES, assignProvinces, dissolveProvinces } from "../src/indonesia.ts";
import { source } from "../src/sources.ts";
import { EXPECTED_SEATS, INDONESIA, INDONESIA_JAVA, INDONESIA_LAYOUT } from "../src/tables.ts";

const CREDIT = "Indonesia's regency outlines: BPS, WFP and OCHA ROAP, via geoBoundaries (CC BY 3.0 IGO).";

/** A clockwise square (the winding d3-geo wants for a small area). */
const square = (x: number, y: number, size: number): Polygon => ({
  type: "Polygon",
  coordinates: [[[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]]],
});
/** RFC 7946 winding (anticlockwise), as the regency file has it. */
const ccw = (x: number, y: number, size: number): Polygon => ({ type: "Polygon", coordinates: [square(x, y, size).coordinates[0]!.slice().reverse()] });
const fc = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const ne = fc([
  { type: "Feature", properties: { adm0_a3: "IDN", name: "Jawa Barat" }, geometry: square(106, -8, 2) },
  { type: "Feature", properties: { adm0_a3: "IDN", name: "Kalimantan Timur" }, geometry: square(115, 0, 4) },
]);
const regency = (shapeID: string, shapeName: string, g: Polygon): Feature => ({ type: "Feature", properties: { shapeID, shapeName }, geometry: g });

describe("Indonesia tables", () => {
  it("has 38 provinces and 580 seats", () => {
    expect(INDONESIA).toHaveLength(38);
    expect(new Set(INDONESIA.map((r) => r[0])).size).toBe(38);
    expect(INDONESIA.reduce((a, r) => a + r[2], 0)).toBe(580);
    for (const [id] of INDONESIA) expect(id).toMatch(/^[a-z]{2}$/);
    expect(EXPECTED_SEATS.id).toBe(580);
  });

  it("gives Java 306 seats", () => {
    const seats = new Map(INDONESIA.map((r) => [r[0], r[2]]));
    expect(INDONESIA_JAVA.reduce((a, id) => a + seats.get(id)!, 0)).toBe(306);
  });

  it("lays out every province in exactly one island group", () => {
    const all = Object.values(INDONESIA_LAYOUT).flat();
    expect(all.sort()).toEqual(INDONESIA.map((r) => r[0]).sort());
  });

  it("credits the regency outlines", () => {
    const s = source("geoboundaries-idn-adm2");
    expect(s.licence).toBe("CC BY 3.0 IGO");
    expect(s.credit).toBe(CREDIT);
  });
});

describe("assignProvinces", () => {
  it("places a regency by the province it lies in", () => {
    const m = assignProvinces(fc([regency("a", "Bogor", ccw(106.5, -7.5, 0.5))]), ne);
    expect(m.get("a")).toBe("jb");
  });

  it("lets a named override win", () => {
    const m = assignProvinces(fc([regency("b", "Bulungan", ccw(116, 2, 1))]), ne);
    expect(m.get("b")).toBe("ku");
  });

  it("drops lakes and forests", () => {
    expect(NON_REGENCIES).toContain("Danau Toba");
    const m = assignProvinces(fc([regency("c", "Danau Toba", ccw(106.5, -7.5, 0.5))]), ne);
    expect(m.size).toBe(0);
  });

  it("names a regency it cannot place", () => {
    expect(() => assignProvinces(fc([regency("d", "Nowhere", ccw(140, 10, 1))]), ne)).toThrow(/Nowhere/);
  });

  it("names every override once: North Kalimantan and the six Papua provinces", () => {
    expect(Object.keys(OVERRIDES).sort()).toEqual(["ku", "pa", "pb", "pd", "pe", "ps", "pt"]);
    const names = Object.values(OVERRIDES).flat();
    expect(names).toHaveLength(47);
    expect(new Set(names).size).toBe(47);
    expect(OVERRIDES.ku).toHaveLength(5);
  });
});

describe("dissolveProvinces", () => {
  const regs = fc([regency("a", "A", ccw(106, -8, 1)), regency("b", "B", ccw(107, -8, 1)), regency("c", "C", ccw(116, 2, 1))]);
  const by = new Map([["a", "jb"], ["b", "jb"], ["c", "ku"]]);

  it("merges the regencies of each province into one shape", () => {
    const out = dissolveProvinces(regs, by, ["jb", "ku"]);
    expect([...out.keys()]).toEqual(["jb", "ku"]);
    const jb = out.get("jb")!;
    const polys = jb.type === "Polygon" ? [jb.coordinates] : jb.coordinates;
    expect(polys).toHaveLength(1);
  });

  it("throws when a province has no regency", () => {
    expect(() => dissolveProvinces(regs, by, ["jb", "ku", "pa"])).toThrow(/pa/);
  });
});
