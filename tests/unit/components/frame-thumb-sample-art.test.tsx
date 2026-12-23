// @vitest-environment happy-dom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardPreview } from "@/components/cards/card-preview";
import { frameBackgroundImage, frameMasterKeyForColor } from "@/components/cards/frame-layer";
import { FRAME_THUMB_SAMPLE_ART, FrameThumb } from "@/components/creator/frame-pickers";
import { artFillsCard, artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { isDefaultProfileMedia } from "@/lib/profile/default-media";
import { FRAME_TEMPLATE_VALUES, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.45: the creator's frame tiles for the art-first frames (borderless,
// full-art basics) draw a sample art in the profile's art slot under the
// master — their masters are see-through where the art goes, so the bare
// master read as a black tile. The owner added six more near-black tiles on
// 2026-09-27 (Anime, Ghostfire, the ZNR hedron, both textless frames, Nyx):
// no rule picks exactly those, so they opt in by name
// (FrameProfile.pickerSampleArt). The full-art tokens (TODO 4.48 / 4.50,
// 2026-09-29) opt in too: their art runs to the black ring, so their bare
// masters are two pills on a clear card. Every other tile is drawn exactly
// as before, and no card surface ever draws the sample.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

const ART_FIRST: FrameTemplate[] = [
  "m15borderless",
  "m15borderlessartifact",
  // The borderless light box (TODO 4.37): art to the edges.
  "m15borderlesslight",
  "m15borderlessland",
  // The Spacecraft's borderless dress (TODO 4.27a step 2): the borderless
  // artifact frame's art to the edges.
  "m15borderlessstation",
  // 4.33's borderless planeswalkers: art to the edges, so art-first by rule.
  "m15borderlesspw",
  "m15borderlesspwtall",
  // The borderless double-faced bodies (TODO 5.7): art to the edges.
  "m15borderlessdfcfront",
  "m15borderlessdfcback",
  "m15borderlessmdfcfront",
  "m15borderlessmdfcback",
  // The Room's borderless dress (TODO 4.27 Room PR 2b): the first landscape
  // frame with art to the edges, so art-first by rule.
  "m15borderlessroom",
  // The Bloomburrow anime (TODO 4.11 / 4.35, layout v70): full bleed as
  // printed, so art-first by rule (it opted in by name before).
  "bloomanime",
  "m15fullartland",
  "fullartland",
  // 4.40's New Capenna ring and 4.41's plain bar: the art to the black ring.
  "m15fullartlandsnc",
  "m15fullartlandthb",
  // …and the Universes Beyond full-art basic (4.25 / 4.39): the 2022 design's.
  "m15fullartlandub",
  // …and the borderless textless frame (TODO 4.37): art to the top and side edges.
  "m15borderlesstextless",
  // …and the source-material frame (TODO 4.36): the same.
  "sourcematerial",
];
/** The full-art tokens (4.48 / 4.50), in FRAME_TEMPLATE_VALUES order. */
const M20_TOKENS: FrameTemplate[] = [
  "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
  // …and their Nyx dress (TODO 4.51): the same clear masters.
  "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
];
/** The owner's six (2026-09-27) and the full-art tokens, in
 *  FRAME_TEMPLATE_VALUES order. */
/** The station frame's two (TODO 4.27a, PR 2): the picture runs under the
 *  whole frame, so an empty tile was bars over nothing. */
// …and its extended-art dress (step 2), whose picture runs under it too.
const STATION: FrameTemplate[] = ["m15station", "m15stationland", "extendedartstation"];
// …and 4.40's stone ring, whose window is 72 % of the card's height.
const OPT_IN: FrameTemplate[] = ["m15station", "m15stationland", ...M20_TOKENS, "tarkirghostfire", "tarkirghostfirepw", "tarkirghostfirepwtall", "tdmclan", "fullart", "extendedartstation", "m15fullartlandzen", "m15textless", "m15textlessland", "nyx"];
/** Every tile that draws the sample — exactly these 19 of the 52 templates,
 *  in FRAME_TEMPLATE_VALUES order. Spelled out, not derived, so a flag that
 *  leaks through a profile spread (or a widened rule) fails here. */
const SAMPLED: FrameTemplate[] = [
  "m15station",
  "m15stationland",
  ...M20_TOKENS,
  "m15borderless",
  "m15borderlessartifact",
  // The borderless light box (TODO 4.37): art-first like the dark one.
  "m15borderlesslight",
  // 4.34's borderless land: art-first like the other borderless frames.
  "m15borderlessland",
  "m15borderlessstation",
  "m15borderlesspw",
  "m15borderlesspwtall",
  "m15borderlessdfcfront",
  "m15borderlessdfcback",
  "m15borderlessmdfcfront",
  "m15borderlessmdfcback",
  // The Room's borderless dress (TODO 4.27 Room PR 2b): art-first by rule.
  "m15borderlessroom",
  "bloomanime",
  "tarkirghostfire",
  // The Tarkir ghostfire walker (TODO 4.5b b3): the base's clear masters and
  // window, so its tiles opt in as the base does.
  "tarkirghostfirepw",
  "tarkirghostfirepwtall",
  // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): its window
  // stops at the black body, so not art-first by rule, but its master is
  // clear above it — opted in by name.
  "tdmclan",
  "fullart",
  "extendedartstation",
  "m15fullartland",
  "fullartland",
  "m15fullartlandzen",
  "m15fullartlandsnc",
  "m15fullartlandthb",
  "m15fullartlandub",
  "m15textless",
  "m15textlessland",
  // The borderless textless frame (TODO 4.37): art-first by rule.
  "m15borderlesstextless",
  // The source-material frame (TODO 4.36): art-first by rule.
  "sourcematerial",
  "nyx",
];
/** Tiles between the six on window size and brightness that stay as they
 *  were (owner decision 2026-09-27). */
const NEIGHBOURS_LEFT_OUT: FrameTemplate[] = ["m15pw", "m15token", "m15tokenartifact", "expeditionland"];
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
type TileType = { cardType?: string | null; supertype?: string | null } | null;
const TYPES: TileType[] = [null, { cardType: "artifact" }, { cardType: "land" }, { cardType: "creature", supertype: "Artifact" }];

function tile(template: FrameTemplate, colorKey: string, type: TileType) {
  return render(<FrameThumb template={template} colorKey={colorKey} type={type} />).container
    .firstElementChild as HTMLElement;
}

describe("artFillsCard — which frames are art-first", () => {
  it("is the borderless M15 skins, the borderless land, the borderless planeswalkers and the full-art basics with art to the ring, nothing else", () => {
    expect(FRAME_TEMPLATE_VALUES.filter((t) => artFillsCard(getFrameProfile(t)))).toEqual(ART_FIRST);
  });

  it("takes m15fullartland's inset window through its basic-symbol slot, not its edges", () => {
    const p = getFrameProfile("m15fullartland");
    expect(artReachesCardEdge(p)).toBe(false);
    expect(artFillsCard(p)).toBe(true);
    // The same tall window without a basic's symbol slot (a showcase's)…
    expect(artFillsCard({ artSlot: p.artSlot })).toBe(false);
    // …and a basic's symbol slot on a framed window (an M15 land's) are not.
    expect(artFillsCard({ artSlot: getFrameProfile("m15land").artSlot, basicSymbol: p.basicSymbol })).toBe(false);
  });

  it("a basic's inset window qualifies at 85 % or more on BOTH axes", () => {
    const { basicSymbol } = getFrameProfile("m15fullartland");
    // Inset 5 % from the top-left, so no window here reaches a card edge.
    const win = (widthPct: number, heightPct: number) => ({ topPct: 5, leftPct: 5, widthPct, heightPct });
    expect(artFillsCard({ artSlot: win(85, 85), basicSymbol })).toBe(true);
    expect(artFillsCard({ artSlot: win(84.9, 90), basicSymbol })).toBe(false);
    expect(artFillsCard({ artSlot: win(90, 84.9), basicSymbol })).toBe(false);
  });
});

describe("pickerSampleArt — the owner's six near-black tiles (and the full-art tokens) opt in by name", () => {
  it("is set (to true) on exactly the six profiles, the six full-art tokens and the station pair, none of them art-first", () => {
    const flagged = FRAME_TEMPLATE_VALUES.filter((t) => "pickerSampleArt" in getFrameProfile(t));
    expect(flagged).toEqual(OPT_IN);
    for (const t of OPT_IN) {
      expect(getFrameProfile(t).pickerSampleArt, t).toBe(true);
      expect(artFillsCard(getFrameProfile(t)), t).toBe(false);
    }
  });

  it("leaves out the frames between them on window size and brightness", () => {
    for (const t of NEIGHBOURS_LEFT_OUT) {
      const p = getFrameProfile(t);
      expect(p.pickerSampleArt, t).toBeUndefined();
      expect(artFillsCard(p), t).toBe(false);
    }
  });
});

describe("FrameThumb — art-first and opted-in tiles draw a sample art under the master", () => {
  it("draws the sample on exactly 40 of the 112 templates, on every colour and type dress", () => {
    const drawn = new Set<FrameTemplate>();
    for (const template of FRAME_TEMPLATE_VALUES) {
      const counts = { with: 0, without: 0 };
      for (const key of KEYS) {
        for (const type of TYPES) {
          const el = tile(template, key, type);
          counts[el.querySelector("[data-frame-sample-art]") ? "with" : "without"]++;
          cleanup();
        }
      }
      // All or nothing per template.
      expect(counts.with === 0 || counts.without === 0, template).toBe(true);
      if (counts.with > 0) drawn.add(template);
    }
    // 47 (48 before TODO 4.54 retired the Alpha token) + 4.34's borderless land + 4.33's two borderless planeswalkers +
    // 4.52's emblem, whose silver master reads as itself on the tile + 5.1a's
    // five transform bodies + 5.1b's four modal bodies (opaque M15 masters:
    // no sample).
    // + 4.5c's Vehicle frame (an opaque M15 master: no sample).
    // + the station frame's two (TODO 4.27a) + the Nyx dress (TODO 4.7)
    // + 4.25's three Universes Beyond frames (opaque masters too).
    // + extended art's land dress (TODO 4.7, owner Round 63: opaque masters).
    // + the Spacecraft's two dresses (TODO 4.27a step 2: sampled, above)
    // + 4.40 / 4.41's three older full-art basics.
    // + the borderless double-faced bodies (TODO 5.7: art to the edges, sampled).
    // + the double-faced saga front (TODO 5.5 (b): the saga's opaque master)
    // + its back (5.5 (b) PR 2: the same opaque master).
    // + the full-art token's six Nyx dresses (TODO 4.51: sampled, above).
    // + the arch token's tall box (TODO 4.55: opaque masters, no sample).
    // + the Prepare frame (TODO 4.27: M15's opaque master, no sample).
    // + the 2015 Expeditions (TODO 4.11 wave 1: no sample, as the 2020 look).
    // + the New Capenna Art Deco (TODO 4.11 wave 2).
    // + the D&D Sourcebook (TODO 4.11 wave 2: an opaque page round its window, no sample).
    // + the MKM dossier (TODO 4.11 wave 2: an opaque folder round its photo, no sample).
    // + the Enchanting Tales (TODO 4.11 wave 2: the art window under the
    //   whole frame, but not to the top or bottom edge — no sample).
    // + the Dominaria United Stained Glass (TODO 4.11 wave 2: an opaque frame round its window, no sample).
    // + the Strixhaven Mystical Archive (TODO 4.11 wave 2: see below).
    // + the Doctor Who TARDIS (TODO 4.11 wave 2: an opaque police box round its window, no sample).
    // + the OTJ Breaking News (TODO 4.11 wave 2: an opaque page round its picture, no sample).
    // + the saga creature (TODO 4.5d: the saga's opaque master, no sample).
    // + its double-faced back (TODO 4.5d part B: the same, no sample).
    // + the Universes Beyond extended-art pair (TODO 4.25: opaque masters
    //   round the window, no sample — as extended art).
    // + the Innistrad: Double Feature frame and its land dress (TODO 5.9:
    //   the M15 frame's opaque masters, no sample).
    // + the textured saga (TODO 4.5d: the saga's opaque master, no sample).
    // + the Universes Beyond full-art basic (TODO 4.25 / 4.39: art-first,
    //   the 2022 design's window — a sample).
    // + extended art's Nyx and snow dresses (TODO 4.72: extendedart's alpha,
    //   no sample — as extended art).
    // + the borderless textless frame (TODO 4.37: art-first, the sample drawn).
    // + the borderless light box (TODO 4.37: art-first, the sample drawn).
    // + the Ravnica City (TODO 4.61: an opaque city round its window, no sample).
    // + the source-material frame (TODO 4.36: art-first, the sample drawn).
    // + the Modern Horizons 2 sketch pair (TODO 4.67: the M15 frame's opaque
    //   masters, no sample).
    // + the Omen frame (TODO 4.27: M15's opaque master, no sample).
    // + the Room (TODO 4.27: its opaque bodies round one window, no sample).
    // + the leveler frame (TODO 4.5e: M15's opaque masters, no sample).
    // + the mutate frame (TODO 4.7's mutate: M15's masters, the art window
    //   opaque round it — the see-through bars are under the window: no sample).
    // + the Class and Case frames (TODO 4.5e: opaque bodies round their tall
    //   column, no sample).
    // + the Modern Horizons 2 sketch aftermath and saga (TODO 4.67 follow-
    //   ups: the layouts' opaque bodies round their windows, no sample).
    // + the futureshifted pair (TODO 4.15: an opaque frame round its round
    //   window, no sample).
    // + the Prototype frame (TODO 4.7: M15 artifact's opaque master, no sample).
    // + the Ixalan parchment land back (TODO 5.8: an opaque parchment round
    //   its window, no sample — a back body).
    // + the Modern Horizons 2 sketch walker (TODO 4.67 follow-up: no sample).
    // + the 1997 frame's reprint look (TODO 4.10e: retro's opaque masters,
    //   no sample).
    // + the split frame's fuse dress (TODO 4.7's fuse: split's opaque bodies
    //   round their windows, no sample).
    // + the futureshifted textless body (TODO 4.15c: the spell frame's
    //   opaque master grown down round its tall window, no sample).
    // + the futureshifted pair's 2024 redrawing (TODO 4.15d: the 2007 masters
    //   toned, no sample).
    // + the textured Class and Case (TODO 4.5e PR 3: opaque bodies round
    //   their tall column, no sample).
    // + the Universes Beyond Vehicle (a 4.25 follow-up: m15ubartifact's opaque
    //   window with the bronze frame, no sample).
    // + the transform planeswalker bodies (TODO 5.13b: m15pw's opaque
    //   masters round their window, no sample).
    // + the modal walker bodies (TODO 5.13c: m15pw's opaque masters with the
    //   modal housing and strip, no sample).
    // + the bordered tall walker (TODO 4.7's tall walker: m15pw's window and
    //   box, no sample — as m15pw).
    // + the extended-art Universes Beyond Vehicle (a 4.25 follow-up:
    //   extendedartub's opaque frame with the bronze field, no sample).
    // + the extended-art Vehicle (TODO 4.5f: extendedart's opaque artifact
    //   bars with the bronze field, no sample).
    // + the dungeon (TODO 4.86: its map's window holds the floor, not a
    //   picture — no sample).
    // + the Room's borderless dress (TODO 4.27 Room PR 2b: art-first, the
    //   sample drawn).
    // + the extended-art planeswalker (TODO 4.5b b2: not art-first — its
    //   black border rows round the art, as extendedart's — no sample).
    // + the Tarkir ghostfire walker's two (TODO 4.5b b3: the base's clear
    //   masters, opted in by name as the base is — the sample drawn).
    // + the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B: clear above
    //   its black body, opted in by name — the sample drawn).
    expect(FRAME_TEMPLATE_VALUES).toHaveLength(151);
    expect(FRAME_TEMPLATE_VALUES.filter((t) => drawn.has(t))).toEqual(SAMPLED);
  });

  it.each(SAMPLED)("%s: sample art in the art slot, the frame on a layer above it", (template) => {
    // (ONE picture under the whole frame samples that rect: the station pair.)
    const slot = getFrameProfile(template).underFrameArt?.artSlot ?? getFrameProfile(template).artSlot;
    for (const key of KEYS) {
      for (const type of TYPES) {
        const el = tile(template, key, type);
        const masterKey = frameMasterKeyForColor(getFrameProfile(template), key, type);
        expect(el.dataset.frameKey).toBe(masterKey);
        // The tile's own background no longer carries the frame.
        expect(el.style.backgroundImage).toBe("");
        const [art, frame, ...rest] = [...el.children] as HTMLElement[];
        expect(rest).toHaveLength(0);
        expect(art.hasAttribute("data-frame-sample-art")).toBe(true);
        expect(art.style.backgroundImage).toContain(FRAME_THUMB_SAMPLE_ART);
        expect([art.style.top, art.style.left, art.style.width, art.style.height]).toEqual([
          `${slot.topPct}%`,
          `${slot.leftPct}%`,
          `${slot.widthPct}%`,
          `${slot.heightPct}%`,
        ]);
        // Later in the DOM = painted above the art, as long as neither layer
        // lifts itself with a z-index.
        for (const layer of [art, frame]) {
          expect(layer.style.zIndex).toBe("");
          expect(layer.className).not.toMatch(/(^|\s)-?z-/);
        }
        expect(frame.hasAttribute("data-frame-layer")).toBe(true);
        expect(frame.style.backgroundImage).toBe(frameBackgroundImage(template, masterKey));
        cleanup();
      }
    }
  });

  it("the six's windows are their own profiles' (not a full-card rect)", () => {
    const expected: Record<string, [number, number]> = {
      // Inside its painted ring since TODO 4.11 (layout v68).
      tarkirghostfire: [(1344 / 1500) * 100, (1806 / 2100) * 100],
      // …and its walker bodies (TODO 4.5b b3), on the base's slot.
      tarkirghostfirepw: [(1344 / 1500) * 100, (1806 / 2100) * 100],
      tarkirghostfirepwtall: [(1344 / 1500) * 100, (1806 / 2100) * 100],
      // The TDM clan showcase (4.36 part B): the card's width, down to its
      // black body (row 1176, the art-window check's 0.1 % to spare).
      tdmclan: [100, (1176 / 2100) * 100 + 0.1],
      // Layout v35 (4.17b): nyx's and fullart's art run under the whole text
      // box (fullart's out past its ring's rim too).
      // …and since TODO 4.11 (layout v63) fullart's is Card Conjurer's art
      // bounds under the whole frame.
      fullart: [92.2, 86.6],
      // The textless promo pair (layout v58): CC's art bounds.
      m15textless: [87.6, 86.47],
      m15textlessland: [87.6, 86.47],
      nyx: [88, 81.8],
      // 4.40's stone ring: the window's box.
      m15fullartlandzen: [85.2, 72.4],
      // The full-art tokens: CC's art bounds with 7.6's overscan.
      ...Object.fromEntries(M20_TOKENS.map((t) => [t, [92.2, 89.6] as [number, number]])),
      // The station pair: the picture under the whole frame (its `underFrameArt` rect).
      ...Object.fromEntries(STATION.map((t) => [t, [getFrameProfile(t).underFrameArt!.rect.widthPct, getFrameProfile(t).underFrameArt!.rect.heightPct] as [number, number]])),
    };
    for (const t of OPT_IN) {
      const art = tile(t, "u", null).querySelector<HTMLElement>("[data-frame-sample-art]")!;
      expect([art.style.width, art.style.height], t).toEqual(expected[t].map((v) => `${v}%`));
      cleanup();
    }
  });

  it("every other tile is drawn as before: the frame is the tile's own background, no sample", () => {
    for (const template of FRAME_TEMPLATE_VALUES.filter((t) => !SAMPLED.includes(t))) {
      for (const key of KEYS) {
        for (const type of TYPES) {
          const el = tile(template, key, type);
          const masterKey = frameMasterKeyForColor(getFrameProfile(template), key, type);
          expect(el.querySelector("[data-frame-sample-art], [data-frame-layer]"), template).toBeNull();
          expect(el.children, template).toHaveLength(0);
          expect(el.dataset.frameKey).toBe(masterKey);
          expect(el.style.backgroundImage).toBe(frameBackgroundImage(template, masterKey));
          cleanup();
        }
      }
    }
  });

  it("the sample is one of the app's own built-in banners, served from public/", () => {
    expect(isDefaultProfileMedia(FRAME_THUMB_SAMPLE_ART, "banner")).toBe(true);
    expect(existsSync(path.join(process.cwd(), "public", FRAME_THUMB_SAMPLE_ART))).toBe(true);
  });
});

describe("a picker-tile thing only — no card surface draws the sample", () => {
  const CASES: Array<{ cardType: CardType; colorIdentity: ColorIdentity[] }> = [
    { cardType: "land", colorIdentity: ["green"] },
    { cardType: "creature", colorIdentity: ["blue"] },
    { cardType: "artifact", colorIdentity: [] },
    { cardType: "instant", colorIdentity: ["white", "black"] },
  ];

  it.each(SAMPLED)("%s: the card preview never draws it, with or without art", (template) => {
    for (const c of CASES) {
      for (const artUrl of [null, "https://example.test/art.webp"]) {
        const html = render(
          <CardPreview title="No Art Yet" {...c} artUrl={artUrl} frameStyle={{ template }} />,
        ).container.innerHTML;
        expect(html).toContain(`/frames/${template}/`);
        expect(html).not.toContain(FRAME_THUMB_SAMPLE_ART);
        expect(html).not.toContain("data-frame-sample-art");
        cleanup();
      }
    }
  });

  // The flag and the sample are read by the tile alone: nothing under lib/
  // (the bake, OG images, the finishes), components/ or app/ else mentions
  // them, so no card, preview or bake can start drawing it by accident.
  const ROOTS = ["lib", "components", "app"];
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) return sources(p);
      return /\.(ts|tsx|mjs|js)$/.test(name) ? [p] : [];
    });
  }
  const ALL = ROOTS.flatMap((r) => sources(path.join(process.cwd(), r))).map((p) => ({
    rel: path.relative(process.cwd(), p),
    text: readFileSync(p, "utf8"),
  }));

  it("pickerSampleArt is declared and set in the profiles, and read only by FrameThumb", () => {
    expect(ALL.filter((f) => f.text.includes("pickerSampleArt")).map((f) => f.rel).sort()).toEqual([
      "components/creator/frame-pickers.tsx",
      "lib/cards/template-layout.ts",
    ]);
    const layout = ALL.find((f) => f.rel === "lib/cards/template-layout.ts")!.text;
    expect(layout.match(/pickerSampleArt: true/g)).toHaveLength(OPT_IN.length);
    expect(layout).not.toMatch(/(?<!FrameProfile)\.pickerSampleArt\b/);
    const pickers = ALL.find((f) => f.rel === "components/creator/frame-pickers.tsx")!.text;
    expect(pickers.match(/(?<!FrameProfile)\.pickerSampleArt\b/g)).toHaveLength(1);
  });

  it("the sample art path lives in the picker alone", () => {
    const file = path.basename(FRAME_THUMB_SAMPLE_ART);
    // …and in the frame gallery's empty frame (/frames, TODO NV8): a
    // picker-style tile of a frame no public card wears yet — no card, no
    // preview, no bake. Its copy of the path is held to this one by
    // tests/unit/frames/frame-gallery.test.ts.
    expect(ALL.filter((f) => f.text.includes(file)).map((f) => f.rel)).toEqual([
      "components/creator/frame-pickers.tsx",
      "components/frames/frame-master-placeholder.tsx",
    ]);
    expect(
      ALL.filter((f) => f.text.includes("FRAME_THUMB_SAMPLE_ART")).map((f) => f.rel),
    ).toEqual(["components/creator/frame-pickers.tsx"]);
  });
});
