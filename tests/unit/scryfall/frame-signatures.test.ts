import { describe, expect, it } from "vitest";
import { importedAnatomy } from "@/lib/cards/anatomy";
import printingsData from "./fixtures/signature-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import {
  frameColorsFromScryfall,
  frameMatchFromScryfall,
  mapScryfallToFormPatch,
} from "@/lib/scryfall/import-mapper";
import {
  BORDER_PENDING_COLOURS,
  BORDER_PENDING_TEMPLATES,
  FRAME_SIGNATURE_KEYS,
  FRAME_SIGNATURE_RULES,
  TEMPLATES_WITHOUT_PRINTED_SIGNATURE,
  isBorderPending,
  isKnownFrameSignature,
  setBorderPendingForTests,
  landFrameColorRule,
  registryCoversEveryTemplate,
  signatureDrawnOn,
  templatesReachedByRegistry,
  type FrameMatchStatus,
} from "@/lib/scryfall/frame-signatures";
import { EDGE_CONTRACT_KNOWN_FAILURES } from "@/lib/frames/edge-contract";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch, withVerification } from "@/lib/creator/frame-resolve";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The frame signature registry (TODO 1.4, 1.17, 1.19). Every fixture is a
// real printing captured once from Scryfall (2026-09-28) and trimmed to the
// fields the registry, the importer and the reference check read; tests
// never call Scryfall.
// ---------------------------------------------------------------------------

type PrintingKey = keyof typeof printingsData;
const printing = (key: PrintingKey) => scryfallCardSchema.parse(printingsData[key]);
const colorKeyOf = (key: PrintingKey) => pickFrameColorKey(frameColorsFromScryfall(printing(key)));

// [fixture, status, template, landOn]
type Row = [PrintingKey, FrameMatchStatus, FrameTemplate, FrameTemplate | undefined];

describe("borderless families (TODO 1.17)", () => {
  const rows: Row[] = [
    // Standard: dark box = exact Borderless; the window-cropped art lands the
    // import on the bordered frame (1.18's owner decision).
    ["m21-315", "exact", "m15borderless", "m15"],
    ["fdn-311", "exact", "m15borderless", "m15"],
    ["blb-286", "exact", "m15borderless", "m15"],
    // WOT #64: anime art with no showcase flag — the standard frame (by eye).
    ["wot-64", "exact", "m15borderless", "m15"],
    // The crown is drawn since 4.6f (DMU #435, the floating crown: exact),
    // and the nickname plate since 6.3a (IKO #275: exact).
    ["dmu-435", "exact", "m15borderless", "m15"],
    ["iko-275", "exact", "m15borderless", "m15"],
    // Planeswalkers (4.33): the light borderless walker, regular (three
    // printed rows) or tall (four), landing on the bordered m15pw (the art
    // crop is the window, 1.18). A run of statics shares a printed row: NEO
    // #303 (Flash + a static + three abilities) is tall, ZNR #281 (two
    // statics + two abilities) regular. An `inverted` printing (WOE #297),
    // a black walker with dark bars (FDN #359, and BLC #78, whose dark bars
    // only look light over its pale art; AFR #284, CMR #512 and MED #GR2
    // are pinned light ones) and a two-colour split frame (ELD #271 GU,
    // DMU #375 GW) are nearest.
    ["m21-280", "exact", "m15borderlesspw", "m15pw"],
    ["m21-279", "exact", "m15borderlesspw", "m15pw"],
    ["znr-281", "exact", "m15borderlesspw", "m15pw"],
    ["m21-281", "exact", "m15borderlesspwtall", "m15pw"],
    ["neo-303", "exact", "m15borderlesspwtall", "m15pw"],
    ["afr-284", "exact", "m15borderlesspwtall", "m15pw"],
    ["cmr-512", "exact", "m15borderlesspwtall", "m15pw"],
    ["med-GR2", "exact", "m15borderlesspw", "m15pw"],
    ["blc-78", "nearest", "m15borderlesspw", "m15pw"],
    ["eld-271", "nearest", "m15borderlesspw", "m15pw"],
    ["woe-297", "nearest", "m15borderlesspwtall", "m15pw"],
    ["fdn-359", "nearest", "m15borderlesspwtall", "m15pw"],
    ["dmu-375", "nearest", "m15borderlesspwtall", "m15pw"],
    // What only the scans show (4.33 skeptic): the SDCC Bolas (PS19 #207)
    // prints the dark dress in gold and four rows on the regular box, Gideon
    // Blackblade (MED #WS2) two statics as two rows on the tall box, Comet
    // (UNF #275) a die-roll table on the tall box, and two Secret Lair
    // walkers (SLD #1619 / #1622) their names lettered across the art.
    ["ps19-207", "nearest", "m15borderlesspwtall", "m15pw"],
    ["med-WS2", "nearest", "m15borderlesspw", "m15pw"],
    ["unf-275", "nearest", "m15borderlesspw", "m15pw"],
    ["sld-1619", "nearest", "m15borderlesspw", "m15pw"],
    ["sld-1622", "nearest", "m15borderlesspw", "m15pw"],
    // Nonbasic lands (4.34): the borderless land frame, exact — and, its art
    // reaching the card edge, the import lands on the bordered land frame
    // (1.18). A mono-colour (MH3 #351), a colourless (CMM #663) and a
    // five-colour land (CMM #659, the gold master) are exact — and, since
    // 4.56 drew the pair masters, the two-colour lands that print the grey
    // bars over a split pinline and box (MID #281, OTJ #304, MKM #328; the
    // fetch land MH3 #353, which prints the two colours it searches for); a
    // crowned one prints the floating crown (4.6f), a nicknamed one its
    // nickname line (6.3).
    ["mh3-351", "exact", "m15borderlessland", "m15land"],
    ["cmm-663", "exact", "m15borderlessland", "m15land"],
    ["cmm-659", "exact", "m15borderlessland", "m15land"],
    ["mid-281", "exact", "m15borderlessland", "m15land"],
    ["otj-304", "exact", "m15borderlessland", "m15land"],
    ["mkm-328", "exact", "m15borderlessland", "m15land"],
    ["mh3-353", "exact", "m15borderlessland", "m15land"],
    ["neo-413", "nearest", "m15borderlessland", "m15land"],
    ["ltc-361", "exact", "m15borderlessland", "m15land"],
    ["ltr-343", "nearest", "m15borderlessland", "m15land"],
    ["ltc-366", "exact", "m15borderlessland", "m15land"],
    // …and the print variations Scryfall can't tell apart, pinned (4.34's
    // skeptic passes and 4.56's, by eye): the spells' dark type bar and box
    // (Cori Mountain Monastery TDM #393, Hall of Echoes FRA #379; the
    // two-colour Restless Bivouac WOE #303 and Sunbaked Canyon ACR #111),
    // the short box (the triome SNC #291, the galaxy-foil SLD #469; the
    // two-colour shock land UNF #277 and check land SLD #456) and 2025's
    // see-through box with a shadow behind the text (the fetch land SPG
    // #109, the reversible shock land ECL #347, FRA #397, SLD #2440).
    ["tdm-393", "nearest", "m15borderlessland", "m15land"],
    ["fra-379", "nearest", "m15borderlessland", "m15land"],
    ["woe-303", "nearest", "m15borderlessland", "m15land"],
    ["acr-111", "nearest", "m15borderlessland", "m15land"],
    ["snc-291", "nearest", "m15borderlessland", "m15land"],
    ["unf-277", "nearest", "m15borderlessland", "m15land"],
    ["sld-456", "nearest", "m15borderlessland", "m15land"],
    ["spg-109", "nearest", "m15borderlessland", "m15land"],
    ["ecl-347", "nearest", "m15borderlessland", "m15land"],
    ["fra-397", "nearest", "m15borderlessland", "m15land"],
    ["sld-2440", "nearest", "m15borderlessland", "m15land"],
    // …and the third look the second skeptic pass found: a dark type bar
    // alone over the tinted box (Theorist's Sanctum FRA #381, Mystic
    // Sanctuary SLD #2143).
    ["fra-381", "nearest", "m15borderlessland", "m15land"],
    ["sld-2143", "nearest", "m15borderlessland", "m15land"],
    ["sld-469", "nearest", "m15borderlessland", "m15land"],
    // MDFC (5.7): nearest on the double-faced body the faces wear (5.4) —
    // a borderless Pathway on the modal land front (5.1b; no bordered twin
    // to land on). Saga / adventure / room (4.38).
    ["znr-284", "nearest", "m15mdfclandfront", undefined],
    ["tdm-383", "nearest", "saga", undefined],
    ["woe-298", "nearest", "adventure", undefined],
    // (A borderless Room on the bordered Room frame since TODO 4.27.)
    ["dsk-334", "nearest", "room", undefined],
    // Showcase runs by collector number. BLB #295–336 is ONE woodland run
    // (#315 and #316 print the same frame, checked by eye); the anime frame
    // is the raised-foil #343–355. Every one is capped at nearest until its
    // border is true: 4.35's five, and the four 7.7's edge contract found
    // (bloomburrow, lotr, avatar, tarkirdraconic — owner decision A8). The
    // LOTR ring left the cap with its Card Conjurer re-source (TODO 4.11):
    // exact once verified — and the Bloomburrow woodland and the Avatar
    // elemental with their footers and title bar built into their masters
    // (TODO 4.11, layout v69; the colourless Arcane Signet, TLE #315, on the
    // silver master), and the Bloomburrow anime with its one master in
    // print's look (TODO 4.11 / 4.35, layout v70) — full bleed, so it lands
    // on the standard frame (1.18: Scryfall's art_crop is the classic
    // window), the anime frame offered.
    ["blb-295", "exact", "bloomburrow", undefined],
    ["blb-316", "exact", "bloomburrow", undefined],
    ["blb-343", "exact", "bloomanime", "m15"],
    ["ltr-306", "exact", "lotr", undefined],
    ["tla-338", "exact", "avatar", undefined],
    ["tle-315", "exact", "avatar", undefined],
    // Text on the art (4.36): TDM clan, source material. `full_art` doesn't
    // exempt a printing from landOn: TLE #1's art_crop is the 626×457 window.
    ["tdm-327", "nearest", "m15borderless", "m15"],
    ["tle-1", "nearest", "m15borderless", "m15"],
    // Posters: unsupported for good, Borderless offered as the nearest (the
    // import lands on bordered M15: SPG #119 crops to the window too).
    ["spg-119", "unsupported", "m15borderless", "m15"],
    // …and HOB #284, the surge-foil twin of the HOB #248 book cover, which
    // Scryfall doesn't flag `poster` (pinned; a land, so the land frame).
    ["hob-284", "unsupported", "m15borderlessland", "m15land"],
    // Set frames: Mystical Archive, Stellar Sights (4.11); Amonkhet
    // Invocations unsupported. STA #1–63 are the Strixhaven Mystical
    // Archive frame since 4.11 wave 2 (exact once verified; the Japanese
    // run and SOA stay nearest: tests/unit/scryfall/mystical-archive-imports.test.ts).
    ["sta-1", "exact", "mysticalarchive", undefined],
    ["eos-1", "nearest", "m15borderlessland", "m15land"],
    ["mp2-1", "unsupported", "m15borderless", "m15"],
    // Tokens (4.37).
    ["wone-1", "nearest", "m15token", undefined],
    // Basics: a textless one is its set's own design, nearest the
    // borderless full-art basic as `borderless/basic` (2026-11-30 — the
    // textless land frame is the black-bordered promos', 4.42); the two-bar
    // FRA run → the same frame (its bars print dark: nearest). Both land on
    // the land frame (the art_crop is the 626×457 window, 1.18) with the
    // borderless full-art basic offered (4.39).
    ["unf-235", "nearest", "fullartland", "m15land"],
    ["fra-382", "nearest", "fullartland", "m15land"],
    // Textless non-basic: the textless frame, nearest (a borderless printing
    // with a type bar; the frame is the black-bordered promos', 4.37).
    ["msh-385", "nearest", "m15textless", undefined],
  ];

  it.each(rows)("%s → %s %s (landOn %s)", (key, status, template, landOn) => {
    const match = frameMatchFromScryfall(printing(key));
    expect([match.status, match.template, match.landOn]).toEqual([status, template, landOn]);
    expect(match.reason === null).toBe(status === "exact");
  });

  it("names why a borderless printing isn't exact", () => {
    // The crown gap dropped with 4.6f (gapDrawnBy: m15borderless draws the
    // floating crown); a crowned borderless printing is exact on its frame.
    expect(frameMatchFromScryfall(printing("dmu-435"))).toMatchObject({
      signature: "borderless/standard",
      status: "exact",
      template: "m15borderless",
    });
    expect(frameMatchFromScryfall(printing("dmu-435")).gaps).toBeUndefined();
    // …and the nickname plate with 6.3a (IKO #275: exact, no gap).
    expect(frameMatchFromScryfall(printing("iko-275"))).toMatchObject({ signature: "borderless/standard", status: "exact" });
    expect(frameMatchFromScryfall(printing("iko-275")).gaps).toBeUndefined();
    expect(frameMatchFromScryfall(printing("eld-271"))).toMatchObject({
      signature: "borderless/planeswalker+two-colour",
      blockedBy: "4.6f",
    });
    // A walker whose every coloured pip is hybrid keeps a two-colour gap —
    // the hybrid dress's own (4.6b split the gap; merged over 4.33's list).
    // Ajani DMU #375 prints a mixed cost (the gold-split dress); here its
    // cost made all hybrid.
    expect(frameMatchFromScryfall({ ...printing("dmu-375"), mana_cost: "{2}{G/W}{G/W}" })).toMatchObject({
      signature: "borderless/planeswalker+two-colour-hybrid",
      blockedBy: "4.6f",
    });
    expect(frameMatchFromScryfall(printing("dmu-375")).signature).toBe("borderless/planeswalker+two-colour");
    // `inverted`: the light frame is its nearest (owner decision
    // 2026-09-26), under a key of its own for the 1.6 log; so is a black
    // walker's dark-barred dress, which no Scryfall field names.
    expect(frameMatchFromScryfall(printing("woe-297"))).toMatchObject({
      signature: "borderless/planeswalker+inverted",
      blockedBy: "4.33",
      reason: expect.stringMatching(/inverted/),
    });
    expect(frameMatchFromScryfall(printing("fdn-359"))).toMatchObject({
      signature: "borderless/planeswalker+dark-bars",
      blockedBy: "4.33",
      reason: expect.stringMatching(/dark name and type bars/),
    });
    expect(frameMatchFromScryfall(printing("m21-280")).signature).toBe("borderless/planeswalker");
    expect(frameMatchFromScryfall(printing("afr-284")).signature).toBe("borderless/planeswalker");
    expect(frameMatchFromScryfall(printing("med-GR2")).signature).toBe("borderless/planeswalker");
    // BLC #78's bars look light over its pale art, but its ink is white:
    // the dark dress, never the pinned light one.
    expect(frameMatchFromScryfall(printing("blc-78")).signature).toBe("borderless/planeswalker+dark-bars");
    // No Scryfall field names these; the pins do, each under a key of its own
    // for the 1.6 log, every gap that holds listed (C1 reads them).
    expect(frameMatchFromScryfall(printing("ps19-207"))).toMatchObject({
      signature: "borderless/planeswalker+dark-bars",
      blockedBy: "4.33",
      reason: expect.stringMatching(/dark name and type bars/),
      gaps: ["dark-bars", "row-box"],
    });
    expect(frameMatchFromScryfall(printing("med-WS2"))).toMatchObject({
      signature: "borderless/planeswalker+row-box",
      blockedBy: "4.33",
      reason: expect.stringMatching(/other ability box/),
      gaps: ["row-box"],
    });
    expect(frameMatchFromScryfall(printing("unf-275"))).toMatchObject({
      signature: "borderless/planeswalker+two-colour",
      gaps: ["two-colour", "row-box"],
    });
    for (const key of ["sld-1619", "sld-1622"] as const) {
      expect(frameMatchFromScryfall(printing(key))).toMatchObject({
        signature: "borderless/planeswalker+lettered-name",
        blockedBy: "4.33",
        reason: expect.stringMatching(/letters its name across the art/),
        gaps: ["lettered-name"],
      });
    }
    // Nonbasic lands (4.34): the land's own gaps, never "no borderless land
    // frame" any more.
    expect(frameMatchFromScryfall(printing("mh3-351"))).toMatchObject({
      signature: "borderless/land",
      exactLabel: "Borderless land",
      reason: null,
    });
    // A two-colour land is no gap since 4.56 (the frame draws its pairs):
    // the base rule answers, exact, with nothing left to name.
    for (const key of ["mid-281", "otj-304", "mkm-328", "mh3-353"] as const) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match, key).toMatchObject({ status: "exact", signature: "borderless/land", reason: null });
      expect(match.gaps, key).toBeUndefined();
      expect(match.blockedBy, key).toBeUndefined();
    }
    expect(frameMatchFromScryfall(printing("neo-413"))).toMatchObject({
      signature: "borderless/land+crown",
      blockedBy: "4.6f",
    });
    // The nickname plate is drawn on the borderless land since 6.3a.
    expect(frameMatchFromScryfall(printing("ltc-361"))).toMatchObject({ signature: "borderless/land", status: "exact" });
    for (const key of ["mh3-351", "mid-281", "znr-284", "eos-1"] as const) {
      expect(frameMatchFromScryfall(printing(key)).blockedBy, key).not.toBe("4.34");
    }
    // The print variations the master doesn't draw (4.37's), pinned: the
    // spells' dark type bar and box, the short box — each named, and every
    // one that holds recorded (FrameMatch.gaps).
    expect(frameMatchFromScryfall(printing("tdm-393"))).toMatchObject({
      signature: "borderless/land+dark-type-and-box",
      reason: "this printing's type bar and text box are dark, and PipGlyph's Borderless Land tints them",
      blockedBy: "4.37",
      gaps: ["dark-type-and-box"],
    });
    expect(frameMatchFromScryfall(printing("fra-379")).signature).toBe("borderless/land+dark-type-and-box");
    // The two-colour runs that print it (WOE, ACR) fall to it now that the
    // two-colour gap is drawn: one gap, the dark one.
    for (const key of ["woe-303", "acr-111"] as const) {
      expect(frameMatchFromScryfall(printing(key)), key).toMatchObject({
        signature: "borderless/land+dark-type-and-box",
        blockedBy: "4.37",
        gaps: ["dark-type-and-box"],
      });
    }
    expect(frameMatchFromScryfall(printing("snc-291"))).toMatchObject({
      signature: "borderless/land+short-box",
      reason: "this printing has the short text box, and PipGlyph's has the regular one",
      blockedBy: "4.37",
      gaps: ["short-box"],
    });
    expect(frameMatchFromScryfall(printing("sld-469"))).toMatchObject({
      signature: "borderless/land+short-box",
      gaps: ["short-box"],
    });
    // 4.56's pins, made BEFORE the two-colour gap closed: the two-colour
    // short-box lands (Unfinity's shock lands, SLD #456–460) …
    for (const key of ["unf-277", "sld-456"] as const) {
      expect(frameMatchFromScryfall(printing(key)), key).toMatchObject({
        status: "nearest",
        signature: "borderless/land+short-box",
        reason: "this printing has the short text box, and PipGlyph's has the regular one",
        blockedBy: "4.37",
        gaps: ["short-box"],
      });
    }
    // … and 2025's see-through box with a shadow behind the text, under the
    // land's own grey bars: every two-colour run from the SPG fetch lands on
    // (a reversible ECL shock land too), and FRA #397–401, which left the
    // dark pins (their type bar is grey).
    for (const key of ["spg-109", "ecl-347", "fra-397", "sld-2440"] as const) {
      expect(frameMatchFromScryfall(printing(key)), key).toMatchObject({
        status: "nearest",
        template: "m15borderlessland",
        signature: "borderless/land+shadow-box",
        reason: "this printing's text box is see-through with a shadow behind the text, and PipGlyph's Borderless Land tints it",
        blockedBy: "4.37",
        gaps: ["shadow-box"],
      });
    }
    // A crowned two-colour land keeps that gap alone (the land masters have
    // no crowned twin); a nicknamed one is exact since 6.3a (the plate).
    expect(frameMatchFromScryfall(printing("ltr-343"))).toMatchObject({ signature: "borderless/land+crown", blockedBy: "4.6f", gaps: ["crown"] });
    expect(frameMatchFromScryfall(printing("ltc-366"))).toMatchObject({ signature: "borderless/land", status: "exact" });
    for (const key of ["fra-381", "sld-2143"] as const) {
      expect(frameMatchFromScryfall(printing(key)), key).toMatchObject({
        signature: "borderless/land+dark-type-bar",
        reason: "this printing's type bar is dark, and PipGlyph's Borderless Land tints it",
        blockedBy: "4.37",
        gaps: ["dark-type-bar"],
      });
    }
    // The references stay exact: the pins name none of them.
    for (const key of ["mh3-351", "cmm-663", "cmm-659", "mid-281", "otj-304", "mkm-328"] as const) {
      expect(frameMatchFromScryfall(printing(key)).gaps, key).toBeUndefined();
    }
    expect(frameMatchFromScryfall(printing("hob-284"))).toMatchObject({
      signature: "borderless/poster",
      forGood: true,
    });
    expect(frameMatchFromScryfall(printing("spg-119"))).toMatchObject({ forGood: true });
    // (blb-343, the anime, was capped by its border, 4.35, until TODO 4.11 /
    // 4.35's layout v70: exact now.)
    expect(frameMatchFromScryfall(printing("blb-343"))).toMatchObject({
      status: "exact",
      exactLabel: "Bloomburrow anime showcase",
    });
  });
});

describe("the borderless land frame, verified or not (TODO 4.34)", () => {
  const imported = (key: PrintingKey, verified: readonly string[]) =>
    finalizeImportMatch(mapScryfallToFormPatch(printing(key), { artPreviewUrl: null }), new Set(verified));

  it("is exact once verified in the card's colour, nearest ('not yet verified') until then — the import lands on the bordered land frame either way", () => {
    const before = imported("mh3-351", []);
    expect(before.frame_match).toMatchObject({
      status: "nearest",
      template: "m15borderlessland",
      landOn: "m15land",
      reason: "not yet verified in red",
      unverified: true,
    });
    expect(before.frame_template).toBe("m15land");
    const after = imported("mh3-351", [frameComboKey("m15borderlessland", "r")]);
    expect(after.frame_match).toMatchObject({ status: "exact", template: "m15borderlessland", landOn: "m15land", reason: null });
    expect("unverified" in (after.frame_match ?? {})).toBe(false);
    expect(after.frame_template).toBe("m15land");
    // Verified in another colour only: still nearest for a colourless land.
    expect(imported("cmm-663", [frameComboKey("m15borderlessland", "r")]).frame_match).toMatchObject({
      status: "nearest",
      reason: "not yet verified in colorless",
    });
    expect(imported("cmm-663", [frameComboKey("m15borderlessland", "c")]).frame_match?.status).toBe("exact");
  });

  it("a two-colour land is exact once the gold `m` is verified — its pair rides that tick (V-A) — and nearest, 'not yet verified in multicolor', until then (TODO 4.56)", () => {
    const before = imported("mid-281", []);
    expect(before.frame_match).toMatchObject({
      status: "nearest",
      template: "m15borderlessland",
      landOn: "m15land",
      reason: "not yet verified in multicolor",
      unverified: true,
    });
    const out = imported("mid-281", [frameComboKey("m15borderlessland", "m")]);
    expect(out.frame_match).toMatchObject({ status: "exact", template: "m15borderlessland", landOn: "m15land", reason: null });
    expect("blockedBy" in (out.frame_match ?? {})).toBe(false);
    expect(colorKeyOf("mid-281")).toBe("m");
    // The landing is the bordered land frame as before (1.18: Scryfall's
    // art is the window crop), which draws its own pair since 4.6b.
    expect(out.frame_template).toBe("m15land");
    // A pinned print stays nearest whatever is verified.
    for (const key of ["unf-277", "spg-109", "woe-303"] as const) {
      expect(imported(key, [frameComboKey("m15borderlessland", "m")]).frame_match?.status, key).toBe("nearest");
    }
  });
});

describe("two-colour borderless lands on the import (TODO 4.56)", () => {
  const patchOf = (key: PrintingKey) => mapScryfallToFormPatch(printing(key), { artPreviewUrl: null });

  it("the patch names the printing's pair and its switch; the card carries both on either land frame", () => {
    const mid = patchOf("mid-281");
    expect(mid).toMatchObject({ color_identity: ["multicolor"], color_pair: "wu", printed_two_color: true, kind: "land" });
    // Landed on the bordered land frame (1.18's landing) …
    expect(importedAnatomy(mid, "m15land")).toEqual({
      style: expect.objectContaining({ twoColor: true }),
      colorIdentity: ["white", "blue"],
    });
    // … or on Borderless Land, the chooser's other option: the pair and
    // the switch stay (before 4.56 the frame drew no pair, and the card
    // fell back to "multicolor" and the gold master).
    expect(importedAnatomy(mid, "m15borderlessland")).toEqual({
      style: expect.objectContaining({ twoColor: true }),
      colorIdentity: ["white", "blue"],
    });
  });

  it("a fetch land prints the two colours it searches for, in printed order, on an empty identity — the land rule m15land already follows", () => {
    for (const [key, pair, words] of [
      ["mh3-353", "wu", ["white", "blue"]],
      ["spg-109", "rw", ["red", "white"]],
    ] as const) {
      const card = printing(key);
      expect(card.color_identity, key).toEqual([]);
      expect(card.produced_mana ?? [], key).toEqual([]);
      expect(landFrameColorRule(card), key).toHaveLength(2);
      const patch = patchOf(key);
      expect(patch, key).toMatchObject({ color_identity: ["multicolor"], color_pair: pair, printed_two_color: true });
      expect(importedAnatomy(patch, "m15borderlessland").colorIdentity, key).toEqual(words);
    }
    // Flooded Strand prints the tinted look (exact); the 2025 Special Guest
    // Arid Mesa the shadow box (nearest).
    expect(frameMatchFromScryfall(printing("mh3-353")).status).toBe("exact");
    expect(frameMatchFromScryfall(printing("spg-109")).status).toBe("nearest");
  });

  it("the old request rows read as answered on the frame itself and on the bordered landing they were logged on", () => {
    expect(signatureDrawnOn("borderless/land+two-colour", "m15borderlessland")).toBe(true);
    // An import's picture is the window's (1.18): a borderless land logs the
    // bordered land frame it landed on — answered there once the borderless
    // twin draws the piece (frames audit 2026-11-22).
    expect(signatureDrawnOn("borderless/land+two-colour", "m15land")).toBe(true);
    expect(signatureDrawnOn("borderless/land+crown", "m15borderlessland")).toBe(false);
    expect(signatureDrawnOn("borderless/land+crown", "m15land")).toBe(false);
    for (const key of ["borderless/land+shadow-box", "borderless/land+short-box", "borderless/land+dark-type-and-box"]) {
      expect(isKnownFrameSignature(key), key).toBe(true);
      expect(signatureDrawnOn(key, "m15borderlessland"), key).toBe(false);
    }
  });
});

describe("full-art and textless families (TODO 1.19)", () => {
  const rows: Row[] = [
    // The 2022 full-art basic: exact on FDN / HOB / DSK, nearest on the 2023
    // ONE / MOM bars (the 4.39 amendment).
    ["fdn-282", "exact", "m15fullartland", undefined],
    ["hob-194", "exact", "m15fullartland", undefined],
    ["dsk-273", "exact", "m15fullartland", undefined],
    ["fin-309", "exact", "m15fullartland", undefined],
    ["one-262", "nearest", "m15fullartland", undefined],
    ["mom-282", "nearest", "m15fullartland", undefined],
    // Split bar (4.40), incl. the 2003 frame (ZEN) and MH1's snow basics.
    ["bfz-250", "nearest", "m15fullartland", undefined],
    ["znr-269", "nearest", "m15fullartland", undefined],
    ["znr-266", "nearest", "m15fullartland", undefined],
    ["snc-272", "nearest", "m15fullartland", undefined],
    ["mh1-250", "nearest", "m15fullartland", undefined],
    ["zen-230", "nearest", "m15fullartland", undefined],
    // Plain bar (4.41).
    ["thb-250", "nearest", "m15fullartland", undefined],
    ["spm-189", "nearest", "m15fullartland", undefined],
    // Coloured border (4.30) and per-set designs (4.11).
    ["dft-507", "nearest", "m15fullartland", undefined],
    ["neo-293", "nearest", "m15fullartland", undefined],
    ["lci-287", "nearest", "m15fullartland", undefined],
    ["ugl-84", "nearest", "m15fullartland", undefined],
    // Textless promos: black border (4.42: the M15 standard until the
    // textless frame is verified in their colour, then exact on it — 4.42a,
    // below), Future Sight (4.43). The 2003 ones (Player Rewards) name the
    // 2003 frame until the textless frame is verified in their colour (owner
    // decision A9: onceVerified). FRA #402 is a serialized headliner (4.27c).
    ["sch-3", "nearest", "m15", undefined],
    ["pf19-1", "nearest", "m15", undefined],
    ["fra-402", "nearest", "m15textless", undefined],
    ["p07-1", "nearest", "modern", undefined],
    ["p10-1", "nearest", "modern", undefined],
    ["fut-19", "nearest", "m15textless", undefined],
    ["mb2-194", "nearest", "m15textless", undefined],
    ["trk-392", "unsupported", "m15land", undefined],
    // Tokens: a full-art token from M20 on wears the full-art design, which
    // PipGlyph doesn't draw yet (4.48): nearest the 2014–19 arch m15token
    // (TODO 1.23 — "the 2015 full-art token IS m15token" was wrong for it).
    // Older ones are 4.43's.
    ["t2xm-4", "nearest", "m15token", undefined],
    // A 2014–19 token that prints text wears the text-box arch (TODO 4.49
    // (b)): TDOM #2 Knight "Vigilance"; TXLN #7 Treasure its artifact dress.
    // Exact here; withVerification makes it nearest until it is verified.
    ["tdom-2", "exact", "m15tokentext", undefined],
    ["txln-7", "exact", "m15tokenartifacttext", undefined],
    ["tlrw-3", "nearest", "m15token", undefined],
    ["tzen-3", "nearest", "m15token", undefined],
    // Japan showcase (black and white border).
    ["dsk-389", "nearest", "m15", undefined],
    ["fdn-428", "nearest", "m15", undefined],
    ["dsk-398", "nearest", "m15", undefined],
    // The Zeta Set: unsupported for good; one-offs nearest M15.
    ["slz-46", "unsupported", "m15", undefined],
    ["sld-364", "nearest", "m15", undefined],
    ["unh-120", "nearest", "split", undefined],
    // The look-alikes that are never full art.
    ["znr-293", "exact", "fullart", undefined],
    // ZNR #305 Kazandu Mammoth, the hedron showcase of a MODAL card: the
    // showcase frame can't dress the Modal kind, so the import lands on the
    // modal front body (5.1b / 5.4).
    ["znr-305", "nearest", "fullart", "m15mdfcfront"],
    // The Expeditions (TODO 4.11 wave 1): exact on their frame (ZNE on the
    // 2020 one, EXP on the 2015 one: tests/unit/scryfall/expedition-imports
    // .test.ts) — but a two-colour land (Flooded Strand: its two colours,
    // landFrameColorRule) prints a split pinline the frames don't draw yet:
    // nearest through the two-colour gap.
    ["zne-1", "nearest", "expeditionland", undefined],
  ];

  it.each(rows)("%s → %s %s (landOn %s)", (key, status, template, landOn) => {
    const match = frameMatchFromScryfall(printing(key));
    expect([match.status, match.template, match.landOn]).toEqual([status, template, landOn]);
  });

  it("rejects a substitute card: not a playable card", () => {
    expect(frameMatchFromScryfall(printing("sznr-1"))).toMatchObject({
      status: "unsupported",
      reject: true,
      forGood: true,
      signature: "substitute-card",
    });
  });

  it("names the 2003 frame for a 2003-frame textless promo until the textless frame is verified (A9)", () => {
    expect(frameMatchFromScryfall(printing("p07-1"))).toMatchObject({
      signature: "textless/old-frame",
      exactLabel: "2003 frame textless promo",
      template: "modern",
      onceVerified: "m15textless",
      blockedBy: "4.43",
    });
    expect(frameMatchFromScryfall(printing("p10-1")).onceVerified).toBe("m15textless");
    // Future Sight's textless printings land on the textless frame until
    // the futureshifted textless body is verified, then there (TODO 4.15c).
    const future = frameMatchFromScryfall(printing("fut-19"));
    expect(future).toMatchObject({ signature: "textless/future", template: "m15textless", onceVerified: "futuretextless", blockedBy: "4.15c" });
    // A later frame that can't dress the kind is never named: the textless
    // frame has no loyalty slot, so a (synthetic) 2003-frame textless
    // planeswalker keeps its walker frame and nothing to swap.
    const walker = frameMatchFromScryfall(
      scryfallCardSchema.parse({
        ...printingsData["p07-1"],
        name: "A Walker",
        type_line: "Legendary Planeswalker — Ajani",
        loyalty: "4",
      }),
    );
    expect(walker).toMatchObject({ signature: "textless/old-frame", template: "m15pw" });
    expect(walker.onceVerified).toBeUndefined();
    // No other fixture names a frame for later — but the M20+ tokens, whose
    // full-art template takes over once verified (TODO 4.48, token/m20; the
    // borderless ones too, still nearest, 1.23).
    for (const key of Object.keys(printingsData) as PrintingKey[]) {
      const match = frameMatchFromScryfall(printing(key));
      if (!match.onceVerified) continue;
      if (match.signature.startsWith("token/m20") || match.signature === "borderless/token") {
        expect(match.onceVerified, key).toMatch(/^m20token/);
        continue;
      }
      // …and the 2015-frame transform printings, whose front body takes
      // over once verified (TODO 5.1a, transform/2015).
      if (match.signature.startsWith("transform/2015")) {
        expect(match.onceVerified, key).toMatch(/^m15dfc(land)?front$/);
        continue;
      }
      // …and the Nyx printings on the plain 2015 frame, whose own frame
      // takes over once verified (TODO 4.7, era/2015+nyx).
      if (match.signature === "era/2015+nyx") {
        expect(match.onceVerified, key).toBe("m15nyx");
        continue;
      }
      // …and the older full-art basics, whose own templates take over once
      // verified (TODO 4.40 / 4.41; tests/unit/creator/older-fullart-basics.test.ts).
      if (match.signature.startsWith("fullart/basic/split-bar") || match.signature === "fullart/basic/plain-bar") {
        expect(match.onceVerified, key).toMatch(/^m15fullartland(zen|snc|thb)$/);
        continue;
      }
      // …and the black-bordered textless promos, whose textless frame takes
      // over once verified (TODO 4.42a; the describe block below).
      if (match.signature === "textless/2015" || match.signature === "textless/2015+grey-rim") {
        expect(match.onceVerified, key).toMatch(/^m15textless(land)?$/);
        continue;
      }
      // …and the borderless textless spells, which name the borderless
      // textless frame once verified, landing on the textless promo frame
      // (TODO 4.37; tests/unit/creator/borderless-textless-frame.test.ts).
      if (match.signature === "borderless/textless") {
        expect(match.onceVerified, key).toBe("m15borderlesstextless");
        continue;
      }
      // …and the source-material printings, which name the source-material
      // frame once verified (TODO 4.36; tests/unit/creator/source-material-frame.test.ts).
      if (match.signature.startsWith("borderless/sourcematerial")) {
        expect(match.onceVerified, key).toBe("sourcematerial");
        continue;
      }
      // …and the futureshifted printings, which name the Future Sight frame
      // once verified (TODO 4.15; tests/unit/scryfall/future-sight-imports.test.ts).
      if (match.signature === "future") {
        expect(match.onceVerified, key).toMatch(/^future(land)?$/);
        continue;
      }
      // …and their textless printings, the textless body (TODO 4.15c).
      if (match.signature.startsWith("textless/future")) {
        expect(match.onceVerified, key).toBe("futuretextless");
        continue;
      }
      // …and the borderless Rooms, which name the Room's borderless dress
      // once verified, landing on the Room frame (TODO 4.27 Room PR 2b;
      // tests/unit/scryfall/room-imports.test.ts).
      if (match.signature === "borderless/room") {
        expect(match.onceVerified, key).toBe("m15borderlessroom");
        continue;
      }
      // …and the black ghostfire walkers, which name the ghostfire walker
      // body once verified, landing on m15pw (TODO 4.5b b3; the test below).
      if (match.signature.startsWith("showcase/tdm/ghostfire/walker")) {
        expect(match.onceVerified, key).toMatch(/^tarkirghostfirepw(tall)?$/);
        continue;
      }
      // …and the Tarkir: Dragonstorm clan showcase, which names its own frame
      // once verified, landing by kind until then (TODO 4.36 part B;
      // tests/unit/creator/tdm-clan-frame.test.ts).
      if (match.signature === "showcase/tdm/clan") {
        expect(match.onceVerified, key).toBe("tdmclan");
        continue;
      }
      expect(match.signature, key).toBe("textless/old-frame");
    }
  });

  it("names the full-art token design for a borderless token once it is verified — still nearest (1.23: every borderless token is M20+)", () => {
    // WONE #1 Cat (2023, borderless, vanilla 2/2): the textless arch stands
    // in, the full-art textless template takes over once verified in white.
    const cat = frameMatchFromScryfall(printing("wone-1"));
    expect(cat).toMatchObject({ signature: "borderless/token", status: "nearest", template: "m15token", onceVerified: "m20token", blockedBy: "4.37" });
    const allM20 = new Set(
      ["m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall"].flatMap((t) =>
        ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t as FrameTemplate, k)),
      ),
    );
    const verified = withVerification(cat, "w", allM20);
    expect(verified).toMatchObject({ status: "nearest", template: "m20token", blockedBy: "4.37", reason: "PipGlyph doesn't have the borderless token frame yet" });
    expect(verified.onceVerified).toBeUndefined();
    // Not verified in the card's colour: the arch stands, and no "not yet
    // verified" rewrite (a borderless token is nearest either way).
    const waiting = withVerification(cat, "w", new Set([...allM20].filter((k) => !k.endsWith("/w"))));
    expect(waiting).toMatchObject({ status: "nearest", template: "m15token", reason: "PipGlyph doesn't have the borderless token frame yet" });
    expect(waiting.unverified).toBeUndefined();
    // The height follows the text (4.48's rule), the Artifact word the
    // artifact template.
    const withText = (extra: Record<string, unknown>) =>
      frameMatchFromScryfall(scryfallCardSchema.parse({ ...printingsData["wone-1"], ...extra }));
    expect(withText({ oracle_text: "Vigilance" }).onceVerified).toBe("m20tokentext");
    expect(
      withText({
        type_line: "Token Artifact — Food",
        oracle_text: "{2}, {T}, Sacrifice this token: You gain 3 life.",
        power: undefined,
        toughness: undefined,
      }).onceVerified,
    ).toBe("m20tokenartifacttext");
  });

  it("keys the full-art basics on set lists, never on the full_art flag alone", () => {
    expect(frameMatchFromScryfall(printing("bfz-250")).blockedBy).toBe("4.40");
    expect(frameMatchFromScryfall(printing("thb-250")).blockedBy).toBe("4.41");
    expect(frameMatchFromScryfall(printing("one-262")).blockedBy).toBe("4.39");
    expect(frameMatchFromScryfall(printing("sld-364")).reason).toBe("full-art one-off");
  });
});

describe("the general signatures (TODO 1.4)", () => {
  const rows: Row[] = [
    // Porcelain Legionnaire NPH #19: a white artifact creature on the 2003
    // frame prints the ARTIFACT frame, which only M15 has.
    ["nph-19", "nearest", "m15artifact", undefined],
    // Flooded Strand KTK #233: a fetch land prints its two colours — the
    // two-colour land frame m15land draws (TODO 4.6b).
    ["ktk-233", "exact", "m15land", undefined],
    // Evolving Wilds MSC #240 stays grey; Fabled Passage and Prismatic Vista
    // print the gold land frame (their scans).
    ["msc-240", "exact", "m15land", undefined],
    ["eld-244", "exact", "m15land", undefined],
    ["mh1-244", "exact", "m15land", undefined],
    // Arid Mesa ZEN #211: the 2003 land frame's two-colour pair, which
    // `modernland` draws since 4.6h (pinline 43→60 %W, box 40→58 on the scan).
    ["zen-211", "exact", "modernland", undefined],
    // Nyx: the THB constellation showcase IS the nyx frame, and an
    // Enchantment Creature borrows it (owner decision A3), so a god is exact
    // (once nyx is verified in its colour); the regular Nyx starfield
    // (THB #18, FDN #27) is M15 with a gap; THS on the 2003 frame is nearest
    // Nyx (Bident of Thassa THS #42).
    ["thb-259", "exact", "nyx", undefined],
    ["thb-18", "nearest", "m15", undefined],
    ["fdn-27", "nearest", "m15", undefined],
    ["ths-42", "nearest", "nyx", undefined],
    // Future Sight: nearest M15 until the Future Sight frame is verified
    // (TODO 4.15; unsupported before PipGlyph drew it).
    ["fut-18", "nearest", "m15", undefined],
    // Extended art.
    ["woe-328", "exact", "extendedart", undefined],
    // Pinned showcase runs.
    // Exact once verified since TODO 4.11 (its border is true now).
    ["ltr-482", "exact", "lotrscroll", undefined],
    ["ltr-602", "nearest", "lotrscroll", "saga"],
    // The Tarkir: Dragonstorm showcases: exact once verified since TODO 4.11
    // (layout v68: the border MSE paints at render time painted under their
    // masters — off BORDER_PENDING_TEMPLATES).
    ["tdm-303", "exact", "tarkirdraconic", undefined],
    // (An Omen since TODO 4.27: the Omen kind, its landing the Omen frame.)
    ["tdm-320", "nearest", "tarkirdraconic", "omen"],
    // The Ghostfire walkers (Ugin #399 / #409, Elspeth #401 / #411) print
    // the frame, but it draws no loyalty shield or ability rows. The black
    // run names the ghostfire WALKER body once verified (TODO 4.5b b3: the
    // `showcase/tdm/ghostfire/walker` rules, nearest on m15pw until the
    // tick — these trimmed printings hold no rules text, so the regular
    // box's rule); the white run keeps 4.5a's landing until 4.30.
    ["tdm-399", "nearest", "m15pw", undefined],
    ["tdm-400", "exact", "tarkirghostfire", undefined],
    ["tdm-401", "nearest", "m15pw", undefined],
    ["tdm-409", "nearest", "tarkirghostfire", "m15pw"],
    ["tdm-411", "nearest", "tarkirghostfire", "m15pw"],
    // The MUL Tarkir dragon wings left the border cap with their Card
    // Conjurer re-source (TODO 4.11): exact once verified — #60 Taigam (W/U)
    // too, the frame's own split wings.
    ["mul-1", "exact", "tarkirdragon", undefined],
    ["mul-60", "exact", "tarkirdragon", undefined],
    // MUL #5 Kwende is one of MUL's Dominaria legends, on the Stained Glass
    // frame since TODO 4.11 wave 2: exact once verified.
    ["mul-5", "exact", "stainedglass", undefined],
    // A snow ARTIFACT prints the snow frame, which the Artifact kind can't
    // take yet: it lands on the artifact frame.
    ["khm-244", "nearest", "m15snow", "m15artifact"],
    // Anatomy gaps on the M15 era: the double-faced marks, the silver
    // border + Un-host layout. The crown is drawn on m15 since TODO 4.6a (a
    // crowned mono legendary is exact), and a two-colour land is no gap
    // since 4.6b: m15land draws its split (Bloodfell Caves KTK #229).
    ["dmu-107", "exact", "m15", undefined],
    // A 2015-frame transform printing is exact on the transform FRONT body
    // (TODO 5.4): the body draws the double-faced marks, so no gap holds.
    ["mid-7", "exact", "m15dfcfront", undefined],
    ["ktk-229", "exact", "m15land", undefined],
    ["ust-1", "nearest", "m15", undefined],
  ];

  it.each(rows)("%s → %s %s (landOn %s)", (key, status, template, landOn) => {
    const match = frameMatchFromScryfall(printing(key));
    expect([match.status, match.template, match.landOn]).toEqual([status, template, landOn]);
  });

  it("names the anatomy gap and the blocking item", () => {
    // The crown on a frame that doesn't draw it (devoid: the owner's call,
    // round 20 — the one crowned devoid printing is another frame); m15
    // (4.6a) and snow (4.6f, wave 2c) draw it.
    const devoid = scryfallCardSchema.parse({ ...printingsData["dmu-107"], frame_effects: ["legendary", "devoid"] });
    expect(frameMatchFromScryfall(devoid)).toMatchObject({
      signature: "era/2015+crown",
      template: "m15devoid",
      blockedBy: "4.6f",
      reason: "PipGlyph doesn't draw the legendary crown on this frame yet",
    });
    const snow = scryfallCardSchema.parse({ ...printingsData["dmu-107"], frame_effects: ["legendary", "snow"] });
    expect(frameMatchFromScryfall(snow)).toMatchObject({ status: "exact", signature: "era/2015", template: "m15snow" });
    expect(frameMatchFromScryfall(printing("dmu-107"))).toMatchObject({ status: "exact", signature: "era/2015" });
    // A 2015-frame transform printing (TODO 5.1a / 5.4): exact on the
    // transform front body — the `dfc` gap is drawn there, so it names no
    // gap; the creator's verification (finalizeImportMatch) says "not yet
    // verified" until BOTH bodies are ticked (tests/unit/scryfall/
    // dfc-imports.test.ts).
    expect(frameMatchFromScryfall(printing("mid-7"))).toMatchObject({
      signature: "transform/2015",
      status: "exact",
      template: "m15dfcfront",
      reason: null,
    });
    expect(frameMatchFromScryfall(printing("mid-7")).gaps).toBeUndefined();
    expect(frameMatchFromScryfall(printing("mid-7")).onceVerified).toBeUndefined();
    // A 2015-frame MODAL printing (TODO 5.1b / 5.4): the same model on the
    // modal front body — the spell front for a sorcery front (ZNR #12
    // Emeria's Call), the land front for a pathway (ZNR #258), exact there;
    // a SNOW modal front (KHM #179 Jorn) is nearest on the plain modal front
    // for its dress (dfc/snow → 5.11, as MH3 #253's devoid hybrid) — never
    // exact on a frame that isn't snow.
    expect(frameMatchFromScryfall(printing("znr-12"))).toMatchObject({
      signature: "modal/2015",
      status: "exact",
      template: "m15mdfcfront",
      reason: null,
    });
    expect(frameMatchFromScryfall(printing("znr-12")).gaps).toBeUndefined();
    expect(frameMatchFromScryfall(printing("znr-12")).onceVerified).toBeUndefined();
    expect(frameMatchFromScryfall(printing("znr-258"))).toMatchObject({
      signature: "modal/2015",
      status: "exact",
      template: "m15mdfclandfront",
    });
    expect(frameMatchFromScryfall(printing("khm-179"))).toMatchObject({ signature: "dfc/snow", status: "nearest", template: "m15mdfcfront", landOn: "m15snow", blockedBy: "5.11" });
    expect(frameMatchFromScryfall(printing("khm-179")).onceVerified).toBeUndefined();
    expect(frameMatchFromScryfall(printing("thb-18")).signature).toBe("era/2015+nyx");
    // The two-colour land frame is drawn (4.6b): the plain era signature.
    expect(frameMatchFromScryfall(printing("ktk-233"))).toMatchObject({ status: "exact", signature: "era/2015" });
    expect(frameMatchFromScryfall(printing("nph-19")).signature).toBe("era/2003/coloured-artifact");
    expect(frameMatchFromScryfall(printing("fut-18"))).toMatchObject({
      signature: "future",
      exactLabel: "Future Sight frame",
      blockedBy: "4.15",
      onceVerified: "future",
    });
  });

  it("lists every anatomy gap that holds, the reason's first (FrameMatch.gaps, for the import dialog's C1)", () => {
    // The crown m15 draws is no gap (4.6a).
    expect(frameMatchFromScryfall(printing("dmu-107")).gaps).toBeUndefined();
    // The crown and the two-colour frame are drawn on Borderless since 4.6f
    // (wave 2a), and the nickname plate since 6.3a: no gaps there.
    expect(frameMatchFromScryfall(printing("iko-275")).gaps).toBeUndefined();
    // A Nyx legendary lands on m15, which draws its crown: the starfield only.
    expect(frameMatchFromScryfall(printing("thb-18")).gaps).toEqual(["nyx"]);
    // A synthetic colour-indicator dot on a legendary: the crown is drawn,
    // the dot isn't.
    const indicator = scryfallCardSchema.parse({ ...printingsData["dmu-107"], color_indicator: ["B"] });
    expect(frameMatchFromScryfall(indicator)).toMatchObject({
      signature: "era/2015+colour-indicator",
      gaps: ["colour-indicator"],
    });
    // …and on the devoid frame, both, in order (the snow frame draws its
    // crown since 4.6f wave 2c: the dot alone there).
    const devoidIndicator = scryfallCardSchema.parse({
      ...printingsData["dmu-107"],
      frame_effects: ["legendary", "devoid"],
      color_indicator: ["B"],
    });
    expect(frameMatchFromScryfall(devoidIndicator).gaps).toEqual(["crown", "colour-indicator"]);
    const snowIndicator = scryfallCardSchema.parse({
      ...printingsData["dmu-107"],
      frame_effects: ["legendary", "snow"],
      color_indicator: ["B"],
    });
    expect(frameMatchFromScryfall(snowIndicator).gaps).toEqual(["colour-indicator"]);
    // No gap rule matched: no list (an exact frame, a nearest showcase).
    expect(frameMatchFromScryfall(printing("m21-315")).gaps).toBeUndefined();
    expect(frameMatchFromScryfall(printing("blb-343")).gaps).toBeUndefined();
  });

  it("keeps the white ghostfire run nearest for its border (4.30); the black run is exact since its ring is painted (4.11)", () => {
    expect(frameMatchFromScryfall(printing("tdm-409"))).toMatchObject({
      signature: "showcase/tdm/ghostfire/white",
      status: "nearest",
      blockedBy: "4.30",
    });
    // The black run's creature (Ugin #399 is a planeswalker, which the kind
    // check caps first — TODO 4.5a): exact once verified, nothing blocking.
    const black = frameMatchFromScryfall(printing("tdm-400"));
    expect(black).toMatchObject({ signature: "showcase/tdm/ghostfire", status: "exact", template: "tarkirghostfire" });
    expect(black.blockedBy).toBeUndefined();
  });

  // TODO 4.5b b3: the black ghostfire run's walkers name the ghostfire
  // WALKER body — the tall box for print's four rows (TDM #399 Ugin and
  // #401 Elspeth print a static over three loyalty rows, both TALL), the
  // regular one for three — nearest on m15pw until the owner ticks the
  // colour, exact on the body after. A printing's text with print's shape
  // (the trimmed fixtures hold none; the words are ours).
  it("lands the black ghostfire walkers on their own body once verified, by the printed rows (4.5b b3)", () => {
    const FOUR_ROWS = "A static ability.\n+1: Draw a card.\n0: Scry 2.\n−3: Destroy target creature.";
    const THREE_ROWS = "+1: Draw a card.\n0: Scry 2.\n−3: Destroy target creature.";
    const withText = (key: "tdm-399" | "tdm-401" | "tdm-409" | "tdm-411", oracle_text: string) =>
      scryfallCardSchema.parse({ ...printingsData[key], oracle_text });
    for (const [key, colour] of [["tdm-399", "c"], ["tdm-401", "w"]] as const) {
      const tall = frameMatchFromScryfall(withText(key, FOUR_ROWS));
      expect(tall, key).toMatchObject({
        status: "nearest",
        template: "m15pw",
        signature: "showcase/tdm/ghostfire/walker/tall",
        onceVerified: "tarkirghostfirepwtall",
        blockedBy: "4.5b",
      });
      expect(tall.landOn, key).toBeUndefined();
      // Before the tick: m15pw, "not yet verified in <colour>".
      expect(withVerification(tall, colour, new Set()), key).toMatchObject({ status: "nearest", template: "m15pw", unverified: true });
      // After: exact on the tall body — and the regular body's tick alone
      // does not move it there.
      expect(withVerification(tall, colour, new Set([`tarkirghostfirepwtall/${colour}`])), key).toMatchObject({
        status: "exact",
        template: "tarkirghostfirepwtall",
        reason: null,
      });
      expect(withVerification(tall, colour, new Set([`tarkirghostfirepw/${colour}`])).template, key).toBe("m15pw");
      // Three rows: the regular body's rule.
      const regular = frameMatchFromScryfall(withText(key, THREE_ROWS));
      expect(regular, key).toMatchObject({ signature: "showcase/tdm/ghostfire/walker", onceVerified: "tarkirghostfirepw", template: "m15pw" });
      expect(withVerification(regular, colour, new Set([`tarkirghostfirepw/${colour}`])).template, key).toBe("tarkirghostfirepw");
      // The import itself: on m15pw today; on the body once verified.
      expect(mapScryfallToFormPatch(withText(key, FOUR_ROWS)).frame_template, key).toBe("m15pw");
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(withText(key, FOUR_ROWS)), new Set([`tarkirghostfirepwtall/${colour}`]));
      expect(finalized.frame_template, key).toBe("tarkirghostfirepwtall");
      expect(finalized.kind, key).toBe("planeswalker");
    }
    // The white run keeps 4.5a's landing and its border blocker (4.30).
    for (const key of ["tdm-409", "tdm-411"] as const) {
      expect(frameMatchFromScryfall(withText(key, FOUR_ROWS)), key).toMatchObject({
        signature: "showcase/tdm/ghostfire/white",
        template: "tarkirghostfire",
        landOn: "m15pw",
        blockedBy: "4.30",
      });
    }
    // The run's other kinds keep the ghostfire frame itself.
    expect(frameMatchFromScryfall(printing("tdm-400"))).toMatchObject({ signature: "showcase/tdm/ghostfire", template: "tarkirghostfire" });
  });

  it("says why a frame that can't dress the kind lands elsewhere", () => {
    expect(frameMatchFromScryfall(printing("khm-244")).reason).toBe(
      "PipGlyph's M15 (2015) Snow frame doesn't dress artifacts yet",
    );
  });

  // TODO 4.5a: the IP showcases draw no loyalty shield and no ability rows,
  // so their walker printings land on m15pw — the Bloomburrow anime Ral
  // (BLB #353, which the owner refused a body for, 2026-09-29) and the white
  // Ghostfire run (its border is 4.30's). The black Ghostfire walkers name
  // their own body once verified (TODO 4.5b b3, below). Captured from
  // Scryfall 2026-09-29.
  it("lands a showcase walker printing on m15pw, naming the missing kind or the unverified body", () => {
    expect(frameMatchFromScryfall(printing("tdm-399"))).toMatchObject({
      status: "nearest",
      template: "m15pw",
      signature: "showcase/tdm/ghostfire/walker",
      onceVerified: "tarkirghostfirepw",
      reason: "PipGlyph's Tarkir: Dragonstorm Ghostfire planeswalker frame isn't verified yet",
    });
    expect(frameMatchFromScryfall(printing("tdm-399")).landOn).toBeUndefined();
    expect(frameMatchFromScryfall(printing("blb-353"))).toMatchObject({
      status: "nearest",
      signature: "showcase/blb/anime",
      template: "bloomanime",
      landOn: "m15pw",
      reason: "PipGlyph's Bloomburrow Anime frame doesn't dress planeswalkers yet",
    });
    // The white run keeps its border blocker next to the kind.
    expect(frameMatchFromScryfall(printing("tdm-411"))).toMatchObject({
      landOn: "m15pw",
      blockedBy: "4.30",
      reason: "PipGlyph doesn't print a white border yet; PipGlyph's Tarkir: Dragonstorm Ghostfire frame doesn't dress planeswalkers yet",
    });
    // The anime run's creatures land on the standard frame since the
    // anime's full bleed (layout v70, 1.18's rule), the frame offered.
    expect(frameMatchFromScryfall(printing("blb-343")).landOn).toBe("m15");
  });

  it("dresses a Theros god on Nyx because its type line says Enchantment (A3)", () => {
    expect(frameMatchFromScryfall(printing("thb-259"))).toMatchObject({
      status: "exact",
      template: "nyx",
      signature: "showcase/thb/constellation",
      reason: null,
    });
    // The same printing typed as a plain creature: Nyx is borrowed for an
    // Enchantment Creature only, so it lands on M15 and says why.
    const plain = scryfallCardSchema.parse({
      ...printingsData["thb-259"],
      type_line: "Legendary Creature — God",
    });
    expect(frameMatchFromScryfall(plain)).toMatchObject({
      status: "nearest",
      template: "nyx",
      landOn: "m15",
      reason: "PipGlyph's Nyx Constellation frame dresses a creature only when it is an enchantment",
    });
    // A THS god on the 2003 frame keeps its nearest Nyx and now lands on it
    // once verified: no kind landing any more.
    const thsGod = scryfallCardSchema.parse({
      ...printingsData["ths-42"],
      name: "A God",
      type_line: "Legendary Enchantment Creature — God",
      colors: ["U"],
      color_identity: ["U"],
    });
    const god = frameMatchFromScryfall(thsGod);
    expect([god.status, god.template, god.landOn]).toEqual(["nearest", "nyx", undefined]);
  });
});

describe("the acceptance's named cases (TODO 1.4 (e))", () => {
  it("Porcelain Legionnaire NPH #19 → m15artifact, white, nearest", () => {
    const patch = mapScryfallToFormPatch(printing("nph-19"));
    expect(patch.frame_match).toMatchObject({ status: "nearest", template: "m15artifact" });
    expect(patch.frame_template).toBe("m15artifact");
    expect(colorKeyOf("nph-19")).toBe("w");
  });

  it("Flooded Strand KTK #233 → m15land, multicolour — its pair and two-colour frame from the fetched lands (TODO 4.6b)", () => {
    const patch = mapScryfallToFormPatch(printing("ktk-233"));
    expect(patch.frame_template).toBe("m15land");
    expect(patch.color_identity).toEqual(["multicolor"]);
    // m15land draws the pair: the land imports W|U with the switch on.
    expect(patch).toMatchObject({ color_pair: "wu", printed_two_color: true });
    // Not Legendary: the import names no crown switch (printing-only, owner
    // round 17), so the new-card default applies.
    expect(importedAnatomy(patch, "m15land")).toEqual({ style: { twoColor: true, collector: "2015", stamp: "none" }, colorIdentity: ["white", "blue"] });
  });

  it("Bident of Thassa THS #42 → nyx, nearest", () => {
    const patch = mapScryfallToFormPatch(printing("ths-42"));
    expect(patch.frame_match).toMatchObject({ status: "nearest", template: "nyx" });
    expect(patch.frame_template).toBe("nyx");
  });

  it("a Future Sight printing → nearest m15 until the Future Sight frame is verified (TODO 4.15)", () => {
    const patch = mapScryfallToFormPatch(printing("fut-18"));
    expect(patch.frame_match).toMatchObject({ status: "nearest", template: "m15", onceVerified: "future" });
    expect(patch.frame_template).toBe("m15");
  });

  it("Sheoldred DMU #435 → m15borderless, landing on bordered m15", () => {
    const patch = mapScryfallToFormPatch(printing("dmu-435"));
    expect(patch.frame_match).toMatchObject({ template: "m15borderless", landOn: "m15" });
    expect(patch.frame_template).toBe("m15");
  });

  it("FDN #282 → m15fullartland, exact", () => {
    expect(mapScryfallToFormPatch(printing("fdn-282")).frame_match).toMatchObject({
      status: "exact",
      template: "m15fullartland",
    });
  });

  it("a showcase walker imports as a planeswalker on m15pw (TODO 4.5a)", () => {
    for (const key of ["blb-353", "tdm-399", "tdm-401", "tdm-409", "tdm-411"] as const) {
      const patch = mapScryfallToFormPatch(printing(key));
      expect(patch.kind, key).toBe("planeswalker");
      expect(patch.frame_template, key).toBe("m15pw");
    }
  });

  it("layout kinds keep frame_template undefined (the kind fixes it) but carry the match", () => {
    const patch = mapScryfallToFormPatch(printing("tdm-320"));
    // (The Omen kind since TODO 4.27, on the Omen frame.)
    expect(patch.kind).toBe("omen");
    expect(patch.frame_template).toBeUndefined();
    expect(patch.frame_match).toMatchObject({ template: "tarkirdraconic", landOn: "omen" });
  });

  it("survives the route's JSON hop", () => {
    const patch = mapScryfallToFormPatch(printing("dmu-435"));
    const wire = JSON.parse(JSON.stringify(patch)) as typeof patch;
    expect(wire.frame_match).toEqual(patch.frame_match);
  });
});

describe("fetch-land colours (landFrameColorRule)", () => {
  it("a fetch land for two basic land types prints those colours", () => {
    expect(landFrameColorRule(printing("ktk-233"))).toEqual(["W", "U"]);
    expect(landFrameColorRule(printing("zen-211"))).toEqual(["W", "R"]);
    expect(landFrameColorRule(printing("zne-1"))).toEqual(["W", "U"]);
  });

  it("a basic-land fetcher: Evolving Wilds grey, Fabled Passage and Prismatic Vista gold", () => {
    expect(landFrameColorRule(printing("msc-240"))).toBeNull();
    expect(colorKeyOf("msc-240")).toBe("c");
    expect(colorKeyOf("eld-244")).toBe("m");
    expect(colorKeyOf("mh1-244")).toBe("m");
  });

  it("Multiversal Passage prints gold on every printing, though Scryfall lists no mana (4.34's survey)", () => {
    // "Choose a basic land type": no produced mana, no identity — the
    // produced-mana rule read colourless (grey), and the borderless SPM
    // #206 was the one borderless land called exact in the wrong colour.
    for (const key of ["spm-180", "spm-206"] as const) {
      expect(printing(key).produced_mana ?? [], key).toEqual([]);
      expect(landFrameColorRule(printing(key)), key).toEqual(["W", "U", "B", "R", "G"]);
      expect(colorKeyOf(key), key).toBe("m");
    }
    expect(frameMatchFromScryfall(printing("spm-180"))).toMatchObject({ status: "exact", template: "m15land" });
    expect(frameMatchFromScryfall(printing("spm-206"))).toMatchObject({
      status: "exact",
      template: "m15borderlessland",
      landOn: "m15land",
    });
  });

  it("a land that produces mana keeps the produced-mana rule", () => {
    expect(landFrameColorRule(printing("ktk-229"))).toBeNull();
    expect(colorKeyOf("ktk-229")).toBe("m");
  });
});

describe("the rule table", () => {
  it("has unique signature keys, all known", () => {
    expect(new Set(FRAME_SIGNATURE_KEYS).size).toBe(FRAME_SIGNATURE_KEYS.length);
    for (const key of FRAME_SIGNATURE_KEYS) expect(isKnownFrameSignature(key)).toBe(true);
    expect(isKnownFrameSignature("borderless/made-up")).toBe(false);
    expect(isKnownFrameSignature(undefined)).toBe(false);
  });

  it("ends in a catch-all, so every printing gets a match", () => {
    expect(FRAME_SIGNATURE_RULES[FRAME_SIGNATURE_RULES.length - 1]?.key).toBe("unknown-frame");
    const odd = scryfallCardSchema.parse({ id: "x", name: "Odd", frame: "3021", type_line: "Sorcery" });
    expect(frameMatchFromScryfall(odd)).toMatchObject({ status: "nearest", template: "m15" });
  });

  it("(d) every FrameTemplate is some rule's outcome, or listed as having no printed signature", () => {
    const reached = templatesReachedByRegistry();
    const missing = FRAME_TEMPLATE_VALUES.filter(
      (t) => !reached.has(t) && !TEMPLATES_WITHOUT_PRINTED_SIGNATURE.includes(t),
    );
    expect(missing).toEqual([]);
    expect(registryCoversEveryTemplate()).toBe(true);
  });

  it("never calls a template whose border isn't true yet exact (4.35, A8)", () => {
    for (const key of Object.keys(printingsData) as PrintingKey[]) {
      const match = frameMatchFromScryfall(printing(key));
      if (isBorderPending(match.template, colorKeyOf(key))) expect(match.status, key).not.toBe("exact");
    }
  });

  /** Where the cap and the edge contract's known failures disagree (empty
   *  when they agree): every known failure but alphaland's corner specks is
   *  capped — a whole template, or exactly its listed colours — and every
   *  cap names a known failure. */
  const capMismatches = (
    failures: Readonly<Record<string, { keys: "all" | readonly string[] }>>,
    templates: ReadonlySet<string>,
    colours: ReadonlyMap<string, ReadonlySet<string>>,
  ): string[] => {
    const out: string[] = [];
    for (const [template, { keys }] of Object.entries(failures)) {
      if (template === "alphaland") continue;
      if (keys === "all") {
        if (!templates.has(template)) out.push(`${template} not capped`);
      } else if ([...(colours.get(template) ?? [])].sort().join() !== [...keys].sort().join()) {
        out.push(`${template} capped on the wrong colours`);
      }
    }
    for (const template of [...templates, ...colours.keys()]) if (!failures[template]) out.push(`${template} capped with no known failure`);
    return out;
  };

  it("caps exactly the edge contract's known failures, but alphaland's invisible corner specks (A8)", () => {
    // Fixing a master strikes it from EDGE_CONTRACT_KNOWN_FAILURES (its
    // it.fails turns red); this test then asks for the cap to go too.
    expect(capMismatches(EDGE_CONTRACT_KNOWN_FAILURES, BORDER_PENDING_TEMPLATES, BORDER_PENDING_COLOURS)).toEqual([]);
    expect(EDGE_CONTRACT_KNOWN_FAILURES.alphaland?.why).toMatch(/^edges pass; corner:/);
    // Both tables are empty since the Bloomburrow anime's layout v70 (TODO
    // 4.11 / 4.35), so the rule is held on synthetic tables too: a whole
    // template, a template's colours, and each way they can disagree.
    const failures = { probe: { keys: "all" as const }, keyed: { keys: ["b", "g"] }, alphaland: { keys: ["b"] } };
    expect(capMismatches(failures, new Set(["probe"]), new Map([["keyed", new Set(["g", "b"])]]))).toEqual([]);
    expect(capMismatches(failures, new Set(), new Map([["keyed", new Set(["b", "g"])]]))).toEqual(["probe not capped"]);
    expect(capMismatches(failures, new Set(["probe"]), new Map([["keyed", new Set(["b"])]]))).toEqual(["keyed capped on the wrong colours"]);
    expect(capMismatches(failures, new Set(["probe", "stray"]), new Map([["keyed", new Set(["b", "g"])]]))).toEqual(["stray capped with no known failure"]);
  });

  it("caps a border-pending template at nearest with the border's reason (synthetic: both tables are empty since v70)", () => {
    // The whole template capped (the avatar, as tla-338 was until v69)…
    let restore = setBorderPendingForTests(["avatar"]);
    try {
      expect(isBorderPending("avatar", "u")).toBe(true);
      const match = frameMatchFromScryfall(printing("tla-338"));
      expect(match).toMatchObject({ status: "nearest", template: "avatar", blockedBy: "4.35" });
      expect(match.reason).toMatch(/Avatar: The Last Airbender.*frame doesn't have the printed border yet$/);
      // …and "never calls a border-pending template exact" holds over every
      // fixture, with at least one capped printing among them.
      let capped = 0;
      for (const key of Object.keys(printingsData) as PrintingKey[]) {
        const m = frameMatchFromScryfall(printing(key));
        if (!isBorderPending(m.template, colorKeyOf(key))) continue;
        capped += 1;
        expect(m.status, key).not.toBe("exact");
      }
      expect(capped).toBeGreaterThan(0);
    } finally {
      restore();
    }
    // …and one colour of a template (expeditionland b / g's shape until 4.11
    // wave 1): Yue (blue) capped, the colourless Arcane Signet not.
    restore = setBorderPendingForTests([], new Map([["avatar", new Set(["u"])]]));
    try {
      expect(frameMatchFromScryfall(printing("tla-338"))).toMatchObject({ status: "nearest", blockedBy: "4.35" });
      expect(frameMatchFromScryfall(printing("tle-315"))).toMatchObject({ status: "exact", template: "avatar" });
    } finally {
      restore();
    }
    expect(isBorderPending("avatar", "u")).toBe(false);
  });

  it("caps no showcase on its border any more (A8)", () => {
    // (The LOTR ring, ltr-306, left the cap with TODO 4.11, the Avatar
    // elemental, tla-338, with layout v69, and the Bloomburrow anime,
    // blb-343, the last, with layout v70.)
    expect(BORDER_PENDING_TEMPLATES.size).toBe(0);
    for (const key of ["ltr-306", "tla-338", "blb-343"] as const) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match.blockedBy, key).not.toBe("4.35");
      expect(match.reason ?? "", key).not.toMatch(/printed border yet/);
    }
  });

  it("caps no Expedition colour any more: Card Conjurer's masters print the border (TODO 4.11 wave 1)", () => {
    // The MSE master's black and green leaked their border (A8, 4.35 (3));
    // the same printing, made to tap for one colour, is exact on both
    // looks in every colour now, and a two-colour one waits on the pairs.
    for (const [set, template] of [["zne", "expeditionland"], ["exp", "expeditionlandbfz"]] as const) {
      const expedition = (mana: string[]) =>
        scryfallCardSchema.parse({
          ...printingsData["zne-1"],
          set,
          name: `Test Expedition ${mana.join("")}`,
          type_line: "Land",
          oracle_text: `{T}: Add ${mana.map((m) => `{${m}}`).join(" or ")}.`,
          produced_mana: mana,
          color_identity: mana,
        });
      for (const mana of ["W", "U", "B", "R", "G", "C"]) {
        expect(frameMatchFromScryfall(expedition([mana])), `${set} ${mana}`).toMatchObject({ status: "exact", template });
      }
      expect(frameMatchFromScryfall(expedition(["W", "U", "B", "R", "G"])), `${set} any`).toMatchObject({ status: "exact", template });
      expect(frameMatchFromScryfall(expedition(["B", "G"])), `${set} BG`).toMatchObject({
        status: "nearest",
        template,
        blockedBy: "4.11",
        gaps: ["two-colour"],
      });
    }
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      expect(isBorderPending("expeditionland", key), key).toBe(false);
      expect(isBorderPending("expeditionlandbfz", key), key).toBe(false);
    }
    expect(BORDER_PENDING_COLOURS.size).toBe(0);
    // The Bloomburrow anime left it with TODO 4.11 / 4.35 (layout v70), the
    // last.
    expect(isBorderPending("bloomanime", "w")).toBe(false);
    // The Avatar elemental and Bloomburrow woodland left it with TODO 4.11
    // (layout v69: MSE's render-time title bar and footers built in).
    expect(isBorderPending("avatar", "w")).toBe(false);
    expect(isBorderPending("bloomburrow", "g")).toBe(false);
    // The LOTR ring left the list with TODO 4.11 (Card Conjurer's masters,
    // opaque to every edge).
    expect(isBorderPending("lotr", "w")).toBe(false);
    // …and the MUL Tarkir dragon wings with TODO 4.11 (Card Conjurer's
    // masters, the printed black border).
    expect(isBorderPending("tarkirdragon", "u")).toBe(false);
    expect(isBorderPending("m15", "w")).toBe(false);
    // The battle left the list with TODO 4.21b: its Card Conjurer master
    // has the printed black border on every colour (the MSE one was a
    // transparent ring) — and the split never was on it.
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      expect(isBorderPending("battle", key), key).toBe(false);
      expect(isBorderPending("split", key), key).toBe(false);
    }
  });

  it("an exact match never needs a reason, a non-exact one always has one", () => {
    for (const key of Object.keys(printingsData) as PrintingKey[]) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match.reason === null, key).toBe(match.status === "exact");
      expect(isKnownFrameSignature(match.signature), key).toBe(true);
    }
  });
});

describe("the snow frames and devoid after 4.6f wave 2c", () => {
  it("a crowned snow pair, a snow dual, a mono snow crown and the crowned snow land import exact: the snow frames draw the band and the pairs", () => {
    expect(frameMatchFromScryfall(printing("khm-224"))).toMatchObject({ status: "exact", signature: "era/2015", template: "m15snow" });
    expect(frameMatchFromScryfall(printing("khm-224")).gaps).toBeUndefined();
    expect(frameMatchFromScryfall(printing("khm-249"))).toMatchObject({ status: "exact", signature: "era/2015", template: "m15snowland" });
    expect(frameMatchFromScryfall(printing("j22-12"))).toMatchObject({ status: "exact", signature: "era/2015", template: "m15snow" });
    expect(frameMatchFromScryfall(printing("dmr-244"))).toMatchObject({ status: "exact", signature: "era/2015", template: "m15snowland" });
  });

  it("a two-colour devoid printing imports exact on the gold devoid frame — every one prints the uniform gold frame (no split); the hybrid devoid MDFC stays nearest", () => {
    expect(frameMatchFromScryfall(printing("ogw-150"))).toMatchObject({ status: "exact", signature: "era/2015", template: "m15devoid" });
    expect(frameMatchFromScryfall(printing("ogw-150")).gaps).toBeUndefined();
    // MH3 #253 Drowner of Truth prints the split hybrid dress on devoid,
    // which no frame draws — and it is a MODAL double-faced card: since
    // 5.1b it lands on the modal front body, nearest for its devoid dress
    // (5.4's `dfc/devoid` → 5.11; tests/unit/scryfall/dfc-imports.test.ts).
    const hybrid = frameMatchFromScryfall(printing("mh3-253"));
    expect(hybrid.status).toBe("nearest");
    expect(hybrid.template).toBe("m15mdfcfront");
    expect(hybrid).toMatchObject({ signature: "dfc/devoid", landOn: "m15devoid", blockedBy: "5.11" });
    // The old "two-colour on devoid" request rows are answered by the gold
    // frame; a snow one may have been a hybrid printing, so it stays open,
    // like m15artifact's.
    expect(signatureDrawnOn("era/2015+two-colour", "m15devoid")).toBe(true);
    expect(signatureDrawnOn("era/2015+two-colour-hybrid", "m15devoid")).toBe(false);
    expect(signatureDrawnOn("era/2015+crown", "m15devoid")).toBe(false);
    expect(signatureDrawnOn("era/2015+crown", "m15snow")).toBe(true);
    expect(signatureDrawnOn("era/2015+two-colour", "m15snowland")).toBe(true);
    expect(signatureDrawnOn("era/2015+two-colour", "m15snow")).toBe(false);
  });
});
