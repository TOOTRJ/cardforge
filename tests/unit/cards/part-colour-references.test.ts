import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/reference-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { PART_BY_PART_REFERENCE_TEMPLATES, validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// Which frames a two-part printing may verify in EITHER part's colour. The
// frames that draw each part in its own colour past a seam (TODO 4.26) are
// verified part by part — split, aftermath, the Room and the Modern Horizons
// 2 sketch aftermath (owner 2026-12-05, the #864 answers: "as recommended"):
// a two-part printing references the colour of either part there, as well
// as its whole card's. The Prepare page and the Omen page keep the card's
// whole colour (a page over the creature's master, no seam).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const card = (id: string) => scryfallCardSchema.parse(printings[id]);
const ROAD_RUIN = "edf8a080-2327-4ae0-97bc-ed488a619797"; // MH2 #376, G // R
const PAIN_SUFFERING = "3d11164c-f27b-4cad-8620-d97ed384f0e6"; // DMR #209, B // R
const REASON_BELIEVE = "1ca644e3-4fb3-4d38-b714-e3d7459bd8b9"; // HOU #154, U // G
const RESTRICTED_OFFICE = "ac794b2f-b5ea-449d-bb0b-4f0e6cc145ef"; // DSK #227, W // U (a Room)

/** [printing, frame, its part colours, its whole colour, a colour neither is] */
const CASES: [string, FrameTemplate, string[], string, string][] = [
  [ROAD_RUIN, "mh2sketchaftermath", ["g", "r"], "m", "u"],
  [PAIN_SUFFERING, "split", ["b", "r"], "m", "w"],
  [REASON_BELIEVE, "aftermath", ["u", "g"], "m", "b"],
  [RESTRICTED_OFFICE, "room", ["w", "u"], "m", "g"],
];

describe("two-part printings referenced part by part (owner 2026-12-05)", () => {
  it("covers exactly the frames drawn in each part's colour past a seam", () => {
    expect([...PART_BY_PART_REFERENCE_TEMPLATES].sort()).toEqual(["aftermath", "mh2sketchaftermath", "room", "split"]);
    for (const t of PART_BY_PART_REFERENCE_TEMPLATES) expect(getFrameProfile(t).partColorSeam, t).toBeDefined();
    // Every frame with a seam is in the set: a new one is a decision.
    const seamed = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).partColorSeam);
    expect([...seamed].sort()).toEqual([...PART_BY_PART_REFERENCE_TEMPLATES].sort());
  });

  it("lets a two-part printing verify its frame in either part's colour — and its whole colour still", () => {
    for (const [id, template, parts, whole] of CASES) {
      for (const key of [...parts, whole]) expect(validateReferenceForCombo(card(id), template, key).errors, `${template}/${key}`).toEqual([]);
    }
  });

  it("never in a colour neither part is", () => {
    for (const [id, template, , , neither] of CASES) {
      expect(validateReferenceForCombo(card(id), template, neither).errors, `${template}/${neither}`).not.toEqual([]);
    }
  });

  it("keeps a one-colour reference rule on every other frame: a part's colour is an error on the plain spell frame", () => {
    for (const key of ["b", "r"]) expect(validateReferenceForCombo(card(PAIN_SUFFERING), "m15", key).errors, `m15/${key}`).not.toEqual([]);
  });
});
