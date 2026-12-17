import { describe, expect, it } from "vitest";
import oracle from "./fixtures/dungeon-oracle.json";
import { DUNGEON, dungeonMap, dungeonSplitCells, parseDungeonText, serializeDungeonText } from "@/lib/cards/dungeon";
import { DUNGEON_LAYOUT, dungeonDrawing, dungeonLayout, dungeonNameFits, dungeonNameLines, type DungeonLayout } from "@/lib/cards/dungeon-layout";
import { DUNGEON_ENTRY_STONE_TOP, DUNGEON_ENTRY_STONE_X, dungeonWallsSvg } from "@/lib/cards/dungeon-art";
import { linePositions } from "@/lib/cards/rules-layout";
import { TYPE_FACES } from "@/lib/cards/type-faces";
import { fitStatSizePct } from "@/lib/cards/stat-fit";
import { getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { rulesTextWidthEm } from "@/lib/cards/rules-metrics";
import { dungeonTextError } from "@/lib/cards/dungeon";
import { dungeonNotesOf } from "@/lib/creator/dungeon-notes";
import { withSelfNames } from "@/lib/cards/self-name";
import type { CardPreviewData } from "@/components/cards/card-preview";

// ---------------------------------------------------------------------------
// TODO 4.86 — the dungeon's ONE layout (lib/cards/dungeon-layout.ts), which
// both renderers only draw: print's map from the text (rows by level, the
// spans, the stretched room, doors centred on the overlaps), ONE size for
// every room (the text shrinks as rooms are added — owner decision Q3), the
// caps MEASURED at the floor with print's own room text, never a silent
// clip, every box even.
// ---------------------------------------------------------------------------

const profile = getFrameProfile("dungeon");
const byName = (name: string) => oracle.dungeons.find((d) => d.name === name)!.oracle_text;
const LOST_MINE = byName("Lost Mine of Phandelver");
const TOMB = byName("Tomb of Annihilation");
const MAD_MAGE = byName("Dungeon of the Mad Mage");
const UNDERCITY_ORACLE = byName("Undercity");
const UNDERCITY = UNDERCITY_ORACLE.split("\n").slice(1).join("\n");

/** Print's own room text: the four official dungeons' 30 rooms. */
const PRINT_ROOMS = [LOST_MINE, MAD_MAGE, TOMB, UNDERCITY].flatMap((t) => parseDungeonText(t));

/** A dungeon of `perLevel` rooms a level, linked wherever two rooms share
 *  the door rule's wall, print's room text cycled through it from room
 *  `offset` (every window of print's rooms: `offset` 0–29). */
function shaped(perLevel: readonly number[], offset = 0): string {
  const spans = (n: number) => {
    let x = 0;
    return dungeonSplitCells(16, n).map((w) => {
      const span = [x, x + w] as const;
      x += w;
      return span;
    });
  };
  let i = 0;
  const levels = perLevel.map((n) =>
    Array.from({ length: n }, () => {
      const room = PRINT_ROOMS[(offset + i) % PRINT_ROOMS.length]!;
      return { name: `${room.name.slice(0, 14)} ${i++}`, effect: room.effect };
    }),
  );
  return serializeDungeonText(
    levels.flatMap((level, l) =>
      level.map((room, j) => {
        const next = levels[l + 1] ?? [];
        const a = spans(level.length)[j]!;
        const leadsTo = next.filter((_, k) => {
          const b = spans(next.length)[k]!;
          return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) >= DUNGEON.minOverlapCells;
        });
        return { name: room.name, effect: room.effect, leadsTo: leadsTo.map((r) => r.name) };
      }),
    ),
  );
}

/** How many of the 30 windows of print's room text a shape holds at or
 *  above the floor without a cut. */
const fitsOf = (shape: readonly number[]) =>
  Array.from({ length: PRINT_ROOMS.length }, (_, offset) => dungeonLayout(profile, { rulesText: shaped(shape, offset) })).filter((lay) => !lay.clipped).length;

const hd = (r: Rect) => ({ x0: (r.leftPct / 100) * 1500, y0: (r.topPct / 100) * 2100, x1: ((r.leftPct + r.widthPct) / 100) * 1500, y1: ((r.topPct + r.heightPct) / 100) * 2100 });
const isEven = (v: number) => Math.abs(v - 2 * Math.round(v / 2)) < 1e-6;

describe("the map laid out from print's own text", () => {
  it("Lost Mine: print's rows and doors, at print's size (≈ 61 px)", () => {
    const lay = dungeonLayout(profile, { rulesText: LOST_MINE });
    expect(lay.clipped).toBe(false);
    expect(lay.sizePx).toBe(60);
    expect(lay.nameSizePx).toBe(70);
    expect(lay.rows).toHaveLength(4);
    expect(lay.rows[0]!.y0).toBe(DUNGEON.map.y0);
    expect(lay.rows.at(-1)!.y1).toBe(DUNGEON.map.y1);
    // A ▽ per door, on the door's centre (print's cells × 80 from 110).
    expect(lay.geometry.arrows.map((a) => (a.cx - DUNGEON.map.x0) / DUNGEON.cellPx)).toEqual([4, 12, 2.5, 6.5, 9.5, 13.5, 2.5, 8, 13.5]);
    // Each ▽'s top on its wall's top edge.
    for (const a of lay.geometry.arrows) expect(lay.rows.some((r) => r.y1 - DUNGEON.wallPx / 2 === a.top)).toBe(true);
  });
  it("Tomb: Oubliette's span runs down two rows, with no wall across it between them", () => {
    const lay = dungeonLayout(profile, { rulesText: TOMB });
    const oubliette = lay.rooms[3]!;
    expect(lay.map.rooms[3]!.name).toBe("Oubliette");
    expect(oubliette.box.y0).toBe(lay.rows[1]!.y0 + DUNGEON.wallPx / 2);
    expect(oubliette.box.y1).toBe(lay.rows[2]!.y1 - DUNGEON.wallPx / 2);
    const edge = lay.rows[1]!.y1;
    const across = lay.geometry.hWalls.filter((w) => w.y0 < edge && w.y1 > edge && w.x1 > oubliette.box.x0 + 1 && w.x0 < oubliette.box.x1 - 1);
    expect(across).toEqual([]);
  });
  it("every effect is set at ONE size, every name at one size", () => {
    for (const text of [LOST_MINE, TOMB, MAD_MAGE, UNDERCITY]) {
      const lay = dungeonLayout(profile, { rulesText: text });
      expect(new Set(lay.rooms.map((r) => r.effect?.sizePx)).size).toBe(1);
      const drawing = dungeonDrawing(lay, "c");
      expect(new Set(drawing.values.map((v) => v.slot.sizePct)).size).toBe(1);
    }
  });
});

describe("the text shrinks as rooms are added (owner decision Q3)", () => {
  it("a level of two, three, four rooms: the size never grows, and steps down", () => {
    const sizes = [[1, 1, 1], [1, 2, 1], [1, 3, 1], [1, 4, 1], [1, 4, 4, 1]].map((shape) => dungeonLayout(profile, { rulesText: shaped(shape) }).sizePx);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]!, String(sizes)).toBeLessThanOrEqual(sizes[i - 1]!);
    expect(sizes.at(-1)!).toBeLessThan(sizes[0]!);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(DUNGEON_LAYOUT.floorPx);
  });
});

describe("the caps, measured at the floor with print's own room text", () => {
  it("are 4 rooms a level, 12 rooms, 8 levels", () => {
    expect(PRINT_ROOMS).toHaveLength(30);
    expect([DUNGEON.maxRoomsPerLevel, DUNGEON.maxRooms, DUNGEON.maxLevels]).toEqual([4, 12, 8]);
  });
  it("rooms a level: four hold every window of print's text, five not even a third", () => {
    expect(fitsOf([1, 4, 1])).toBe(30);
    expect(fitsOf([1, 5, 1])).toBeLessThan(10);
    // Why: a 3-cell room's column can't hold print's long words at the floor.
    const column = (cells: number) => cells * DUNGEON.cellPx - DUNGEON.wallPx - 2 * DUNGEON_LAYOUT.padXPx;
    const widest = Math.max(...["battlefield.", "graveyard.", "deathtouch."].map((w) => rulesTextWidthEm(w) * DUNGEON_LAYOUT.floorPx));
    expect(widest).toBeGreaterThan(column(3));
    expect(widest).toBeLessThan(column(4));
  });
  it("levels: eight one-room levels hold every window, nine not", () => {
    expect(fitsOf([1, 1, 1, 1, 1, 1, 1, 1])).toBe(30);
    expect(fitsOf([1, 1, 1, 1, 1, 1, 1, 1, 1])).toBeLessThan(30);
  });
  it("rooms: every 12-room shape holds print's text from its first room; 14 rooms hold under a fifth of the windows", () => {
    for (const shape of [[1, 4, 4, 2, 1], [1, 4, 2, 4, 1], [1, 2, 4, 4, 1], [1, 3, 4, 3, 1], [1, 4, 3, 3, 1], [1, 2, 3, 3, 2, 1], [1, 2, 2, 2, 2, 2, 1], [1, 2, 2, 2, 2, 1, 1, 1]]) {
      const lay = dungeonLayout(profile, { rulesText: shaped(shape) });
      expect(lay.map.problems, shape.join("-")).toEqual([]);
      expect(lay.clipped, shape.join("-")).toBe(false);
    }
    const fourteen = [[1, 4, 4, 4, 1], [1, 3, 3, 3, 3, 1], [1, 2, 2, 2, 2, 2, 2, 1]].reduce((sum, shape) => sum + fitsOf(shape), 0);
    expect(fourteen).toBeLessThan(18);
  });
});

describe("never a silent clip", () => {
  it("past the floor the rows share the map by their text and the layout says it is cut", () => {
    const text = shaped([1, 4, 4, 4, 4, 1]);
    const lay = dungeonLayout(profile, { rulesText: text });
    expect(lay.sizePx).toBe(DUNGEON_LAYOUT.floorPx);
    expect(lay.clipped).toBe(true);
    expect(lay.rows[0]!.y0).toBe(DUNGEON.map.y0);
    expect(lay.rows.at(-1)!.y1).toBe(DUNGEON.map.y1);
  });
  it("a name too wide for its room even alone is said too (the stat fit shrinks that line)", () => {
    const lay = dungeonLayout(profile, {
      rulesText: ["Gate — Scry 1. (Leads to: A, B, C, D)", ...["A", "B", "C"].map((n) => `${n} — Scry 1. (Leads to: End)`), "Supercalifragilisticexpialidocious — Scry 1. (Leads to: End)", "End — Draw a card."].join("\n"),
    });
    expect(lay.rooms[4]!.nameShrunk).toBe(true);
    expect(lay.clipped).toBe(true);
  });
});

describe("names", () => {
  it("break on words to the room's width, at the stat fit's own measure", () => {
    const { lines, shrunk } = dungeonNameLines("Shelf of Drowned Names", 70, 340);
    expect(lines.length).toBeGreaterThan(1);
    expect(shrunk).toBe(false);
    for (const line of lines) expect(dungeonNameFits(line, 70, 340)).toBe(true);
    expect(dungeonNameLines("Cave Entrance", 70, 1200).lines).toEqual(["Cave Entrance"]);
  });
  it("are drawn as one run with no-break spaces (Satori's word gap), dropping their markup's stars", () => {
    const lay = dungeonLayout(profile, { rulesText: "Cave *Entrance* — Scry 1. (Leads to: End)\nEnd — Draw a card." });
    const drawing = dungeonDrawing(lay, "c");
    expect(drawing.values[0]!.value).toBe("Cave Entrance");
  });
});

describe("the door rule", () => {
  it("a 2-cell overlap narrows the doorway, never under the minimum; 3+ cells keep print's", () => {
    // Level 1 of four (4 cells each), level 2 of three (5 + 6 + 5): B2
    // [4,8] → C2 [5,11] shares 3 cells, B1 [0,4] → C1 [0,5] 4.
    const text = [
      "A — Scry 1. (Leads to: B1, B2, B3, B4)",
      "B1 — Scry 1. (Leads to: C1)",
      "B2 — Scry 1. (Leads to: C2)",
      "B3 — Scry 1. (Leads to: C2)",
      "B4 — Scry 1. (Leads to: C3)",
      "C1 — Scry 1. (Leads to: D)",
      "C2 — Scry 1. (Leads to: D)",
      "C3 — Scry 1. (Leads to: D)",
      "D — Draw a card.",
    ].join("\n");
    const lay = dungeonLayout(profile, { rulesText: text });
    expect(lay.map.problems).toEqual([]);
    const gapsOn = (edge: number) => {
      const runs = lay.geometry.hWalls.filter((w) => w.y0 < edge && w.y1 > edge).sort((p, q) => p.x0 - q.x0);
      const out: number[] = [];
      for (let i = 1; i < runs.length; i++) out.push(runs[i]!.x0 - runs[i - 1]!.x1);
      return out;
    };
    // The edge under level 1: B2 → C2 is a 3-cell overlap ([5,8]): print's
    // 156 px; B3 → C2 ([8,11]) 156; B1 → C1 ([0,4]) 156.
    for (const g of gapsOn(lay.rows[1]!.y1)) expect(g === DUNGEON.door.gapPx || g >= DUNGEON.door.minGapPx, String(g)).toBe(true);
  });
});

describe("every text box even (whole px at the 750 px bake)", () => {
  it("room boxes, name lines and effect boxes — the walls sit on the grid's lines (odd ± 13, the SVG's own geometry), whole px", () => {
    const lays: DungeonLayout[] = [LOST_MINE, TOMB, MAD_MAGE, UNDERCITY, shaped([1, 4, 4, 1])].map((t) => dungeonLayout(profile, { rulesText: t }));
    for (const lay of lays) {
      for (const r of lay.rows) expect([r.y0, r.y1].every(Number.isInteger)).toBe(true);
      for (const room of lay.rooms) expect([room.box.x0, room.box.x1, room.box.y0, room.box.y1, room.nameTop].every(isEven), JSON.stringify(room.box)).toBe(true);
      for (const w of [...lay.geometry.hWalls, ...lay.geometry.vWalls]) expect([w.x0, w.x1, w.y0, w.y1].every(Number.isInteger), JSON.stringify(w)).toBe(true);
      const drawing = dungeonDrawing(lay, "c");
      for (const v of drawing.values) {
        const b = hd(v.slot.rect);
        expect([b.y0, b.y1].every(isEven)).toBe(true);
      }
      for (const t of drawing.texts) {
        const b = hd(t.input.rect);
        expect([b.y0, b.y1].every(isEven), JSON.stringify(b)).toBe(true);
      }
    }
  });
});

describe("the walls piece (lib/cards/dungeon-art.ts)", () => {
  it("is ONE inline SVG over the whole card, fills only (no stroke, filter or blend), each tone's stone", () => {
    const lay = dungeonLayout(profile, { rulesText: LOST_MINE });
    const drawing = dungeonDrawing(lay, "g");
    expect(drawing.pieces).toHaveLength(1);
    expect(hd(drawing.pieces[0]!.rect)).toEqual({ x0: 0, y0: 0, x1: 1500, y1: 2100 });
    expect(drawing.pieces[0]!.href.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    const svg = dungeonWallsSvg(lay.geometry, "g");
    expect(svg).not.toMatch(/stroke|filter|mix-blend|[^-]opacity=/);
    expect(dungeonWallsSvg(lay.geometry, "c")).not.toBe(svg);
    // Outside the grain's <defs>, every fill opaque: the walls' alpha (the
    // finish masks') is the boxes', never the grain's.
    const body = svg.replace(/<defs>[^]*<\/defs>/, "");
    expect(body).not.toMatch(/fill-opacity/);
    // One ▽ (two paths: the keyline and the white) per door.
    expect(body.match(/<path /g)).toHaveLength(2 * lay.map.doors.length);
  });
  it("the walls are print's granite (PR 4): a fixed vector grain over every wall's body — the same string every time, small enough to ride in the URL", () => {
    const lay = dungeonLayout(profile, { rulesText: LOST_MINE });
    const svg = dungeonWallsSvg(lay.geometry, "c");
    expect(svg).toBe(dungeonWallsSvg(dungeonLayout(profile, { rulesText: LOST_MINE }).geometry, "c"));
    expect(svg).toMatch(/<pattern id="stone" width="64" height="64" patternUnits="userSpaceOnUse">/);
    // Every wall body is painted twice: its tone, then the grain.
    const grained = svg.match(/fill="url\(#stone\)"/g)?.length ?? 0;
    expect(grained).toBeGreaterThan(lay.geometry.hWalls.length + lay.geometry.vWalls.length);
    expect(svg).not.toMatch(/<image|href=/);
    expect(dungeonDrawing(lay, "c").pieces[0]!.href.length).toBeLessThan(80_000);
  });
  it("the gaps (PR 4): the band's black runs on across the outer wall's top and bottom gaps, 4 px into the map, as print draws them", () => {
    const lay = dungeonLayout(profile, { rulesText: LOST_MINE });
    const svg = dungeonWallsSvg(lay.geometry, "c");
    const { x0, y0, x1, y1 } = DUNGEON.map;
    const cx = (x0 + x1) / 2;
    const half = DUNGEON.door.gapPx / 2;
    const h = DUNGEON.outerWallPx / 2;
    expect(svg).toContain(`<rect x="${cx - half}" y="${y0 - h}" width="${2 * half}" height="${h + 4}" fill="rgb(16,14,11)"/>`);
    expect(svg).toContain(`<rect x="${cx - half}" y="${y1 - 4}" width="${2 * half}" height="${h + 4}" fill="rgb(16,14,11)"/>`);
  });
  it("washes the rooms only over the maker's own picture", () => {
    const plain = dungeonLayout(profile, { rulesText: LOST_MINE });
    const art = dungeonLayout(profile, { rulesText: LOST_MINE, artUrl: "https://example.test/a.png" });
    expect(plain.geometry.washes).toBeNull();
    expect(art.geometry.washes).toHaveLength(art.rooms.length);
    expect(dungeonWallsSvg(art.geometry, "c")).toMatch(/fill-opacity/);
  });
});

describe("the stat fit reads a display line's no-break space as a space (the names' one run)", () => {
  it("measures \"Cave\\u00a0Entrance\" exactly as \"Cave Entrance\"", async () => {
    const { statInkEm, statWidthEm } = await import("@/lib/cards/stat-fit");
    expect(statWidthEm("Cave Entrance", "display")).toBe(statWidthEm("Cave Entrance", "display"));
    expect(statInkEm("Cave Entrance", "display")).toEqual(statInkEm("Cave Entrance", "display"));
  });
});

describe("the names as the stat fit draws them", () => {
  it("every name line is ONE display-face run, centred as the browser centres it (kernedRun)", () => {
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: "Jester’s Mask — Scry 1. (Leads to: Vault)\nVault — Draw a card." });
    const { values } = dungeonDrawing(laid, "c");
    expect(values.map((v) => v.value)).toEqual(["Jester’s Mask", "Vault"]);
    for (const v of values) expect(v.slot).toMatchObject({ font: "display", weight: 700, kernedRun: true });
    expect(values.every((v) => v.slot.align === undefined)).toBe(true);
  });
});

// The independent check's finding 4: `~` / CARDNAME and the map. The map is
// read ONCE from the text as typed — rooms, links, levels, doors, problems
// — and `~` names the card only in each room's DRAWN name and effect, so a
// title with a comma or a bracket, or a room called what the card is, never
// changes it. The creator's notes, the save (dungeonTextError on the typed
// text) and both renderers (withSelfNames leaves a dungeon's text as typed;
// dungeonLayout substitutes) read that one parse.
describe("the map never depends on the card's name", () => {
  const PROFILE = getFrameProfile("dungeon");
  const drawnNames = (laid: DungeonLayout) => laid.rooms.map((room) => room.nameLines.join(" "));
  const doors = (laid: DungeonLayout) => laid.map.doors.length;

  it("a title with a comma: (Leads to: ~) still leads to the room called ~", () => {
    const text = "Gate — Scry 1. (Leads to: ~)\n~ — Draw a card.";
    const laid = dungeonLayout(PROFILE, { rulesText: text, title: "Vault, Lower" });
    expect(laid.map.problems).toEqual([]);
    expect(doors(laid)).toBe(1);
    expect(drawnNames(laid)).toEqual(["Gate", "Vault, Lower"]);
    expect(dungeonNotesOf({ rulesText: text, title: "Vault, Lower" }).problems).toEqual([]);
    expect(dungeonTextError(text)).toBeNull();
  });

  it("a room called what the card is: two rooms drawn \"Hall\", still two rooms", () => {
    const text = "Gate — Scry 1. (Leads to: ~, Hall)\n~ — Draw a card. (Leads to: End)\nHall — Scry 2. (Leads to: End)\nEnd — Draw two cards.";
    const laid = dungeonLayout(PROFILE, { rulesText: text, title: "Hall" });
    expect(laid.map.problems).toEqual([]);
    expect(doors(laid)).toBe(4);
    expect(drawnNames(laid)).toEqual(["Gate", "Hall", "Hall", "End"]);
  });

  it("a title with a bracket: the Leads to is still read", () => {
    const text = "Gate — Scry 1. (Leads to: ~)\n~ — Draw a card.";
    const laid = dungeonLayout(PROFILE, { rulesText: text, title: "Vault (Lower)" });
    expect(laid.map.problems).toEqual([]);
    expect(doors(laid)).toBe(1);
    expect(drawnNames(laid)).toEqual(["Gate", "Vault (Lower)"]);
  });

  it("an effect names the card; a flagged card (selfName literal) draws ~ as typed", () => {
    const text = "Gate — Put ~ on top of your library. (Leads to: Vault)\nVault — Draw a card.";
    const effectOf = (laid: DungeonLayout) => JSON.stringify(laid.rooms[0]!.effect);
    expect(effectOf(dungeonLayout(PROFILE, { rulesText: text, title: "The Crypt" }))).toContain("Crypt");
    const literal = effectOf(dungeonLayout(PROFILE, { rulesText: text, title: "The Crypt", frameStyle: { selfName: "literal" } }));
    expect(literal).toContain("~");
    expect(literal).not.toContain("Crypt");
  });

  it("both renderers' copy: withSelfNames leaves a dungeon's text as typed (the layout substitutes)", () => {
    const card = { title: "Vault, Lower", rulesText: "Gate — Scry 1. (Leads to: ~)\n~ — Draw a card.", frameStyle: { template: "dungeon" } } as unknown as CardPreviewData;
    expect(withSelfNames(card, PROFILE)).toBe(card);
    // Any other frame substitutes as before.
    const m15 = { ...card, frameStyle: { template: "m15" } } as unknown as CardPreviewData;
    expect(withSelfNames(m15, getFrameProfile("m15")).rulesText).toBe("Gate — Scry 1. (Leads to: Vault, Lower)\nVault, Lower — Draw a card.");
  });
});

describe("the entry line (PR 4, owner Q11): its band between the name and the map", () => {
  it("Undercity's Oracle text: the entry line in two lines on the stone, the map moved down by its band — print's (CLB #20: the band 238 → 382)", () => {
    const lay = dungeonLayout(profile, { rulesText: UNDERCITY_ORACLE });
    expect(lay.clipped).toBe(false);
    expect(lay.entry).not.toBeNull();
    const entry = lay.entry!;
    expect(entry.text.blocks.flatMap((b) => b.lines)).toHaveLength(2);
    expect(entry.text.sizePx).toBe(DUNGEON_LAYOUT.entry.ceilingPx);
    // The band from under the name pill to the outer wall's band.
    expect(entry.bandBottom).toBeGreaterThanOrEqual(360);
    expect(entry.bandBottom).toBeLessThanOrEqual(400);
    expect(isEven(entry.bandBottom)).toBe(true);
    expect(lay.geometry.map.y0).toBe(entry.mapTop);
    expect(entry.mapTop).toBe(entry.bandBottom + DUNGEON.outerWallPx / 2);
    expect(lay.rows[0]!.y0).toBe(entry.mapTop);
    expect(lay.rows.at(-1)!.y1).toBe(DUNGEON.map.y1);
    // The rooms are the rooms' alone (the text without its entry line).
    expect(lay.map.rooms.map((r) => r.name)).toEqual(dungeonLayout(profile, { rulesText: UNDERCITY }).map.rooms.map((r) => r.name));
    // Its stone: the master's window edges, from the master's black band to the band's foot.
    expect(lay.geometry.entryStone).toEqual({ x0: DUNGEON_ENTRY_STONE_X.x0, y0: DUNGEON_ENTRY_STONE_TOP, x1: DUNGEON_ENTRY_STONE_X.x1, y1: entry.bandBottom });
    // Drawn first, a text like every effect.
    expect(dungeonDrawing(lay, "b").texts[0]).toBe(entry.text);
    const svg = dungeonWallsSvg(lay.geometry, "b");
    expect(svg).toMatch(/<linearGradient id="entry-tone"/);
    expect(svg).toMatch(/fill="url\(#entry\)"/);
  });
  it("without one, nothing moves: the map's top is the master's, no stone drawn", () => {
    const lay = dungeonLayout(profile, { rulesText: UNDERCITY });
    expect(lay.entry).toBeNull();
    expect(lay.geometry.map).toEqual(DUNGEON.map);
    expect(lay.geometry.entryStone).toBeNull();
    expect(dungeonWallsSvg(lay.geometry, "b")).not.toMatch(/entry-tone/);
  });
  it("a longer entry line steps down, then takes more lines, then is cut past four — and says so", () => {
    const rooms = "Gate — Scry 1. (Leads to: End)\nEnd — Draw a card.";
    const long = (n: number) => `${Array.from({ length: n }, (_, i) => `Only the worthy may enter here, word ${i}.`).join(" ")}\n${rooms}`;
    const short = dungeonLayout(profile, { rulesText: `Only the worthy.\n${rooms}` }).entry!;
    const two = dungeonLayout(profile, { rulesText: long(2) }).entry!;
    const many = dungeonLayout(profile, { rulesText: long(12) });
    expect(short.text.sizePx).toBe(DUNGEON_LAYOUT.entry.ceilingPx);
    expect(short.bandBottom).toBeLessThan(two.bandBottom);
    expect(many.entry!.clipped).toBe(true);
    expect(many.clipped).toBe(true);
    expect(many.entry!.bandBottom).toBeLessThan(DUNGEON.map.y1 / 2);
  });
  it("its `~` names the card, as a room's effect does", () => {
    const lay = dungeonLayout(profile, { rulesText: "Only those who know ~ may enter.\nGate — Scry 1. (Leads to: End)\nEnd — Win.", title: "The Vault" });
    expect(JSON.stringify(lay.entry!.text.blocks)).toContain("Vault");
    expect(JSON.stringify(lay.entry!.text.blocks)).not.toContain("~");
  });
  it("the caps still hold with Undercity's two-line entry line: four rooms a level, every 12-room shape from its first room, eight levels — nine not", () => {
    const ENTRY = UNDERCITY_ORACLE.split("\n")[0]!;
    const withEntry = (text: string) => `${ENTRY}\n${text}`;
    const fits = (shape: readonly number[]) =>
      Array.from({ length: PRINT_ROOMS.length }, (_, o) => dungeonLayout(profile, { rulesText: withEntry(shaped(shape, o)) })).filter((l) => !l.clipped).length;
    expect(fits([1, 4, 1])).toBe(30);
    expect(fits([1, 1, 1, 1, 1, 1, 1, 1])).toBeGreaterThanOrEqual(27);
    expect(fits([1, 1, 1, 1, 1, 1, 1, 1, 1])).toBe(0);
    for (const shape of [[1, 4, 4, 2, 1], [1, 4, 2, 4, 1], [1, 2, 4, 4, 1], [1, 3, 4, 3, 1], [1, 4, 3, 3, 1], [1, 2, 3, 3, 2, 1], [1, 2, 2, 2, 2, 2, 1], [1, 2, 2, 2, 2, 1, 1, 1]]) {
      expect(dungeonLayout(profile, { rulesText: withEntry(shaped(shape)) }).clipped, shape.join("-")).toBe(false);
    }
  });
});

describe("one-line short rooms (PR 4, owner Q12): print's rule, a layout decision", () => {
  const inlineNames = (text: string) => {
    const lay = dungeonLayout(profile, { rulesText: text });
    return lay.rooms.filter((r) => r.inlineName).map((r) => lay.map.rooms[r.index]!.name);
  };
  it("Mad Mage: exactly print's four (AFR #20) — Yawning Portal, Dungeon Level, Lost Level, Deep Mines", () => {
    expect(inlineNames(MAD_MAGE)).toEqual(["Yawning Portal", "Dungeon Level", "Lost Level", "Deep Mines"]);
  });
  it("Lost Mine, Tomb and Undercity: none (every room of theirs prints on two lines)", () => {
    for (const text of [LOST_MINE, TOMB, UNDERCITY, UNDERCITY_ORACLE]) expect(inlineNames(text)).toEqual([]);
  });
  it("the stored text never changes: the same rooms, the same words — only where they are drawn", () => {
    const lay = dungeonLayout(profile, { rulesText: MAD_MAGE });
    expect(lay.map.rooms.map((r) => [r.name, r.effect])).toEqual(dungeonMap(MAD_MAGE).rooms.map((r) => [r.name, r.effect]));
  });
  it("an inline room: ONE line of effect on the name's baseline, the pair centred on the column, the name's box ending before the effect's ink", () => {
    const lay = dungeonLayout(profile, { rulesText: MAD_MAGE });
    const drawing = dungeonDrawing(lay, "u");
    for (const room of lay.rooms.filter((r) => r.inlineName)) {
      const effect = room.effect!;
      expect(effect.blocks.flatMap((b) => b.lines)).toHaveLength(1);
      // The effect's baseline on the name's (the display face centred in its em box).
      const nameBaseline = room.nameTop + Math.round((0.5 + TYPE_FACES.display.baselineBelowCentreEm) * lay.nameSizePx);
      const placed = linePositions(effect, "hd");
      const top = placed.lines[0]!.top;
      expect(Math.abs(top + placed.metrics.baselinePx.regular - nameBaseline)).toBeLessThanOrEqual(2);
      expect(room.inlineName!.x1).toBeLessThan(hd(effect.input.rect).x0 + effect.sizePx);
      // Centred on its column, within a few px.
      const left = room.inlineName!.x0 - room.box.x0;
      const right = room.box.x1 - (hd(effect.input.rect).x0 + effect.blocks[0]!.lines[0]!.widthPx.hd);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(DUNGEON_LAYOUT.padXPx + 4);
      // One value for the name (one line).
      expect(drawing.values.filter((v) => Math.abs(hd(v.slot.rect).y0 - room.nameTop) < 0.01 && Math.abs(hd(v.slot.rect).x0 - room.inlineName!.x0) < 0.01)).toHaveLength(1);
    }
  });
  it("a room the two-line layout gives two and a half cells or more stays on two lines (print's Lost Well, 238 px; Mad Mage's last room)", () => {
    expect(DUNGEON_LAYOUT.shortRoomPx).toBe(200);
    const lay = dungeonLayout(profile, { rulesText: MAD_MAGE });
    for (const room of lay.rooms) {
      const height = room.box.y1 - room.box.y0 + DUNGEON.wallPx;
      if (room.inlineName) expect(height).toBeLessThan(DUNGEON_LAYOUT.shortRoomPx);
    }
    expect(lay.rooms.at(-1)!.inlineName).toBeNull();
  });
  it("an inline name prints at the name size, never shrunk by the stat fit (#922 review 2): its slot holds its INK — print's four at 1.0, and a fuzz of names", () => {
    const fitted = (text: string) => {
      const lay = dungeonLayout(profile, { rulesText: text });
      const drawing = dungeonDrawing(lay, "u");
      return lay.rooms
        .filter((r) => r.inlineName)
        .map((room) => {
          const value = drawing.values.find((v) => Math.abs(hd(v.slot.rect).y0 - room.nameTop) < 0.01 && Math.abs(hd(v.slot.rect).x0 - room.inlineName!.x0) < 0.01)!;
          return { name: value.value, ratio: fitStatSizePct(value.slot, value.value) / value.slot.sizePct, room };
        });
    };
    const madMage = fitted(MAD_MAGE);
    expect(madMage.map((f) => f.ratio)).toEqual([1, 1, 1, 1]);
    // The four inline rooms renamed (links followed): letters whose ink
    // reaches past their advance — J's and j's tails, f's hook, V / W / Y's
    // overhangs, a long name — seeded, the same every run.
    const names = ["Jjj", "fff", "J", "Vivid Yew", "WAVY", "jig-jog", "Jester’s Jaw", "Yff", "Qj", "Tjf", "AVAJ", "jfjfj", "Lost Level", "Ŧjj"];
    let seed = 0x5eed;
    const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) / 65536;
    const letters = "JjfVWYTAQgyaeoKk";
    for (let i = 0; i < 60; i++) names.push(Array.from({ length: 1 + Math.floor(rand() * 9) }, () => letters[Math.floor(rand() * letters.length)]).join(""));
    let inline = 0;
    for (let i = 0; i + 3 < names.length; i += 4) {
      const [a, b, c, d] = names.slice(i, i + 4);
      if (new Set([a, b, c, d].map((n) => n!.toLowerCase())).size < 4) continue;
      const text = MAD_MAGE.replaceAll("Yawning Portal", a!).replaceAll("Dungeon Level", b!).replaceAll("Lost Level", c!).replaceAll("Deep Mines", d!);
      for (const f of fitted(text)) {
        inline += 1;
        expect(f.ratio, f.name).toBe(1);
        expect(f.room.nameShrunk).toBe(false);
        expect(isEven(f.room.inlineName!.x0) && isEven(f.room.inlineName!.x1)).toBe(true);
      }
    }
    expect(inline).toBeGreaterThan(40);
  });
  it("a short room whose name and effect can't share a line keeps two lines", () => {
    const text = "Gate — You gain 1 life. (Leads to: Hall)\nHall — Each opponent loses 1 life and you gain 1 life, then scry 2. (Leads to: End)\nEnd — Draw a card.";
    const lay = dungeonLayout(profile, { rulesText: text });
    expect(lay.rooms[1]!.inlineName).toBeNull();
  });
});
