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
import { secondPartWordsFor } from "@/lib/creator/second-part";
import { neverDrawnSecondPartUnits } from "@/lib/creator/second-part-fields";
import { partOutlineRects, secondPartHasOwnArt } from "@/lib/creator/part-outline";
import { remixSecondHalfLayout } from "@/lib/ai/remix-names";
import { SECOND_HALF_RELATIONSHIP } from "@/lib/ai/remix";
import { isLandscapeFrame } from "@/lib/cards/card-orientation";
import { isLandscapeTemplateName } from "@/lib/cards/upright";
import { drawsPartColor } from "@/lib/cards/part-color";
import { reminderBandLayout } from "@/lib/cards/rules-box";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES } from "@/types/card";
import { layoutFrameRefusedCardType } from "@/lib/creator/card-kinds";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";

// ---------------------------------------------------------------------------
// TODO 4.27 — the Room kind and its frame through the ONE gates:
//   • the kind wears the `room` template alone and the template dresses the
//     kind alone (TREATMENT_KINDS + EXCLUSIVE_KINDS): the split frame draws
//     the same landscape halves, but neither takes the other's cards;
//   • the right door is the card's second part — the creator's "Left door |
//     Right door" switch, its fields, its outline — with no picture and no
//     type line of its own (one picture, one type bar across the card);
//   • a landscape frame everywhere the app asks: downloads and tiles upright,
//     the deck pop-up, the preview pane and the creator sideways;
//   • each door may wear its own colour (TODO 4.26's seam);
//   • the AI remix names the doors as two rooms of one building; since Room
//     PR 2c the AI designs one too (lib/ai/layout-design.ts AI_LAYOUT_KINDS,
//     tests/unit/ai/room-design.test.ts).
// ---------------------------------------------------------------------------

const EVERY_COMBO = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`)));

describe("the Room kind", () => {
  it("is a layout kind on its own template, an enchantment, offered as a chip", () => {
    expect(CARD_KIND_VALUES).toContain("room");
    expect(KIND_PICKER_KINDS).toContain("room");
    expect(KIND_DEFS.room).toMatchObject({ label: "Room", cardType: "enchantment", layoutTemplates: ["room"], previewTemplate: "room", inlineSecondFace: true });
    expect(kindFromCard("enchantment", "room")).toBe("room");
    expect(templatePaintsSecondFace("room")).toBe(true);
    expect(LAYOUT_KIND_CARD_TYPES.room).toEqual(["enchantment"]);
    expect(importedCardTypeForKind("room", "enchantment")).toBe("enchantment");
    expect(importedCardTypeForKind("room", "creature")).toBe("enchantment");
  });

  it("needs a second face, and its frame draws no stat badge", () => {
    expect(KIND_REQUIRES.room).toEqual(["secondFace"]);
    expect([...capabilitiesOf(getFrameProfile("room"))].sort()).toEqual(["landscape", "secondFace"]);
  });

  // …and its borderless dress (Room PR 2b), the same way.
  const ROOM_FRAMES = ["room", "m15borderlessroom"] as const;
  it("wears the Room frame alone, and the frame dresses it alone — the split frame neither way", () => {
    for (const template of ROOM_FRAMES) {
      for (const kind of CARD_KIND_VALUES) {
        expect(templateRefusesKind(template, kind), `${template}/${kind}`).toBe(kind !== "room");
        expect(templateSupportsKind(template, kind), `${template}/${kind}`).toBe(kind === "room");
      }
    }
    for (const template of FRAME_TEMPLATE_VALUES) {
      expect(templateRefusesKind(template, "room"), `${template}/room`).toBe(!(ROOM_FRAMES as readonly string[]).includes(template));
    }
    expect(templateRefusesKind("split", "room")).toBe(true);
    expect(templateRefusesKind("room", "split")).toBe(true);
    for (const kind of CARD_KIND_VALUES) {
      const listed = framesForKind(kind, EVERY_COMBO).map((f) => f.template);
      for (const template of ROOM_FRAMES) expect(listed.includes(template), `${template} for ${kind}`).toBe(kind === "room");
    }
  });

  it("calls its parts the left and right doors; the right door has no picture or type line of its own", () => {
    expect(secondPartWordsFor("room")).toMatchObject({ first: "Left door", second: "Right door", phrase: "the right door", both: "both doors", blankCardType: null });
    const room = getFrameProfile("room");
    expect(secondPartHasOwnArt(room)).toBe(false);
    expect(room.secondFace?.sharedType).toBe(true);
    expect([...neverDrawnSecondPartUnits(room)].sort()).toEqual(["art", "artist", "defense", "flavor", "loyalty", "pt"]);
    // The outline rings each door — never the type bar or the picture that
    // run across both.
    const rects = partOutlineRects(room)!;
    expect(rects.front.leftPct + rects.front.widthPct).toBeLessThan(52);
    expect(rects.back.leftPct).toBeGreaterThan(52);
  });

  it("is a landscape frame everywhere the app asks", () => {
    expect(getFrameProfile("room").orientation).toBe("landscape");
    expect(isLandscapeFrame({ template: "room" })).toBe(true);
    expect(isLandscapeTemplateName("room")).toBe(true);
  });

  it("sets the band's reminder on print's two lines, unclipped at both bakes", () => {
    const band = reminderBandLayout(getFrameProfile("room"), 5 / 7)!;
    expect(band.clipped).toBe(false);
    expect(band.sizePx).toBe(50);
    const lines = band.blocks.flatMap((b) => (b.kind === "blank" ? [] : b.lines));
    const words = lines.map((line) => line.runs.map((run) => run.map((item) => ("v" in item ? String(item.v) : "")).join("")).join(" "));
    expect(lines).toHaveLength(2);
    // Print breaks after "sorcery," (DSK #43).
    expect(words[0]).toMatch(/sorcery,$/);
    expect(reminderBandLayout(getFrameProfile("split"), 5 / 7)).toBeNull();
  });

  it("draws each door in its own colour", () => {
    expect(drawsPartColor("room")).toBe(true);
    // …the seam exact: it crosses the translucent bar and band, where an
    // overlapped column would double their alpha (room-bake.test.tsx).
    expect(getFrameProfile("room").partColorSeam).toEqual({ axis: "x", atPct: (1096 / 2100) * 100, exact: true });
  });

  it("the save's kind gate lets the Room frame dress an enchantment and no other card type", () => {
    // createCardAction / updateCardAction run frameKindGateError on the
    // payload: the layout template names its kind whatever the card type,
    // so the frame's own card types are judged (layoutFrameRefusedCardType).
    expect(layoutFrameRefusedCardType("room", "enchantment")).toBeNull();
    expect(frameKindGateError("room", { cardType: "enchantment", title: "Bottomless Pool", subtypes: ["Room"] } as never)).toBeNull();
    for (const cardType of CARD_TYPE_VALUES.filter((t) => t !== "enchantment")) {
      expect(layoutFrameRefusedCardType("room", cardType), cardType).not.toBeNull();
      expect(frameKindGateError("room", { cardType, title: "Bottomless Pool" } as never), cardType).toMatch(/frame doesn.t dress/);
    }
    // …and the Room kind's enchantment on any other template is no Room.
    expect(frameKindGateError("split", { cardType: "sorcery", title: "Fire" } as never)).toBeNull();
  });

  it("names its doors as two rooms in an AI remix", () => {
    expect(remixSecondHalfLayout("room")).toBe("room");
    expect(SECOND_HALF_RELATIONSHIP.room).toMatch(/two DOORS of one Room/);
  });
});
