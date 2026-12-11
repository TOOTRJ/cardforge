import { describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { groupTightRuns, tokenizeRulesText, type RulesItem } from "@/lib/cards/rules-text";
import { breakRulesText, flavorRuns, metricsFor, runWidthPx } from "@/lib/cards/rules-layout";
import { LITERAL_STAR } from "@/lib/cards/text-markup";
import { withLiteralMarkup, markupLiteral } from "@/lib/cards/markup-card";
import { withSelfNames } from "@/lib/cards/self-name";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// Italic text in the rules areas (layout v81, lib/cards/rules-text.ts): a
// `*…*` span SWITCHES its words' emphasis — italic ("markup") in upright
// text, upright (no emphasis) inside reminder text or an ability word — its
// symbols stay symbols, its stars are never items, and a line with no span
// gives exactly the items it always did. Both renderers draw an item italic
// exactly when it has an emphasis, and the layout measures it so.
// ---------------------------------------------------------------------------

const show = (text: string) =>
  tokenizeRulesText(text).map((items) =>
    items.map((it) => (it.t === "w" ? `${it.em ? `i(${it.em})` : "R"}${it.tight ? "+" : ""}:${it.v}` : `{${it.suffix}}${it.tight ? "+" : ""}`)),
  );

describe("tokenizeRulesText — the span switch", () => {
  it("sets a span's words italic in upright rules text", () => {
    expect(show("Flying, *haste*")).toEqual([["R:Flying,", "i(markup):haste"]]);
  });

  it("sets them UPRIGHT inside reminder text and on an ability word", () => {
    expect(show("Landfall — draw. (*This* is reminder text.)")).toEqual([
      ["i(ability):Landfall", "i(ability):—", "R:draw.", "i(reminder):(", "R+:This", "i(reminder):is", "i(reminder):reminder", "i(reminder):text.)"],
    ]);
    expect(show("*Landfall* — draw")).toEqual([["R:Landfall", "i(ability):—", "R:draw"]]);
  });

  it("a span inside a word glues its pieces (no word gap), each in its own style", () => {
    const items = tokenizeRulesText("Un*believ*able")[0];
    expect(show("Un*believ*able")).toEqual([["R:Un", "i(markup)+:believ", "R+:able"]]);
    expect(groupTightRuns(items)).toHaveLength(1);
  });

  it("keeps a span's symbols as symbols, and its stars never as items", () => {
    expect(show("*Add {G}{G}* now")).toEqual([["i(markup):Add", "{g}", "{g}+", "R:now"]]);
    for (const line of tokenizeRulesText("Flying *and* trample\n*Add {G}*")) {
      for (const it of line) if (it.t === "w") expect(it.v).not.toContain("*");
    }
  });

  it("prints every star that is no span as typed", () => {
    expect(show("*/* and X * Y")).toEqual([["R:*/*", "R:and", "R:X", "R:*", "R:Y"]]);
  });

  it("a line with no span is exactly the items it always was", () => {
    const plain = "Flying\nLandfall — Whenever a land enters, draw a card. ({T}: Add {G}.)";
    // (The pre-0219 tokenizer had no `markup` emphasis: none appears.)
    expect(JSON.stringify(tokenizeRulesText(plain))).not.toContain("markup");
    expect(tokenizeRulesText(plain)).toMatchSnapshot();
  });
});

describe("the layout measures a styled word in the face it is drawn in", () => {
  it("an italic span's width is the italic advances', and the line breaks follow", () => {
    const m = metricsFor(64, undefined, "hd");
    const roman = tokenizeRulesText("Wwwwwww")[0];
    const italic = tokenizeRulesText("*Wwwwwww*")[0];
    expect(italic[0]).toMatchObject({ em: "markup" });
    expect(runWidthPx(italic, m)).not.toBe(runWidthPx(roman, m));
    const blocks = breakRulesText("*" + "word ".repeat(30).trim() + "*", null, 64, { hd: 900, default: 450 });
    expect(blocks[0].kind).toBe("rules");
    for (const line of blocks[0].lines) for (const run of line.runs) for (const it of run as RulesItem[]) if (it.t === "w") expect(it.em).toBe("markup");
  });

  it("flavour is unchanged: v71's upright spans", () => {
    expect(flavorRuns("A *b* c").map((run) => run.map((it) => (it.t === "w" ? `${it.em ? "i" : "R"}:${it.v}` : "")))).toEqual([["i:A"], ["R:b"], ["i:c"]]);
  });
});

const card = (over: Partial<CardPreviewData>): CardPreviewData =>
  ({ title: "Grizzly Bears", cardType: "creature", rulesText: null, frameStyle: { template: "m15" }, ...over }) as CardPreviewData;

describe("a card migration 0219 flagged prints its stars as typed (withLiteralMarkup)", () => {
  it("every rules area and the Types words: no span, the stars drawn as `*`", () => {
    const flagged = card({
      rulesText: "Flying, *haste*",
      printedTypes: "*Legendary* Creature",
      faceContent: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Draw *a card*." }] } },
      backFace: { title: "Back", rules_text: "*Trample*", printed_types: "*Sorcery*" },
      frameStyle: { template: "m15", markup: "literal" },
    });
    expect(markupLiteral(flagged.frameStyle)).toBe(true);
    const drawn = withLiteralMarkup(flagged);
    expect(show(drawn.rulesText!)).toEqual([["R:Flying,", "R:*haste*"]]);
    expect(show(drawn.faceContent!.loyalty!.abilities[0].text)).toEqual([["R:Draw", "R:*a", "R:card*."]]);
    expect(show(drawn.backFace!.rules_text!)).toEqual([["R:*Trample*"]]);
    expect(drawn.printedTypes).toBe(`${LITERAL_STAR}Legendary${LITERAL_STAR} Creature`);
  });

  it("an unflagged card is the very same object", () => {
    const plain = card({ rulesText: "Flying, *haste*" });
    expect(withLiteralMarkup(plain)).toBe(plain);
  });
});

describe("`~` inside a span, and the name's own stars", () => {
  const layout = getFrameProfile("m15");

  it("draws the name in the span's style", () => {
    const named = withSelfNames(card({ rulesText: "*When ~ enters*, draw." }), layout);
    expect(show(named.rulesText!)).toEqual([["i(markup):When", "i(markup):Grizzly", "i(markup):Bears", "i(markup):enters", "R+:,", "R:draw."]]);
  });

  it("prints a name's own star as typed — it never opens or closes a span", () => {
    const named = withSelfNames(card({ title: "X*Y", rulesText: "*Hail ~ now*" }), layout);
    expect(show(named.rulesText!)).toEqual([["i(markup):Hail", "i(markup):X*Y", "i(markup):now"]]);
  });
});
