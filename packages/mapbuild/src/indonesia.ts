/**
 * Indonesia's 38 provinces, dissolved from the BPS regency outlines (geoBoundaries IDN ADM2). Each regency is placed in a
 * province by testing a point inside it against Natural Earth's provinces. Natural Earth predates North Kalimantan (2012)
 * and the Papua split (2022), so those regencies are named outright in OVERRIDES.
 */
import { geoContains } from "d3-geo";
import type { Feature, FeatureCollection } from "geojson";
import polylabel from "polylabel";
import * as topo from "topojson-client";
import { topology } from "topojson-server";
import type { GeometryCollection, Topology } from "topojson-specification";
import { type Board, type BuildOptions, type RegionFeature, type Shape, buildBoard, polygonsOf, rewind, ringArea, scaleAbout, shiftBy } from "./geometry.ts";
import { INDONESIA, INDONESIA_JAVA, INDONESIA_LAYOUT } from "./tables.ts";

type AnyFeature = Feature<Shape, Record<string, unknown>>;

/** Polygons in the regency file that are not regencies (lakes, a forest, reservoirs); dropped. */
export const NON_REGENCIES = ["Danau", "Danau Toba", "Hutan", "Waduk Cirata", "Wadung Kedungombo"];

/** Natural Earth admin-1 name -> region id, for the 31 provinces whose borders have not changed since Natural Earth drew them. */
export const NE_PROVINCE_IDS: Record<string, string> = {
  Aceh: "ac", "Sumatera Utara": "su", "Sumatera Barat": "sb", Riau: "ri", Jambi: "ja", "Sumatera Selatan": "ss", Bengkulu: "be",
  Lampung: "la", "Bangka-Belitung": "bb", "Kepulauan Riau": "kr", "Jakarta Raya": "jk", "Jawa Barat": "jb", "Jawa Tengah": "jt",
  Yogyakarta: "yo", "Jawa Timur": "ji", Banten: "bt", Bali: "ba", "Nusa Tenggara Barat": "nb", "Nusa Tenggara Timur": "nt",
  "Kalimantan Barat": "kb", "Kalimantan Tengah": "kt", "Kalimantan Selatan": "ks", "Kalimantan Timur": "ki", "Sulawesi Utara": "sa",
  "Sulawesi Tengah": "st", "Sulawesi Selatan": "sn", "Sulawesi Tenggara": "sg", Gorontalo: "go", "Sulawesi Barat": "sr", Maluku: "ma",
  "Maluku Utara": "mu",
};

/** Regencies placed by name, winning over the point check: North Kalimantan and the six Papua provinces of today. */
export const OVERRIDES: Record<string, string[]> = {
  ku: ["Bulungan", "Malinau", "Nunukan", "Tana Tidung", "Kota Tarakan"],
  ps: ["Merauke", "Boven Digoel", "Mappi", "Asmat"],
  pt: ["Nabire", "Paniai", "Mimika", "Puncak", "Puncak Jaya", "Dogiyai", "Intan Jaya", "Deiyai"],
  pe: ["Jayawijaya", "Lanny Jaya", "Mamberamo Tengah", "Nduga", "Pegunungan Bintang", "Tolikara", "Yalimo", "Yahukimo"],
  pa: ["Jayapura", "Kota Jayapura", "Keerom", "Sarmi", "Mamberamo Raya", "Waropen", "Biak Numfor", "Supiori", "Kepulauan Yapen"],
  pb: ["Fakfak", "Kaimana", "Teluk Wondama", "Teluk Bintuni", "Manokwari", "Manokwari Selatan", "Pegunungan Arfak"],
  pd: ["Raja Ampat", "Sorong", "Sorong Selatan", "Maybrat", "Tambrauw", "Kota Sorong"],
};

/**
 * Regencies the point check gets wrong, placed by name. Kepulauan Seribu is Jakarta's string of small islands in the bay,
 * which Natural Earth's coarser coast leaves in the sea. Kota Bekasi borders Jakarta, and Natural Earth's coarser
 * Jakarta border takes in its inside point; it is in West Java.
 */
export const POINT_FIXES: Record<string, string> = { "Kepulauan Seribu": "jk", "Kota Bekasi": "jb" };

const overrideOf = new Map<string, string>([
  ...Object.entries(OVERRIDES).flatMap(([id, names]) => names.map((n) => [n, id] as [string, string])),
  ...Object.entries(POINT_FIXES),
]);

/** A point inside the regency's largest piece (polylabel, so it is inside even for a crescent-shaped regency). */
function insidePoint(g: Shape): [number, number] {
  const polys = polygonsOf(g);
  let best = polys[0]!;
  for (const p of polys) if (ringArea(p[0]!) > ringArea(best[0]!)) best = p;
  const [x, y] = polylabel(best as number[][][], 0.001);
  return [x!, y!];
}

/** Region id for each regency, keyed by the regency's shapeID. Throws, naming it, for a regency it cannot place. */
export function assignProvinces(regencies: FeatureCollection, ne: FeatureCollection): Map<string, string> {
  const provinces = (ne.features as AnyFeature[]).filter((f) => f.properties.adm0_a3 === "IDN");
  const out = new Map<string, string>();
  for (const f of regencies.features as AnyFeature[]) {
    const name = String(f.properties.shapeName);
    if (NON_REGENCIES.includes(name)) continue;
    let id = overrideOf.get(name);
    if (!id) {
      const pt = insidePoint(f.geometry);
      const hit = provinces.find((p) => geoContains(p, pt));
      id = hit ? NE_PROVINCE_IDS[String(hit.properties.name)] : undefined;
    }
    if (!id) throw new Error(`Indonesia: cannot place the regency "${name}" in a province`);
    out.set(String(f.properties.shapeID), id);
  }
  return out;
}

/** One merged outline per region id (all 38 by default), from the regencies assigned to it. Throws if any of them has none. */
export function dissolveProvinces(
  regencies: FeatureCollection,
  byRegency: Map<string, string>,
  ids: string[] = INDONESIA.map((r) => r[0]),
): Map<string, Shape> {
  const kept = (regencies.features as AnyFeature[]).filter((f) => byRegency.has(String(f.properties.shapeID)));
  const fc: FeatureCollection = { type: "FeatureCollection", features: kept };
  const t = topology({ r: fc }) as unknown as Topology;
  const geoms = (t.objects.r as GeometryCollection).geometries;
  const out = new Map<string, Shape>();
  for (const id of ids) {
    const pieces = geoms.filter((_, i) => byRegency.get(String(kept[i]!.properties.shapeID)) === id);
    if (pieces.length === 0) throw new Error(`Indonesia: no regency for province "${id}"`);
    out.set(id, topo.merge(t, pieces as Parameters<typeof topo.merge>[1]) as Shape);
  }
  return out;
}

/** How much larger Java is drawn than its real size, about its own centre. */
export const JAVA_SCALE = 2.1;
/** Each island group's move (longitude, latitude) after Java is enlarged, so groups stay apart and the seas are narrower. */
export const GROUP_SHIFT: Record<string, [number, number]> = {
  sumatra: [-2.6, 0.6], java: [0, -0.6], nusa: [4.3, -0.9], kalimantan: [0, 1.6], sulawesi: [-0.4, 1.2], maluku: [-1.8, 1], papua: [-1.8, 1],
};

export interface IndonesiaLayout {
  javaScale: number;
  shifts: Record<string, [number, number]>;
}

/** Province outlines laid out for the board: Java enlarged about its centre, then every island group moved. */
export function layoutIndonesia(shapes: Map<string, Shape>, layout: IndonesiaLayout = { javaScale: JAVA_SCALE, shifts: GROUP_SHIFT }): RegionFeature[] {
  const javaBox = INDONESIA_JAVA.map((id) => bboxOf(shapes.get(id)!)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const centre: [number, number] = [(javaBox[0] + javaBox[2]) / 2, (javaBox[1] + javaBox[3]) / 2];
  const groupOf = new Map(Object.entries(INDONESIA_LAYOUT).flatMap(([g, ids]) => ids.map((id) => [id, g] as [string, string])));
  return INDONESIA.map(([id, name, seats]) => {
    let g = shapes.get(id)!;
    if (INDONESIA_JAVA.includes(id)) g = scaleAbout(g, layout.javaScale, centre);
    const [dx, dy] = layout.shifts[groupOf.get(id)!] ?? [0, 0];
    return { type: "Feature", properties: { id, name, seats }, geometry: shiftBy(g, dx, dy) };
  });
}

function bboxOf(g: Shape): [number, number, number, number] {
  let b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of polygonsOf(g)) for (const [x, y] of p[0]!) b = [Math.min(b[0], x!), Math.min(b[1], y!), Math.max(b[2], x!), Math.max(b[3], y!)];
  return b;
}

export const INDONESIA_OPTIONS: BuildOptions = { width: 1000, height: 460, pad: 14, weight: 0.8, speck: 3, small: 250 };

export function buildIndonesia(regencies: FeatureCollection, admin1: FeatureCollection, credits: string[]): Board {
  // The regency file winds its rings the RFC 7946 way; d3-geo wants them the other way round.
  const wound: FeatureCollection = { ...regencies, features: (regencies.features as AnyFeature[]).map((f) => ({ ...f, geometry: rewind(f.geometry) })) };
  const shapes = dissolveProvinces(wound, assignProvinces(wound, admin1));
  return buildBoard("id", layoutIndonesia(shapes), INDONESIA_OPTIONS, {
    credits,
    notes: [
      "Java is drawn larger than its real size so its 306 seats can be read, and the seas between the islands are narrower than they are; the islands keep their shapes.",
      "Province outlines are dissolved from the BPS regency outlines; North Kalimantan and the six Papua provinces follow today's borders.",
    ],
  });
}
