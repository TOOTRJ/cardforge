import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/reference-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { PART_BY_PART_REFERENCE_TEMPLATES, validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Which frames a two-part printing may verify in EITHER part's colour (TODO
// 4.67 follow-up; the #864 round-2 check). The Modern Horizons 2 sketch
// aftermath is verified part by part — its one printing, MH2 #376 Road //
// Ruin, is green over red and references `g` (the top half) and `r` (the
// turned bottom half). Every other frame that draws each part in its own
// colour (split, aftermath, the Room, the Prepare page, the Omen page) keeps
// the card's whole colour as its reference rule until the owner decides
// otherwise (the PR's owner question): a two-part printing references the
// colour its WHOLE card is, there.
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const card = (id: string) => scryfallCardSchema.parse(printings[id]);
const ROAD_RUIN = "edf8a080-2327-4ae0-97bc-ed488a619797"; // MH2 #376, G // R
const PAIN_SUFFERING = "3d11164c-f27b-4cad-8620-d97ed384f0e6"; // DMR #209, B // R
const REASON_BELIEVE = "1ca644e3-4fb3-4d38-b714-e3d7459bd8b9"; // HOU #154, U // G

describe("two-part printings referenced part by part — the sketch aftermath alone", () => {
  it("is scoped to the MH2 sketch aftermath (and the split frame's fuse dress, TODO 4.7's fuse)", () => {
    expect([...PART_BY_PART_REFERENCE_TEMPLATES]).toEqual(["mh2sketchaftermath", "fuse"]);
    for (const t of PART_BY_PART_REFERENCE_TEMPLATES) expect(getFrameProfile(t).partColorSeam, t).toBeDefined();
    // The other part-colour frames exist and stay on the whole card's colour.
    for (const t of ["split", "aftermath", "room"] as const) expect(FRAME_TEMPLATE_VALUES).toContain(t);
  });

  it("lets Road // Ruin verify the sketch aftermath in either part's colour", () => {
    for (const key of ["g", "r"]) expect(validateReferenceForCombo(card(ROAD_RUIN), "mh2sketchaftermath", key).errors, key).toEqual([]);
    // …never a colour neither part is.
    expect(validateReferenceForCombo(card(ROAD_RUIN), "mh2sketchaftermath", "u").errors).not.toEqual([]);
  });

  it("lets the fuse printings verify the fuse dress in either part's colour (TODO 4.7's fuse)", () => {
    const WEAR_TEAR = "0f279560-7e9f-4a6d-9fd6-6c8c6bd94a1b"; // CMR #456, R // W
    const TURN_BURN = "01ce2601-ae94-4ab5-bbd2-65f47281ca28"; // GK1 #45, U // R
    for (const key of ["r", "w"]) expect(validateReferenceForCombo(card(WEAR_TEAR), "fuse", key).errors, key).toEqual([]);
    for (const key of ["u", "r"]) expect(validateReferenceForCombo(card(TURN_BURN), "fuse", key).errors, key).toEqual([]);
    expect(validateReferenceForCombo(card(WEAR_TEAR), "fuse", "u").errors).not.toEqual([]);
    // …and never on plain split: there the whole card's colour.
    for (const key of ["r", "w"]) expect(validateReferenceForCombo(card(WEAR_TEAR), "split", key).errors, `split/${key}`).not.toEqual([]);
  });

  it("keeps split and aftermath on the card's whole colour: a part's colour is an error there", () => {
    for (const key of ["b", "r"]) expect(validateReferenceForCombo(card(PAIN_SUFFERING), "split", key).errors, `split/${key}`).not.toEqual([]);
    for (const key of ["u", "g"]) expect(validateReferenceForCombo(card(REASON_BELIEVE), "aftermath", key).errors, `aftermath/${key}`).not.toEqual([]);
  });
});
