import { describe, expect, it } from "vitest";
import { frameDrawsOwnPicture, frontHasPicture } from "@/lib/cards/card-picture";
import { storedArtMissing, type VisibilityPreflightRow } from "@/lib/cards/visibility-preflight";
import { saveNeedsOf } from "@/lib/creator/save-needs";
import { LEGACY_SECOND_PART_WORDS } from "@/lib/creator/second-part";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.86, decision Q6 — the independent check's finding 2: the dungeon's
// stone floor is its picture (the default), so a floor-only dungeon may be
// public. ONE answer, frontHasPicture (lib/cards/card-picture.ts), read by
// the creator's save needs, the submit's visibility, the form schema, both
// card actions (lib/cards/card-actions-frame-gate.test.ts) and the stored
// pre-flight (bulk publish, a deck's "Make public"). Every other frame's
// rule is the art's alone, as before.
// ---------------------------------------------------------------------------

describe("which frame paints its own picture", () => {
  it("the dungeon's alone", () => {
    expect(FRAME_TEMPLATE_VALUES.filter(frameDrawsOwnPicture)).toEqual(["dungeon"]);
    expect(frontHasPicture(null, "dungeon")).toBe(true);
    expect(frontHasPicture("  ", "m15")).toBe(false);
    expect(frontHasPicture("https://example.com/a.png", "m15")).toBe(true);
    expect(frontHasPicture(null, null)).toBe(false);
  });
});

describe("the creator's save needs", () => {
  const input = {
    title: "The Vault",
    artUrl: "",
    hasBackFace: false,
    backFace: {},
    savesAsDraft: false,
    visibility: "public",
    doubleFaced: false,
    words: LEGACY_SECOND_PART_WORDS,
  };
  it("ask a dungeon on its floor for no artwork, any other card for it", () => {
    expect(saveNeedsOf({ ...input, template: "dungeon" })).toEqual([]);
    expect(saveNeedsOf({ ...input, template: "m15" }).map((need) => need.id)).toEqual(["art"]);
    expect(saveNeedsOf(input).map((need) => need.id)).toEqual(["art"]);
  });
});

describe("the stored pre-flight (bulk publish, a deck's Make public)", () => {
  const row = (template: string, artUrl: string | null): VisibilityPreflightRow =>
    ({ id: "c", owner_id: "u", title: "T", back_face: null, rendered_image_url: null, art_url: artUrl, frame_style: { template } }) as VisibilityPreflightRow;
  it("lets a floor-only dungeon go public, and still holds back an artless card", () => {
    expect(storedArtMissing(row("dungeon", null))).toBeNull();
    expect(storedArtMissing(row("m15", null))).toBe("front");
    expect(storedArtMissing(row("m15", "https://example.com/a.png"))).toBeNull();
  });
});
