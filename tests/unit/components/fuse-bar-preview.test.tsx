// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardPreview } from "@/components/cards/card-preview";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { FUSE_BAR_RECT } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse — the fuse bar in the LIVE PREVIEW (the bake's twin is
// tests/unit/render/fuse-bake.test.tsx): the card's Fuse line once, on the
// bar, both halves' boxes without it — and ONE line on the bar whatever the
// line's length (the #873 check, L1): a line too long for the floor is cut
// with one "…", never set as a second line over the bar's rim.
// ---------------------------------------------------------------------------

const LONG = "Fuse (You may cast one or both halves of this card from your hand, and if you cast both halves this turn, you may copy the second one and choose new targets.)";

function preview(front: string, back = "Destroy target enchantment.") {
  const html = renderToStaticMarkup(
    <CardPreview
      title="Wear"
      cost="{1}{R}"
      cardType="instant"
      colorIdentity={["multicolor"]}
      rulesText={front}
      frameStyle={{ template: "fuse", partColor: true, firstPartColor: ["red"] }}
      backFace={{ title: "Tear", cost: "{W}", card_type: "instant", rules_text: back, color_identity: ["white"] }}
    />,
  );
  return new DOMParser().parseFromString(html, "text/html");
}
/** Every rules box's lines, as text. */
const boxes = (doc: Document) =>
  [...doc.querySelectorAll<HTMLElement>("[data-testid='rules-box']")].map((box) => ({
    top: box.style.top,
    lines: [...box.querySelectorAll("[data-testid='rules-line']")].map((line) =>
      [...line.querySelectorAll("span > span")].map((word) => word.textContent).join(" "),
    ),
  }));

describe("the fuse bar in the preview (TODO 4.7's fuse)", () => {
  it("prints the halves' Fuse line once, on the bar; the boxes without it", () => {
    const all = boxes(preview(`Destroy target artifact.\n${FUSE_LINE_TEXT}`, `Destroy target enchantment.\n${FUSE_LINE_TEXT}`));
    const bar = all.filter((b) => b.top === `${FUSE_BAR_RECT.topPct}%`);
    expect(bar).toHaveLength(1);
    expect(bar[0]!.lines).toEqual([FUSE_LINE_TEXT]);
    const rest = all.filter((b) => b.top !== `${FUSE_BAR_RECT.topPct}%`).flatMap((b) => b.lines);
    expect(rest.join(" ")).not.toMatch(/Fuse/);
    expect(rest.join(" ")).toMatch(/artifact\./);
  });

  it("sets a line too long for the floor as ONE line cut with \"…\", never two over the bar's rim", () => {
    const bar = boxes(preview(`Destroy target artifact.\n${LONG}`)).filter((b) => b.top === `${FUSE_BAR_RECT.topPct}%`);
    expect(bar).toHaveLength(1);
    expect(bar[0]!.lines).toHaveLength(1);
    expect(bar[0]!.lines[0]!.endsWith("…)")).toBe(true);
    expect(LONG.startsWith(bar[0]!.lines[0]!.slice(0, -2).trim())).toBe(true);
  });
});
