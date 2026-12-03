import { describe, expect, it } from "vitest";
import {
  CARD_KIND_VALUES,
  KIND_DEFS,
  KIND_PICKER_KINDS,
  LAYOUT_KIND_CARD_TYPES,
  framesForKind,
  importedCardTypeForKind,
  kindFromCard,
  templatePaintsSecondFace,
  templateRefusesKind,
  templateSupportsKind,
} from "@/lib/creator/card-kinds";
import { KIND_REQUIRES, capabilitiesOf } from "@/lib/cards/kind-anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { cardFieldsFace, frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { blankSecondFaceFor } from "@/lib/creator/card-fields";
import { secondPartWordsFor, secondPartWordsOfCard } from "@/lib/creator/second-part";
import { neverDrawnSecondPartUnits } from "@/lib/creator/second-part-fields";
import { partOutlineRects, secondPartHasOwnArt } from "@/lib/creator/part-outline";
import { panelConfigFor } from "@/lib/creator/steps";
import { remixSecondHalfLayout } from "@/lib/ai/remix-names";
import { SECOND_HALF_RELATIONSHIP } from "@/lib/ai/remix";
import { profileSecondFaceDrawsPowerToughness } from "@/lib/cards/pt-drawn";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.27 (the layout family's first step) — the Omen kind and its frame
// through the ONE gates:
//   • the kind wears the `omen` template alone and the template dresses the
//     kind alone (TREATMENT_KINDS + EXCLUSIVE_KINDS): the adventure and the
//     Prepare frames draw the same page anatomy, but none of the three takes
//     another's cards;
//   • the Omen spell is the card's second part — the creator's "Creature |
//     Omen spell" switch, its fields, its outline on the LEFT page — with no
//     picture of its own;
//   • the AI remix names the spell as the creature's Omen.
// ---------------------------------------------------------------------------

const EVERY_COMBO = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`)));

describe("the Omen kind", () => {
  it("is a layout kind on its own template, a creature, offered as a chip", () => {
    expect(CARD_KIND_VALUES).toContain("omen");
    expect(KIND_PICKER_KINDS).toContain("omen");
    expect(KIND_DEFS.omen).toMatchObject({ label: "Omen", cardType: "creature", layoutTemplates: ["omen"], previewTemplate: "omen" });
    expect(kindFromCard("creature", "omen")).toBe("omen");
    expect(kindFromCard("sorcery", "omen")).toBe("omen");
    expect(templatePaintsSecondFace("omen")).toBe(true);
    // Every printed Omen card is a creature (37 printings, all Dragons).
    expect(LAYOUT_KIND_CARD_TYPES.omen).toEqual(["creature"]);
    expect(importedCardTypeForKind("omen", "creature")).toBe("creature");
    expect(importedCardTypeForKind("omen", "artifact")).toBe("creature");
  });

  it("draws the adventure's page anatomy with the P/T plate — and so needs the page", () => {
    expect(KIND_REQUIRES.omen).toEqual(["adventure"]);
    expect([...capabilitiesOf(getFrameProfile("omen"))].sort()).toEqual(["adventure", "pt"]);
    expect(profileSecondFaceDrawsPowerToughness(getFrameProfile("omen"))).toBe(false);
  });

  it("wears the Omen frame alone, and the frame dresses it alone — the adventure and Prepare frames neither way", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(templateRefusesKind("omen", kind), `omen/${kind}`).toBe(kind !== "omen");
      expect(templateSupportsKind("omen", kind), `omen/${kind}`).toBe(kind === "omen");
    }
    for (const template of FRAME_TEMPLATE_VALUES) {
      expect(templateRefusesKind(template, "omen"), `${template}/omen`).toBe(template !== "omen");
    }
    for (const [a, b] of [["adventure", "omen"], ["prepare", "omen"], ["extendedartprepare", "omen"]] as const) {
      expect(templateRefusesKind(a, b), `${a}/${b}`).toBe(true);
    }
    expect(templateRefusesKind("omen", "adventure")).toBe(true);
    expect(templateRefusesKind("omen", "prepare")).toBe(true);
    // Only the Omen kind's gallery lists it, published or not; it has no
    // Variations skin (no extended-art or other dress is drawn yet).
    for (const kind of CARD_KIND_VALUES) {
      const listed = framesForKind(kind, EVERY_COMBO).map((f) => f.template);
      expect(listed.includes("omen"), kind).toBe(kind === "omen");
    }
    expect(framesForKind("omen", EVERY_COMBO).map((f) => [f.template, f.group])).toEqual([["omen", "layout"]]);
  });

  it("the server's kind gate: an Omen card saves on its frame as a creature", () => {
    const creature = cardFieldsFace({ card_type: "creature", title: "Bloomvine Regent" });
    expect(frameKindGateError("omen", creature)).toBeNull();
  });
});

describe("the Omen spell — the card's second part", () => {
  it("has words of its own: Creature | Omen spell, a sorcery to start", () => {
    const words = secondPartWordsFor("omen")!;
    expect([words.first, words.second, words.phrase, words.both]).toEqual(["Creature", "Omen spell", "the omen spell", "both parts"]);
    expect(words.namePlaceholder).toBe("Claim Territory");
    expect(words.available).toBe(true);
    expect(secondPartWordsOfCard("creature", "omen").second).toBe("Omen spell");
    expect(blankSecondFaceFor("omen").card_type).toBe("sorcery");
    expect(panelConfigFor({ kind: "omen" } as never).forcedBackFace).toBe(true);
    expect(panelConfigFor({ kind: "omen" } as never).artSlots).toEqual(["front"]);
  });

  it("has no picture of its own, and never draws a P/T, loyalty, defense, flavour or artist", () => {
    const profile = getFrameProfile("omen");
    expect(secondPartHasOwnArt(profile)).toBe(false);
    expect([...neverDrawnSecondPartUnits(profile)].sort()).toEqual(["art", "artist", "defense", "flavor", "loyalty", "pt"]);
  });

  it("is outlined on the page, LEFT of the creature's box", () => {
    const rects = partOutlineRects(getFrameProfile("omen"))!;
    expect(rects.back.leftPct).toBeLessThan(10);
    // (…to the page's outline at x 750.)
    expect(rects.back.leftPct + rects.back.widthPct).toBeLessThanOrEqual(51);
    expect(rects.back.topPct).toBeGreaterThan(60);
    const prepare = partOutlineRects(getFrameProfile("prepare"))!;
    expect(prepare.back.leftPct).toBeGreaterThan(49);
  });

  it("the AI remix names it as the creature's Omen", () => {
    expect(remixSecondHalfLayout("omen")).toBe("omen");
    expect(SECOND_HALF_RELATIONSHIP.omen).toMatch(/Omen/);
    expect(SECOND_HALF_RELATIONSHIP.omen).toMatch(/shuffled back/);
  });
});
