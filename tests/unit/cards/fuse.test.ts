import { describe, expect, it } from "vitest";
import {
  FUSE_LINE_TEXT,
  cardFuseBarText,
  fuseBarText,
  fuseLineOf,
  isFuseLine,
  withFuseBarHalves,
  withoutFuseLines,
} from "@/lib/cards/fuse";
import { isFuseFrame, withoutFuseFrames } from "@/lib/cards/fuse-frame";
import { fuseBarLayout, mainRulesLayout, secondFaceRulesLayout, hasRulesLines } from "@/lib/cards/rules-box";
import { linePositions, RULES_TARGETS } from "@/lib/cards/rules-layout";
import { FUSE_BAR_FADE_SLOTS, FUSE_BAR_RECT, FUSE_BAR_SIZE_PX, SPLIT_PART_SEAM, getFrameProfile } from "@/lib/cards/template-layout";
import { resolveFrameOverlays } from "@/lib/cards/anatomy";
import { partSeamKeysFor } from "@/components/cards/frame-layer";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { rulesPxToPct } from "@/lib/cards/typography";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { CARD_KIND_VALUES, framesForKind, templateRefusesKind, templateSupportsKind } from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { sumsPartsManaValue } from "@/lib/cards/part-mana-value";
import { isLandscapeTemplateName } from "@/lib/cards/upright";
import { FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse — the split frame's fuse dress, off the renderers:
//   • the bar's words are the CARD's, read at render time (lib/cards/
//     fuse.ts): a Fuse line leaves each half's box and prints once on the
//     bar; nothing stored changes, every other frame draws the text as it
//     did;
//   • the profile: split's slots, each half's box ending at 1331 px, the bar
//     at print's 56 px centred on the bar's paper;
//   • the bar's fade: two pieces keyed by the two masters the seam paints,
//     drawn only where they differ;
//   • the kind gate: the Split kind's one skin, a split card's types alone;
//   • the AI (its AI PR, owner Q10–Q16 "as recommended", 2026-12-09):
//     offered as the Split kind's "Fuse" frame alone, the rules-text fill
//     open on it, an own remix keeps it while a half holds its Fuse line —
//     and never a ONE-FACED generated landing (lib/cards/fuse-frame.ts).
// ---------------------------------------------------------------------------

/** The renderers' `aspect` on a landscape frame (height / width). */
const LANDSCAPE_ASPECT = 5 / 7;
const ORACLE_WEAR = `Destroy target artifact.\n${FUSE_LINE_TEXT}`;
const ORACLE_TEAR = `Destroy target enchantment.\n${FUSE_LINE_TEXT}`;

describe("the Fuse line (lib/cards/fuse.ts)", () => {
  it("is a paragraph that IS the keyword, alone or with one reminder", () => {
    for (const line of [FUSE_LINE_TEXT, "Fuse", "fuse", "Fuse.", "  Fuse  ", "Fuse (Cast both.)", "Fuse(You may cast one or both halves.)"]) {
      expect(isFuseLine(line), line).toBe(true);
    }
    for (const line of ["Fuse target creatures.", "Fuse (a) (b)", "Fused", "Defuse", "Destroy target artifact. Fuse", "Fuse (You may cast one or both halves", ""]) {
      expect(isFuseLine(line), line).toBe(false);
    }
  });

  it("is found and taken out where it stands as a paragraph, the rest as it was", () => {
    expect(fuseLineOf(ORACLE_WEAR)).toBe(FUSE_LINE_TEXT);
    expect(fuseLineOf("Fuse\nDraw a card.")).toBe("Fuse");
    expect(fuseLineOf("Draw a card.")).toBeNull();
    expect(fuseLineOf(null)).toBeNull();
    expect(withoutFuseLines(ORACLE_WEAR)).toBe("Destroy target artifact.");
    expect(withoutFuseLines(`Fuse\n\nDraw a card.\n\n${FUSE_LINE_TEXT}`)).toBe("Draw a card.");
    // The very same string when there is none.
    const plain = "Destroy target artifact.";
    expect(withoutFuseLines(plain)).toBe(plain);
    expect(withoutFuseLines(null)).toBeNull();
    expect(withoutFuseLines(undefined)).toBeUndefined();
  });

  it("the bar reads the first half's line, else the second's", () => {
    expect(fuseBarText(ORACLE_WEAR, ORACLE_TEAR)).toBe(FUSE_LINE_TEXT);
    expect(fuseBarText("Destroy target artifact.\nFuse", ORACLE_TEAR)).toBe("Fuse");
    expect(fuseBarText("Destroy target artifact.", ORACLE_TEAR)).toBe(FUSE_LINE_TEXT);
    expect(fuseBarText("Destroy target artifact.", "Destroy target enchantment.")).toBeNull();
  });

  it("on the dress, both halves leave their Fuse lines; on every other frame the card is the very same object", () => {
    const card = { rulesText: ORACLE_WEAR, backFace: { title: "Tear", rules_text: ORACLE_TEAR } };
    const fuse = getFrameProfile("fuse");
    const drawn = withFuseBarHalves(card, fuse);
    expect(drawn.rulesText).toBe("Destroy target artifact.");
    expect(drawn.backFace?.rules_text).toBe("Destroy target enchantment.");
    expect(drawn.backFace?.title).toBe("Tear");
    // The card it was handed is never changed (nothing stored moves).
    expect(card.rulesText).toBe(ORACLE_WEAR);
    expect(card.backFace.rules_text).toBe(ORACLE_TEAR);
    expect(cardFuseBarText(card, fuse)).toBe(FUSE_LINE_TEXT);
    for (const template of FRAME_TEMPLATE_VALUES.filter((t) => t !== "fuse")) {
      const profile = getFrameProfile(template);
      expect(withFuseBarHalves(card, profile), template).toBe(card);
      expect(cardFuseBarText(card, profile), template).toBeNull();
    }
    // A card with no Fuse line: the same object, an empty bar.
    const none = { rulesText: "Destroy target artifact.", backFace: { rules_text: "Destroy target enchantment." } };
    expect(withFuseBarHalves(none, fuse)).toBe(none);
    expect(cardFuseBarText(none, fuse)).toBeNull();
    expect(fuseBarLayout(fuse, LANDSCAPE_ASPECT, null)).toBeNull();
  });
});

describe("the profile (lib/cards/template-layout.ts FUSE)", () => {
  const split = getFrameProfile("split");
  const fuse = getFrameProfile("fuse");

  it("is split's — but for its shorter boxes, the bar and the fade", () => {
    const { rules, secondFace, fuseBar, overlays, label, ...rest } = fuse;
    const { rules: splitRules, secondFace: splitSecond, label: splitLabel, ...splitRest } = split;
    expect(label).toBe("Fuse");
    expect(splitLabel).toBe("Split");
    expect(rest).toEqual(splitRest);
    expect(overlays).toEqual(FUSE_BAR_FADE_SLOTS);
    expect(fuse.partColorSeam).toEqual(SPLIT_PART_SEAM);
    // Each half's box: split's rect, ending at 1331 px (the paper's foot at
    // 1336, split's 5 px above it).
    expect({ ...rules, rect: { ...rules.rect, heightPct: 0 } }).toEqual({ ...splitRules, rect: { ...splitRules.rect, heightPct: 0 } });
    expect(((rules.rect.topPct + rules.rect.heightPct) / 100) * 1500).toBeCloseTo(1331, 6);
    const { rules: secondRules, ...secondRest } = secondFace!;
    const { rules: splitSecondRules, ...splitSecondRest } = splitSecond!;
    expect(secondRest).toEqual(splitSecondRest);
    expect(secondRules.rect.leftPct).toBe(splitSecondRules.rect.leftPct);
    expect(secondRules.rect.heightPct).toBe(rules.rect.heightPct);
    // The bar: print's 56 px, centred on the bar's paper, dark ink.
    expect(fuseBar!.rules.rect).toEqual(FUSE_BAR_RECT);
    expect(fuseBar!.rules.sizePct).toBe(rulesPxToPct(FUSE_BAR_SIZE_PX, "landscape"));
    expect(FUSE_BAR_SIZE_PX).toBe(56);
    expect(fuseBar!.rules.colorHex).toBe(split.rules.colorHex);
  });

  it("sets the bar's line once, centred on the bar, at print's size", () => {
    const layout = fuseBarLayout(fuse, LANDSCAPE_ASPECT, FUSE_LINE_TEXT)!;
    expect(hasRulesLines(layout)).toBe(true);
    expect(layout.sizePx).toBe(FUSE_BAR_SIZE_PX);
    expect(layout.blocks.flatMap((b) => b.lines)).toHaveLength(1);
    for (const target of RULES_TARGETS) {
      const placed = linePositions(layout, target);
      const line = layout.blocks[0]!.lines[0]!;
      const centre = placed.lines[0]!.left + line.widthPx[target] / 2;
      // The bar's middle (200 + 1790 / 2 = 1095 HD px), within a px.
      const scale = target === "hd" ? 1 : 0.5;
      expect(Math.abs(centre - 1095 * scale), target).toBeLessThanOrEqual(1);
    }
  });

  it("both halves' boxes are the shorter ones", () => {
    const front = mainRulesLayout({ layout: fuse, rulesText: "Destroy target artifact.", aspect: LANDSCAPE_ASPECT, show: {} });
    const back = secondFaceRulesLayout({ layout: fuse, rulesText: "Destroy target enchantment.", aspect: LANDSCAPE_ASPECT, show: {} })!;
    expect(front.input.rect).toEqual(fuse.rules.rect);
    expect(back.input.rect).toEqual(fuse.secondFace!.rules.rect);
  });

  it("the fade: the second part's piece left of the seam, the first part's right of it — only where the two masters differ", () => {
    const facts = (colors: ColorIdentity[], part: ColorIdentity[] | null, style: Record<string, unknown>) => {
      const partFacts = part ? { colors: part, cost: null, cardType: "instant", supertype: null } : null;
      return resolveFrameOverlays(fuse, style, {
        colors,
        cost: "{1}{R}",
        cardType: "instant",
        colorKey: "m",
        part: partFacts,
        partSeam: partSeamKeysFor(fuse, colors, { cardType: "instant", cost: "{1}{R}" }, style, partFacts),
      }).map((o) => `${o.anatomy}:${o.path}`);
    };
    // Wear // Tear: red | white.
    expect(facts(["multicolor"], ["white"], { partColor: true, firstPartColor: ["red"] })).toEqual([
      "partBar:/frames/fuse/barfade/in/w.png",
      "partBar:/frames/fuse/barfade/out/r.png",
    ]);
    // The look off: none.
    expect(facts(["multicolor"], ["white"], { partColor: false, firstPartColor: ["red"] })).toEqual([]);
    // Both halves one master: none.
    expect(facts(["red"], ["red"], { partColor: true })).toEqual([]);
    // A two-colour second half paints gold.
    expect(facts(["red"], ["blue", "black"], { partColor: true })).toEqual([
      "partBar:/frames/fuse/barfade/in/m.png",
      "partBar:/frames/fuse/barfade/out/r.png",
    ]);
    // Every key the seam can paint has its pieces.
    for (const slot of FUSE_BAR_FADE_SLOTS) expect([...slot.keys].sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    // The pieces' boxes: even HD px either side of the seam (1036 / 1092 /
    // 1148 × 1336–1444 — whole px at the 1050 bake).
    const [inSlot, outSlot] = FUSE_BAR_FADE_SLOTS;
    expect([inSlot!.rect.leftPct * 21, (inSlot!.rect.leftPct + inSlot!.rect.widthPct) * 21].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1036, 1092]);
    expect([outSlot!.rect.leftPct * 21, (outSlot!.rect.leftPct + outSlot!.rect.widthPct) * 21].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1092, 1148]);
    expect([inSlot!.rect.topPct * 15, (inSlot!.rect.topPct + inSlot!.rect.heightPct) * 15].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1336, 1444]);
    expect((SPLIT_PART_SEAM.atPct / 100) * 2100).toBeCloseTo(1092, 6);
  });

  it("no other frame draws a fade or a bar", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(template);
      expect(Boolean(profile.fuseBar), template).toBe(template === "fuse");
      // (The Room's rims fade door to door through the same partBar overlays —
      // TODO 4.27 Room PR 2 — with no fuse bar.)
      expect((profile.overlays ?? []).some((s) => s.anatomy === "partBar"), template).toBe(template === "fuse" || template === "room" || template === "m15borderlessroom");
    }
    expect(FRAME_TEMPLATE_VALUES.filter(isFuseFrame)).toEqual(["fuse"]);
  });

  it("draws what split draws: the per-part colour; no crown, pairs, stamp or collector line", () => {
    expect(frameAnatomyOf("fuse")).toEqual(frameAnatomyOf("split"));
    expect(frameAnatomyOf("fuse").partColor).toBe(true);
  });

  it("is landscape and a split card's mana value", () => {
    expect(isLandscapeTemplateName("fuse")).toBe(true);
    expect(sumsPartsManaValue("fuse")).toBe(true);
  });
});

describe("the kind gate: the Split kind's one skin", () => {
  it("dresses the Split kind alone, as split does", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("fuse", kind), kind).toBe(kind === "split");
      expect(templateRefusesKind("fuse", kind), kind).toBe(kind !== "split");
    }
    expect(TEMPLATE_SKIN_VARIANTS.split).toEqual(["fuse"]);
    expect(framesForKind("split", new Set()).map((f) => [f.template, f.group])).toEqual([
      ["split", "layout"],
      ["fuse", "skin"],
    ]);
  });
});

describe("the AI and the fuse dress (lib/cards/fuse-frame.ts; its AI PR)", () => {
  const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
  const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));

  it("leaves the dress's combos out, once per list", () => {
    const left = withoutFuseFrames(ALL);
    expect([...left].some((key) => key.startsWith("fuse/"))).toBe(false);
    expect(left.size).toBe(ALL.size - KEYS.length);
    const none = new Set(["split/r"]);
    expect(withoutFuseFrames(none)).toBe(none);
    expect(withoutFuseFrames(ALL)).toBe(left);
  });

  it("is offered in the AI dialog for the Split kind alone — \"Split | Fuse\" (owner Q10 (a))", () => {
    for (const kind of AI_DIALOG_KINDS) {
      for (const colorKey of [null, ...KEYS] as const) {
        const templates = aiFrameOptions(kind, ALL, colorKey as never).map((o) => o.template);
        if (kind === "split") expect(templates, `${kind} / ${colorKey}`).toEqual(["split", "fuse"]);
        else expect(templates, `${kind} / ${colorKey}`).not.toContain("fuse");
      }
    }
  });

  it("the rules-text fill is open on the dress (its Fuse line kept by the server: fuse_text)", () => {
    expect(fillHiddenFieldsFor("split", "fuse")).toBeUndefined();
    expect(fillHiddenFieldsFor("split", "split")).toBeUndefined();
  });

  it("is never a ONE-FACED generated card's landing, even asked for by name", () => {
    for (const colorIdentity of [["red"], ["white", "red"], ["multicolor"]] as ColorIdentity[][]) {
      for (const requested of ["fuse", "split", "random"] as const) {
        for (let i = 0; i < 20; i += 1) {
          const got = resolveGeneratedFrame({ requested, cardType: "instant", colorIdentity, verifiedKeys: ALL });
          expect(got, `${requested} ${colorIdentity}`).not.toBe("fuse");
        }
      }
    }
  });

  it("a remix of the maker's own fuse card keeps the dress while a half holds its Fuse line — else the split frame, as main", () => {
    const source = {
      title: "Wear",
      cost: "{1}{R}",
      color_identity: ["multicolor"],
      card_type: "instant",
      supertype: null,
      subtypes: [],
      rules_text: ORACLE_WEAR,
      frame_style: { template: "fuse", partColor: true, firstPartColor: ["red"] },
      back_face: { title: "Tear", cost: "{W}", card_type: "instant", rules_text: ORACLE_TEAR, color_identity: ["white"] },
    };
    const kept = ownCardRemixFrame(source as never, ALL);
    expect(kept.frame_template).toBe("fuse");
    // (The creator's Add Fuse: the first half's line alone — the bar's words.)
    const addFuse = { ...source, back_face: { ...source.back_face, rules_text: "Destroy target enchantment." } };
    expect(ownCardRemixFrame(addFuse as never, ALL).frame_template).toBe("fuse");
    // No Fuse line in either half: an empty bar — main's split.
    const none = { ...source, rules_text: "Destroy target artifact.", back_face: { ...source.back_face, rules_text: "Destroy target enchantment." } };
    expect(ownCardRemixFrame(none as never, ALL).frame_template).toBe("split");
  });

  // The #899 check, F2: the dress is kept only where its PART verdict passes
  // (the import's rule, the AI fit's) — else the split frame, two-faced as
  // main kept it; never one face for an unticked gold master, never the
  // dress in gold with the look off.
  it("the dress kept part by part: both halves verified → the dress; a half's colour not → split with both halves, the gold master ticked or not", () => {
    const source = {
      title: "Wear",
      cost: "{1}{R}",
      color_identity: ["multicolor"],
      card_type: "instant",
      supertype: null,
      subtypes: [],
      rules_text: ORACLE_WEAR,
      frame_style: { template: "fuse", partColor: true, firstPartColor: ["red"] },
      back_face: { title: "Tear", cost: "{W}", card_type: "instant", rules_text: ORACLE_TEAR, color_identity: ["white"] },
    };
    const allBut = (drop: string[]) => new Set([...ALL].filter((key) => !drop.includes(key)));
    // (1) Both halves verified on the dress, its gold master not.
    const both = ownCardRemixFrame(source as never, allBut(["fuse/m"]));
    expect(both.frame_template).toBe("fuse");
    expect(both.back_face).toMatchObject({ title: "Tear", rules_text: ORACLE_TEAR });
    expect(both).not.toHaveProperty("part_color_off");
    // (2) The white half not, nor the gold master: split, both halves, each in its own colour.
    const short = ownCardRemixFrame(source as never, allBut(["fuse/w", "fuse/m"]));
    expect(short.frame_template).toBe("split");
    expect(short.back_face).toMatchObject({ title: "Tear", rules_text: ORACLE_TEAR });
    expect(short).not.toHaveProperty("part_color_off");
    // (3) The white half not, the gold master ticked: still split — never the dress in gold with the look off.
    const gold = ownCardRemixFrame(source as never, allBut(["fuse/w"]));
    expect(gold.frame_template).toBe("split");
    expect(gold.back_face).toMatchObject({ title: "Tear" });
    expect(gold).not.toHaveProperty("part_color_off");
    // …and the maker's own look off: split, as main kept it.
    const off = ownCardRemixFrame({ ...source, frame_style: { template: "fuse", partColor: false } } as never, ALL);
    expect(off.frame_template).toBe("split");
  });
});

describe("the bar holds ONE line, whatever the card's Fuse line (the #873 check, L1)", () => {
  const fuse = getFrameProfile("fuse");
  const LONG = "Fuse (You may cast one or both halves of this card from your hand, and if you cast both halves this turn, you may copy the second one and choose new targets.)";
  const lines = (l: NonNullable<ReturnType<typeof fuseBarLayout>>) => l.blocks.flatMap((b) => b.lines);
  const words = (l: NonNullable<ReturnType<typeof fuseBarLayout>>) =>
    lines(l)
      .flatMap((line) => line.runs.flat())
      .map((item) => (item.t === "w" ? item.v : ""))
      .join(" ");

  it("a line too long for 56 px steps down the ladder until it fits whole", () => {
    const medium = "Fuse (You may cast one or both halves of this card from your hand, paying both of their costs.)";
    const layout = fuseBarLayout(fuse, LANDSCAPE_ASPECT, medium)!;
    expect(layout.clipped).toBe(false);
    expect(lines(layout)).toHaveLength(1);
    expect(layout.sizePx).toBeLessThan(FUSE_BAR_SIZE_PX);
    expect(layout.sizePx).toBeGreaterThan(42);
    expect(words(layout)).toBe(medium);
  });

  it("past the floor, the line is cut at a word with one \"…\" inside its reminder — never a second line over the rim", () => {
    expect(LONG.length).toBeGreaterThan(150);
    const layout = fuseBarLayout(fuse, LANDSCAPE_ASPECT, LONG)!;
    expect(layout.clipped).toBe(false);
    expect(lines(layout)).toHaveLength(1);
    const text = words(layout);
    expect(text.endsWith("…)")).toBe(true);
    expect(LONG.startsWith(text.slice(0, -2).trim())).toBe(true);
    // The reminder stays italic: every word after "Fuse" is set as one.
    const items = lines(layout).flatMap((line) => line.runs.flat()).filter((item) => item.t === "w");
    expect(items[0]).toMatchObject({ v: "Fuse" });
    expect(items.slice(1).every((item) => item.t === "w" && item.em === "reminder")).toBe(true);
  });
});
