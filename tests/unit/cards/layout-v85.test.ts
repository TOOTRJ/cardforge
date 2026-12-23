import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  ROOM_DOOR_NAMES_LAYOUT_VERSION,
  V85_ROOM_TEMPLATES,
  VERIFICATION_NEUTRAL_VERSIONS,
  VERIFICATION_SCOPED_VERSIONS,
  VERSION_ROLLOUT,
  VERSION_SCOPES,
  classifyForSweep,
  hasNewerLook,
  isRenderStale,
  latestSweepVersion,
} from "@/lib/cards/layout-version";
import { rebakeVerdictFor } from "@/lib/cards/rebake-batch";
import { fitTitleBand } from "@/lib/cards/title-band";
import {
  ROOM_DARK_KEYLINE_RARITIES,
  SET_SYMBOL_KEYLINE,
  SET_SYMBOL_KEYLINE_BLACK,
  getFrameProfile,
  setSymbolKeylineOf,
} from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v85 (TODO 4.27, "Room follow-ups" (c) and (d)): (c) print sets
// every door name at the full 76 px, where ours kept the landscape band's
// 42 px gap before the cost and set ten long names 1–13 % small; a door's
// band keeps no gap of its own now (ROOM_TITLE bandGapPct 0). (d) print
// outlines an uncommon's, a rare's and a mythic's set symbol in black on the
// Room's dark bar, where ours drew white. A sweep scoped to the plain Room
// and its borderless dress and card-scoped (v85Changed), never a badge,
// verification-neutral. Renumbered with ROOM_DOOR_NAMES_LAYOUT_VERSION if
// another bump merges first.
// ---------------------------------------------------------------------------

const V = ROOM_DOOR_NAMES_LAYOUT_VERSION;
type Style = Record<string, unknown>;
const card = (
  template: string,
  front: { title: string; cost: string },
  back: Record<string, unknown> | null,
  extra: Record<string, unknown> = {},
  version = V - 1,
) => ({
  layout_version: version,
  rendered_image_url: "https://x/y.png",
  frame_style: { template } as Style,
  card_type: "enchantment",
  color_identity: ["white"],
  title: front.title,
  cost: front.cost,
  rarity: "common",
  set_icon_url: null,
  set_icon_code: null,
  rules_text: "When you unlock this door, draw a card.",
  face_content: null,
  back_face: back,
  printed_types: null,
  title_markup: null,
  printed_subtypes: null,
  ...extra,
});
const door = (title: string, cost: string, extra: Record<string, unknown> = {}) => ({
  title,
  cost,
  card_type: "enchantment",
  subtypes: ["Room"],
  rules_text: "Draw a card.",
  ...extra,
});
// Two printed doors: DSK #4's second, a long name before a three-pip cost
// (set 66 px until v85), and DSK #67's first, a short one the old room
// already held at 76 px.
const LONG = { title: "Porcelain Gallery", cost: "{4}{W}{W}" };
const SHORT = { title: "Mirror Room", cost: "{2}{U}" };

describe("v85 — the Room's door names at print size and its set symbol's dark keyline", () => {
  it("is shipped, a sweep (never a badge), the latest sweep, and verification-neutral", () => {
    expect(V).toBe(85);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(VERSION_ROLLOUT[V]).toBe("sweep");
    expect(latestSweepVersion(undefined, V)).toBe(V);
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    // No tick is judged again: no master, slot, plate or text box moves.
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    expect(VERSION_SCOPES[V]).toBeTypeOf("function");
  });

  it("is scoped to the plain Room and its borderless dress alone", () => {
    expect([...V85_ROOM_TEMPLATES]).toEqual(["room", "m15borderlessroom"]);
    const affected = card("room", LONG, null);
    for (const t of FRAME_TEMPLATE_VALUES.filter((t) => !V85_ROOM_TEMPLATES.includes(t))) {
      const row = { ...affected, frame_style: { template: t } };
      expect(isRenderStale(V - 1, t, undefined, V, row as never), t).toBe(false);
    }
    for (const t of V85_ROOM_TEMPLATES) {
      expect(isRenderStale(V - 1, t, undefined, V, { ...affected, frame_style: { template: t } } as never), t).toBe(true);
    }
  });

  it("sets every door name of the printed Rooms at 76 px but three, and keeps the old fit elsewhere", () => {
    const room = getFrameProfile("room");
    expect(room.title.bandGapPct).toBe(0);
    expect(room.secondFace?.title.bandGapPct).toBe(0);
    expect(getFrameProfile("m15borderlessroom").title.bandGapPct).toBe(0);
    const px = (name: string, cost: string, gap?: number) => {
      const title = gap === undefined ? room.title : { ...room.title, bandGapPct: gap };
      return Math.round(fitTitleBand({ ...room, title }, name, cost, "landscape")!.sizePct * 2100 * 10) / 10;
    };
    // Print: every one of these at 76 px (DSK #4, #67, #100, #118, #205,
    // #227, #230, #65, DSC #33). Before v85 (the 2 % band gap): 66–75.
    const PRINTED: [string, string, number][] = [
      ["Porcelain Gallery", "{4}{W}{W}", 71.7],
      ["Restricted Office", "{2}{W}{W}", 73.1],
      ["Fractured Realm", "{5}{U}{U}", 74.8],
      ["Forgotten Cellar", "{3}{G}{G}", 76],
      ["Steaming Sauna", "{3}{U}{U}", 76],
      ["Ritual Chamber", "{3}{B}{B}", 76],
      ["Awakening Hall", "{6}{B}{B}", 76],
      ["Drowned Diner", "{3}{U}{U}", 76],
      ["Experimental Lab", "{3}{G}", 76],
      ["Dollmaker's Shop", "{1}{W}", 76],
    ];
    for (const [name, cost, now] of PRINTED) {
      expect(px(name, cost), name).toBe(now);
      expect(px(name, cost, 0.02), `${name} before v85`).toBeLessThan(76);
    }
    // Every other frame keeps the band gap every band draws.
    expect(getFrameProfile("split").title.bandGapPct).toBeUndefined();
    expect(getFrameProfile("m15").title.bandGapPct).toBeUndefined();
  });

  it("outlines an uncommon's, a rare's and a mythic's set symbol in black on the Room, a common's in white", () => {
    expect([...ROOM_DARK_KEYLINE_RARITIES]).toEqual(["uncommon", "rare", "mythic"]);
    expect(SET_SYMBOL_KEYLINE_BLACK).toBe(SET_SYMBOL_KEYLINE.replace(/#ffffff/g, "#000000"));
    for (const template of ["room", "m15borderlessroom"]) {
      const profile = getFrameProfile(template);
      expect(setSymbolKeylineOf(profile, "common"), template).toBe(SET_SYMBOL_KEYLINE);
      expect(setSymbolKeylineOf(profile, null), template).toBe(SET_SYMBOL_KEYLINE);
      for (const rarity of ["uncommon", "rare", "mythic"] as const) {
        expect(setSymbolKeylineOf(profile, rarity), `${template} ${rarity}`).toBe(SET_SYMBOL_KEYLINE_BLACK);
      }
    }
    // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B) was BORN on
    // the Room's rule — a new template, no card a v85 sweep could re-bake:
    // the same rings, and never in the frozen list.
    const BORN_AFTER_V85 = ["tdmclan"];
    for (const template of BORN_AFTER_V85) {
      const profile = getFrameProfile(template);
      expect(V85_ROOM_TEMPLATES, template).not.toContain(template);
      expect(setSymbolKeylineOf(profile, "common"), template).toBe(SET_SYMBOL_KEYLINE);
      for (const rarity of ["uncommon", "rare", "mythic"] as const) {
        expect(setSymbolKeylineOf(profile, rarity), `${template} ${rarity}`).toBe(SET_SYMBOL_KEYLINE_BLACK);
      }
    }
    // Every other profile: its own keyline (or none) on every rarity.
    for (const template of FRAME_TEMPLATE_VALUES.filter((t) => !V85_ROOM_TEMPLATES.includes(t) && !BORN_AFTER_V85.includes(t))) {
      const profile = getFrameProfile(template);
      expect(profile.setSymbolKeylineByRarity, template).toBeUndefined();
      for (const rarity of ["common", "uncommon", "rare", "mythic"] as const) {
        expect(setSymbolKeylineOf(profile, rarity), template).toBe(profile.setSymbolKeyline);
      }
    }
  });

  it("re-bakes a Room whose door name the fit now sets differently, or whose Keyrune symbol takes the dark keyline", () => {
    const cases: [string, ReturnType<typeof card>, "rebake" | "stamp"][] = [
      ["long front name", card("room", LONG, door("Mirror Room", "{2}{U}")), "rebake"],
      ["long second door", card("room", SHORT, door("Porcelain Gallery", "{4}{W}{W}")), "rebake"],
      ["borderless, long front", card("m15borderlessroom", LONG, null), "rebake"],
      ["short names, common", card("room", SHORT, door("Prop Room", "{2}{W}")), "stamp"],
      ["short names, no back", card("room", SHORT, null), "stamp"],
      ["long name, no cost", card("room", { title: "Porcelain Gallery", cost: "" }, null), "stamp"],
      ["rare, Keyrune symbol", card("room", SHORT, null, { rarity: "rare", set_icon_code: "dsk" }), "rebake"],
      ["mythic, Keyrune symbol", card("m15borderlessroom", SHORT, null, { rarity: "mythic", set_icon_code: "dsk" }), "rebake"],
      ["uncommon, Keyrune symbol", card("room", SHORT, null, { rarity: "uncommon", set_icon_code: "dsk" }), "rebake"],
      ["common, Keyrune symbol", card("room", SHORT, null, { rarity: "common", set_icon_code: "dsk" }), "stamp"],
      ["rare, no symbol code (the PipGlyph mark)", card("room", SHORT, null, { rarity: "rare" }), "stamp"],
      ["italic words in a door name", card("room", SHORT, null, { title_markup: "*Mirror* Room" }), "rebake"],
    ];
    for (const [what, row, verdict] of cases) {
      expect(classifyForSweep(row as never), what).toBe(verdict);
      expect(rebakeVerdictFor(row as never, { kind: "sweep" }), what).toBe(verdict === "rebake" ? "rebake" : "stamp");
      expect(hasNewerLook(row as never), what).toBe(false);
    }
    // A row without the columns the scope reads is affected (it can't be judged).
    for (const column of ["rarity", "set_icon_code", "title", "cost", "title_markup", "back_face"]) {
      const unread: Record<string, unknown> = { ...card("room", SHORT, null) };
      delete unread[column];
      expect(classifyForSweep(unread as never), column).toBe("rebake");
    }
    // Stamped at v85: current.
    expect(classifyForSweep(card("room", LONG, null, {}, CARD_LAYOUT_VERSION) as never)).toBe("current");
  });

  it("leaves every other template's card alone, the split card's long names included", () => {
    for (const t of ["split", "aftermath", "m15", "battle", "prepare"]) {
      const row = card(t, LONG, door("Porcelain Gallery", "{4}{W}{W}"), { rarity: "mythic", set_icon_code: "dsk" });
      expect(classifyForSweep(row as never), t).toBe("stamp");
    }
  });
});
