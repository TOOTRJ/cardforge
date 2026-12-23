import { describe, expect, it } from "vitest";
import {
  TWO_COLOR_PAIRS,
  anatomyDefaults,
  anatomyOn,
  applyFrameAnatomyPatch,
  frameAnatomyOf,
  importedAnatomy,
  importedFormAnatomy,
  newCardFrameStyle,
  normalizeAnatomy,
  pairColorIdentity,
  resolveFrameOverlays,
  resolveHoloStamp,
  storedAnatomyOf,
} from "@/lib/cards/anatomy";
import {
  HOLO_STAMP_ART_MARGIN_PX,
  HOLO_STAMP_CUT_MARGIN_PX,
  HOLO_STAMP_SWITCH_VALUES,
  M15PW_HOLO_STAMP_KEEP_OUT,
  M15PW_HOLO_STAMP_OVAL,
  M15_HOLO_STAMP_KEEP_OUT,
  M15_HOLO_STAMP_OVAL,
  STAMPLESS_CARD_TYPES,
  grownRect,
  holoStampArtRect,
  holoStampToneOf,
  holoStampWanted,
  isHoloStampSwitch,
  offersHoloStampForType,
} from "@/lib/cards/holo-stamp";
import { M15PW_HOLO_STAMP, M15_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { FRAME_TEMPLATE_VALUES, type FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.9c — the holofoil stamp's rules (lib/cards/holo-stamp.ts) and its
// place in the anatomy plumbing (lib/cards/anatomy.ts): the switch's values,
// "auto" on a rare or mythic and nothing on a token or an emblem, the
// frame's own shape for every "on" value, the notch keyed like the crown
// (never a stand-in; a pair master draws the pair's notch in either dress
// since the 4.9c follow-up), the geometry
// (CC's oval, the walker's 7 px higher, the keep-out over the arch, the art
// rect's black margin past the importer's cut), and the save / default /
// edit / remix / import rules the owner set for every addition.
// ---------------------------------------------------------------------------

const m15 = getFrameProfile("m15");
const facts = (over: Record<string, unknown> = {}) => ({
  colors: ["black"] as const,
  cost: "{2}{B}{B}",
  cardType: "creature",
  supertype: null,
  rarity: "rare",
  colorKey: "b",
  ...over,
});

describe("the switch and the auto rule", () => {
  it("holds exactly auto / oval / triangle / none", () => {
    expect([...HOLO_STAMP_SWITCH_VALUES]).toEqual(["auto", "oval", "triangle", "none"]);
    for (const v of HOLO_STAMP_SWITCH_VALUES) expect(isHoloStampSwitch(v)).toBe(true);
    for (const v of [true, false, 1, "acorn", "", null, undefined, {}, ["oval"]]) expect(isHoloStampSwitch(v)).toBe(false);
  });

  it("auto wants a stamp on a rare or mythic only; oval and triangle always; none and absent never", () => {
    for (const rarity of ["rare", "mythic", "Rare", "MYTHIC"]) expect(holoStampWanted("auto", { cardType: "creature", rarity })).toBe(true);
    for (const rarity of ["common", "uncommon", "special", "bonus", "", null, undefined]) {
      expect(holoStampWanted("auto", { cardType: "creature", rarity })).toBe(false);
      expect(holoStampWanted("oval", { cardType: "creature", rarity })).toBe(true);
      expect(holoStampWanted("triangle", { cardType: "land", rarity })).toBe(true);
    }
    expect(holoStampWanted("none", { cardType: "creature", rarity: "mythic" })).toBe(false);
    expect(holoStampWanted(undefined, { cardType: "creature", rarity: "mythic" })).toBe(false);
    expect(holoStampWanted("acorn", { cardType: "creature", rarity: "mythic" })).toBe(false);
  });

  it("on a TRIANGLE frame auto wants a stamp on every rarity (Universes Beyond prints it so); the oval's rule is untouched by the shape fact", () => {
    for (const rarity of ["common", "uncommon", "rare", "mythic", "special", "", null, undefined]) {
      expect(holoStampWanted("auto", { cardType: "creature", rarity, shape: "triangle" }), String(rarity)).toBe(true);
      expect(holoStampWanted("none", { cardType: "creature", rarity, shape: "triangle" })).toBe(false);
      expect(holoStampWanted(undefined, { cardType: "creature", rarity, shape: "triangle" })).toBe(false);
      expect(holoStampWanted("auto", { cardType: "token", rarity, shape: "triangle" })).toBe(false);
      expect(holoStampWanted("auto", { cardType: "emblem", rarity, shape: "triangle" })).toBe(false);
    }
    for (const shape of ["oval", null, undefined] as const) {
      expect(holoStampWanted("auto", { cardType: "creature", rarity: "common", shape })).toBe(false);
      expect(holoStampWanted("auto", { cardType: "creature", rarity: "uncommon", shape })).toBe(false);
      expect(holoStampWanted("auto", { cardType: "creature", rarity: "rare", shape })).toBe(true);
    }
  });

  it("the tone: a triangle is matte below a rare, the hologram on a rare or mythic; an oval is always the hologram", () => {
    for (const rarity of ["common", "uncommon", "special", "bonus", "", null, undefined]) {
      expect(holoStampToneOf("triangle", rarity), String(rarity)).toBe("matte");
      expect(holoStampToneOf("oval", rarity), String(rarity)).toBe("holo");
    }
    for (const rarity of ["rare", "mythic", "Rare", "MYTHIC"]) {
      expect(holoStampToneOf("triangle", rarity)).toBe("holo");
      expect(holoStampToneOf("oval", rarity)).toBe("holo");
    }
  });

  it("a token or an emblem never prints one, whatever the switch (their control is hidden)", () => {
    expect([...STAMPLESS_CARD_TYPES].sort()).toEqual(["emblem", "token"]);
    for (const cardType of ["token", "emblem"]) {
      for (const stamp of HOLO_STAMP_SWITCH_VALUES) expect(holoStampWanted(stamp, { cardType, rarity: "mythic" })).toBe(false);
      expect(offersHoloStampForType(cardType)).toBe(false);
    }
    for (const cardType of ["creature", "land", "artifact", "planeswalker", "instant", null, undefined]) expect(offersHoloStampForType(cardType)).toBe(true);
  });

  it("anatomyOn answers the switch alone: set to draw (auto / oval / triangle) or not", () => {
    expect(anatomyOn({ stamp: "auto" }, "stamp")).toBe(true);
    expect(anatomyOn({ stamp: "oval" }, "stamp")).toBe(true);
    expect(anatomyOn({ stamp: "triangle" }, "stamp")).toBe(true);
    expect(anatomyOn({ stamp: "none" }, "stamp")).toBe(false);
    expect(anatomyOn({}, "stamp")).toBe(false);
    expect(anatomyOn(null, "stamp")).toBe(false);
  });
});

describe("the geometry", () => {
  it("the oval is CC's plain-stamp box (683–817 × 1926–1993 px at HD), the walker's 7 px higher, both inside their notch rects", () => {
    expect(M15_HOLO_STAMP_OVAL).toEqual({ leftPct: 45.54, topPct: 91.72, widthPct: 8.94, heightPct: 3.2 });
    const px = (r: { leftPct: number; topPct: number; widthPct: number; heightPct: number }) => ({
      x0: (r.leftPct / 100) * 1500,
      x1: ((r.leftPct + r.widthPct) / 100) * 1500,
      y0: (r.topPct / 100) * 2100,
      y1: ((r.topPct + r.heightPct) / 100) * 2100,
    });
    const oval = px(M15_HOLO_STAMP_OVAL);
    expect([oval.x0, oval.x1, oval.y0, oval.y1].map((v) => Math.round(v))).toEqual([683, 817, 1926, 1993]);
    const walker = px(M15PW_HOLO_STAMP_OVAL);
    expect(walker.y0).toBeCloseTo(oval.y0 - 7, 6);
    expect(walker.x0).toBe(oval.x0);
    // Inside the notch slots, with room for the cut margin.
    const inside = (o: ReturnType<typeof px>, n: ReturnType<typeof px>) =>
      o.x0 - HOLO_STAMP_CUT_MARGIN_PX > n.x0 && o.x1 + HOLO_STAMP_CUT_MARGIN_PX < n.x1 && o.y0 - HOLO_STAMP_CUT_MARGIN_PX > n.y0 && o.y1 < n.y1 + 0.5;
    expect(inside(oval, px(M15_HOLO_STAMP.rect))).toBe(true);
    expect(inside(walker, px(M15PW_HOLO_STAMP.rect))).toBe(true);
  });

  it("the art rect is the oval grown by the black margin, one px past the importer's cut", () => {
    expect(HOLO_STAMP_ART_MARGIN_PX).toBe(HOLO_STAMP_CUT_MARGIN_PX + 1);
    const art = holoStampArtRect(M15_HOLO_STAMP_OVAL);
    expect(art).toEqual(grownRect(M15_HOLO_STAMP_OVAL, 3));
    expect((art.leftPct / 100) * 1500).toBeCloseTo(683.1 - 3, 6);
    expect((art.widthPct / 100) * 1500).toBeCloseTo(134.1 + 6, 6);
    expect((art.topPct / 100) * 2100).toBeCloseTo(1926.12 - 3, 6);
    expect((art.heightPct / 100) * 2100).toBeCloseTo(67.2 + 6, 6);
  });

  it("the keep-out covers the arch from 1905 px past the rules box's bottom, x 655–845 — the rules rect itself never moves", () => {
    expect(M15_HOLO_STAMP_KEEP_OUT).toEqual({ leftPct: 43.67, topPct: 90.71, widthPct: 12.67, heightPct: 0.93 });
    const rules = m15.rules.rect;
    const bottom = rules.topPct + rules.heightPct;
    expect(M15_HOLO_STAMP_KEEP_OUT.topPct + M15_HOLO_STAMP_KEEP_OUT.heightPct).toBeGreaterThan(bottom);
    expect(Math.round((M15_HOLO_STAMP_KEEP_OUT.topPct / 100) * 2100)).toBe(1905);
    expect(Math.round((M15_HOLO_STAMP_KEEP_OUT.leftPct / 100) * 1500)).toBe(655);
    expect(Math.round(((M15_HOLO_STAMP_KEEP_OUT.leftPct + M15_HOLO_STAMP_KEEP_OUT.widthPct) / 100) * 1500)).toBe(845);
    // The walker's spans its notch's top to past its rules rect's bottom.
    const pw = getFrameProfile("m15pw").rules.rect;
    expect(M15PW_HOLO_STAMP_KEEP_OUT.topPct).toBe(M15PW_HOLO_STAMP.rect.topPct);
    expect(M15PW_HOLO_STAMP_KEEP_OUT.topPct + M15PW_HOLO_STAMP_KEEP_OUT.heightPct).toBeGreaterThan(pw.topPct + pw.heightPct);
    expect(m15.rules.vAlign).toBe("center");
  });
});

describe("the notch and the resolved stamp", () => {
  it("the slot is on exactly the seven wave-1 entries, keyed by the master's bar: a colourless artifact's 'a', a colourless land's 'l', every devoid key's 'c', the walker's own piece", () => {
    const withNotch = FRAME_TEMPLATE_VALUES.filter((t) => frameAnatomyOf(t).stamp);
    expect(withNotch).toEqual(FRAME_TEMPLATE_VALUES.filter((t) =>
      // (…and the station frame's two entries, TODO 4.27a: the parents' notch; the
      // Universes Beyond three, 4.25: the triangle's.)
      // …and the borderless family, 4.9d: its own lifted arch, its walkers'
      // own since owner Round 70; the Lord of the Rings scroll, 4.11: the
      // pack's own triangle piece; the Zendikar Rising hedron, 4.11: the
      // notch split off its own masters; the LOTR ring, 4.11, the pack's own;
      // the MUL Tarkir dragon wings, 4.11, the pack's own oval piece; the
      // Tarkir draconic, 4.11, MSE's own stamp per key; the Bloomburrow
      // woodland, 4.11, MSE's own on its coloured well; the Bloomburrow anime,
      // 4.11, MSE's own on its footer's well; the D&D
      // Sourcebook, 4.11 wave 2, the pack's own oval piece; the MKM dossier,
      // 4.11 wave 2, the pack's one oval piece; the Enchanting Tales, 4.11
      // wave 2, the pack's own oval piece per colour; the
      // New Capenna Art Deco, 4.11 wave 2, its own lifted gold rim; the Dominaria
      // United stained glass, 4.11 wave 2, its arch split off its masters;
      // the Strixhaven Mystical Archive, 4.11 wave 2, our own black arch; the
      // Doctor Who TARDIS, 4.11 wave 2, the pack's one trapezoid; the
      // Universes Beyond extended-art frames, 4.25, the triangle on the
      // pack's own piece; the Innistrad: Double Feature pair, 5.9, the
      // pack's arch; the Universes Beyond full-art basic, 4.25 / 4.39, the
      // pack's one black notch; the borderless textless frame, 4.37, its one
      // piece; the Ravnica City, 4.61, the pack's one arch; the MH2 sketch pair, 4.67, each master's own
      // foot lifted along print's arch; the source-material frame, 4.36, its one piece — and the clan
      // showcase, 4.36 part B, the same piece by reference; the Class and
      // Case frames, 4.5e PR 2, the one black piece of the risen border; the
      // transform walker FRONT, 5.13b, m15pw's piece — its backs none; the
      // Room, 4.27 Room PR 2, the border risen on the LEFT, the oval turned.)
      ["room", "m15borderlessroom", "m15pwdfcfront", "m15", "m15land", "m15snowland", "m15artifact", "m15vehicle", "m15nyx", "m15station", "m15stationland", "extendedartstation", "m15borderlessstation", "m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "m15borderless", "m15borderlessartifact", "m15borderlessland", "m15borderlesspw", "m15borderlesspwtall", "m15snow", "m15devoid", "m15pw", "m15pwtall", "extendedartpw", "lotrscroll", "fullart", "lotr", "tarkirdragon", "tarkirdraconic", "bloomburrow", "bloomanime", "dndsourcebook", "dossier", "enchantingtales", "sncartdeco", "stainedglass", "mysticalarchive", "tardis", "ravnicacity", "breakingnews", "doublefeature", "doublefeatureland", "mh2sketch", "mh2sketchartifact", "mh2sketchpw", "sagacreature", "prepare", "extendedartprepare", "omen", "m15leveler", "m15mutate", "prototype", "extendedartub", "extendedartubland", "extendedartubvehicle", "extendedartvehicle", "m15borderlesslight", "m15fullartlandub", "m15borderlesstextless", "sourcematerial", "tdmclan", "class", "case", "classnyx", "casenyx"].includes(t)));
    const keyOf = (template: string, colorKey: string, over: Record<string, unknown> = {}) =>
      resolveHoloStamp(getFrameProfile(template), { stamp: "oval" }, facts({ colorKey, colors: [colorKey === "c" ? "colorless" : "blue"], ...over }))?.notch.path ?? null;
    expect(keyOf("m15", "w")).toBe("/frames/m15holostamp/w.png");
    expect(keyOf("m15", "c")).toBe("/frames/m15holostamp/c.png");
    expect(keyOf("m15artifact", "c", { cardType: "artifact" })).toBe("/frames/m15holostamp/a.png");
    expect(keyOf("m15artifact", "u", { cardType: "artifact" })).toBe("/frames/m15holostamp/u.png");
    expect(keyOf("m15land", "c", { cardType: "land" })).toBe("/frames/m15holostamp/l.png");
    expect(keyOf("m15land", "g", { cardType: "land" })).toBe("/frames/m15holostamp/g.png");
    expect(keyOf("m15snow", "r")).toBe("/frames/m15holostamp/r.png");
    expect(keyOf("m15snowland", "c", { cardType: "land" })).toBe("/frames/m15holostamp/l.png");
    for (const k of ["w", "u", "b", "r", "g", "m", "c"]) expect(keyOf("m15devoid", k), k).toBe("/frames/m15holostamp/c.png");
    expect(keyOf("m15pw", "c", { cardType: "planeswalker" })).toBe("/frames/m15pwholostamp/c.png");
    expect(keyOf("m15pw", "m", { cardType: "planeswalker" })).toBe("/frames/m15pwholostamp/m.png");
    expect(keyOf("m15pwdfcfront", "g", { cardType: "planeswalker" })).toBe("/frames/m15pwholostamp/g.png");
    for (const back of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"]) expect(keyOf(back, "g", { cardType: "planeswalker" }), back).toBeNull();
    // No notch: nothing, never a stand-in.
    expect(keyOf("m15token", "g", { cardType: "creature" })).toBeNull();
    expect(keyOf("emblem", "c")).toBeNull();
    expect(keyOf("extendedart", "w")).toBeNull();
    expect(keyOf("adventure", "w")).toBeNull();
    // The borderless family's own pieces (4.9d).
    expect(keyOf("m15borderless", "w")).toBe("/frames/m15borderlessholostamp/w.png");
    // …and the borderless walkers' (owner Round 70), the tall frame's the same.
    expect(keyOf("m15borderlesspw", "w", { cardType: "planeswalker" })).toBe("/frames/m15borderlesspwholostamp/w.png");
    expect(keyOf("m15borderlesspwtall", "c", { cardType: "planeswalker" })).toBe("/frames/m15borderlesspwholostamp/c.png");
    expect(keyOf("m15borderlessartifact", "c", { cardType: "artifact" })).toBe("/frames/m15borderlessholostamp/a.png");
    expect(keyOf("m15borderlessland", "c", { cardType: "land" })).toBe("/frames/m15borderlesslandholostamp/c.png");
    // The Room's ONE piece under every key (4.27 Room PR 2), its oval turned.
    for (const k of ["w", "u", "b", "r", "g", "m", "c"]) expect(keyOf("room", k, { cardType: "enchantment" }), k).toBe("/frames/roomholostamp/k.png");
    const roomStamp = resolveHoloStamp(getFrameProfile("room"), { stamp: "auto" }, facts({ colorKey: "u", colors: ["blue"], cardType: "enchantment", rarity: "rare" }))!;
    expect(roomStamp.turned).toBe(true);
    expect(resolveHoloStamp(m15, { stamp: "auto" }, facts({ rarity: "rare" }))!.turned).toBeUndefined();
  });

  it("resolves the frame's own oval and keep-out, and the art rect; a pair master draws the pair's notch in either dress", () => {
    const stamp = resolveHoloStamp(m15, { stamp: "auto" }, facts({ rarity: "mythic" }))!;
    expect(stamp).toMatchObject({ shape: "oval", oval: M15_HOLO_STAMP_OVAL, keepOut: M15_HOLO_STAMP_KEEP_OUT, artRect: holoStampArtRect(M15_HOLO_STAMP_OVAL) });
    expect(stamp.notch).toEqual(resolveFrameOverlays(m15, { stamp: "auto" }, facts({ rarity: "mythic" })).find((o) => o.anatomy === "holoStamp"));
    expect(resolveHoloStamp(m15, { stamp: "auto" }, facts({ rarity: "common" }))).toBeNull();
    expect(resolveHoloStamp(m15, { stamp: "none" }, facts({ rarity: "mythic" }))).toBeNull();
    expect(resolveHoloStamp(m15, {}, facts({ rarity: "mythic" }))).toBeNull();
    expect(resolveHoloStamp(m15, { stamp: "oval" }, facts({ rarity: "common" }))?.shape).toBe("oval");
    // An imported "triangle" on an oval frame draws the frame's oval.
    expect(resolveHoloStamp(m15, { stamp: "triangle" }, facts())?.shape).toBe("oval");
    // The two-colour look asks for the pair's notch (the 4.9c follow-up,
    // owner round 26): the pair key in printed order whatever the identity's
    // order, on BOTH dresses — one piece per pair, since the split and the
    // hybrid master hold the same bar under the notch — and on every
    // template with pair masters; drawn gold (the switch off) it keeps "m".
    const pair = facts({ colors: ["white", "blue"], cost: "{W}{U}", colorKey: "m" });
    expect(resolveHoloStamp(m15, { stamp: "oval", twoColor: true }, pair)?.notch).toEqual({
      anatomy: "holoStamp",
      rect: M15_HOLO_STAMP.rect,
      key: "wu",
      path: "/frames/m15holostamp/wu.png",
    });
    expect(resolveHoloStamp(m15, { stamp: "auto", twoColor: true }, facts({ colors: ["blue", "white"], cost: "{W/U}{W/U}", colorKey: "m" }))?.notch.key).toBe("wu");
    expect(resolveHoloStamp(m15, { stamp: "oval", twoColor: false }, pair)?.notch.key).toBe("m");
    expect(resolveHoloStamp(m15, { stamp: "auto", twoColor: true }, facts({ ...pair, rarity: "common" }))).toBeNull();
    expect(resolveHoloStamp(m15, { stamp: "oval", twoColor: true }, facts({ ...pair, rarity: "common" }))?.notch.key).toBe("wu");
    for (const p of TWO_COLOR_PAIRS) {
      const colors = pairColorIdentity(p);
      const cost = `{${p[0].toUpperCase()}}{${p[1].toUpperCase()}}`;
      expect(resolveHoloStamp(m15, { stamp: "oval", twoColor: true }, facts({ colors, cost, colorKey: "m" }))?.notch.key, p).toBe(p);
      expect(resolveHoloStamp(getFrameProfile("m15artifact"), { stamp: "oval", twoColor: true }, facts({ colors, cost, colorKey: "m", cardType: "artifact" }))?.notch.key, `artifact ${p}`).toBe(p);
      expect(resolveHoloStamp(getFrameProfile("m15land"), { stamp: "oval", twoColor: true }, facts({ colors, cost: null, colorKey: "m", cardType: "land" }))?.notch.key, `land ${p}`).toBe(p);
      // The snow pairs (4.6f wave 2c): the same pieces — m15snow's and
      // m15snowland's bar under the notch is m15's pair bar.
      expect(resolveHoloStamp(getFrameProfile("m15snow"), { stamp: "oval", twoColor: true }, facts({ colors, cost, colorKey: "m", supertype: "Snow" }))?.notch.path, `snow ${p}`).toBe(`/frames/m15holostamp/${p}.png`);
      expect(resolveHoloStamp(getFrameProfile("m15snowland"), { stamp: "oval", twoColor: true }, facts({ colors, cost: null, colorKey: "m", cardType: "land", supertype: "Snow" }))?.notch.path, `snow land ${p}`).toBe(`/frames/m15holostamp/${p}.png`);
    }
    // A two-colour LAND on m15 wears no pair (twoColorFits): the gold notch.
    expect(resolveHoloStamp(m15, { stamp: "oval", twoColor: true }, facts({ ...pair, cost: null, cardType: "land" }))?.notch.key).toBe("m");
    // The slot publishes exactly the nine bars and the ten pairs.
    expect([...M15_HOLO_STAMP.keys]).toEqual(["w", "u", "b", "r", "g", "m", "a", "l", "c", ...TWO_COLOR_PAIRS]);
    expect(resolveHoloStamp(m15, { stamp: "oval" }, facts({ colors: ["white", "blue", "black"], cost: "{W}{U}{B}", colorKey: "m" }))?.notch.key).toBe("m");
    // The walker: its own oval, 7 px higher, and keep-out.
    const walker = resolveHoloStamp(getFrameProfile("m15pw"), { stamp: "auto" }, facts({ cardType: "planeswalker", rarity: "mythic", colorKey: "w", colors: ["white"] }))!;
    expect(walker).toMatchObject({ oval: M15PW_HOLO_STAMP_OVAL, keepOut: M15PW_HOLO_STAMP_KEEP_OUT });
    expect(walker.notch.path).toBe("/frames/m15pwholostamp/w.png");
  });

  it("the crown's and the stamp's overlays draw together, in the slot order, each under its own rule", () => {
    const both = resolveFrameOverlays(m15, { crown: true, stamp: "auto" }, facts({ supertype: "Legendary", rarity: "rare", colorKey: "b" }));
    expect(both.map((o) => [o.anatomy, o.key])).toEqual([
      ["crown", "b"],
      ["holoStamp", "b"],
    ]);
    // A Legendary common: the crown alone; a non-legendary rare: the stamp alone.
    expect(resolveFrameOverlays(m15, { crown: true, stamp: "auto" }, facts({ supertype: "Legendary", rarity: "common" })).map((o) => o.anatomy)).toEqual(["crown"]);
    expect(resolveFrameOverlays(m15, { crown: true, stamp: "auto" }, facts({ rarity: "rare" })).map((o) => o.anatomy)).toEqual(["holoStamp"]);
  });
});

describe("the owner rule through the plumbing", () => {
  it("a new card starts on auto where the frame has the notch; the save drops the key elsewhere", () => {
    expect(anatomyDefaults("m15").stamp).toBe("auto");
    expect(anatomyDefaults("m15pw").stamp).toBe("auto");
    expect(anatomyDefaults("m15token")).not.toHaveProperty("stamp");
    expect(anatomyDefaults("emblem")).not.toHaveProperty("stamp");
    expect(anatomyDefaults("extendedart")).not.toHaveProperty("stamp");
    expect(anatomyDefaults("m15borderless").stamp).toBe("auto");
    expect(newCardFrameStyle({ template: "m15" } as FrameStyle, "creature").stamp).toBe("auto");
    expect(newCardFrameStyle({ template: "m15", stamp: "none" } as FrameStyle, "creature").stamp).toBe("none");
    expect(newCardFrameStyle({ template: "m15", stamp: "triangle" } as FrameStyle, "creature").stamp).toBe("triangle");
    expect(anatomyDefaults("m15borderlesspw").stamp).toBe("auto");
    // (The LOTR ring has its notch since TODO 4.11: avatar stands in for an
    // MSE showcase without one.)
    for (const template of ["m15token", "emblem", "extendedart", "saga", "avatar"] as const) {
      expect(normalizeAnatomy({ template, stamp: "oval" } as FrameStyle, template, "creature"), template).toEqual({ template });
      expect(newCardFrameStyle({ template, stamp: "auto" } as FrameStyle, "creature"), template).not.toHaveProperty("stamp");
    }
    // A stored card that names no key stays the same object.
    const untouched: FrameStyle = { template: "m15", finish: "regular" };
    expect(normalizeAnatomy(untouched, "m15", "creature")).toBe(untouched);
  });

  it("a remix keeps the parent's explicit value; a key-less parent's remix starts on auto", () => {
    expect(storedAnatomyOf({ template: "m15", stamp: "none" })).toEqual({ stamp: "none" });
    expect(storedAnatomyOf({ template: "m15", stamp: "oval" })).toEqual({ stamp: "oval" });
    expect(storedAnatomyOf({ template: "m15" })).toEqual({});
    expect(storedAnatomyOf({ stamp: "acorn" })).toEqual({});
    expect(storedAnatomyOf({ stamp: true })).toEqual({});
  });

  it("an edit's patch merges the switch over the stored style and normalises it to the stored template", () => {
    const stored = { frameStyle: { template: "m15", finish: "foil", collector: "2023" }, colorIdentity: ["red"] as const, cardType: "creature" };
    expect(applyFrameAnatomyPatch(stored, { stamp: "none" })).toEqual({ ok: true, frameStyle: { ...stored.frameStyle, stamp: "none" }, colorIdentity: null });
    expect(applyFrameAnatomyPatch(stored, { stamp: "auto" })).toEqual({ ok: true, frameStyle: { ...stored.frameStyle, stamp: "auto" }, colorIdentity: null });
    // On a frame without the notch the key is dropped, whatever the patch.
    const extended = { ...stored, frameStyle: { template: "extendedart" } };
    expect(applyFrameAnatomyPatch(extended, { stamp: "oval" })).toEqual({ ok: true, frameStyle: { template: "extendedart" }, colorIdentity: null });
    // A patch that names no stamp leaves a stored one alone.
    const stamped = { ...stored, frameStyle: { template: "m15", stamp: "oval" } };
    expect(applyFrameAnatomyPatch(stamped, { crown: true })).toEqual({ ok: true, frameStyle: { template: "m15", stamp: "oval", crown: true }, colorIdentity: null });
  });

  it("imports follow the printing: oval, triangle or none — always named, never auto", () => {
    expect(importedAnatomy({ printed_stamp: "oval" }, "m15").style).toEqual({ stamp: "oval" });
    expect(importedAnatomy({ printed_stamp: "triangle" }, "m15").style).toEqual({ stamp: "triangle" });
    expect(importedAnatomy({ printed_stamp: "none" }, "m15").style).toEqual({ stamp: "none" });
    expect(importedAnatomy({}, "m15").style).toEqual({});
    expect(importedFormAnatomy({ stamp: "none" }).stamp).toBe("none");
    expect(importedFormAnatomy({}).stamp).toBe("auto");
    // Dropped at the save where the landed frame has no notch (a stamped
    // SLD token on a token frame, a UB emblem).
    expect(newCardFrameStyle({ template: "m15token", ...importedAnatomy({ printed_stamp: "oval" }, "m15token").style }, "token")).not.toHaveProperty("stamp");
    expect(newCardFrameStyle({ template: "emblem", ...importedAnatomy({ printed_stamp: "triangle" }, "emblem").style }, "emblem")).not.toHaveProperty("stamp");
  });

  it("the schemas take the four values and nothing else", () => {
    for (const stamp of HOLO_STAMP_SWITCH_VALUES) {
      expect(frameStyleSchema.parse({ template: "m15", stamp })).toEqual({ template: "m15", stamp });
      expect(frameAnatomyPatchSchema.parse({ stamp })).toEqual({ stamp });
    }
    for (const bad of [true, false, 1, "acorn", "Oval", "", null, { shape: "oval" }, ["oval"]]) {
      expect(() => frameStyleSchema.parse({ template: "m15", stamp: bad }), JSON.stringify(bad)).toThrow();
      expect(() => frameAnatomyPatchSchema.parse({ stamp: bad }), JSON.stringify(bad)).toThrow();
    }
  });
});

// The Omen frame (TODO 4.27): its page runs down into the arch, so a card
// whose spell's page is in its own colour (4.26) draws the notch built over
// its master WITH that page on it — never the master's own notch, which
// painted the creature's page foot over the other colour's page (the
// independent check of #856: a green creature, a black page, 2,634 px).
describe("the Omen notch follows the page drawn", () => {
  const omen = getFrameProfile("omen");
  const greenCreature = (over: Record<string, unknown> = {}) =>
    facts({ colors: ["green"], cost: "{4}{G}{G}", colorKey: "g", part: { colors: ["black"], cost: "{1}{B}" }, ...over });
  const paths = (style: Parameters<typeof resolveFrameOverlays>[1], f: ReturnType<typeof facts>) =>
    resolveFrameOverlays(omen, style, f).map((o) => `${o.anatomy} ${o.path}`);

  it("keys the notch by both colours where the page is drawn in its own", () => {
    expect(paths({ stamp: "auto", partColor: true }, greenCreature())).toEqual([
      "partPage /frames/omen/page/b.png",
      "holoStamp /frames/omenholostamp/g/page-b.png",
    ]);
    // The stamp resolves through it (the oval is never drawn without it).
    expect(resolveHoloStamp(omen, { stamp: "auto", partColor: true }, greenCreature())?.notch.key).toBe("g/page-b");
  });

  it("keeps the master's own notch wherever no page is drawn over it", () => {
    // The look off: the creature's page, its own notch.
    expect(paths({ stamp: "auto", partColor: false }, greenCreature())).toEqual(["holoStamp /frames/omenholostamp/g.png"]);
    // A spell of the creature's colour: no page overlay, the master's notch.
    expect(paths({ stamp: "auto", partColor: true }, greenCreature({ part: { colors: ["green"], cost: "{1}{G}" } }))).toEqual([
      "holoStamp /frames/omenholostamp/g.png",
    ]);
    // No stamp: the page alone.
    expect(paths({ stamp: "none", partColor: true }, greenCreature())).toEqual(["partPage /frames/omen/page/b.png"]);
  });

  it("follows the page's own key: a two-colour spell's gold page, a gold creature's other page", () => {
    // A two-colour spell's page is gold (OMEN_PAGE's keyMap).
    expect(paths({ stamp: "oval", partColor: true }, greenCreature({ part: { colors: ["white", "blue"], cost: "{W}{U}" } }))).toEqual([
      "partPage /frames/omen/page/m.png",
      "holoStamp /frames/omenholostamp/g/page-m.png",
    ]);
    // YTDM #26's shape: a gold creature, a mono page.
    expect(paths({ stamp: "oval", partColor: true }, greenCreature({ colors: ["green", "white"], colorKey: "m", part: { colors: ["white"], cost: "{W}" } }))).toEqual([
      "partPage /frames/omen/page/w.png",
      "holoStamp /frames/omenholostamp/m/page-w.png",
    ]);
  });

  it("publishes every pair the page can draw, and no other profile keys a notch by its page", () => {
    const slot = (omen.overlays ?? []).find((s) => s.anatomy === "holoStamp");
    const page = (omen.overlays ?? []).find((s) => s.anatomy === "partPage");
    const keys = ["w", "u", "b", "r", "g", "m", "c"];
    expect(slot?.keys).toEqual([...keys, ...keys.flatMap((k) => keys.filter((p) => p !== k).map((p) => `${k}/page-${p}`))]);
    expect(page?.keys).toEqual(keys);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const keyed = (getFrameProfile(template).overlays ?? []).some((s) => s.anatomy === "holoStamp" && s.pageKeyed === true);
      expect(keyed, template).toBe(template === "omen");
    }
  });
});
