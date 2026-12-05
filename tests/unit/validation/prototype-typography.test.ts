import { describe, expect, it } from "vitest";
import { kindFromCard } from "@/lib/creator/card-kinds";
import { withPrintTypographyUpdate } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// TODO 4.7 — the server's print typography on an EDIT of a prototype card
// (withPrintTypographyUpdate, what both card actions run): the text is the
// Prototype editor's two parts — the Prototype line, which the editor writes
// in Scryfall's shape and which is never converted, and the abilities box,
// converted only when the save changed it. A stored card never changes where
// it wasn't edited.
// ---------------------------------------------------------------------------

/** A Prototype line as a maker might have typed it (a spaced hyphen), and a
 *  box with straight quotes and an apostrophe: what a conversion would
 *  rewrite, in both parts. */
const STORED = ["Prototype {1}{W} - 2/2", "Vigilance -- it's a test.", '"Ward"'].join("\n");
const stored = { card_type: "creature", frame_style: { template: "prototype", finish: "regular" }, rules_text: STORED };
const edit = (rules_text: string, from: Record<string, unknown> = stored) =>
  withPrintTypographyUpdate({ rules_text } as never, from as never) as unknown as { rules_text: string };

describe("print typography on a prototype edit (lib/validation/print-typography.ts)", () => {
  it("is the Prototype kind on the Prototype frame", () => {
    expect(kindFromCard("creature", "prototype")).toBe("prototype");
  });

  it("a Prototype-line edit keeps the box byte for byte", () => {
    const sent = STORED.replace("Prototype {1}{W} - 2/2", "Prototype {1}{W}{W} — 3/3");
    expect(edit(sent).rules_text).toBe(sent);
  });

  it("converts the box the save changed — and never the Prototype line", () => {
    const sent = STORED.replace('"Ward"', '"Ward" -- again');
    expect(edit(sent).rules_text).toBe(["Prototype {1}{W} - 2/2", "Vigilance — it’s a test.", "“Ward” — again"].join("\n"));
  });

  it("keeps a stored Windows line end where the save resends it", () => {
    const crlf = STORED.replace(/\n/g, "\r\n");
    const sent = crlf.replace("- 2/2", "- 3/3");
    expect(edit(sent, { ...stored, rules_text: crlf }).rules_text).toBe(sent);
  });

  it("converts the whole text of a card that is not on the Prototype frame, as before", () => {
    const out = edit(STORED, { ...stored, frame_style: { template: "m15artifact" }, rules_text: "Flying" });
    expect(out.rules_text).toContain("Vigilance — it’s a test.");
    expect(out.rules_text).toContain("“Ward”");
  });
});
