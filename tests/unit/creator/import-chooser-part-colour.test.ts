import { describe, expect, it } from "vitest";
import partColourFixture from "../scryfall/fixtures/part-colour-printings.json";
import fuseFixture from "../scryfall/fixtures/fuse-printings.json";
import sketchFixture from "../scryfall/fixtures/mh2-sketch-printings.json";
import roomFixture from "../scryfall/fixtures/room-printings.json";
import prepareFixture from "../scryfall/fixtures/prepare-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch, printingTreatmentOffer, type ScryfallImportPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { appliedImportFrameChoice, frameFitsImport, importFramePlan, importedKindOf, type ImportFramePlan } from "@/lib/creator/import-frame-choice";
import { importPartColoursShortOn } from "@/lib/cards/part-color";
import { partColorGateError } from "@/lib/cards/frame-availability";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.27's Room follow-up (b) — the import's frame chooser offers a frame
// that draws each part in its own colour (TODO 4.26: split, aftermath, the
// Room and their dresses — the fuse dress, the MH2 sketch aftermath, the
// borderless Room) only where the look the import lands with keeps BOTH
// parts' colours there. On main it judged such a frame in the first part's
// colour alone, so a two-colour card was offered a dress verified in its
// first part's colour only — and the pick could not keep the second: the
// save's gate holds that part to its colour (partColorGateError). ONE rule,
// importPartColoursShortOn (lib/cards/part-color.ts), read by the chooser's
// options, "Keep my current frame", the creator's re-check of a pick
// (frameFitsImport) and the toast's "Use …" offer (printingTreatmentOffer).
// A one-colour card, a card landing with the look off and every other frame
// are judged as before (the fixture diff in the PR: only the two-colour
// part-colour rows moved, and only to "not offered").
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERYTHING = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
/** Every frame in every colour, but `template` in `keys` alone. */
const only = (template: FrameTemplate, ...keys: string[]) =>
  new Set([...EVERYTHING].filter((key) => !key.startsWith(`${template}/`) || keys.some((k) => key === frameComboKey(template, k))));

const printing = (raw: unknown) => scryfallCardSchema.parse(raw);
const FIRE_ICE = printing((partColourFixture as { printings: Record<string, unknown> }).printings["dmr-215"]);
const WEAR_TEAR = printing((fuseFixture as { printings: Record<string, unknown> }).printings["cmr-456"]);
const ROAD_RUIN = printing((sketchFixture as Record<string, unknown>)["mh2-376"]);
const ROOMS = (roomFixture as { printings: Record<string, unknown> }).printings;

/** The /api/scryfall/named patch: mapped, then finalized. */
const imported = (card: ReturnType<typeof printing>, keys: ReadonlySet<string>): ScryfallImportPatch =>
  finalizeImportMatch(mapScryfallToFormPatch(card), keys);

const offered = (plan: ImportFramePlan) =>
  plan.mode === "choose" ? [...plan.options, ...plan.moreOptions].map((option) => option.template) : [];

/** What a pick of `template` would save: the look the import lands with
 *  (importedAnatomy), and — with it on — whether the save's gate passes the
 *  second part's colour. */
function pickKeepsBoth(patch: ScryfallImportPatch, template: FrameTemplate, keys: ReadonlySet<string>): boolean {
  const look = importedAnatomy(patch, template).style.partColor !== false;
  return look && partColorGateError(template, patch.back_face?.color_identity, keys) === null;
}

describe("the borderless Room's dress (DSK #342 / #343, Room PR 2b)", () => {
  // Restricted Office // Lecture Hall is white | blue, Roaring Furnace //
  // Steaming Sauna red | blue: each lands on the Room frame (1.18), which
  // keeps both doors, the dress offered beside it.
  for (const [key, first, firstWord] of [
    ["dsk-342", "w", "white"],
    ["dsk-343", "r", "red"],
  ] as const) {
    const card = printing(ROOMS[key]);

    it(`${key}: the dress verified in the first door's colour (${firstWord}) alone is not offered — main offered it`, () => {
      const keys = only("m15borderlessroom", first);
      const patch = imported(card, keys);
      // The landing keeps both doors on the Room frame; its words name the
      // colour the dress waits for (#929).
      expect(patch.kind).toBe("room");
      expect(patch.printed_part_color).toBeUndefined();
      expect(patch.frame_match).toMatchObject({ status: "nearest", template: "room", reason: "not yet verified in blue" });
      expect(importPartColoursShortOn("m15borderlessroom", patch, keys)).toEqual(["u"]);
      // (The pick main offered: the look on, the second door refused.)
      expect(pickKeepsBoth(patch, "m15borderlessroom", keys)).toBe(false);
      const plan = importFramePlan(patch, keys, null);
      expect(offered(plan)).toEqual(["room"]);
      expect(plan.mode === "choose" && plan.preselected).toEqual({ template: "room" });
      // "Keep my current frame" on the dress: off, naming the colour it waits for.
      const keep = importFramePlan(patch, keys, "m15borderlessroom");
      expect(keep.mode === "choose" && keep.keepCurrent).toEqual({
        template: "m15borderlessroom",
        available: false,
        reason: "M15 (2015) Borderless Room isn't published for room cards in blue",
      });
      // …the creator's re-check of a stale pick falls back.
      expect(appliedImportFrameChoice({ choice: { template: "m15borderlessroom" }, patch, kind: "room", templateBefore: null, verifiedKeys: keys })).toBeNull();
      expect(printingTreatmentOffer(patch, keys)).toBeNull();
    });

    it(`${key}: verified in both doors' colours, offered — and the pick keeps both`, () => {
      const keys = only("m15borderlessroom", first, "u");
      const patch = imported(card, keys);
      expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15borderlessroom", landOn: "room" });
      expect(importPartColoursShortOn("m15borderlessroom", patch, keys)).toEqual([]);
      expect(offered(importFramePlan(patch, keys, null))).toEqual(["room", "m15borderlessroom"]);
      const keep = importFramePlan(patch, keys, "m15borderlessroom");
      expect(keep.mode === "choose" && keep.keepCurrent).toEqual({ template: "m15borderlessroom", available: true, reason: null });
      expect(appliedImportFrameChoice({ choice: { template: "m15borderlessroom" }, patch, kind: "room", templateBefore: null, verifiedKeys: keys })).toBe("m15borderlessroom");
      expect(pickKeepsBoth(patch, "m15borderlessroom", keys)).toBe(true);
      expect(printingTreatmentOffer(patch, keys)).toMatchObject({ template: "m15borderlessroom", actionLabel: "Use Borderless Room" });
    });
  }

  it("a one-colour Room (DSK #336, blue | blue) is offered the dress in its colour alone, as before", () => {
    const keys = only("m15borderlessroom", "u");
    const patch = imported(printing(ROOMS["dsk-336"]), keys);
    expect(importPartColoursShortOn("m15borderlessroom", patch, keys)).toEqual([]);
    expect(offered(importFramePlan(patch, keys, null))).toEqual(["room", "m15borderlessroom"]);
    expect(printingTreatmentOffer(patch, keys)).toMatchObject({ template: "m15borderlessroom" });
  });
});

describe("the MH2 sketch aftermath (MH2 #376 Road // Ruin, green | red)", () => {
  it("verified in green alone, the sketch is not offered beside the aftermath frame — main offered it", () => {
    const keys = only("mh2sketchaftermath", "g");
    const patch = imported(ROAD_RUIN, keys);
    expect(patch.frame_match).toMatchObject({ status: "nearest", template: "aftermath", reason: "not yet verified in red" });
    expect(pickKeepsBoth(patch, "mh2sketchaftermath", keys)).toBe(false);
    expect(offered(importFramePlan(patch, keys, null))).toEqual(["aftermath"]);
    const keep = importFramePlan(patch, keys, "mh2sketchaftermath");
    expect(keep.mode === "choose" && keep.keepCurrent).toEqual({
      template: "mh2sketchaftermath",
      available: false,
      reason: "Modern Horizons 2 Sketch Aftermath isn't published for aftermath cards in red",
    });
  });

  it("verified in green and red, the import lands on it, keeping both", () => {
    const keys = only("mh2sketchaftermath", "g", "r");
    const patch = imported(ROAD_RUIN, keys);
    expect(patch.frame_match).toMatchObject({ status: "exact", template: "mh2sketchaftermath" });
    expect(importFramePlan(patch, keys, null).mode).toBe("none");
    expect(frameFitsImport("mh2sketchaftermath", { kind: "aftermath", verifiedKeys: keys, patch })).toBe(true);
    expect(pickKeepsBoth(patch, "mh2sketchaftermath", keys)).toBe(true);
  });
});

describe("the fuse dress (CMR #456 Wear // Tear, red | white)", () => {
  it("verified in red alone, the dress is not offered beside the split frame — main offered it", () => {
    const keys = only("fuse", "r");
    const patch = imported(WEAR_TEAR, keys);
    expect(patch.frame_match).toMatchObject({ status: "nearest", template: "split", reason: "not yet verified in white" });
    expect(pickKeepsBoth(patch, "fuse", keys)).toBe(false);
    const plan = importFramePlan(patch, keys, null);
    expect(offered(plan)).not.toContain("fuse");
    expect(offered(plan)).toContain("split");
    const keep = importFramePlan(patch, keys, "fuse");
    expect(keep.mode === "choose" && keep.keepCurrent).toMatchObject({ available: false, reason: "M15 (2015) Fuse isn't published for split cards in white" });
  });

  it("verified in red and white, offered as before", () => {
    const keys = only("fuse", "r", "w");
    const patch = imported(WEAR_TEAR, keys);
    expect(frameFitsImport("fuse", { kind: "split", verifiedKeys: keys, patch })).toBe(true);
    expect(pickKeepsBoth(patch, "fuse", keys)).toBe(true);
  });
});

describe("a page in its own colour (FRA #3 Blossom-Blessed Angel // Seed Suture, white | green-white hybrid)", () => {
  // The Prepare frames paint the spell's page in its own colour: the
  // extended-art dress is judged in the creature's colour AND the page's.
  const angel = printing((prepareFixture as { printings: Record<string, unknown> }).printings["fra-3"]);
  it("the extended-art dress verified in white alone does not dress it; with the page's colour too, it does", () => {
    const short = only("extendedartprepare", "w");
    const patch = imported(angel, short);
    expect(patch.kind).toBe("prepare");
    const missing = importPartColoursShortOn("extendedartprepare", patch, short);
    expect(missing).toHaveLength(1);
    expect(frameFitsImport("extendedartprepare", { kind: "prepare", verifiedKeys: short, patch })).toBe(false);
    const both = only("extendedartprepare", "w", ...missing);
    expect(frameFitsImport("extendedartprepare", { kind: "prepare", verifiedKeys: both, patch: imported(angel, both) })).toBe(true);
  });
});

describe("what does not move", () => {
  it("a card landing with the look OFF is judged in its whole colour, as before (Fire // Ice, split verified in red and gold)", () => {
    // Split short of blue: the import lands with the look off, gold.
    const keys = only("split", "r", "m");
    const patch = imported(FIRE_ICE, keys);
    expect(patch.printed_part_color).toBe(false);
    for (const template of ["split", "fuse"] as const) {
      expect(importPartColoursShortOn(template, patch, keys), template).toEqual([]);
    }
    expect(frameFitsImport("split", { kind: importedKindOf(patch)!, verifiedKeys: keys, patch })).toBe(true);
  });

  it("a frame that draws no part in its own colour is never short", () => {
    const patch = imported(FIRE_ICE, EVERYTHING);
    for (const template of ["m15", "m15borderless", "retro"] as const) {
      expect(importPartColoursShortOn(template, patch, new Set()), template).toEqual([]);
    }
  });

  it("both parts verified: never short", () => {
    const patch = imported(FIRE_ICE, EVERYTHING);
    for (const template of ["split", "fuse", "aftermath", "room", "m15borderlessroom", "mh2sketchaftermath"] as const) {
      expect(importPartColoursShortOn(template, patch, EVERYTHING), template).toEqual([]);
    }
  });
});
