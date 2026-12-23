import { describe, expect, it } from "vitest";
import roomFixture from "./fixtures/room-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch, printingTreatmentOffer, type ScryfallImportPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameFitsImport, importFramePlan } from "@/lib/creator/import-frame-choice";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { frameGateError, partColorGateError } from "@/lib/cards/frame-availability";
import { frameGateColors } from "@/lib/cards/part-color";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.27's Room follow-ups — the borderless Room's LANDING (PR #932's
// owner question 1). A borderless Room printing (DSK #334–343) whose match
// names the Room's borderless dress (`m15borderlessroom`) still LANDS on the
// Room frame (1.18: Scryfall's art_crop is the plain Room's window). On
// main, finalizeImportMatch's skin branch (#929) judged the patch's
// part-colour look — each door in its own colour, TODO 4.26 — with the
// DRESS's verdict, so where `room` and the dress were ticked in different
// colours the card landed on `room` with a look `room` could not keep:
//   • `room` short of a door's colour, the dress whole: the look stayed on
//     and a save on the landing — the deck-remix prefill, which has no
//     chooser — was refused for the second door (partColorGateError);
//   • the reverse: the look went off where `room` could have kept it.
// The look is judged on the frame the import LANDS on, and the dress is
// named only where a pick of it keeps that look (the chooser's rule,
// importPartColoursShortOn, #932). Restricted Office // Lecture Hall (DSK
// #342) is white | blue, Roaring Furnace // Steaming Sauna (DSK #343) red |
// blue.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERYTHING = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
/** Every frame in every colour but `key` on `template`. */
const without = (template: FrameTemplate, ...keys: string[]) =>
  new Set([...EVERYTHING].filter((key) => !keys.some((k) => key === frameComboKey(template, k))));

const ROOMS = (roomFixture as { printings: Record<string, unknown> }).printings;
const printing = (key: string) => scryfallCardSchema.parse(ROOMS[key]);
/** The /api/scryfall/named patch: mapped, then finalized. */
const imported = (key: string, keys: ReadonlySet<string>): ScryfallImportPatch => finalizeImportMatch(mapScryfallToFormPatch(printing(key)), keys);

/** The frame the import lands on: the patch's template, else the match's landing. */
const landingOf = (patch: ScryfallImportPatch): string | undefined =>
  patch.frame_template ?? patch.frame_match?.landOn ?? patch.frame_match?.template;

/** The save's two gates on the landing with the look the import lands with
 *  (importedAnatomy — what the creator applies with no chooser, the
 *  deck-remix prefill): null where the card saves as imported. */
function landingSaveError(patch: ScryfallImportPatch, keys: ReadonlySet<string>): string | null {
  const landing = landingOf(patch)!;
  const style = importedAnatomy(patch, landing).style;
  return (
    frameGateError(landing, frameGateColors(landing, style, patch.color_identity), keys) ??
    (style.partColor === false ? null : partColorGateError(landing, patch.back_face?.color_identity, keys))
  );
}

const DOORS = [
  ["dsk-342", "w"],
  ["dsk-343", "r"],
] as const;

describe("the borderless Room lands with the look its LANDING keeps", () => {
  it("the dress is edge to edge (the import lands on the Room frame); the sketch aftermath is not (it lands on itself)", () => {
    expect(artReachesCardEdge(getFrameProfile("m15borderlessroom"))).toBe(true);
    expect(artReachesCardEdge(getFrameProfile("mh2sketchaftermath"))).toBe(false);
  });

  for (const [key, first] of DOORS) {
    it(`${key}: the Room frame short of blue, the dress whole — the look OFF, the landing saves (main: on, the second door refused)`, () => {
      const keys = without("room", "u");
      const patch = imported(key, keys);
      expect(patch.kind).toBe("room");
      expect(landingOf(patch)).toBe("room");
      // Judged on the Room frame: blue isn't verified there, so each door
      // can't keep its own colour — the card lands in its whole colour.
      expect(patch.printed_part_color).toBe(false);
      expect(importedAnatomy(patch, "room").style.partColor).toBe(false);
      expect(landingSaveError(patch, keys)).toBeNull();
      // The dress is still named — verified in the card's whole colour,
      // which is the look a pick of it keeps — and landing on the Room frame.
      expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15borderlessroom", landOn: "room" });
      expect(frameFitsImport("m15borderlessroom", { kind: "room", verifiedKeys: keys, patch })).toBe(true);
      expect(frameFitsImport("room", { kind: "room", verifiedKeys: keys, patch })).toBe(true);
      void first;
    });

    it(`${key}: …and with the dress's gold unticked too, the dress is not named — no pick of it would save`, () => {
      const keys = new Set([...without("room", "u")].filter((k) => k !== frameComboKey("m15borderlessroom", "m")));
      const patch = imported(key, keys);
      expect(landingOf(patch)).toBe("room");
      expect(patch.printed_part_color).toBe(false);
      expect(landingSaveError(patch, keys)).toBeNull();
      expect(patch.frame_match).toMatchObject({ status: "nearest", template: "room", unverified: true });
      expect(frameFitsImport("m15borderlessroom", { kind: "room", verifiedKeys: keys, patch })).toBe(false);
      expect(printingTreatmentOffer(patch, keys)).toBeNull();
    });

    it(`${key}: the dress short of blue (its gold ticked), the Room frame whole — the look ON (main: off), the dress not named`, () => {
      const keys = without("m15borderlessroom", "u");
      const patch = imported(key, keys);
      expect(landingOf(patch)).toBe("room");
      // The Room frame keeps both doors: the look stays on.
      expect(patch.printed_part_color).toBeUndefined();
      const style = importedAnatomy(patch, "room").style;
      expect(style.partColor).toBeUndefined();
      expect(style.firstPartColor).toEqual([first === "w" ? "white" : "red"]);
      expect(landingSaveError(patch, keys)).toBeNull();
      // …and the dress, which can't keep both, is not named: its words name
      // the colour it waits for.
      expect(patch.frame_match).toMatchObject({ status: "nearest", template: "room", unverified: true, reason: "not yet verified in blue" });
      expect(frameFitsImport("m15borderlessroom", { kind: "room", verifiedKeys: keys, patch })).toBe(false);
      expect(printingTreatmentOffer(patch, keys)).toBeNull();
      const plan = importFramePlan(patch, keys, null);
      expect(plan.mode === "choose" && [...plan.options, ...plan.moreOptions].map((o) => o.template)).toEqual(["room"]);
    });
  }

  it("a second pass with the same list lands as the first (Bulk Customize and Re-art finalize, then the remix finalizes again)", () => {
    const states = {
      "room short of blue": without("room", "u"),
      "room short of blue, dress short of gold": new Set([...without("room", "u")].filter((k) => k !== frameComboKey("m15borderlessroom", "m"))),
      "dress short of blue": without("m15borderlessroom", "u"),
      everything: EVERYTHING,
    };
    for (const [key] of DOORS) {
      for (const [state, keys] of Object.entries(states)) {
        const once = imported(key, keys);
        expect(finalizeImportMatch(once, keys), `${key} — ${state}`).toEqual(once);
      }
    }
  });

  it("the AI deck remix, Bulk Customize and Re-art land with the import's look", () => {
    // (The deck remix finalizes the MAPPED patch once and kept that pass's
    // look: main's remix of a Room the dress was short of saved it with the
    // look off. Bulk Customize and Re-art hand it the import's patch, which
    // the remix finalizes again — judged on the Room frame on main too.)
    for (const [key] of DOORS) {
      for (const [keys, lookOn] of [
        [without("room", "u"), false],
        [without("m15borderlessroom", "u"), true],
      ] as const) {
        const patch = imported(key, keys);
        expect(patch.printed_part_color !== false, key).toBe(lookOn);
        const remix = scryfallRemixMechanics(mapScryfallToFormPatch(printing(key), { oracleRules: true }), key, keys);
        expect(remix.ok).toBe(true);
        if (!remix.ok) continue;
        expect(remix.mechanics.frame_template).toBe("room");
        expect(remix.mechanics.anatomy.partColor !== false, key).toBe(lookOn);
        for (const choices of [{ ...DEFAULT_BULK_CHOICES, setSymbol: "printing" as const }, { ...DEFAULT_BULK_CHOICES, art: "ai" as const, visibility: "private" as const }]) {
          const plan = planCustomizedCard({ patch, fallbackTitle: key, scryfallSet: "dsk", verifiedKeys: keys, choices, removeWatermark: false });
          expect(plan.ok).toBe(true);
          if (!plan.ok) continue;
          expect(plan.payload.frame_style).toMatchObject({ template: "room" });
          expect((plan.payload.frame_style as { partColor?: boolean }).partColor !== false, key).toBe(lookOn);
        }
      }
    }
  });

  it("where both frames are ticked alike, nothing moves: the dress named in both doors' colours, the look on", () => {
    for (const [key] of DOORS) {
      const patch = imported(key, EVERYTHING);
      expect(patch.printed_part_color).toBeUndefined();
      expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15borderlessroom", landOn: "room" });
      expect(landingSaveError(patch, EVERYTHING)).toBeNull();
      expect(printingTreatmentOffer(patch, EVERYTHING)).toMatchObject({ template: "m15borderlessroom" });
    }
  });
});
