import { describe, expect, it } from "vitest";
import { resolveLoyaltyRows } from "@/lib/cards/face-content";
import { rowToPreviewData } from "@/lib/cards/bake-core";
import { bakedBackOf, rowHasBakedBack } from "@/lib/cards/faces";

// ---------------------------------------------------------------------------
// TODO 5.13d: what the walker faces' editor SAVES reaches both faces the
// renderers draw — the bake's (rowToPreviewData, then bakedBackOf: the one
// source both bake paths read; the live preview reads the same faces.ts). The
// front: its walker front body and its rows from face_content; the back: its
// own walker body (a second bake: `{id}.back.png`) and its rows parsed from
// its rules text (owner Q4: no face_content on a back), its loyalty in the
// shield. The renderers' drawing of the bodies is 5.13b / 5.13c's bake tests
// (tests/unit/render/dfc-walker-bodies-bake.test.tsx,
// mdfc-walker-rows-bake.test.tsx).
// ---------------------------------------------------------------------------

function row(template: string, backTemplate: string, backCost: string | null = null) {
  return {
    title: "Garruk Relentless",
    cost: "{3}{G}",
    card_type: "planeswalker",
    supertype: "Legendary",
    subtypes: ["Garruk"],
    rarity: "mythic",
    color_identity: ["green"],
    rules_text: "+1: Draw a card.",
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: "3",
    defense: null,
    artist_credit: null,
    art_url: "https://example.com/art.png",
    art_position: {},
    frame_style: { template, finish: "regular", dfcIcon: "arrows" },
    set_icon_url: null,
    set_icon_code: null,
    face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }] } },
    watermark: null,
    set_code: null,
    collector_number: null,
    lang: null,
    back_face: {
      title: "Garruk, the Veil-Cursed",
      cost: backCost ?? undefined,
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Garruk"],
      loyalty: "4",
      rules_text: "+1: Create a 2/2 Wolf.\n−3: Destroy target creature.",
      art_url: "https://example.com/back.png",
      frame_style: { template: backTemplate },
      color_identity: ["green"],
    },
  };
}

describe("a walker-faced double-faced card as saved — both faces drawn (TODO 5.13d)", () => {
  it.each([
    ["transform", "m15pwdfcfront", "m15pwdfcback", null],
    ["modal", "m15pwmdfcfront", "m15pwmdfcback", "{4}{B}{G}"],
  ] as const)("%s: the front's rows from face_content, the back baked on its body with its rows from its text", (_layout, front, back, cost) => {
    const saved = row(front, back, cost);
    const card = rowToPreviewData({ id: "22222222-2222-4222-8222-222222222222", ...saved } as never);
    const frontFace = card;
    expect(frontFace.frameStyle?.template).toBe(front);
    expect(resolveLoyaltyRows(frontFace.faceContent, frontFace.rulesText)).toEqual([{ cost: "+1", text: "Draw a card." }]);
    expect(frontFace.loyalty).toBe("3");
    // The back is a face of its own — the bake writes it.
    expect(rowHasBakedBack(saved)).toBe(true);
    const backFace = bakedBackOf(card)!;
    expect(backFace.frameStyle?.template).toBe(back);
    expect(backFace.faceContent).toBeNull();
    expect(resolveLoyaltyRows(backFace.faceContent, backFace.rulesText)).toEqual([
      { cost: "+1", text: "Create a 2/2 Wolf." },
      { cost: "-3", text: "Destroy target creature." },
    ]);
    expect(backFace.loyalty).toBe("4");
    expect(backFace.cardType).toBe("planeswalker");
    expect(backFace.cost).toBe(cost);
  });
});
