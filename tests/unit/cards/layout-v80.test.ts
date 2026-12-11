import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  FUTURE_FOLLOWUPS_LAYOUT_VERSION,
  V80_FUTURE_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v80 (#882's check, 2026-12-07): the Future Sight frame's follow-ups
// change the masters of two looks production had TICKED on their stand-ins
// (every colour of `future` and `futureland`, by eye, at v78) — a correction
// of a ticked look, so a bump, "sweep" (the owner signs off the before /
// after), card-scoped: a land painting one colour on `futureland`, a
// colourless card that is no artifact on `future` (the lilac frame). Every
// other card on the two bakes byte-identical — the colourless artifact
// paints `a`, the bytes `c` held. Verification-neutral: the stale ticks are
// lib/cards/future-ticks.ts's (tests/unit/cards/future-ticks.test.ts).
// Renumbered with FUTURE_FOLLOWUPS_LAYOUT_VERSION if another bump merges
// first.
// ---------------------------------------------------------------------------

const V = FUTURE_FOLLOWUPS_LAYOUT_VERSION;
const card = (template: string, colors: string[], cardType = "creature", supertype: string | null = null) => ({
  frame_style: { template },
  color_identity: colors,
  card_type: cardType,
  supertype,
  rules_text: null,
  // The columns a later any-template card scope reads (v81, italic text:
  // the rules areas, the Types words, the display twins) — as a stored row
  // carries them, none holding italic words.
  face_content: null,
  back_face: null,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
});

describe("v80 — the Future Sight frame's follow-ups", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral (its ticks go stale by their own rule)", () => {
    // Above the ticks it corrects (production's, made at v78) — never a
    // literal: a renumber (another PR's bump merged first) is one line.
    expect(V).toBeGreaterThan(78);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    expect([...V80_FUTURE_TEMPLATES]).toEqual(["future", "futureland"]);
  });

  it("is card-scoped: a land painting one colour on `futureland`, a colourless non-artifact on `future` — nothing else", () => {
    const stale = (c: ReturnType<typeof card>) => isRenderStale(V - 1, c.frame_style.template, undefined, V, c as never);
    for (const colour of ["white", "blue", "black", "red", "green"]) expect(stale(card("futureland", [colour], "land")), colour).toBe(true);
    // The plain land (`c`) and its stand-in `m` keep their master.
    expect(stale(card("futureland", ["colorless"], "land"))).toBe(false);
    expect(stale(card("futureland", ["white", "blue"], "land"))).toBe(false);
    expect(stale(card("futureland", ["white", "blue", "black"], "land"))).toBe(false);
    // The lilac frame: a colourless card that is no artifact…
    expect(stale(card("future", ["colorless"], "instant"))).toBe(true);
    expect(stale(card("future", ["colorless"], "creature"))).toBe(true);
    // …never a colourless artifact (`a`, the bytes `c` held), by card type or supertype word.
    expect(stale(card("future", ["colorless"], "artifact"))).toBe(false);
    expect(stale(card("future", ["colorless"], "creature", "Artifact"))).toBe(false);
    // The 2007 spell colours keep their masters.
    for (const colour of ["white", "blue", "black", "red", "green"]) expect(stale(card("future", [colour])), colour).toBe(false);
    expect(stale(card("future", ["white", "blue"]))).toBe(false);
    // A row that doesn't carry what the scope reads is affected.
    expect(isRenderStale(V - 1, "futureland", undefined, V, { frame_style: { template: "futureland" } } as never)).toBe(true);
    // No other template moves.
    for (const t of FRAME_TEMPLATE_VALUES.filter((t) => t !== "future" && t !== "futureland")) {
      expect(isRenderStale(V - 1, t, undefined, V, card(t, ["colorless"], "instant") as never), t).toBe(false);
    }
  });

  it("the auto-rebake's read: a stored green land on `futureland` re-bakes, the plain land and the 2007 spells are stamped", () => {
    const row = (c: ReturnType<typeof card>) => ({ ...c, layout_version: V - 1, rendered_image_url: "https://x/y.png" });
    expect(classifyForSweep(row(card("futureland", ["green"], "land")))).toBe("rebake");
    expect(classifyForSweep(row(card("future", ["colorless"], "instant")))).toBe("rebake");
    expect(classifyForSweep(row(card("futureland", ["colorless"], "land")))).toBe("stamp");
    expect(classifyForSweep(row(card("future", ["red"])))).toBe("stamp");
    expect(classifyForSweep(row(card("future", ["colorless"], "artifact")))).toBe("stamp");
  });
});
