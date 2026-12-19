import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  DUNGEON_PRINT_LAYOUT_VERSION,
  V82_DUNGEON_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v82 (TODO 4.86 PR 4, owner decisions Q11 / Q12): the dungeon on its
// prints — the entry line above the map, one-line short rooms, the walls in
// print's granite and the keyline band across the gaps. A sweep
// template-scoped to `dungeon`, never a badge, and NOT verification-neutral:
// the walls and the room text are the frame's look, so a tone ticked before
// v82 is judged again. Renumbered with DUNGEON_PRINT_LAYOUT_VERSION if
// another bump merges first.
// ---------------------------------------------------------------------------

const V = DUNGEON_PRINT_LAYOUT_VERSION;
const row = (template: string, version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template },
  card_type: template === "dungeon" ? "dungeon" : "creature",
  rules_text: template === "dungeon" ? "Gate — Scry 1. (Leads to: Vault)\nVault — Draw a card." : "Flying",
  face_content: null,
  back_face: null,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
});

describe("v82 — the dungeon on its prints", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and NOT verification-neutral", () => {
    expect(V).toBe(82);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    // A dungeon tone ticked before v82 is judged again; no other frame's.
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["dungeon"]);
  });

  it("is scoped to the dungeon frame alone — the one profile with a map", () => {
    expect([...V82_DUNGEON_TEMPLATES]).toEqual(["dungeon"]);
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).dungeon)).toEqual(["dungeon"]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      expect(isRenderStale(V - 1, t, undefined, V, { frame_style: { template: t } } as never), t).toBe(t === "dungeon");
    }
  });

  it("the auto-rebake's read: every other card stamped under v82 is STAMPED, never re-baked — a dungeon is re-baked", () => {
    for (const t of ["m15", "m15pw", "saga", "m15station", "split", "battle"]) {
      expect(classifyForSweep(row(t)), t).toBe("stamp");
      expect(rebakeVerdictFor(row(t) as never, { kind: "sweep" }), t).toBe("stamp");
    }
    expect(rebakeVerdictFor(row("dungeon") as never, { kind: "sweep" })).toBe("rebake");
    expect(classifyForSweep(row("dungeon", CARD_LAYOUT_VERSION))).toBe("current");
  });
});
