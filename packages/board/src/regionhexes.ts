/**
 * The seat hexes drawn faded inside each region of the campaign board: one hexagon per seat, packed into the region's
 * own outline (enlarged outline for small regions), centre-first so the biggest party fills the middle. Pure maths,
 * worked out once per region and cached. These are not the results cartogram: they sit where the region is.
 */
import type { PieceLayout } from "./layout.js";
import { ringArea, boundsOf, pointInRing, type Shape } from "./path.js";

export interface RegionHexes {
  /** Circumradius of each hexagon, in the region's own units. */
  size: number;
  /** Hexagon centres in the region's own units, most central first. At most one per seat. */
  cells: [number, number][];
}

const SQ3 = Math.sqrt(3);
/** Hexes smaller than this (in display units, after a small region is enlarged) are not worth drawing. */
const MIN_SIZE = 1.6;
/** A hex centre must sit this far from the outline, as a fraction of the hex size, so the hex stays inside. */
const INSET = 0.62;

const cache = new WeakMap<PieceLayout, Map<number, RegionHexes>>();

function scaled(shapes: Shape[], e: { cx: number; cy: number; k: number }): Shape[] {
  const sc = (r: number[]) => r.map((v, i) => (i % 2 ? e.cy + (v - e.cy) * e.k : e.cx + (v - e.cx) * e.k));
  return shapes.map((s) => ({ outer: sc(s.outer), holes: s.holes.map(sc) }));
}

const inside = (x: number, y: number, shapes: Shape[]) => shapes.some((s) => pointInRing(x, y, s.outer) && !s.holes.some((h) => pointInRing(x, y, h)));

function edgeDistance(x: number, y: number, shapes: Shape[]): number {
  let best = Infinity;
  for (const s of shapes) {
    for (const r of [s.outer, ...s.holes]) {
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length;
        const ax = r[i]!, ay = r[i + 1]!;
        const dx = r[j]! - ax, dy = r[j + 1]! - ay;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
        const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
        if (d < best) best = d;
      }
    }
  }
  return best;
}

/** Centres of a pointy-top hex grid of circumradius `s` that fit inside the shapes. */
function gridCenters(shapes: Shape[], s: number): [number, number][] {
  const b = boundsOf(shapes.map((sh) => sh.outer));
  const out: [number, number][] = [];
  // Scattered islands have a huge box and almost no land: not worth a fine grid.
  if (((b.x1 - b.x0) / s) * ((b.y1 - b.y0) / s) > 60_000) return out;
  for (let row = 0, y = b.y0; y <= b.y1 + s; row++, y += 1.5 * s) {
    for (let x = b.x0 + (row % 2 ? (SQ3 * s) / 2 : 0); x <= b.x1 + s; x += SQ3 * s) {
      if (inside(x, y, shapes) && edgeDistance(x, y, shapes) >= INSET * s) out.push([x, y]);
    }
  }
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * One hex per seat inside the piece. The hex size is the largest that still fits every seat; a region that cannot fit
 * them all even at the smallest size gets as many as fit (the game then shares the colours out over fewer hexes).
 */
export function regionHexes(piece: PieceLayout, seats: number, label: [number, number]): RegionHexes {
  const hit = cache.get(piece)?.get(seats);
  if (hit) return hit;
  const e = piece.enlarge ?? { cx: 0, cy: 0, k: 1 };
  const shapes = piece.enlarge ? scaled(piece.shapes, e) : piece.shapes;
  const area = shapes.reduce((a, s) => a + ringArea(s.outer) - s.holes.reduce((h, r) => h + ringArea(r), 0), 0);
  // A hexagon of circumradius s covers 3√3/2 s²: start from a perfect packing and shrink until the seats fit.
  let s = Math.max(MIN_SIZE, Math.sqrt(area / (Math.max(1, seats) * 2.598)));
  let found: [number, number][] = gridCenters(shapes, s);
  while (found.length < seats && s > MIN_SIZE) {
    s = Math.max(MIN_SIZE, s * 0.94);
    found = gridCenters(shapes, s);
  }
  // A region too small for even one inset hex: a single hex at the label point, as big as the region allows.
  if (found.length === 0) {
    s = Math.max(0.5, Math.sqrt(area / 2.598) * 0.7);
    found = [[e.cx + (label[0] - e.cx) * e.k, e.cy + (label[1] - e.cy) * e.k]];
  }
  const lx = e.cx + (label[0] - e.cx) * e.k, ly = e.cy + (label[1] - e.cy) * e.k;
  found.sort((a, b) => Math.hypot(a[0] - lx, a[1] - ly) - Math.hypot(b[0] - lx, b[1] - ly));
  const cells = found.slice(0, seats).map(([x, y]): [number, number] => [round(e.cx + (x - e.cx) / e.k), round(e.cy + (y - e.cy) / e.k)]);
  const result = { size: round(s / e.k), cells };
  if (!cache.has(piece)) cache.set(piece, new Map());
  cache.get(piece)!.set(seats, result);
  return result;
}

/** The six corners of a pointy-top hexagon, flat [x0, y0, x1, y1, ...]. */
export function hexCorners(x: number, y: number, size: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((60 * i - 30) * Math.PI) / 180;
    out.push(x + size * Math.cos(a), y + size * Math.sin(a));
  }
  return out;
}
