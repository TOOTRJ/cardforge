import { describe, expect, it } from "vitest";
import { CROWN_REFERENCES, crownKeyFor, crownOverlayFor, crownReferenceFor, showsCrown, type CrownCard } from "@/lib/cards/crown";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { M15_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.6a — the legendary crown on the REAL profiles (lib/cards/crown.ts
// over lib/cards/anatomy.ts resolveFrameOverlays, the rule both renderers
// draw with): drawn only with the switch exactly on, on a Legendary card of
// a type that prints one, on m15 / m15artifact / m15land; keyed by the
// pinline of the master drawn (design 2026-09-29 §1.1 "Crown key").
// ---------------------------------------------------------------------------

const legendary = (colors: ColorIdentity[], over: Partial<CrownCard> = {}): CrownCard => ({
  colorIdentity: colors,
  cost: "{2}{W}",
  cardType: "creature",
  supertype: "Legendary",
  frameStyle: { crown: true },
  ...over,
});
const m15 = getFrameProfile("m15");
const artifact = getFrameProfile("m15artifact");
const land = getFrameProfile("m15land");

describe("which card draws the crown", () => {
  it("only with the switch exactly on — absent (every stored card) and off are today's look", () => {
    expect(showsCrown(legendary(["white"]), m15)).toBe(true);
    expect(showsCrown(legendary(["white"], { frameStyle: {} }), m15)).toBe(false);
    expect(showsCrown(legendary(["white"], { frameStyle: null }), m15)).toBe(false);
    expect(showsCrown(legendary(["white"], { frameStyle: { crown: false } }), m15)).toBe(false);
  });

  it("only on a Legendary card of a type that prints one — never a planeswalker, token, battle or emblem", () => {
    expect(showsCrown(legendary(["white"], { supertype: null }), m15)).toBe(false);
    expect(showsCrown(legendary(["white"], { supertype: "Lengendary" }), m15)).toBe(false);
    expect(showsCrown(legendary(["white"], { supertype: "Legendary Snow" }), m15)).toBe(true);
    for (const cardType of ["creature", "artifact", "enchantment", "instant", "sorcery", "land"]) {
      expect(showsCrown(legendary(["white"], { cardType }), m15), cardType).toBe(true);
    }
    for (const cardType of ["planeswalker", "token", "battle", "emblem"]) {
      expect(showsCrown(legendary(["white"], { cardType }), m15), cardType).toBe(false);
    }
  });

  it("only on m15, m15artifact, m15land, the borderless frames, extended art and the snow frames (4.6f) — and a legacy template, which draws the m15 frame", () => {
    const crowned = FRAME_TEMPLATE_VALUES.filter((t) => showsCrown(legendary(["white"]), getFrameProfile(t)));
    // 5.1d: the double-faced bodies with a printed legendary face draw the
    // crown cut round their well or housing.
    const DRAWN = [
      "m15", "m15land", "m15snowland", "m15artifact", "m15vehicle", "m15nyx", "m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "m15borderless", "m15borderlessartifact", "m15snow", "extendedart", "extendedartland",
      // The textless promo pair (TODO 4.35 follow-up, owner Round 63): the standard band.
      "m15textless", "m15textlessland",
      // The station frame (TODO 4.27a): the parents' crown band on its two entries.
      "m15station", "m15stationland",
      // …and its dresses (step 2): the extended-art band, the borderless twins.
      "extendedartstation", "m15borderlessstation",
      // The Universes Beyond extended-art frames (TODO 4.25): the floating
      // Universes Beyond crown band.
      "extendedartub", "extendedartubland", "extendedartubvehicle",
      // The extended-art Vehicle (TODO 4.5f): extended art's band.
      "extendedartvehicle",
      // …and extended art's Nyx and snow dresses (TODO 4.72): the floating
      // crown with the starfield strip, and extended art's own band.
      "extendedartnyx", "extendedartsnow",
      // The Nyx Constellation frame (owner 2026-10-13): the Nyx crown band, its arms faded.
      "nyx",
      // The Lord of the Rings scroll (TODO 4.11): the pack's own crown band.
      "lotrscroll",
      // The Zendikar Rising hedron showcase (TODO 4.11): its own crown band.
      "fullart",
      // …and the ring (TODO 4.11): the pack's scalloped crown band.
      "lotr",
      // …and the MUL Tarkir dragon wings (TODO 4.11): the pack's spikes.
      "tarkirdragon",
      // …and the Bloomburrow woodland (TODO 4.11, v69): MSE's leaf crown.
      "bloomburrow",
      // …and the Bloomburrow anime (TODO 4.11, v70): MSE's flourish above the name box.
      "bloomanime",
      // …and the New Capenna Art Deco (TODO 4.11 wave 2): the arch in its crowned twins.
      "sncartdeco",
      // …and the MKM dossier (TODO 4.11 wave 2): the pack's torn colour strip, its pairs lerped.
      "dossier",
      // …and the Ravnica City (TODO 4.61): the pack's domed roofline, its pairs split down the dome's rib.
      "ravnicacity",
      // …and the Dominaria United stained glass (TODO 4.11 wave 2): the pack's glass dome.
      "stainedglass",
      // …and the OTJ Breaking News (TODO 4.11 wave 2): the pack's notched rule, its pairs lerped.
      "breakingnews",
      // …and the Innistrad: Double Feature (TODO 5.9): the card's whole top.
      "doublefeature",
      // …and the Modern Horizons 2 sketch pair (TODO 4.67): the pack's sketched crown.
      "mh2sketch", "mh2sketchartifact",
      "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15mdfcfront", "m15mdfcback",
      // The borderless double-faced bodies (TODO 5.7): the floating crown in their crowned twins.
      "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
      // The saga creature's back (TODO 4.5d, part B): the Nyx crown cut round the ▼ well.
      "sagacreaturedfcback",
      // The saga frame (TODO 4.6f): M15's band, its arms faded (sagacrown).
      "saga",
      // The Prepare frame (TODO 4.27): M15's band over its M15 title bar.
      "prepare",
      // …and its extended-art dress (TODO 4.27b): the extended-art band.
      "extendedartprepare",
      // The Omen frame (TODO 4.27): M15's band (no Omen is legendary in print).
      "omen",
      // The leveler frame (TODO 4.5e): M15's band over its M15 title bar.
      "m15leveler",
      // The mutate frame (TODO 4.7's mutate): the same.
      "m15mutate",
      // The Prototype frame (TODO 4.7): M15's artifact band over its title
      // bar, under every band.
      "prototype",
      // The adventure frame (TODO 4.6f): M15's band, its arms faded.
      "adventure",
      // The full-art tokens' own floating crown (TODO 4.48).
      "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      // …and their Nyx dress (TODO 4.51).
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
      // The 2014–19 arch tokens' gold crown (TODO 4.53b).
      "m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall",
    ];
    expect(crowned).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => DRAWN.includes(t)));
    expect(showsCrown(legendary(["white"]), getFrameProfile("regular"))).toBe(true);
  });

  // TODO 4.48: a Legendary TOKEN prints a crown on the full-art design (51
  // printings: TFDN #13, TTDC #18, TMKM #13 …) — the token design's own band
  // (M20_TOKEN_CROWN, `tokens`) — and, since TODO 4.53b, on the 2014–19 arch
  // (TDOM #10, TCM2 #15, TUMA #6, TMH1 #6, TWAR #17, TGK1 #11, GS1 #T1): its
  // own gold band (ARCH_TOKEN_CROWN). Every other crown is never a token's.
  it("a Legendary token: only on the token frames, whose band is the token design's own", () => {
    const token = (colors: ColorIdentity[], _template: string, over: Partial<CrownCard> = {}): CrownCard => ({
      ...legendary(colors),
      cardType: "token",
      supertype: "Legendary Creature",
      frameStyle: { crown: true },
      ...over,
    });
    const tokenCrowned = FRAME_TEMPLATE_VALUES.filter((t) => showsCrown(token(["white"], t), getFrameProfile(t)));
    const ARCH = ["m15token", "m15tokenartifact", "m15tokentext", "m15tokenartifacttext", "m15tokentall", "m15tokenartifacttall"];
    const FULL_ART = ["m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall", "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall"];
    expect(tokenCrowned).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => ARCH.includes(t) || FULL_ART.includes(t)));
    expect(crownKeyFor(token(["blue"], "m20token"), getFrameProfile("m20token"))).toBe("u");
    expect(crownKeyFor(token(["colorless"], "m20tokentext"), getFrameProfile("m20tokentext"))).toBe("c");
    // The artifact templates' colourless wears the silver A crown (TNEO #16).
    expect(crownKeyFor(token(["colorless"], "m20tokenartifacttext"), getFrameProfile("m20tokenartifacttext"))).toBe("a");
    expect(crownKeyFor(token(["red"], "m20tokenartifact"), getFrameProfile("m20tokenartifact"))).toBe("r");
    // Not legendary, or the switch off or absent (a stored card): none.
    expect(crownKeyFor(token(["white"], "m20token", { supertype: "Creature" }), getFrameProfile("m20token"))).toBeNull();
    expect(crownKeyFor(token(["white"], "m20token", { frameStyle: {} }), getFrameProfile("m20token"))).toBeNull();
    expect(crownKeyFor(token(["white"], "m20token", { frameStyle: { crown: false } }), getFrameProfile("m20token"))).toBeNull();
    // m15's crown is never a token's.
    expect(showsCrown(token(["white"], "m15"), m15)).toBe(false);
  });

  // TODO 4.53b: print's arch crown is GOLD whatever the token's colour (TDOM
  // #10 red, TUMA #6 black, GS1 #T1 green, TCM2 #15 the colourless artifact,
  // TWAR #17 G|W) — one band, `m`, on all six arch templates.
  it("a Legendary token on the 2014–19 arch: the gold crown in every colour, the switch's and the word's", () => {
    const token = (colors: ColorIdentity[], over: Partial<CrownCard> = {}): CrownCard => ({
      ...legendary(colors),
      cardType: "token",
      supertype: "Legendary Creature",
      frameStyle: { crown: true },
      ...over,
    });
    const ARCH = ["m15token", "m15tokenartifact", "m15tokentext", "m15tokenartifacttext", "m15tokentall", "m15tokenartifacttall"] as const;
    const COLOURS: ColorIdentity[][] = [["white"], ["blue"], ["black"], ["red"], ["green"], ["colorless"], ["multicolor"], ["green", "white"], ["white", "blue", "black"]];
    for (const t of ARCH) {
      for (const colors of COLOURS) {
        expect(crownKeyFor(token(colors), getFrameProfile(t)), `${t} ${colors.join("+")}`).toBe("m");
        expect(crownOverlayFor(token(colors), getFrameProfile(t))?.path, t).toBe("/frames/m15tokencrown/m.png");
        // …the pair's switch on too: no pair crown on the arch (no pair masters).
        expect(crownKeyFor(token(colors, { frameStyle: { crown: true, twoColor: true } }), getFrameProfile(t)), t).toBe("m");
      }
      // Not legendary, or the switch off or absent (a stored card): none.
      expect(crownKeyFor(token(["red"], { supertype: "Creature" }), getFrameProfile(t)), t).toBeNull();
      expect(crownKeyFor(token(["red"], { frameStyle: {} }), getFrameProfile(t)), t).toBeNull();
      expect(crownKeyFor(token(["red"], { frameStyle: { crown: false } }), getFrameProfile(t)), t).toBeNull();
    }
    // The crown references: the legendary arch printings by template and key.
    expect(crownReferenceFor("m15tokentext", "r")).toMatchObject({ set: "tdom", collectorNumber: "10" });
    expect(crownReferenceFor("m15tokentext", "b")).toMatchObject({ set: "tmh1", collectorNumber: "6" });
    expect(crownReferenceFor("m15tokenartifacttext", "c")).toMatchObject({ set: "tcm2", collectorNumber: "15" });
    expect(crownReferenceFor("m15token", "g")).toMatchObject({ set: "gs1", collectorNumber: "T1" });
    expect(crownReferenceFor("m15token", "m")).toMatchObject({ set: "twar", collectorNumber: "17" });
    expect(crownReferenceFor("m15tokentall", "w")).toBeNull();
  });

  it("a two-colour Legendary token drawn as its pair wears the pair's crown; drawn gold, the gold one", () => {
    const pair = {
      ...legendary(["green", "white"]),
      cardType: "token",
      supertype: "Legendary Creature",
      frameStyle: { crown: true, twoColor: true },
    };
    expect(crownKeyFor(pair, getFrameProfile("m20tokentext"))).toBe("gw");
    expect(crownKeyFor({ ...pair, frameStyle: { crown: true } }, getFrameProfile("m20tokentext"))).toBe("m");
  });
});

describe("the crown's key — the pinline of the master drawn", () => {
  it("mono: its colour", () => {
    const letters = { white: "w", blue: "u", black: "b", red: "r", green: "g" } as const;
    for (const [color, key] of Object.entries(letters)) {
      expect(crownKeyFor(legendary([color as ColorIdentity]), m15), color).toBe(key);
    }
  });

  it("three or more colours, a multicolour token, and a pair drawn gold: the gold crown", () => {
    expect(crownKeyFor(legendary(["white", "blue", "black"]), m15)).toBe("m");
    expect(crownKeyFor(legendary(["multicolor"]), m15)).toBe("m");
    // A pair with its two-colour switch off (or absent — a stored card) is
    // drawn gold, so its crown is gold too.
    expect(crownKeyFor(legendary(["white", "blue"], { cost: "{1}{W}{U}", frameStyle: { crown: true } }), m15)).toBe("m");
    expect(crownKeyFor(legendary(["white", "blue"], { cost: "{1}{W}{U}", frameStyle: { crown: true, twoColor: false } }), m15)).toBe("m");
  });

  it("a pair drawn as its pair master (4.6b): the split crown in printed order, on every dress and template", () => {
    const both = { crown: true, twoColor: true };
    // Gold-split and hybrid on m15; the first canonical colour left (U|B,
    // whatever order the identity was stored in).
    expect(crownKeyFor(legendary(["white", "blue"], { cost: "{1}{W}{U}", frameStyle: both }), m15)).toBe("wu");
    expect(crownKeyFor(legendary(["black", "blue"], { cost: "{U}{B}", frameStyle: both }), m15)).toBe("ub");
    expect(crownKeyFor(legendary(["green", "white"], { cost: "{G/W}{G/W}", frameStyle: both }), m15)).toBe("gw");
    // The artifact frame (its hybrid falls back to the gold-split master) and
    // the land frame wear the same split band.
    expect(crownKeyFor(legendary(["red", "white"], { cardType: "artifact", cost: "{R/W}{R/W}", frameStyle: both }), artifact)).toBe("rw");
    expect(crownKeyFor(legendary(["black", "red"], { cardType: "land", cost: null, frameStyle: both }), land)).toBe("br");
    // Three colours stay gold with the switch on; the crown switch off draws none.
    expect(crownKeyFor(legendary(["white", "blue", "black"], { frameStyle: both }), m15)).toBe("m");
    expect(crownKeyFor(legendary(["white", "blue"], { cost: "{1}{W}{U}", frameStyle: { twoColor: true } }), m15)).toBeNull();
  });

  it("colourless: m15's see-through grey, the artifact silver, the land grey", () => {
    expect(crownKeyFor(legendary(["colorless"], { cost: "{10}" }), m15)).toBe("c");
    expect(crownKeyFor(legendary([], { cost: "{10}" }), m15)).toBe("c");
    expect(crownKeyFor(legendary(["colorless"], { cardType: "artifact", cost: "{5}" }), artifact)).toBe("a");
    expect(crownKeyFor(legendary(["colorless"], { cardType: "land", cost: null }), land)).toBe("l");
  });

  it("a coloured artifact and a mono land keep their colour; a multicolour land is gold", () => {
    expect(crownKeyFor(legendary(["blue"], { cardType: "artifact", cost: "{1}{U}" }), artifact)).toBe("u");
    expect(crownKeyFor(legendary(["green"], { cardType: "land", cost: null }), land)).toBe("g");
    expect(crownKeyFor(legendary(["multicolor"], { cardType: "land", cost: null }), land)).toBe("m");
  });

  it("paints the published band over the top 410 / 2100 of the card", () => {
    expect(crownOverlayFor(legendary(["red"]), m15)).toEqual({
      anatomy: "crown",
      rect: M15_CROWN.rect,
      key: "r",
      path: "/frames/m15crown/r.png",
    });
    expect(crownOverlayFor(legendary(["colorless"], { cardType: "land", cost: null }), land)?.path).toBe("/frames/m15crown/l.png");
  });
});

describe("the crowned prints the crown is judged against", () => {
  it("names a crowned print for every mono colour, gold and the colourless grey on m15, and the land and artifact keys", () => {
    expect(Object.keys(CROWN_REFERENCES.m15 ?? {}).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    expect(crownReferenceFor("m15", "w")).toMatchObject({ set: "fdn", collectorNumber: "2" });
    expect(crownReferenceFor("m15", "m")).toMatchObject({ set: "fdn", collectorNumber: "243" });
    expect(crownReferenceFor("m15land", "c")).toMatchObject({ set: "uma", collectorNumber: "241" });
    expect(crownReferenceFor("m15artifact", "c")).toMatchObject({ set: "fdn", collectorNumber: "677" });
    // The snow frames (4.6f, wave 2c): the twelve crowned snow printings
    // give u, g and the gold pair a reference on m15snow and the one crowned
    // snow-frame land (DMR #244) the land grey on m15snowland; no w, b, r or
    // artifact snow crown was printed.
    expect(Object.keys(CROWN_REFERENCES.m15snow ?? {}).sort()).toEqual(["g", "m", "u"]);
    expect(crownReferenceFor("m15snow", "u")).toMatchObject({ set: "j22", collectorNumber: "12" });
    expect(crownReferenceFor("m15snow", "m")).toMatchObject({ set: "khm", collectorNumber: "224" });
    expect(crownReferenceFor("m15snowland", "c")).toMatchObject({ set: "dmr", collectorNumber: "244" });
    expect(crownReferenceFor("m15snow", "w")).toBeNull();
    expect(crownReferenceFor("m15devoid", "m")).toBeNull();
    // The textless promos (4.35 follow-up): blue, red and gold crowned promos.
    expect(Object.keys(CROWN_REFERENCES.m15textless ?? {}).sort()).toEqual(["m", "r", "u"]);
    expect(crownReferenceFor("m15textless", "u")).toMatchObject({ set: "pspl", collectorNumber: "8" });
    // The adventure frame (4.6f): a crowned plain printing per colour, gold,
    // the colourless artifact (keyed by its frame key `c`) and the gold pair.
    expect(Object.keys(CROWN_REFERENCES.adventure ?? {}).sort()).toEqual(["b", "c", "g", "gu", "m", "r", "u", "w"]);
    expect(crownReferenceFor("adventure", "m")).toMatchObject({ set: "woe", collectorNumber: "220" });
    expect(crownReferenceFor("adventure", "gu")).toMatchObject({ set: "mkm", collectorNumber: "212" });
    // The saga frame (4.6f): the only two crowned plain sagas — DSK #75
    // (blue) and PH18 #4 (three colours: gold).
    expect(Object.keys(CROWN_REFERENCES.saga ?? {}).sort()).toEqual(["m", "u"]);
    expect(crownReferenceFor("saga", "u")).toMatchObject({ set: "dsk", collectorNumber: "75" });
    // Scryfall ids only (never a scan).
    for (const refs of Object.values(CROWN_REFERENCES)) {
      for (const ref of Object.values(refs ?? {})) expect(ref?.scryfallId).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("only on templates that draw the crown — as a band or as crowned twin masters (4.6f)", () => {
    for (const template of Object.keys(CROWN_REFERENCES)) {
      expect(frameAnatomyOf(template).crown, template).toBe(true);
    }
  });
});
