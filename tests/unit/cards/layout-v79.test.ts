import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  CASE_SEE_THROUGH_C_LAYOUT_VERSION,
  V79_CASE_SEE_THROUGH_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { frameGateError } from "@/lib/cards/frame-availability";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v79 (TODO 4.5e PR 3, owner decision 12a and answer 7, 2026-12-06):
// `case/c` becomes the SEE-THROUGH colourless Case MKM #1 prints, where the
// class pack's artifact frame stood in. A sweep template-scoped to `case`
// and card-scoped to a card that paints the colourless master (v57's rule)
// that re-bakes NOTHING: `case/c` was never ticked, and the save's gate
// refuses an unticked combo, so no stored card is on it. The visual gate
// holds main's baseline, so the master swap is a bump. Renumbered with
// CASE_SEE_THROUGH_C_LAYOUT_VERSION if another bump merges first.
// ---------------------------------------------------------------------------

const V = CASE_SEE_THROUGH_C_LAYOUT_VERSION;
const row = (template: string, colors: string[], version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template },
  card_type: "enchantment",
  color_identity: colors,
  rules_text: "When this Case enters, draw a card.\nTo solve — You control three artifacts.\nSolved — Scry 1.",
});

describe("v79 — the see-through colourless Case", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral (only the one combo no tick holds changes)", () => {
    expect(V).toBe(79);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
  });

  it("is scoped to `case`, and on it to a card that paints the colourless master", () => {
    expect([...V79_CASE_SEE_THROUGH_TEMPLATES]).toEqual(["case"]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      expect(isRenderStale(V - 1, t, undefined, V, { frame_style: { template: t }, color_identity: ["colorless"] } as never), t).toBe(t === "case");
    }
    expect(isRenderStale(V - 1, "case", undefined, V, { frame_style: { template: "case" }, color_identity: ["blue"] } as never)).toBe(false);
    expect(isRenderStale(V - 1, "case", undefined, V, { frame_style: { template: "case" }, color_identity: ["white", "blue"] } as never)).toBe(false);
  });

  it("the auto-rebake's read: every other card stamped under v79 is STAMPED, never re-baked — only a colourless Case would be", () => {
    for (const [t, colors] of [["case", ["blue"]], ["class", ["colorless"]], ["casenyx", ["blue"]], ["m15", ["colorless"]]] as const) {
      expect(classifyForSweep(row(t, [...colors])), `${t} ${colors}`).toBe("stamp");
      expect(rebakeVerdictFor(row(t, [...colors]) as never, { kind: "sweep" }), `${t} ${colors}`).toBe("stamp");
    }
    expect(rebakeVerdictFor(row("case", ["colorless"]) as never, { kind: "sweep" })).toBe("rebake");
    expect(classifyForSweep(row("case", ["colorless"], V))).toBe("current");
  });

  it("…and no card can be on `case/c` before it is ticked: the save's gate refuses it", () => {
    const keys = ["w", "u", "b", "r", "g", "c", "m"];
    const everyOther = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => keys.map((k) => frameComboKey(t, k))).filter((k) => k !== "case/c"));
    expect(frameGateError("case", ["colorless"], everyOther, { cardType: "enchantment" })).not.toBeNull();
    expect(frameGateError("case", ["colorless"], new Set([...everyOther, "case/c"]), { cardType: "enchantment" })).toBeNull();
  });
});
