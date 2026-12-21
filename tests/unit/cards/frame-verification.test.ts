import { describe, expect, it } from "vitest";

import {
  FRAME_COLOR_KEYS,
  FRAME_REFERENCES,
  frameComboKey,
  referenceThumbUrl,
  sampleFramePreview,
} from "@/lib/cards/frame-reference-registry";
import {
  isFrameComboAvailable,
} from "@/lib/cards/frame-availability";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("frame reference registry", () => {
  it("covers every template × color combination", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const row = FRAME_REFERENCES[template];
      expect(row, template).toBeDefined();
      for (const colorKey of FRAME_COLOR_KEYS) {
        expect(row[colorKey] !== undefined, `${template}/${colorKey}`).toBe(
          true,
        );
      }
    }
  });

  it("every M15-era standard combo has a real reference", () => {
    // The fully researched set (2026-07-01). Combos documented as having no
    // real printing are allowed to be null.
    // TODO 4.49's re-pin (2026-09-29) keeps the arch token frames to the
    // 2014–19 arch prints: no textless gold token, and a coloured arch
    // artifact token in blue only (TC18 #7); the nulls are documented in
    // tests/unit/cards/frame-references-data.test.ts too.
    const noRealPrinting = new Set([
      // The M15 treatments (in this era since 2026-10-13; their references
      // are unchanged): a basic land is one colour — Wastes is the only
      // colourless one and prints no borderless full-art or textless basic —
      // and the textless promos' land frame has one printed land, the
      // colourless Urza's Saga SCH #29 (TODO 4.42, 2026-11-30).
      "m15fullartland/m",
      "fullartland/c",
      "fullartland/m",
      // …and the older designs (TODO 4.40 / 4.41): OGW prints the stone-ring
      // Wastes; no SNC or plain-bar Wastes exists.
      "m15fullartlandzen/m",
      "m15fullartlandsnc/c",
      "m15fullartlandsnc/m",
      "m15fullartlandthb/c",
      "m15fullartlandthb/m",
      "m15fullartlandub/m",
      "m15textlessland/w",
      "m15textlessland/u",
      "m15textlessland/b",
      "m15textlessland/r",
      "m15textlessland/g",
      "m15textlessland/m",
      "m15token/m",
      "m15tokenartifact/w",
      "m15tokenartifact/b",
      "m15tokenartifact/r",
      "m15tokenartifact/m",
      "adventure/c",
      // The M15 split frame was printed in red, blue and — as the gold half
      // of a hybrid // gold split — gold only (TODO 4.21b: MH2 #123, MH2 #60,
      // GRN #221 since 2026-11-30).
      "split/w",
      "split/b",
      "split/g",
      "split/c",
      // …and its fuse dress (TODO 4.7's fuse) in red, white and blue halves
      // (CMR #456 Wear // Tear, GK1 #45 Turn // Burn) only.
      "fuse/b",
      "fuse/g",
      "fuse/c",
      "fuse/m",
      "flip/c",
      "flip/m",
      "aftermath/c",
      // No gold // gold aftermath exists (TODO 4.26's per-part colour): its
      // HOU stand-ins left the registry with layout v39 (4.21a follow-up).
      "aftermath/m",
      "m15tokenartifact/g",
      // 4.49 (b)'s text-box arch artifact token: blue (TC16 #9, TC18 #8)
      // and colourless only.
      "m15tokenartifacttext/w",
      "m15tokenartifacttext/b",
      "m15tokenartifacttext/r",
      "m15tokenartifacttext/g",
      "m15tokenartifacttext/m",
      // 4.52's emblem: colourless by rule (CR 114), so `c` only.
      "emblem/w",
      "emblem/u",
      "emblem/b",
      "emblem/r",
      "emblem/g",
      "emblem/m",
      // 4.48 / 4.50's full-art tokens (Scryfall 2026-09-29, heights measured
      // on the prints): no red, colourless or three-colour tall token
      // outside a legend; no black (bar T40K's own layout), green or gold
      // textless artifact token; no green or gold text-box one; only
      // colourless tall artifact tokens (Map, MKM's Clues).
      "m20tokentall/r",
      "m20tokentall/c",
      "m20tokentall/m",
      "m20tokenartifact/b",
      "m20tokenartifact/g",
      "m20tokenartifact/m",
      "m20tokenartifacttext/g",
      "m20tokenartifacttext/m",
      "m20tokenartifacttall/w",
      "m20tokenartifacttall/u",
      "m20tokenartifacttall/b",
      "m20tokenartifacttall/r",
      "m20tokenartifacttall/g",
      "m20tokenartifacttall/m",
      // 5.1a's transform land pair: one master under every key, c only.
      "m15dfclandfront/w",
      "m15dfclandfront/u",
      "m15dfclandfront/b",
      "m15dfclandfront/r",
      "m15dfclandfront/g",
      "m15dfclandfront/m",
      "m15dfclandback/w",
      "m15dfclandback/u",
      "m15dfclandback/b",
      "m15dfclandback/r",
      "m15dfclandback/g",
      "m15dfclandback/m",
      // 5.13b's transform planeswalker bodies: no colourless walker face; the
      // mono fronts printed are green and blue alone; the spark back's gold
      // print is the tall twin's (5.13f); every left-icon and ▼ walker back is
      // a pair (5.13g) or tall (5.13f) — judged by eye (owner Q11).
      ...["w", "b", "r", "c", "m"].map((k) => `m15pwdfcfront/${k}`),
      ...["c", "m"].map((k) => `m15pwdfcbackspark/${k}`),
      ...["w", "u", "b", "r", "g", "c", "m"].map((k) => `m15pwdfcbackleft/${k}`),
      ...["w", "u", "b", "r", "g", "c", "m"].map((k) => `m15pwdfcback/${k}`),
      // 5.1b's modal land pair: no colourless or gold modal land printed on
      // the plain 2015 frame. (The spell bodies' `c` is STX #6 Wandering
      // Archaic's see-through frame since TODO 5.11a: referenced.)
      "m15mdfclandfront/c",
      "m15mdfclandfront/m",
      "m15mdfclandback/c",
      "m15mdfclandback/m",
      // The station frame (TODO 4.27a): EOE prints five Planets, one per
      // colour — no gold or colourless one.
      "m15stationland/m",
      "m15stationland/c",
      // The Prepare frame (TODO 4.27): no plain gold page (a two-colour
      // Prepare prints the split frame) and no colourless Prepare card.
      "prepare/m",
      "prepare/c",
      // The Omen frame (TODO 4.27): no paper gold Omen (YTDM #26 is an
      // Alchemy card) and no colourless one.
      "omen/m",
      "omen/c",
      // The Room (TODO 4.27): no gold or colourless Room is printed.
      "room/m",
      "room/c",
      // …and its borderless dress (Room PR 2b): the same.
      "m15borderlessroom/m",
      "m15borderlessroom/c",
      // The dungeon (TODO 4.86): colourless, its four stones keyed c u g b —
      // w, r and m have no master.
      "dungeon/w",
      "dungeon/r",
      "dungeon/m",
      // The leveler frame (TODO 4.5e): no black, red, gold or colourless
      // leveler on the 2015 frame (black and red only on the 2003 frame).
      "m15leveler/b",
      "m15leveler/r",
      "m15leveler/m",
      "m15leveler/c",
      // The mutate frame (TODO 4.7's mutate): no colourless creature mutates
      // in print — the artifact frame stands in (owner answer 8).
      "m15mutate/c",
      // The Prototype frame (TODO 4.7): no gold prototype is printed (Card
      // Conjurer's drawing, judged by eye); `c` is the artifact frame with
      // no band, never offered.
      "prototype/m",
      "prototype/c",
      // …and its extended-art dress (TODO 4.27b): the same.
      "extendedartprepare/m",
      "extendedartprepare/c",
      // …and its borderless Spacecraft dress (step 2): gold only (EOC #1 / #2).
      "m15borderlessstation/w",
      "m15borderlessstation/u",
      "m15borderlessstation/b",
      "m15borderlessstation/r",
      "m15borderlessstation/g",
      "m15borderlessstation/c",
      // The borderless double-faced bodies (TODO 5.7): the combos no
      // printing in the dark look has (frame-references.json's notes).
      "m15borderlessdfcfront/c",
      "m15borderlessdfcback/c",
      "m15borderlessmdfcfront/b",
      "m15borderlessmdfcfront/c",
      "m15borderlessmdfcback/w",
      "m15borderlessmdfcback/u",
      "m15borderlessmdfcback/b",
      "m15borderlessmdfcback/r",
      "m15borderlessmdfcback/g",
      "m15borderlessmdfcback/c",
      // The full-art token's Nyx dress (TODO 4.51): only six printings —
      // W/B/C textless, W/U regular, the artifact C textless.
      "m20tokennyx/u",
      "m20tokennyx/r",
      "m20tokennyx/g",
      "m20tokennyx/m",
      "m20tokennyxtext/b",
      "m20tokennyxtext/r",
      "m20tokennyxtext/g",
      "m20tokennyxtext/c",
      "m20tokennyxtext/m",
      "m20tokennyxtall/w",
      "m20tokennyxtall/u",
      "m20tokennyxtall/b",
      "m20tokennyxtall/r",
      "m20tokennyxtall/g",
      "m20tokennyxtall/c",
      "m20tokennyxtall/m",
      "m20tokenartifactnyx/w",
      "m20tokenartifactnyx/u",
      "m20tokenartifactnyx/b",
      "m20tokenartifactnyx/r",
      "m20tokenartifactnyx/g",
      "m20tokenartifactnyx/m",
      "m20tokenartifactnyxtext/w",
      "m20tokenartifactnyxtext/u",
      "m20tokenartifactnyxtext/b",
      "m20tokenartifactnyxtext/r",
      "m20tokenartifactnyxtext/g",
      "m20tokenartifactnyxtext/c",
      "m20tokenartifactnyxtext/m",
      "m20tokenartifactnyxtall/w",
      "m20tokenartifactnyxtall/u",
      "m20tokenartifactnyxtall/b",
      "m20tokenartifactnyxtall/r",
      "m20tokenartifactnyxtall/g",
      "m20tokenartifactnyxtall/c",
      "m20tokenartifactnyxtall/m",
      // The double-faced saga front (TODO 5.5 (b)): no colourless
      // transforming saga was printed.
      "sagadfcfront/c",
      // …and its back (5.5 (b) PR 2): no colourless Saga back was printed.
      "sagadfcback/c",
      // The saga creature (TODO 4.5d): no multicolour one-faced summon.
      "sagacreature/m",
      // The textured saga (TODO 4.5d): no colourless one with a black border.
      "saganyx/c",
      // The Class and Case frames (TODO 4.5e): no Case printed gold; no
      // Class printed colourless. (The Class's gold is referenced by its
      // two-colour prints since PR 2: its pairs ride the `m` tick; the
      // Case's colourless by MKM #1 since PR 3: the see-through frame.)
      "class/c", "case/m",
      // …and their textured looks (PR 3): one-colour Classes and one blue
      // Case printed.
      "classnyx/m", "classnyx/c",
      "casenyx/w", "casenyx/b", "casenyx/r", "casenyx/g", "casenyx/m", "casenyx/c",
      // …and its back (part B): no colourless or gold summon back.
      "sagacreaturedfcback/c",
      "sagacreaturedfcback/m",
      // The Universes Beyond extended-art land (TODO 4.25): no land that
      // makes red or green mana alone printed it.
      "extendedartubland/r",
      "extendedartubland/g",
      // …and its Vehicle's extended-art dress (a 4.25 follow-up): no blue
      // or green print.
      "extendedartubvehicle/u",
      "extendedartubvehicle/g",
      // The Universes Beyond Vehicle (a 4.25 follow-up): no green Universes
      // Beyond Vehicle printed.
      "m15ubvehicle/g",
      // The borderless textless frame (TODO 4.37): no print in a black,
      // silver or gold rim.
      "m15borderlesstextless/b",
      "m15borderlesstextless/c",
      "m15borderlesstextless/m",
      // Extended art's Nyx and snow dresses (TODO 4.72): no colourless
      // extended Nyx card, no colourless or gold extended snow card.
      "extendedartnyx/c",
      "extendedartsnow/c",
      "extendedartsnow/m",
      // The borderless light box (TODO 4.37): no gold and no colourless
      // light print.
      "m15borderlesslight/m",
      "m15borderlesslight/c",
      // The arch's tall box (TODO 4.55): white, black and red tokens and the
      // colourless Clues (the artifact dress) are all that printed it.
      ...["u", "g", "c", "m"].map((k) => `m15tokentall/${k}`),
      ...["w", "u", "b", "r", "g", "m"].map((k) => `m15tokenartifacttall/${k}`),
      // The modal walker bodies (TODO 5.13c): red alone printed on each body
      // (STX #156 a Rowan, STX #153 b Lukka); the other colours by eye on
      // the review sheet, `c` a stand-in no walker printed.
      ...["w", "u", "b", "g", "c", "m"].flatMap((k) => [`m15pwmdfcfront/${k}`, `m15pwmdfcback/${k}`]),
      // The extended-art walker (TODO 4.5b b2): two walkers ever printed it,
      // the PUMA box toppers (#U2 Karn c, #U10 Liliana b); the other colours
      // by eye on the owner's sheet.
      ...["w", "u", "r", "g", "m"].map((k) => `extendedartpw/${k}`),
    ]);
    const m15Templates = FRAME_TEMPLATE_VALUES.filter(
      (t) => eraForTemplate(t) === "m15",
    );
    // + the borderless skins of 4.32 (their set, Borderless, is M15-era)
    // + 4.49 (b)'s two text-box tokens + 4.34's borderless land + 4.48 /
    // 4.50's six full-art tokens + 4.33's two borderless planeswalkers (every
    // colour referenced, the tall one's c by the serialized DFT #376) +
    // 4.52's emblem + 5.1a's five transform bodies + 5.1b's four modal bodies.
    // + 4.5c's Vehicle frame + 4.7's Nyx dress + the station frame's two
    // (TODO 4.27a) + 4.25's three Universes Beyond frames.
    // + the five M15 treatments that left the showcase era on 2026-10-13
    // (extended art, the two full-art basics, the two textless frames).
    // + extended art's land dress (TODO 4.7, owner Round 63).
    // + the Spacecraft's extended-art and borderless dresses (4.27a step 2).
    // + 4.40 / 4.41's three older full-art basics.
    // + 5.7's four borderless double-faced bodies.
    // + 5.5 (b)'s double-faced saga front and its back (PR 2).
    // + 4.51's six Nyx dresses of the full-art tokens.
    // + 4.55's two tall-box tokens.
    // + 4.27's Prepare frame.
    // + 4.5d's saga creature.
    // + 4.27b's extended-art Prepare dress.
    // + 4.5d part B's saga creature back.
    // + 4.25's two Universes Beyond extended-art frames.
    // + 4.5d's textured saga.
    // + 4.25 / 4.39's Universes Beyond full-art basic.
    // + 4.72's extended-art Nyx and snow dresses.
    // + 4.37's borderless textless frame.
    // + 4.37's borderless light box.
    // + 4.27's Omen frame.
    // + 4.36's source-material frame (every colour referenced).
    // + 4.27's Room frame.
    // + 4.5e's leveler frame, and its Class and Case frames.
    // + 4.7's mutate frame.
    // + 4.7's Prototype frame.
    // + 5.8's Ixalan parchment land back.
    // + 4.7's fuse dress of the split frame.
    // + 4.5e PR 3's textured Class and Case.
    // + 4.25's Universes Beyond Vehicle (a follow-up; no green print — the
    //   documented null).
    // + 5.13b's four transform planeswalker bodies (their nulls above).
    // + 5.13c's modal walker bodies (red referenced on each).
    // + 4.7's bordered tall walker.
    // + the extended-art Universes Beyond Vehicle (a 4.25 follow-up; no
    //   blue or green print — the documented nulls).
    // + 4.5f's extended-art Vehicle (every colour referenced).
    // + 4.86's dungeon (its four tones referenced; w, r, m have no master).
    // + 4.27 Room PR 2b's borderless Room (its five colours referenced; no
    //   gold or colourless print — the documented nulls).
    // + 4.5b b2's extended-art walker (b and c referenced: the PUMA box
    //   toppers; the other five the documented nulls).
    expect(m15Templates.length).toBe(107);
    expect(m15Templates).toContain("m15borderlessland");
    for (const template of m15Templates) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        const key = frameComboKey(template, colorKey);
        const ref = FRAME_REFERENCES[template][colorKey];
        if (noRealPrinting.has(key)) {
          expect(ref, key).toBeNull();
        } else {
          expect(ref, key).not.toBeNull();
        }
      }
    }
  });

  it("all reference ids are UUIDs and thumb URLs shard correctly", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        const ref = FRAME_REFERENCES[template][colorKey];
        if (!ref) continue;
        expect(ref.scryfallId).toMatch(UUID_RE);
        // A back body's reference (TODO 5.1a, face 1) is the printing's
        // BACK scan.
        const side = ref.face === 1 ? "back" : "front";
        expect(referenceThumbUrl(ref)).toBe(
          `https://cards.scryfall.io/normal/${side}/${ref.scryfallId[0]}/${ref.scryfallId[1]}/${ref.scryfallId}.jpg`,
        );
        expect(ref.face === 1, `${template}/${colorKey}`).toBe(getFrameProfile(template).dfc?.role === "back");
      }
    }
  });

  it("sample previews resolve to real frame profiles for every combo", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        const sample = sampleFramePreview(template, colorKey);
        expect(sample.frameStyle.template).toBe(template);
        expect(getFrameProfile(template).label.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("frame availability", () => {
  it("verifying a combo publishes exactly that combo", () => {
    const verified = new Set([frameComboKey("saga", "w")]);
    expect(isFrameComboAvailable("saga", "w", verified)).toBe(true);
    expect(isFrameComboAvailable("saga", "u", verified)).toBe(false);
    expect(isFrameComboAvailable("adventure", "w", verified)).toBe(false);
    // No grandfathering: even the M15 standard is gated until verified.
    expect(isFrameComboAvailable("m15", "u", new Set())).toBe(false);
    expect(
      isFrameComboAvailable("m15", "u", new Set([frameComboKey("m15", "u")])),
    ).toBe(true);
  });
});

describe("sample previews for multi-panel frames", () => {
  it("carry a second face so the inline page/half is exercised", () => {
    for (const template of ["adventure", "flip", "split", "aftermath"] as const) {
      const sample = sampleFramePreview(template, "w") as { backFace?: { title?: string } | null };
      expect(sample.backFace?.title, template).toBeTruthy();
    }
    const plain = sampleFramePreview("m15", "w") as { backFace?: unknown };
    expect(plain.backFace).toBeNull();
  });

  it("render split/aftermath fronts as spells, not 3/3 creatures", () => {
    const split = sampleFramePreview("split", "u");
    expect(split.cardType).toBe("instant");
    expect(split.power).toBeNull();
    const aftermath = sampleFramePreview("aftermath", "b");
    expect(aftermath.cardType).toBe("sorcery");
    const flip = sampleFramePreview("flip", "r");
    expect(flip.cardType).toBe("creature");
    expect(flip.power).toBe("3");
  });
});
