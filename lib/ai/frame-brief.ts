// ---------------------------------------------------------------------------
// Frame-first design (the AI dialog redesign, PR 1). When the maker picks a
// frame, the card is designed FOR it: the designer reads a brief of the
// frame's era wording and its limits — what its type words, subtypes, text
// and rows must be for the frame to dress the card. The fit is read through
// resolveGeneratedFrame with no random fallback (`frameFitOf`). Owner
// 2026-10-28, "redo, then keep and tell": a design that lands anywhere but
// EXACTLY the frame picked is redone once with a stronger brief
// (`frameRedoNote`); still elsewhere, it is kept on the frame the creator's
// own rules give it and the maker is told why (`frameMoveNotice`); one no
// frame can dress is refused. All at plan time, before any credit is
// reserved.
//
// Every rule here is READ from the creator's own gates (lib/creator/
// card-kinds.ts, lib/cards/token-height.ts, the frame profile), never kept
// by hand, so the brief can't drift from what resolveGeneratedFrame checks.
// Pure: no I/O.
// ---------------------------------------------------------------------------

import { colorWord, pickFrameColorKey } from "@/components/cards/frame-layer";
import {
  FRAME_COLOR_KEYS,
  SUBTYPE_DRESS_WORDS,
  borrowedTypeWord,
  enchantmentFrameFor,
  hasRowDress,
  isEnchantmentDress,
  isRowDress,
  isSnowDress,
  kindFromCard,
  snowFrameFor,
  subtypeDressOf,
  subtypeFrameFor,
  subtypesSay,
  templateIsBasicOnly,
  TALL_WALKER_MIN_ROWS,
  walkerRowsFrameFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { isStationFrame } from "@/lib/cards/station-frame";
import { CLASS_CASE_WORDS, classFrameSections } from "@/lib/cards/class-frame";
import { caseSectionsMissing, caseTextFits, classTextFits } from "@/lib/cards/class-case";
import { classLookAvailable, classLookColourFits } from "@/lib/creator/class-frame-auto";
import { classCaseShapeRules, classCaseTextProblems } from "@/lib/ai/class-case-design";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { MUTATE_COLORLESS_RULE, MUTATE_SHAPE_RULES, mutateMoveReason } from "@/lib/ai/mutate-design";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { tokenHeightOf } from "@/lib/cards/token-height";
import { FRAME_ERA_LABELS, FRAME_TEMPLATE_LABELS, type CardType, type FrameEra, type FrameTemplate } from "@/types/card";

/** The era's design sensibility. The templating stays modern Oracle wording
 *  everywhere (the design system prompt's rule; the creator prints it). */
const ERA_WORDING: Record<FrameEra, string> = {
  classic:
    "It is a card of the first printings (1993): one simple, iconic effect in short plain rules text, no keyword soup — still in modern Oracle wording.",
  retro:
    "It is an old-border card (1997–2003): the straightforward mechanics of that era — still in modern Oracle wording.",
  modern:
    "It is a card of the 2003–2014 frame: the mechanics of that era — still in modern Oracle wording.",
  future:
    "It is a futureshifted card in Future Sight's frame (2007): a glimpse of a possible future mechanic — still in modern Oracle wording.",
  m15: "It is a modern card (2015 on).",
  showcase: "It is a modern card in a showcase treatment: the same card, a special look.",
};

/** About how much rules text the frame's box holds at a readable size. */
function rulesBudget(template: FrameTemplate): number {
  const token = tokenHeightOf(template);
  if (token) return token.height === "textless" ? 0 : token.height === "regular" ? 110 : 330;
  if (getFrameProfile(template).textless || templateIsBasicOnly(template)) return 0;
  const era = eraForTemplate(template);
  return era === "m15" || era === "showcase" ? 300 : 200;
}

/** What the brief knows of the frames that could take the card off the
 *  frame picked: the verified combos and the colour keys the design may
 *  have (the card's own when it is pinned; the frame's published ones when
 *  it is free). A word whose dress is published in none of them moves
 *  nothing, and the designer is not told to avoid it. */
export type FrameBriefPublished = { verifiedKeys: ReadonlySet<string>; colorKeys: readonly string[] };

/**
 * The frame brief the designer reads (one paragraph), for a card of
 * `cardType` on `template`. `colorKeys` are the colours the frame is
 * published in when the card's colour is FREE (the design is held to them);
 * omit it when the colour is pinned. `published`: see FrameBriefPublished —
 * without it a word that WOULD move the card onto a dress somewhere is
 * avoided wherever it is.
 */
export function frameBrief(
  template: FrameTemplate,
  cardType: CardType,
  colorKeys?: readonly string[],
  published?: FrameBriefPublished,
): string {
  const kind = kindFromCard(cardType, undefined);
  // True when `dress` could really take the card off the frame picked:
  // published in a colour the design may have (resolveGeneratedFrame moves
  // a card only onto a dress published in its colour).
  const movesTo = (dress: FrameTemplate) =>
    !published || published.colorKeys.some((key) => isFrameComboAvailable(dress, key, published.verifiedKeys));
  const parts: string[] = [
    `FRAME (the maker picked it — design the card FOR it): "${FRAME_TEMPLATE_LABELS[template]}", ${FRAME_ERA_LABELS[eraForTemplate(template)]}.`,
    ERA_WORDING[eraForTemplate(template)],
  ];

  // Type words a frame dresses (the artifact frame a creature borrows, Nyx).
  const borrowed = borrowedTypeWord(kind, template);
  if (borrowed) parts.push(`Its supertype must include the word "${borrowed}".`);
  else if (isEnchantmentDress(template) && kind !== "enchantment") {
    parts.push(`Its supertype must include the word "Enchantment".`);
  }
  // …and the word a base frame must NOT say, where saying it would move the
  // card onto a dress (an Enchantment Creature on Standard → Nyx) — a dress
  // published in a colour the design may have.
  const nyx = enchantmentFrameFor(kind, template, { cardType, supertype: "Enchantment" });
  if (!isEnchantmentDress(template) && kind !== "enchantment" && nyx !== template && movesTo(nyx)) {
    parts.push(`Its supertype must NOT include "Enchantment".`);
  }
  // …and "Snow" on a frame a snow word would move off (owner 2026-12-01: a
  // Snow creature on Standard → the snow frame), the same way. A snow dress
  // picked asks for nothing: it dresses any card of its kinds, and nothing
  // moves a card off it.
  const snow = snowFrameFor(kind, template, { cardType, supertype: "Snow" });
  if (snow !== template && movesTo(snow)) {
    parts.push(`Its supertype must NOT include "Snow".`);
  }

  // Subtype dresses (Vehicle, Spacecraft, Planet) and their bases.
  const dressWord = subtypeDressOf(template);
  if (dressWord) {
    parts.push(`Its subtypes must include "${dressWord}".`);
    if (dressWord === "Vehicle") parts.push("It prints a power and toughness and has Crew N.");
  }
  // (The Class and Case words — TODO 4.5e PR 4, owner Q3 (a), the rule
  // every subtype dress follows — only where saying one would REALLY move
  // the card: a kind the dress dresses (the Enchantment kind), its frame or
  // its textured look published in a colour the design may have, print's
  // colours (classCaseWordMoves). The #858 check: "must NOT include Class or
  // Case" on every card type of M15 and Nyx, published nowhere, was noise.)
  const forbidden = SUBTYPE_DRESS_WORDS.filter((word) => {
    if (word === dressWord) return false;
    const dress = subtypeFrameFor(template, [word]);
    if (dress === template) return false;
    return !CLASS_CASE_WORDS.includes(word) || classCaseWordMoves(kind, dress, published);
  });
  if (forbidden.length > 0) parts.push(`Its subtypes must NOT include ${forbidden.map((word) => `"${word}"`).join(" or ")}.`);
  // A Class / Case frame (TODO 4.5e PR 4): print's grammar, told here alone
  // (lib/ai/class-case-design.ts).
  const classSections = classFrameSections(template);
  if (classSections) parts.push(classCaseShapeRules(classSections));
  // The mutate frame (TODO 4.7's mutate, its AI PR — owner Q8 (a)): the
  // Mutate line first, told here alone (lib/ai/mutate-design.ts). Every
  // other creature frame's brief is what it was (M15 picked = M15).
  const mutate = isMutateFrame(template);
  if (mutate) parts.push(MUTATE_SHAPE_RULES);
  // …and where the design may be colourless, that it is then an Artifact
  // Creature: the frame's `c` is the artifact frame (owner 2026-12-09,
  // COLORLESS_ARTIFACT_FRAMES).
  if (mutate && (published?.colorKeys ?? colorKeys ?? ["c"]).includes("c")) parts.push(MUTATE_COLORLESS_RULE);
  if (isStationFrame(template)) {
    parts.push(
      "Follow the Station rules: the Station line as the last line of the top text, then one to three tier lines (\"N+ | text\", rising numbers), the power and toughness printed on a tier.",
    );
  }

  // Tokens: the Artifact word and the height its text picks.
  const token = tokenHeightOf(template);
  if (token) {
    parts.push(
      token.artifact
        ? `Its supertype must include "Artifact".`
        : `Its supertype must NOT include "Artifact".`,
    );
    if (token.nyx) parts.push(`Its supertype must include "Enchantment".`);
    parts.push(
      token.height === "textless"
        ? "This frame has NO text box: rules_text must be empty and flavor_text null."
        : token.height === "regular"
          ? "Its text box is short: one or two short abilities (about 110 characters in all), little or no flavor text."
          : "Its text box is tall: three or more abilities or a long ability (about 160–330 characters).",
    );
  } else if (getFrameProfile(template).textless) {
    parts.push("This frame prints NO rules or flavor text: rules_text must be empty and flavor_text null.");
  }

  // Basic lands only (the full-art basics).
  if (templateIsBasicOnly(template)) {
    parts.push(
      'It is ONE basic land: supertype "Basic", exactly one basic land subtype (Plains, Island, Swamp, Mountain or Forest), the title that land type, and no rules text — the frame prints the big mana symbol.',
    );
  }

  // Walker rows (the planeswalker's two boxes: the borderless walker's,
  // 4.33, and the bordered one's, TODO 4.7's tall walker). The regular box
  // asks for two or three only where its tall twin could take a fourth row
  // off it — published in a colour the design may have (movesTo); until
  // then it takes four, as before.
  if (kind === "planeswalker") {
    if (isRowDress(kind, template)) parts.push("It has FOUR or more loyalty abilities, one per line.");
    else if (hasRowDress(kind, template) && movesTo(walkerRowsFrameFor(kind, template, TALL_WALKER_MIN_ROWS))) {
      parts.push("It has two or three loyalty abilities, one per line.");
    } else parts.push("It has two to four loyalty abilities, one per line.");
  }

  // The card's colour, when it is free: one the frame is published in.
  if (colorKeys && colorKeys.length > 0 && !FRAME_COLOR_KEYS.every((key) => colorKeys.includes(key))) {
    parts.push(`Its color must be ${colorKeys.map(colorWord).join(" or ")} — the frame is published in no other.`);
  }

  // (The mutate frame's box budget is in its shape rules: the band holds
  // the Mutate line and its long reminder, the box the abilities.)
  const budget = mutate ? 0 : rulesBudget(template);
  if (budget > 0) {
    parts.push(`All its text must fit the frame's text box at a readable size: keep the rules text under about ${budget} characters.`);
  }
  return parts.join(" ");
}

/** True when the Class / Case `dress` would really take a card of `kind`
 *  off the frame picked: a Class / Case frame, a kind it dresses, and — where the brief
 *  knows the published combos — the dress or its textured look published in
 *  a colour the design may have and print has (classLookAvailable,
 *  classLookColourFits: the follow's own test). Without them, wherever it
 *  could. */
function classCaseWordMoves(kind: ReturnType<typeof kindFromCard>, dress: FrameTemplate, published: FrameBriefPublished | undefined): boolean {
  // (Only a move ONTO a Class / Case frame: off another subtype dress the
  // word moves the card back to that dress's base for the missing word —
  // which the brief already says — never for this one.)
  if (!classFrameSections(dress) || templateRefusesKind(dress, kind)) return false;
  if (!published) return true;
  return published.colorKeys.some((key) => classLookColourFits(dress, key) && classLookAvailable(dress, key, published.verifiedKeys));
}

/** The dress words a frame stands for — what a pick of it asks the card to
 *  say: a subtype's frame (Vehicle, Spacecraft, Planet), the enchantment
 *  dress, a snow dress (the word the follow reads, owner 2026-12-01), a
 *  frame the kind borrows for a type word, a token's Artifact or Nyx design.
 *  A plain frame stands for none. */
function dressWordsOf(kind: ReturnType<typeof kindFromCard>, template: FrameTemplate): Set<string> {
  const out = new Set<string>();
  const subtype = subtypeDressOf(template);
  if (subtype) out.add(subtype);
  if (isEnchantmentDress(template)) out.add("Enchantment");
  if (isSnowDress(template)) out.add("Snow");
  const borrowed = borrowedTypeWord(kind, template);
  if (borrowed) out.add(borrowed);
  const token = tokenHeightOf(template);
  if (token?.artifact) out.add("Artifact");
  if (token?.nyx) out.add("Enchantment");
  return out;
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/**
 * The one sentence a maker is told when the card landed on another frame
 * than the one picked (owner 2026-10-28: redo, then keep and tell) — why,
 * in the card's own words, and where it is. Null when it is the frame
 * picked.
 */
export function frameMoveNotice(input: {
  picked: FrameTemplate;
  landed: FrameTemplate;
  cardType: CardType;
  /** The designed card's type words and text, and its frame colour key —
   *  read only when a Class / Case frame was picked (TODO 4.5e PR 4): the
   *  reason may be its card type, the colour or the text's grammar, never
   *  the subtype the card does say. The sentence is the redo's note too, so
   *  it names what the model must fix. */
  face?: { supertype?: string | null; subtypes?: readonly string[] | null; rulesText?: string | null };
  colorKey?: string;
  /** False when the frame picked isn't published in the card's colour —
   *  read only when the mutate frame was picked (TODO 4.7's mutate), whose
   *  reasons are the card type, a Human, the Mutate line, then this. */
  framePublished?: boolean;
}): string | null {
  const { picked, landed, cardType } = input;
  if (picked === landed) return null;
  const kind = kindFromCard(cardType, undefined);
  const where = `so it's on ${FRAME_TEMPLATE_LABELS[landed]}.`;
  const classReason = classCaseMoveReason(input, where);
  if (classReason) return classReason;
  // The mutate frame picked (TODO 4.7's mutate, its AI PR): its own words.
  if (isMutateFrame(picked) && input.face) {
    const reason = mutateMoveReason({
      cardType,
      supertype: input.face.supertype,
      colorKey: input.colorKey,
      subtypes: input.face.subtypes,
      rulesText: input.face.rulesText,
      unpublishedColour: input.framePublished === false && input.colorKey ? colorWord(input.colorKey) : null,
      where,
    });
    if (reason) return reason;
  }
  const kindWord = kind === "token" ? "token" : (cardType[0]!.toUpperCase() + cardType.slice(1));
  const pickedWords = dressWordsOf(kind, picked);
  const landedWords = dressWordsOf(kind, landed);
  const gained = [...landedWords].find((word) => !pickedWords.has(word));
  if (gained) {
    // A subtype names the card alone ("a Vehicle"); so does a word that IS
    // the card's kind (an enchantment on a Nyx dress: "an Enchantment", never
    // "an Enchantment Enchantment").
    const alone = SUBTYPE_DRESS_WORDS.includes(gained) || gained.toLowerCase() === kindWord.toLowerCase();
    return alone
      ? `Designed as ${article(gained)} ${gained}, ${where}`
      : `Designed as ${article(gained)} ${gained} ${kindWord}, ${where}`;
  }
  const lost = [...pickedWords].find((word) => !landedWords.has(word));
  if (lost) {
    return SUBTYPE_DRESS_WORDS.includes(lost)
      ? `Designed without the ${lost} subtype, ${where}`
      : `Designed without the ${lost} type, ${where}`;
  }
  const pickedToken = tokenHeightOf(picked);
  const landedToken = tokenHeightOf(landed);
  if (pickedToken && landedToken && pickedToken.height !== landedToken.height) {
    return landedToken.height === "textless"
      ? `It has no text, ${where}`
      : landedToken.height === "tall"
        ? `Its text needs the tall text box, ${where}`
        : `Its text needs the text box, ${where}`;
  }
  // A walker's two boxes (walkerRowTwinsOf: the borderless pair, 4.33; the
  // bordered pair, TODO 4.7's tall walker).
  if (walkerRowTwinsOf(landed)?.tall === landed) return `It has four or more loyalty abilities, ${where}`;
  if (walkerRowTwinsOf(picked)?.tall === picked) return `It has fewer than four loyalty abilities, ${where}`;
  if (getFrameProfile(picked).textless && !getFrameProfile(landed).textless) return `It has rules text, ${where}`;
  return `Its words call for another frame, ${where}`;
}

/** Why a design for a Class / Case frame picked was kept elsewhere — each
 *  in its own words (TODO 4.5e PR 4; the #893 check), in the order the
 *  gates read them: its card type (an enchantment, never a creature), its
 *  colour (no gold Case; a textured look one colour), then its text's
 *  grammar (classCaseTextProblems, the AI's landing gate). Null for any
 *  other pick, or a card that doesn't say the frame's word (the generic
 *  notice: "Designed without the Class subtype"). */
function classCaseMoveReason(input: Parameters<typeof frameMoveNotice>[0], where: string): string | null {
  const { picked, landed, cardType, face, colorKey } = input;
  const sections = classFrameSections(picked);
  const word = subtypeDressOf(picked);
  if (!sections || !word || !face) return null;
  if (cardType !== "enchantment") return `A ${word} is an enchantment, ${where}`;
  if (/(^|\s)creature(\s|$)/i.test(face.supertype ?? "")) return `A ${word} is never a creature, ${where}`;
  if (!subtypesSay(face.subtypes, word)) return null;
  if (colorKey && !classLookColourFits(picked, colorKey)) {
    return sections === "solve" && colorKey === "m" ? `A Case is one color or colorless, ${where}` : `The textured look is printed in one color only, ${where}`;
  }
  if (classFrameSections(landed) || classCaseTextProblems(face.rulesText, sections).length === 0) return null;
  if (sections === "levels") return classTextFits(face.rulesText) ? `Its levels aren't print's three, each with its cost and ability, ${where}` : `Its text has no level lines, ${where}`;
  if (!caseTextFits(face.rulesText)) return `Its text has no To solve and Solved, ${where}`;
  // An EMPTY section has its own words; the last reason left is a section
  // written twice (the #893 re-check).
  const missing = caseSectionsMissing(face.rulesText);
  if (missing.includes("toSolve")) return `Its To solve has no condition, ${where}`;
  if (missing.includes("solved")) return `Its Solved has no payoff, ${where}`;
  return `Its To solve and Solved aren't each written once, ${where}`;
}

/** Why the last design missed the frame, for the redo's stronger brief. */
export function frameRedoNote(picked: FrameTemplate, notice: string | null): string {
  return notice
    ? `YOUR LAST DESIGN MISSED THIS FRAME: ${notice.replace(/, so it's on .*$/, "")}. This time the card MUST land on "${FRAME_TEMPLATE_LABELS[picked]}": follow every frame rule above exactly.`
    : `YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME AT ALL. This time follow every frame rule above exactly, the color included.`;
}

export type FrameFit = {
  /** The frame the card saves with — resolveGeneratedFrame with no random
   *  fallback: the frame picked, or the one the creator's own rules give
   *  the card from there (Nyx for an Enchantment Creature, the text box for
   *  a token with text) — or null when the frame can't dress the design at
   *  all (a colour it isn't published in, a type it doesn't draw). */
  frame: FrameTemplate | null;
  /** True only when it is EXACTLY the frame picked. Anything else is
   *  redone once with a stronger brief, then kept with a notice. */
  exact: boolean;
  /** What the maker is told when it is kept elsewhere (frameMoveNotice). */
  notice: string | null;
};

/** How a designed card fits the frame its maker picked. */
export function frameFitOf(input: {
  template: FrameTemplate;
  cardType: CardType;
  colorIdentity: Parameters<typeof resolveGeneratedFrame>[0]["colorIdentity"];
  verifiedKeys: ReadonlySet<string>;
  face: Parameters<typeof resolveGeneratedFrame>[0]["face"];
}): FrameFit {
  const frame = resolveGeneratedFrame({
    cardType: input.cardType,
    requested: input.template,
    colorIdentity: input.colorIdentity,
    verifiedKeys: input.verifiedKeys,
    face: input.face,
    fallback: "none",
    random: () => 0,
  });
  if (frame === null) return { frame: null, exact: false, notice: null };
  return {
    frame,
    exact: frame === input.template,
    notice: frameMoveNotice({
      picked: input.template,
      landed: frame,
      cardType: input.cardType,
      // (Read only for a Class / Case picked: TODO 4.5e PR 4 — or the
      // mutate frame: TODO 4.7's mutate, its AI PR.)
      ...(classFrameSections(input.template) || isMutateFrame(input.template)
        ? { face: { supertype: input.face?.supertype, subtypes: input.face?.subtypes, rulesText: input.face?.rulesText }, colorKey: pickFrameColorKey(input.colorIdentity) }
        : {}),
      ...(isMutateFrame(input.template)
        ? { framePublished: isFrameComboAvailable(input.template, pickFrameColorKey(input.colorIdentity), input.verifiedKeys) }
        : {}),
    }),
  };
}

/** The colour keys `template` is published in for a card of `cardType` —
 *  the colours a free design is held to on that frame. */
export function frameColorKeysOf(
  cardType: CardType,
  template: FrameTemplate,
  verifiedKeys: ReadonlySet<string>,
): string[] {
  // (A Class / Case look in print's colours only — classLookColourFits,
  // resolveGeneratedFrame's rule: TODO 4.5e PR 4.)
  return [...(frameChoicesForType(cardType, verifiedKeys).find((choice) => choice.template === template)?.availableColorKeys ?? [])].filter((key) =>
    classLookColourFits(template, key),
  );
}
