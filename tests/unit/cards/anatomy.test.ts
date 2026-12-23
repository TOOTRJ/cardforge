import { describe, expect, it } from "vitest";
import {
  NEW_CARD_ANATOMY,
  TWO_COLOR_PAIRS,
  anatomyDefaults,
  applyFrameAnatomyPatch,
  frameAnatomyOf,
  importedAnatomy,
  newCardFrameStyle,
  normalizeAnatomy,
  pairColorIdentity,
  plateKeyFor,
  qualifiesForCrown,
  resolveFrameOverlays,
  resolveTwoColor,
  twoColorDressOf,
  twoColorFromCost,
  twoColorPairOf,
  offersTwoColor,
  importedFormAnatomy,
  twoColorFits,
  crownKeyOf,
  crownedMasterKey,
} from "@/lib/cards/anatomy";
import { templateSupportsKind } from "@/lib/creator/card-kinds";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { ADVENTURE_CROWN, ARCH_TOKEN_CROWN, M15_CROWN, SAGA_CROWN, getFrameProfile, profileOffersRulesAlign, type FrameOverlaySlot, type FrameProfile } from "@/lib/cards/template-layout";
import { parseFrameProfileOverride } from "@/lib/cards/profile-override";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.6.0 — the anatomy switches' pure rules (lib/cards/anatomy.ts). The
// owner rule (2026-09-29, PR #418): the legendary crown and the two-colour
// frame are ADDITIONS, opt-in per card — drawn only when the card's switch
// is exactly `true`; a stored card (no key) keeps its look; a new card
// starts on; imports follow the printing; a save drops a switch its
// template can't draw. The colour PAIR is stored card data (exactly two
// WUBRG words), never derived from the cost at render; the DRESS is print's
// for the cost (design 2026-09-29 §1.2).
// ---------------------------------------------------------------------------

const WORD: Record<string, ColorIdentity> = { w: "white", u: "blue", b: "black", r: "red", g: "green" };

/** A 4.6a-shaped crown slot (the numbers are the design's band). */
const CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 19.52 },
  assetPathTemplate: "/frames/m15crown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c", ...TWO_COLOR_PAIRS],
};

type Anatomical = Pick<FrameProfile, "overlays" | "twoColorMasters" | "crownMasters">;
const m15Like: Anatomical = { overlays: [CROWN], twoColorMasters: ["split", "hybrid"] };
const artifactLike: Anatomical = { overlays: [{ ...CROWN, keyMap: { c: "a" } }], twoColorMasters: ["split"] };
const landLike: Anatomical = { overlays: [{ ...CROWN, keyMap: { c: "l" } }], twoColorMasters: ["split"] };
/** A 4.6f-shaped profile: the crown baked into `-legendary` masters. */
const borderlessLike: Anatomical = { crownMasters: true, twoColorMasters: ["split", "hybrid"] };

describe("the colour pair — card data, never the cost", () => {
  it("reads exactly two WUBRG words, in printed order, whatever order they were stored in", () => {
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = [WORD[pair[0]], WORD[pair[1]]];
      expect(twoColorPairOf([a, b]), pair).toBe(pair);
      expect(twoColorPairOf([b, a]), `${pair} reversed`).toBe(pair);
      expect(pairColorIdentity(pair)).toEqual([a, b]);
    }
    expect([...TWO_COLOR_PAIRS]).toEqual(["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]);
  });

  it("ignores the multicolor token (the AI's identities) and the colorless one", () => {
    expect(twoColorPairOf(["blue", "white", "multicolor"])).toBe("wu");
    expect(twoColorPairOf(["green", "multicolor", "white"])).toBe("gw");
    expect(twoColorPairOf(["colorless", "black", "red"])).toBe("br");
  });

  it("is no pair for mono, colourless, plain multicolor or three colours — whatever the cost", () => {
    expect(twoColorPairOf(["black"])).toBeNull();
    expect(twoColorPairOf(["colorless"])).toBeNull();
    expect(twoColorPairOf(["multicolor"])).toBeNull();
    expect(twoColorPairOf([])).toBeNull();
    expect(twoColorPairOf(null)).toBeNull();
    expect(twoColorPairOf(["white", "blue", "black"])).toBeNull();
    expect(twoColorPairOf(["white", "white"])).toBeNull();
  });

  it("pre-fills from a cost that spans exactly two colours (the Two colours row), and only then", () => {
    expect(twoColorFromCost("{1}{W}{U}")).toBe("wu");
    expect(twoColorFromCost("{U}{W}")).toBe("wu");
    expect(twoColorFromCost("{G/W}{G/W}")).toBe("gw");
    expect(twoColorFromCost("{1}{B}{B/G}{G}")).toBe("bg");
    expect(twoColorFromCost("{2/W}{2/U}")).toBe("wu");
    expect(twoColorFromCost("{W/P}{U}")).toBe("wu");
    expect(twoColorFromCost("{W/U/P}")).toBe("wu");
    expect(twoColorFromCost("{3}{U}{B}")).toBe("ub");
    expect(twoColorFromCost("{2}{W}")).toBeNull();
    expect(twoColorFromCost("{W}{U}{B}")).toBeNull();
    expect(twoColorFromCost("{3}")).toBeNull();
    expect(twoColorFromCost("{C}{S}{X}")).toBeNull();
    expect(twoColorFromCost("")).toBeNull();
    expect(twoColorFromCost(null)).toBeNull();
  });
});

describe("the cards the two-colour frame is for (the creator's switch; 4.6 review 2026-09-29)", () => {
  /** A nonland card on m15, the frame with both dresses. */
  const ON_M15 = { template: "m15", cardType: "creature" } as const;

  it("a pair, or plain multicolor whose cost spans exactly two colours or none", () => {
    expect(offersTwoColor(["white", "blue"], null, ON_M15)).toBe(true);
    expect(offersTwoColor(["blue", "white", "multicolor"], "{W}{U}", ON_M15)).toBe(true);
    expect(offersTwoColor(["multicolor"], "{2}{B}{G}", ON_M15)).toBe(true);
    expect(offersTwoColor(["multicolor"], "{G/W}{G/W}", ON_M15)).toBe(true);
    expect(offersTwoColor(["multicolor"], null, ON_M15)).toBe(true);
    expect(offersTwoColor(["multicolor"], "—", ON_M15)).toBe(true);
    expect(offersTwoColor(["multicolor"], "{3}", ON_M15)).toBe(true);
  });

  it("never an identity with one or three-plus colour words, a multicolor card whose cost spans one or 3+ colours, or no multicolour at all", () => {
    expect(offersTwoColor(["white", "blue", "black"], "{W}{U}{B}", ON_M15)).toBe(false);
    expect(offersTwoColor(["white", "blue", "black"], "{W}{U}", ON_M15)).toBe(false);
    expect(offersTwoColor(["black"], "{3}{U}{B}", ON_M15)).toBe(false);
    expect(offersTwoColor(["red", "multicolor"], "{1}{R}{G}", ON_M15)).toBe(false);
    expect(offersTwoColor(["multicolor"], "{1}{W}{U}{B}", ON_M15)).toBe(false);
    expect(offersTwoColor(["multicolor"], "{G}{G}", ON_M15)).toBe(false);
    expect(offersTwoColor(["colorless"], null, ON_M15)).toBe(false);
    expect(offersTwoColor([], "{W}{U}", ON_M15)).toBe(false);
    expect(offersTwoColor(null, "{W}{U}", ON_M15)).toBe(false);
  });

  it("never a LAND on a nonland frame — only on the land frame (owner round 17, 2026-09-30)", () => {
    // Shadowwood Hollow / Sunfade Citadel: two-colour lands stored with no
    // template, drawn on m15 — m15's gold-split isn't a land's.
    // The dev seed's Duskmire Thicket (owner pick (c), 2026-09-30) stores
    // its pair the AI's way, with "multicolor" after the two words.
    for (const template of [undefined, null, "m15", "regular", "m15artifact"]) {
      expect(offersTwoColor(["black", "green"], null, { template, cardType: "land" }), String(template)).toBe(false);
      expect(offersTwoColor(["black", "green", "multicolor"], null, { template, cardType: "land" }), String(template)).toBe(false);
      expect(offersTwoColor(["multicolor"], null, { template, cardType: "land" }), String(template)).toBe(false);
    }
    expect(offersTwoColor(["black", "green"], null, { template: "m15land", cardType: "land" })).toBe(true);
    expect(offersTwoColor(["black", "green", "multicolor"], null, { template: "m15land", cardType: "land" })).toBe(true);
    expect(offersTwoColor(["multicolor"], null, { template: "m15land", cardType: "land" })).toBe(true);
    // The same pair on a nonland card keeps the switch on m15 and m15artifact.
    expect(offersTwoColor(["black", "green"], "{B}{G}", { template: undefined, cardType: "creature" })).toBe(true);
    expect(offersTwoColor(["black", "green"], "{B}{G}", { template: "m15artifact", cardType: "artifact" })).toBe(true);
    // A frame with no pair masters offers it to nobody (devoid: its
    // two-colour printings are the gold frame, owner round 20).
    expect(offersTwoColor(["black", "green"], "{B}{G}", { template: "m15devoid", cardType: "creature" })).toBe(false);
    // The snow frames offer it since 4.6f wave 2c — a LAND only on the
    // snow land frame.
    expect(offersTwoColor(["black", "green"], "{B}{G}", { template: "m15snow", cardType: "creature" })).toBe(true);
    expect(offersTwoColor(["black", "green"], null, { template: "m15snowland", cardType: "land" })).toBe(true);
    expect(offersTwoColor(["black", "green"], null, { template: "m15snow", cardType: "land" })).toBe(false);
    // The borderless land offers it since 4.56 (its own land pairs): for a
    // stored pair, the AI's pair + "multicolor", and a plain "multicolor"
    // land, whose pair only the Two colours row can name — never for a mono
    // or a three-colour land. The borderless SPELL frames still refuse a
    // land (their pairs are a nonland's pinline split).
    for (const colors of [["black", "green"], ["black", "green", "multicolor"], ["multicolor"]] as const) {
      expect(offersTwoColor([...colors], null, { template: "m15borderlessland", cardType: "land" }), colors.join()).toBe(true);
      expect(offersTwoColor([...colors], null, { template: "m15borderless", cardType: "land" }), colors.join()).toBe(false);
    }
    expect(offersTwoColor(["green"], null, { template: "m15borderlessland", cardType: "land" })).toBe(false);
    expect(offersTwoColor(["white", "blue", "black"], null, { template: "m15borderlessland", cardType: "land" })).toBe(false);
    expect(offersTwoColor(["colorless"], null, { template: "m15borderlessland", cardType: "land" })).toBe(false);
  });
});

describe("the dress — print's, for the cost", () => {
  it("gold-split for a two-colour cost, a mixed cost and mono-paying hybrids", () => {
    expect(twoColorDressOf("{1}{W}{U}", "creature")).toBe("split"); // FDN #122
    expect(twoColorDressOf("{1}{B}{B/G}{G}", "creature")).toBe("split"); // STX #175
    expect(twoColorDressOf("{G}{G/W}{W}", "creature")).toBe("split"); // MKM #238 Trostani
    expect(twoColorDressOf("{2/W}{2/U}", "instant")).toBe("split"); // twobrid = mono pips
    expect(twoColorDressOf("{W/P}{U/P}", "instant")).toBe("split"); // mono Phyrexian
  });

  it("hybrid when every coloured pip is a two-colour hybrid, or a nonland has no coloured pip", () => {
    expect(twoColorDressOf("{G/W}{G/W}", "creature")).toBe("hybrid"); // TLA #212
    expect(twoColorDressOf("{2}{U/R}{U/R}", "creature")).toBe("hybrid");
    expect(twoColorDressOf("{W/U/P}", "instant")).toBe("hybrid");
    expect(twoColorDressOf(null, "creature")).toBe("hybrid"); // colour indicator, MH2 #186
    expect(twoColorDressOf("", "sorcery")).toBe("hybrid");
    expect(twoColorDressOf("{3}", "artifact")).toBe("hybrid");
  });

  it("a land is the land frame's own split", () => {
    expect(twoColorDressOf(null, "land")).toBe("split");
    expect(twoColorDressOf("{G/W}", "land")).toBe("split");
  });
});

describe("the two-colour look", () => {
  const on = { twoColor: true };
  const gold = { colors: ["white", "blue"] as ColorIdentity[], cost: "{1}{W}{U}", cardType: "creature" };

  it("draws a pair master only when the switch is exactly true, the card stores a pair and the profile has the dress", () => {
    expect(resolveTwoColor(m15Like, on, gold)).toEqual({ pair: "wu", dress: "split", masterKey: "wu" });
    expect(resolveTwoColor(m15Like, on, { ...gold, colors: ["green", "white"], cost: "{G/W}{G/W}" })).toEqual({
      pair: "gw",
      dress: "hybrid",
      masterKey: "gw-h",
    });
    // Absent and false are today's gold frame.
    expect(resolveTwoColor(m15Like, {}, gold)).toBeNull();
    expect(resolveTwoColor(m15Like, null, gold)).toBeNull();
    expect(resolveTwoColor(m15Like, { twoColor: false }, gold)).toBeNull();
    // No stored pair: plain multicolor, mono, three colours.
    expect(resolveTwoColor(m15Like, on, { ...gold, colors: ["multicolor"] })).toBeNull();
    expect(resolveTwoColor(m15Like, on, { ...gold, colors: ["black"], cost: "{3}{U}{B}" })).toBeNull();
    expect(resolveTwoColor(m15Like, on, { ...gold, colors: ["white", "blue", "black"] })).toBeNull();
    // A profile without pair masters: gold.
    expect(resolveTwoColor({}, on, gold)).toBeNull();
    expect(resolveTwoColor(getFrameProfile("tarkirdragon"), on, gold)).toBeNull();
  });

  it("a dress the template has no masters for falls back to its gold-split masters", () => {
    const hybridArtifact = { colors: ["green", "white"] as ColorIdentity[], cost: "{G/W}{G/W}", cardType: "artifact" };
    expect(resolveTwoColor(artifactLike, on, hybridArtifact)).toEqual({ pair: "gw", dress: "split", masterKey: "gw" });
    expect(resolveTwoColor({ twoColorMasters: ["hybrid"] }, on, gold)).toBeNull();
  });

  it("the plate: the colour key, except the hybrid dress's grey 'c'", () => {
    expect(plateKeyFor("m", null, null)).toBe("m");
    expect(plateKeyFor("w", null, null)).toBe("w");
    expect(plateKeyFor("c", null, null)).toBe("c");
    expect(plateKeyFor("m", { pair: "wu", dress: "split", masterKey: "wu" }, null)).toBe("m");
    expect(plateKeyFor("m", { pair: "gw", dress: "hybrid", masterKey: "gw-h" }, null)).toBe("c");
  });

  it("…and a colourless card's on a profile that names it (TODO 4.25: the Universes Beyond extended-art frame's silver artifact 'a'), the hybrid dress keeping the grey 'c'", () => {
    const ub = getFrameProfile("extendedartub");
    expect(ub.colorlessPlateKey).toBe("a");
    expect(plateKeyFor("c", null, ub)).toBe("a");
    // Every other key, and both pair dresses, as on any profile.
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(plateKeyFor(key, null, ub), key).toBe(key);
    expect(plateKeyFor("m", { pair: "wu", dress: "split", masterKey: "wu" }, ub)).toBe("m");
    expect(plateKeyFor("m", { pair: "gw", dress: "hybrid", masterKey: "gw-h" }, ub)).toBe("c");
    // The land frame's colourless land keeps the grey land plate.
    expect(getFrameProfile("extendedartubland").colorlessPlateKey).toBeUndefined();
    expect(plateKeyFor("c", null, getFrameProfile("extendedartubland"))).toBe("c");
    // No other profile names one (the Ravnica City's plate follows its
    // type-dressed master instead: artifactPlateKeys, TODO 4.61 —
    // tests/unit/render/ravnica-city-plate.test.tsx).
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).colorlessPlateKey !== undefined)).toEqual(["extendedartub"]);
  });
});

describe("the crown", () => {
  it("prints on a card whose supertype has the whole word Legendary, never on a walker, token, battle or emblem", () => {
    expect(qualifiesForCrown({ cardType: "creature", supertype: "Legendary" })).toBe(true);
    expect(qualifiesForCrown({ cardType: "artifact", supertype: "legendary Snow" })).toBe(true);
    expect(qualifiesForCrown({ cardType: "land", supertype: "Legendary" })).toBe(true);
    expect(qualifiesForCrown({ cardType: "creature", supertype: "Lengendary" })).toBe(false);
    expect(qualifiesForCrown({ cardType: "creature", supertype: "Legendaryish" })).toBe(false);
    expect(qualifiesForCrown({ cardType: "creature", supertype: null })).toBe(false);
    for (const cardType of ["planeswalker", "token", "battle", "emblem"]) {
      expect(qualifiesForCrown({ cardType, supertype: "Legendary" }), cardType).toBe(false);
    }
  });

  const legendary = (colors: ColorIdentity[], over: Record<string, unknown> = {}) => ({
    colors,
    colorKey: colors.length > 1 ? "m" : ({ white: "w", blue: "u", black: "b", red: "r", green: "g", colorless: "c", multicolor: "m" } as const)[colors[0] ?? "colorless"],
    cost: "{2}{W}",
    cardType: "creature",
    supertype: "Legendary",
    ...over,
  });

  it("draws only with the switch exactly on, keyed by the pinline of the master drawn", () => {
    expect(resolveFrameOverlays(m15Like, { crown: true }, legendary(["white"]))).toEqual([
      { anatomy: "crown", rect: CROWN.rect, key: "w", path: "/frames/m15crown/w.png" },
    ]);
    expect(resolveFrameOverlays(m15Like, {}, legendary(["white"]))).toEqual([]);
    expect(resolveFrameOverlays(m15Like, { crown: false }, legendary(["white"]))).toEqual([]);
    expect(resolveFrameOverlays(m15Like, null, legendary(["white"]))).toEqual([]);
    expect(resolveFrameOverlays(m15Like, { crown: true }, legendary(["white"], { supertype: null }))).toEqual([]);
    expect(resolveFrameOverlays(m15Like, { crown: true }, legendary(["white"], { cardType: "planeswalker" }))).toEqual([]);
    expect(resolveFrameOverlays({}, { crown: true }, legendary(["white"]))).toEqual([]);
  });

  it("a pair drawn gold wears the gold crown; drawn as a pair, the pair's band in both dresses", () => {
    const pair = legendary(["blue", "white"], { cost: "{1}{W}{U}" });
    expect(resolveFrameOverlays(m15Like, { crown: true }, pair)[0].key).toBe("m");
    expect(resolveFrameOverlays(m15Like, { crown: true, twoColor: false }, pair)[0].key).toBe("m");
    expect(resolveFrameOverlays(m15Like, { crown: true, twoColor: true }, pair)[0].key).toBe("wu");
    const hybrid = legendary(["green", "white"], { cost: "{G/W}{G/W}" });
    expect(resolveFrameOverlays(m15Like, { crown: true, twoColor: true }, hybrid)[0]).toMatchObject({
      key: "gw",
      path: "/frames/m15crown/gw.png",
    });
    expect(resolveFrameOverlays(m15Like, { crown: true }, legendary(["white", "blue", "black"]))[0].key).toBe("m");
  });

  it("a colourless artifact's crown is the artifact silver, a colourless land's the land grey; coloured ones keep their colour", () => {
    expect(resolveFrameOverlays(artifactLike, { crown: true }, legendary(["colorless"], { cardType: "artifact" }))[0].key).toBe("a");
    expect(resolveFrameOverlays(artifactLike, { crown: true }, legendary(["blue"], { cardType: "artifact" }))[0].key).toBe("u");
    expect(resolveFrameOverlays(landLike, { crown: true }, legendary(["colorless"], { cardType: "land" }))[0].key).toBe("l");
    expect(resolveFrameOverlays(landLike, { crown: true }, legendary(["green"], { cardType: "land" }))[0].key).toBe("g");
    expect(resolveFrameOverlays(m15Like, { crown: true }, legendary(["colorless"]))[0].key).toBe("c");
  });

  it("a key the slot doesn't publish draws nothing — never a stand-in", () => {
    const monoOnly: Anatomical = { overlays: [{ ...CROWN, keys: ["w"] }] };
    expect(resolveFrameOverlays(monoOnly, { crown: true }, legendary(["red"]))).toEqual([]);
    expect(resolveFrameOverlays(monoOnly, { crown: true }, legendary(["white"]))).toHaveLength(1);
  });
});

describe("what the templates draw (4.6a: the crown; 4.6b: the pair masters; 4.6f: the borderless twins, the extended-art band, the snow band and pairs)", () => {
  /** The entries that draw the crown, in FRAME_TEMPLATE_VALUES order —
   *  since 5.1d the double-faced bodies with a printed legendary face too
   *  (every transform body but the ▼ land back; the modal spell pair). */
  const CROWNED = FRAME_TEMPLATE_VALUES.filter((t) =>
    [
      "m15", "m15land", "m15snowland", "m15artifact", "m15vehicle", "m15nyx", "m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "m15borderless", "m15borderlessartifact", "m15snow", "extendedart", "extendedartland",
      // The textless promo pair (TODO 4.35 follow-up, owner Round 63): the standard band.
      "m15textless", "m15textlessland",
      // The station frame (TODO 4.27a): the parents' crown band on its two entries.
      "m15station", "m15stationland",
      // …and its dresses (step 2): the extended-art band, the borderless twins.
      "extendedartstation", "m15borderlessstation",
      // The Nyx Constellation frame (owner 2026-10-13): the Nyx crown band, its arms faded.
      "nyx",
      // The Lord of the Rings scroll (TODO 4.11): the pack's own crown band, no pairs.
      "lotrscroll",
      // The Zendikar Rising hedron showcase (TODO 4.11): its own crown band, no pairs.
      "fullart",
      // …and the ring (TODO 4.11): the pack's scalloped crown band, no pairs.
      "lotr",
      // …and the MUL Tarkir dragon wings (TODO 4.11): the pack's spikes, its
      // pairs split over the halves (pairCrownOnGold), no pair masters.
      "tarkirdragon",
      // …and the Bloomburrow woodland (TODO 4.11, v69): MSE's leaf crown, no pairs.
      "bloomburrow",
      // …and the Bloomburrow anime (TODO 4.11, v70): MSE's flourish, no pairs (one master).
      "bloomanime",
      // …and the New Capenna Art Deco (TODO 4.11 wave 2): the arch in its
      // crowned twins, no pairs (one gold master: every print is three colours).
      "sncartdeco",
      // …and the MKM dossier (TODO 4.11 wave 2): the pack's torn colour
      // strip, and its pair masters (the colour frames lerped across print's
      // ramp) with the crown's pairs.
      "dossier",
      // …and the Ravnica City (TODO 4.61): the pack's roofline, and its pair
      // masters (the colour frames lerped across print's ramp under the gold
      // parchment) with the crown's pairs.
      "ravnicacity",
      // …and the Dominaria United stained glass (TODO 4.11 wave 2): the
      // pack's glass dome, its pair masters the gold frame with the box split.
      "stainedglass",
      // …and the OTJ Breaking News (TODO 4.11 wave 2): the pack's notched
      // rule, and its pair masters (the colour frames lerped across print's
      // split) with the crown's pairs.
      "breakingnews",
      // …and the Innistrad: Double Feature (TODO 5.9): the pack's crown, the
      // card's whole top (its land dress none: the pack's land crown 404s).
      "doublefeature",
      // …and the Modern Horizons 2 sketch pair (TODO 4.67): the pack's
      // sketched crown, its pairs lerped, and their pair masters.
      "mh2sketch", "mh2sketchartifact",
      "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15mdfcfront", "m15mdfcback",
      // The borderless double-faced bodies (TODO 5.7): the floating crown in their crowned twins.
      "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
      // The double-faced saga front (TODO 5.5 (b)): it draws no crown of its
      // own, but the switch is the CARD's — its back draws it (TLA #117
      // Fire Lord Sozin's legendary back), as the battle's.
      "sagadfcfront",
      // The saga creature's back (TODO 4.5d, part B): the Nyx crown cut round
      // the ▼ well, no pairs.
      "sagacreaturedfcback",
      // The saga frame (TODO 4.6f, owner 2026-11-25): M15's band with its
      // arms faded onto the masters' pinline (sagacrown), and its gold-split
      // pairs (no hybrid saga was printed).
      "saga",
      // The Prepare frame (TODO 4.27): M15's crown band over its M15 title
      // bar (SOS #170 Abigale), no pairs.
      "prepare",
      // …and its extended-art dress (TODO 4.27b): the extended-art band, the pairs.
      "extendedartprepare",
      // The Omen frame (TODO 4.27): M15's crown band, no pairs.
      "omen",
      // The leveler frame (TODO 4.5e): M15's crown band, no pairs.
      "m15leveler",
      // The mutate frame (TODO 4.7's mutate): M15's crown band (IKO #190
      // Illuna) and m15's pairs (IKO #194 Lore Drakkis).
      "m15mutate",
      // The Prototype frame (TODO 4.7): M15's artifact crown band, no pairs.
      "prototype",
      // …and the Universes Beyond extended-art frames (TODO 4.25): the
      // floating Universes Beyond crown band and their twins' pairs.
      "extendedartub", "extendedartubland", "extendedartubvehicle",
      // …and the extended-art Vehicle (TODO 4.5f): extended art's band, the split.
      "extendedartvehicle",
      // …and extended art's Nyx and snow dresses (TODO 4.72): the floating
      // crown with the starfield strip, and extended art's own band.
      "extendedartnyx", "extendedartsnow",
      // The adventure frame (TODO 4.6f, owner 2026-11-22): M15's band with
      // its arms faded onto the masters' pinline, and both pair dresses.
      "adventure",
      // The full-art tokens (TODO 4.48's last pieces): their floating crown
      // band (a Legendary TOKEN draws it there) and their split pairs.
      "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      // …and their Nyx dress (TODO 4.51): the same band, no pairs.
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
      // The 2014–19 arch tokens (TODO 4.53b): one gold band on every height
      // and dress (a Legendary TOKEN draws it there), no pairs.
      "m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall",
      // The battle (TODO 5.5): the switch is the card's and its ▼ back draws
      // it — the battle front itself draws none.
      "battle",
    ].includes(t),
  );
  /** …and the pair masters (the textless promo pair draws none: a pair
   *  wears gold there, under a split crown; the transform land front none: no two-colour land face in print) — and
   *  the borderless land's, which draws pairs and no crown (TODO 4.56), and
   *  the old frames' (TODO 4.6h: the 2003 gold card, the 2003 and 1997
   *  lands — pairs and no crown; `retro` none, its gold cards print one
   *  gold) — and the futureshifted land's (TODO 4.15b: the five duals'
   *  split, no crown). */
  const OLD_FRAME_PAIRED = ["modern", "modernland", "retroland", "retrolandreprint", "futureland", "futurereprint"];
  /** The full-art token's Nyx dress (TODO 4.51): the crown, no pairs (no
   *  two-colour Nyx token is printed). */
  const NYX_TOKENS: readonly string[] = ["m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall"];
  /** The 2014–19 arch tokens (TODO 4.53b): the gold crown, no pairs (no arch
   *  pair master: a two-colour arch token wears gold). */
  const ARCH_TOKENS: readonly string[] = ["m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall"];
  const PAIRED = FRAME_TEMPLATE_VALUES.filter(
    (t): boolean =>
      t === "m15borderlessland" ||
      // The Doctor Who TARDIS (4.11 wave 2): its pair masters, and no crown
      // (its brace is on every print, in the masters).
      t === "tardis" ||
      // The Innistrad: Double Feature land (TODO 5.9): its duals, and no
      // crown (the pack's land crown 404s).
      t === "doublefeatureland" ||
      // The textured saga (TODO 4.5d): its gold-split pairs, and no crown (no
      // legendary textured saga is printed).
      t === "saganyx" ||
      // The Modern Horizons 2 sketch walker (a 4.67 follow-up): its pairs
      // (the hybrid drawing), and no crown (no sketch walker prints one).
      t === "mh2sketchpw" ||
      // The 2015 planeswalker (the walker pairs, 2026-12-09): both pair
      // dresses, and no crown (no 2015-frame walker prints one).
      t === "m15pw" ||
      // The double-faced walker bodies (TODO 5.13g): the split dress, and no
      // crown (a walker prints none).
      t === "m15pwdfcfront" ||
      t === "m15pwdfcbackspark" ||
      t === "m15pwdfcbackleft" ||
      t === "m15pwdfcback" ||
      t === "m15pwmdfcfront" ||
      t === "m15pwmdfcback" ||
      // The Class (TODO 4.5e PR 2): its gold-split pairs, and no crown (no
      // legendary Class is printed).
      t === "class" ||
      OLD_FRAME_PAIRED.includes(t) ||
      // The Strixhaven Mystical Archive (TODO 4.11 wave 2): its pair masters
      // and no crown (no legend prints on it).
      t === "mysticalarchive" ||
      // (The station frame, TODO 4.27a, draws the crown and no pair masters:
      // its entries declare no `twoColorMasters` — and neither does the Nyx
      // Constellation frame, whose two-colour card is the gold master — nor
      // the battle, TODO 5.5: its back draws the crown through the card's
      // switch, but its two-colour back wears the gold master for now; nor
      // the Prepare frame until TODO 4.26 drew its pairs, which it now has;
      // nor the Lord of the Rings scroll, TODO 4.11: its two-colour dress is
      // a follow-up; nor the Zendikar Rising hedron, TODO 4.11: its
      // two-colour card is the gold master; nor the LOTR ring, the scroll's
      // way; nor the MUL Tarkir dragon wings, which split the frame itself,
      // twoColorSplit; nor extended art's snow dress, TODO 4.72: no
      // two-colour extended snow card is printed; nor the Omen frame, TODO
      // 4.27: no two-colour Omen creature is printed in paper; nor the
      // leveler frame, TODO 4.5e: no gold leveler is printed; nor the
      // Prototype frame, TODO 4.7: its frame is the artifact frame under a
      // band, and no two-colour prototype is printed.)
      (CROWNED.includes(t) && t !== "extendedartsnow" && t !== "m15textless" && t !== "m15textlessland" && t !== "m15dfclandfront" && t !== "m15station" && t !== "m15stationland" && t !== "extendedartstation" && t !== "m15borderlessstation" && t !== "nyx" && t !== "lotrscroll" && t !== "fullart" && t !== "lotr" && t !== "tarkirdragon" && t !== "bloomburrow" && t !== "bloomanime" && t !== "sncartdeco" && t !== "battle" && t !== "sagadfcfront" && t !== "sagacreaturedfcback" && t !== "doublefeature" && t !== "omen" && t !== "m15leveler" && t !== "prototype" && !NYX_TOKENS.includes(t) && !ARCH_TOKENS.includes(t)),
  );

  it("the crown and the pair masters on exactly the m15, m15artifact, m15land, borderless, extended-art and snow PROFILES entries — never a profile that spreads them", () => {
    const crowned = FRAME_TEMPLATE_VALUES.filter((t) => frameAnatomyOf(t).crown);
    expect(crowned).toEqual(CROWNED);
    // The extended-art frame draws its floating crown as a band (wave 2b)
    // and, since the TODO 4.7 follow-up (owner Round 63), both pair dresses.
    expect(frameAnatomyOf("extendedart")).toEqual({ crown: true, twoColor: ["split", "hybrid"], collector: false, stamp: false, dfcIcon: false, rulesAlign: true, border: false, listStamp: true });
    const paired = Object.fromEntries(
      FRAME_TEMPLATE_VALUES.filter((t) => frameAnatomyOf(t).twoColor.length > 0).map((t) => [t, frameAnatomyOf(t).twoColor]),
    );
    expect(paired).toEqual({
      // The old frames (4.6h): the split only — a 2003 hybrid card splits
      // the frame body itself, which is not drawn.
      modern: ["split"],
      modernland: ["split"],
      // …and the futureshifted land (TODO 4.15b): the five duals' split.
      futureland: ["split"],
      // …and its 2024 redrawing (TODO 4.15d): the rim split and the hybrid.
      futurereprint: ["split", "hybrid"],
      retroland: ["split"],
      // …and the 1997 frame's reprint look (TODO 4.10e): its land frame's
      // pairs built as retroland's.
      retrolandreprint: ["split"],
      m15: ["split", "hybrid"],
      m15land: ["split"],
      m15snowland: ["split"],
      m15artifact: ["split"],
      // The Vehicle frame (4.5c): m15artifact's split over the bronze frame.
      m15vehicle: ["split"],
      // The Nyx dress (4.7): m15's two dresses over the starfield masters.
      m15nyx: ["split", "hybrid"],
      // The 2015 planeswalker (the walker pairs, 2026-12-09): its rim split,
      // gold and hybrid (tests/unit/frames/walker-pair-masters.test.ts).
      m15pw: ["split", "hybrid"],
      // The mutate frame (4.7's mutate): m15's split under its see-through
      // bars (no hybrid mutate card is printed).
      m15mutate: ["split"],
      // The Universes Beyond frames (4.25): their M15 twins' dresses.
      m15ub: ["split", "hybrid"],
      m15ubartifact: ["split"],
      m15ubland: ["split"],
      m15ubvehicle: ["split"],
      m15borderless: ["split", "hybrid"],
      m15borderlessartifact: ["split"],
      // The borderless land (4.56): the split of its pinline AND box over
      // the grey land bars; a land has no hybrid dress.
      m15borderlessland: ["split"],
      m15snow: ["split"],
      // The extended-art frame (4.7 follow-up, owner Round 63): m15's two
      // dresses over the extended masters; its land dress the land's split.
      extendedart: ["split", "hybrid"],
      extendedartland: ["split"],
      // The Universes Beyond extended-art frames (4.25): their extended
      // twins' dresses over the pack's own masters.
      extendedartub: ["split", "hybrid"],
      extendedartubland: ["split"],
      // …and its Vehicle (a 4.25 follow-up): the split over the bronze frame.
      extendedartubvehicle: ["split"],
      // …and the extended-art Vehicle (4.5f): the split over the bronze frame.
      extendedartvehicle: ["split"],
      // Extended art's Nyx dress (4.72): the gold-split over the gold starfield.
      extendedartnyx: ["split"],
      // The Prepare frame (4.26): m15's two dresses with the page.
      prepare: ["split", "hybrid"],
      // …and its extended-art dress (4.27b): the same masters' lower half.
      extendedartprepare: ["split", "hybrid"],
      // The adventure frame (4.6f): the gold-split (each storybook page and
      // the pinline split) and the hybrid (the spell's page grey).
      adventure: ["split", "hybrid"],
      // The Strixhaven Mystical Archive (4.11 wave 2): the gold frame with
      // the two colours' lines, as STA #59–63 print it.
      mysticalarchive: ["split"],
      // The Dominaria United stained glass (4.11 wave 2): the gold frame, the box split.
      stainedglass: ["split"],
      // The double-faced spell faces (5.1d): the split on every one — the
      // prints split a back's rings and box over its gold bars too — and the
      // hybrid dress on the modal front alone (MH3 #252–261); never the land
      // pair.
      m15dfcfront: ["split"],
      m15dfcback: ["split"],
      m15dfcbackleft: ["split"],
      m15mdfcfront: ["split", "hybrid"],
      m15mdfcback: ["split"],
      // The double-faced walker bodies (TODO 5.13g): the split dress alone —
      // every two-colour walker DFC face prints gold, a transform back has no
      // cost (tests/unit/frames/walker-dfc-pair-masters.test.ts).
      m15pwdfcfront: ["split"],
      m15pwdfcbackspark: ["split"],
      m15pwdfcbackleft: ["split"],
      m15pwdfcback: ["split"],
      m15pwmdfcfront: ["split"],
      m15pwmdfcback: ["split"],
      // The borderless double-faced bodies (5.7): m15borderless's pinline split.
      m15borderlessdfcfront: ["split"],
      m15borderlessdfcback: ["split"],
      m15borderlessmdfcfront: ["split"],
      m15borderlessmdfcback: ["split"],
      // The full-art tokens (4.48): the central split; a token has no cost,
      // so no hybrid dress.
      m20token: ["split"],
      m20tokentext: ["split"],
      m20tokentall: ["split"],
      m20tokenartifact: ["split"],
      m20tokenartifacttext: ["split"],
      m20tokenartifacttall: ["split"],
      // The MKM dossier (4.11 wave 2): the pack's two colour frames lerped
      // across print's ramp; no hybrid printing.
      dossier: ["split"],
      // The Doctor Who TARDIS (4.11 wave 2): the pack's two colour frames
      // and braces lerped across a span of identical pixels; no hybrid
      // printing.
      tardis: ["split"],
      // The Ravnica City (4.61): the pack's two colour frames lerped across
      // print's ramp; no hybrid printing.
      ravnicacity: ["split"],
      // The OTJ Breaking News (4.11 wave 2): the same, across print's split.
      breakingnews: ["split"],
      // The saga (4.6f): the gold-split, the ribbon in its two colours; no
      // hybrid saga was printed.
      saga: ["split"],
      // …and its textured look (TODO 4.5d): the same dress, printed (EOC
      // #52, MSH #203 …); no crown (no legendary textured saga printed).
      saganyx: ["split"],
      // The Innistrad: Double Feature land (TODO 5.9): the duals' split
      // pinline (every two-colour DBL spell prints gold: no pairs there).
      doublefeatureland: ["split"],
      // The Modern Horizons 2 sketch (TODO 4.67): both dresses on the spell
      // frame (#375 Ravenous Squirrel the hybrid one), the gold-split on its
      // artifact dress (the gold bars over the artifact field).
      mh2sketch: ["split", "hybrid"],
      mh2sketchartifact: ["split"],
      // …and its walker (a 4.67 follow-up): the split dress, drawn from the
      // pack's hybrid pair masters (#368 Grist, gold, prints that drawing).
      mh2sketchpw: ["split"],
      // The Class (TODO 4.5e PR 2): the gold-split (the paper and the pinline
      // split); no hybrid Class on paper, no two-colour Case.
      class: ["split"],
    });
    // The borderless frames draw their crown from the crowned twins, not a
    // band (4.6f): no crown slot, crownMasters set. (Their one overlay is
    // the stamp's notch since 4.9d: STAMP_TEMPLATES below.)
    for (const t of ["m15borderless", "m15borderlessartifact"]) {
      expect((getFrameProfile(t).overlays ?? []).filter((slot) => slot.anatomy === "crown"), t).toEqual([]);
      expect(getFrameProfile(t).crownMasters, t).toBe(true);
    }
    // The snow pair (4.6f, wave 2c) draw the STANDARD band — the slot on
    // their entries, never on M15SNOW / M15SNOWLAND — with the colourless
    // card's crown the artifact silver on m15snow (its c master is CC's snow
    // artifact frame) and the land grey on m15snowland, as on m15land.
    // (Beside the holofoil stamp's notch since 4.9c: STAMP_TEMPLATES below.)
    expect(getFrameProfile("m15snow").overlays?.filter((slot) => slot.anatomy === "crown")).toEqual([{ ...M15_CROWN, keyMap: { c: "a" } }]);
    expect(getFrameProfile("m15snowland").overlays?.filter((slot) => slot.anatomy === "crown")).toEqual([{ ...M15_CROWN, keyMap: { c: "l" } }]);
    // The borderless land spreads M15BORDERLESS and declares its OWN pairs
    // on its entry (4.56) — the land's, like m15land's — with no crown
    // (no crowned twin); the collector slot and the stamp's notch since
    // 4.9d.
    expect(frameAnatomyOf("m15borderlessland")).toEqual({ crown: false, twoColor: ["split"], collector: true, stamp: true, dfcIcon: false, rulesAlign: true, border: false, nicknamePlate: true });
    expect(getFrameProfile("m15borderlessland").twoColorForLands).toBe(true);
    expect(getFrameProfile("m15borderlessland").crownMasters).toBeUndefined();
    expect(getFrameProfile("m15borderlessland").overlays?.map((slot) => slot.anatomy)).toEqual(["holoStamp"]);
    // Every other profile that spreads M15 / M15LAND / M15BORDERLESS draws
    // neither: m15devoid (no crown and no pairs by the owner's round-20
    // call: its two-colour printings ARE the gold frame) / the layouts /
    // the showcases spread M15 (the layouts' crowns and pairs are 4.6f's);
    // planeswalkers and tokens none here.
    // (The collector line's slot — 4.9b — is on the devoid entry; the rest
    // draw none of the three. extendedart draws the crown alone, wave 2b:
    // checked above.)
    // (…and the holofoil stamp's notch, 4.9c, on the devoid entry too:
    // STAMP_TEMPLATES below.)
    expect(frameAnatomyOf("m15devoid")).toEqual({ crown: false, twoColor: [], collector: true, stamp: true, dfcIcon: false, rulesAlign: true, border: false, listStamp: true });
    // The adventure (4.6f, owner 2026-11-22) draws its own crown band and
    // both pair dresses, beside the spell's page in its own colour (TODO
    // 4.26: the `partPage` slot); the saga (4.6f, owner 2026-11-25) its own
    // crown band and the gold-split pairs.
    expect(frameAnatomyOf("adventure")).toEqual({ crown: true, twoColor: ["split", "hybrid"], collector: false, stamp: false, dfcIcon: false, rulesAlign: profileOffersRulesAlign(getFrameProfile("adventure")), border: false, partColor: true, listStamp: true });
    expect(getFrameProfile("adventure").overlays?.filter((slot) => slot.anatomy === "crown")).toEqual([ADVENTURE_CROWN]);
    expect(frameAnatomyOf("saga")).toEqual({ crown: true, twoColor: ["split"], collector: false, stamp: false, dfcIcon: false, rulesAlign: profileOffersRulesAlign(getFrameProfile("saga")), border: false, listStamp: true });
    expect(getFrameProfile("saga").overlays?.filter((slot) => slot.anatomy === "crown")).toEqual([SAGA_CROWN]);
    // The Expeditions (TODO 4.11 wave 1) print the collector line — and,
    // since TODO 4.76, The List's stamp in their black border — nothing else
    // a card switches on.
    for (const t of ["expeditionland", "expeditionlandbfz"]) {
      expect(frameAnatomyOf(t), t).toEqual({ crown: false, twoColor: [], collector: true, stamp: false, dfcIcon: false, rulesAlign: true, border: false, listStamp: true });
    }
    expect(frameAnatomyOf("m15pw").crown).toBe(false);
    // The arch tokens (TODO 4.53b) draw their own gold crown band and no pairs.
    for (const t of ARCH_TOKENS) {
      expect(frameAnatomyOf(t).crown, t).toBe(true);
      expect(frameAnatomyOf(t).twoColor, t).toEqual([]);
      expect(getFrameProfile(t).overlays, t).toEqual([ARCH_TOKEN_CROWN]);
    }
    // A legacy template draws the m15 frame, so it draws m15's crown and pairs.
    expect(frameAnatomyOf("regular")).toEqual(frameAnatomyOf("m15"));
  });

  /** The entries with the holofoil stamp's notch (4.9c, wave 1). */
  // …and the station frame's two entries (TODO 4.27a): the parents' notch; the Universes Beyond three (4.25): the triangle's.
  // …and the borderless family (4.9d): its own lifted arch, its walkers too (owner Round 70).
  // …and the Lord of the Rings scroll (4.11): the pack's own triangle piece.
  const STAMP_TEMPLATES = ["m15", "m15land", "m15snowland", "m15artifact", "m15vehicle", "m15nyx", "m15station", "m15stationland", "extendedartstation", "m15borderlessstation", "m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "m15borderless", "m15borderlessartifact", "m15borderlessland", "m15borderlesspw", "m15borderlesspwtall", "m15snow", "m15devoid", "m15pw", "m15pwtall", "extendedartpw", "lotrscroll",
    // …and the Zendikar Rising hedron showcase (TODO 4.11): the notch split off its own masters.
    "fullart",
    // …and the saga creature (TODO 4.5d): the Universes Beyond triangle's piece.
    "sagacreature",
    // …and the Lord of the Rings ring (4.11): the pack's own triangle piece.
    "lotr",
    // …and the MUL Tarkir dragon wings (4.11): the pack's own oval piece.
    "tarkirdragon",
    // …and the Tarkir draconic (4.11): MSE's own stamp per key.
    "tarkirdraconic",
    // …and the Bloomburrow woodland (4.11, v69): MSE's own, on the coloured well.
    "bloomburrow",
    // …and the Bloomburrow anime (4.11, v70): MSE's own, on its footer's well.
    "bloomanime",
    // …and the New Capenna Art Deco (4.11 wave 2): its own lifted gold rim.
    "sncartdeco",
    // …and the Prepare frame and its extended-art dress (4.27b): its own lifted foot.
    "prepare", "extendedartprepare",
    // …and the Omen frame (4.27): its page's foot and the creature box's, lifted.
    "omen",
    // …and the leveler frame (4.5e): M15's notch over its M15 bottom bar.
    "m15leveler",
    // …and the mutate frame (4.7's mutate): the same.
    "m15mutate",
    // …and the Prototype frame (4.7): the artifact's notch under every band.
    "prototype",
    // …and the D&D Sourcebook (4.11 wave 2): the pack's own oval piece.
    "dndsourcebook",
    // …and the MKM dossier (4.11 wave 2): the pack's one oval piece.
    "dossier",
    // …and the Enchanting Tales (4.11 wave 2): the pack's own oval piece per colour.
    "enchantingtales",
    // …and the Dominaria United stained glass (4.11 wave 2): the pack's own
    // arch, split off every master and pair master.
    "stainedglass",
    // …and the Strixhaven Mystical Archive (4.11 wave 2): our own black arch.
    "mysticalarchive",
    // …and the Doctor Who TARDIS (4.11 wave 2): the pack's one trapezoid, the Universes Beyond hole.
    "tardis",
    // …and the Ravnica City (4.61): the pack's one arch.
    "ravnicacity",
    // …and the OTJ Breaking News (4.11 wave 2): the pack's one oval tab.
    "breakingnews",
    // …and the Universes Beyond extended-art frames (4.25): the triangle on the pack's own piece.
    "extendedartub", "extendedartubland", "extendedartubvehicle",
    // …and the extended-art Vehicle (TODO 4.5f): m15vehicle's notch (c → a).
    "extendedartvehicle",
    // …and the Innistrad: Double Feature's (TODO 5.9): the pack's arch, the
    // land's per colour.
    "doublefeature", "doublefeatureland",
    // …and the borderless light box (TODO 4.37): the borderless arch lifted from its own masters.
    "m15borderlesslight",
    // …and the Universes Beyond full-art basic (4.25 / 4.39): the pack's one
    // black notch under the type bar, the Universes Beyond hole.
    "m15fullartlandub",
    // …and the borderless textless frame's (TODO 4.37): its black bar lifted into the dome.
    "m15borderlesstextless",
    // …and the source-material frame's (TODO 4.36): its black bar lifted into the dome.
    "sourcematerial",
    // …and the clan showcase's (TODO 4.36 part B): the source-material
    // piece, by reference, on its black body.
    "tdmclan",
    // …and the Modern Horizons 2 sketch pair's (TODO 4.67): each master's own
    // foot lifted along print's arch.
    "mh2sketch", "mh2sketchartifact",
    // …and its walker's (a 4.67 follow-up): its foot along the walkers' arch.
    "mh2sketchpw",
    // …and the Class and Case frames' (TODO 4.5e PR 2): the black border
    // risen into the frame's foot (and their textured looks', PR 3).
    "class", "case", "classnyx", "casenyx",
    // …and the transform planeswalker FRONT (TODO 5.13b): m15pw's notch
    // (INR #197 / ECL #61 print it); its backs carry none.
    "m15pwdfcfront",
    // …and the Room (TODO 4.27, Room PR 2): the black border risen into the
    // left body's field strip, the oval upright on the left border — and
    // its borderless dress (Room PR 2b): the same piece on the same border.
    "room", "m15borderlessroom"];

  it("the stamp's notch on exactly the seven wave-1 entries (4.9c): the M15 family's bordered frames and the walker, never a token, an emblem or a profile that spreads them", () => {
    expect(FRAME_TEMPLATE_VALUES.filter((t) => frameAnatomyOf(t).stamp)).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => STAMP_TEMPLATES.includes(t)));
    for (const t of ["m15token", "m15tokenartifact", "m15tokentext", "m15tokenartifacttext", "emblem", "extendedart", "adventure"]) {
      expect(frameAnatomyOf(t).stamp, t).toBe(false);
    }
  });

  it("a save keeps each switch only where the template draws it; a new card starts with each drawn switch on", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const crown = CROWNED.includes(template);
      const pair = PAIRED.includes(template);
      // The collector line's keys (4.9b) ride the same rule on the slotted
      // templates, the stamp's (4.9c) on the notched ones.
      const line = (COLLECTOR_TEMPLATES as readonly string[]).includes(template) ? { collector: "off" as const } : {};
      const stamp = STAMP_TEMPLATES.includes(template) ? { stamp: "auto" as const } : {};
      // …and the transform icon family's default (`arrows`, TODO 5.2) on the
      // two transform FRONT bodies, the templates that draw it.
      // (…and the double-faced saga front, TODO 5.5 (b).)
      // (…and the transform planeswalker front, TODO 5.13b.)
      const family = template === "m15dfcfront" || template === "m15dfclandfront" || template === "m15borderlessdfcfront" || template === "sagadfcfront" || template === "m15pwdfcfront" ? { dfcIcon: "arrows" as const } : {};
      // …and each part in its own colour (TODO 4.26) on split, aftermath
      // and the Prepare frame (…and the Omen page and the Room's doors, TODO 4.27).
      // (…and the Modern Horizons 2 sketch aftermath, TODO 4.67 follow-up.)
      const part = template === "split" || template === "fuse" || template === "aftermath" || template === "mh2sketchaftermath" || template === "prepare" || template === "extendedartprepare" || template === "adventure" || template === "omen" || template === "room" || template === "m15borderlessroom" ? { partColor: true as const } : {};
      // …and the borderless nickname plate (TODO 6.3a) on the three
      // borderless entries that declare it (and 6.3c's four, 6.3b's two backs).
      const plate = NICKNAME_PLATE_TEMPLATES.includes(template) ? { nicknamePlate: true as const } : {};
      expect(anatomyDefaults(template), template).toEqual({ ...(crown ? { crown: true } : {}), ...(pair ? { twoColor: true } : {}), ...line, ...stamp, ...family, ...part, ...plate });
      expect(normalizeAnatomy({ template, finish: "foil", crown: true, twoColor: false, stamp: "oval" }, template, "creature"), template).toEqual({
        template,
        finish: "foil",
        ...(crown ? { crown: true } : {}),
        ...(pair ? { twoColor: false } : {}),
        ...(STAMP_TEMPLATES.includes(template) ? { stamp: "oval" } : {}),
      });
      expect(newCardFrameStyle({ template, finish: "regular", ...NEW_CARD_ANATOMY }, "creature"), template).toEqual({
        template,
        finish: "regular",
        ...(crown ? { crown: true } : {}),
        ...(pair ? { twoColor: true } : {}),
        ...line,
        ...stamp,
        ...family,
        ...part,
        ...plate,
      });
    }
    // The AI jobs send no frame_style: the default template (m15) draws both.
    expect(newCardFrameStyle({}, "creature")).toEqual({ crown: true, twoColor: true, collector: "off", stamp: "auto" });
    // A stored card names no switch: nothing to drop, the same object back.
    const untouched: FrameStyle = { template: "m15", finish: "regular" };
    expect(normalizeAnatomy(untouched, "m15", "creature")).toBe(untouched);
    expect(normalizeAnatomy(untouched, "m15devoid", "creature")).toBe(untouched);
    const off: FrameStyle = { template: "m15", finish: "regular", crown: false };
    expect(normalizeAnatomy(off, "m15", "creature")).toBe(off);
  });

  it("the real m15 profile draws print's dress; m15artifact's hybrid falls back to its gold-split", () => {
    const on = { twoColor: true };
    const m15 = getFrameProfile("m15");
    expect(resolveTwoColor(m15, on, { colors: ["white", "blue"], cost: "{1}{W}{U}", cardType: "creature" })).toEqual({
      pair: "wu",
      dress: "split",
      masterKey: "wu",
    });
    expect(resolveTwoColor(m15, on, { colors: ["green", "white"], cost: "{G/W}{G/W}", cardType: "creature" })?.masterKey).toBe("gw-h");
    const artifact = getFrameProfile("m15artifact");
    expect(resolveTwoColor(artifact, on, { colors: ["white", "blue"], cost: "{W/U}{W/U}", cardType: "artifact" })?.masterKey).toBe("wu");
    const land = getFrameProfile("m15land");
    expect(resolveTwoColor(land, on, { colors: ["white", "blue"], cost: null, cardType: "land" })?.masterKey).toBe("wu");
  });

  it("an overlay, pair masters or crowned twins can never come from an admin override (code-owned)", () => {
    expect(parseFrameProfileOverride({ overlays: [CROWN] })).toBeNull();
    expect(parseFrameProfileOverride({ twoColorMasters: ["split"] })).toBeNull();
    expect(parseFrameProfileOverride({ crownMasters: true })).toBeNull();
  });
});

/** The frames that declare the borderless nickname plate (TODO 6.3a). */
const NICKNAME_PLATE_TEMPLATES: readonly string[] = [
  "m15borderless",
  "m15borderlessartifact",
  "m15borderlessland",
  // …and the borderless walkers and double-faced fronts (TODO 6.3c).
  "m15borderlesspw",
  "m15borderlesspwtall",
  "m15borderlessdfcfront",
  "m15borderlessmdfcfront",
  // …and the borderless BACK bodies (TODO 6.3b: a back's own nickname, under
  // the card's one switch — a back body is never a card's own template, so
  // its default reaches no card).
  "m15borderlessdfcback",
  "m15borderlessmdfcback",
];

describe("a crown baked into the masters (4.6f: FrameProfile.crownMasters)", () => {
  const legend = { cardType: "creature", supertype: "Legendary Creature" };
  const on = { crown: true };

  it("counts as the crown the template draws — the switch, the hint, the default and the registry gap read it", () => {
    expect(frameAnatomyOf("m15borderless").crown).toBe(true);
    // (…with the collector line and the stamp since 4.9d.)
    expect(anatomyDefaults("m15borderless")).toEqual({ crown: true, twoColor: true, collector: "off", stamp: "auto", nicknamePlate: true });
    expect(normalizeAnatomy({ template: "m15borderless", crown: true, twoColor: true }, "m15borderless", "creature")).toEqual({
      template: "m15borderless",
      crown: true,
      twoColor: true,
    });
  });

  it("paints the crowned twin only with the switch exactly on and a qualifying card; else the master as given", () => {
    expect(crownedMasterKey(borderlessLike, on, legend, "w")).toBe("w-legendary");
    expect(crownedMasterKey(borderlessLike, on, legend, "wu")).toBe("wu-legendary");
    expect(crownedMasterKey(borderlessLike, on, legend, "wu-h")).toBe("wu-h-legendary");
    expect(crownedMasterKey(borderlessLike, { crown: false }, legend, "w")).toBe("w");
    expect(crownedMasterKey(borderlessLike, {}, legend, "w")).toBe("w");
    expect(crownedMasterKey(borderlessLike, null, legend, "w")).toBe("w");
    expect(crownedMasterKey(borderlessLike, on, { cardType: "creature", supertype: null }, "w")).toBe("w");
    expect(crownedMasterKey(borderlessLike, on, { cardType: "planeswalker", supertype: "Legendary" }, "w")).toBe("w");
    expect(crownedMasterKey(borderlessLike, on, { cardType: "token", supertype: "Legendary Creature" }, "w")).toBe("w");
    // A profile whose crown is a band (or none) paints the master as given.
    expect(crownedMasterKey(m15Like, on, legend, "w")).toBe("w");
    expect(crownedMasterKey({}, on, legend, "w")).toBe("w");
  });

  it("crownKeyOf names the twin's key: the colour, the pair where the two-colour frame is drawn, 'c' on either borderless dress", () => {
    const facts = (colors: ColorIdentity[], cost: string | null, colorKey: string) => ({ ...legend, colors, cost, colorKey });
    expect(crownKeyOf(borderlessLike, on, facts(["white"], "{2}{W}", "w"))).toBe("w");
    expect(crownKeyOf(borderlessLike, on, facts(["white", "blue", "black"], "{W}{U}{B}", "m"))).toBe("m");
    expect(crownKeyOf(borderlessLike, on, facts(["colorless"], "{10}", "c"))).toBe("c");
    // A pair drawn gold (two-colour off) keeps the gold crown; drawn as a
    // pair, the pair's — in either dress.
    expect(crownKeyOf(borderlessLike, on, facts(["white", "blue"], "{1}{W}{U}", "m"))).toBe("m");
    expect(crownKeyOf(borderlessLike, { crown: true, twoColor: true }, facts(["white", "blue"], "{1}{W}{U}", "m"))).toBe("wu");
    expect(crownKeyOf(borderlessLike, { crown: true, twoColor: true }, facts(["white", "blue"], "{W/U}{W/U}", "m"))).toBe("wu");
    expect(crownKeyOf(borderlessLike, { crown: false }, facts(["white"], "{2}{W}", "w"))).toBeNull();
    expect(crownKeyOf(borderlessLike, on, { ...facts(["white"], "{2}{W}", "w"), supertype: null })).toBeNull();
    // The band's key on a band profile (resolveFrameOverlays), as before.
    expect(crownKeyOf(m15Like, on, facts(["white"], "{2}{W}", "w"))).toBe("w");
    expect(crownKeyOf(artifactLike, on, facts(["colorless"], "{3}", "c"))).toBe("a");
    expect(crownKeyOf({}, on, facts(["white"], "{2}{W}", "w"))).toBeNull();
    // On the real profiles: no overlay band on the borderless frames.
    expect(resolveFrameOverlays(getFrameProfile("m15borderless"), on, facts(["white"], "{2}{W}", "w"))).toEqual([]);
    expect(crownKeyOf(getFrameProfile("m15borderless"), on, facts(["white"], "{2}{W}", "w"))).toBe("w");
    expect(crownKeyOf(getFrameProfile("m15borderlessartifact"), on, { ...facts(["colorless"], "{3}", "c"), cardType: "artifact" })).toBe("c");
  });
});

describe("an edit's switch flip (frame_anatomy)", () => {
  it("merges over the STORED frame_style, keeping every other key as stored", () => {
    // A legacy template draws the m15 frame: both switches are kept, the
    // template is never rewritten.
    expect(
      applyFrameAnatomyPatch({ frameStyle: { template: "regular", finish: "foil" }, colorIdentity: ["red"], cardType: "creature" }, { crown: true, twoColor: true }),
    ).toEqual({ ok: true, frameStyle: { template: "regular", finish: "foil", crown: true, twoColor: true }, colorIdentity: null });
    // A frame that draws neither drops both switches.
    expect(
      applyFrameAnatomyPatch({ frameStyle: { template: "m15devoid", finish: "foil" }, colorIdentity: ["red"], cardType: "creature" }, { crown: true, twoColor: true }),
    ).toEqual({ ok: true, frameStyle: { template: "m15devoid", finish: "foil" }, colorIdentity: null });
  });

  it("stores a pair only as a refinement of a multicolour card; refuses one that would re-colour it", () => {
    expect(
      applyFrameAnatomyPatch({ frameStyle: { template: "m15" }, colorIdentity: ["multicolor"], cardType: "creature" }, { twoColor: true, pair: ["white", "blue"] }),
    ).toEqual({ ok: true, frameStyle: { template: "m15", twoColor: true }, colorIdentity: ["white", "blue"] });
    expect(
      applyFrameAnatomyPatch({ frameStyle: { template: "m15" }, colorIdentity: ["black"], cardType: "creature" }, { twoColor: true, pair: ["blue", "black"] }),
    ).toMatchObject({ ok: false });
    expect(
      applyFrameAnatomyPatch(
        { frameStyle: { template: "m15" }, colorIdentity: ["white", "blue", "black"], cardType: "creature" },
        { twoColor: true, pair: ["white", "blue"] },
      ),
    ).toMatchObject({ ok: false });
    // On a frame without pair masters the switch and the pair are ignored.
    expect(
      applyFrameAnatomyPatch({ frameStyle: { template: "m15devoid" }, colorIdentity: ["multicolor"], cardType: "creature" }, { twoColor: true, pair: ["white", "blue"] }),
    ).toEqual({ ok: true, frameStyle: { template: "m15devoid" }, colorIdentity: null });
  });
});

describe("imports follow the printing — printing-only (owner round 17, 2026-09-30)", () => {
  it("the switches take the printing's own values; the colour is the printing's pair where the frame draws pairs", () => {
    expect(
      importedAnatomy(
        { color_identity: ["multicolor"], color_pair: "wu", printed_crown: true, printed_two_color: true },
        "m15",
      ),
    ).toEqual({ style: { crown: true, twoColor: true }, colorIdentity: ["white", "blue"] });
    // m15devoid draws no pair: the patch's own "multicolor" stays.
    expect(
      importedAnatomy({ color_identity: ["multicolor"], color_pair: "wu", printed_two_color: true }, "m15devoid"),
    ).toEqual({ style: { twoColor: true }, colorIdentity: ["multicolor"] });
    // A crownless Legendary printing (or a showcase) says false.
    expect(importedAnatomy({ color_identity: ["black"], printed_crown: false }, "m15")).toEqual({
      style: { crown: false },
      colorIdentity: ["black"],
    });
    expect(importedAnatomy({}, "m15")).toEqual({ style: {}, colorIdentity: undefined });
  });

  it("names no two-colour switch, and stores no pair, for a printing that isn't two-coloured", () => {
    // Azorius Charm RTR #145: two colours on the 2003 frame (gold) — the
    // pair is a fact of the card, but the printing isn't two-coloured.
    expect(importedAnatomy({ color_identity: ["multicolor"], color_pair: "wu" }, "m15")).toEqual({
      style: {},
      colorIdentity: ["multicolor"],
    });
    expect(importedAnatomy({ color_identity: ["black"] }, "m15")).toEqual({ style: {}, colorIdentity: ["black"] });
  });

  it("a switch the printing names none for takes the new-card default at the save", () => {
    const style = importedAnatomy({ color_identity: ["black"] }, "m15").style;
    expect(newCardFrameStyle({ template: "m15", ...style }, "creature")).toEqual({ template: "m15", crown: true, twoColor: true, collector: "off", stamp: "auto" });
    // The creator's form holds the same: the printing's switch, else on.
    expect(importedFormAnatomy(style)).toEqual(NEW_CARD_ANATOMY);
    expect(importedFormAnatomy({ crown: false })).toEqual({ crown: false, twoColor: true, collector: "off", stamp: "auto" });
    expect(importedFormAnatomy({ crown: true, twoColor: true })).toEqual({ crown: true, twoColor: true, collector: "off", stamp: "auto" });
    // The stamp a printing names (4.9c) rides through: "none" stays "none".
    expect(importedFormAnatomy({ stamp: "none" })).toEqual({ crown: true, twoColor: true, collector: "off", stamp: "none" });
    expect(importedAnatomy({ color_identity: ["black"], printed_stamp: "triangle" }, "m15").style).toEqual({ stamp: "triangle" });
  });
});

describe("a LAND wears the two-colour frame only on a land frame (owner round 17, 2026-09-30)", () => {
  const landPair = { colors: ["black", "green"] as ColorIdentity[], cost: null, cardType: "land" };

  it("the renderers draw no pair master for a land on m15 or m15artifact — the land frame's only", () => {
    const on = { twoColor: true };
    expect(resolveTwoColor(getFrameProfile("m15"), on, landPair)).toBeNull();
    expect(resolveTwoColor(getFrameProfile("m15artifact"), on, landPair)).toBeNull();
    expect(resolveTwoColor(getFrameProfile("m15land"), on, landPair)?.masterKey).toBe("bg");
    // A crowned land on m15 then wears the gold crown, as its gold frame.
    expect(
      resolveFrameOverlays(getFrameProfile("m15"), { crown: true, twoColor: true }, { ...landPair, supertype: "Legendary", colorKey: "m" }).map(
        (o) => o.key,
      ),
    ).toEqual(["m"]);
  });

  it("the save drops the switch — true or false — for a land on a nonland frame, whatever the payload says", () => {
    // "regular" is a legacy template the renderers draw as m15.
    for (const template of ["m15", "m15artifact", undefined, "regular"] as (FrameStyle["template"] | undefined)[]) {
      expect(normalizeAnatomy({ template, crown: true, twoColor: true }, template, "land"), String(template)).toEqual({
        template,
        crown: true,
      });
      expect(normalizeAnatomy({ template, twoColor: false }, template, "land"), String(template)).toEqual({ template });
      expect(newCardFrameStyle({ template, ...NEW_CARD_ANATOMY }, "land"), String(template)).toEqual({ template, crown: true, collector: "off", stamp: "auto" });
    }
    expect(normalizeAnatomy({ template: "m15land", twoColor: true }, "m15land", "land")).toEqual({
      template: "m15land",
      twoColor: true,
    });
    // A nonland card keeps it on m15.
    expect(normalizeAnatomy({ template: "m15", twoColor: true }, "m15", "creature")).toEqual({ template: "m15", twoColor: true });
  });

  it("an edit's crafted flip for a land on m15 is dropped, and its pair ignored (Shadowwood Hollow)", () => {
    expect(
      applyFrameAnatomyPatch(
        { frameStyle: { finish: "regular" }, colorIdentity: ["black", "green"], cardType: "land" },
        { twoColor: true },
      ),
    ).toEqual({ ok: true, frameStyle: { finish: "regular" }, colorIdentity: null });
    expect(
      applyFrameAnatomyPatch(
        { frameStyle: { template: "m15" }, colorIdentity: ["multicolor"], cardType: "land" },
        { twoColor: true, pair: ["black", "green"] },
      ),
    ).toEqual({ ok: true, frameStyle: { template: "m15" }, colorIdentity: null });
    // On the land frame the flip is kept.
    expect(
      applyFrameAnatomyPatch(
        { frameStyle: { template: "m15land" }, colorIdentity: ["black", "green"], cardType: "land" },
        { twoColor: true },
      ),
    ).toEqual({ ok: true, frameStyle: { template: "m15land", twoColor: true }, colorIdentity: null });
  });

  it("the land frames are exactly the pair templates a land can wear (twoColorForLands ⇔ the land kind's gallery)", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(template);
      if ((profile.twoColorMasters ?? []).length === 0) {
        expect(profile.twoColorForLands, template).toBeUndefined();
        continue;
      }
      // (The Dominaria United stained glass, TODO 4.11 wave 2, hosts a land
      // as every IP showcase does, but its pairs are the spells' dress — no
      // land was printed on it: its pairs are no land frame.)
      if (template === "stainedglass") {
        expect(twoColorFits(profile, "land"), template).toBe(false);
        expect(twoColorFits(profile, "creature"), template).toBe(true);
        continue;
      }
      expect(twoColorFits(profile, "land"), template).toBe(templateSupportsKind(template, "land"));
      expect(twoColorFits(profile, "creature"), template).toBe(true);
    }
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).twoColorForLands === true)).toEqual(["m15land", "m15ubland", "m15snowland", "m15borderlessland", "mysticalarchive", "breakingnews", "doublefeatureland", "extendedartland", "extendedartubland", "retroland", "retrolandreprint", "modernland", "futureland"]);
    expect(parseFrameProfileOverride({ twoColorForLands: true })).toBeNull();
  });
});
