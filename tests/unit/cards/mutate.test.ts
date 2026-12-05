import { describe, expect, it } from "vitest";
import fixture from "../scryfall/fixtures/mutate-printings.json";
import {
  MUTATE_REMINDER,
  mapMutateBox,
  mapMutateParts,
  mergeMutateFill,
  mutateLineOf,
  splitMutateText,
  withMutateCost,
  withMutateReminder,
} from "@/lib/cards/mutate";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — the text grammar (lib/cards/mutate.ts): the first line
// is the band's when it is a mutate line; every other line is the box's; the
// creator's control rewrites the line's cost or reminder and nothing else.
// ---------------------------------------------------------------------------

const PRINTINGS = Object.values((fixture as { printings: Record<string, { name: string; oracle_text?: string }> }).printings);
const CARDS = [...new Map(PRINTINGS.map((p) => [p.name, p.oracle_text ?? ""])).entries()];

describe("every printed mutate card's text (34 cards)", () => {
  it("opens with a mutate line carrying print's reminder", () => {
    expect(CARDS).toHaveLength(34);
    for (const [name, text] of CARDS) {
      const parts = splitMutateText(text);
      expect(parts.mutate, name).not.toBeNull();
      expect(parts.mutate!.reminder, name).toBe(MUTATE_REMINDER);
      expect(parts.band, name).toBe(text.split("\n")[0]);
      expect(parts.box, name).toBe(text.split("\n").slice(1).join("\n"));
    }
  });

  it("splits back into its text byte for byte", () => {
    for (const [name, text] of CARDS) {
      const { band, box } = splitMutateText(text);
      expect(`${band}\n${box}`, name).toBe(text);
      expect(mapMutateParts(text, (part) => part), name).toBe(text);
    }
  });

  it("reads the cost as printed, hybrids and generic included", () => {
    const cost = (name: string) => splitMutateText(CARDS.find(([n]) => n === name)![1]).mutate!.cost;
    expect(cost("Gemrazer")).toBe("{1}{G}{G}");
    expect(cost("Brokkos, Apex of Forever")).toBe("{2}{U/B}{G}{G}");
    expect(cost("Lore Drakkis")).toBe("{U/R}{U/R}");
  });
});

describe("the mutate line", () => {
  it("is the word Mutate (any case) and a cost, a reminder optional", () => {
    expect(mutateLineOf("Mutate {2}{G}")).toEqual({ cost: "{2}{G}", reminder: null });
    expect(mutateLineOf("mutate {X}{G} (my words)")).toEqual({ cost: "{X}{G}", reminder: "(my words)" });
    expect(mutateLineOf("Mutate")).toBeNull();
    expect(mutateLineOf("Mutate 2G")).toBeNull();
    expect(mutateLineOf("Whenever this creature mutates, draw a card.")).toBeNull();
    expect(mutateLineOf("Mutate {2}{G}. Trample")).toBeNull();
  });

  it("a text with no mutate line has an empty band and every line in the box", () => {
    expect(splitMutateText("Flying\nTrample")).toEqual({ band: null, mutate: null, box: "Flying\nTrample" });
    expect(splitMutateText(null)).toEqual({ band: null, mutate: null, box: "" });
    // A mutate line anywhere but first is a box line (print never sets one there).
    expect(splitMutateText("Flying\nMutate {2}{G}").band).toBeNull();
  });
});

describe("the Mutate cost control and the reminder tick change their part only", () => {
  const text = `Mutate {1}{G}{G} ${MUTATE_REMINDER}\r\nReach, trample\r\nWhenever this creature mutates, draw a card.`;

  it("sets the cost, every other character kept (line ends too)", () => {
    expect(withMutateCost(text, "{3}{G}")).toBe(text.replace("{1}{G}{G}", "{3}{G}"));
    expect(withMutateCost(text, "{1}{G}{G}")).toBe(text);
  });

  it("opens a text with a mutate line, reminder on unless asked otherwise", () => {
    expect(withMutateCost("Flying", "{2}{U}")).toBe(`Mutate {2}{U} ${MUTATE_REMINDER}\nFlying`);
    expect(withMutateCost("", "{2}{U}", false)).toBe("Mutate {2}{U}");
    expect(withMutateCost("Flying", "")).toBe("Flying");
  });

  it("an empty cost removes the line and its line end, nothing else", () => {
    expect(withMutateCost(text, " ")).toBe("Reach, trample\r\nWhenever this creature mutates, draw a card.");
    expect(withMutateCost("Mutate {2}{G}", "")).toBe("");
  });

  it("the reminder tick adds print's words or removes the parenthetical", () => {
    const off = withMutateReminder(text, false);
    expect(off).toBe(`Mutate {1}{G}{G}\r\nReach, trample\r\nWhenever this creature mutates, draw a card.`);
    expect(withMutateReminder(off, true)).toBe(text);
    expect(withMutateReminder(text, true)).toBe(text);
    // A reminder of the maker's own is theirs: the tick on keeps it.
    expect(withMutateReminder("Mutate {2} (mine)", true)).toBe("Mutate {2} (mine)");
    expect(withMutateReminder("Flying", false)).toBe("Flying");
  });

  it("parts map one at a time: the band's line, then the box", () => {
    const seen: string[] = [];
    const out = mapMutateParts(text, (part) => {
      seen.push(part);
      return part === "Reach, trample\r\nWhenever this creature mutates, draw a card." ? part.toUpperCase() : part;
    });
    expect(seen).toEqual([text.split("\r\n")[0], "Reach, trample\r\nWhenever this creature mutates, draw a card."]);
    expect(out.startsWith(`Mutate {1}{G}{G} ${MUTATE_REMINDER}\r\nREACH, TRAMPLE`)).toBe(true);
    expect(mapMutateParts("Flying", (part) => `${part}!`)).toBe("Flying!");
  });

  it("a line it adds ends with the text's OWN line end (CRLF kept), as the leveler's and the Class / Case editors' do", () => {
    // A cost picked on a text with no Mutate line, stored with Windows line ends.
    expect(withMutateCost("Reach\r\nTrample", "{2}{G}", false)).toBe("Mutate {2}{G}\r\nReach\r\nTrample");
    expect(withMutateCost("Reach\nTrample", "{2}{G}", false)).toBe("Mutate {2}{G}\nReach\nTrample");
    expect(withMutateCost("Reach", "{2}{G}", false)).toBe("Mutate {2}{G}\nReach");
    // The fill's box under the card's own line, on the card's line end.
    expect(mergeMutateFill(`Mutate {2}{G}\r\nOld`, "Flying\nTrample")).toBe("Mutate {2}{G}\r\nFlying\nTrample");
    expect(mergeMutateFill(`Mutate {2}{G}`, "Flying")).toBe("Mutate {2}{G}\nFlying");
  });

  it("the box alone maps: the Mutate line and its line end kept character for character", () => {
    expect(mapMutateBox(`Mutate {2} (Bob's)\r\nIt's`, (box) => box.toUpperCase())).toBe(`Mutate {2} (Bob's)\r\nIT'S`);
    expect(mapMutateBox("Flying", (box) => `${box}!`)).toBe("Flying!");
  });
});
