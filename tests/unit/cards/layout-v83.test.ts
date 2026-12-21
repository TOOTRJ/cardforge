import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  ROOM_RIM_FADE_LAYOUT_VERSION,
  V83_ROOM_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { ROOM_RIM_FADE_SLOTS, getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v83 (TODO 4.27, Room PR 2; owner decision 3): a Room whose two
// doors paint two DIFFERENT masters ramps the three rims that run across both
// doors from one door's colour into the other's across the gutter, as print
// does (DSK #227 / #230 / #235), where they switched at the seam. A sweep
// template-scoped to `room` and card-scoped to those Rooms, never a badge,
// verification-neutral (no master, slot or plate moves). Renumbered with
// ROOM_RIM_FADE_LAYOUT_VERSION if another bump merges first.
// ---------------------------------------------------------------------------

const V = ROOM_RIM_FADE_LAYOUT_VERSION;
type Style = Record<string, unknown>;
const room = (style: Style, colors: string[], back: Record<string, unknown> | null, version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template: "room", ...style },
  card_type: "enchantment",
  color_identity: colors,
  rules_text: "When you unlock this door, draw a card.",
  face_content: null,
  back_face: back,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
});
const door = (colors?: string[]) => ({ title: "Lecture Hall", cost: "{5}{U}{U}", card_type: "enchantment", subtypes: ["Room"], rules_text: "Draw a card.", ...(colors ? { color_identity: colors } : {}) });

describe("v83 — the Room's rims ramped across the doors' seam", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral", () => {
    expect(V).toBe(83);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    // No tick is judged again: the masters the verifier ticked are unchanged.
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
  });

  it("is scoped to the Room alone — the one profile with the ramp's pieces", () => {
    expect([...V83_ROOM_TEMPLATES]).toEqual(["room"]);
    // (…and its borderless dress, Room PR 2b — a template added AFTER v83
    // shipped: no card was baked on it before, so the frozen scope never
    // names it. It draws the same pieces over the same rims.)
    expect(FRAME_TEMPLATE_VALUES.filter((t) => (getFrameProfile(t).overlays ?? []).some((o) => (ROOM_RIM_FADE_SLOTS as readonly unknown[]).includes(o)))).toEqual(["room", "m15borderlessroom"]);
    for (const t of FRAME_TEMPLATE_VALUES.filter((t) => t !== "room")) {
      expect(isRenderStale(V - 1, t, undefined, V, { frame_style: { template: t } } as never), t).toBe(false);
    }
  });

  it("re-bakes only the Rooms whose doors paint two masters", () => {
    const cases: [string, ReturnType<typeof room>, "rebake" | "stamp"][] = [
      // DSK #227 Restricted Office // Lecture Hall: W | U.
      ["W | U", room({ partColor: true, firstPartColor: ["white"] }, ["multicolor"], door(["blue"])), "rebake"],
      // The first door's colour from the card when firstPartColor is absent.
      ["card W | U", room({ partColor: true }, ["white"], door(["blue"])), "rebake"],
      // Two colours that pick the same key (gold | gold).
      ["WU | BR", room({ partColor: true, firstPartColor: ["white", "blue"] }, ["multicolor"], door(["black", "red"])), "stamp"],
      // One colour on both doors (production's "Dazzling Theater").
      ["W | W", room({ partColor: true, firstPartColor: ["white"] }, ["white"], door(["white"])), "stamp"],
      // The switch on, no colour of either door's own (production's "Kyle").
      ["G, no door colours", room({ partColor: true }, ["green"], door()), "stamp"],
      // The switch off: one master, whatever the back's colour.
      ["switch off", room({}, ["multicolor"], door(["blue"])), "stamp"],
      ["switch false", room({ partColor: false, firstPartColor: ["white"] }, ["multicolor"], door(["blue"])), "stamp"],
      // No back face at all.
      ["no back", room({ partColor: true, firstPartColor: ["white"] }, ["white"], null), "stamp"],
    ];
    for (const [what, card, verdict] of cases) {
      // Judged as at v83: a later bump (v84, the Room's left-border hairline)
      // re-bakes EVERY Room, so the full sweep no longer tells v83's scope.
      expect(classifyForSweep(card as never, undefined, { current: V }), what).toBe(verdict);
      // A sweep targeted at v83 re-bakes exactly v83's Rooms ("opt-in" =
      // classifyForSweep's "pending, but not this target").
      expect(rebakeVerdictFor(card as never, { kind: "version", version: V }), what).toBe(verdict === "rebake" ? "rebake" : "opt-in");
    }
    // A row without the columns the scope reads is affected (it can't be
    // judged) — judged as at v83 too: v84 re-bakes every Room whatever
    // v83's scope says, so the full sweep would pass without it.
    const unread: Record<string, unknown> = { ...room({ partColor: true }, ["white"], null) };
    delete unread.back_face;
    expect(classifyForSweep(unread as never, undefined, { current: V })).toBe("rebake");
    // Stamped at v83: current.
    expect(classifyForSweep(room({ partColor: true, firstPartColor: ["white"] }, ["multicolor"], door(["blue"]), CARD_LAYOUT_VERSION) as never)).toBe("current");
  });

  it("leaves every other template's card stamped, never re-baked", () => {
    for (const t of ["m15", "m15pw", "saga", "split", "battle", "dungeon", "prepare", "omen"]) {
      const card = { ...room({ partColor: true, firstPartColor: ["white"] }, ["multicolor"], door(["blue"])), frame_style: { template: t, partColor: true, firstPartColor: ["white"] } };
      expect(classifyForSweep(card as never), t).toBe("stamp");
    }
  });
});
