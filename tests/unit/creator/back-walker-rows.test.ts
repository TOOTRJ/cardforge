import { describe, expect, it } from "vitest";
import { parseLoyaltyAbilities } from "@/lib/cards/card-display";
import {
  backWalkerDrawnRows,
  backWalkerRowsOfText,
  composeBackWalkerText,
  nextBackWalkerCost,
  withBackWalkerRow,
} from "@/lib/creator/back-walker-rows";

// ---------------------------------------------------------------------------
// TODO 5.13d, owner Q4: a double-faced card's planeswalker BACK keeps its
// abilities in `back_face.rules_text` — no face_content — and its row editor
// is a VIEW of that text (lib/creator/back-walker-rows.ts). Read without a
// write, a row changed rewrites its own line alone, the renderers' parse is
// the rows' meaning.
// ---------------------------------------------------------------------------

const STORED = "+2: Up to one target creature an opponent controls attacks this turn.\n−2: Hit.\nStatic line.\n\n−8: Win.";

describe("the back walker's rows — a view of its rules text", () => {
  it("reads one row per line with text, as the renderers parse them, each with its own line", () => {
    const rows = backWalkerRowsOfText(STORED);
    expect(rows.map(({ cost, text }) => ({ cost, text }))).toEqual([
      { cost: "+2", text: "Up to one target creature an opponent controls attacks this turn." },
      { cost: "-2", text: "Hit." },
      { cost: "", text: "Static line." },
      { cost: "-8", text: "Win." },
    ]);
    expect(rows.map((row) => row.line)).toEqual(STORED.split("\n").filter((line) => line.trim()));
    // (Windows line ends read as lines.)
    expect(backWalkerRowsOfText("+1: A\r\n-1: B\rStatic.").map((row) => row.text)).toEqual(["A", "B", "Static."]);
    expect(backWalkerRowsOfText("")).toEqual([]);
    expect(backWalkerRowsOfText(null)).toEqual([]);
  });

  it("writes an untouched row back as it stood — a stored −2 keeps its sign — and a changed row from its cost and text", () => {
    const rows = backWalkerRowsOfText(STORED);
    // Nothing changed: every line kept (the blank one is not a row).
    expect(composeBackWalkerText(rows)).toBe(STORED.replace("\n\n", "\n"));
    const edited = withBackWalkerRow(rows, 0, { text: "Draw a card." });
    expect(composeBackWalkerText(edited).split("\n")).toEqual(["+2: Draw a card.", "−2: Hit.", "Static line.", "−8: Win."]);
    const recosted = withBackWalkerRow(rows, 2, { cost: "+1" });
    expect(composeBackWalkerText(recosted).split("\n")[2]).toBe("+1: Static line.");
    const statics = withBackWalkerRow(rows, 1, { cost: "" });
    expect(composeBackWalkerText(statics).split("\n")[1]).toBe("Hit.");
  });

  it("a row with no text writes an empty line — drawn by nothing, as the front saves no empty row", () => {
    const rows = [...backWalkerRowsOfText("+1: Up."), { cost: nextBackWalkerCost([1]), text: "" }];
    const text = composeBackWalkerText(rows);
    expect(text).toBe("+1: Up.\n");
    expect(parseLoyaltyAbilities(text)).toEqual([{ cost: "+1", text: "Up." }]);
    expect(backWalkerDrawnRows(rows)).toEqual([{ cost: "+1", text: "Up." }]);
  });

  it("a row's text is one line: a typed line break is a space", () => {
    const rows = withBackWalkerRow(backWalkerRowsOfText("+1: Up."), 0, { text: "Draw\na card." });
    expect(composeBackWalkerText(rows)).toBe("+1: Draw a card.");
  });

  it("a new row starts as the front's editor starts its rows", () => {
    expect([nextBackWalkerCost([]), nextBackWalkerCost([1]), nextBackWalkerCost([1, 2])]).toEqual(["+1", "-2", ""]);
  });

  it("the rows drawn are the renderers' parse of the text", () => {
    const rows = backWalkerRowsOfText(STORED);
    expect(backWalkerDrawnRows(rows)).toEqual(parseLoyaltyAbilities(STORED));
  });
});
