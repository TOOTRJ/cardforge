// ---------------------------------------------------------------------------
// A PLAIN fill of a two-part card (TODO 4.27's Room follow-up (e)): the AI
// dialog with Card type unticked, on a split, aftermath or Room card the
// form already holds. Such a fill designs the LEFT part alone — every field
// it writes is the first part's (the per-field fill's rule; a Rules-text
// fill of a Room changes its left door only, #930) — so the right part is
// sent as KEPT context (`kept_part`) and never written.
//
// The whole card's colour is the one thing the left part can't own (owner
// decision M2: Fire // Ice is red AND blue). A Colour fill used to come back
// with the left part's colour alone, dropping the right part's; now the
// server adds the kept right part's colour to it (its cost's and rules
// text's mana symbols, and the part colour the card holds for it) — and,
// where the card draws each part in its own colour (TODO 4.26), names the
// left half's own colour as the import and the layout fill do
// (`first_part_color`), with the look kept on only where both parts'
// colours are verified on the frame (M1), else off. A Cost fill keeps the
// right part's cost and the card's colour as they are: the designer is
// told the right part is kept, so the left cost is the left part's own.
//
// Only the Colour and the Cost fills send the kept part (and only on these
// three kinds): every other fill's request — and so its prompt and payload —
// is what it was. The price is the fill's as ever (one step, one credit).
// Pure: the creator, the route and the job planner read it.
// ---------------------------------------------------------------------------

import type { SymbolMeanings } from "@/lib/symbols/symbol-token";
import { colorLettersFromWords, colorWordsFromLetters, deriveColorLetters } from "@/lib/ai/mtg-rules";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { drawsPartColor, partColorFromCost, partColourVerdict } from "@/lib/cards/part-color";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { stripTextMarkup } from "@/lib/cards/text-markup";
import type { ColorIdentity } from "@/types/card";
import type { CardFillField, CardFillLocked, CardFillResult } from "@/lib/ai/card-fill-shared";

/** The kinds whose plain Colour / Cost fill sends the kept right part: the
 *  two-part kinds whose WHOLE colour covers both parts (M2) and whose parts
 *  are each a spell of their own with a cost (a flip side has no cost and
 *  prints in the card's colour; the page kinds keep each part's colour). */
export const KEPT_PART_KINDS = ["split", "aftermath", "room"] as const;
export type KeptPartKind = (typeof KEPT_PART_KINDS)[number];

export function isKeptPartKind(kind: string | null | undefined): kind is KeptPartKind {
  return (KEPT_PART_KINDS as readonly string[]).includes(kind ?? "");
}

/** The fills that send it: a Colour or a Cost fill with Card type unticked
 *  (a fill that writes the type is the layout fill's, which designs both
 *  parts). */
export function fillSendsKeptPart(want: readonly CardFillField[]): boolean {
  return !want.includes("card_type") && (want.includes("color_identity") || want.includes("cost"));
}

/** The right part as the creator keeps it (`locked.kept_part`). */
export type KeptOtherPart = {
  kind: KeptPartKind;
  title?: string;
  cost?: string;
  rules_text?: string;
  /** The part colour the card holds for it (`back_face.color_identity`),
   *  when it names one. */
  color_identity?: ColorIdentity[];
  /** The card's frame (`frame_style.template`), when it is a known one. */
  template?: string;
  /** Each part in its own colour is on (`frame_style.partColor`). */
  part_color?: true;
};

const WORDS: Record<KeptPartKind, { card: string; part: string; other: string; both: string }> = {
  split: { card: "a split card", part: "left half", other: "right half", both: "halves" },
  aftermath: { card: "an aftermath card", part: "top half", other: "aftermath half", both: "halves" },
  room: { card: "a Room", part: "left door", other: "right door", both: "doors" },
};

/**
 * The prompt's words for a plain Colour / Cost fill that keeps the right
 * part (fillPromptNote): which part is designed, the kept part's own name,
 * cost and rules text as context, and whose colour is whose. Null when the
 * fill sends no kept part.
 */
export function keptPartFillNote(locked: CardFillLocked, want: readonly CardFillField[]): string | null {
  const kept = locked.kept_part;
  if (!kept || !isKeptPartKind(kept.kind) || !fillSendsKeptPart(want)) return null;
  const words = WORDS[kept.kind];
  const facts = [
    kept.title ? `title "${kept.title}"` : null,
    kept.cost ? `mana cost ${kept.cost}` : null,
    kept.rules_text ? `rules text "${stripTextMarkup(kept.rules_text)}"` : null,
  ].filter(Boolean);
  const lines = [
    `This card is ${words.card}, and this fill designs its ${words.part} alone. Its ${words.other} is kept as it is and is not part of your output${facts.length > 0 ? ` (${facts.join("; ")})` : ""}.`,
  ];
  if (want.includes("cost")) {
    lines.push(`The ${words.part}'s mana cost is its own: never the ${words.other}'s cost, nor both added together.`);
  }
  if (want.includes("color_identity")) {
    lines.push(
      `color_identity is the ${words.part}'s own (the mana symbols of its own cost and rules text): the ${words.other}'s color is added to the card's afterwards.`,
    );
  } else if (want.includes("cost") && locked.color_identity?.length) {
    lines.push(`The kept color identity is the whole card's and covers both ${words.both}: the ${words.part}'s mana cost uses its own colors from it.`);
  }
  return lines.join(" ");
}

/** The kept right part's colour letters: its cost's and rules text's mana
 *  symbols, and the part colour the card holds for it. */
function keptPartLetters(kept: KeptOtherPart, meanings?: SymbolMeanings | null) {
  return new Set([...deriveColorLetters(kept.cost, kept.rules_text, meanings), ...colorLettersFromWords(kept.color_identity ?? [])]);
}

/**
 * A plain Colour fill's colours with the kept right part in them (M2): the
 * designed `color_identity` (the left part's own) with the right part's
 * colour added — a bare gold ["multicolor"] covers any, and a colour that
 * already holds it is left as designed — and, on a frame that draws each
 * part in its own colour with the look on, the left half's own colour where
 * it is not the whole card's (`first_part_color`), the look kept on where
 * both parts are verified (`part_color: true`) and turned off where they
 * are not (M1: never a save the gate refuses). `fields` itself, untouched,
 * for every fill that sends no kept part or designs no colour.
 */
export function withKeptPartColours(
  fields: CardFillResult,
  locked: CardFillLocked,
  want: readonly CardFillField[],
  verifiedKeys: ReadonlySet<string>,
  meanings?: SymbolMeanings | null,
): CardFillResult {
  const kept = locked.kept_part;
  if (!kept || !isKeptPartKind(kept.kind) || !fillSendsKeptPart(want) || !want.includes("color_identity") || !fields.color_identity) {
    return fields;
  }
  const designed = fields.color_identity;
  const bareGold = designed.length === 1 && designed[0] === "multicolor";
  const own = colorLettersFromWords(designed);
  const letters = new Set([...own, ...keptPartLetters(kept, meanings)]);
  const whole: ColorIdentity[] = bareGold || letters.size === own.length ? designed : colorWordsFromLetters([...letters].sort());
  const template = normalizeFrameTemplate(kept.template);
  if (kept.part_color !== true || !drawsPartColor(template)) {
    return whole === designed ? fields : { ...fields, color_identity: whole };
  }
  // The left half's own colour, from its cost (the designed one, else the
  // one the maker keeps), where the frame paints the halves past a seam and
  // it is not the whole card's — as the layout fill names it.
  const leftCost = fields.cost !== undefined ? fields.cost : locked.cost;
  const fromCost = partColorFromCost(leftCost);
  const first =
    getFrameProfile(template).partColorSeam !== undefined && fromCost.length > 0 && pickFrameColorKey(fromCost) !== pickFrameColorKey([...whole])
      ? fromCost
      : undefined;
  const verdict = partColourVerdict(template, whole, first, kept.color_identity ?? [], verifiedKeys);
  return {
    ...fields,
    color_identity: whole,
    ...(verdict.ok ? { part_color: true, ...(first ? { first_part_color: first } : {}) } : { part_color: false }),
  };
}
