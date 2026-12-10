import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 5.13a — what the plumbing answers ONCE a walker body exists and the
// spark is savable, on STAND-INS (never the real PROFILES or the real list):
//   • `m15pw` declared as a transform walker FRONT body and
//     `m15borderlesspw` as a transform walker BACK body (the body tables'
//     walker rows are 5.13b's REAL bodies, which no stand-in replaces);
//   • walker faces savable (WALKER_FACES_SAVABLE — on in the real module
//     since TODO 5.13d; mocked on here all the same), so the spark is a
//     family the save reads.
// The real-profile half is dfc-walker-plumbing.test.ts.
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/template-layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/cards/template-layout")>();
  const STAND_INS: Record<string, NonNullable<ReturnType<typeof real.getFrameProfile>["dfc"]>> = {
    m15pw: { layout: "transform", role: "front", well: "left", walker: true },
    m15borderlesspw: { layout: "transform", role: "back", well: "left", walker: true },
  };
  return {
    ...real,
    getFrameProfile: (template?: string) => {
      const profile = real.getFrameProfile(template);
      const dfc = template ? STAND_INS[template] : undefined;
      return dfc ? { ...profile, dfc } : profile;
    },
  };
});
// …and walker faces savable (TODO 5.13d's flag, lib/cards/walker-faces.ts,
// on here): the spark a family the save reads.
vi.mock("@/lib/cards/walker-faces", async () => {
  const { SAVABLE_DFC_ICON_FAMILY_VALUES } = await import("@/types/card");
  return { WALKER_FACES_SAVABLE: true, SAVED_DFC_ICON_FAMILY_VALUES: SAVABLE_DFC_ICON_FAMILY_VALUES };
});

import { dfcBodyFaceKind, dfcIconFamilyForBackBody, frontBodyFor, isDfcIconFamily } from "@/lib/cards/dfc";
import {
  DFC_FRONT_BODY_MISMATCH,
  DFC_FRONT_WALKER_MISMATCH,
  DFC_SPARK_NEEDS_WALKER_BACK,
  dfcFamilyOf,
  dfcFrontTypeError,
  resolveDfcBackFace,
} from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))));

describe("a walker body (stand-in)", () => {
  it("dresses a walker face: its face kind is `walker`, front and back", () => {
    expect(dfcBodyFaceKind("m15pw")).toBe("walker");
    expect(dfcBodyFaceKind("m15borderlesspw")).toBe("walker");
    expect(dfcBodyFaceKind("m15dfcfront")).toBe("spell");
    expect(dfcBodyFaceKind("m15dfclandfront")).toBe("land");
    expect(dfcBodyFaceKind("m15")).toBeNull();
  });

  it("refuses any other face on a walker FRONT body (DFC_FRONT_WALKER_MISMATCH); a land on the spell front keeps its old words", () => {
    for (const type of ["creature", "artifact", "enchantment", "instant", "sorcery", "land"]) {
      expect(dfcFrontTypeError("m15pw", type), type).toBe(DFC_FRONT_WALKER_MISMATCH);
    }
    expect(dfcFrontTypeError("m15dfcfront", "land")).toBe(DFC_FRONT_BODY_MISMATCH);
    expect(dfcFrontTypeError("m15dfclandfront", "creature")).toBe(DFC_FRONT_BODY_MISMATCH);
    // Since 5.13b a planeswalker face has its walker rows: a walker body
    // dresses it, and the spell body sends it to its own frame.
    expect(dfcFrontTypeError("m15pw", "planeswalker")).toBeNull();
    expect(dfcFrontTypeError("m15dfcfront", "planeswalker")).toBe(DFC_FRONT_WALKER_MISMATCH);
  });

  it("pairs a back body with the front of its face's kind: a walker front for a walker face, the spell front otherwise", () => {
    // (The walker front is the body table's — 5.13b's real m15pwdfcfront —
    // never a stand-in no row names.)
    expect(frontBodyFor("m15borderlesspw", "planeswalker")).toBe("m15pwdfcfront");
    expect(frontBodyFor("m15dfcback", "creature")).toBe("m15dfcfront");
    expect(frontBodyFor("m15dfcback", "planeswalker")).toBe("m15pwdfcfront");
    // (No family derives the stand-in walker back: no table row names it.)
    expect(dfcIconFamilyForBackBody("m15borderlesspw")).toBeNull();
  });
});

describe("the spark, once savable (stand-in list)", () => {
  it("reads as the spark, and the gate refuses it over a back that is no planeswalker (owner Q3)", () => {
    expect(isDfcIconFamily("spark")).toBe(true);
    expect(dfcFamilyOf("spark")).toBe("spark");
    const creature = { title: "Werewolf", card_type: "creature", power: "3", toughness: "3" };
    for (const front of ["m15dfcfront", "m15dfclandfront", "sagadfcfront"]) {
      expect(resolveDfcBackFace({ frontTemplate: front, back: creature, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED }), front).toEqual({
        ok: false,
        field: "back_face.frame_style",
        message: DFC_SPARK_NEEDS_WALKER_BACK,
      });
    }
    // A battle wears no family; a modal card's key moves nothing.
    expect(resolveDfcBackFace({ frontTemplate: "battle", back: { ...creature, frame_style: { template: "m15dfcback" } }, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED }).ok).toBe(true);
    const modal = resolveDfcBackFace({ frontTemplate: "m15mdfcfront", back: creature, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
    expect(modal.ok && modal.back?.frame_style).toEqual({ template: "m15mdfcback" });
  });
});
