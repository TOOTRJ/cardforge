import { describe, expect, it } from "vitest";
import { mapLevelerParts } from "@/lib/cards/leveler";
import { kindFromCard } from "@/lib/creator/card-kinds";
import { withPrintTypographyUpdate } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// TODO 4.5e — the server's print typography on an EDIT of a leveler card
// (withPrintTypographyUpdate, what both card actions run): the text is the
// level editor's boxes — the top band and each level's abilities — between
// its level and P/T lines, and only a box whose text the save changed is
// converted. A stored card never changes where it wasn't edited (#859
// check, round 3: a P/T-only edit re-set every band's quotes and dashes).
// ---------------------------------------------------------------------------

/** Straight quotes, a double hyphen, an apostrophe: what a conversion
 *  would rewrite, in every band. */
const STORED = [
  "Level up {2} -- it's a test. (Put a level counter on this.)",
  "LEVEL 1-4",
  "5/5",
  'First strike, "ward"',
  "LEVEL 5+",
  "6/6",
  "This creature can't be blocked.",
].join("\n");
const stored = { card_type: "creature", frame_style: { template: "m15leveler", finish: "regular" }, rules_text: STORED };
const edit = (rules_text: string, from: Record<string, unknown> = stored) =>
  withPrintTypographyUpdate({ rules_text } as never, from as never) as unknown as { rules_text: string };

describe("print typography on a leveler edit (lib/validation/print-typography.ts)", () => {
  it("is the leveler kind on the leveler frame", () => {
    expect(kindFromCard("creature", "m15leveler")).toBe("leveler");
  });

  it("a P/T-only edit keeps every other line byte for byte", () => {
    const sent = STORED.replace("5/5", "6/6");
    expect(edit(sent).rules_text).toBe(sent);
  });

  it("a range-only edit keeps every other line byte for byte", () => {
    const sent = STORED.replace("LEVEL 1-4", "LEVEL 1-3").replace("LEVEL 5+", "LEVEL 4+");
    expect(edit(sent).rules_text).toBe(sent);
  });

  it("converts the one band the save changed, and only it", () => {
    const sent = STORED.replace("This creature can't be blocked.", "This creature can't be blocked -- ever.");
    expect(edit(sent).rules_text).toBe(STORED.replace("This creature can't be blocked.", "This creature can’t be blocked — ever."));
  });

  it("keeps a stored Windows line end where the save resends it", () => {
    const crlf = STORED.replace(/\n/g, "\r\n");
    const sent = crlf.replace("5/5", "6/6");
    expect(edit(sent, { ...stored, rules_text: crlf }).rules_text).toBe(sent);
  });

  it("converts the whole text of a card that is not on the leveler frame, as before", () => {
    const created = withPrintTypographyUpdate({ rules_text: STORED } as never, { card_type: "creature", frame_style: { template: "m15" }, rules_text: "Flying" } as never) as unknown as { rules_text: string };
    expect(created.rules_text).toContain("it’s");
    expect(created.rules_text).toContain("“ward”");
  });
});

describe("mapLevelerParts (lib/cards/leveler.ts)", () => {
  it("hands each editor box's text to the mapper, and keeps the level and P/T lines", () => {
    const seen: string[] = [];
    const out = mapLevelerParts(STORED, (part) => {
      seen.push(part);
      return part.toUpperCase();
    });
    expect(seen).toEqual([
      "Level up {2} -- it's a test. (Put a level counter on this.)",
      'First strike, "ward"',
      "This creature can't be blocked.",
    ]);
    expect(out.split("\n")).toEqual([
      "LEVEL UP {2} -- IT'S A TEST. (PUT A LEVEL COUNTER ON THIS.)",
      "LEVEL 1-4",
      "5/5",
      'FIRST STRIKE, "WARD"',
      "LEVEL 5+",
      "6/6",
      "THIS CREATURE CAN'T BE BLOCKED.",
    ]);
  });

  it("is the very same text when the mapper changes nothing", () => {
    const text = "level up {1}  \r\nLevel 1–4\r\n2/2\r\n\r\nlevel 5+\r\n5/5\r\nFirst strike";
    expect(mapLevelerParts(text, (part) => part)).toBe(text);
  });
});
