import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION,
  V77_LANDSCAPE_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERSION_ROLLOUT,
  isRenderStale,
} from "@/lib/cards/layout-version";
import { LANDSCAPE_COPYRIGHT, getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// Layout v77 (owner 2026-11-30): the pipglyph.com mark on split and battle
// where print sets the legal line — down the left border, turned with the
// card (LANDSCAPE_COPYRIGHT; tests/unit/cards/landscape-legal-line.test.tsx).
// A correction, swept, never a badge: every stored bake on the two carries
// the mark, so the scope is the two templates whole. Renumbered with
// LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION if another bump merges first.
// ---------------------------------------------------------------------------

const V = LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION;

describe("v77 — the mark in the landscape cards' legal-line column", () => {
  it("is shipped, a sweep (a correction, never a badge), verification-neutral", () => {
    expect(V).toBe(77);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    // The mark is PipGlyph's, not the frame's: a tick stays fresh.
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
  });

  it("is scoped to the two templates whose © slot it turned, and nothing else", () => {
    expect([...V77_LANDSCAPE_TEMPLATES].sort()).toEqual(["battle", "split"]);
    for (const t of V77_LANDSCAPE_TEMPLATES) expect(getFrameProfile(t).copyrightSlot, t).toBe(LANDSCAPE_COPYRIGHT);
  });

  it("re-bakes every card on split and battle — art or none, any text — and no card on another template", () => {
    const at = (template: string, card: Record<string, unknown> = {}) =>
      isRenderStale(V - 1, template, undefined, V, { frame_style: { template }, ...card } as never);
    for (const t of V77_LANDSCAPE_TEMPLATES) {
      expect(at(t), t).toBe(true);
      expect(at(t, { card_type: "instant", rules_text: null, art_url: null }), t).toBe(true);
    }
    for (const t of ["m15", "aftermath", "flip", "retro", "m15dfcback"]) expect(at(t, { card_type: "instant", rules_text: "x" }), t).toBe(false);
    // A bake stamped v77 owes nothing.
    expect(isRenderStale(V, "split", undefined, V, { frame_style: { template: "split" } } as never)).toBe(false);
  });
});
