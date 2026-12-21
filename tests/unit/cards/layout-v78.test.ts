import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION,
  V78_MH2_SKETCH_WALKER_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { frameGateError } from "@/lib/cards/frame-availability";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v78 (owner 2026-12-05, the #866 answers): the MH2 sketch walker's
// own WHITE loyalty badges (loyaltyRows.badgeSet; TODO 4.5b b3). A sweep
// template-scoped to `mh2sketchpw` that re-bakes NOTHING: no card is saved
// on the frame when it merges — its colours are ticked only after (the
// owner's hold), and the save's verification gate refuses a card on an
// unticked frame. What the auto-rebake does with it is pinned below: the
// cards it reads (every public / unlisted card stamped under v78) are
// STAMPED, never re-baked, unless they are on the sketch walker.
// Renumbered with MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION if another bump
// merges first.
// ---------------------------------------------------------------------------

const V = MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const row = (template: string, version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template },
  card_type: "planeswalker",
  rules_text: "+1: Draw a card.",
  // The columns a later any-template card scope reads (v81, italic text:
  // the rules areas, the Types words, the display twins) — as a stored row
  // carries them, none holding italic words.
  face_content: null,
  back_face: null,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
});

describe("v78 — the MH2 sketch walker's own white loyalty badges", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and NOT verification-neutral (the badges are the frame's look)", () => {
    expect(V).toBe(78);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["mh2sketchpw"]);
  });

  it("is scoped to the sketch walker alone — the one profile with a badge set", () => {
    expect([...V78_MH2_SKETCH_WALKER_TEMPLATES]).toEqual(["mh2sketchpw"]);
    // (The ghostfire walker, TODO 4.5b b3, was BORN with its own badge set
    // after v78 — new templates, no stored card, so never in its scope.)
    const BORN_AFTER_V78 = ["tarkirghostfirepw", "tarkirghostfirepwtall"];
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).loyaltyRows?.badgeSet && !BORN_AFTER_V78.includes(t))).toEqual(["mh2sketchpw"]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      expect(isRenderStale(V - 1, t, undefined, V, { frame_style: { template: t } } as never), t).toBe(t === "mh2sketchpw");
    }
  });

  it("the auto-rebake's read: every other card stamped under v78 is STAMPED, never re-baked — only a sketch walker would be", () => {
    for (const t of ["m15pw", "m15borderlesspw", "m15borderlesspwtall", "m15", "split", "battle"]) {
      expect(classifyForSweep(row(t)), t).toBe("stamp");
      expect(rebakeVerdictFor(row(t) as never, { kind: "sweep" }), t).toBe("stamp");
    }
    expect(rebakeVerdictFor(row("mh2sketchpw") as never, { kind: "sweep" })).toBe("rebake");
    // A bake stamped at the current version owes nothing (a later bump —
    // v79, the see-through Case, and v80, the Future Sight
    // follow-ups — scopes the sketch walker out).
    expect(classifyForSweep(row("mh2sketchpw", CARD_LAYOUT_VERSION))).toBe("current");
  });

  it("…and no card can be on the sketch walker before it is ticked: the save's gate refuses every colour of an unticked frame", () => {
    const everyOther = new Set(FRAME_TEMPLATE_VALUES.filter((t) => t !== "mh2sketchpw").flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
    for (const colours of [["white"], ["blue"], ["black"], ["red"], ["green"], ["colorless"], ["white", "blue", "black"]] as const) {
      expect(frameGateError("mh2sketchpw", colours, everyOther, { cardType: "planeswalker" }), colours.join("+")).not.toBeNull();
    }
    // (Once ticked, it saves — the owner ticks it after this version ships.)
    expect(frameGateError("mh2sketchpw", ["white", "blue", "black"], new Set([...everyOther, frameComboKey("mh2sketchpw", "m")]), { cardType: "planeswalker" })).toBeNull();
  });
});
