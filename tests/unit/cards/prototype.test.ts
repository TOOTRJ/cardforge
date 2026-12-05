import { describe, expect, it } from "vitest";
import fixture from "../scryfall/fixtures/prototype-printings.json";
import {
  PROTOTYPE,
  PROTOTYPE_REMINDER,
  isPrototypeShaped,
  mapPrototypeParts,
  parsePrototypeText,
  prototypeBandColors,
  prototypeBandText,
  prototypeCostBoxFor,
  prototypeLineOf,
  serializePrototypeLine,
} from "@/lib/cards/prototype";
import { prototypeCostWidthPx, prototypeLayout } from "@/lib/cards/prototype-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { RULES_SIZE_PX } from "@/lib/cards/typography";
import type { ScryfallCard } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// TODO 4.7 — the Prototype frame's text (lib/cards/prototype.ts): the ONE
// rules text in Scryfall's shape, its first "Prototype {cost} — P/T (…)"
// line the band's, every other line the box's.
// ---------------------------------------------------------------------------

const PRINTINGS = Object.values((fixture as { printings: Record<string, ScryfallCard> }).printings);
/** A laid-out box's line count. */
const lineCount = (layout: { blocks: readonly unknown[] }) =>
  (layout.blocks as readonly { lines?: readonly unknown[] }[]).reduce((n, block) => n + (block.lines?.length ?? 0), 0);

describe("the Prototype line", () => {
  it("reads every printed oracle text: its cost, its P/T, print's reminder (the two Alchemy cards print none)", () => {
    for (const card of PRINTINGS) {
      const { prototype, rest } = parsePrototypeText(card.oracle_text);
      expect(prototype, card.name).not.toBeNull();
      const first = (card.oracle_text ?? "").split("\n")[0]!;
      expect(first.startsWith(`Prototype ${prototype!.cost} — ${prototype!.power}/${prototype!.toughness}`), card.name).toBe(true);
      expect(prototype!.reminder === PROTOTYPE_REMINDER || (prototype!.reminder === "" && card.set === "ybro"), card.name).toBe(true);
      expect(rest, card.name).toBe((card.oracle_text ?? "").split("\n").slice(1).join("\n"));
      // …and writes it back byte for byte.
      expect(serializePrototypeLine(prototype!), card.name).toBe(first);
    }
  });

  it("is the FIRST such line, any case, a hyphen / en / em dash; a sentence that mentions prototype is no line", () => {
    expect(prototypeLineOf("prototype {2}{R} - 3/2")).toMatchObject({ cost: "{2}{R}", power: "3", toughness: "2", reminder: "" });
    expect(prototypeLineOf("Prototype {X}{U} – X/*")).toMatchObject({ cost: "{X}{U}", power: "X", toughness: "*" });
    expect(prototypeLineOf("Prototype — 2/2")).toBeNull();
    expect(prototypeLineOf("Prototype {1}{W} — 2/2 and more")).toBeNull();
    expect(prototypeLineOf("When this creature enters, if it was prototyped, draw a card.")).toBeNull();
    const text = "Flying\nPrototype {1}{W} — 2/2\nPrototype {3}{B} — 4/4";
    const parsed = parsePrototypeText(text);
    expect(parsed.prototype?.cost).toBe("{1}{W}");
    expect(parsed.rest).toBe("Flying\nPrototype {3}{B} — 4/4");
    expect(isPrototypeShaped("Flying")).toBe(false);
  });

  it("the band prints the word and the reminder; the box every other line", () => {
    const line = prototypeLineOf(`Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}`)!;
    expect(prototypeBandText(line)).toBe(`Prototype ${PROTOTYPE_REMINDER}`);
    expect(prototypeBandText({ ...line, reminder: "" })).toBe("Prototype");
  });
});

describe("mapPrototypeParts — the server's typography reads the box alone", () => {
  it("never touches the Prototype line, its line end or its place; an unchanged box keeps its bytes", () => {
    const text = `Prototype {1}{W} - 2/2 ${PROTOTYPE_REMINDER}\r\nVigilance\r\n"Don't" stop.`;
    expect(mapPrototypeParts(text, (part) => part)).toBe(text);
    const out = mapPrototypeParts(text, (part) => part.replace(/"/g, "“"));
    expect(out.startsWith(`Prototype {1}{W} - 2/2 ${PROTOTYPE_REMINDER}\r\n`)).toBe(true);
    expect(out.endsWith("“Don't“ stop.")).toBe(true);
    // A text with no line is the box's whole.
    expect(mapPrototypeParts("Flying", (part) => part.toUpperCase())).toBe("FLYING");
    // A line in the middle keeps its place.
    expect(mapPrototypeParts("a\nPrototype {G} — 1/1\nb", (part) => part.toUpperCase())).toBe("A\nPrototype {G} — 1/1\nB");
  });
});

describe("the band's colour (owner decisions 3 / 8)", () => {
  it("is the prototype cost's: one colour, gold for two or more, none for generic mana", () => {
    expect(prototypeBandColors("{1}{W}")).toEqual(["white"]);
    expect(prototypeBandColors("{3}{U}{U}")).toEqual(["blue"]);
    expect(prototypeBandColors("{1}{W}{U}")).toEqual(["multicolor"]);
    expect(prototypeBandColors("{2}{W/U}")).toEqual(["multicolor"]);
    expect(prototypeBandColors("{2/B}{B/P}")).toEqual(["black"]);
    expect(prototypeBandColors("{3}")).toEqual([]);
    expect(prototypeBandColors(null)).toEqual([]);
  });

  it("is Scryfall's colour identity on every printing", () => {
    const word: Record<string, string> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
    for (const card of PRINTINGS) {
      const colors = prototypeBandColors(parsePrototypeText(card.oracle_text).prototype!.cost);
      expect(colors, card.name).toEqual((card.color_identity ?? []).map((c) => word[c]));
    }
  });
});

describe("the cost box (owner decision 7)", () => {
  const profile = getFrameProfile("prototype");
  it("print's short box for one or two symbols, its long box for three, the run-on boxes for four and five", () => {
    const boxOf = (cost: string) => prototypeCostBoxFor(prototypeCostWidthPx(cost, profile)).symbols;
    expect(boxOf("{W}")).toBe(2);
    expect(boxOf("{1}{W}")).toBe(2);
    expect(boxOf("{1}{W}{W}")).toBe(3);
    expect(boxOf("{4}{U}{U}")).toBe(3);
    expect(boxOf("{1}{R}{R}{R}")).toBe(4);
    expect(boxOf("{1}{G}{G}{G}{G}")).toBe(5);
    expect(boxOf("{G}{G}{G}{G}{G}{G}")).toBe(5);
    // Each printing's box is print's: the two-symbol costs short, the three long.
    for (const card of PRINTINGS) {
      const cost = parsePrototypeText(card.oracle_text).prototype!.cost;
      const symbols = cost.match(/\{/g)!.length;
      expect(boxOf(cost), card.name).toBe(symbols <= 2 ? 2 : 3);
    }
  });

  it("the drawn width is the band's discs and its OWN gap, whole px at 750 (#863 round 3)", () => {
    const { discPx, gapPx, cyPx } = PROTOTYPE.cost;
    // Even at HD: every disc edge a whole pixel in the 750 px bake.
    for (const px of [discPx, gapPx, cyPx - discPx / 2]) expect(px % 2, String(px)).toBe(0);
    expect(prototypeCostWidthPx("{1}{G}{G}{G}{G}", profile)).toBe(5 * discPx + 4 * gapPx);
    expect(prototypeCostWidthPx("{1}{W}{W}", profile)).toBe(3 * discPx + 2 * gapPx);
    // A large pip is wider than a plain disc; the gap stays the band's.
    expect(prototypeCostWidthPx("{W/U}{W/U}", profile)).toBeGreaterThan(2 * discPx + gapPx);
  });

  it("each box's left edge is 68 px further left a symbol, the discs inside it", () => {
    const lefts = PROTOTYPE.costBoxes.map((b) => b.x0);
    expect(lefts).toEqual([1216, 1148, 1080, 1012]);
    for (const box of PROTOTYPE.costBoxes) {
      const discs = PROTOTYPE.cost.discPx * box.symbols + PROTOTYPE.cost.gapPx * (box.symbols - 1);
      expect(PROTOTYPE.cost.rightPx - discs - box.x0, String(box.symbols)).toBeGreaterThan(20);
    }
  });
});

describe("the band's layout", () => {
  const profile = getFrameProfile("prototype");
  it("is print's 62 px, the band's and the box's ceiling alike (owner decision 13)", () => {
    expect(PROTOTYPE.ceilingPx).toBe(RULES_SIZE_PX.prototype);
  });
  it("sets print's three lines at 62 px for every printing with the reminder", () => {
    for (const card of PRINTINGS.filter((c) => c.set !== "ybro")) {
      const band = prototypeLayout({ profile, rulesText: card.oracle_text }).band!;
      expect(band.sizePx, card.name).toBe(62);
      expect(band.clipped, card.name).toBe(false);
      expect(lineCount(band), card.name).toBe(3);
    }
  });

  it("a four-symbol box is a float of the band's first line: it breaks short of it", () => {
    const short = prototypeLayout({ profile, rulesText: `Prototype {1}{R}{R} — 3/3 ${PROTOTYPE_REMINDER}` }).band!;
    const long = prototypeLayout({ profile, rulesText: `Prototype {1}{R}{R}{R} — 3/3 ${PROTOTYPE_REMINDER}` }).band!;
    // (The first line holds fewer words: "with" goes to the next line.)
    const firstLineItems = (layout: typeof short) => (layout.blocks[0] as { lines: { runs: unknown[][] }[] }).lines[0]!.runs.length;
    expect(firstLineItems(long)).toBeLessThan(firstLineItems(short));
    // …and five symbols reach further: the band steps down a rung.
    const five = prototypeLayout({ profile, rulesText: `Prototype {1}{R}{R}{R}{R} — 3/3 ${PROTOTYPE_REMINDER}` }).band!;
    expect(five.sizePx).toBeLessThan(short.sizePx);
    expect(long.input.floats?.length).toBe(1);
    expect(short.input.floats).toBeUndefined();
  });

  it("draws nothing on the band of a text with no Prototype line", () => {
    const layout = prototypeLayout({ profile, rulesText: "Flying" });
    expect(layout.line).toBeNull();
    expect(layout.band).toBeNull();
    expect(layout.rest).toBe("Flying");
  });
});

describe("mapPrototypeParts with Windows line ends (#863 round 2, fix 5)", () => {
  it("hands a part over with plain \\n between its lines and gives each line its own end back — never \\r\\r\\n", () => {
    const text = "Flying -- a\r\nPrototype {1}{W} - 2/2\r\nHaste -- b\r\nWard {2}";
    const seen: string[] = [];
    const out = mapPrototypeParts(text, (part) => {
      seen.push(part);
      return part.replace(/--/g, "—");
    });
    expect(seen).toEqual(["Flying -- a", "Haste -- b\nWard {2}"]);
    expect(out).toBe("Flying — a\r\nPrototype {1}{W} - 2/2\r\nHaste — b\r\nWard {2}");
    expect(out).not.toContain("\r\r");
  });
});
