/*
 * Draws the Majority Map logo as SVG: node docs/brand/make-logo.cjs [output folder]
 *
 * Needs the opentype.js package (not a project dependency: `npm i opentype.js` in a scratch folder and run with
 * NODE_PATH pointing there). The lettering is Lilita One, read from the game's bundled font and turned into outlines, so the
 * SVGs need no font. Nothing here is a real country or party symbol: the landmass is made up.
 *
 * Writes: icon.svg (rounded badge), icon-simple.svg (favicon sizes), icon-bleed.svg (full-bleed, for app stores and Discord),
 * icon-simple-bleed.svg and lockup.svg (badge + lettering + tagline).
 */
const opentype = require("opentype.js");
const fs = require("fs");
const path = require("path");
const buf = fs.readFileSync(path.join(__dirname, "../../apps/web/node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff"));
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const INK = "#2b2440", CREAM = "#fff7e2", GOLD = "#ffd34d", WATER = "#79c9da", DOT = "#5fb5c8";
const PARTY = ["#6a3fc8", "#e8604c", "#0f8a7e", "#24408e", "#d63f8c", "#2f8fd6"];

/** Path data from a glyph run's commands (the library's own formatter breaks on a few numbers). */
const pathData = (path) => path.commands.map((c) => (c.type === "Z" ? "Z" : c.type + [["x1", "y1"], ["x2", "y2"], ["x", "y"]].filter(([a]) => c[a] !== undefined).map(([a, b]) => `${c[a].toFixed(2)} ${c[b].toFixed(2)}`).join(" "))).join("");

/** Lettering as paths (no font needed to show it): shadow, outline, fill. */
function word(text, x, y, size, fill, { outline = 11, shadow = 8 } = {}) {
  const p = pathData(font.getPath(text, x, y, size));
  return `<path d="${p}" transform="translate(0 ${shadow})" fill="${INK}" stroke="${INK}" stroke-width="${outline}" stroke-linejoin="round"/>
<path d="${p}" fill="${INK}" stroke="${INK}" stroke-width="${outline}" stroke-linejoin="round"/>
<path d="${p}" fill="${fill}"/>`;
}
const width = (text, size) => font.getAdvanceWidth(text, size);

// A friendly, made-up landmass (not any real country), smoothed.
const BLOB = [[40, 78], [58, 44], [96, 34], [124, 46], [158, 36], [180, 66], [166, 98], [182, 128], [152, 164], [112, 152], [84, 176], [46, 150], [54, 112]];
function smooth(pts, n = 3) {
  for (let k = 0; k < n; k++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    pts = out;
  }
  return pts;
}
const SHAPE = smooth(BLOB);
const shapePath = "M" + SHAPE.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L") + "Z";
function inside(x, y, poly = SHAPE) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const dist = (x, y, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
};

/** The rounded-square badge every icon sits on: water blue with the game's dot pattern. */
function badge(inner, id, { rounded = true } = {}) {
  let dots = "";
  for (let y = 14; y < 256; y += 22) for (let x = 14; x < 256; x += 22) dots += `<circle cx="${x}" cy="${y}" r="2.6" fill="${DOT}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="512" height="512">
<defs><clipPath id="${id}"><rect x="${rounded ? 6 : 0}" y="${rounded ? 6 : 0}" width="${rounded ? 244 : 256}" height="${rounded ? 244 : 256}" rx="${rounded ? 56 : 0}"/></clipPath></defs>
<rect x="${rounded ? 6 : 0}" y="${rounded ? 6 : 0}" width="${rounded ? 244 : 256}" height="${rounded ? 244 : 256}" rx="${rounded ? 56 : 0}" fill="${WATER}"/>
<g clip-path="url(#${id})">${dots}</g>
${inner}
${rounded ? `<rect x="6" y="6" width="244" height="244" rx="56" fill="none" stroke="${INK}" stroke-width="9"/>` : ""}
</svg>`;
}
// B: the map as a field of seat dots; the dots that carry the majority form the tick.
const TICK = [[76, 104], [100, 134], [146, 74]]; // in blob space
let seatDots = "";
const STEP = 16;
let n = 0;
for (let y = 36; y < 176; y += STEP) for (let x = 40; x < 184; x += STEP) {
  if (!inside(x, y)) continue;
  const onTick = dist(x, y, TICK[0], TICK[1]) < 9 || dist(x, y, TICK[1], TICK[2]) < 9;
  const c = onTick ? GOLD : PARTY[(n++ * 5 + Math.floor(x / 16) * 3) % PARTY.length];
  seatDots += `<circle cx="${x}" cy="${y}" r="${onTick ? 7.8 : 4.8}" fill="${c}"${onTick ? "" : ' opacity="0.5"'}/>`;
}
/** Icon + lettering side by side, with the tagline. */
function lockup(icon) {
  const inner = icon.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const W = 1180, H = 300;
  const tag = "Win the map. Win the majority.";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<g transform="translate(14 22) scale(1.0)">${inner}</g>
${word("Majority", 300, 170, 112, CREAM)}
${word("Map", 300 + width("Majority ", 112), 170, 112, GOLD)}
<path d="${pathData(font.getPath(tag, 304, 238, 36))}" fill="${INK}"/>
</svg>`;
}
// Final set: B, in three cuts.
const bInner = `<g transform="translate(14 22) scale(1.0)">
<path d="${shapePath}" transform="translate(0 10)" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
<path d="${shapePath}" fill="${INK}" stroke="${CREAM}" stroke-width="7" stroke-linejoin="round"/>
${seatDots}
</g>`;
// Small sizes: a few dim dots and one bold gold tick, so it still reads at 16 px.
let dimDots = "";
for (let y = 44; y < 176; y += 24) for (let x = 48; x < 184; x += 24) if (inside(x, y, SHAPE)) dimDots += `<circle cx="${x}" cy="${y}" r="6" fill="${PARTY[(x + y) % PARTY.length]}" opacity="0.45"/>`;
const simpleInner = `<g transform="translate(14 22) scale(1.0)">
<path d="${shapePath}" transform="translate(0 10)" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
<path d="${shapePath}" fill="${INK}" stroke="${CREAM}" stroke-width="8" stroke-linejoin="round"/>
${dimDots}
<path d="M${TICK.map((p) => p.join(" ")).join("L")}" fill="none" stroke="${GOLD}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
</g>`;
const bleed = (inner) => `<g transform="translate(128 128) scale(0.84) translate(-128 -128)">${inner}</g>`;
const out = process.argv[2] ?? __dirname;
const files = {
  "icon.svg": badge(bInner, "fa"),
  "icon-simple.svg": badge(simpleInner, "fb"),
  "icon-bleed.svg": badge(bleed(bInner), "fc", { rounded: false }),
  "icon-simple-bleed.svg": badge(bleed(simpleInner), "fd", { rounded: false }),
  "lockup.svg": lockup(badge(bInner, "fe")),
};
for (const [name, svg] of Object.entries(files)) fs.writeFileSync(path.join(out, name), svg);
console.log("final ok");
