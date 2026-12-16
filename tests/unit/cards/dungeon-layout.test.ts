import { describe, expect, it } from "vitest";
import oracle from "./fixtures/dungeon-oracle.json";
import { DUNGEON, dungeonSplitCells, parseDungeonText, serializeDungeonText } from "@/lib/cards/dungeon";
import { DUNGEON_LAYOUT, dungeonDrawing, dungeonLayout, dungeonNameFits, dungeonNameLines, type DungeonLayout } from "@/lib/cards/dungeon-layout";
import { dungeonWallsSvg } from "@/lib/cards/dungeon-art";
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
const UNDERCITY = byName("Undercity").split("\n").slice(1).join("\n");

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
    expect(svg).not.toMatch(/stroke|filter|mix-blend|opacity="/);
    expect(dungeonWallsSvg(lay.geometry, "c")).not.toBe(svg);
    // One ▽ (two paths: the keyline and the white) per door.
    expect(svg.match(/<path /g)).toHaveLength(2 * lay.map.doors.length);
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
