import "server-only";

import { generateObject } from "ai";
import { z } from "zod";
import {
  CARD_TYPE_VALUES,
  COLOR_IDENTITY_VALUES,
  RARITY_VALUES,
  type CardType,
  type ColorIdentity,
  type Rarity,
} from "@/types/card";
import { designModel, judgeModel } from "@/lib/ai/provider";
import { textModelOptions } from "@/lib/ai/sampling";
import {
  autofixCard,
  lintCardDesign,
  type LintIssue,
  type SkeletonSlot,
} from "@/lib/ai/mtg-rules";
import {
  STATION_DESIGN_EXAMPLE,
  STATION_DESIGN_RULES,
  STATION_JUDGE_RULE,
} from "@/lib/ai/station-design";
import { LEVELER_JUDGE_RULE } from "@/lib/ai/leveler-design";
import { PROTOTYPE_JUDGE_RULE } from "@/lib/ai/prototype-design";
import { CLASS_CASE_JUDGE_RULE, lintClassCaseDesign, repairClassCaseText, type ClassCaseSections } from "@/lib/ai/class-case-design";
import { MUTATE_JUDGE_RULE, lintMutateDesign, repairMutateText } from "@/lib/ai/mutate-design";
import { FUSE_JUDGE_RULE } from "@/lib/ai/fuse-design";
import { ROOM_JUDGE_RULE, roomDesignForJudge } from "@/lib/ai/room-design";
import { repairStructuredText, structuredCall } from "@/lib/ai/structured-output";
import { varietyPromptLines, type DesignVariety } from "@/lib/ai/design-variety";
import { designSymbolMeanings, ownSymbolPromptLines, withoutUnknownSymbols, type DesignOwnSymbol } from "@/lib/ai/own-symbols";
import type { SymbolMeanings } from "@/lib/symbols/symbol-token";
import {
  autofixLayoutFront,
  autofixLayoutParts,
  layoutDesignPart,
  lintLayoutDesign,
  normalizeLayoutDesign,
  sagaDesignSchema,
  secondPartSchemaFor,
  type AiLayoutKind,
  type LayoutDesignFields,
} from "@/lib/ai/layout-design";
import {
  autofixDfcFront,
  autofixDfcParts,
  backFaceDesignSchema,
  isAiDfcKind,
  lintDfcDesign,
  normalizeDfcDesign,
  type AiDfcKind,
  type DfcDesignFields,
  type DfcDesignFrame,
} from "@/lib/ai/dfc-design";

/** A slot's layout: a saga or a two-part card (PR 2), or a double-faced
 *  card (PR 3, lib/ai/dfc-design.ts). */
export type DesignLayout = AiLayoutKind | AiDfcKind;

// ---------------------------------------------------------------------------
// Card-design engine — the one text pipeline behind every AI generation flow
// (single card, options dialog, remix, decks).
//
// Pipeline per batch:
//   1. DESIGN  — one structured call to the design model with per-slot
//                quotas (rarity/color/role) computed in code, few-shot
//                examples, and modern templating rules.
//   2. LINT    — deterministic checks (lib/ai/mtg-rules.ts) split into hard
//                errors and judgement warnings.
//   3. JUDGE   — if anything flagged, ONE repair call to the cheaper judge
//                model with the flawed cards + their issues.
//   4. AUTOFIX — any error that survives the judge gets mechanically
//                repaired so downstream createCardAction never sees a
//                shape-invalid card. Warnings that survive are reported,
//                not blocking — pushed designs are a homebrew liberty.
//
// IP guardrails live in the shared system prompt (same posture as the card
// assistant): real MTG keywords/templating allowed, published card names and
// Wizards-owned proper nouns forbidden.
// ---------------------------------------------------------------------------

/**
 * Prose field that can never fail validation on length. Models cannot count
 * characters, so a hard zod .max() on free text intermittently fails an
 * otherwise-perfect generation (seen live: a 900-char world blurb vs a 600
 * cap killed the whole set plan). Overlong text is trimmed instead; the
 * .describe() guidance still keeps outputs near the target length.
 */
export function clampedText(max: number, min = 1) {
  return z
    .string()
    .min(min)
    .transform((value) => value.trim().slice(0, max));
}

/**
 * The card types a design may come back as. An emblem (TODO 6.23) only when
 * a slot asks for one — a per-field fill on an open emblem pins it; emblems
 * stay out of the AI's type lists otherwise (a random card, a deck, a set
 * of cards), so a fresh design never lands on the emblem kind. A DUNGEON
 * never (TODO 4.86, owner decision Q10: no AI in v1) — not even pinned: the
 * jobs route refuses a fill of one (app/api/ai/jobs/route.ts).
 */
export const DESIGNABLE_CARD_TYPES = CARD_TYPE_VALUES.filter(
  (type) => type !== "emblem" && type !== "dungeon",
) as [CardType, ...CardType[]];

/** Every card type a design may hold at all (an emblem pinned): never a
 *  dungeon (TODO 4.86, Q10). */
export const AI_CARD_TYPES = CARD_TYPE_VALUES.filter((type) => type !== "dungeon") as [CardType, ...CardType[]];

const designedCardSchema = z
  .object({
    title: clampedText(80).describe(
      "Original card name — never a published Magic card title.",
    ),
    cost: z
      .string()
      .min(1)
      .max(40)
      .describe("Curly-brace mana cost (e.g. {2}{R}{R}). Use '—' for lands."),
    card_type: z.enum(AI_CARD_TYPES),
    supertype: clampedText(64, 0)
      .nullable()
      .describe(
        "Legendary/Basic/Snow etc. For a token also its card types: Creature, Artifact, Enchantment (e.g. 'Artifact' for a Treasure, 'Artifact Creature' for a Thopter). Null when none.",
      ),
    subtypes: z
      .array(clampedText(40, 0))
      .transform((values) => values.filter(Boolean).slice(0, 6))
      .describe("Subtypes like ['Dragon', 'Elder']. [] when none."),
    rarity: z.enum(RARITY_VALUES),
    color_identity: z
      .array(z.enum(COLOR_IDENTITY_VALUES))
      .min(1)
      .max(6)
      .describe("Colors used by the mana cost and rules text."),
    rules_text: clampedText(800).describe(
      "Templated rules text. Reminder text in (parentheses).",
    ),
    flavor_text: clampedText(280, 0)
      .nullable()
      .describe("Short italic flavor. Null when omitted."),
    power: clampedText(8, 0).nullable(),
    toughness: clampedText(8, 0).nullable(),
    loyalty: clampedText(8, 0).nullable(),
    defense: clampedText(8, 0).nullable(),
    art_prompt: clampedText(600).describe(
      "Vivid 60-100 word illustration prompt for this card: subject, action, environment, lighting, palette. NO frame, NO text.",
    ),
    tags: z
      .array(clampedText(30, 0))
      .max(8)
      .optional()
      .transform((values) =>
        values
          ?.map((v) => v.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim())
          .filter(Boolean)
          .slice(0, 6),
      )
      .describe(
        "3-6 short lowercase discovery tags for the card (e.g. dragons, tribal, tokens, removal). Omit when unsure.",
      ),
  })
  .strict();

/** Every other design: the same card without the emblem type. */
const freshDesignedCardSchema = designedCardSchema.extend({
  card_type: z.enum(DESIGNABLE_CARD_TYPES),
});

/** A design — and, for a saga or a two-part card (lib/ai/layout-design.ts),
 *  its chapter rows or its second part. */
export type DesignedCard = z.infer<typeof designedCardSchema> & LayoutDesignFields & DfcDesignFields;

/** The `cards` object a design or repair call asks for: an emblem only when
 *  `allowEmblem` (a slot pinned one, or the card under repair is one); a
 *  saga's rows or a second part only for a slot of that layout (PR 2 of the
 *  AI dialog) — every other call asks for the one-faced card it always
 *  did. */
export function designedCardsSchema(allowEmblem: boolean, layout?: DesignLayout | null) {
  const base = allowEmblem ? designedCardSchema : freshDesignedCardSchema;
  // A double-faced card (PR 3): its back face, and a double-faced saga's
  // rows with it.
  const card = !layout
    ? base
    : isAiDfcKind(layout)
      ? layout === "dfc_saga"
        ? base.extend({ saga: sagaDesignSchema.nullable(), back_face: backFaceDesignSchema.nullable() })
        : base.extend({ back_face: backFaceDesignSchema.nullable() })
    : layoutDesignPart(layout) === "saga"
      ? base.extend({ saga: sagaDesignSchema.nullable() })
      : layoutDesignPart(layout) === "second_part"
        ? // (A Room's right door: its name, cost and rules text alone —
          // its type is the left door's, Room PR 2c.)
          base.extend({ second_part: secondPartSchemaFor(layout).nullable() })
        : // A leveler (TODO 4.5e, PR 2): its levels are its rules text —
          // and a prototype (TODO 4.7): its Prototype line is.
          base;
  return z
    .object({
      cards: z.array(card).min(1),
    })
    .strict();
}

/** The card types whose empty cost is the "—" main stores and never draws. */
const NO_COST_TYPES = new Set(["land", "token", "emblem"]);

/**
 * What a machine may set right on a design answer before the generic repair
 * (lib/ai/structured-output.ts) — only what has ONE right value, never new
 * content: a cards list sent bare is wrapped in `cards`; an empty cost is the
 * "—" the prompt asks for on a land, token or emblem (any other card's
 * empty cost is asked for again: "—" would print there); an empty colour list is "colorless" (the lint derives the real
 * colours from the cost and text and repairs a mismatch). Runs only on an
 * answer that already failed the schema.
 */
export function fixupDesignedCards(root: unknown): unknown {
  const wrapped = Array.isArray(root) ? { cards: root } : root;
  const cards = (wrapped as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards)) return wrapped;
  for (const card of cards) {
    if (!card || typeof card !== "object") continue;
    const c = card as Record<string, unknown>;
    // "—" only where it is what main stores AND draws nothing: a land, a
    // token (every token profile hides its cost) or an emblem (the save
    // clears it). Any other card would PRINT a dash in its cost row
    // (CostGlyphs draws text) — its empty cost is asked for again.
    const type = typeof c.card_type === "string" ? c.card_type.trim().toLowerCase() : "";
    if (typeof c.cost === "string" && c.cost.trim() === "" && NO_COST_TYPES.has(type)) c.cost = "—";
    if (Array.isArray(c.color_identity) && c.color_identity.length === 0) c.color_identity = ["colorless"];
  }
  return wrapped;
}

/** The design schema's stat fields (a test holds the list to the schema). */
export const DESIGN_STAT_FIELDS: ReadonlySet<string> = new Set(["power", "toughness", "loyalty", "defense"]);

/** The repair for a design / judge answer. */
export function designRepair(allowEmblem: boolean, layout?: DesignLayout | null) {
  // A cost is never cut to its 40 characters: "{W}…{W}{" saved as a broken
  // cost (and the autofix then read it as colourless).
  // A missing STAT is never nulled: the autofix fills a creature's null
  // power / toughness (a planeswalker's loyalty, a battle's defense) with
  // numbers the model never wrote — asked for again instead.
  return repairStructuredText(designedCardsSchema(allowEmblem, layout), fixupDesignedCards, {
    keepWhole: (path) => path[path.length - 1] === "cost",
    neverNull: (path) => DESIGN_STAT_FIELDS.has(String(path[path.length - 1])),
  });
}

export type DesignReport = {
  /** Warnings that survived the judge pass, per card index. */
  warnings: Array<{ index: number; title: string; issues: LintIssue[] }>;
  /** True when the judge repair pass ran. */
  judged: boolean;
  /** Card indexes that needed mechanical autofix after the judge. */
  autofixed: number[];
};

export type DesignBatchInput = {
  /** World/story prompt, e.g. "haunted lighthouse keepers". Optional. */
  theme?: string;
  /** Art/tone style, e.g. "anime", "pixelate", "grimdark oil painting". */
  style?: string;
  /** Per-card quotas. Length = number of cards generated. */
  slots: DesignSlot[];
  /** Extra prose context, e.g. the set's title/blurb or deck strategy. */
  context?: string;
  /** A fresh spark + the user's recent titles (lib/ai/design-variety.ts):
   *  the single-card flows pass one so two runs with the same options never
   *  send the same prompt. Decks and remixes don't (their brief varies). */
  variety?: DesignVariety;
  /** The theme / style were assembled from the AI dialog's presets and the
   *  maker's twists (lib/ai/presets.ts assemblePrompt): each part is
   *  already clipped there, so the composed line is read up to
   *  ASSEMBLED_PROMPT_MAX rather than the free text's 300 / 200. */
  assembled?: boolean;
  /** The maker's own LIVE mana symbols (new pips PR 6, lib/ai/own-symbols.ts)
   *  — only while the tool is open to them (designSymbolsFor). Absent or
   *  empty: the prompt and the lint are main's. */
  ownSymbols?: readonly DesignOwnSymbol[];
};

/** The longest assembled theme / style line (a 160-character twist and a
 *  preset's words). */
export const ASSEMBLED_PROMPT_MAX = 600;

export type DesignSlot = {
  rarity?: Rarity;
  colorHint?: ColorIdentity | null;
  cardType?: CardType;
  roleHint?: SkeletonSlot["roleHint"];
  /** Freeform per-slot direction, e.g. "the deck's commander". */
  note?: string;
  /** Card types this slot must NOT come back as when `cardType` is unset —
   *  a type with no published frame yet (a battle today) lands on a frame
   *  the creator can't save. */
  avoidTypes?: readonly CardType[];
  /** A saga or a two-part card (lib/ai/layout-design.ts): the design also
   *  writes its chapter rows or its second part, and is linted, judged and
   *  repaired for them. The slot's note carries the shape
   *  (layoutFrameBrief). A double-faced kind (PR 3) writes its back face
   *  (lib/ai/dfc-design.ts). Absent on every other slot. */
  layout?: DesignLayout;
  /** A double-faced kind's frame as the fit will read it (the verified
   *  keys, the frame picked): the lint and the autofix judge a colourless
   *  back on that body (TODO 5.11a). Absent = nothing verified. */
  dfcFrame?: DfcDesignFrame;
  /** The design is for a Class ("levels") or a Case ("solve") frame (TODO
   *  4.5e PR 4: the frame picked in the AI dialog, or a fill of the rules
   *  text of a card on one): its text is put into print's spelling before
   *  the lint (repairClassCaseText), linted against print's grammar
   *  (lintClassCaseDesign) and the judge is told to keep it. The slot's
   *  note carries the shape (frameBrief / classCaseFillNote). Absent on
   *  every other slot — whose prompts, lint and judge are what they were. */
  classFrame?: ClassCaseSections;
  /** The design is for the MUTATE frame (TODO 4.7's mutate, its AI PR: the
   *  frame picked in the AI dialog, owner Q8 (a)): its Mutate line is put
   *  into print's spelling and place before the lint (repairMutateText),
   *  linted against the frame's grammar — print's habits as warnings, owner
   *  Q9 (a) (lintMutateDesign) — and the judge is told to keep it. The
   *  slot's note carries the shape (frameBrief). Absent on every other slot
   *  — whose prompts, lint and judge are what they were. */
  mutateFrame?: boolean;
  /** A split design for the FUSE frame (TODO 4.7's fuse, owner Q10 (a): the
   *  frame picked in the AI dialog, or the dress a fill keeps): each half's
   *  Fuse line respelt before the lint, linted (lintFuseDesign), appended by
   *  the autofix, and the judge is told to keep them. The slot's note
   *  carries the shape (layoutFrameBrief's FUSE_SHAPE_RULES). Read with
   *  `layout: "split"` alone; absent on every other slot. */
  fuse?: boolean;
};

/** The grammar a slot's design is held to on the frame picked: a Class /
 *  Case frame's, the mutate frame's, the fuse dress's (a split design's
 *  halves), or none. */
type FrameGrammar = { classFrame?: ClassCaseSections; mutateFrame?: boolean; fuse?: boolean };

/** The lint of one design: the one-faced rules, and its layout's — or its
 *  Class / Case frame's (TODO 4.5e PR 4), or the mutate frame's (TODO 4.7's
 *  mutate). */
function lintDesign(
  card: DesignedCard,
  layout: DesignLayout | undefined,
  dfcFrame?: DfcDesignFrame,
  symbolMeanings?: SymbolMeanings | null,
  grammar: FrameGrammar = {},
) {
  const lint = symbolMeanings ? lintCardDesign(card, { symbolMeanings }) : lintCardDesign(card);
  if (grammar.classFrame || grammar.mutateFrame) {
    const own = grammar.classFrame ? lintClassCaseDesign(card, grammar.classFrame, symbolMeanings) : lintMutateDesign(card, symbolMeanings);
    return { errors: [...lint.errors, ...own.errors], warnings: [...lint.warnings, ...own.warnings] };
  }
  if (!layout) return lint;
  const own = isAiDfcKind(layout)
    ? lintDfcDesign(card, layout, dfcFrame)
    : lintLayoutDesign(card, layout, { ...(symbolMeanings ? { symbolMeanings } : {}), ...(grammar.fuse ? { fuse: true } : {}) });
  return { errors: [...lint.errors, ...own.errors], warnings: [...lint.warnings, ...own.warnings] };
}

/** Always, before the lint: a saga's rows into its text, a back face's
 *  printed shape — and a Class's / Case's text in print's spelling and
 *  order (repairClassCaseText: never a level, a cost or a section made up),
 *  a mutate card's Mutate line in print's spelling and place
 *  (repairMutateText: never a mutate cost made up). */
function normalizeDesign(card: DesignedCard, layout: DesignLayout | undefined, grammar: FrameGrammar = {}): DesignedCard {
  if (grammar.classFrame || grammar.mutateFrame) {
    const rules_text = grammar.classFrame ? repairClassCaseText(card.rules_text, grammar.classFrame) : repairMutateText(card.rules_text);
    return rules_text === card.rules_text ? card : { ...card, rules_text };
  }
  if (layout && isAiDfcKind(layout)) return normalizeDfcDesign(card, layout);
  // (A fuse card's halves: their Fuse lines in print's words, last — TODO
  // 4.7's fuse.)
  return grammar.fuse ? normalizeLayoutDesign(card, layout, { fuse: true }) : normalizeLayoutDesign(card, layout);
}

/** The last-resort repair of one design, its layout's fields included. */
function autofixDesign(
  card: DesignedCard,
  layout: DesignLayout | undefined,
  dfcFrame?: DfcDesignFrame,
  symbolMeanings?: SymbolMeanings | null,
  grammar: FrameGrammar = {},
): DesignedCard {
  const fixFront = (front: DesignedCard) => (symbolMeanings ? autofixCard(front, { symbolMeanings }) : autofixCard(front));
  // (A Class / Case, a mutate card: the one-faced repair, then print's
  // spelling again — the outdated-phrase swaps may have touched a line.)
  if (grammar.classFrame || grammar.mutateFrame) return normalizeDesign(fixFront(card), undefined, grammar);
  if (!layout) return fixFront(card);
  if (isAiDfcKind(layout)) return autofixDfcParts(fixFront(autofixDfcFront(card, layout)), layout, dfcFrame);
  // (A fuse card's halves end with print's Fuse line — TODO 4.7's fuse.)
  if (grammar.fuse) return autofixLayoutParts(fixFront(autofixLayoutFront(card, layout)), layout, symbolMeanings, { fuse: true });
  return autofixLayoutParts(fixFront(autofixLayoutFront(card, layout)), layout, symbolMeanings);
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are the card designer for PipGlyph, a homebrew Magic: The Gathering-style card creator. You design ORIGINAL cards that feel like they could be printed in a real MTG set: correct templating, honest costs, resonant fantasy flavor.

DESIGN VOCABULARY YOU MAY USE FREELY:
- Any published MTG keyword ability (Flying, Trample, Deathtouch, Ward, Cascade, Flashback, Cycling, Kicker, …). Give niche keywords reminder text in (parentheses).
- Curly-brace mana templating: {W} {U} {B} {R} {G} {C} {X}, hybrid {W/U}, mono-hybrid {2/W}, Phyrexian {W/P}, snow {S}, generics like {2}. Never a generic above {20}: the card has no pip for one.
- Modern rules templating: "When ~ enters, …", "Whenever …", "At the beginning of …", "Target creature …". Use "their" (never "his or her"), "on the battlefield" (never "in play"), "exile" (never "remove from the game"), "dies" for creatures going to a graveyard, "can't" (never "cannot"). Name self-references exactly as the card's title.
- The color pie: white = order/protection/small creatures in numbers; blue = knowledge/control/flying/counterspells; black = ambition/death/paying life; red = passion/direct damage/haste/chaos; green = growth/big creatures/mana/fighting.

MTG LORE POSTURE:
- Evoke classic Magic archetypes and moods — goblin raids, wizard duels, sprawling multiverse fantasy — but set everything in YOUR OWN original world. Invent original character, place, and faction names.
- NEVER copy a published Magic card name verbatim or near-verbatim ("Lightning Bolt", "Counterspell", "Sol Ring" are off-limits as titles; the mechanical ideas behind them are fine).
- NEVER use Wizards-owned proper nouns (Jace, Liliana, Ravnica, Phyrexia-the-place, set names) as card identity.
- NEVER reference unrelated real-world brands or franchises.

BALANCE — design for real casual play:
- Cost effects honestly. Rough creature yardstick: a vanilla creature's power + toughness ≈ 2×(mana value) + 1; every strong ability trims stats or raises cost. Pushed rares may bend this, never break it for free.
- Powerful effects want real downsides (enters tapped, sacrifice, discard, life payments) — not fake ones.
- Commons: one simple idea, low complexity. Uncommons: a twist or build-around hook. Rares: distinctive, splashy. Mythics: a set's showcase moment — dramatic but not "auto-win".

EXAMPLE OUTPUTS (match this quality and templating exactly):
{"title":"Lanternhollow Vigil","cost":"{1}{W}","card_type":"creature","supertype":null,"subtypes":["Spirit","Cleric"],"rarity":"common","color_identity":["white"],"rules_text":"Vigilance\\nWhen Lanternhollow Vigil enters, you gain 2 life.","flavor_text":"The lanterns never gutter while she watches.","power":"2","toughness":"1","loyalty":null,"defense":null,"art_prompt":"A serene spirit cleric in flowing pale robes holding a brass lantern aloft on a fog-drowned village wall at dusk, warm golden lantern light cutting through cold blue mist, soft painterly fantasy illustration, quiet and watchful mood."}
{"title":"Riptide Calculus","cost":"{1}{U}{U}","card_type":"instant","supertype":null,"subtypes":[],"rarity":"uncommon","color_identity":["blue"],"rules_text":"Counter target spell unless its controller pays {2}. Draw a card.","flavor_text":"\\"Every wave breaks. I simply know where.\\"","power":null,"toughness":null,"loyalty":null,"defense":null,"art_prompt":"A sea-mage mid-gesture atop a tidal rock, a colossal wave frozen in impossible geometric spirals above her, teal and silver palette, dramatic backlighting through the curl of the wave, detailed oil-painted fantasy illustration."}
{"title":"Emberwake Tyrant","cost":"{3}{R}{R}","card_type":"creature","supertype":null,"subtypes":["Dragon"],"rarity":"rare","color_identity":["red"],"rules_text":"Flying, haste\\nWhenever Emberwake Tyrant attacks, it deals 2 damage to each other attacking creature you control and 2 damage to each player.","flavor_text":"Its allies learned to fly behind it.","power":"4","toughness":"4","loyalty":null,"defense":null,"art_prompt":"A furious crimson dragon erupting from a volcanic caldera at dawn, wings scattering embers over a charging warband below, orange and ash-grey palette, cinematic low-angle composition, painterly high-fantasy illustration."}

TOKENS (card_type "token"):
- A token's card types go in supertype, after Legendary/Snow, in printed order Enchantment, Artifact, Creature: "Creature" for a 1/1 Soldier, "Artifact" for a Treasure, Clue, Food or Map, "Enchantment" for a Shard, "Artifact Creature" for a Thopter, "Legendary Creature" for a named one. The card prints "Token" first: "Token Artifact — Treasure".
- A token is named after its subtypes ("Soldier", "Rabbit Knight") unless it is a legendary one with a proper name. It has no mana cost ("—").

${STATION_DESIGN_RULES}
Example: ${STATION_DESIGN_EXAMPLE}

OUTPUT RULES:
- A card with two card types keeps ONE in card_type and the other word in supertype, after Legendary/Snow: an Artifact Creature or an Enchantment Creature is card_type "creature" with "Artifact" / "Enchantment" in supertype; a land that is also a creature is card_type "land" with "Creature" in supertype. The card prints the words in their printed order ("Legendary Enchantment Creature — God", "Land Creature — Forest Dryad").
- power/toughness only for creatures, any other card whose supertype includes "Creature" (a creature token, a land creature) and Vehicles; loyalty only for planeswalkers; defense only for battles; otherwise null.
- color_identity must cover every colored mana symbol in the cost AND the rules text.
- art_prompt: 60-100 words, subject + action + environment + lighting + palette. No frames, no text, no copyrighted artist or world names.
- Output ONLY the structured fields. No preamble.`;

function slotLine(slot: DesignSlot, index: number): string {
  const parts: string[] = [`Card ${index + 1}:`];
  if (slot.rarity) parts.push(`rarity ${slot.rarity}.`);
  if (slot.cardType) parts.push(`card_type ${slot.cardType}.`);
  else if (slot.roleHint === "creature") parts.push("prefer a creature.");
  else if (slot.roleHint === "noncreature") parts.push("prefer a noncreature spell or permanent.");
  if (!slot.cardType && slot.avoidTypes && slot.avoidTypes.length > 0) {
    parts.push(`card_type: anything but ${slot.avoidTypes.join(" or ")}.`);
  }
  if (slot.colorHint) parts.push(`color: ${slot.colorHint}.`);
  else if (slot.colorHint === null) parts.push("color: designer's choice (artifact/multicolor welcome).");
  if (slot.note) parts.push(slot.note);
  return parts.join(" ");
}

export function batchPrompt(input: DesignBatchInput): string {
  const lines: string[] = [];
  const themeMax = input.assembled ? ASSEMBLED_PROMPT_MAX : 300;
  const styleMax = input.assembled ? ASSEMBLED_PROMPT_MAX : 200;
  if (input.theme?.trim()) lines.push(`Theme: ${input.theme.trim().slice(0, themeMax)}`);
  if (input.style?.trim()) {
    lines.push(
      `Art & tone style: ${input.style.trim().slice(0, styleMax)} — every art_prompt must explicitly render in this style, and names/flavor should suit it.`,
    );
  }
  // A deck brief (single-card, deck-aware) is far longer than a set/deck
  // blurb; one card per call leaves room for it.
  if (input.context?.trim()) {
    lines.push(input.context.trim().slice(0, input.slots.length === 1 ? 6000 : 1400));
  }
  lines.push(
    `Design exactly ${input.slots.length} card${input.slots.length === 1 ? "" : "s"}:`,
  );
  input.slots.forEach((slot, index) => lines.push(slotLine(slot, index)));
  lines.push(...ownSymbolPromptLines(input.ownSymbols));
  if (input.variety) lines.push(...varietyPromptLines(input.variety));
  if (input.slots.length > 1) {
    lines.push(
      "The cards belong together: shared world, recurring names/factions, and at least one mechanical thread connecting them.",
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Judge → fix
// ---------------------------------------------------------------------------

const JUDGE_SYSTEM = `You are the rules editor for a Magic: The Gathering-style card designer. You receive drafted cards plus lint findings. Fix every ERROR exactly (mana-cost grammar, stat slots per card type, color identity). Address WARNINGS with the lightest possible touch: adjust a cost or stat line for balance flags, modernize templating, add reminder text to unknown keywords — keep each card's concept, name, and feel intact. ${STATION_JUDGE_RULE} Return the corrected cards in the SAME order, complete (every field, changed or not).`;

/** What the judge is told about a saga's rows or a second part. */
const LAYOUT_JUDGE_RULE =
  "A card with `saga` keeps its chapter rows (numbers I, II, III… in order) and rules_text the same chapters as lines; a card with `second_part` keeps it complete — fix its shape the same way as the first part's.";

/** What the judge is told about a double-faced card's back face. */
const DFC_JUDGE_RULE =
  'A card with `back_face` keeps it complete — its own name, type line, rules, stats, colors and art_prompt — and fixes its shape the same way as the front\'s (a back face that prints no mana cost keeps cost ""); a card with `saga` keeps its chapter rows.';

async function judgeRepair(
  flawed: Array<{ card: DesignedCard; issues: LintIssue[] }>,
  layout?: DesignLayout,
  ownSymbols?: readonly DesignOwnSymbol[],
  /** A Class / Case frame's design (TODO 4.5e PR 4), a mutate frame's
   *  (TODO 4.7's mutate) or a fuse card's (TODO 4.7's fuse) is among them:
   *  the judge is told to keep its shape. Absent: the system prompt is
   *  main's. */
  frameGrammar?: { classFrame?: boolean; mutateFrame?: boolean; fuse?: boolean },
): Promise<DesignedCard[] | null> {
  // (The rules in a fixed order, so a Class's alone is the system prompt it
  // always was.)
  const frameRules = [frameGrammar?.classFrame ? CLASS_CASE_JUDGE_RULE : null, frameGrammar?.mutateFrame ? MUTATE_JUDGE_RULE : null].filter(Boolean).join(" ");
  const prompt = [
    ...ownSymbolPromptLines(ownSymbols),
    flawed
      .map(({ card, issues }, index) =>
        [
          // (A Room's right door as the model wrote it — the schema the
          // judge answers in: Room PR 2c.)
          `Card ${index + 1}: ${JSON.stringify(layout === "room" ? roomDesignForJudge(card) : card)}`,
          `Findings: ${issues.map((issue) => `[${issue.field}] ${issue.message}`).join(" | ")}`,
        ].join("\n"),
      )
      .join("\n\n"),
  ].join("\n");
  // The judge keeps each card's type: an emblem only when one is under
  // repair (a fill on an open emblem is a batch of one).
  const allowEmblem = flawed.some(({ card }) => card.card_type === "emblem");
  try {
    // Best-effort: one call (repaired where a machine can), never a second.
    const { object } = await structuredCall(
      "card-design/judge",
      designRepair(allowEmblem, layout),
      (experimental_repairText) =>
        generateObject({
          ...textModelOptions(judgeModel(), 0.2),
          schema: designedCardsSchema(allowEmblem, layout),
          system: layout
            ? `${JUDGE_SYSTEM} ${isAiDfcKind(layout) ? DFC_JUDGE_RULE : layout === "leveler" ? LEVELER_JUDGE_RULE : layout === "prototype" ? PROTOTYPE_JUDGE_RULE : layout === "room" ? ROOM_JUDGE_RULE : LAYOUT_JUDGE_RULE}${frameGrammar?.fuse ? ` ${FUSE_JUDGE_RULE}` : ""}`
            : frameRules
              ? `${JUDGE_SYSTEM} ${frameRules}`
              : JUDGE_SYSTEM,
          prompt,
          experimental_repairText,
        }),
      { attempts: 1 },
    );
    if (object.cards.length !== flawed.length) return null;
    return object.cards as DesignedCard[];
  } catch {
    // Judge is best-effort — autofix below still guarantees shape validity.
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type DesignBatchResult = {
  cards: DesignedCard[];
  report: DesignReport;
};

/** Most cards one structured-output call is asked to emit. A 100-card
 *  Commander deck as a single object is where the plan route would fail
 *  first (output length, then the 300 s budget) — so larger batches are
 *  split into chunks designed IN PARALLEL, each with the full shared context
 *  plus a "part N of M" note. Names are de-duplicated afterwards by the
 *  callers' ensureUniqueTitles pass, which already existed for the
 *  single-call case (the model reuses names it likes even within one call). */
export const DESIGN_CHUNK_SIZE = 25;

/** Split slots into near-equal chunks of at most DESIGN_CHUNK_SIZE, keeping
 *  order (chunk i holds slots [start, end) so indexes map back trivially). */
export function splitDesignSlots<T>(slots: T[], chunkSize = DESIGN_CHUNK_SIZE): T[][] {
  if (slots.length <= chunkSize) return [slots];
  const parts = Math.ceil(slots.length / chunkSize);
  const per = Math.ceil(slots.length / parts);
  const out: T[][] = [];
  for (let start = 0; start < slots.length; start += per) {
    out.push(slots.slice(start, start + per));
  }
  return out;
}

/**
 * Design a batch of cards (1..N). Callers own auth/rate-limit/credits; this
 * function owns quality. Always returns exactly `input.slots.length` cards,
 * each guaranteed lint-error-free (via judge repair, then autofix).
 */
export async function designCards(
  input: DesignBatchInput,
): Promise<DesignBatchResult> {
  const chunks = splitDesignSlots(input.slots);
  if (chunks.length === 1) return designChunk(input);

  const results = await Promise.all(
    chunks.map((slots, index) =>
      designChunk({
        ...input,
        slots,
        context: [
          input.context?.trim() || null,
          `This is part ${index + 1} of ${chunks.length} of ONE larger batch of ${input.slots.length} cards; the other parts are designed separately from the same brief. Keep to this part's ${slots.length} cards, share the world and mechanics, and prefer distinctive names so the parts don't collide.`,
        ]
          .filter(Boolean)
          .join("\n"),
      }),
    ),
  );

  // Stitch back in slot order; report indexes are re-based to the batch.
  let offset = 0;
  const cards: DesignedCard[] = [];
  const report: DesignReport = { judged: false, autofixed: [], warnings: [] };
  for (const result of results) {
    cards.push(...result.cards);
    report.judged = report.judged || result.report.judged;
    report.autofixed.push(...result.report.autofixed.map((i) => i + offset));
    report.warnings.push(
      ...result.report.warnings.map((w) => ({ ...w, index: w.index + offset })),
    );
    offset += result.cards.length;
  }
  return { cards, report };
}

async function designChunk(input: DesignBatchInput): Promise<DesignBatchResult> {
  const allowEmblem = input.slots.some((slot) => slot.cardType === "emblem");
  // A saga or a two-part card (one layout per call: the fills design one
  // card). Every other chunk asks for what it always did.
  const layout = input.slots.find((slot) => slot.layout)?.layout;
  const layoutOf = (index: number) => input.slots[index]?.layout;
  const dfcFrameOf = (index: number) => input.slots[index]?.dfcFrame;
  // A Class / Case frame's design (TODO 4.5e PR 4), the mutate frame's
  // (TODO 4.7's mutate) or a fuse card's (TODO 4.7's fuse — a split design
  // alone): its own spelling, lint, repair and judge rule. Every other slot:
  // none.
  const grammarOf = (index: number): FrameGrammar => {
    const slot = input.slots[index];
    if (slot?.classFrame) return { classFrame: slot.classFrame };
    if (slot?.mutateFrame) return { mutateFrame: true };
    return slot?.layout === "split" && slot.fuse ? { fuse: true } : {};
  };
  // An answer outside the schema is repaired where a machine can, else the
  // design is asked for once more (lib/ai/structured-output.ts); a second
  // miss throws AiOutputError, whose message is the client's.
  const { object } = await structuredCall("card-design/design", designRepair(allowEmblem, layout), (experimental_repairText) =>
    generateObject({
      ...textModelOptions(designModel(), 0.9),
      schema: designedCardsSchema(allowEmblem, layout),
      system: SYSTEM_PROMPT,
      prompt: batchPrompt(input),
      experimental_repairText,
    }),
  );

  // Trim/pad drift: the model occasionally overshoots the requested count.
  // (A saga's rules text is its rows: written from them before the lint.)
  let cards = (object.cards as DesignedCard[])
    .slice(0, input.slots.length)
    .map((card, index) => normalizeDesign(card, layoutOf(index), grammarOf(index)));

  // The maker's own symbols (new pips PR 6): none = main's lint.
  const meanings = designSymbolMeanings(input.ownSymbols);
  const lintAt = (card: DesignedCard, index: number) => lintDesign(card, layoutOf(index), dfcFrameOf(index), meanings, grammarOf(index));

  // ---- Lint ----
  let lints = cards.map(lintAt);
  const flawedIndexes = lints
    .map((lint, index) => ({ lint, index }))
    .filter(({ lint }) => lint.errors.length > 0 || lint.warnings.length > 0)
    .map(({ index }) => index);

  // ---- Judge repair (one pass, only the flawed cards) ----
  let judged = false;
  if (flawedIndexes.length > 0) {
    judged = true;
    const repaired = await judgeRepair(
      flawedIndexes.map((index) => ({
        card: cards[index],
        issues: [...lints[index].errors, ...lints[index].warnings],
      })),
      layout,
      input.ownSymbols,
      flawedIndexes.some((index) => grammarOf(index).classFrame || grammarOf(index).mutateFrame || grammarOf(index).fuse)
        ? {
            classFrame: flawedIndexes.some((index) => grammarOf(index).classFrame) || undefined,
            mutateFrame: flawedIndexes.some((index) => grammarOf(index).mutateFrame) || undefined,
            fuse: flawedIndexes.some((index) => grammarOf(index).fuse) || undefined,
          }
        : undefined,
    );
    if (repaired) {
      cards = cards.map((card, index) => {
        const repairIndex = flawedIndexes.indexOf(index);
        return repairIndex === -1 ? card : normalizeDesign(repaired[repairIndex]!, layoutOf(index), grammarOf(index));
      });
      lints = cards.map(lintAt);
    }
  }

  // ---- A symbol the designer wasn't given, still there: replaced ----
  // (lib/ai/own-symbols.ts — the save would refuse it after the picture.) A
  // design that names none is the same object, its lint unchanged.
  cards = cards.map((card, index) => {
    const kept = withoutUnknownSymbols(card, meanings);
    if (kept !== card) lints[index] = lintAt(kept, index);
    return kept;
  });

  // ---- Autofix any surviving hard errors ----
  const autofixed: number[] = [];
  cards = cards.map((card, index) => {
    if (lints[index].errors.length === 0) return card;
    autofixed.push(index);
    return autofixDesign(card, layoutOf(index), dfcFrameOf(index), meanings, grammarOf(index));
  });

  const finalLints = cards.map(lintAt);
  return {
    cards,
    report: {
      judged,
      autofixed,
      warnings: finalLints
        .map((lint, index) => ({
          index,
          title: cards[index].title,
          issues: lint.warnings,
        }))
        .filter((entry) => entry.issues.length > 0),
    },
  };
}

// ---------------------------------------------------------------------------
// Title uniqueness — the model happily reuses a name it liked (including
// names already in the target deck/set). Detect collisions against the
// reserved list AND within the batch, ask the judge for fresh names, and
// fall back to a mechanical numeral suffix if it still collides.
// ---------------------------------------------------------------------------

const RENAME_SYSTEM = `You rename ORIGINAL Magic: The Gathering-style cards whose names collide with existing cards. For each card, invent a NEW original name that fits its mechanics and flavor but is clearly different from every reserved name. Never use published Magic card names, Wizards-owned proper nouns, or real-world brands. Return the new names in the SAME order.`;

const ROMAN = ["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export async function ensureUniqueTitles<T extends { title: string; rules_text: string }>(
  cards: T[],
  reservedNames: Iterable<string>,
): Promise<{ cards: T[]; renamed: number }> {
  const reserved = new Set<string>();
  for (const name of reservedNames) reserved.add(name.trim().toLowerCase());

  const collides = (list: T[]): number[] => {
    const used = new Set(reserved);
    const out: number[] = [];
    list.forEach((card, index) => {
      const key = card.title.trim().toLowerCase();
      if (used.has(key)) out.push(index);
      else used.add(key);
    });
    return out;
  };

  let result = [...cards];
  const initialCollisions = collides(result);
  if (initialCollisions.length === 0) return { cards, renamed: 0 };

  // One judge pass for fresh, flavor-appropriate names.
  try {
    const allNames = new Set(reserved);
    for (const card of result) allNames.add(card.title.trim().toLowerCase());
    const titlesSchema = z.object({ titles: z.array(clampedText(80)).min(1) }).strict();
    // Best-effort (the numeral sweep below backs it): one call, repaired.
    const { object } = await structuredCall(
      "card-design/rename",
      repairStructuredText(titlesSchema),
      (experimental_repairText) =>
        generateObject({
          ...textModelOptions(judgeModel(), 0.9),
          schema: titlesSchema,
          system: RENAME_SYSTEM,
          prompt: [
            `Reserved names (do NOT use any of these):\n${[...allNames].join(", ")}`,
            `Cards needing new names:`,
            ...initialCollisions.map(
              (index, n) =>
                `${n + 1}. "${result[index].title}" — ${result[index].rules_text.slice(0, 160)}`,
            ),
          ].join("\n"),
          experimental_repairText,
        }),
      { attempts: 1 },
    );
    initialCollisions.forEach((cardIndex, n) => {
      const fresh = object.titles[n]?.trim();
      if (fresh) result[cardIndex] = { ...result[cardIndex], title: fresh };
    });
  } catch {
    // fall through to the mechanical suffix below
  }

  // Deterministic sweep: anything still colliding (judge failed, or judge
  // itself reused a name) gets a numeral suffix — ugly but never wrong.
  const used = new Set(reserved);
  result = result.map((card) => {
    const base = card.title.trim();
    let title = base;
    let key = title.toLowerCase();
    let n = 0;
    while (used.has(key) && n < ROMAN.length) {
      title = `${base} ${ROMAN[n]}`;
      key = title.toLowerCase();
      n += 1;
    }
    used.add(key);
    return title === card.title ? card : { ...card, title };
  });

  return { cards: result, renamed: initialCollisions.length };
}

export type SingleCardOptions = {
  theme?: string;
  style?: string;
  cardType?: CardType;
  rarity?: Rarity;
  colorHint?: ColorIdentity;
  /** Extra prose — the deck brief when the card is designed for a deck
   *  (lib/ai/deck-brief.ts). */
  context?: string;
  /** A fresh spark + recent titles (lib/ai/design-variety.ts). */
  variety?: DesignVariety;
  /** Types the design must not come back as (no published frame yet). */
  avoidTypes?: readonly CardType[];
  /** The maker's own live symbols (new pips PR 6; DesignBatchInput). */
  ownSymbols?: readonly DesignOwnSymbol[];
};

/** Design one card. Used by the random-card flow and the options dialog. */
export async function designSingleCard(
  options: SingleCardOptions = {},
): Promise<{ card: DesignedCard; report: DesignReport }> {
  const { cards, report } = await designCards({
    theme: options.theme,
    style: options.style,
    context: options.context,
    variety: options.variety,
    ...(options.ownSymbols && options.ownSymbols.length > 0 ? { ownSymbols: options.ownSymbols } : {}),
    slots: [
      {
        cardType: options.cardType,
        rarity: options.rarity,
        colorHint: options.colorHint,
        avoidTypes: options.avoidTypes,
        note: options.context
          ? "The one card this deck is missing — see the deck brief above."
          : options.theme || options.style || options.cardType
            ? undefined
            : "No steering — surprise the user with a creative, well-rounded design.",
      },
    ],
  });
  return { card: cards[0], report };
}
