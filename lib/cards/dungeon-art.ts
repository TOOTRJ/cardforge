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

const rect = (b: DungeonBox, fill: string, extra = "") =>
  b.x1 > b.x0 && b.y1 > b.y0 ? `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${fill}"${extra}/>` : "";
const inset = (b: DungeonBox, l: number, t: number, r: number, bt: number): DungeonBox => ({ x0: b.x0 + l, y0: b.y0 + t, x1: b.x1 - r, y1: b.y1 - bt });

/** The outer wall's four sides with the entry (top) and exit (bottom) gaps. */
function outerWall(body: string, edge: string, key: string): string {
  const { x0, y0, x1, y1 } = DUNGEON.map;
  const h = DUNGEON.outerWallPx / 2;
  const gap = DUNGEON.door.gapPx / 2;
  const cx = (x0 + x1) / 2;
  const out: string[] = [];
  const side = (b: DungeonBox, horizontal: boolean, inward: "down" | "up" | "right" | "left") => {
    out.push(rect(b, key));
    // The band outside (15 px), the lighter edge (3), the body, the keyline
    // inside (3).
    const t = 15;
    const e = 3;
    const k = 3;
    const inner = horizontal
      ? inward === "down"
        ? [{ ...b, y0: b.y0 + t, y1: b.y0 + t + e }, { ...b, y0: b.y0 + t + e, y1: b.y1 - k }]
        : [{ ...b, y1: b.y1 - t, y0: b.y1 - t - e }, { ...b, y1: b.y1 - t - e, y0: b.y0 + k }]
      : inward === "right"
        ? [{ ...b, x0: b.x0 + t, x1: b.x0 + t + e }, { ...b, x0: b.x0 + t + e, x1: b.x1 - k }]
        : [{ ...b, x1: b.x1 - t, x0: b.x1 - t - e }, { ...b, x1: b.x1 - t - e, x0: b.x0 + k }];
    out.push(rect(inner[0]!, edge), rect(inner[1]!, body));
  };
  side({ x0: x0 - h, y0: y0 - h, x1: x0 + h, y1: y1 + h }, false, "right");
  side({ x0: x1 - h, y0: y0 - h, x1: x1 + h, y1: y1 + h }, false, "left");
  for (const [a, b] of [
    [x0 - h, cx - gap],
    [cx + gap, x1 + h],
  ] as const) {
    side({ x0: a, y0: y0 - h, x1: b, y1: y0 + h }, true, "down");
    side({ x0: a, y0: y1 - h, x1: b, y1: y1 + h }, true, "up");
  }
  return out.join("");
}

/** The map's walls, doorways and arrows for master `key`: ONE SVG over the
 *  whole card (its `data:` URL — the same string everywhere it is drawn). */
export function dungeonWallsSvg(geometry: DungeonWallGeometry, key: string): string {
  const stone = dungeonWallTone(key);
  const body = rgb(stone);
  const edge = rgb(toward(stone, 255, 0.55));
  const middle = rgb(toward(stone, 255, 0.16));
  const keyline = rgb(KEYLINE);
  const k = 3;
  const parts: string[] = [];
  if (geometry.washes) {
    for (const w of geometry.washes) parts.push(rect(w, rgb(WASH.fill), ` fill-opacity="${WASH.opacity}"`));
  }
  // Vertical walls first: a horizontal wall runs over the T where they meet.
  for (const v of geometry.vWalls) {
    parts.push(rect(v, keyline), rect(inset(v, k, 0, k, 0), body));
    const mid = (v.x0 + v.x1) / 2;
    parts.push(rect({ x0: mid - 2, y0: v.y0, x1: mid + 2, y1: v.y1 }, middle));
  }
  for (const w of geometry.hWalls) {
    parts.push(rect(w, keyline), rect(inset(w, k, k, k, k), edge), rect(inset(w, k, 2 * k, k, k), body));
  }
  parts.push(outerWall(body, edge, keyline));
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100" viewBox="0 0 1500 2100">${parts.join("")}</svg>`;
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
