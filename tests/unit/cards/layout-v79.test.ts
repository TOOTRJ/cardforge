import { describe, expect, it, vi } from "vitest";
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
import {
  REPLACED_COLORLESS_MASTER_SINCE,
  tickPredatesColorlessMaster,
  verificationState,
} from "@/lib/cards/frame-verification-state";
import { verifiedKeysOfRows } from "@/lib/cards/frame-reviews";

vi.mock("server-only", () => ({}));

// ---------------------------------------------------------------------------
// Layout v79 (TODO 4.5e PR 3, owner decision 12a and answer 7, 2026-12-06):
// `case/c` becomes the SEE-THROUGH colourless Case MKM #1 prints, where the
// class pack's artifact frame stood in. A sweep template-scoped to `case`
// and card-scoped to a card that paints the colourless master (v57's rule):
// only a colourless Case is re-baked. The visual gate holds main's baseline,
// so the master swap is a bump. Production ticked `case/c` on 2026-12-07 at
// v78 — on the stand-in — so the tick is judged AT v79 (the way 5.11a judged
// the modal bodies' see-through `c`): stale, and it publishes nothing until
// the row is ticked again; every other Case colour's tick stays fresh.
// Renumbered with CASE_SEE_THROUGH_C_LAYOUT_VERSION if another bump merges
// first.
// ---------------------------------------------------------------------------

const V = CASE_SEE_THROUGH_C_LAYOUT_VERSION;
const row = (template: string, colors: string[], version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template },
  card_type: "enchantment",
  color_identity: colors,
  rules_text: "When this Case enters, draw a card.\nTo solve — You control three artifacts.\nSolved — Scry 1.",
  // The columns a later any-template card scope reads (v81, italic text:
  // the rules areas, the Types words, the display twins) — as a stored row
  // carries them, none holding italic words.
  face_content: null,
  back_face: null,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
});

describe(`v${V} — the see-through colourless Case`, () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral but for `case/c` (below)", () => {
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

  it(`the auto-rebake's read: every other card stamped under v${V} is STAMPED, never re-baked — only a colourless Case would be`, () => {
    for (const [t, colors] of [["case", ["blue"]], ["class", ["colorless"]], ["casenyx", ["blue"]], ["m15", ["colorless"]]] as const) {
      expect(classifyForSweep(row(t, [...colors])), `${t} ${colors}`).toBe("stamp");
      expect(rebakeVerdictFor(row(t, [...colors]) as never, { kind: "sweep" }), `${t} ${colors}`).toBe("stamp");
    }
    expect(rebakeVerdictFor(row("case", ["colorless"]) as never, { kind: "sweep" })).toBe("rebake");
    // (Judged with v79 the current version: a later bump that doesn't touch
    // the frame — v80, the Future Sight follow-ups — stamps it.)
    expect(classifyForSweep(row("case", ["colorless"], V), undefined, { current: V })).toBe("current");
  });

  it("…and a card goes onto `case/c` only where it is ticked: the save's gate refuses it otherwise", () => {
    const keys = ["w", "u", "b", "r", "g", "c", "m"];
    const everyOther = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => keys.map((k) => frameComboKey(t, k))).filter((k) => k !== "case/c"));
    expect(frameGateError("case", ["colorless"], everyOther, { cardType: "enchantment" })).not.toBeNull();
    expect(frameGateError("case", ["colorless"], new Set([...everyOther, "case/c"]), { cardType: "enchantment" })).toBeNull();
  });

  it(`judges a \`case/c\` tick AT v${V}: one from before verified the stand-in — stale, and it publishes nothing`, () => {
    expect(REPLACED_COLORLESS_MASTER_SINCE).toEqual({ case: V });
    const tick = (colorKey: string, version: number | null) =>
      verificationState({ verified: true, verifiedLayoutVersion: version, verifiedOverrideHash: version === null ? null : "none", colorKey }, "case", "none", V);
    // Production's tick: 2026-12-07, at v78, on the stand-in.
    const old = tick("c", V - 1);
    expect(old.verified).toBe(true);
    expect(old.stale).toBe(true);
    expect(old.reasons.join(" ")).toContain(`colourless master was replaced at layout v${V}`);
    expect(tick("c", null).stale).toBe(true); // a pre-0115 tick too
    expect(tick("c", V).stale).toBe(false);
    // Every other Case colour, and every other template's `c`, stays fresh.
    for (const k of ["w", "u", "b", "r", "g", "m"]) expect(tick(k, V - 1).stale, k).toBe(false);
    expect(tickPredatesColorlessMaster("class", "c", V - 1)).toBe(false);
    expect(tickPredatesColorlessMaster("casenyx", "c", V - 1)).toBe(false);
    expect(tickPredatesColorlessMaster("case", "u", V - 1)).toBe(false);
    expect(tickPredatesColorlessMaster("case", "c", V - 1)).toBe(true);
    expect(tickPredatesColorlessMaster("case", "c", V)).toBe(false);
  });

  it("…and the verified keys (the creator, every save gate, the import's landing, the AI) leave the old `case/c` tick out", () => {
    const rows = [
      { template: "case", color_key: "c", verified_layout_version: V - 1 },
      { template: "case", color_key: "u", verified_layout_version: V - 1 },
      { template: "class", color_key: "c", verified_layout_version: V - 1 },
    ];
    expect(verifiedKeysOfRows(rows)).toEqual(["case/u", "class/c"]);
    expect(verifiedKeysOfRows([{ template: "case", color_key: "c", verified_layout_version: null }])).toEqual([]);
    expect(verifiedKeysOfRows([{ template: "case", color_key: "c", verified_layout_version: V }])).toEqual(["case/c"]);
  });
});
