import { describe, expect, it } from "vitest";
import { PROTOTYPE, PROTOTYPE_COST_MAX_WIDTH_PX, PROTOTYPE_REMINDER, prototypeCostFitsBox } from "@/lib/cards/prototype";
import { symbolStyleOf } from "@/lib/cards/symbol-style";
import { getFrameProfile } from "@/lib/cards/template-layout";
import {
  PROTOTYPE_COST_ANCHOR,
  applyPrototypeEdit,
  extraPrototypeLines,
  prototypeBlocked,
  prototypeColorNote,
  prototypeColorsOfText,
  prototypeRowsOfText,
  prototypeValuesComplete,
  PROTOTYPE_POWER_ANCHOR,
  PROTOTYPE_POWER_INVALID,
  prototypeCostFits,
} from "@/lib/creator/prototype-rows";

// ---------------------------------------------------------------------------
// TODO 4.7 — the Prototype editor is a VIEW of the one rules text: the row
// rewrites the Prototype line alone, the box every other line alone; a part
// the maker didn't touch keeps its characters, its line end and its place.
// ---------------------------------------------------------------------------

const LINE = `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}`;
const STORED = `${LINE}\r\nVigilance\r\n{1}, {T}: Put a +1/+1 counter on target Assembly-Worker you control.`;
const values = (over: Partial<{ cost: string; power: string; toughness: string; reminder: boolean }> = {}) => ({
  cost: "{1}{W}",
  power: "2",
  toughness: "2",
  reminder: true,
  ...over,
});

describe("reading the text", () => {
  it("the row is the line's values, the box every other line", () => {
    const rows = prototypeRowsOfText(STORED);
    expect(rows.line).toMatchObject({ cost: "{1}{W}", power: "2", toughness: "2", reminder: PROTOTYPE_REMINDER });
    expect(rows.rest).toBe("Vigilance\n{1}, {T}: Put a +1/+1 counter on target Assembly-Worker you control.");
    expect(prototypeRowsOfText("Flying")).toEqual({ line: null, rest: "Flying" });
    expect(prototypeRowsOfText("")).toEqual({ line: null, rest: "" });
  });
});

describe("the row rewrites the Prototype line alone", () => {
  it("keeps every other line, line end and character byte for byte", () => {
    const next = applyPrototypeEdit(STORED, { part: "line", values: values({ cost: "{1}{W}{W}" }) });
    expect(next).toBe(STORED.replace("{1}{W} —", "{1}{W}{W} —"));
    // The same values: the very same text.
    expect(applyPrototypeEdit(STORED, { part: "line", values: values() })).toBe(STORED);
  });

  it("writes Scryfall's shape: the em dash, print's reminder (or none)", () => {
    const typed = "Prototype {1}{W} - 2/2\nVigilance";
    expect(applyPrototypeEdit(typed, { part: "line", values: values({ power: "3" }) })).toBe(`Prototype {1}{W} — 3/2 ${PROTOTYPE_REMINDER}\nVigilance`);
    expect(applyPrototypeEdit(STORED, { part: "line", values: values({ reminder: false }) })).toBe(STORED.replace(` ${PROTOTYPE_REMINDER}`, ""));
  });

  it("a text with no line gets it FIRST; incomplete values write nothing", () => {
    expect(applyPrototypeEdit("Flying", { part: "line", values: values() })).toBe(`${LINE}\nFlying`);
    expect(applyPrototypeEdit("", { part: "line", values: values() })).toBe(LINE);
    for (const half of [values({ cost: "" }), values({ power: "" }), values({ toughness: " " }), values({ cost: "1W" })]) {
      expect(prototypeValuesComplete(half)).toBe(false);
      expect(applyPrototypeEdit(STORED, { part: "line", values: half })).toBe(STORED);
    }
  });
});

describe("the box rewrites every other line", () => {
  it("keeps the line's characters and its own line end", () => {
    const next = applyPrototypeEdit(STORED, { part: "rest", text: "Vigilance\nFlying" });
    expect(next).toBe(`${LINE}\r\nVigilance\nFlying`);
    // An untouched box: the very same text.
    expect(applyPrototypeEdit(STORED, { part: "rest", text: prototypeRowsOfText(STORED).rest })).toBe(STORED);
  });

  it("keeps the line's place when it stands after other lines; emptied, the line alone", () => {
    const middle = "Flying\nPrototype {G} — 1/1\nTrample";
    expect(applyPrototypeEdit(middle, { part: "rest", text: "Flying, vigilance\nTrample" })).toBe("Flying, vigilance\nPrototype {G} — 1/1\nTrample");
    expect(applyPrototypeEdit(STORED, { part: "rest", text: "" })).toBe(LINE);
  });

  it("a text with no line is the box's whole", () => {
    expect(applyPrototypeEdit("Flying", { part: "rest", text: "Haste" })).toBe("Haste");
  });
});

describe("a save on the frame", () => {
  it("is asked for the prototype when the text has no Prototype line — the row's cost takes the focus", () => {
    expect(prototypeBlocked("Flying")).toEqual({ field: PROTOTYPE_COST_ANCHOR, message: expect.stringContaining("mana cost and power / toughness") });
    expect(prototypeBlocked(STORED)).toBeNull();
  });
});

describe("the colour (owner decisions 3 / 4)", () => {
  it("follows the prototype cost; an edit says when the cost names another colour", () => {
    expect(prototypeColorsOfText(STORED)).toEqual(["white"]);
    expect(prototypeColorsOfText("Prototype {1}{W}{U} — 2/2")).toEqual(["multicolor"]);
    expect(prototypeColorNote(STORED, ["white"])).toBeNull();
    expect(prototypeColorNote(STORED, ["blue"])).toMatch(/white.*band stays blue/);
    expect(prototypeColorNote("Prototype {3} — 2/2", ["blue"])).toBeNull();
  });

  it("names a second Prototype line, which stays in the box as typed", () => {
    expect(extraPrototypeLines(`${LINE}\nPrototype {B} — 1/1`)).toEqual(["Prototype {B} — 1/1"]);
    expect(extraPrototypeLines(STORED)).toEqual([]);
  });
});

describe("the row's values and the cost's width (#863 round 3)", () => {
  it("a power or toughness the line can't hold is no line — a P/T is digits, X, *, + and −", () => {
    const row = (power: string, toughness = "2") => ({ cost: "{1}{W}", power, toughness, reminder: false });
    expect(prototypeValuesComplete(row("2"))).toBe(true);
    expect(prototypeValuesComplete(row("x"))).toBe(true);
    expect(prototypeValuesComplete(row("*"))).toBe(true);
    expect(prototypeValuesComplete(row("1+*"))).toBe(true);
    expect(prototypeValuesComplete(row("A"))).toBe(false);
    expect(prototypeValuesComplete(row("2", "two"))).toBe(false);
    expect(prototypeBlocked("Prototype {1}{W} — 2/2", row("A"))).toEqual({ field: PROTOTYPE_POWER_ANCHOR, message: PROTOTYPE_POWER_INVALID });
  });

  it("the cost may be as wide as the longest box holds — its first disc on the box's fill (#863 round 4)", () => {
    // Five symbols with one or two large pips start on the fill (1040 and
    // 1028 px, the fill from 1021 — gold's 1023 — and the shadow's 5 px).
    expect(prototypeCostFits("{W/P}{1}{R}{R}{R}")).toBe(true);
    expect(prototypeCostFits("{1}{R}{R}{R}{R/P}")).toBe(true);
    expect(prototypeCostFits("{W/P}{W/P}{1}{R}{R}")).toBe(true);
    expect(prototypeCostFits("{R/G}{1}{R}{R/G}{R}")).toBe(true);
    expect(prototypeCostFits("{2/W}{2/W}{W}{W}{W}")).toBe(true);
    // Three large among five start 1016 px: on the box's border.
    expect(prototypeCostFits("{W/P}{W/P}{W/P}{1}{R}")).toBe(false);
    expect(prototypeCostFits("{R/G}{R/G}{R/G}{R}{R}")).toBe(false);
    expect(prototypeCostFits("{W/U}{W/U}{W/U}{W/U}{W}")).toBe(false);
    // The boundary is the width, never a count.
    const max = PROTOTYPE_COST_MAX_WIDTH_PX;
    expect(max).toBe(PROTOTYPE.cost.rightPx - PROTOTYPE.costFillInnerPx - PROTOTYPE.costFillAirPx);
    expect(prototypeCostFitsBox(max)).toBe(true);
    expect(prototypeCostFitsBox(max + 1)).toBe(false);
    // The shadow's air covers a large pip's shadow to the left.
    const style = symbolStyleOf(getFrameProfile("prototype"));
    expect(PROTOTYPE.costFillAirPx).toBeGreaterThanOrEqual(Math.ceil(style.discShadow!.left * PROTOTYPE.cost.discPx * style.largePipScale));
  });

  it("the cost may be as wide as the longest box: five plain symbols, four large ones — never five large", () => {
    expect(prototypeCostFits("{1}{W}{W}{W}{W}")).toBe(true);
    expect(prototypeCostFits("{1}{W}{W}{W}{W}{W}")).toBe(false);
    expect(prototypeCostFits("{W/U}{W/U}{W/U}{W/U}")).toBe(true);
    expect(prototypeCostFits("{W/U}{W/U}{W/U}{W/U}{W/U}")).toBe(false);
    expect(prototypeCostFits("{W/P}{W/P}{W/P}{W/P}{W/P}")).toBe(false);
    expect(prototypeBlocked("Prototype {W/U}{W/U}{W/U}{W/U}{W/U} — 2/2")?.field).toBe(PROTOTYPE_COST_ANCHOR);
  });
});
