import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  ROOM_HAIRLINE_LAYOUT_VERSION,
  V84_ROOM_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  VERSION_SCOPES,
  classifyForSweep,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v84 (TODO 4.27, "Room follow-ups" (a)): every room/<key> master
// carried a light hairline down x = 149, rows 72–1270 — split's own soft
// edge column of the left body, read unmoved while the body moved 5 px right
// — that no printed Room has. The masters are rebuilt with that one column
// black. A sweep template-scoped to `room` — EVERY card on it re-bakes (the
// column is in every key's left border) — never a badge, verification-neutral
// (the look the verifier ticked is unchanged but for that column). Renumbered
// with ROOM_HAIRLINE_LAYOUT_VERSION if another bump merges first.
// ---------------------------------------------------------------------------

const V = ROOM_HAIRLINE_LAYOUT_VERSION;
type Style = Record<string, unknown>;
const card = (template: string, style: Style, colors: string[], back: Record<string, unknown> | null, version = V - 1) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template, ...style },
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

describe("v84 — the Room's left border without its hairline", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral", () => {
    expect(V).toBe(84);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    // No tick is judged again: one column of the black border is all that moved.
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Every card on the template: no card scope.
    expect(VERSION_SCOPES[V]).toBeUndefined();
  });

  it("is scoped to the plain Room alone — not its borderless dress, which never drew the line", () => {
    expect([...V84_ROOM_TEMPLATES]).toEqual(["room"]);
    for (const t of FRAME_TEMPLATE_VALUES.filter((t) => t !== "room")) {
      expect(isRenderStale(V - 1, t, undefined, V, { frame_style: { template: t } } as never), t).toBe(false);
    }
    expect(isRenderStale(V - 1, "room", undefined, V, { frame_style: { template: "room" } } as never)).toBe(true);
  });

  it("re-bakes every Room — one colour or two, stamped or not, with or without a second door", () => {
    const cases: [string, ReturnType<typeof card>][] = [
      ["W", card("room", {}, ["white"], door())],
      ["W | U (each door its colour)", card("room", { partColor: true, firstPartColor: ["white"] }, ["multicolor"], door(["blue"]))],
      ["W | W", card("room", { partColor: true, firstPartColor: ["white"] }, ["white"], door(["white"]))],
      ["stamped, collector line", card("room", { stamp: "auto", collector: "2023" }, ["black"], door())],
      ["no back", card("room", {}, ["green"], null)],
      ["colourless", card("room", {}, ["colorless"], door())],
    ];
    for (const [what, row] of cases) {
      expect(classifyForSweep(row as never), what).toBe("rebake");
      expect(rebakeVerdictFor(row as never, { kind: "sweep" }), what).toBe("rebake");
    }
    // Stamped at v84: current.
    expect(classifyForSweep(card("room", {}, ["white"], door(), CARD_LAYOUT_VERSION) as never)).toBe("current");
  });

  it("leaves every other template's card stamped, never re-baked — the borderless Room and split included", () => {
    // Judged as at v84: v85 (the Room's door names and keyline) reaches the
    // borderless Room too, and this row carries none of the columns its
    // card scope reads.
    for (const t of ["m15borderlessroom", "split", "aftermath", "m15", "battle", "prepare"]) {
      const row = card(t, { partColor: true, firstPartColor: ["white"] }, ["multicolor"], door(["blue"]));
      expect(classifyForSweep(row as never, undefined, { current: V }), t).toBe("stamp");
    }
  });
});
