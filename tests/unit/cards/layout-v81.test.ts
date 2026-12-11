import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  ITALIC_TEXT_LAYOUT_VERSION,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  hasNewerLook,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { hasServableStoredRender } from "@/lib/render/stored-render";

// ---------------------------------------------------------------------------
// Layout v81 — italic text (owner-approved 2026-12-10; lib/cards/
// text-markup.ts). An ADDITION that changes NO stored card: migration 0219
// flags every stored card whose rules areas or Types words held a span (its
// stars keep printing as typed) and no stored card has a display twin (the
// columns are new). So the bump is "sweep" for its bookkeeping only — the
// sweep STAMPS every stored card, re-bakes none — never a badge, and
// verification-neutral (no slot, master or plate moves). Renumbered with
// ITALIC_TEXT_LAYOUT_VERSION if another bump merges first.
// ---------------------------------------------------------------------------

const V = ITALIC_TEXT_LAYOUT_VERSION;

/** A stored row as the scans read it, stamped at the version before. */
const row = (over: Record<string, unknown> = {}) => ({
  layout_version: V - 1,
  rendered_image_url: "https://x/y.png",
  frame_style: { template: "m15" },
  card_type: "creature",
  color_identity: ["green"],
  title: "Grizzly Bears",
  rules_text: "Flying",
  flavor_text: "A *growl*.",
  face_content: null,
  back_face: null,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
  ...over,
});

describe("v81 — italic text", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral", () => {
    expect(V).toBeGreaterThan(80);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
  });

  it("the auto-rebake STAMPS every stored card: none holds an unflagged span or a twin after 0219", () => {
    for (const over of [
      {},
      // A span stored before 0219 — flagged by it: drawn as typed.
      { rules_text: "Flying, *haste*", frame_style: { template: "m15", markup: "literal" } },
      { printed_types: "*Legendary* Creature", frame_style: { template: "m15", markup: "literal" } },
      // Stars that are no span (no letter inside), and flavour's v71 spans.
      { rules_text: "*/* and X * Y" },
      { flavor_text: "—*Heroics*" },
    ]) {
      expect(classifyForSweep(row(over)), JSON.stringify(over)).toBe("stamp");
      expect(rebakeVerdictFor(row(over) as never, { kind: "sweep" }), JSON.stringify(over)).toBe("stamp");
      expect(hasNewerLook(row(over) as never), JSON.stringify(over)).toBe(false);
    }
  });

  it("a card with a styled TWIN is in scope (were it stamped before); a rules-area span never is", () => {
    const stale = (over: Record<string, unknown>) => isRenderStale(V - 1, "m15", undefined, V, row(over) as never);
    expect(stale({})).toBe(false);
    expect(stale({ title_markup: "*Grizzly* Bears" })).toBe(true);
    expect(stale({ printed_subtypes: "*Bear*" })).toBe(true);
    // An UNFLAGGED span in the rules / Types words: the sweep never draws a
    // stored card's stars italic (a database 0219 has not reached yet would
    // have it unflagged) — the deploy gap's card keeps its bake until saved.
    expect(stale({ rules_text: "Flying, *haste*" })).toBe(false);
    expect(stale({ printed_types: "*Legendary* Creature" })).toBe(false);
    // A bake stamped at the current version owes nothing.
    expect(classifyForSweep(row({ layout_version: CARD_LAYOUT_VERSION, rules_text: "*Flying*" }))).toBe("current");
  });
});

describe("v81 on a database migration 0219 has not reached (the routes read select(\"*\"): no twin columns)", () => {
  it("a free download still serves the stored bake (it rendered live for every card)", () => {
    const { title_markup: _a, printed_subtypes: _b, ...withoutTwins } = row();
    void _a;
    void _b;
    expect(hasServableStoredRender(withoutTwins as never)).toBe(true);
    // A twin that IS there still owes its re-bake.
    expect(hasServableStoredRender(row({ title_markup: "*Grizzly* Bears" }) as never)).toBe(false);
  });
});
