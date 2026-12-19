import { blockHeightPx, layoutRulesAt, linePositions, metricsFor, type RulesLayout, type RulesLayoutInput } from "@/lib/cards/rules-layout";
import { DUNGEON, dungeonMap, dungeonRoomLabel, type DungeonMap } from "@/lib/cards/dungeon";
import {
  DUNGEON_ENTRY_STONE_TOP,
  DUNGEON_ENTRY_STONE_X,
  dungeonWallsArt,
  type DungeonBox,
  type DungeonWallGeometry,
} from "@/lib/cards/dungeon-art";
import { statInkEm, statKernEm, statWidthEm } from "@/lib/cards/stat-fit";
import { TYPE_FACES } from "@/lib/cards/type-faces";
import { displayLine } from "@/lib/cards/card-display";
import { selfNameOf, selfNameOn, withSelfName } from "@/lib/cards/self-name";
import { literalStars } from "@/lib/cards/text-markup";
import type { StationDrawing, StationPiece, StationValue } from "@/lib/cards/station-layout";
import type { FrameProfile, Rect } from "@/lib/cards/template-layout";
import type { SymbolStyle } from "@/lib/cards/symbol-style";
import { RULES_HD_WIDTH, RULES_SIZE_PX, rulesPxToPct } from "@/lib/cards/typography";

// ---------------------------------------------------------------------------
// The DUNGEON card's map laid out (TODO 4.86; owner decisions Q3 / Q7) —
// FrameProfile.dungeon. ONE layout for the whole map, at both bake targets,
// which both renderers only DRAW through the station's drawing contract
// (StationDrawing: `pieces` — the ONE walls SVG, lib/cards/dungeon-art.ts —
// `values` — each line of each room's NAME, set by the stat fit in the
// display face — and `texts` — each room's EFFECT, a box of the ONE rules
// layout, centred):
//
//   the map   — lib/cards/dungeon.ts dungeonMap: rows by level, spans on the
//               16-cell grid, a room that skips a level stretched down, one
//               door per drawable link centred on the common columns;
//   the size  — ONE size for every room's effect (owner Q3: as rooms are
//               added the text shrinks), the ladder from RULES_SIZE_PX
//               .dungeon (62 px, AFR's ≈ 61) down to the floor (42), the
//               largest at which every room's lines fit their column and
//               every row its text; the names at NAME_RATIO of it (print's
//               ≈ 71 px over ≈ 61), broken on words to the room's width;
//   the rows  — each row its tallest room's text and air (a stretched room's
//               shared by its rows), never under MIN_ROW_PX; what the map
//               has left shared EQUALLY (the station's "same air"; print's
//               rows: Lost Mine 331 / 404 / 490 / 295 px);
//   past the floor — the rows share the map by their text, the effects
//               clip (`clipped`: the creator says "too much text", nothing
//               is blocked — the rules-overflow policy of every frame);
//   the entry line (PR 4, owner Q11) — Undercity's first line, set on the
//               stone between the name and the map: ONE measurement
//               (dungeonEntryLayout) sizes its band and moves the map's top
//               down by it (the map shorter, its bottom kept — print: CLB
//               #20's band is 144 px, its wall 107 px lower than AFR's);
//   one-line rooms (PR 4, owner Q12) — print's rule (Mad Mage: Yawning
//               Portal, Dungeon Level, Lost Level, Deep Mines; Card
//               Conjurer's: a room under three cells tall): a room the
//               two-line layout at a size would give less than two and a
//               half cells (200 px) of map prints "Name  effect" on ONE line when the
//               line fits its column — decided per size, so Lost Mine's
//               full-width rooms (rows of 300 px and more) keep two lines.
//               A layout decision only: the stored text is never touched.
// Every box is EVEN in HD px (whole px at the 750 px target).
//
// Pure and isomorphic. No renderer import.
// ---------------------------------------------------------------------------

const HD_W = RULES_HD_WIDTH.portrait;
const HD_H = 2100;
const ASPECT = 7 / 5;

const pct = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  leftPct: (x0 / HD_W) * 100,
  topPct: (y0 / HD_H) * 100,
  widthPct: ((x1 - x0) / HD_W) * 100,
  heightPct: ((y1 - y0) / HD_H) * 100,
});
const even = (px: number) => 2 * Math.round(px / 2);
const evenDown = (px: number) => 2 * Math.floor(px / 2);
const evenUp = (px: number) => 2 * Math.ceil(px / 2);

/** The layout's constants, HD px (measured on AFR #20–22 at 1500 × 2100). */
export const DUNGEON_LAYOUT = {
  /** The effects' ladder: RULES_SIZE_PX.dungeon down to the floor. */
  ceilingPx: RULES_SIZE_PX.dungeon,
  floorPx: RULES_SIZE_PX.floor,
  /** A name's size ÷ its card's effect size (print: ≈ 71 px names over
   *  ≈ 61 px effects), on even px, never past `nameCeilingPx`. */
  nameRatio: 1.16,
  nameCeilingPx: 72,
  /** A name's line pitch, em of the name size (print: "Fungi / Cavern",
   *  70 px apart at ≈ 70 px). */
  namePitchEm: 1,
  /** Name to effect: print's "Goblin Lair" baseline to the first effect
   *  baseline is ≈ 66 px at 71 / 61 px type — the line boxes touch. */
  nameGapPx: 0,
  /** Text to a wall's inner edge, sideways and up / down (print: 12–16 px
   *  sideways; the ▽ pokes 4 px under its wall). */
  padXPx: 16,
  padYPx: 18,
  /** The shortest row (print: Mad Mage's two-cell rows, 159–174 px). */
  minRowPx: 160,
  /** A room the two-line layout gives less than this sets on one line where
   *  it fits: two and a half cells — print's one-line rooms sit in two-cell
   *  rows (Mad Mage: 159–174 px), its two-line rooms in three cells or more
   *  (229 px and up: Mad Mage's last room, Undercity's Lost Well, 238). */
  shortRoomPx: 200,
  /** An inline room's gap between its name's run and its effect's line,
   *  em of the effect's size: print's 60–62 px of ink-to-ink air at ≈ 55 px
   *  type on AFR #20 ("Dungeon Level  Scry 1.") is ≈ 1.1 em, the last
   *  letter's bearing and the line's ink headroom part of it. */
  inlineGapEm: 0.9,
  /** The entry line's band (Undercity's, CLB #20): */
  entry: {
    /** The band's top: under the name pill (its bottom is 233). */
    topPx: 234,
    /** The text's column: print's measure, which breaks Undercity's line
     *  before “venture (its first line is 917 px of ink at ≈ 50 px). */
    x0: 230,
    x1: 1270,
    padXPx: 16,
    /** Air above and below the lines (print: a 144 px band for two lines
     *  at a 52 px pitch). */
    padYPx: 21,
    /** Its ladder's ceiling (print's ≈ 50 px letters at a 52 px pitch);
     *  the floor is the rules floor. */
    ceilingPx: 52,
    /** The lines a size must fit in before the next size down is tried;
     *  past the floor the band takes up to `maxLines`, then clips. */
    lines: 2,
    maxLines: 4,
  },
} as const;

/** A room laid out, HD px. */
export type DungeonRoomLayout = {
  index: number;
  /** The room's floor inside its walls. */
  box: DungeonBox;
  /** Its name's lines as drawn. */
  nameLines: string[];
  /** A line of its name too wide for the room even alone (the stat fit
   *  shrinks that line). */
  nameShrunk: boolean;
  /** The first name line's top (its em box), HD px. */
  nameTop: number;
  /** The name's x-range when the room is set on ONE line (its name, then
   *  its effect — one-line rooms); null: centred on the room's column. */
  inlineName: { x0: number; x1: number } | null;
  effect: RulesLayout | null;
};

/** The entry line laid out: its text in its band, the map's top under it. */
export type DungeonEntryLayout = {
  text: RulesLayout;
  /** The band's bottom (the outer wall's top) and the map's moved top. */
  bandBottom: number;
  mapTop: number;
  /** More lines than the band holds at the floor: the text is cut. */
  clipped: boolean;
};

export type DungeonLayout = {
  map: DungeonMap;
  /** The effects' size, and the names', HD px. */
  sizePx: number;
  nameSizePx: number;
  /** Each row's top and bottom (the grid lines its walls sit on), HD px. */
  rows: { y0: number; y1: number }[];
  rooms: DungeonRoomLayout[];
  /** The entry line (null: none). */
  entry: DungeonEntryLayout | null;
  /** True when no size holds every room's text (the floor is drawn, some
   *  effect cut) — or a name is too wide for its room at the floor, or the
   *  entry line is cut. */
  clipped: boolean;
  geometry: DungeonWallGeometry;
};

/** The card fields the map reads: its rooms (the rules text as drawn — `~`
 *  already the name, withSelfNames) and whether the maker's own picture is
 *  behind the map (decision Q6: the rooms' washes). */
export type DungeonCard = {
  rulesText?: string | null;
  artUrl?: string | null;
  /** The name `~` / CARDNAME draws as (TODO 6.2): the card's title —
   *  substituted in each room's DRAWN name and effect only, never before the
   *  map is read (withSelfNames leaves a dungeon's text as typed). */
  title?: string | null;
  /** A flagged card (`selfName: "literal"`, migration 0142) draws `~` as
   *  typed. */
  frameStyle?: { selfName?: string } | null;
};

type Profile = Pick<FrameProfile, "dungeon" | "symbolStyle">;

const inkDark = "#111111";

/** The x-range of a room's floor: its span inside the walls (the outer
 *  wall's half is 20 px, an interior one's 13), on even px inward (the
 *  walls sit on the grid's lines, which are odd at x 110 + 80k ± 13; the
 *  text boxes are even — whole px at the 750 px bake). */
function columnOf(span: readonly [number, number]): { x0: number; x1: number } {
  const { map, cellPx, cols, wallPx, outerWallPx } = DUNGEON;
  const left = map.x0 + span[0] * cellPx + (span[0] === 0 ? outerWallPx / 2 : wallPx / 2);
  const right = map.x0 + span[1] * cellPx - (span[1] === cols ? outerWallPx / 2 : wallPx / 2);
  return { x0: evenUp(left), x1: evenDown(right) };
}

/** A row edge's wall half: the outer wall's at the map's top and bottom. */
const wallHalf = (row: number, rows: number, side: "top" | "bottom") =>
  (side === "top" ? row === 0 : row === rows - 1) ? DUNGEON.outerWallPx / 2 : DUNGEON.wallPx / 2;

/** True when `line` set at `sizePx` in the display face inks no further
 *  than `widthPx` centred — the stat fit's own test (fitStatSizePct), so a
 *  line the layout keeps whole is drawn at exactly its size. */
export function dungeonNameFits(line: string, sizePx: number, widthPx: number): boolean {
  const ink = statInkEm(line, "display");
  return ink.left * sizePx <= widthPx / 2 && ink.right * sizePx <= widthPx / 2;
}

/** A name broken on its words into the lines that fit `widthPx` at
 *  `sizePx` (a word too wide alone keeps its own line). */
export function dungeonNameLines(name: string, sizePx: number, widthPx: number): { lines: string[]; shrunk: boolean } {
  const words = dungeonRoomLabel(name).split(" ").filter(Boolean);
  if (words.length === 0) return { lines: [], shrunk: false };
  const lines: string[] = [];
  let shrunk = false;
  let line = "";
  for (const word of words) {
    const tried = line ? `${line} ${word}` : word;
    if (!line || dungeonNameFits(tried, sizePx, widthPx)) {
      line = tried;
      continue;
    }
    lines.push(line);
    line = word;
  }
  lines.push(line);
  for (const l of lines) if (!dungeonNameFits(l, sizePx, widthPx)) shrunk = true;
  return { lines, shrunk };
}

function effectInput(
  profile: Profile,
  text: string,
  col: { x0: number; x1: number },
  y0: number,
  y1: number,
  sizePx: number,
  inline = false,
): RulesLayoutInput {
  return {
    rulesText: text,
    flavorText: null,
    rect: pct(col.x0, y0, col.x1, y1),
    aspect: ASPECT,
    sizePct: rulesPxToPct(sizePx),
    // A one-line room's effect starts right after its name: no padding, set
    // from its left (the line is placed, not centred, in its box).
    padPx: { x: inline ? 0 : DUNGEON_LAYOUT.padXPx, y: 0 },
    vAlign: "start",
    ...(inline ? {} : { align: "center" as const }),
    divider: false,
    ...(profile.symbolStyle ? { symbolStyle: profile.symbolStyle as SymbolStyle } : {}),
  };
}

/** An effect's height at a size, at both targets (the 750 px bake's in HD
 *  px), laid out in a box tall enough never to clip; null when a run is
 *  wider than the column (a word that can't fit at this size). */
function effectHeightAt(profile: Profile, text: string, col: { x0: number; x1: number }, sizePx: number): number | null {
  if (!text.trim()) return 0;
  const lay = layoutRulesAt(effectInput(profile, text, col, 0, HD_H, sizePx), sizePx);
  if (lay.checks.hd.overwideRun || lay.checks.default.overwideRun) return null;
  return Math.ceil(Math.max(blockHeightPx(lay, "hd"), blockHeightPx(lay, "default") * 2));
}

const lineCount = (lay: RulesLayout) => lay.blocks.reduce((n, b) => n + b.lines.length, 0);

/** A one-line room's pieces at a size (print's "Yawning Portal  You gain 1
 *  life."): its name's width (the kerned run, display face), the gap, its
 *  effect's ONE line and that line's ink offset — null when the room can't
 *  be set so (no name or no effect, a name or effect of more than one line,
 *  or the whole line wider than the room's column). */
type InlineFit = { nameW: number; gap: number; effectW: number; insetLeft: number; firstTop: number };
function inlineFit(profile: Profile, name: string, effect: string, span: readonly [number, number], sizePx: number, nameSizePx: number): InlineFit | null {
  const label = dungeonRoomLabel(name);
  if (!label || !effect.trim()) return null;
  const col = columnOf(span);
  const interior = col.x1 - col.x0 - 2 * DUNGEON_LAYOUT.padXPx;
  const line = displayLine(label);
  const nameW = Math.ceil((statWidthEm(line, "display") + statKernEm(line, "display")) * nameSizePx);
  const gap = even(sizePx * DUNGEON_LAYOUT.inlineGapEm);
  const lay = layoutRulesAt(effectInput(profile, effect, { x0: 0, x1: interior }, 0, HD_H, sizePx, true), sizePx);
  if (lay.checks.hd.overwideRun || lay.checks.default.overwideRun || lineCount(lay) !== 1) return null;
  const first = lay.blocks.find((b) => b.lines.length > 0)!.lines[0]!;
  const effectW = Math.ceil(Math.max(first.widthPx.hd, first.widthPx.default * 2));
  const insets = lay.sideInsets.hd;
  // The whole line, with the effect's ink headroom, inside the column.
  if (nameW + gap + effectW + insets.left + insets.right > interior) return null;
  return { nameW, gap, effectW, insetLeft: insets.left, firstTop: linePositions(lay, "hd").lines[0]!.top };
}

type RoomNeed = {
  nameLines: string[];
  nameShrunk: boolean;
  nameH: number;
  effectH: number;
  content: number;
  fits: boolean;
  inline: InlineFit | null;
};

function roomNeed(
  profile: Profile,
  name: string,
  effect: string,
  span: readonly [number, number],
  sizePx: number,
  nameSizePx: number,
  inline: InlineFit | null = null,
): RoomNeed {
  if (inline) {
    // One line: the name's em box (the taller of the two; the effect's line
    // box sits on the same baseline inside it).
    const lineH = Math.max(nameSizePx, metricsFor(sizePx).linePx);
    return { nameLines: [dungeonRoomLabel(name)], nameShrunk: false, nameH: lineH, effectH: 0, content: lineH, fits: true, inline };
  }
  const col = columnOf(span);
  const width = col.x1 - col.x0 - 2 * DUNGEON_LAYOUT.padXPx;
  const { lines, shrunk } = dungeonNameLines(name, nameSizePx, width);
  const nameH = lines.length * even(nameSizePx * DUNGEON_LAYOUT.namePitchEm);
  const eh = effectHeightAt(profile, effect, col, sizePx);
  const effectH = eh ?? 0;
  const content = nameH + (nameH > 0 && effectH > 0 ? DUNGEON_LAYOUT.nameGapPx : 0) + effectH;
  return { nameLines: lines, nameShrunk: shrunk, nameH, effectH, content, fits: eh !== null, inline: null };
}

/** The row heights for `needs` (per room: its content + padding) on a map
 *  from `top` to DUNGEON.map.y1: equal extra per row when they fit; else
 *  (`share`) the map shared by their text, `fits` false. */
function rowHeights(map: DungeonMap, needs: RoomNeed[], share: boolean, top: number): { heights: number[]; fits: boolean } {
  const rows = map.levels;
  const total = DUNGEON.map.y1 - top;
  const need = Array.from({ length: rows }, (_, r) => {
    const own = map.rooms.filter((room) => room.level === r && room.lastRow === r);
    const tallest = Math.max(0, ...own.map((room) => needs[room.index]!.content));
    const pads = 2 * DUNGEON_LAYOUT.padYPx + wallHalf(r, rows, "top") + wallHalf(r, rows, "bottom");
    return Math.max(DUNGEON_LAYOUT.minRowPx, tallest + pads);
  });
  // A stretched room's text is shared by the rows it covers.
  for (const room of map.rooms) {
    if (room.lastRow === room.level) continue;
    const covered = need.slice(room.level, room.lastRow + 1).reduce((s, h) => s + h, 0);
    const want = needs[room.index]!.content + 2 * DUNGEON_LAYOUT.padYPx + wallHalf(room.level, rows, "top") + wallHalf(room.lastRow, rows, "bottom");
    if (want > covered) {
      const add = (want - covered) / (room.lastRow - room.level + 1);
      for (let r = room.level; r <= room.lastRow; r++) need[r]! += add;
    }
  }
  const sum = need.reduce((s, h) => s + h, 0);
  if (sum <= total) {
    const extra = (total - sum) / rows;
    return { heights: evenRows(need.map((h) => h + extra), total), fits: true };
  }
  if (!share) return { heights: [], fits: false };
  // Past the floor: the rows share the map by their text.
  return { heights: evenRows(need.map((h) => (h / sum) * total), total), fits: false };
}

/** Heights on even px that add up to `total` exactly (the last row takes the
 *  rounding). */
function evenRows(heights: number[], total: number): number[] {
  const out: number[] = [];
  let at = 0;
  heights.forEach((h, i) => {
    if (i === heights.length - 1) {
      out.push(total - at);
      return;
    }
    const y = even(at + h);
    out.push(y - at);
    at = y;
  });
  return out;
}

function namePx(sizePx: number): number {
  return Math.min(DUNGEON_LAYOUT.nameCeilingPx, even(sizePx * DUNGEON_LAYOUT.nameRatio));
}

/** The ladder of effect sizes, largest first. */
function ladder(ceilingPx: number = DUNGEON_LAYOUT.ceilingPx): number[] {
  const out: number[] = [];
  for (let s = ceilingPx; s >= DUNGEON_LAYOUT.floorPx; s -= RULES_SIZE_PX.stepPx) out.push(s);
  return out;
}

/** The map's walls and doors for row edges `edges` (rows' y0 … y1). */
function wallsOf(map: DungeonMap, edges: number[], washes: DungeonBox[] | null, entry: DungeonEntryLayout | null): DungeonWallGeometry {
  const { map: m, cellPx, wallPx, door } = DUNGEON;
  const h = wallPx / 2;
  const x = (cell: number) => m.x0 + cell * cellPx;
  const hWalls: DungeonBox[] = [];
  const vWalls: DungeonBox[] = [];
  const arrows: { cx: number; top: number }[] = [];
  // Vertical walls: each room's sides inside the map, down its rows.
  for (const room of map.rooms) {
    const y0 = edges[room.level]!;
    const y1 = edges[room.lastRow + 1]!;
    for (const c of [room.span[0], room.span[1]]) {
      if (c <= 0 || c >= DUNGEON.cols) continue;
      vWalls.push({ x0: x(c) - h, y0, x1: x(c) + h, y1 });
    }
  }
  // Horizontal walls: every row edge inside the map, but across a room that
  // runs on through it, and with a doorway at each door on it.
  for (let r = 0; r + 1 < map.levels; r++) {
    const y = edges[r + 1]!;
    const through = map.rooms.filter((room) => room.level <= r && room.lastRow > r).map((room) => room.span);
    const gaps = map.doors
      .filter((d) => d.row === r)
      .map((d) => {
        const [a, b] = d.overlap;
        const edgeHalf = (cell: number) => (cell === 0 || cell === DUNGEON.cols ? DUNGEON.outerWallPx / 2 : h);
        const room = (b - a) * cellPx - edgeHalf(a) - edgeHalf(b) - 2 * door.minStubPx;
        const g = Math.max(door.minGapPx, Math.min(door.gapPx, evenDown(room)));
        const cx = x(d.centre);
        arrows.push({ cx, top: y - h });
        return [cx - g / 2, cx + g / 2] as const;
      });
    // The edge's runs: the map's width less the rooms running through.
    const blocked = [...through.map(([a, b]) => [x(a) + h, x(b) - h] as const), ...gaps].sort((p, q) => p[0] - q[0]);
    let at: number = m.x0;
    for (const [a, b] of blocked) {
      if (a > at) hWalls.push({ x0: at, y0: y - h, x1: a, y1: y + h });
      at = Math.max(at, b);
    }
    if (at < m.x1) hWalls.push({ x0: at, y0: y - h, x1: m.x1, y1: y + h });
  }
  const top = entry?.mapTop ?? m.y0;
  return {
    hWalls,
    vWalls,
    arrows,
    washes,
    map: { x0: m.x0, y0: top, x1: m.x1, y1: m.y1 },
    entryStone: entry ? { x0: DUNGEON_ENTRY_STONE_X.x0, y0: DUNGEON_ENTRY_STONE_TOP, x1: DUNGEON_ENTRY_STONE_X.x1, y1: entry.bandBottom } : null,
  };
}

function entryInput(profile: Profile, text: string, y0: number, y1: number, sizePx: number): RulesLayoutInput {
  const e = DUNGEON_LAYOUT.entry;
  return {
    rulesText: text,
    flavorText: null,
    rect: pct(e.x0, y0, e.x1, y1),
    aspect: ASPECT,
    sizePct: rulesPxToPct(sizePx),
    padPx: { x: e.padXPx, y: 0 },
    vAlign: "center",
    align: "center",
    divider: false,
    ...(profile.symbolStyle ? { symbolStyle: profile.symbolStyle as SymbolStyle } : {}),
  };
}

/**
 * The entry line laid out (Undercity's band; owner Q11) — the ONE
 * measurement both renderers' map reads: the largest size on its ladder
 * (52 px down to the rules floor) at which it takes at most two lines, else
 * the floor in as many lines as it needs (four at most: past them it is
 * cut); its band that text and print's air above and below; the map's top
 * the outer wall's half under the band.
 */
export function dungeonEntryLayout(profile: Profile, text: string): DungeonEntryLayout {
  const e = DUNGEON_LAYOUT.entry;
  const measure = (sizePx: number) => {
    const lay = layoutRulesAt(entryInput(profile, text, e.topPx, HD_H, sizePx), sizePx);
    return {
      sizePx,
      lines: lineCount(lay),
      wide: lay.checks.hd.overwideRun || lay.checks.default.overwideRun,
      height: Math.ceil(Math.max(blockHeightPx(lay, "hd"), blockHeightPx(lay, "default") * 2)),
    };
  };
  const sizes = ladder(e.ceilingPx);
  let m = measure(sizes[sizes.length - 1]!);
  for (const sizePx of sizes) {
    const got = sizePx === m.sizePx ? m : measure(sizePx);
    if (!got.wide && got.lines <= e.lines) {
      m = got;
      break;
    }
  }
  let height = m.height;
  let clipped = m.wide;
  if (m.lines > e.maxLines) {
    // Past four lines at the floor: the band holds four, the rest is cut.
    height = Math.ceil((m.height * e.maxLines) / m.lines);
    clipped = true;
  }
  const bandBottom = e.topPx + evenUp(height + 2 * e.padYPx);
  const textLayout = layoutRulesAt(entryInput(profile, text, e.topPx, bandBottom, m.sizePx), m.sizePx);
  return { text: textLayout, bandBottom, mapTop: bandBottom + DUNGEON.outerWallPx / 2, clipped: clipped || textLayout.clipped };
}

/** The rooms a two-line layout at `sizePx` would give less than two and a
 *  half cells of map, each set on one line where it fits (DUNGEON_LAYOUT
 *  .shortRoomPx: print's rule) — by index. */
function inlineRoomsAt(profile: Profile, map: DungeonMap, sizePx: number, top: number): Map<number, InlineFit> {
  const nameSizePx = namePx(sizePx);
  const needs = map.rooms.map((room) => roomNeed(profile, room.name, room.effect, room.span, sizePx, nameSizePx));
  const { heights } = rowHeights(map, needs, true, top);
  const out = new Map<number, InlineFit>();
  for (const room of map.rooms) {
    const height = heights.slice(room.level, room.lastRow + 1).reduce((s, h) => s + h, 0);
    if (height >= DUNGEON_LAYOUT.shortRoomPx) continue;
    const fit = inlineFit(profile, room.name, room.effect, room.span, sizePx, nameSizePx);
    if (fit) out.set(room.index, fit);
  }
  return out;
}

function layAt(
  profile: Profile,
  card: DungeonCard,
  map: DungeonMap,
  sizePx: number,
  share: boolean,
  entry: DungeonEntryLayout | null,
): DungeonLayout | null {
  const top = entry?.mapTop ?? DUNGEON.map.y0;
  const nameSizePx = namePx(sizePx);
  const inline = inlineRoomsAt(profile, map, sizePx, top);
  const needs = map.rooms.map((room) => roomNeed(profile, room.name, room.effect, room.span, sizePx, nameSizePx, inline.get(room.index) ?? null));
  const wordsFit = needs.every((n) => n.fits);
  if (!wordsFit && !share) return null;
  const { heights, fits } = rowHeights(map, needs, share, top);
  if (!fits && !share) return null;
  const edges: number[] = [top];
  for (const hgt of heights) edges.push(edges[edges.length - 1]! + hgt);
  const rows = heights.map((_, r) => ({ y0: edges[r]!, y1: edges[r + 1]! }));
  let clipped = !fits || !wordsFit || (entry?.clipped ?? false);
  const rooms: DungeonRoomLayout[] = map.rooms.map((room) => {
    const need = needs[room.index]!;
    const col = columnOf(room.span);
    const box: DungeonBox = {
      x0: col.x0,
      x1: col.x1,
      y0: evenUp(edges[room.level]! + wallHalf(room.level, map.levels, "top")),
      y1: evenDown(edges[room.lastRow + 1]! - wallHalf(room.lastRow, map.levels, "bottom")),
    };
    const inner = { y0: box.y0 + DUNGEON_LAYOUT.padYPx, y1: box.y1 - DUNGEON_LAYOUT.padYPx };
    const room_h = Math.max(0, inner.y1 - inner.y0);
    const content = Math.min(need.content, room_h);
    const top = even(inner.y0 + (room_h - content) / 2);
    if (need.inline) {
      // One line: the name and the effect centred together on the column,
      // on ONE baseline — the name's (its em box `top`…`top + name size`,
      // the display face centred in it), the effect's line moved onto it.
      const fit = need.inline;
      const whole = fit.nameW + fit.gap + fit.effectW;
      const x = (col.x0 + col.x1) / 2 - whole / 2;
      // The name's slot: centred on its kerned run (where both renderers
      // centre it), wide enough for its INK at the name size — the stat fit
      // measures ink, which reaches past the advance (a J's or j's tail, an
      // f's hook): a slot of the advance alone drew such a name up to 6 %
      // small (#922's review). Even edges about a whole-px centre.
      const centre = Math.round(x + fit.nameW / 2);
      const ink = statInkEm(displayLine(need.nameLines[0]!), "display");
      let half = Math.ceil(Math.max(fit.nameW / 2, ink.left * nameSizePx, ink.right * nameSizePx)) + 1;
      if ((centre - half) % 2 !== 0) half += 1;
      const nameX0 = centre - half;
      const nameX1 = centre + half;
      const nameBaseline = top + Math.round((0.5 + TYPE_FACES.display.baselineBelowCentreEm) * nameSizePx);
      const effectBaseline = fit.firstTop + metricsFor(sizePx).baselinePx.regular;
      const effTop = even(nameBaseline - effectBaseline);
      const effX0 = evenDown(x + fit.nameW + fit.gap - fit.insetLeft);
      const effect = layoutRulesAt(
        effectInput(profile, room.effect, { x0: effX0, x1: col.x1 - DUNGEON_LAYOUT.padXPx }, effTop, effTop + even(need.content * 2), sizePx, true),
        sizePx,
      );
      if (effect.clipped || lineCount(effect) !== 1) clipped = true;
      return { index: room.index, box, nameLines: need.nameLines, nameShrunk: false, nameTop: top, inlineName: { x0: nameX0, x1: nameX1 }, effect };
    }
    const effTop = top + need.nameH + (need.nameH > 0 && need.effectH > 0 ? DUNGEON_LAYOUT.nameGapPx : 0);
    const effBottom = Math.max(effTop + 2, Math.min(inner.y1, even(effTop + need.effectH)));
    let effect: RulesLayout | null = null;
    if (room.effect.trim()) {
      effect = layoutRulesAt(effectInput(profile, room.effect, col, effTop, effBottom, sizePx), sizePx);
      if (effect.clipped) clipped = true;
    }
    if (need.nameShrunk) clipped = true;
    return { index: room.index, box, nameLines: need.nameLines, nameShrunk: need.nameShrunk, nameTop: top, inlineName: null, effect };
  });
  const washes = card.artUrl ? rooms.map((r) => r.box) : null;
  return { map, sizePx, nameSizePx, rows, rooms, entry, clipped, geometry: wallsOf(map, edges, washes, entry) };
}

/** The map read from the text AS TYPED, its rooms' names and effects as
 *  drawn: `~` / CARDNAME as the card's name (a dungeon prints no nickname);
 *  the effect's copy with the name's own stars literal (withSelfNames' rule
 *  for rules text) — and the entry line's likewise. The structure — levels,
 *  spans, doors, problems — is the typed text's alone. */
function drawnRooms(map: DungeonMap, card: DungeonCard): DungeonMap {
  const name = selfNameOn(card.frameStyle) ? selfNameOf({ title: card.title }, null) : null;
  if (name === null) return map;
  const starred = literalStars(name);
  let changed = false;
  const rooms = map.rooms.map((room) => {
    const shownName = withSelfName(room.name, name);
    const shownEffect = withSelfName(room.effect, starred);
    if (shownName === room.name && shownEffect === room.effect) return room;
    changed = true;
    return { ...room, name: shownName, effect: shownEffect };
  });
  const shownEntry = map.entry ? withSelfName(map.entry.text, starred) : null;
  const entry = map.entry && shownEntry !== map.entry.text ? { ...map.entry, text: shownEntry! } : map.entry;
  if (entry !== map.entry) changed = true;
  return changed ? { ...map, rooms, entry } : map;
}

/** The map of a card's text laid out: the largest size at which every
 *  room's text fits (both targets), else the floor's layout, `clipped` —
 *  under its entry line's band when it has one. */
export function dungeonLayout(profile: Profile, card: DungeonCard): DungeonLayout {
  const map = drawnRooms(dungeonMap(card.rulesText), card);
  const entry = map.entry ? dungeonEntryLayout(profile, map.entry.text) : null;
  for (const sizePx of ladder()) {
    const laid = layAt(profile, card, map, sizePx, false, entry);
    if (laid && !laid.clipped) return laid;
  }
  return layAt(profile, card, map, DUNGEON_LAYOUT.floorPx, true, entry)!;
}

/** The value slot of one line of a room's name: the display face, bold,
 *  centred on `x0`…`x1`, its em box `top`…`top + size`. */
function nameValue(line: string, x0: number, x1: number, top: number, sizePx: number, ink: string): StationValue {
  return {
    // One run with no-break spaces (displayLine): Satori starts a word after
    // a space at the unkerned advances of the words before it — the gap of
    // "Cave Entrance" baked half an em wide.
    value: displayLine(line),
    slot: {
      rect: pct(x0, top, x1, top + sizePx),
      sizePct: sizePx / HD_W,
      colorHex: ink,
      weight: 700,
      font: "display",
      // Centred as the browser centres the kerned run (the bake's margin).
      kernedRun: true,
    },
  };
}

/** The station drawing contract of a laid-out map, for master `key`: the
 *  walls piece (the whole card), every name line a value, the entry line
 *  and every effect a text. */
export function dungeonDrawing(layout: DungeonLayout, key: string, ink: string = inkDark): StationDrawing {
  const pieces: StationPiece[] = [{ kind: "map", href: dungeonWallsArt(layout.geometry, key), rect: pct(0, 0, HD_W, HD_H) }];
  const values: StationValue[] = [];
  const texts: RulesLayout[] = [];
  if (layout.entry) texts.push(layout.entry.text);
  const pitch = even(layout.nameSizePx * DUNGEON_LAYOUT.namePitchEm);
  for (const room of layout.rooms) {
    const [x0, x1] = room.inlineName
      ? [room.inlineName.x0, room.inlineName.x1]
      : [room.box.x0 + DUNGEON_LAYOUT.padXPx, room.box.x1 - DUNGEON_LAYOUT.padXPx];
    room.nameLines.forEach((line, i) => values.push(nameValue(line, x0, x1, room.nameTop + i * pitch, layout.nameSizePx, ink)));
    if (room.effect) texts.push(room.effect);
  }
  return { pieces, values, texts, textColorHex: ink };
}

/**
 * The dungeon map of a card on `profile`, laid out and ready to draw — null
 * on every frame without `dungeon`. What BOTH renderers call (beside
 * cardStation), with the card's rules text as they draw it and the master
 * key the frame paints (the tone's: its walls' stone).
 */
export function cardDungeon(profile: Profile, card: DungeonCard, masterKey: string): { layout: DungeonLayout; drawing: StationDrawing } | null {
  if (!profile.dungeon) return null;
  const layout = dungeonLayout(profile, card);
  return { layout, drawing: dungeonDrawing(layout, masterKey, profile.dungeon.textColorHex) };
}

/** The stone floor a dungeon with no picture of the maker's paints in its
 *  art slot (FrameProfile.dungeon.floorPathTemplate): the frames-bucket
 *  bitmap of the master's key — the tone's. Null on any other frame. */
export function dungeonFloorPath(profile: Pick<FrameProfile, "dungeon">, masterKey: string): string | null {
  return profile.dungeon ? profile.dungeon.floorPathTemplate.replace("{key}", masterKey) : null;
}
