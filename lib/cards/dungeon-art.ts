import { DUNGEON } from "@/lib/cards/dungeon";

// ---------------------------------------------------------------------------
// The dungeon map's DRAWN pieces (TODO 4.86, owner decision Q7): its walls,
// doorways and ▽ arrows are PipGlyph's own art — ONE inline SVG `data:` URL
// computed from the layout (lib/cards/dungeon-layout.ts), the SAME string in
// the preview's <img>, the bake's <img> and both finish masks' overlay (the
// station frame's pattern, lib/cards/station-art.ts): no bucket object,
// nothing for frameAssetPathsFor() to warm, nothing to promote.
//
// Pure and isomorphic (no Buffer): solid fills and fill-opacity only — what
// a browser and resvg rasterise alike — every edge on a whole HD px, and the
// piece the whole card (0–1500 × 0–2100), an even box, so it lands on whole
// px at the 750 px target too.
//
// The look, measured on AFR #20–22 / CLB #20 at 1500 × 2100 (TODO 4.86):
//   an interior wall — 26 px across a grid line: a 3 px black keyline each
//     side of a stone body, a 3 px lighter edge along a horizontal wall's
//     top (print 611–640 px on AFR #21's first wall), a vertical wall's
//     middle a little lighter (print 741–767);
//   the outer wall — 40 px across the map's edge: a black band outside
//     (print 92–107), the lighter edge, the stone body, the keyline inside
//     (127–130); a 156 px gap at the top and bottom centre, no arrow;
//   a doorway — a gap in a wall; the ▽ white in a 3 px black keyline,
//     56 × 30 (print 57 × 30), its top on the wall's top edge.
// The stone body is each tone's own (DUNGEON_WALL_TONES: the outer wall's
// body read per print), the keyline print's near-black.
//
// PR 4 (TODO 4.86; layout v82):
//   the stone — print's walls are granite, not flat paint: light and dark
//     flecks over the body. PipGlyph's own vector grain (STONE_GRAIN: a
//     seeded, fixed tile of flecks and blotches, a userSpaceOnUse <pattern>
//     — the etched finish's way, lib/cards/etched-finish.tsx), drawn over
//     every wall's body and edge: no bitmap, no bucket object;
//   the gaps — print's black band runs ON across the outer wall's top and
//     bottom gaps, the floor starting under it (AFR #21: the band 275–298
//     in the gap, beside it 275–289 and the wall): the band's black across
//     each gap, 4 px past the map's edge;
//   the light edge — on every horizontal wall's TOP side (print's light
//     from above; the bottom outer wall had it on its outer side);
//   the entry line's stone (geometry.entryStone, Undercity's band) — the
//     stone between the name and the map, where the map's top moved down:
//     the master's own stone carried down (DUNGEON_ENTRY_STONE: the tone's
//     master read row by row beside the window) with a finer grain of the
//     same kind (ENTRY_GRAIN), over the master's black band and window.
// ---------------------------------------------------------------------------

/** A wall run or a box, HD px. */
export type DungeonBox = { x0: number; y0: number; x1: number; y1: number };
/** A ▽ in a doorway: its centre x and the wall's top edge. */
export type DungeonArrow = { cx: number; top: number };

/** What the map draws, HD px (lib/cards/dungeon-layout.ts lays it out). */
export type DungeonWallGeometry = {
  /** Horizontal interior wall runs (doorways already cut out). */
  hWalls: DungeonBox[];
  /** Vertical interior wall runs. */
  vWalls: DungeonBox[];
  arrows: DungeonArrow[];
  /** The washes behind each room's text — drawn only over the maker's own
   *  picture (decision Q6; null without one). */
  washes: DungeonBox[] | null;
  /** The map's edges (the grid lines the outer wall sits on): DUNGEON.map,
   *  its top moved down under an entry line (lib/cards/dungeon-layout.ts). */
  map: DungeonBox;
  /** The stone the entry line is set on, between the name and the outer
   *  wall (null: no entry line). */
  entryStone: DungeonBox | null;
};

const rgb = (c: readonly number[]) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(",")})`;
const toward = (c: readonly number[], to: number, t: number) => c.map((v) => v + (to - v) * t);

/** The wall's stone per master key (the tones' keys, lib/cards/dungeon.ts
 *  DUNGEON_TONE_KEY), from the outer wall's body on each tone's print:
 *  stone AFR #21, slate AFR #20, moss AFR #22, amethyst CLB #20. */
export const DUNGEON_WALL_TONES: Readonly<Record<string, readonly [number, number, number]>> = {
  c: [58, 50, 41],
  u: [55, 59, 61],
  g: [49, 61, 50],
  b: [52, 46, 55],
};
/** Print's keyline and the outer wall's black band. */
const KEYLINE = [16, 14, 11] as const;
/** The washes over the maker's picture: print's light floor, translucent. */
const WASH = { fill: [236, 232, 226] as const, opacity: 0.62 };

/** The stone of a master key (any other key reads as stone's). */
export function dungeonWallTone(key: string): readonly [number, number, number] {
  return DUNGEON_WALL_TONES[key] ?? DUNGEON_WALL_TONES.c!;
}

/** The entry line's stone per master key, top down: [y, r, g, b] stops,
 *  HD px. Read off the published masters (scripts/build-dungeon-frames.mjs):
 *  the first the stone under the name pill (x 200–1300 × 244–262), the rest
 *  the stone rim beside the window (x 62–84 and 1418–1438, 24-row bands)
 *  less the rim's own lift over the stone under the pill — the master's
 *  shading carried on down, as print's stone darkens toward the map
 *  (CLB #20: 179 / 169 / 190 at row 251, 142 / 130 / 154 at row 400). */
export const DUNGEON_ENTRY_STONE: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  c: [[265, 183, 172, 169], [300, 173, 161, 159], [324, 175, 163, 160], [348, 177, 165, 163], [372, 171, 159, 156], [396, 163, 151, 149], [420, 154, 143, 140], [444, 151, 140, 137], [468, 151, 139, 135], [492, 144, 133, 129], [516, 147, 134, 129], [540, 141, 128, 123], [564, 141, 127, 121]],
  u: [[265, 166, 172, 192], [300, 156, 162, 182], [324, 157, 164, 183], [348, 159, 166, 186], [372, 153, 160, 179], [396, 145, 152, 172], [420, 137, 144, 162], [444, 134, 141, 159], [468, 134, 140, 158], [492, 127, 134, 153], [516, 129, 136, 154], [540, 123, 130, 148], [564, 123, 129, 147]],
  g: [[265, 175, 175, 175], [300, 165, 165, 165], [324, 167, 167, 166], [348, 168, 169, 169], [372, 163, 162, 162], [396, 154, 155, 155], [420, 146, 146, 146], [444, 142, 143, 142], [468, 142, 143, 141], [492, 135, 137, 135], [516, 136, 138, 136], [540, 130, 132, 130], [564, 130, 131, 128]],
  b: [[265, 181, 171, 192], [300, 164, 153, 174], [324, 160, 149, 170], [348, 156, 144, 168], [372, 145, 133, 156], [396, 133, 121, 144], [420, 124, 113, 134], [444, 121, 109, 131], [468, 119, 108, 130], [492, 113, 102, 124], [516, 114, 102, 124], [540, 108, 97, 119], [564, 107, 95, 117]],
};

/** The entry stone's left and right edges: the master's window with its
 *  black side bands (the stone rim runs on outside them). */
export const DUNGEON_ENTRY_STONE_X = { x0: 86, x1: 1414 } as const;
/** Its top: the first row of the master's black band over the window. */
export const DUNGEON_ENTRY_STONE_TOP = 265;

// ---------------------------------------------------------------------------
// The grain — PipGlyph's own, a fixed tile of flecks (never random per card:
// the same string every time, so the walls' `data:` URL is cached and the
// two renderers draw the same SVG).
// ---------------------------------------------------------------------------

type Fleck = { x: number; y: number; r: number; light: boolean; a: number; round: boolean };

/** A seeded generator (mulberry32): the tile is the same on every run. */
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** [count, smallest size, largest size, lowest alpha, highest alpha]. */
type FleckSet = readonly [number, number, number, number, number];
type GrainSpec = {
  /** The tile's side, HD px. */
  tile: number;
  seed: number;
  /** The grain: square specks (a size is the side), light and dark — the
   *  stone's fine noise. */
  grain: FleckSet;
  /** Soft round blotches (a size is the radius), light or dark — its
   *  mottling. */
  blotch: FleckSet;
};

/** The walls' granite: print's walls (AFR #20–22, CLB #20) are a dense
 *  light-and-dark grain over the body, mottled, the specks 1–3 px at the
 *  750 px scans' scale. */
const STONE_GRAIN: GrainSpec = {
  tile: 64,
  seed: 0x0d06e0,
  grain: [520, 1.5, 3.5, 0.08, 0.26],
  blotch: [16, 3, 8, 0.05, 0.14],
};

/** The entry stone's grain: the master's stone is quieter (its rim's luma
 *  ≈ 9 either way of its mean). */
const ENTRY_GRAIN: GrainSpec = {
  tile: 96,
  seed: 0x5e7a11,
  grain: [700, 1.5, 3, 0.04, 0.14],
  blotch: [26, 4, 12, 0.03, 0.07],
};

const num = (v: number) => String(Math.round(v * 10) / 10);

function flecksOf(spec: GrainSpec): Fleck[] {
  const rnd = seeded(spec.seed);
  const out: Fleck[] = [];
  const add = ([count, s0, s1, a0, a1]: FleckSet, round: boolean) => {
    for (let i = 0; i < count; i++) {
      const x = rnd() * spec.tile;
      const y = rnd() * spec.tile;
      const r = s0 + rnd() * (s1 - s0);
      const a = a0 + rnd() * (a1 - a0);
      out.push({ x, y, r, light: rnd() < 0.5, a, round });
    }
  };
  add(spec.blotch, true);
  add(spec.grain, false);
  return out;
}

/** A grain's <pattern>: its flecks, each that crosses the tile's edge
 *  copied onto the other side, so the tiles meet with no seam — ONE path a
 *  paint (light or dark, its alpha in steps of 0.02), the specks squares and
 *  the blotches circles of their own (the string stays small: it rides in
 *  every dungeon's `data:` URL). */
function grainPattern(id: string, spec: GrainSpec): string {
  const t = spec.tile;
  const paths = new Map<string, string[]>();
  const circles: string[] = [];
  for (const f of flecksOf(spec)) {
    const reach = f.round ? f.r : f.r / 2;
    const xs = [f.x, ...(f.x - reach < 0 ? [f.x + t] : []), ...(f.x + reach > t ? [f.x - t] : [])];
    const ys = [f.y, ...(f.y - reach < 0 ? [f.y + t] : []), ...(f.y + reach > t ? [f.y - t] : [])];
    const alpha = Math.max(0.02, Math.round(f.a * 50) / 50);
    const paint = `fill="${f.light ? "#fff" : "#000"}" fill-opacity="${alpha}"`;
    for (const x of xs) {
      for (const y of ys) {
        if (f.round) {
          circles.push(`<circle cx="${num(x)}" cy="${num(y)}" r="${num(f.r)}" ${paint}/>`);
          continue;
        }
        const side = num(f.r);
        const list = paths.get(paint) ?? [];
        list.push(`M${num(x - f.r / 2)} ${num(y - f.r / 2)}h${side}v${side}h-${side}z`);
        paths.set(paint, list);
      }
    }
  }
  const specks = [...paths.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([paint, d]) => `<path ${paint} d="${d.join("")}"/>`);
  return `<pattern id="${id}" width="${t}" height="${t}" patternUnits="userSpaceOnUse">${circles.join("")}${specks.join("")}</pattern>`;
}

let grainDefs: string | null = null;
/** The two grains' <pattern>s (built once). */
function grains(): string {
  grainDefs ??= grainPattern("stone", STONE_GRAIN) + grainPattern("entry", ENTRY_GRAIN);
  return grainDefs;
}

const rect = (b: DungeonBox, fill: string, extra = "") =>
  b.x1 > b.x0 && b.y1 > b.y0 ? `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${fill}"${extra}/>` : "";
const inset = (b: DungeonBox, l: number, t: number, r: number, bt: number): DungeonBox => ({ x0: b.x0 + l, y0: b.y0 + t, x1: b.x1 - r, y1: b.y1 - bt });
/** A box of stone: its colour, then the granite over it. */
const stone = (b: DungeonBox, fill: string) => rect(b, fill) + rect(b, "url(#stone)");

/** How far print's black band runs past the map's edge inside a gap (AFR
 *  #21: 298 against the wall's 275–313 at the top, the floor from 1835
 *  against 1821–1845 at the bottom). */
const GAP_BAND_INSET = 4;

/** The outer wall's four sides with the entry (top) and exit (bottom) gaps,
 *  round the map's edges `m`. */
function outerWall(m: DungeonBox, body: string, edge: string, key: string): string {
  const { x0, y0, x1, y1 } = m;
  const h = DUNGEON.outerWallPx / 2;
  const gap = DUNGEON.door.gapPx / 2;
  const cx = (x0 + x1) / 2;
  const out: string[] = [];
  // The band outside (15 px), the light edge (3), the body, the keyline
  // inside (3) — the light edge on a horizontal wall's TOP side: next to
  // the band on the top wall, next to the keyline on the bottom one.
  const t = 15;
  const e = 3;
  const k = 3;
  const side = (b: DungeonBox, inward: "down" | "up" | "right" | "left") => {
    out.push(rect(b, key));
    if (inward === "down") out.push(rect({ ...b, y0: b.y0 + t, y1: b.y0 + t + e }, edge), stone({ ...b, y0: b.y0 + t + e, y1: b.y1 - k }, body));
    else if (inward === "up") out.push(rect({ ...b, y0: b.y0 + k, y1: b.y0 + k + e }, edge), stone({ ...b, y0: b.y0 + k + e, y1: b.y1 - t }, body));
    else if (inward === "right") out.push(rect({ ...b, x0: b.x0 + t, x1: b.x0 + t + e }, edge), stone({ ...b, x0: b.x0 + t + e, x1: b.x1 - k }, body));
    else out.push(rect({ ...b, x1: b.x1 - t, x0: b.x1 - t - e }, edge), stone({ ...b, x1: b.x1 - t - e, x0: b.x0 + k }, body));
  };
  side({ x0: x0 - h, y0: y0 - h, x1: x0 + h, y1: y1 + h }, "right");
  side({ x0: x1 - h, y0: y0 - h, x1: x1 + h, y1: y1 + h }, "left");
  for (const [a, b] of [
    [x0 - h, cx - gap],
    [cx + gap, x1 + h],
  ] as const) {
    side({ x0: a, y0: y0 - h, x1: b, y1: y0 + h }, "down");
    side({ x0: a, y0: y1 - h, x1: b, y1: y1 + h }, "up");
  }
  // The gaps: the band's black on across each, the floor under it.
  out.push(rect({ x0: cx - gap, y0: y0 - h, x1: cx + gap, y1: y0 + GAP_BAND_INSET }, key));
  out.push(rect({ x0: cx - gap, y0: y1 - GAP_BAND_INSET, x1: cx + gap, y1: y1 + h }, key));
  return out.join("");
}

/** The entry stone's fill for master `key`: its stops as a vertical
 *  gradient over the box (the stops past the box's ends dropped, the first
 *  and last held). */
function entryStoneGradient(b: DungeonBox, key: string): string {
  const stops = DUNGEON_ENTRY_STONE[key] ?? DUNGEON_ENTRY_STONE.c!;
  const span = b.y1 - b.y0;
  const at = stops.map(([y, r, g, bl]) => `<stop offset="${Math.round(((y - b.y0) / span) * 10000) / 10000}" stop-color="${rgb([r, g, bl])}"/>`);
  return `<linearGradient id="entry-tone" gradientUnits="userSpaceOnUse" x1="0" y1="${b.y0}" x2="0" y2="${b.y1}">${at.join("")}</linearGradient>`;
}

/** The map's walls, doorways and arrows for master `key`: ONE SVG over the
 *  whole card (its `data:` URL — the same string everywhere it is drawn). */
export function dungeonWallsSvg(geometry: DungeonWallGeometry, key: string): string {
  const tone = dungeonWallTone(key);
  const body = rgb(tone);
  const edge = rgb(toward(tone, 255, 0.55));
  const middle = rgb(toward(tone, 255, 0.16));
  const keyline = rgb(KEYLINE);
  const k = 3;
  const defs: string[] = [grains()];
  const parts: string[] = [];
  // The entry line's stone first: the outer wall's band sits on it.
  if (geometry.entryStone) {
    defs.push(entryStoneGradient(geometry.entryStone, key));
    parts.push(rect(geometry.entryStone, "url(#entry-tone)"), rect(geometry.entryStone, "url(#entry)"));
  }
  if (geometry.washes) {
    for (const w of geometry.washes) parts.push(rect(w, rgb(WASH.fill), ` fill-opacity="${WASH.opacity}"`));
  }
  // Vertical walls first: a horizontal wall runs over the T where they meet.
  for (const v of geometry.vWalls) {
    parts.push(rect(v, keyline), stone(inset(v, k, 0, k, 0), body));
    const mid = (v.x0 + v.x1) / 2;
    parts.push(rect({ x0: mid - 2, y0: v.y0, x1: mid + 2, y1: v.y1 }, middle));
  }
  for (const w of geometry.hWalls) {
    parts.push(rect(w, keyline), rect(inset(w, k, k, k, k), edge), stone(inset(w, k, 2 * k, k, k), body));
  }
  parts.push(outerWall(geometry.map, body, edge, keyline));
  const { w, h, keylinePx } = DUNGEON.arrow;
  for (const a of geometry.arrows) {
    const black = `M ${a.cx - w / 2} ${a.top} L ${a.cx + w / 2} ${a.top} L ${a.cx} ${a.top + h} Z`;
    // The white inside the keyline: the same ▽ inset by the keyline's width
    // across each edge (its slanted sides lean 28 / 30: the inset tip rises
    // by keyline × √(28² + 30²) / 28).
    const tip = keylinePx * (Math.hypot(w / 2, h) / (w / 2));
    const side = (keylinePx * (Math.hypot(w / 2, h) + w / 2)) / h;
    const white = `M ${a.cx - w / 2 + side} ${a.top + keylinePx} L ${a.cx + w / 2 - side} ${a.top + keylinePx} L ${a.cx} ${a.top + h - tip} Z`;
    parts.push(`<path d="${black}" fill="${keyline}"/>`, `<path d="${white}" fill="#ffffff"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100" viewBox="0 0 1500 2100"><defs>${defs.join("")}</defs>${parts.join("")}</svg>`;
}

const cache = new Map<string, string>();
const CACHE_MAX = 64;

/** dungeonWallsSvg as a `data:` URL (cached by its SVG: a preview redraws
 *  on every keystroke). */
export function dungeonWallsArt(geometry: DungeonWallGeometry, key: string): string {
  const svg = dungeonWallsSvg(geometry, key);
  let url = cache.get(svg);
  if (!url) {
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(svg, url);
  }
  return url;
}
