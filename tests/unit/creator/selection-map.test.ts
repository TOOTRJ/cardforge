import { describe, expect, it } from "vitest";
import { selectionAfterRewrite } from "@/lib/creator/selection-map";
import { printTypography } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// A field's selection carried across its blur's typography rewrite
// (lib/creator/selection-map.ts): the I button, reached with Tab, wraps the
// words the maker selected — never `**` at the end (the #910 check).
// ---------------------------------------------------------------------------

const pick = (value: string, words: string) => {
  const start = value.indexOf(words);
  if (start < 0) throw new Error(`no "${words}"`);
  return { value, start, end: start + words.length };
};
const after = (value: string, words: string, current: string) => {
  const { start, end } = selectionAfterRewrite(pick(value, words), current);
  return current.slice(start, end);
};

describe("selectionAfterRewrite", () => {
  it("the same value: the same selection", () => {
    expect(selectionAfterRewrite({ value: "Draw a card.", start: 5, end: 11 }, "Draw a card.")).toEqual({ start: 5, end: 11 });
  });

  it("keeps the selected words where quotes curled before, after and around them", () => {
    const typed = `'Tis the "Archivist's" word -- and more`;
    const set = printTypography(typed, "rules");
    expect(set).not.toBe(typed);
    expect(after(typed, "the", set)).toBe("the");
    expect(after(typed, "word", set)).toBe("word");
    expect(after(typed, "more", set)).toBe("more");
    // A selection that held a replaced character holds its replacement.
    expect(after(typed, `"Archivist's"`, set)).toBe("“Archivist’s”");
    expect(after(typed, "Archivist", set)).toBe("Archivist");
  });

  it("a selection whose edge sits on a dash that was set (-- → —) keeps the words beside it", () => {
    const typed = "Pay 2 -- draw a card";
    const set = printTypography(typed, "rules");
    expect(set).toBe("Pay 2 — draw a card");
    expect(after(typed, "draw a card", set)).toBe("draw a card");
    expect(after(typed, "Pay 2", set)).toBe("Pay 2");
  });

  it("a name's apostrophe", () => {
    const typed = "Sisay's Wayfinder";
    const set = printTypography(typed, "name");
    expect(set).toBe("Sisay’s Wayfinder");
    expect(after(typed, "Wayfinder", set)).toBe("Wayfinder");
    expect(after(typed, "Sisay's", set)).toBe("Sisay’s");
  });
});
