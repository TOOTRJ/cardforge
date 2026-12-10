import { describe, expect, it } from "vitest";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import {
  FUSE_HALF_BUDGET,
  FUSE_SHAPE_RULES,
  autofixFuseHalves,
  fuseHalfProblem,
  fuseTextMiss,
  isFuseStructureLine,
  lintFuseDesign,
  mergeFuseFill,
  normalizeFuseHalves,
  repairFuseHalf,
  sameFuseShape,
  splitFuseHalf,
} from "@/lib/ai/fuse-design";
import {
  AI_LAYOUT_SKINS,
  autofixLayoutParts,
  fuseMoveNotice,
  layoutColorKeys,
  layoutDesignTemplate,
  layoutFrameBrief,
  layoutFrameFitOf,
  layoutFitOf,
  layoutShapeRules,
  lintLayoutDesign,
  normalizeLayoutDesign,
  secondHalfSharesPicture,
  type LayoutDesignCard,
  type LayoutFace,
} from "@/lib/ai/layout-design";
import { applyRemixNames } from "@/lib/ai/remix-names";
import { aiFrameOptions, aiKindOffReason } from "@/lib/ai/frame-choices";
import { layoutPrecheckError } from "@/lib/ai/layout-design";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse, its AI PR (owner Q10–Q16 "as recommended", 2026-12-09;
// design-backup/layout-ai/fuse-mutate-class-case.md §2) — the pure half:
//   • the designer told print's shape only when the Fuse frame is picked
//     (Q10 (a)) — split's brief byte for byte otherwise;
//   • each half's text ends with Oracle's Fuse line (Q11 (a)): respelt and
//     moved by the normalize, appended by the autofix, never an effect's
//     word changed; two card types a warning (Q13 (b));
//   • the fit on the dress: part by part, a half the AI wrote in print's
//     shape, the bar never empty — short of it, split, the maker told
//     (Q12 (a));
//   • the fill keeps a half's Fuse line, the remix's renaming never touches
//     one.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t as FrameTemplate, k))));
const withFuse = (colours: readonly string[]) =>
  new Set([...[...EVERY].filter((key) => !key.startsWith("fuse/")), ...colours.map((k) => frameComboKey("fuse", k))]);

const WEAR = `Destroy target artifact.\n${FUSE_LINE_TEXT}`;
const TEAR = `Destroy target enchantment.\n${FUSE_LINE_TEXT}`;

const design = (over: Partial<LayoutDesignCard> = {}): LayoutDesignCard => ({
  title: "Kindle",
  cost: "{1}{R}",
  card_type: "instant",
  supertype: null,
  subtypes: [],
  color_identity: ["red", "white"],
  rules_text: `Kindle deals 3 damage to any target.\n${FUSE_LINE_TEXT}`,
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  second_part: {
    title: "Quench",
    cost: "{W}",
    card_type: "instant",
    supertype: null,
    subtypes: [],
    rules_text: `You gain 4 life.\n${FUSE_LINE_TEXT}`,
    power: null,
    toughness: null,
  },
  ...over,
});

const face = (card: LayoutDesignCard, over: Partial<LayoutFace> = {}): LayoutFace => ({
  card_type: card.card_type,
  supertype: card.supertype,
  subtypes: card.subtypes,
  title: card.title,
  cost: card.cost,
  rules_text: card.rules_text,
  color_identity: card.color_identity,
  power: card.power,
  toughness: card.toughness,
  second_part: card.second_part,
  ...over,
});

describe("a half's text: its effect and its Fuse line", () => {
  it("is taken apart wherever the line is written — its own paragraph, after a sentence, before one", () => {
    expect(splitFuseHalf(WEAR)).toEqual({ effect: "Destroy target artifact.", fuseLines: [FUSE_LINE_TEXT] });
    expect(splitFuseHalf(`Destroy target artifact. ${FUSE_LINE_TEXT}`)).toEqual({ effect: "Destroy target artifact.", fuseLines: [FUSE_LINE_TEXT] });
    expect(splitFuseHalf(`${FUSE_LINE_TEXT} Destroy target artifact.`)).toEqual({ effect: "Destroy target artifact.", fuseLines: [FUSE_LINE_TEXT] });
    expect(splitFuseHalf("Draw a card. Fuse.")).toEqual({ effect: "Draw a card.", fuseLines: ["Fuse."] });
    // "fuse" inside a sentence is no line.
    expect(splitFuseHalf("Fuse target creatures together, then fuse.")).toEqual({ effect: "Fuse target creatures together, then fuse.", fuseLines: [] });
  });

  it("is repaired into print's shape — respelt, moved last, once; an effect's word never changed", () => {
    expect(repairFuseHalf(`Fuse.\nDestroy target artifact.`)).toBe(WEAR);
    expect(repairFuseHalf(`Destroy target artifact.\nFuse (Cast both.)`)).toBe(WEAR);
    expect(repairFuseHalf(`Destroy target artifact. Fuse (You may cast both halves.)`)).toBe(WEAR);
    expect(repairFuseHalf(`Fuse\nDestroy target artifact.\n\nFuse`)).toBe(WEAR);
    // Already in shape: the very same string.
    expect(repairFuseHalf(WEAR)).toBe(WEAR);
    // None: as it is, unless the autofix asks for one.
    expect(repairFuseHalf("Destroy target artifact.")).toBe("Destroy target artifact.");
    expect(repairFuseHalf("Destroy target artifact.", { add: true })).toBe(WEAR);
  });

  it("is in print's shape only with ONE Fuse line, last, and an effect above it", () => {
    expect(fuseHalfProblem(WEAR)).toBeNull();
    expect(fuseHalfProblem("Destroy target artifact.")).toBe("none");
    expect(fuseHalfProblem(`${FUSE_LINE_TEXT}\nDestroy target artifact.`)).toBe("not-last");
    expect(fuseHalfProblem(`${WEAR}\nFuse`)).toBe("not-last");
    expect(fuseHalfProblem(FUSE_LINE_TEXT)).toBe("no-effect");
  });
});

describe("what the designer is told (owner Q10 (a), Q11 (a))", () => {
  it("the Fuse frame picked: print's shape in place of split's, each half's colour where the colour is pinned", () => {
    const brief = layoutFrameBrief("split", undefined, ["r", "w"], "fuse");
    expect(brief).toContain('"Fuse", the modern frame (2015 on).');
    expect(brief).toContain(FUSE_SHAPE_RULES);
    expect(brief).not.toContain(layoutShapeRules("split"));
    expect(brief).toContain(`word for word: "${FUSE_LINE_TEXT}"`);
    expect(brief).toContain("the SAME card_type as the first");
    expect(brief).toContain("Each half's own color (its mana cost's) must be red or white — the Fuse frame is published in no other.");
    expect(brief).toContain("color_identity covers BOTH parts' mana symbols (the whole card).");
    // A free colour: each part held to the dress's colours.
    expect(layoutFrameBrief("split", ["r", "w"], ["r", "w"], "fuse")).toContain("Each part's color must be red or white — the frame is published in no other.");
  });

  it("split picked: split's brief byte for byte, the dress's colours never read", () => {
    expect(layoutFrameBrief("split", undefined, ["r", "w"])).toBe(layoutFrameBrief("split", undefined, ["r", "w"], "split"));
    expect(layoutFrameBrief("split", undefined, ["r"])).not.toMatch(/Fuse/);
    expect(layoutFrameBrief("split", ["r"], ["r"])).not.toMatch(/Fuse/);
  });

  it("the frame designed for: the Fuse pick, or the dress the card wears with no frame picked — the Split pick is the maker's", () => {
    expect(AI_LAYOUT_SKINS).toEqual({ split: ["fuse"] });
    expect(layoutDesignTemplate("split", "fuse", undefined)).toBe("fuse");
    expect(layoutDesignTemplate("split", "random", "fuse")).toBe("fuse");
    expect(layoutDesignTemplate("split", undefined, "fuse")).toBe("fuse");
    expect(layoutDesignTemplate("split", "split", "fuse")).toBe("split");
    expect(layoutDesignTemplate("split", "random", undefined)).toBe("split");
    // No other kind has a taught skin: the extended-art Prepare dress is kept
    // by the fit, never designed for.
    expect(layoutDesignTemplate("prepare", "extendedartprepare", "extendedartprepare")).toBe("prepare");
    expect(layoutDesignTemplate("aftermath", "random", "mh2sketchaftermath")).toBe("aftermath");
  });

  it("the dialog's Frame row: \"Split | Fuse\" — a card KEPT gold may pick the dress without its gold master (judged part by part), never a colour it lacks", () => {
    const options = (key: Parameters<typeof aiFrameOptions>[2]) =>
      aiFrameOptions("split", withFuse(["r", "w"]), key).map((o) => [o.template, o.offReason]);
    expect(options(null)).toEqual([["split", null], ["fuse", null]]);
    expect(options("m")).toEqual([["split", null], ["fuse", null]]);
    expect(options("r")).toEqual([["split", null], ["fuse", null]]);
    expect(options("u")).toEqual([["split", null], ["fuse", "Not published in blue yet"]]);
    // (…as split is, kept gold, with its own gold master unticked — the
    // server's precheck reads it the same way, layoutPrecheckError.)
    const noSplitGold = new Set([...withFuse(["r", "w"])].filter((key) => key !== "split/m"));
    expect(aiFrameOptions("split", noSplitGold, "m").find((o) => o.template === "split")?.offReason).toBeNull();
    // A frame with no seam keeps its rule: a kept gold card on a one-faced
    // frame not published in gold is off.
    const noM15Gold = new Set([...EVERY].filter((key) => key !== "m15/m"));
    expect(aiFrameOptions("creature", noM15Gold, "m").find((o) => o.template === "m15")?.offReason).toBe("Not published in multicolor yet");
  });

  it("the dialog offers the Fuse frame only where Split is published too — its misses land there (the #899 check, F3)", () => {
    // The dress in red and blue, split in red and white only: Fuse in red.
    const keys = new Set([
      ...[...EVERY].filter((key) => !key.startsWith("fuse/") && !key.startsWith("split/")),
      "split/r",
      "split/w",
      "fuse/r",
      "fuse/u",
    ]);
    const fuse = (key: Parameters<typeof aiFrameOptions>[2]) => aiFrameOptions("split", keys, key).find((o) => o.template === "fuse");
    expect(fuse(null)?.colorKeys).toEqual(["r"]);
    expect(fuse("u")?.offReason).toBe("Not published in blue yet");
    expect(fuse("r")?.offReason).toBeNull();
    // The dress alone: no Split chip, no Fuse pick.
    const dressOnly = new Set([...[...EVERY].filter((key) => !key.startsWith("fuse/") && !key.startsWith("split/")), "fuse/r", "fuse/w"]);
    expect(aiKindOffReason("split", dressOnly)).toBe("No frame published yet");
    expect(aiFrameOptions("split", dressOnly, null)).toEqual([]);
    expect(aiKindOffReason("split", keys)).toBeNull();
  });

  it("the plan's precheck reads the design's frames: a kept colour the dress OR split is published in passes; one neither has is refused before any model call (F3)", () => {
    const keys = new Set([...[...EVERY].filter((key) => !key.startsWith("fuse/") && !key.startsWith("split/")), "split/r", "split/w", "fuse/r", "fuse/u"]);
    const precheck = (template: FrameTemplate, colour: string) =>
      layoutPrecheckError({ kind: "split", want: ["card_type", "rules_text"], lockedRules: undefined, lockedColors: [colour as never], verifiedKeys: keys, template });
    expect(precheck("fuse", "blue")).toBeNull();
    expect(precheck("fuse", "white")).toBeNull();
    expect(precheck("fuse", "green")).toBe("Neither the Fuse frame nor the Split frame is published in green yet. Tick Colors so the AI picks one they are. No credits were used.");
    // Split's own precheck is what it was.
    expect(precheck("split", "blue")).toBe("The Split frame isn't published in blue yet. Tick Colors so the AI picks one it is, or pick another kind. No credits were used.");
    expect(layoutPrecheckError({ kind: "split", want: ["card_type"], lockedRules: undefined, lockedColors: [], verifiedKeys: keys })).toBeNull();
  });

  it("…and a fuse design's KEPT rules text that gives the bar no words is refused before any model call (F4)", () => {
    const precheck = (lockedRules: string, lockedSecondRules: string) =>
      layoutPrecheckError({ kind: "split", want: ["card_type", "title", "art"], lockedRules, lockedColors: [], verifiedKeys: EVERY, template: "fuse", lockedSecondRules });
    expect(precheck("Draw a card.", "Gain 3 life.")).toBe(
      "The rules text you kept has no Fuse line for the Fuse frame's bar. Tick Rules text so the AI writes each half's, or add Fuse on the Text step, or pick the Split frame. No credits were used.",
    );
    expect(precheck(WEAR, "Gain 3 life.")).toBeNull();
    expect(precheck("Draw a card.", TEAR)).toBeNull();
    // (Split's precheck never reads a Fuse line.)
    expect(layoutPrecheckError({ kind: "split", want: ["card_type"], lockedRules: "Draw.", lockedColors: [], verifiedKeys: EVERY })).toBeNull();
  });

  it("the colours the dress is published in are the Fuse frame's own", () => {
    expect(layoutColorKeys("split", withFuse(["r", "w"]), "fuse")).toEqual(["w", "r"]);
    expect(layoutColorKeys("split", withFuse(["r", "w"]))).toEqual(KEYS);
  });
});

describe("the lint and the repair (the Fuse frame's design only)", () => {
  it("a design in print's shape: no error, no warning", () => {
    expect(lintFuseDesign(design())).toEqual({ errors: [], warnings: [] });
    expect(lintLayoutDesign(design(), "split", { fuse: true })).toEqual({ errors: [], warnings: [] });
  });

  it("ERRORS: a half with no Fuse line, or nothing but it", () => {
    const none = design({ rules_text: "Kindle deals 3 damage to any target." });
    expect(lintFuseDesign(none).errors.map((e) => e.message)).toEqual([expect.stringContaining("The first part's rules_text must end with ONE line")]);
    const empty = design({ second_part: { ...design().second_part!, rules_text: FUSE_LINE_TEXT } });
    expect(lintFuseDesign(empty).errors.map((e) => e.message)).toEqual(["second_part's rules_text needs its own effect above its Fuse line."]);
  });

  it("WARNINGS: two card types (owner Q13 (b) — legal, never printed), a long effect, the line written another way", () => {
    const mixed = design({ second_part: { ...design().second_part!, card_type: "sorcery" } });
    expect(lintFuseDesign(mixed).errors).toEqual([]);
    expect(lintFuseDesign(mixed).warnings.map((w) => w.message)).toEqual([expect.stringContaining("same card type")]);
    const long = design({ rules_text: `${"Kindle deals 3 damage to any target and more. ".repeat(3).trim()}\n${FUSE_LINE_TEXT}` });
    expect(long.rules_text.length - FUSE_LINE_TEXT.length - 1).toBeGreaterThan(FUSE_HALF_BUDGET);
    expect(lintFuseDesign(long).warnings.map((w) => w.field)).toEqual(["balance"]);
    expect(lintFuseDesign(design({ rules_text: "Kindle deals 3 damage to any target.\nFuse" })).warnings.map((w) => w.message)).toEqual([
      expect.stringContaining("Fuse line is print's"),
    ]);
  });

  it("split's own lint is what it was without the Fuse frame", () => {
    const none = design({ rules_text: "Kindle deals 3 damage to any target." });
    expect(lintLayoutDesign(none, "split")).toEqual({ errors: [], warnings: [] });
  });

  it("the normalize respells and moves, never adds; the autofix appends print's line", () => {
    const card = design({ rules_text: "Fuse\nKindle deals 3 damage to any target.", second_part: { ...design().second_part!, rules_text: "You gain 4 life." } });
    const normal = normalizeLayoutDesign(card, "split", { fuse: true });
    expect(normal.rules_text).toBe(`Kindle deals 3 damage to any target.\n${FUSE_LINE_TEXT}`);
    expect(normal.second_part!.rules_text).toBe("You gain 4 life.");
    expect(normalizeFuseHalves(normal)).toBe(normal);
    const fixed = autofixLayoutParts(normal, "split", null, { fuse: true });
    expect(fixed.second_part!.rules_text).toBe(`You gain 4 life.\n${FUSE_LINE_TEXT}`);
    expect(autofixFuseHalves(fixed)).toBe(fixed);
    // A type is never changed (two types are no error).
    const mixed = design({ second_part: { ...design().second_part!, card_type: "sorcery" } });
    expect(autofixLayoutParts(mixed, "split", null, { fuse: true }).second_part!.card_type).toBe("sorcery");
    // …and split without the Fuse frame: no line added.
    expect(autofixLayoutParts(card, "split").rules_text).toBe(card.rules_text);
    expect(normalizeLayoutDesign(card, "split")).toBe(card);
  });
});

describe("the fit — the Fuse frame judged part by part, a half the AI wrote in print's shape (owner Q11 / Q12 (a))", () => {
  it("both halves' colours verified on the dress: on it, each half in its own colour", () => {
    const fit = layoutFrameFitOf("split", face(design()), withFuse(["r", "w"]), "fuse");
    expect(fit).toMatchObject({ ok: true, template: "fuse", partColour: { on: true, first: ["red"], second: ["white"] } });
    expect(fit.skinMiss).toBeUndefined();
  });

  it("a half's colour not verified there — even with the gold master: split, the look judged there, the missing colour named — a COLOUR miss (Q12 (a))", () => {
    const fit = layoutFrameFitOf("split", face(design()), withFuse(["r", "m"]), "fuse");
    expect(fit).toMatchObject({ ok: true, template: "split", skinMiss: { reason: "The Fuse frame isn't published in white yet", text: false } });
    expect(fit.partColour.on).toBe(true);
  });

  it("a half the AI wrote without its Fuse line: a TEXT miss (the plan redesigns, then refuses — never split: the #899 check, F4)", () => {
    const card = design({ second_part: { ...design().second_part!, rules_text: "You gain 4 life." } });
    const fit = layoutFrameFitOf("split", face(card), EVERY, "fuse");
    expect(fit).toMatchObject({ ok: true, template: "split", skinMiss: { reason: "Its right half's rules text doesn't end with the Fuse line", text: true } });
    expect(layoutFitOf("split", face(card), EVERY, "fuse").fuseText).toBe(true);
  });

  it("a half the MAKER kept is theirs (the creator's Add Fuse: the first half alone) — the bar must still have words", () => {
    const kept = design({ second_part: { ...design().second_part!, rules_text: "You gain 4 life." } });
    expect(layoutFrameFitOf("split", face(kept, { second_part_rules_kept: true }), EVERY, "fuse").template).toBe("fuse");
    const none = design({ rules_text: "Kindle deals 3 damage to any target.", second_part: { ...design().second_part!, rules_text: "You gain 4 life." } });
    const fit = layoutFrameFitOf("split", face(none, { rules_kept: true, second_part_rules_kept: true }), EVERY, "fuse");
    expect(fit).toMatchObject({ template: "split", skinMiss: { reason: "Its rules text has no Fuse line for the bar", text: true } });
  });

  it("one colour, both halves: on the dress in that colour", () => {
    const red = design({ color_identity: ["red"], second_part: { ...design().second_part!, cost: "{R}", rules_text: `Kindle deals 1 damage to each creature.\n${FUSE_LINE_TEXT}` } });
    expect(layoutFrameFitOf("split", face(red), withFuse(["r"]), "fuse")).toMatchObject({ ok: true, template: "fuse" });
  });

  it("the maker is told why, and where, with the Fuse line in each box where both halves hold one", () => {
    expect(fuseMoveNotice({ reason: "The Fuse frame isn't published in white yet" }, "split", { front: WEAR, back: TEAR })).toBe(
      "The Fuse frame isn't published in white yet, so it's on Split, its Fuse line printed in each half's box.",
    );
    expect(fuseMoveNotice({ reason: "Its rules text has no Fuse line for the bar" }, "split", { front: "Draw.", back: "Draw." })).toBe(
      "Its rules text has no Fuse line for the bar, so it's on Split.",
    );
  });

  it("no other skin's fit is touched: the extended-art Prepare dress short of its colour says nothing", () => {
    const fit = layoutFrameFitOf("split", face(design()), EVERY);
    expect(fit.template).toBe("split");
    expect(fit.skinMiss).toBeUndefined();
  });

  it("the dress shows the card's one picture in both windows, as split does — read from the profile: every seam frame with a second window (the #899 check, F6)", () => {
    expect(secondHalfSharesPicture("fuse")).toBe(true);
    expect(secondHalfSharesPicture("split")).toBe(true);
    expect(secondHalfSharesPicture("aftermath")).toBe(true);
    expect(secondHalfSharesPicture("mh2sketchaftermath")).toBe(true);
    // (The Room's seam has one window; a page kind none of its own.)
    for (const template of ["room", "adventure", "prepare", "flip", "m15", undefined] as const) expect(secondHalfSharesPicture(template), String(template)).toBe(false);
  });

  it("fuseTextMiss reads each half by who wrote it", () => {
    expect(fuseTextMiss({ front: WEAR, back: TEAR, frontKept: false, backKept: false })).toBeNull();
    expect(fuseTextMiss({ front: "Draw.", back: TEAR, frontKept: true, backKept: false })).toBeNull();
    expect(fuseTextMiss({ front: "Draw.", back: TEAR, frontKept: false, backKept: false })).toEqual({ reason: "Its left half's rules text doesn't end with the Fuse line" });
  });
});

describe("the per-field fill on the dress keeps a half's Fuse line (`fuse_text`)", () => {
  it("the card's own line as typed, the fill's effect above it — the fill's own line dropped", () => {
    expect(mergeFuseFill("Old effect.\nFuse (Cast both.)", `New effect.\n${FUSE_LINE_TEXT}`)).toBe("New effect.\nFuse (Cast both.)");
    expect(mergeFuseFill(`${FUSE_LINE_TEXT}\nOld effect.`, "New effect.")).toBe(`New effect.\n${FUSE_LINE_TEXT}`);
    expect(mergeFuseFill("Old.\r\nFuse", "New effect. Fuse")).toBe("New effect.\r\nFuse");
  });

  it("a half with none ends with print's line — the bar never empties", () => {
    expect(mergeFuseFill("Old effect.", "New effect.")).toBe(`New effect.\n${FUSE_LINE_TEXT}`);
    expect(mergeFuseFill("", "New effect.")).toBe(`New effect.\n${FUSE_LINE_TEXT}`);
  });
});

describe("the remix's renamed halves (owner Q14 (a))", () => {
  it("a Fuse line holds no name: never renamed, on either half", () => {
    expect(isFuseStructureLine(FUSE_LINE_TEXT)).toBe(true);
    expect(isFuseStructureLine("Fuse")).toBe(true);
    expect(isFuseStructureLine("Fuse deals 2 damage.")).toBe(false);
    const source = { title: "Fuse", supertype: null, rules_text: `Fuse deals 2 damage to any target.\n${FUSE_LINE_TEXT}`, back_face: { title: "Burn", card_type: "instant" as const, rules_text: `Burn deals 1 damage.\nFuse` } as never };
    const plain = applyRemixNames(source, { title: "Spark", second_title: "Scorch" });
    const kept = applyRemixNames(source, { title: "Spark", second_title: "Scorch" }, { keepLine: isFuseStructureLine, keepBackLine: isFuseStructureLine });
    expect(plain.ok && plain.rules_text).toBe(`Spark deals 2 damage to any target.\nSpark (You may cast one or both halves of this card from your hand.)`);
    expect(kept.ok && kept.rules_text).toBe(`Spark deals 2 damage to any target.\n${FUSE_LINE_TEXT}`);
    expect(kept.ok && (kept.back_face as { rules_text: string }).rules_text).toBe("Scorch deals 1 damage.\nFuse");
    // The guard: the renamed halves keep their Fuse lines byte for byte.
    const before = { front: source.rules_text, back: `Burn deals 1 damage.\nFuse` };
    expect(sameFuseShape(before, { front: kept.ok ? kept.rules_text : "", back: kept.ok ? (kept.back_face as { rules_text: string }).rules_text : "" })).toBe(true);
    expect(sameFuseShape(before, { front: plain.ok ? plain.rules_text : "", back: "Scorch deals 1 damage.\nFuse" })).toBe(false);
  });

  it("a source whose bar has no words has nothing to keep on the dress", () => {
    expect(sameFuseShape({ front: "Draw.", back: "Draw." }, { front: "Draw.", back: "Draw." })).toBe(false);
  });

  it("…and without `keepBackLine` the second half renames as it always did", () => {
    const source = { title: "Turn", supertype: null, rules_text: "Turn it.", back_face: { title: "Fuse", card_type: "instant" as const, rules_text: "Fuse it." } as never };
    const named = applyRemixNames(source, { title: "Twist", second_title: "Melt" });
    expect(named.ok && (named.back_face as { rules_text: string }).rules_text).toBe("Melt it.");
  });
});

