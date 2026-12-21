import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/reference-printings.json";
import fixture from "../scryfall/fixtures/part-colour-printings.json";
import fuseFixture from "../scryfall/fixtures/fuse-printings.json";
import roomFixture from "../scryfall/fixtures/room-printings.json";
import references from "@/lib/cards/frame-references.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { PART_BY_PART_REFERENCE_TEMPLATES, validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// Which frames a two-part printing may verify in EITHER part's colour. The
// frames that draw each part in its own colour past a seam (TODO 4.26) are
// verified part by part — split, aftermath, the Room and the Modern Horizons
// 2 sketch aftermath (owner 2026-12-05, the #864 answers: "as recommended"),
// and the split frame's fuse dress (TODO 4.7's fuse):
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
const ASSURE_ASSEMBLE = "ad454e7a-06c9-4694-ae68-7b1431e00077"; // GRN #221, W/U hybrid // gold
const WEAR_TEAR = "0f279560-7e9f-4a6d-9fd6-6c8c6bd94a1b"; // CMR #456, R // W (fuse)
const TURN_BURN = "01ce2601-ae94-4ab5-bbd2-65f47281ca28"; // GK1 #45, U // R (fuse)

/** [printing, frame, its part colours, its whole colour, a colour neither is] */
const CASES: [string, FrameTemplate, string[], string, string][] = [
  [ROAD_RUIN, "mh2sketchaftermath", ["g", "r"], "m", "u"],
  [PAIN_SUFFERING, "split", ["b", "r"], "m", "w"],
  [REASON_BELIEVE, "aftermath", ["u", "g"], "m", "b"],
  [RESTRICTED_OFFICE, "room", ["w", "u"], "m", "g"],
  // The fuse dress (TODO 4.7's fuse): exact there once verified.
  [WEAR_TEAR, "fuse", ["r", "w"], "m", "u"],
  [TURN_BURN, "fuse", ["u", "r"], "m", "w"],
];

describe("two-part printings referenced part by part (owner 2026-12-05)", () => {
  it("covers exactly the frames drawn in each part's colour past a seam", () => {
    // (…and the Room's borderless dress, Room PR 2b.)
    expect([...PART_BY_PART_REFERENCE_TEMPLATES].sort()).toEqual(["aftermath", "fuse", "m15borderlessroom", "mh2sketchaftermath", "room", "split"]);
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

// …and only from a printing of EXACTLY that frame (the #872 check): a part's
// colour is the frame drawn in each part's colour, so a printing the frame
// reproduces only as its nearest — a Fuse split on the split frame (68 of
// the 78 split references #872's first head accepted), the sketch Road //
// Ruin on the plain aftermath frame, a plain aftermath card on the sketch
// one — verifies no part's colour there. A reference whose match on its
// row's frame is nearest (or carries a gap) is said on every row, the
// whole-colour ones too: a warning, never a refusal.
describe("a part's colour only from a printing of exactly that frame", () => {
  const PART = (fixture as unknown as { printings: Record<string, unknown> }).printings;
  const partCard = (key: string) => scryfallCardSchema.parse(PART[key]);

  it("refuses a Fuse split's part colours on the split frame — CMR #456 Wear // Tear — naming the printing; its whole colour warns", () => {
    const wear = partCard("cmr-456");
    for (const key of ["r", "w"]) {
      const { errors } = validateReferenceForCombo(wear, "split", key);
      expect(errors, key).not.toEqual([]);
      expect(errors.join(" "), key).toMatch(/Fuse split card/);
    }
    const whole = validateReferenceForCombo(wear, "split", "m");
    expect(whole.errors).toEqual([]);
    expect(whole.warnings.join(" ")).toMatch(/only this printing's nearest frame \(PipGlyph's split frame doesn't draw the fuse bar yet\)/);
  });

  it("takes a Fuse split's part colours on the fuse dress — where the 2015 printing is exact once verified — never a 2003-frame one's (DGM #135: nearest there)", () => {
    // (Accepted; the registry's STATIC answer still names split — the dress
    // is its once-verified frame — which the row says, as it says of the
    // sketch Road // Ruin on its sketch frame.)
    for (const key of ["r", "w"]) expect(validateReferenceForCombo(card(WEAR_TEAR), "fuse", key).errors, key).toEqual([]);
    const dgm = scryfallCardSchema.parse((fuseFixture as unknown as { printings: Record<string, unknown> }).printings["dgm-135"]);
    for (const key of ["r", "w"]) expect(validateReferenceForCombo(dgm, "fuse", key).errors, key).not.toEqual([]);
  });

  it("refuses the sketch Road // Ruin's part colours on the PLAIN aftermath frame, warns on its whole colour — and takes them on the sketch frame", () => {
    for (const key of ["g", "r"]) expect(validateReferenceForCombo(card(ROAD_RUIN), "aftermath", key).errors, key).not.toEqual([]);
    const whole = validateReferenceForCombo(card(ROAD_RUIN), "aftermath", "m");
    expect(whole.errors).toEqual([]);
    expect(whole.warnings.join(" ")).toMatch(/only this printing's nearest frame/);
    for (const key of ["g", "r"]) expect(validateReferenceForCombo(card(ROAD_RUIN), "mh2sketchaftermath", key).errors, key).toEqual([]);
  });

  it("takes a borderless Room's door colours on the Room's borderless dress, never on the plain Room — and the reverse (Room PR 2b)", () => {
    const ROOMS = (roomFixture as unknown as { printings: Record<string, unknown> }).printings;
    const roomCard = (key: string) => scryfallCardSchema.parse(ROOMS[key]);
    // DSK #342 Restricted Office // Lecture Hall, the borderless W | U Room.
    const borderless = roomCard("dsk-342");
    for (const key of ["w", "u"]) {
      expect(validateReferenceForCombo(borderless, "m15borderlessroom", key).errors, `m15borderlessroom/${key}`).toEqual([]);
      expect(validateReferenceForCombo(borderless, "room", key).errors, `room/${key}`).not.toEqual([]);
    }
    // DSK #227 Restricted Office // Lecture Hall, the plain one.
    const plain = roomCard("dsk-227");
    for (const key of ["w", "u"]) {
      expect(validateReferenceForCombo(plain, "room", key).errors, `room/${key}`).toEqual([]);
      expect(validateReferenceForCombo(plain, "m15borderlessroom", key).errors, `m15borderlessroom/${key}`).not.toEqual([]);
    }
  });

  it("refuses a plain aftermath card's part colours on the sketch aftermath, takes them on the aftermath frame", () => {
    const start = partCard("akh-215"); // Start // Finish, W // B
    for (const key of ["w", "b"]) {
      expect(validateReferenceForCombo(start, "mh2sketchaftermath", key).errors, key).not.toEqual([]);
      expect(validateReferenceForCombo(start, "aftermath", key), key).toEqual({ errors: [], warnings: [] });
    }
  });

  it("warns on a whole-colour row whose printing the frame reproduces only as its nearest (GRN #221 Assure // Assemble, a hybrid half, on split/m)", () => {
    const assure = validateReferenceForCombo(card(ASSURE_ASSEMBLE), "split", "m");
    expect(assure.errors).toEqual([]);
    expect(assure.warnings.join(" ")).toMatch(/only this printing's nearest frame \(two-colour hybrid cards/);
    // An exact printing says nothing.
    expect(validateReferenceForCombo(card(PAIN_SUFFERING), "split", "b")).toEqual({ errors: [], warnings: [] });
  });

  it("reads parts only from the frame's own two-part layouts: a transform or an adventure keeps main's refusal and its words", () => {
    // NEO #141 Fable of the Mirror-Breaker (a transform; its back has no
    // cost) on split/c; LCI #231 Kellan, Daring Traveler // Journey On (an
    // adventure, W // G) on aftermath/g — never "…'s colorless part …".
    const fable = card("24c0d87b-0049-4beb-b9cb-6f813b7aa7dc");
    expect(validateReferenceForCombo(fable, "split", "c").errors[0]).toBe("Fable of the Mirror-Breaker // Reflection of Kiki-Jiki is a red card; this row verifies the colorless Split frame.");
    const kellan = card("01739030-c280-492b-a5c9-b3e9f6debc6d");
    expect(validateReferenceForCombo(kellan, "aftermath", "g").errors[0]).toBe("Kellan, Daring Traveler // Journey On is a white card; this row verifies the green Aftermath frame.");
    // (A split printing still reads its parts — Scryfall's `split` holds
    // the aftermath cards and the Rooms too.)
    expect(validateReferenceForCombo(card(PAIN_SUFFERING), "split", "b").errors).toEqual([]);
    expect(validateReferenceForCombo(card(REASON_BELIEVE), "aftermath", "u").errors).toEqual([]);
  });

  it("refuses none of the four frames' curated references", () => {
    let checked = 0;
    for (const template of PART_BY_PART_REFERENCE_TEMPLATES) {
      for (const [key, refs] of Object.entries((references as Record<string, { colors?: Record<string, { scryfallId: string }[] | null> }>)[template]?.colors ?? {})) {
        for (const ref of refs ?? []) {
          expect(validateReferenceForCombo(card(ref.scryfallId), template, key).errors, `${template}/${key} ${ref.scryfallId}`).toEqual([]);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(30);
  });
});
