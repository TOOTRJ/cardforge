import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey as pickFrameKey } from "@/lib/cards/frame-color-key";
import { lintCardDesign } from "@/lib/ai/mtg-rules";
import {
  AI_LAYOUT_KINDS,
  LAYOUT_TEMPLATE,
  autofixLayoutFront,
  autofixLayoutParts,
  fillSecondPartOf,
  layoutFitOf,
  layoutFrameBrief,
  layoutFrameFitOf,
  layoutHasSecondPart,
  layoutSkinOf,
  layoutLockedOf,
  layoutPrecheckError,
  lintLayoutDesign,
  mergedSecondPart,
  OMEN_ALSO_REMINDER,
  OMEN_REMINDER,
  omenReminderProblem,
  withOmenReminder,
  normalizeLayoutDesign,
  repairSagaRows,
  sagaReminder,
  sagaRowProblems,
  secondPartDrawsCost,
  secondPartDrawsPt,
  type AiLayoutKind,
  type LayoutDesignCard,
} from "@/lib/ai/layout-design";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";
import { neverDrawnSecondPartUnits } from "@/lib/creator/second-part-fields";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { KIND_DEFS } from "@/lib/creator/card-kinds";
import { sagaEditorRows } from "@/lib/cards/face-content";
import { FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type FrameTemplate } from "@/types/card";
import { LAYOUT_DESIGNS, SAGA, SPLIT } from "./fixtures/layout-designs";
import omenFixture from "../scryfall/fixtures/omen-printings.json";

// ---------------------------------------------------------------------------
// Sagas and the two-part cards in the AI engine (the AI dialog, PR 2) — the
// pure half: the shape the designer is told, the lint, the autofix, the
// plan-time fit (every gate the save runs) and the fill the creator pours
// into its back_face paths.
// ---------------------------------------------------------------------------

const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => COLOURS.map((k) => frameComboKey(t as FrameTemplate, k))));
const card = (kind: AiLayoutKind) => normalizeLayoutDesign(structuredClone(LAYOUT_DESIGNS[kind]) as unknown as LayoutDesignCard, kind);
const faceOf = (design: LayoutDesignCard) => ({ ...design, second_part: design.second_part ?? null });

describe("the kinds and their one frame", () => {
  it("each kind is made on its first layout template — the kind's own, never the double-faced saga front", () => {
    for (const kind of AI_LAYOUT_KINDS) {
      expect(LAYOUT_TEMPLATE[kind]).toBe(KIND_DEFS[kind].layoutTemplates![0]);
    }
    expect(LAYOUT_TEMPLATE.saga).toBe("saga");
  });

  it("a second part is offered only the fields its frame draws (lib/creator/second-part-fields.ts)", () => {
    for (const kind of AI_LAYOUT_KINDS.filter(layoutHasSecondPart)) {
      const never = neverDrawnSecondPartUnits(getFrameProfile(LAYOUT_TEMPLATE[kind]));
      expect(secondPartDrawsPt(kind), kind).toBe(!never.has("pt"));
      // Flavour, artist, loyalty and defense are never drawn on any second part.
      for (const unit of ["flavor", "artist", "loyalty", "defense"] as const) expect(never.has(unit), `${kind} ${unit}`).toBe(true);
    }
    expect(secondPartDrawsPt("flip")).toBe(true);
    expect(secondPartDrawsCost("flip")).toBe(false);
    for (const kind of ["split", "aftermath", "adventure", "prepare", "omen"] as const) expect(secondPartDrawsCost(kind), kind).toBe(true);
    // The Omen spell (TODO 4.27): a cost, never a P/T; the leveler and the
    // prototype have no second part (their structure is their rules text).
    expect(secondPartDrawsPt("omen")).toBe(false);
    expect(AI_LAYOUT_KINDS.filter((kind) => !layoutHasSecondPart(kind))).toEqual(["saga", "leveler", "prototype"]);
  });

  it("the designed second part keeps only the wanted fields the frame draws", () => {
    const second = LAYOUT_DESIGNS.flip.second_part!;
    expect(fillSecondPartOf("flip", second as never, ["card_type", "title", "cost", "rules_text", "stats", "flavor_text"])).toEqual({
      card_type: "creature",
      supertype: "Legendary",
      subtypes: ["Human", "Wizard"],
      title: "Ashen Pyromancer",
      rules_text: second.rules_text,
      power: "3",
      toughness: "3",
    });
    // No P/T on a split half; the title and rules the maker KEEPS are not
    // written.
    const kept = { title: "Kept Name", rules_text: "Kept rules." };
    const half = fillSecondPartOf("split", SPLIT.second_part as never, ["card_type", "cost", "stats"], kept);
    expect(half).toEqual({ card_type: "instant", supertype: null, subtypes: [], cost: "{1}{U}" });
    expect(mergedSecondPart("split", SPLIT.second_part as never, ["card_type"], kept)).toMatchObject({
      title: "Kept Name",
      rules_text: "Kept rules.",
      cost: "{1}{U}",
    });
  });

  it("an unticked field the card holds no value for is written — the fit and the fill read the same card (the #636 check)", () => {
    // Title / Cost unticked on a card that has no second part yet: the AI
    // writes them; nothing is "kept" that isn't there.
    const out = fillSecondPartOf("split", SPLIT.second_part as never, ["card_type"]);
    expect(out).toMatchObject({ title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card." });
    const merged = mergedSecondPart("split", SPLIT.second_part as never, ["card_type"], undefined)!;
    for (const key of ["title", "cost", "rules_text"] as const) expect(merged[key]).toBe(out[key]);
    // A blank kept value is no value.
    expect(fillSecondPartOf("split", SPLIT.second_part as never, ["card_type"], { title: "  " }).title).toBe("Frostbind");
  });
});

describe("the pins a layout fill reads, and what is refused before any model call", () => {
  it("a saga or spell front drops the form's default stats; a creature front keeps them; loyalty / defense never", () => {
    const locked = { card_type: "creature" as const, power: "1", toughness: "1", loyalty: "3", defense: "4", title: "Kept" };
    expect(layoutLockedOf(locked, "saga")).toEqual({ card_type: "creature", title: "Kept" });
    expect(layoutLockedOf(locked, "split")).toEqual({ card_type: "creature", title: "Kept" });
    expect(layoutLockedOf(locked, "adventure")).toEqual({ card_type: "creature", power: "1", toughness: "1", title: "Kept" });
  });

  it("a kept saga text that is no saga's chapters, in its own words", () => {
    const at = (lockedRules: string) => layoutPrecheckError({ kind: "saga", want: ["card_type"], lockedRules, lockedColors: null, verifiedKeys: EVERY });
    expect(at("Draw a card.")).toBe(
      'The rules text you kept can\'t be a saga\'s chapters — A saga needs chapter rows (I, II, III…). Tick Rules text so the AI writes them, or write them as "I — …", "II — …". No credits were used.',
    );
    expect(at("I — Draw a card.\nIII — Scry 2.")).toContain("no gap or repeat");
    expect(at("I — Draw a card.\nII — Scry 2.")).toBeNull();
    // Writing the rules text: nothing to check.
    expect(layoutPrecheckError({ kind: "saga", want: ["card_type", "rules_text"], lockedRules: "Draw a card.", lockedColors: null, verifiedKeys: EVERY })).toBeNull();
  });

  it("a kept colour the frame isn't published in — except a gold split / aftermath, whose first half may take its own", () => {
    const greenSaga = new Set([...EVERY].filter((key) => !key.startsWith("saga/")).concat("saga/g"));
    const at = (kind: AiLayoutKind, colors: string[], keys = greenSaga) =>
      layoutPrecheckError({ kind, want: ["card_type"], lockedRules: "I — A\nII — B", lockedColors: colors as never, verifiedKeys: keys });
    expect(at("saga", ["red"])).toBe("The Saga frame isn't published in red yet. Tick Colors so the AI picks one it is, or pick another kind. No credits were used.");
    expect(at("saga", ["green"])).toBeNull();
    const noGoldSplit = new Set([...EVERY].filter((key) => key !== "split/m"));
    expect(at("split", ["multicolor"], noGoldSplit)).toBeNull();
    // An unknown (empty) verified set refuses nothing.
    expect(at("saga", ["red"], new Set())).toBeNull();
  });
});

describe("what the designer is told", () => {
  it("each kind's brief names its shape; a free colour is held to the frame's colours", () => {
    expect(layoutFrameBrief("saga")).toContain('subtypes include "Saga"');
    expect(layoutFrameBrief("saga")).toContain("chapter numbers I, II, III… in order");
    expect(layoutFrameBrief("adventure")).toContain('subtypes are ["Adventure"]');
    expect(layoutFrameBrief("aftermath")).toContain("Aftermath (Cast this spell only from your graveyard. Then exile it.)");
    expect(layoutFrameBrief("flip")).toContain('cost "" (a flipped side has no mana cost)');
    expect(layoutFrameBrief("prepare")).toContain("This creature enters prepared.");
    // The Omen (TODO 4.27) and the prototype (TODO 4.7): their frames' AI PR.
    expect(layoutFrameBrief("omen")).toContain('subtypes are ["Omen"]');
    expect(layoutFrameBrief("omen")).toContain(OMEN_REMINDER);
    expect(layoutFrameBrief("omen")).toContain("color_identity covers BOTH parts");
    expect(layoutFrameBrief("prototype")).toContain("its FIRST line is the Prototype line, word for word");
    expect(layoutFrameBrief("prototype")).toContain('supertype "Artifact"');
    expect(layoutFrameBrief("prototype", ["w", "u"])).toContain("Its color must be white or blue");
    expect(layoutFrameBrief("prototype")).not.toContain("BOTH parts");
    expect(layoutFrameBrief("split")).toContain("color_identity covers BOTH parts");
    expect(layoutFrameBrief("split", ["r", "u"])).toContain("Each part's color must be red or blue");
    expect(layoutFrameBrief("saga", ["g"])).toContain("Its color must be green");
    expect(layoutFrameBrief("saga", COLOURS)).not.toContain("color must be");
  });

  it("every kind's frame has art direction (one picture: the second part is text)", () => {
    // (The leveler's window is M15's own — no direction of its own, as m15's
    // — and the prototype's the artifact frame's, TODO 4.7.)
    for (const kind of AI_LAYOUT_KINDS.filter((k) => k !== "leveler" && k !== "prototype")) expect(frameArtBrief(LAYOUT_TEMPLATE[kind]), kind).not.toBe("");
    expect(frameArtBrief(LAYOUT_TEMPLATE.leveler)).toBe(frameArtBrief("m15"));
    expect(frameArtBrief(LAYOUT_TEMPLATE.prototype)).toBe(frameArtBrief("m15artifact"));
    expect(frameArtBrief("omen")).toContain("creature itself");
    expect(frameArtBrief("split")).toContain("ONE picture shown in BOTH halves' windows");
    expect(frameArtBrief("adventure")).toContain("creature itself");
  });

  it("a layout's skins (Variations) carry the layout's art direction — the extended-art Prepare dress (TODO 4.27b)", () => {
    for (const kind of AI_LAYOUT_KINDS) {
      const layout = LAYOUT_TEMPLATE[kind];
      for (const skin of TEMPLATE_SKIN_VARIANTS[layout] ?? []) expect(frameArtBrief(skin), `${kind} · ${skin}`).toBe(frameArtBrief(layout));
    }
    expect(TEMPLATE_SKIN_VARIANTS.prepare).toContain("extendedartprepare");
    expect(frameArtBrief("extendedartprepare")).toContain("creature itself");
  });
});

describe("a saga's rows", () => {
  it("are its rules text, with the standard reminder, read back by the creator's editor as the same rows", () => {
    const saga = card("saga");
    expect(saga.saga!.intro).toBe(sagaReminder(3));
    expect(saga.rules_text).toBe(`${sagaReminder(3)}\nI — Draw a card.\nII, III — Create a 2/2 green Bear creature token.`);
    expect(sagaEditorRows(null, saga.rules_text)).toEqual({
      intro: sagaReminder(3),
      chapters: [
        { numerals: [1], text: "Draw a card." },
        { numerals: [2, 3], text: "Create a 2/2 green Bear creature token." },
      ],
    });
    expect(lintCardDesign(saga).errors).toEqual([]);
    expect(lintLayoutDesign(saga, "saga")).toEqual({ errors: [], warnings: [] });
  });

  it("the limits: no rows, a seventh row, a number past VI, a gap or a repeat", () => {
    expect(sagaRowProblems({ chapters: [] })).toEqual(["A saga needs chapter rows (I, II, III…)."]);
    const rows = (nums: number[][]) => ({ chapters: nums.map((numerals) => ({ numerals, text: "x" })) });
    expect(sagaRowProblems(rows([[1], [2], [3], [4], [5], [6], [7]]))).toContain("A saga has at most six chapter rows.");
    expect(sagaRowProblems(rows([[1], [7]]))).toContain("Chapter numbers run from I to VI.");
    expect(sagaRowProblems(rows([[1], [3]]))).toContain("Chapter numbers must run I, II, III… in order, with no gap or repeat.");
    expect(sagaRowProblems(rows([[1, 2], [2]]))).toContain("Chapter numbers must run I, II, III… in order, with no gap or repeat.");
    expect(sagaRowProblems(rows([[1], [2, 3]]))).toEqual([]);
  });

  it("the autofix renumbers in rows of the sizes written, drops empty and seventh rows — never invents one", () => {
    expect(repairSagaRows([{ numerals: [3], text: "C" }, { numerals: [1, 2], text: "A" }, { numerals: [9], text: "  " }])).toEqual([
      { numerals: [1, 2], text: "A" },
      { numerals: [3], text: "C" },
    ]);
    expect(repairSagaRows(Array.from({ length: 8 }, (_, i) => ({ numerals: [i + 1], text: `R${i}` })))).toHaveLength(6);
    const broken = normalizeLayoutDesign(
      { ...structuredClone(SAGA), subtypes: [], supertype: "Enchantment Creature", saga: { intro: null, chapters: [{ numerals: [2], text: "A" }, { numerals: [4], text: "B" }] } } as unknown as LayoutDesignCard,
      "saga",
    );
    expect(lintLayoutDesign(broken, "saga").errors.length).toBeGreaterThan(0);
    const fixed = autofixLayoutParts(autofixLayoutFront(broken, "saga"), "saga");
    expect(fixed.subtypes).toContain("Saga");
    expect(fixed.supertype).toBeNull();
    expect(fixed.saga!.chapters).toEqual([{ numerals: [1], text: "A" }, { numerals: [2], text: "B" }]);
    // The reminder follows the repaired rows (Sacrifice after II).
    expect(fixed.rules_text).toBe(`${sagaReminder(2)}\nI — A\nII — B`);
    expect(lintLayoutDesign(fixed, "saga").errors).toEqual([]);
  });
});

describe("a second part", () => {
  it.each(["adventure", "prepare", "omen", "split", "aftermath", "flip"] as const)("%s: the fixture design is clean", (kind) => {
    const design = card(kind);
    expect(lintLayoutDesign(design, kind)).toEqual({ errors: [], warnings: [] });
  });

  it("the lint: no second part, its name the first's, a type the kind can't take, a cost on a flip side, a P/T where none is drawn, the kind's own words, and the colours of BOTH parts", () => {
    const errors = (kind: AiLayoutKind, over: Record<string, unknown>, cardOver: Record<string, unknown> = {}) =>
      lintLayoutDesign({ ...card(kind), ...cardOver, second_part: { ...card(kind).second_part!, ...over } } as LayoutDesignCard, kind).errors.map((e) => e.message);
    expect(lintLayoutDesign({ ...card("split"), second_part: null }, "split").errors[0]!.message).toBe("A two-part card needs its second_part.");
    expect(errors("split", { title: "Emberlash" })).toContain("The second part needs a name of its own, not the first part's.");
    expect(errors("split", { card_type: "creature" })).toContain("The second part is instant or sorcery, never creature.");
    expect(errors("split", { cost: "" })).toContain("The second part needs a mana cost.");
    expect(errors("flip", { cost: "{R}" })).toContain('A flipped side has no mana cost — use "".');
    expect(errors("flip", { power: null })).toContain("The flipped side is a creature: it needs both power and toughness.");
    expect(errors("adventure", { power: "2", toughness: "2" })).toContain("The second part has no power / toughness on this frame — use null.");
    expect(errors("adventure", { subtypes: [] })).toContain('An adventure spell\'s subtypes are ["Adventure"].');
    expect(errors("aftermath", { rules_text: "Draw two cards." })[0]).toMatch(/^The aftermath half's rules begin with/);
    // The Omen spell (TODO 4.27): "— Omen", never "— Adventure", and print's
    // reminder at its end — either of print's two.
    expect(errors("omen", { subtypes: [] })).toContain('An Omen spell\'s subtypes are ["Omen"] (never "Adventure").');
    expect(errors("omen", { subtypes: ["Omen", "Adventure"] })).toContain('An Omen spell\'s subtypes are ["Omen"] (never "Adventure").');
    expect(errors("omen", { rules_text: "Create a 3/3 green Beast creature token." })).toContain(
      `The Omen spell's rules end with print's reminder "${OMEN_REMINDER}" — or "${OMEN_ALSO_REMINDER}" when its effect already shuffles the library.`,
    );
    expect(errors("omen", { rules_text: "Search your library for a basic land card, put it into your hand, then shuffle. (Also shuffle this card.)" })).toEqual([]);
    expect(errors("omen", { power: "2", toughness: "2" })).toContain("The second part has no power / toughness on this frame — use null.");
    expect(errors("split", {}, { color_identity: ["red"] })[0]).toMatch(/^The second part's mana symbols use U/);
    // The creator's gold (a two-colour card kept as ["multicolor"]) covers any colours.
    expect(errors("split", {}, { color_identity: ["multicolor"] })).toEqual([]);
    expect(layoutFitOf("split", { ...faceOf(card("split")), color_identity: ["multicolor"] }, EVERY)).toMatchObject({ ok: true, partColour: { on: true, first: ["red"], second: ["blue"] } });
    expect(errors("split", {}, { card_type: "creature" })[0]).toMatch(/first part is instant or sorcery/);
  });

  it("the autofix: the kind's words and shape, and the whole card's colours from both parts — never a part invented", () => {
    const broken = {
      ...card("aftermath"),
      color_identity: ["red"],
      second_part: { ...card("aftermath").second_part!, rules_text: "Create two 2/2 green Wolf creature tokens.", power: "1", toughness: "1" },
    } as LayoutDesignCard;
    const fixed = autofixLayoutParts(broken, "aftermath");
    expect(fixed.second_part!.rules_text).toBe("Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCreate two 2/2 green Wolf creature tokens.");
    expect(fixed.second_part!.power).toBeNull();
    expect(fixed.color_identity).toEqual(["green", "red", "multicolor"]);
    expect(lintLayoutDesign(fixed, "aftermath").errors).toEqual([]);
    const adventure = autofixLayoutParts({ ...card("adventure"), second_part: { ...card("adventure").second_part!, subtypes: [], card_type: "creature" } } as LayoutDesignCard, "adventure");
    expect(adventure.second_part).toMatchObject({ card_type: "instant", subtypes: ["Adventure"] });
    // The Omen spell (TODO 4.27): "Omen" its subtype (an "Adventure" taken
    // off), print's reminder after its effect — the effect never rewritten.
    const omen = autofixLayoutParts(
      { ...card("omen"), second_part: { ...card("omen").second_part!, subtypes: ["Adventure"], rules_text: "Create a 3/3 green Beast creature token." } } as LayoutDesignCard,
      "omen",
    );
    expect(omen.second_part).toMatchObject({ subtypes: ["Omen"], rules_text: `Create a 3/3 green Beast creature token. ${OMEN_REMINDER}` });
    expect(lintLayoutDesign(omen, "omen").errors).toEqual([]);
    expect(autofixLayoutParts(card("omen"), "omen").second_part).toEqual(card("omen").second_part);
    const flip = autofixLayoutParts({ ...card("flip"), second_part: { ...card("flip").second_part!, cost: "{2}" } } as LayoutDesignCard, "flip");
    expect(flip.second_part!.cost).toBe("");
    expect(autofixLayoutParts({ ...card("split"), second_part: null }, "split").second_part).toBeNull();
  });
});

describe("the fit — every gate the save runs, at plan time", () => {
  it.each(AI_LAYOUT_KINDS)("%s: the fixture design fits its frame with every colour verified", (kind) => {
    const fit = layoutFitOf(kind, faceOf(card(kind)), EVERY);
    expect(fit).toMatchObject({ ok: true, reason: null });
  });

  it("each part in its own colour: on where both are verified, the split's first half its own colour (M2), the whole card's colour unchanged", () => {
    expect(layoutFitOf("split", faceOf(card("split")), EVERY).partColour).toEqual({ on: true, first: ["red"], second: ["blue"] });
    // Prepare's page: the second part's colour, no first-half colour.
    expect(layoutFitOf("prepare", faceOf(card("prepare")), EVERY).partColour).toEqual({ on: true, second: ["white"] });
    // The adventure's page too; the flip side draws no part colour.
    expect(layoutFitOf("adventure", faceOf(card("adventure")), EVERY).partColour).toEqual({ on: true, second: ["green"] });
    // The Omen's page (TODO 4.27) as the Prepare page; the prototype has no
    // second part and draws no part colour.
    expect(layoutFitOf("omen", faceOf(card("omen")), EVERY).partColour).toEqual({ on: true, second: ["green"] });
    expect(layoutFitOf("prototype", faceOf(card("prototype")), EVERY).partColour).toEqual({});
    expect(layoutFitOf("flip", faceOf(card("flip")), EVERY).partColour).toEqual({});
  });

  it("a part's colour not verified: the look goes OFF and the frame is judged in the whole colour — never a refusal while that is published", () => {
    const noBlue = new Set([...EVERY].filter((key) => key !== "split/u"));
    expect(layoutFitOf("split", faceOf(card("split")), noBlue)).toMatchObject({ ok: true, partColour: { on: false, second: [] } });
    const noBlueNoGold = new Set([...noBlue].filter((key) => key !== "split/m"));
    expect(layoutFitOf("split", faceOf(card("split")), noBlueNoGold)).toMatchObject({ ok: false });
  });

  it("the kind's frame not published in the card's colour, or a saga with no rows: not a fit", () => {
    const noGreenSaga = new Set([...EVERY].filter((key) => key !== "saga/g"));
    expect(layoutFitOf("saga", faceOf(card("saga")), noGreenSaga).ok).toBe(false);
    expect(layoutFitOf("saga", { ...faceOf(card("saga")), rules_text: "Draw a card." }, EVERY)).toMatchObject({ ok: false, reason: expect.stringContaining("chapter rows") });
    expect(layoutFitOf("prepare", { ...faceOf(card("prepare")), card_type: "instant", power: null, toughness: null }, EVERY).ok).toBe(false);
  });

  // TODO 4.27b: a fill used to move a card off the extended-art Prepare
  // dress (a Variations skin of `prepare`) back to `prepare` without a word.
  it("a card on a layout's Variations skin keeps it where the filled card fits there, else the kind's own frame", () => {
    expect(layoutSkinOf("prepare", "extendedartprepare")).toBe("extendedartprepare");
    expect(layoutSkinOf("prepare", "prepare")).toBeNull();
    expect(layoutSkinOf("prepare", "extendedart")).toBeNull();
    expect(layoutSkinOf("adventure", "extendedartprepare")).toBeNull();
    expect(layoutSkinOf("prepare", null)).toBeNull();
    const face = faceOf(card("prepare"));
    const white = pickFrameKey(face.color_identity);
    const dress = new Set([...EVERY, ...COLOURS.map((k) => frameComboKey("extendedartprepare", k))]);
    // On the dress, verified in the card's colour: kept.
    expect(layoutFrameFitOf("prepare", face, dress, "extendedartprepare")).toMatchObject({ ok: true, template: "extendedartprepare", partColour: { on: true, second: ["white"] } });
    // The dress not verified in the colour: the Prepare frame, as before.
    const noWhiteDress = new Set([...dress].filter((key) => key !== frameComboKey("extendedartprepare", white)));
    expect(layoutFrameFitOf("prepare", face, noWhiteDress, "extendedartprepare")).toMatchObject({ ok: true, template: "prepare" });
    // …and short of both, no fit (the Prepare frame's reason).
    const neither = new Set([...noWhiteDress].filter((key) => key !== frameComboKey("prepare", white)));
    expect(layoutFrameFitOf("prepare", face, neither, "extendedartprepare").ok).toBe(false);
    // The dress alone verified: the fill keeps it there.
    const dressOnly = new Set([...dress].filter((key) => key !== frameComboKey("prepare", white)));
    expect(layoutFrameFitOf("prepare", face, dressOnly, "extendedartprepare")).toMatchObject({ ok: true, template: "extendedartprepare" });
    // A card on no skin: exactly layoutFitOf on the kind's frame.
    for (const current of [undefined, null, "prepare", "m15", "extendedart"]) {
      expect(layoutFrameFitOf("prepare", face, dress, current)).toEqual({ ...layoutFitOf("prepare", face, dress), template: "prepare" });
    }
  });
});

// The #878 checks (L4, and the re-check): the Omen autofix added a SECOND
// reminder — after a reminder with something after it, then after a NEAR
// MISS of one the strict reading didn't see.
describe("the Omen spell's reminder — ONE, at the end, never an effect rewritten", () => {
  const THEN = OMEN_REMINDER;
  const ALSO = OMEN_ALSO_REMINDER;
  // Every variant the two checks probed (r878/probe.json omenVariants), and
  // what it becomes.
  const VARIANTS: [string, string][] = [
    // A stray full stop after the reminder: dropped, never a second reminder.
    [`Destroy target creature. ${THEN}.`, `Destroy target creature. ${THEN}`],
    [`Destroy target creature. ${THEN} .`, `Destroy target creature. ${THEN}`],
    // A reminder with something after it: moved to the end, the effect's words as they were.
    [`Destroy target creature (${THEN.slice(1, -1)}) Draw a card.`, `Destroy target creature Draw a card. ${THEN}`],
    [`Draw two cards. ${THEN} Each opponent loses 2 life.`, `Draw two cards. Each opponent loses 2 life. ${THEN}`],
    [`${THEN}\nTarget creature gets +2/+2 until end of turn.`, `Target creature gets +2/+2 until end of turn. ${THEN}`],
    [`Gain 3 life. ${THEN}\n\nScry 1.`, `Gain 3 life.\n\nScry 1. ${THEN}`],
    // Two reminders: one, the first of print's wording, kept as written.
    [`Destroy target creature. ${THEN} ${ALSO}`, `Destroy target creature. ${THEN}`],
    [`Draw a card. ${THEN} ${THEN}`, `Draw a card. ${THEN}`],
    [`Search your library for a basic land card, put it into your hand, then shuffle. ${THEN} ${ALSO}`, `Search your library for a basic land card, put it into your hand, then shuffle. ${THEN}`],
    [`Draw a card. ${ALSO}\n${THEN}`, `Draw a card. ${ALSO}`],
    // NEAR MISSES (the re-check): normalised to print's wording, as the one
    // reminder — never a second one after it.
    ["Destroy target creature. (Then shufle this card into its owner's library.)", `Destroy target creature. ${THEN}`],
    ["Destroy target creature. (Then shuffle this Omen into its owner's library.)", `Destroy target creature. ${THEN}`],
    ["Destroy target creature. (Then shuffle it into its owner's library.)", `Destroy target creature. ${THEN}`],
    ["Destroy target creature. (Shuffle this card into its owner's library.)", `Destroy target creature. ${THEN}`],
    ["Destroy target creature. (Then shuffle this card (and its counters) into its owner's library.)", `Destroy target creature. ${THEN}`],
    ["Exile target card from a graveyard (Then shuffle this card into its owner's library (not yours).)", `Exile target card from a graveyard ${THEN}`],
    ["Destroy target creature. (Also shufle this card.)", `Destroy target creature. ${ALSO}`],
    // …and the reminder written out as the last sentence.
    ["Destroy target creature. Then shuffle this card into its owner's library.", `Destroy target creature. ${THEN}`],
    // None, and the effect shuffles: print's "Also" reminder.
    ["Search your library for a land, put it onto the battlefield, then shuffle.", `Search your library for a land, put it onto the battlefield, then shuffle. ${ALSO}`],
    // None, and it doesn't (a "shuffles" of another library included): print's own.
    ["Destroy target creature.", `Destroy target creature. ${THEN}`],
    ["Destroy target creature (it can't be regenerated).", `Destroy target creature (it can't be regenerated). ${THEN}`],
    ["Target opponent shuffles their hand into their library, then draws that many cards.", `Target opponent shuffles their hand into their library, then draws that many cards. ${THEN}`],
    ["Each player shuffles their graveyard into their library.", `Each player shuffles their graveyard into their library. ${THEN}`],
    ["", THEN],
    ["   ", THEN],
  ];

  it.each(VARIANTS)("%j", (text, fixed) => {
    expect(omenReminderProblem(text)).not.toBeNull();
    expect(withOmenReminder(text)).toBe(fixed);
    expect(omenReminderProblem(fixed)).toBeNull();
    expect(withOmenReminder(fixed)).toBe(fixed);
  });

  it("leaves a text in shape as it is — print's two reminders, a looser wording, a reminder on its own line", () => {
    for (const text of [
      `Destroy target creature. ${THEN}`,
      `Search your library for a land, then shuffle. ${ALSO}`,
      "Destroy target creature. (Then shuffle this card into its owner's library)",
      "Destroy target creature. (then shuffle this card into its owners library)",
      "Destroy target creature.\n(Then shuffle this card into its owner’s library.)",
      `Destroy target creature.\r\n${THEN}\r\n`,
    ]) {
      expect(omenReminderProblem(text), text).toBeNull();
      expect(withOmenReminder(text), text).toBe(text);
    }
  });

  it("where a reminder can't be told from an effect, the text is left AS IT IS and the lint's error stands (the judge retries; the plan refuses it)", () => {
    for (const text of [
      // A parenthetical about shuffling something else.
      "Destroy target creature. (Then shuffle your library.)",
      `Draw a card. (Then shuffle your library.) ${THEN}`,
      // A sentence about shuffling this card that isn't the last.
      `Then shuffle this card into its owner's library. Draw a card.`,
      `Then shuffle this card into its owner's library. Draw a card. ${THEN}`,
    ]) {
      expect(omenReminderProblem(text), text).not.toBeNull();
      expect(withOmenReminder(text), text).toBe(text);
    }
  });

  it("every paper Omen printing's spell passes as it is", () => {
    const printings = Object.values((omenFixture as unknown as { printings: Record<string, { set: string; layout: string; card_faces?: { oracle_text?: string; type_line?: string }[] }> }).printings);
    const spells = printings
      .filter((card) => card.layout === "adventure" && !card.set.startsWith("y"))
      .map((card) => card.card_faces?.[1]?.oracle_text ?? "");
    expect(spells.length).toBeGreaterThan(20);
    for (const text of spells) {
      expect(omenReminderProblem(text), text).toBeNull();
      expect(withOmenReminder(text), text).toBe(text);
    }
  });

  it("over many texts, near misses and look-alikes included: never two reminders; changed only into ONE at the end; idempotent; the effect's words kept in order", () => {
    const pieces = [
      "Destroy target creature.",
      "Draw a card",
      "then shuffle.",
      "Return it to its owner's hand.",
      "Each player shuffles their graveyard into their library.",
      "(it can't be regenerated)",
      "Scry 2.",
      "\n",
      THEN,
      ALSO,
      `${THEN}.`,
      "(Then shuffle this card)",
      "(Then shufle this card into its owner's library.)",
      "(Then shuffle this Omen into its owner's library.)",
      "(Then shuffle it into its owner's library.)",
      "(Shuffle this card into its owner's library.)",
      "(Then shuffle this card (and its counters) into its owner's library.)",
      "(Also shufle this card.)",
      "Then shuffle this card into its owner's library.",
      "(Then shuffle your library.)",
    ];
    let seed = 0x0e3e;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const PAREN = /\((?:[^()]|\([^()]*\))*\)/g;
    const SHUFFLE = /sh[uo]f+[a-z]*/i;
    // Every parenthetical about shuffling, as a person reads one.
    const shuffleParens = (text: string) => (text.match(PAREN) ?? []).filter((p) => SHUFFLE.test(p)).length;
    // The effect: the text with every parenthetical about shuffling and the
    // reminder written out ("…shuffle this card into its owner's library.")
    // taken out.
    const effectWords = (text: string) =>
      text
        .replace(PAREN, (p) => (SHUFFLE.test(p) ? " " : p))
        .replace(/(?:then\s+|also\s+)?sh[uo]f+[a-z]*\s+this\s+(?:card|omen|spell)\b[^.!?\n]*[.!?]?/gi, " ")
        .match(/[a-z0-9]+/gi) ?? [];
    const failures: string[] = [];
    let changed = 0;
    for (let i = 0; i < 6000; i += 1) {
      const text = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => pieces[Math.floor(rand() * pieces.length)]).join(" ");
      const fixed = withOmenReminder(text);
      const at = JSON.stringify(text);
      if (withOmenReminder(fixed) !== fixed) failures.push(`not idempotent: ${at}`);
      if (fixed === text) continue;
      changed += 1;
      if (shuffleParens(fixed) !== 1) failures.push(`reminders: ${at} → ${JSON.stringify(fixed)}`);
      if (omenReminderProblem(fixed) !== null) failures.push(`not ONE at the end: ${JSON.stringify(fixed)}`);
      if (effectWords(fixed).join(" ") !== effectWords(text).join(" ")) failures.push(`words changed: ${at} → ${JSON.stringify(fixed)}`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
    expect(changed).toBeGreaterThan(2000);
  });

  it("the autofix and the lint read the same rule", () => {
    const fixed = autofixLayoutParts(
      { ...card("omen"), second_part: { ...card("omen").second_part!, rules_text: `Destroy target creature. ${THEN}.` } } as LayoutDesignCard,
      "omen",
    );
    expect(fixed.second_part!.rules_text).toBe(`Destroy target creature. ${THEN}`);
    expect(lintLayoutDesign(fixed, "omen").errors).toEqual([]);
  });
});
