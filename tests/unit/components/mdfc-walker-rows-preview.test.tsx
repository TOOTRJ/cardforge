// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardPreview } from "@/components/cards/card-preview";
import { layoutProfileLoyaltyRows, loyaltyRowsDrawing, loyaltyRowsFootRect, loyaltyRowsRect, loyaltyStripeRect } from "@/lib/cards/loyalty-rows";
import { resolveLoyaltyRows } from "@/lib/cards/face-content";
import { MDFC_FLIPSIDE_FRONT, MDFC_WALKER_STRIPE_LEFT_PCT, getFrameProfile } from "@/lib/cards/template-layout";
import type { CardBackFace, FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// The preview half of TODO 5.13c's rows (the bake half: tests/unit/render/
// mdfc-walker-rows-bake.test.tsx): on the modal walker bodies the ability
// rows' box is loyaltyRowsRect — the rules slot ended at the flipside strip's
// top (owner Q6) — with its bottom-right corner square, and the last
// stripe's FOOT runs on from there to the slot's bottom UNDER the frame (an
// element before the frame layer, z 0). Every other walker frame draws its
// rows in the rules slot itself and no foot. Read from the server markup.
// ---------------------------------------------------------------------------

const WILL: CardBackFace = {
  title: "Will, Scholar of Frost",
  cost: "{4}{U}",
  card_type: "planeswalker",
  supertype: "Legendary",
  subtypes: ["Will"],
  loyalty: "4",
  rules_text: "+1: Up to one target creature has base power and toughness 0/2 until your next turn.\n−3: Draw two cards.",
  frame_style: { template: "m15pwmdfcback" },
  color_identity: ["blue"],
};
const ROWAN = "Instant and sorcery spells you cast cost {1} less to cast.\n+1: Rowan deals 1 damage to each opponent.\n−4: You get an emblem.";

function preview(frameStyle: FrameStyle, backFace: CardBackFace | null = WILL) {
  const html = renderToStaticMarkup(
    <CardPreview
      title="Rowan, Scholar of Sparks"
      cardType="planeswalker"
      supertype="Legendary"
      subtypes={["Rowan"]}
      colorIdentity={["red"]}
      rulesText={ROWAN}
      cost="{2}{R}"
      loyalty="2"
      rarity="mythic"
      frameStyle={frameStyle}
      backFace={backFace}
    />,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");
  const faces = Array.from(doc.querySelectorAll<HTMLElement>("[aria-hidden][style*='backface-visibility']"));
  return { front: faces[0] ?? doc.body, back: faces[1] ?? null };
}
/** The rows' box: the flex column holding one row per ability. */
const rowsBox = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>("div")).find((el) => {
    const style = el.getAttribute("style") ?? "";
    return style.includes("flex-direction:column") && style.includes("overflow:hidden") && style.includes("z-index:20") && style.includes("border-radius:1.2cqw");
  }) ?? null;
const pct = (style: string, prop: string) => Number(new RegExp(`(?:^|;)${prop}:([\\d.]+)%`).exec(style)?.[1]);

describe("CardPreview — the modal walker rows (TODO 5.13c)", () => {
  it("the front's rows fill loyaltyRowsRect, ending at the strip's top, its bottom-right corner square; the foot runs on to the slot's bottom under the frame", () => {
    const profile = getFrameProfile("m15pwmdfcfront");
    const rows = loyaltyRowsRect(profile);
    expect(rows.topPct + rows.heightPct).toBeCloseTo(MDFC_FLIPSIDE_FRONT.keepOut.topPct, 9);
    const { front } = preview({ template: "m15pwmdfcfront" });
    const box = rowsBox(front)!;
    expect(box).not.toBeNull();
    const style = box.getAttribute("style")!;
    expect(pct(style, "top")).toBeCloseTo(rows.topPct, 6);
    expect(pct(style, "height")).toBeCloseTo(rows.heightPct, 6);
    expect(style).toContain("border-bottom-right-radius:0");
    // The stripes start at the window's inner edge (180 px), never over the
    // red rim: the box from there to the slot's right, its left corners
    // square on the window's outline.
    const stripes = loyaltyStripeRect(profile);
    expect(stripes.leftPct).toBeCloseTo(MDFC_WALKER_STRIPE_LEFT_PCT, 9);
    expect((stripes.leftPct / 100) * 1500).toBeCloseTo(180, 9);
    expect(stripes.leftPct + stripes.widthPct).toBeCloseTo(rows.leftPct + rows.widthPct, 9);
    expect(pct(style, "left")).toBeCloseTo(stripes.leftPct, 6);
    expect(pct(style, "width")).toBeCloseTo(stripes.widthPct, 6);
    expect(style).toContain("border-top-left-radius:0");
    expect(style).toContain("border-bottom-left-radius:0");
    // The text stays where m15pw's slot puts it: each row's rail is
    // shortened by the inset (the first spacer's width + the box's left =
    // the slot's left + the rail).
    const abilities = resolveLoyaltyRows(null, ROWAN);
    const draw = loyaltyRowsDrawing(layoutProfileLoyaltyRows(profile, abilities, 7 / 5), "hd");
    Array.from(box.children).forEach((row, i) => {
      const spacer = Array.from(row.children).find((c) => /^flex-shrink:0;width:[\d.]+cqw$/.test((c.getAttribute("style") ?? "").trim()))!;
      const cqw = Number(/width:([\d.]+)cqw/.exec(spacer.getAttribute("style")!)![1]);
      const textLeftHd = (stripes.leftPct / 100) * 1500 + draw.row.padX + (cqw / 100) * 1500;
      expect(textLeftHd, `row ${i}`).toBeCloseTo((rows.leftPct / 100) * 1500 + draw.rails[i], 1);
    });
    // Three abilities: the last row is the first stripe's colour.
    expect(box.children).toHaveLength(3);
    const foot = front.querySelector<HTMLElement>("[data-rows-foot]")!;
    expect(foot).not.toBeNull();
    const footRect = loyaltyRowsFootRect(profile)!;
    const fs = foot.getAttribute("style")!;
    expect(pct(fs, "top")).toBeCloseTo(footRect.topPct, 6);
    expect(pct(fs, "height")).toBeCloseTo(footRect.heightPct, 6);
    // The foot spans the stripes' columns.
    expect(pct(fs, "left")).toBeCloseTo(stripes.leftPct, 6);
    expect(pct(fs, "width")).toBeCloseTo(stripes.widthPct, 6);
    expect(footRect.topPct + footRect.heightPct).toBeCloseTo(profile.rules.rect.topPct + profile.rules.rect.heightPct, 9);
    expect(fs).toContain(`background:${profile.loyaltyRows!.stripeAHex}`);
    expect(fs).toContain("z-index:0");
    // Under the frame: before the frame layer in document order.
    const frame = front.querySelector("[data-frame-layer], img[src*='m15pwmdfcfront']");
    if (frame) expect(foot.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the back's rows (from its rules text) the same, in the back's stripe: two abilities end on the second stripe", () => {
    const profile = getFrameProfile("m15pwmdfcback");
    const { back } = preview({ template: "m15pwmdfcfront" });
    expect(back).not.toBeNull();
    const box = rowsBox(back!)!;
    const rows = loyaltyRowsRect(profile);
    expect(pct(box.getAttribute("style")!, "height")).toBeCloseTo(rows.heightPct, 6);
    expect(box.children).toHaveLength(2);
    const foot = back!.querySelector<HTMLElement>("[data-rows-foot]")!;
    expect(foot.getAttribute("style")).toContain(`background:${profile.loyaltyRows!.stripeBHex}`);
  });

  it("m15pw draws its rows in the rules slot itself, every corner round, and no foot", () => {
    const profile = getFrameProfile("m15pw");
    expect(loyaltyRowsFootRect(profile)).toBeNull();
    const { front } = preview({ template: "m15pw" }, null);
    const style = rowsBox(front)!.getAttribute("style")!;
    expect(pct(style, "top")).toBeCloseTo(profile.rules.rect.topPct, 6);
    expect(pct(style, "height")).toBeCloseTo(profile.rules.rect.heightPct, 6);
    expect(style).not.toContain("border-bottom-right-radius");
    expect(style).not.toContain("border-top-left-radius");
    // m15pw's stripes still start at its slot's left (127.5 px), untouched.
    expect(loyaltyStripeRect(profile)).toBe(loyaltyRowsRect(profile));
    expect(pct(style, "left")).toBeCloseTo(profile.rules.rect.leftPct, 6);
    expect(front.querySelector("[data-rows-foot]")).toBeNull();
  });

  it("on foil the foot carries its own stripe sheen (the last stripe's runs on into it); never off foil", () => {
    const foil = preview({ template: "m15pwmdfcfront", finish: "foil" }).front;
    const foot = foil.querySelector<HTMLElement>("[data-rows-foot]")!;
    expect(foot.querySelector("svg mask")).not.toBeNull();
    const plain = preview({ template: "m15pwmdfcfront" }).front.querySelector<HTMLElement>("[data-rows-foot]")!;
    expect(plain.querySelector("svg")).toBeNull();
  });
});
