import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LITERAL_STAR,
  TEXT_MARKUP_SQL,
  hasTextMarkup,
  literalStars,
  markupMask,
  markupSegments,
  plainRulesText,
  splitTwin,
  stripTextMarkup,
  toggleMarkup,
  twinMarkup,
} from "@/lib/cards/text-markup";
import { flavorSegments, hasFlavorMarkup, stripFlavorMarkup } from "@/lib/cards/flavor-markup";
import { printTypography } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// Italic text's ONE grammar (lib/cards/text-markup.ts): flavour's v71 pair,
// plus — every field but flavour — a letter or digit inside; `{…}` symbols
// read as letters and never as delimiters. The strip helper, the twin rule,
// the creator's toggle and the SQL twin of migration 0219.
// ---------------------------------------------------------------------------

const seg = (line: string) => markupSegments(line).map((s) => `${s.styled ? "I" : "R"}:${s.text}`);

describe("the grammar — a balanced pair on one line, holding a letter or a digit", () => {
  it("reads a pair round words, inside a word, and side by side", () => {
    expect(seg("Flying *and* trample")).toEqual(["R:Flying ", "I:and", "R: trample"]);
    expect(seg("Un*believ*able")).toEqual(["R:Un", "I:believ", "R:able"]);
    expect(seg("*a**b*")).toEqual(["I:a", "I:b"]);
    expect(seg("*1st*")).toEqual(["I:1st"]);
    // A digit is enough.
    expect(seg("*+1/+1*")).toEqual(["I:+1/+1"]);
    expect(seg("*é*")).toEqual(["I:é"]);
  });

  it("prints every other star as typed: no letter or digit, spaced, doubled, alone, split by a line break", () => {
    for (const line of ["*/*", "X * Y", "**", "*", "***", "* spaced *", "*—*", "*½*", "2 * 3 * 4", "*open only", "close only*"]) {
      expect(seg(line), line).toEqual([`R:${line}`]);
      expect(hasTextMarkup(line), line).toBe(false);
    }
    expect(hasTextMarkup("*open\nclose*")).toBe(false);
    expect(stripTextMarkup("*open\nclose*")).toBe("*open\nclose*");
  });

  it("leaves print typography's leading bullet alone: `* ` never opens a span", () => {
    expect(seg("* Draw *two* cards")).toEqual(["R:* Draw ", "I:two", "R: cards"]);
    expect(printTypography("* Draw *two* cards", "rules")).toBe("• Draw *two* cards");
  });

  it("never reads inside a symbol: an owner's `{*CODE}` is no delimiter, and a symbol counts as a letter", () => {
    expect(hasTextMarkup("Pay {*ABC} and {*DEF}")).toBe(false);
    expect(seg("Pay {*ABC} and {*DEF}")).toEqual(["R:Pay {*ABC} and {*DEF}"]);
    expect(seg("*{G}*")).toEqual(["I:{G}"]);
    expect(seg("*Add {G}{G}*.")).toEqual(["I:Add {G}{G}", "R:."]);
    expect(seg("*Pay {*ABC}*")).toEqual(["I:Pay {*ABC}"]);
  });

  it("flavour keeps v71's grammar exactly — no letter rule", () => {
    expect(flavorSegments("*—*")).toEqual([{ text: "—", upright: true }]);
    expect(hasFlavorMarkup("*—*")).toBe(true);
    expect(hasTextMarkup("*—*")).toBe(false);
    expect(stripFlavorMarkup("A *b* c")).toBe("A b c");
    expect(markupSegments("*—*", "flavor")).toEqual([{ text: "—", styled: true }]);
  });

  it("markupMask maps each printed character to its style and its place in the raw line", () => {
    expect(markupMask("a *bc* d")).toEqual({ text: "a bc d", styled: [false, false, true, true, false, false], rawIndex: [0, 1, 3, 4, 6, 7] });
  });
});

describe("LITERAL_STAR — a star printed as typed whatever the grammar says", () => {
  it("is never a delimiter, and every piece hands it back as `*`", () => {
    const literal = literalStars("Flying *haste*");
    expect(literal).toBe(`Flying ${LITERAL_STAR}haste${LITERAL_STAR}`);
    expect(hasTextMarkup(literal)).toBe(false);
    expect(markupSegments(literal)).toEqual([{ text: "Flying *haste*", styled: false }]);
    expect(stripTextMarkup(literal)).toBe("Flying *haste*");
  });

  it("keeps a symbol's own star (it is never a delimiter anyway)", () => {
    expect(literalStars("*Pay {*ABC}*")).toBe(`${LITERAL_STAR}Pay {*ABC}${LITERAL_STAR}`);
    expect(literalStars(null)).toBe(null);
  });
});

describe("stripTextMarkup / plainRulesText — the ONE strip helper", () => {
  it("drops a span's stars and keeps every other character", () => {
    expect(stripTextMarkup("Flying *and* trample\n*/* stays")).toBe("Flying and trample\n*/* stays");
    expect(stripTextMarkup(null)).toBe(null);
    expect(stripTextMarkup("")).toBe("");
  });

  it("keeps the stars of a card migration 0219 flagged (it prints them)", () => {
    expect(plainRulesText("Flying *haste*", { template: "m15" })).toBe("Flying haste");
    expect(plainRulesText("Flying *haste*", { markup: "literal" })).toBe("Flying *haste*");
  });
});

describe("display twins — stored and drawn only while live", () => {
  it("twinMarkup: a span, and the column's words exactly", () => {
    expect(twinMarkup("*Sisay*, Captain", "Sisay, Captain")).toBe("*Sisay*, Captain");
    expect(twinMarkup(" *Sisay* ", "Sisay")).toBe("*Sisay*");
    // Stale: the name changed under it.
    expect(twinMarkup("*Sisay*, Captain", "Sisay, Admiral")).toBe(null);
    // No span: nothing to remember.
    expect(twinMarkup("Sisay", "Sisay")).toBe(null);
    expect(twinMarkup("*/*", "*/*")).toBe(null);
    expect(twinMarkup(null, "Sisay")).toBe(null);
  });

  it("splitTwin: what the Name field writes", () => {
    expect(splitTwin("*Black* Lotus")).toEqual({ plain: "Black Lotus", markup: "*Black* Lotus" });
    expect(splitTwin("Black Lotus")).toEqual({ plain: "Black Lotus", markup: null });
  });
});

describe("toggleMarkup — the I button and Ctrl / ⌘ I", () => {
  const t = (value: string, start: number, end: number) => toggleMarkup(value, start, end);

  it("wraps the selected words, keeping them selected", () => {
    expect(t("Black Lotus", 0, 5)).toEqual({ value: "*Black* Lotus", start: 1, end: 6 });
    expect(t("Black Lotus", 0, 11)).toEqual({ value: "*Black Lotus*", start: 1, end: 12 });
  });

  it("pressed again on the same words, takes the stars off", () => {
    expect(t("*Black* Lotus", 1, 6)).toEqual({ value: "Black Lotus", start: 0, end: 5 });
    // The stars selected with the words: the same.
    expect(t("*Black* Lotus", 0, 7)).toEqual({ value: "Black Lotus", start: 0, end: 5 });
  });

  it("leaves a space caught at either edge outside the stars", () => {
    expect(t(" Black ", 0, 7)).toEqual({ value: " *Black* ", start: 2, end: 7 });
    expect(t("Black Lotus", 0, 6)).toEqual({ value: "*Black* Lotus", start: 1, end: 6 });
  });

  it("gives a selection across lines a pair on each line", () => {
    expect(t("one\ntwo three", 0, 13).value).toBe("*one*\n*two three*");
  });

  it("with nothing selected, inserts ** with the caret between", () => {
    expect(t("Draw a card.", 5, 5)).toEqual({ value: "Draw **a card.", start: 6, end: 6 });
  });

  it("styles a part of a styled run off, and merges runs it joins", () => {
    expect(t("*a b c*", 3, 4).value).toBe("*a* b *c*");
    expect(t("*a b* c", 3, 7).value).toBe("*a b c*");
  });

  it("never cuts a symbol: an edge inside `{…}` takes the whole symbol", () => {
    expect(t("Add {G} now", 5, 6).value).toBe("Add *{G}* now");
  });

  it("flavour reads its own grammar (the Upright button)", () => {
    expect(toggleMarkup("—Heroics", 1, 8, "flavor")).toEqual({ value: "—*Heroics*", start: 2, end: 9 });
  });
});

// ---------------------------------------------------------------------------
// The SQL twin (migration 0219): held to the TS grammar on a corpus. The
// POSIX classes read as the database's UTF-8 locale reads them for these
// samples ([[:alnum:]] ⊇ \p{L} ∪ \p{Nd}; [[:space:]] ≈ \s).
// ---------------------------------------------------------------------------

const MIGRATION = readFileSync(path.join(process.cwd(), "supabase/migrations/0219_italic_text.sql"), "utf8");

/** The migration's predicate, run in JS: every symbol masked to `{x}`, then
 *  the span regex — POSIX classes translated. */
function sqlPredicate(text: string): boolean {
  const toJs = (posix: string) =>
    new RegExp(
      posix.replaceAll("[[:alnum:]]", "[\\p{L}\\p{Nd}]").replaceAll("[:space:]", "\\s").replaceAll("\\n", "\\n"),
      "u",
    );
  const masked = text.replace(new RegExp(TEXT_MARKUP_SQL.symbol, "gu"), "{x}");
  return toJs(TEXT_MARKUP_SQL.span).test(masked);
}

const CORPUS = [
  "Flying *and* trample",
  "Un*believ*able",
  "*/*",
  "X * Y",
  "**",
  "*",
  "*open\nclose*",
  "line one\n*two* here",
  "Pay {*ABC} and {*DEF}",
  "*{G}*",
  "*{.}*",
  "* Draw *two* cards",
  "*é*",
  "*½*",
  "*—*",
  "a*b",
  "*a*b*",
  "*1*",
  "2 * 3 * 4",
  "*Landfall* — draw",
  "(This *is* reminder text.)",
  "",
];

describe("the SQL twin (migration 0219) is the TS grammar", () => {
  it("the migration spells TEXT_MARKUP_SQL's regexes, five times each (every text it reads)", () => {
    const literal = (re: string) => `'${re}'`;
    expect(MIGRATION.split(literal(TEXT_MARKUP_SQL.span)).length - 1).toBe(5);
    expect(MIGRATION.split(literal(TEXT_MARKUP_SQL.symbol)).length - 1).toBe(5);
  });

  it("finds a span exactly where hasTextMarkup does", () => {
    for (const text of CORPUS) expect(sqlPredicate(text), JSON.stringify(text)).toBe(hasTextMarkup(text));
  });

  it("flags only rows without the key, and only rule-0219's texts", () => {
    expect(MIGRATION).toMatch(/where not \(coalesce\(frame_style, '\{\}'::jsonb\) \? 'markup'\)/);
    for (const column of ["rules_text", "printed_types", "back_face ->> 'rules_text'", "back_face ->> 'printed_types'"]) {
      expect(MIGRATION).toContain(`coalesce(${column}, '')`);
    }
    expect(MIGRATION).toContain(`jsonb_path_query(coalesce(face_content, 'null'::jsonb), 'strict $.** ? (@.type() == "string")')`);
    expect(MIGRATION).not.toMatch(/flavor_text, ''\), '\\\{/);
  });
});
