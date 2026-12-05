import { describe, expect, it } from "vitest";
import {
  LEVELER,
  isLevelerShaped,
  levelLineOf,
  levelRangeLabel,
  levelRangeText,
  parseLevelerText,
  ptLineOf,
  serializeLeveler,
} from "@/lib/cards/leveler";
import { cardLeveler, cardLevelerLayout, levelerLayout } from "@/lib/cards/leveler-layout";
import { inkEntersRect, linePositions } from "@/lib/cards/rules-layout";
import { M15_HOLO_STAMP_KEEP_OUT } from "@/lib/cards/holo-stamp";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { cardStation } from "@/lib/cards/station-layout";
import { capabilitiesOf } from "@/lib/cards/kind-anatomy";

// ---------------------------------------------------------------------------
// TODO 4.5e — the leveler frame's text grammar (Scryfall's own oracle shape)
// and its layout: three FIXED bands, the top band's size on its own and the
// two LEVEL bands at one shared size (owner decisions 3a / 4a), every value
// on its plate or arrow. The Scryfall texts are the printings' oracle text
// as the import stores it (design-backup/leveler/research, leveler-prints).
// ---------------------------------------------------------------------------

const CARAVAN_ESCORT = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";
const HADA_SPY_PATROL =
  "Level up {2}{U} ({2}{U}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-2\n2/2\nThis creature can't be blocked.\nLEVEL 3+\n3/3\nShroud (This creature can't be the target of spells or abilities.)\nThis creature can't be blocked.";
const SKYSCRAPER = "Level up {1} ({1}: Put a level counter on this. Level up only as a sorcery.)\n{T}: Add {C}.\nLEVEL 1-7\n{T}: Add {W}, {B}, {G}, or {C}.\nLEVEL 8+\n{T}: Add {W}, {B}, {G}, or {C}. Scry 1.";

describe("the leveler's grammar (lib/cards/leveler.ts)", () => {
  it("reads a level line — a range or an N+ — and nothing else", () => {
    expect(levelLineOf("LEVEL 1-4")).toEqual({ from: 1, to: 4 });
    expect(levelLineOf("LEVEL 12+")).toEqual({ from: 12, to: null });
    expect(levelLineOf("Level 2–6")).toEqual({ from: 2, to: 6 });
    expect(levelLineOf("  level 6 - 11 ")).toEqual({ from: 6, to: 11 });
    expect(levelLineOf("Level up {2}")).toBeNull();
    expect(levelLineOf("LEVEL 0+")).toBeNull();
    expect(levelLineOf("Put a level counter on it.")).toBeNull();
    expect(levelLineOf("LEVEL 1-4 Flying")).toBeNull();
  });

  it("reads a P/T line", () => {
    expect(ptLineOf("2/2")).toEqual({ power: "2", toughness: "2" });
    expect(ptLineOf(" 3 / 10 ")).toEqual({ power: "3", toughness: "10" });
    expect(ptLineOf("*/x")).toEqual({ power: "*", toughness: "X" });
    expect(ptLineOf("First strike")).toBeNull();
  });

  it("parses Scryfall's shape into the top band and two levels", () => {
    expect(parseLevelerText(CARAVAN_ESCORT)).toEqual({
      intro: "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)",
      levels: [
        { from: 1, to: 4, power: "2", toughness: "2", text: "" },
        { from: 5, to: null, power: "5", toughness: "5", text: "First strike" },
      ],
    });
    const hada = parseLevelerText(HADA_SPY_PATROL);
    expect(hada.levels[1]!.text).toBe("Shroud (This creature can't be the target of spells or abilities.)\nThis creature can't be blocked.");
  });

  it("reads a level with no P/T line (the playtest land) — its first line is an ability", () => {
    const parsed = parseLevelerText(SKYSCRAPER);
    expect(parsed.intro).toContain("{T}: Add {C}.");
    expect(parsed.levels[0]).toEqual({ from: 1, to: 7, power: "", toughness: "", text: "{T}: Add {W}, {B}, {G}, or {C}." });
  });

  it("keeps a third level line in the second level's text as typed", () => {
    const parsed = parseLevelerText(`${CARAVAN_ESCORT}\nLEVEL 9+\n9/9`);
    expect(parsed.levels).toHaveLength(2);
    expect(parsed.levels[1]!.text).toBe("First strike\nLEVEL 9+\n9/9");
  });

  it("reads Windows line ends", () => {
    expect(parseLevelerText(CARAVAN_ESCORT.replace(/\n/g, "\r\n")).levels).toHaveLength(2);
  });

  it("serializes back to Scryfall's shape, byte for byte for every printed card", () => {
    for (const text of [CARAVAN_ESCORT, HADA_SPY_PATROL, SKYSCRAPER]) {
      const parsed = parseLevelerText(text);
      expect(serializeLeveler(parsed.intro, parsed.levels)).toBe(text);
    }
  });

  it("says when a text has the leveler's shape", () => {
    expect(isLevelerShaped(CARAVAN_ESCORT)).toBe(true);
    expect(isLevelerShaped("Flying")).toBe(false);
    expect(isLevelerShaped("Level up {1}\nLEVEL 1-2\n1/1")).toBe(false);
  });

  it("writes a range with a hyphen and prints it with an en dash", () => {
    expect(levelRangeText({ from: 1, to: 4 })).toBe("1-4");
    expect(levelRangeText({ from: 5, to: null })).toBe("5+");
    expect(levelRangeLabel({ from: 1, to: 4 })).toBe("1–4");
    expect(levelRangeLabel({ from: 12, to: null })).toBe("12+");
  });
});

describe("the leveler frame's profile", () => {
  const profile = getFrameProfile("m15leveler");

  it("declares the levels, M15's crown, stamp and collector line, and no text alignment choice", () => {
    expect(profile.levels).toBeDefined();
    expect(profile.tiers).toBeUndefined();
    expect(profile.rulesAlignSwitch).toBe(false);
    expect(profile.collector).toBeDefined();
    expect(profile.overlays?.map((o) => o.assetPathTemplate).sort()).toEqual(["/frames/m15crown/{key}.png", "/frames/m15holostamp/{key}.png"]);
    // The colourless key is the artifact frame: its crown and notch are the artifact's.
    expect(profile.overlays?.map((o) => o.keyMap?.c)).toEqual(["a", "a"]);
    expect(capabilitiesOf(profile)).toEqual(new Set(["pt", "levels"]));
  });

  it("puts the base P/T on the top band's plate, with no plate asset (the master paints it)", () => {
    expect(profile.pt!.plateAssetPathTemplate).toBeUndefined();
    expect(profile.pt!.plateRect).toBeUndefined();
    expect((profile.pt!.rect.topPct / 100) * 2100).toBeCloseTo(LEVELER.ptTops[0], 5);
  });

  it("is no station frame: the station layout draws nothing on it", () => {
    expect(cardStation(profile, { rulesText: CARAVAN_ESCORT, cardType: "creature", power: "1", toughness: "1" }, "w")).toBeNull();
  });

  it("is the only frame the leveler layout draws on", () => {
    expect(cardLevelerLayout(getFrameProfile("m15"), { rulesText: CARAVAN_ESCORT, cardType: "creature" })).toBeNull();
    expect(cardLevelerLayout(getFrameProfile("m15station"), { rulesText: CARAVAN_ESCORT, cardType: "creature" })).toBeNull();
  });
});

describe("the leveler layout (lib/cards/leveler-layout.ts)", () => {
  const profile = getFrameProfile("m15leveler");
  const creature = { cardType: "creature" as const, power: "1", toughness: "1" };

  it("lays out three bands' text in their own rects, and every value", () => {
    const drawn = cardLeveler(profile, { ...creature, rulesText: HADA_SPY_PATROL })!;
    expect(drawn.layout.clipped).toBe(false);
    expect(drawn.drawing.pieces).toEqual([]);
    expect(drawn.drawing.texts).toHaveLength(3);
    expect(drawn.drawing.values.map((v) => v.value)).toEqual(["LEVEL", "1–2", "2/2", "LEVEL", "3+", "3/3"]);
    // Each band's text inside its band.
    const [top, level1, level2] = drawn.drawing.texts;
    const rows = (rect: { topPct: number; heightPct: number }) => [(rect.topPct / 100) * 2100, ((rect.topPct + rect.heightPct) / 100) * 2100];
    expect(rows(top!.input.rect)[1]).toBeLessThanOrEqual(LEVELER.bandEdges[0] + 0.01);
    expect(rows(level1!.input.rect)[0]).toBeGreaterThanOrEqual(LEVELER.bandEdges[0]);
    expect(rows(level1!.input.rect)[1]).toBeLessThanOrEqual(LEVELER.bandEdges[1] + 0.01);
    expect(rows(level2!.input.rect)[0]).toBeGreaterThanOrEqual(LEVELER.bandEdges[1]);
    // …and the three text rects inside the box's own edges.
    expect(LEVELER.textRects[0].y0).toBeGreaterThanOrEqual(LEVELER.box.top);
    expect(LEVELER.textRects[2].y1).toBeLessThanOrEqual(LEVELER.box.bottom);
  });

  it("sizes the top band on its own and the two level bands at ONE shared size (print's rule)", () => {
    const long = "Whenever this creature attacks, it deals 6 damage to each creature defending player controls and each planeswalker that player controls, then you scry 2.";
    const laid = levelerLayout({
      profile,
      text: { intro: "Level up {1}", levels: [{ from: 1, to: 5, power: "6", toughness: "6", text: "Flying" }, { from: 6, to: null, power: "6", toughness: "6", text: long }] },
      hasPt: true,
    });
    expect(laid.levels[0]!.text!.sizePx).toBe(laid.levels[1]!.text!.sizePx);
    expect(laid.levelSizePx).toBeLessThan(laid.topSizePx);
    expect(laid.topSizePx).toBe(LEVELER.ceilingPx);
  });

  it("puts no value on a plate whose level names no P/T, nor on any level of a card that isn't a creature", () => {
    const noPt = cardLeveler(profile, { ...creature, rulesText: SKYSCRAPER })!;
    expect(noPt.drawing.values.map((v) => v.value)).toEqual(["LEVEL", "1–7", "LEVEL", "8+"]);
    const land = cardLeveler(profile, { cardType: "land", rulesText: CARAVAN_ESCORT })!;
    expect(land.drawing.values.map((v) => v.value)).toEqual(["LEVEL", "1–4", "LEVEL", "5+"]);
  });

  it("draws a text with no level lines as its top band alone", () => {
    const drawn = cardLeveler(profile, { ...creature, rulesText: "Flying" })!;
    expect(drawn.drawing.texts).toHaveLength(1);
    expect(drawn.drawing.values).toEqual([]);
  });

  it("says when a band's text doesn't fit at the floor (the bands keep print's size)", () => {
    const huge = Array.from({ length: 40 }, () => "Flying, vigilance, trample and lifelink.").join(" ");
    const laid = levelerLayout({ profile, text: { intro: "", levels: [{ from: 1, to: 2, power: "1", toughness: "1", text: huge }, { from: 3, to: null, power: "2", toughness: "2", text: "" }] }, hasPt: true });
    expect(laid.clipped).toBe(true);
    expect(laid.levels[0]!.text!.clipped).toBe(true);
  });

  it("sets a clipped band from its TOP — the clip takes the tail, never the first line (layout v33's rule)", () => {
    const long = Array.from({ length: 8 }, () => "This creature has flying and can block any number of creatures.").join(" ");
    const levelUp = "Level up {2}{W} ({2}{W}: Put a level counter on this. Level up only as a sorcery.)";
    const laid = levelerLayout({
      profile,
      text: {
        intro: Array.from({ length: 4 }, () => levelUp).join("\n"),
        levels: [{ from: 1, to: 2, power: "2", toughness: "2", text: long }, { from: 3, to: null, power: "3", toughness: "3", text: "Flying" }],
      },
      hasPt: true,
    });
    const bands = [laid.top!, laid.levels[0]!.text!];
    for (const [i, band] of bands.entries()) {
      expect(band.clipped, `band ${i}`).toBe(true);
      expect(band.input.vAlign, `band ${i}`).toBe("start");
      for (const target of ["default", "hd"] as const) {
        const placed = linePositions(band, target);
        // The first line starts inside the band's box (a centred clip put it
        // 149 HD px above the level band: 1371 in a band from 1520).
        expect(placed.lines[0]!.top, `band ${i} ${target}`).toBeGreaterThanOrEqual(placed.box.top);
      }
    }
    // A band that fits keeps its centring, beside the clipped one.
    expect(laid.levels[1]!.text!.clipped).toBe(false);
    expect(laid.levels[1]!.text!.input.vAlign).toBe("center");
  });

  it("never drags the level bands to the floor for a band that only touches the stamp's arch — it clears the arch from the band's top (#859 check, round 4)", () => {
    // Three short lines that FIT the band, but centred they touch the arch.
    const lines = ["Whenever this creature", "attacks it deals", "damage to each creature"].join("\n");
    const text = { intro: "Level up {1}", levels: [{ from: 1, to: 2, power: "2", toughness: "2", text: "Flying" }, { from: 3, to: null, power: "3", toughness: "3", text: lines }] };
    const unstamped = levelerLayout({ profile, text, hasPt: true });
    const stamped = levelerLayout({ profile, text, hasPt: true, stamp: M15_HOLO_STAMP_KEEP_OUT });
    // The arch no longer drags both level bands to the 42 px floor: they
    // share the largest size at which the band clears the arch — 46 px, set
    // from the band's top. (At the unstamped 54 px the three lines fill the
    // band, overflow −1 px, so its last line lies across the arch's rows
    // whatever the alignment, and breaking it short of the arch adds a line
    // the band can't hold.)
    expect(unstamped.levelSizePx).toBe(54);
    expect(stamped.levelSizePx).toBe(46);
    expect(stamped.levels[0]!.text!.sizePx).toBe(46);
    const band = stamped.levels[1]!.text!;
    expect(band.clipped).toBe(false);
    expect(stamped.clipped).toBe(false);
    for (const target of ["default", "hd"] as const) expect(inkEntersRect(band, M15_HOLO_STAMP_KEEP_OUT, target), target).toBe(false);
    // …and a band the arch doesn't touch is laid out as before: centred, no floats.
    const first = stamped.levels[0]!.text!;
    expect([first.input.vAlign, first.input.floats]).toEqual(["center", undefined]);
    const plain = levelerLayout({ profile, text: { ...text, levels: [text.levels[0]!, { ...text.levels[1]!, text: "Trample" }] }, hasPt: true, stamp: M15_HOLO_STAMP_KEEP_OUT });
    expect([plain.levels[1]!.text!.input.vAlign, plain.levels[1]!.text!.input.floats]).toEqual(["center", undefined]);
  });

  it("breaks an overflowing stamped last band round the stamp's arch where its lines are drawn — from the top (#859 check, round 3)", () => {
    const long = Array.from({ length: 8 }, () => "Whenever this creature attacks, it deals 6 damage to each creature defending player controls.").join(" ");
    const laid = levelerLayout({
      profile,
      text: { intro: "Level up {1}", levels: [{ from: 1, to: 5, power: "6", toughness: "6", text: "Flying" }, { from: 6, to: null, power: "6", toughness: "6", text: long }] },
      hasPt: true,
      stamp: M15_HOLO_STAMP_KEEP_OUT,
    });
    const band = laid.levels[1]!.text!;
    expect(band.clipped).toBe(true);
    expect(band.input.vAlign).toBe("start");
    expect(band.input.keepOuts).toEqual([M15_HOLO_STAMP_KEEP_OUT]);
    // No line inks the arch's keep-out at either target (a centred layout
    // moved to the top put 1,179 text px there).
    for (const target of ["default", "hd"] as const) expect(inkEntersRect(band, M15_HOLO_STAMP_KEEP_OUT, target), target).toBe(false);
  });
});
