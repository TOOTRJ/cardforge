import { describe, expect, it, vi } from "vitest";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 5.13a, owner Q5 — the back gate's ONE exception to "the stored body
// wins": a back body with two heights (WALKER_ROW_TWINS) follows the back's
// printed rows on every save. No walker body has a twin yet, so the real
// table can't reach the gate: here a STAND-IN pair of real back bodies
// (the ▼ back as the "regular" height, the 2016–22 back as its "tall" twin)
// plays the twins, to hold the gate's mechanics before 5.13f gives the
// walker backs their tall twins.
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/walker-row-twins", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/cards/walker-row-twins")>();
  const TWINS: Partial<Record<FrameTemplate, FrameTemplate>> = { m15dfcback: "m15dfcbackleft" };
  const twinsOf = (template: string | null | undefined) => {
    for (const [regular, tall] of Object.entries(TWINS) as [FrameTemplate, FrameTemplate][]) {
      if (template === regular || template === tall) return { regular, tall };
    }
    return null;
  };
  return {
    ...real,
    WALKER_ROW_TWINS: TWINS,
    walkerRowTwinsOf: twinsOf,
    walkerRowTwinBase: (template: FrameTemplate) => twinsOf(template)?.regular ?? template,
    walkerRowsTwinFor: (template: FrameTemplate, rows: number) => {
      const twins = twinsOf(template);
      return twins ? (rows >= real.TALL_WALKER_MIN_ROWS ? twins.tall : twins.regular) : template;
    },
  };
});

import { DFC_BACK_BODY_MISMATCH, DFC_BACK_BODY_SET, DFC_BACK_COLOR_SET, resolveDfcBackFace } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

const FOUR_ROWS = "+1: Up.\n−2: Hit.\n−3: Hit harder.\n−8: Win.";
const THREE_ROWS = "+1: Up.\n−2: Hit.\n−8: Win.";
const BACK = { title: "Back", card_type: "creature", power: "3", toughness: "3" };
const REGULAR = "m15dfcback";
const TALL = "m15dfcbackleft";
const BOTH = new Set([frameComboKey(REGULAR, "g"), frameComboKey(TALL, "g"), frameComboKey("m15dfcfront", "g")]);
const REGULAR_ONLY = new Set([frameComboKey(REGULAR, "g"), frameComboKey("m15dfcfront", "g")]);

const create = (rules: string, verifiedKeys: ReadonlySet<string>, extra: Record<string, unknown> = {}, skipVerification = false) =>
  resolveDfcBackFace({
    frontTemplate: "m15dfcfront",
    back: { ...BACK, rules_text: rules, ...extra },
    family: "arrows",
    frontColorIdentity: ["green"],
    verifiedKeys,
    skipVerification,
  });

const update = (stored: string, rules: string, verifiedKeys: ReadonlySet<string>, extra: Record<string, unknown> = {}) =>
  resolveDfcBackFace({
    frontTemplate: "m15dfcfront",
    back: { ...BACK, rules_text: rules, ...extra },
    family: "arrows",
    frontColorIdentity: ["green"],
    verifiedKeys,
    stored: { back: { ...BACK, frame_style: { template: stored }, color_identity: ["green"] }, familyChanged: false },
  });

const bodyOf = (result: ReturnType<typeof resolveDfcBackFace>) => (result.ok ? result.back?.frame_style?.template : result);

describe("a back body with two heights follows its rows (owner Q5)", () => {
  it("a new card: the rows pick the height — the tall twin only where it is published in the back's colour (or under an admin's preview)", () => {
    expect(bodyOf(create(THREE_ROWS, BOTH))).toBe(REGULAR);
    expect(bodyOf(create(FOUR_ROWS, BOTH))).toBe(TALL);
    expect(bodyOf(create(FOUR_ROWS, REGULAR_ONLY))).toBe(REGULAR);
    expect(bodyOf(create(FOUR_ROWS, new Set(), {}, true))).toBe(TALL);
  });

  it("a new card that names either height is the same body (the rows decide); any other body is still refused", () => {
    expect(bodyOf(create(THREE_ROWS, BOTH, { frame_style: { template: TALL } }))).toBe(REGULAR);
    expect(bodyOf(create(FOUR_ROWS, BOTH, { frame_style: { template: REGULAR } }))).toBe(TALL);
    expect(create(THREE_ROWS, BOTH, { frame_style: { template: "m15dfclandback" } })).toEqual({
      ok: false,
      field: "back_face.frame_style",
      message: DFC_BACK_BODY_MISMATCH,
    });
  });

  it("an edit: the STORED body moves to the height its rows pick (the one exception to the stored body), never onto an unpublished twin", () => {
    expect(bodyOf(update(REGULAR, FOUR_ROWS, BOTH))).toBe(TALL);
    expect(bodyOf(update(TALL, THREE_ROWS, BOTH))).toBe(REGULAR);
    expect(bodyOf(update(TALL, FOUR_ROWS, BOTH))).toBe(TALL);
    expect(bodyOf(update(REGULAR, THREE_ROWS, BOTH))).toBe(REGULAR);
    // The twin unpublished in the colour: the body stays — never a refusal.
    expect(bodyOf(update(REGULAR, FOUR_ROWS, REGULAR_ONLY))).toBe(REGULAR);
  });

  it("an edit's other locks hold: the colour stays locked, and a type change onto another BODY is refused — a change between twins is none", () => {
    expect(update(REGULAR, FOUR_ROWS, BOTH, { color_identity: ["red"] })).toEqual({
      ok: false,
      field: "back_face.color_identity",
      message: DFC_BACK_COLOR_SET,
    });
    // creature → artifact derives the same body (its regular height): kept,
    // on the height the rows pick.
    expect(bodyOf(update(TALL, THREE_ROWS, BOTH, { card_type: "artifact" }))).toBe(REGULAR);
    // creature → land derives the land back: refused, as before.
    expect(update(TALL, THREE_ROWS, BOTH, { card_type: "land" })).toEqual({
      ok: false,
      field: "back_face.card_type",
      message: DFC_BACK_BODY_SET,
    });
  });
});
