import "server-only";

import { designCards } from "@/lib/ai/card-design";
import { designSymbolMeanings, type DesignOwnSymbol } from "@/lib/ai/own-symbols";
import {
  fillPromptNote,
  pickFillResult,
  type CardFillField,
  type CardFillLocked,
  type CardFillResult,
  type CardFillSteer,
  type DesignedLike,
} from "@/lib/ai/card-fill-shared";
import {
  emptyStationTiers,
  mergeStationFill,
  repairStationText,
  StationGapUnfilledError,
  stationGapsLeftEmpty,
  stationWordOf,
} from "@/lib/ai/station-design";
import { LevelerTextUnfitError, levelerFillRefusal, levelerFillText } from "@/lib/ai/leveler-design";
import { PrototypeTextUnfitError, prototypeFillColors, prototypeFillText } from "@/lib/ai/prototype-design";
import { mergeMutateFill } from "@/lib/cards/mutate";
import { ClassCaseTextUnfitError, classCaseFillRefusal, classCaseFillText, type ClassCaseSections } from "@/lib/ai/class-case-design";
import { mergeFuseFill } from "@/lib/ai/fuse-design";
import { withoutRoomReminder } from "@/lib/ai/room-design";
import type { DesignVariety } from "@/lib/ai/design-variety";
import { fillSecondPartOf, secondPartPinNote, type AiLayoutKind, type SecondPartDesign } from "@/lib/ai/layout-design";
import { isAiDfcKind, type AiDfcKind, type BackFaceDesign, type DfcDesignFrame } from "@/lib/ai/dfc-design";
import type { CardType, ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// Per-field card design — the server half of the creator's "fill" flow. The
// shared design engine (lint + judge + autofix) designs a COMPLETE card
// around the pinned values; only the wanted fields are kept.
// ---------------------------------------------------------------------------

export type DesignCardFillInput = {
  want: readonly CardFillField[];
  locked: CardFillLocked;
  steer: CardFillSteer;
  theme?: string;
  style?: string;
  /** Deck brief for deck-aware design (Pro). */
  context?: string;
  colorHint?: ColorIdentity;
  /** A fresh spark + the user's recent titles (lib/ai/design-variety.ts). */
  variety?: DesignVariety;
  /** Types a generated card type must not be (no published frame yet). */
  avoidTypes?: readonly CardType[];
  /** Frame-first design (lib/ai/frame-brief.ts): the frame the maker
   *  picked, as the designer reads it. Absent on every other fill. */
  frameBrief?: string;
  /** The theme / style were assembled from the dialog's presets. */
  assembled?: boolean;
  /** A saga or a two-part card (the AI dialog, PR 2): the design writes
   *  its chapter rows or its second part (lib/ai/layout-design.ts). The
   *  shape is in `frameBrief`. A double-faced kind (PR 3) writes its back
   *  face (lib/ai/dfc-design.ts) — handed back as `back_face`, which the
   *  plan judges and pours into the fill. Absent on every other fill. */
  layout?: AiLayoutKind | AiDfcKind;
  /** A double-faced kind's frame as the plan's fit reads it (TODO 5.11a:
   *  the lint and the autofix judge a colourless back with its tick). */
  dfcFrame?: DfcDesignFrame;
  /** The maker's own live symbols (new pips PR 6, lib/ai/own-symbols.ts):
   *  only while the tool is open to them. */
  ownSymbols?: readonly DesignOwnSymbol[];
  /** The design is for a Class / Case frame the maker PICKED (TODO 4.5e PR
   *  4, frame-first: its brief is in `frameBrief`) — linted and judged in
   *  print's grammar (DesignSlot.classFrame). A fill of the rules text of a
   *  card already on one reads `locked.class_text` / `case_text` instead. */
  classFrame?: ClassCaseSections;
  /** The design is for the MUTATE frame the maker PICKED (TODO 4.7's
   *  mutate, its AI PR — owner Q8 (a), frame-first: its brief is in
   *  `frameBrief`) — linted and judged in the frame's grammar
   *  (DesignSlot.mutateFrame). A fill of the rules text of a card already on
   *  it keeps its own Mutate line (`locked.mutate_text`) and is told nothing
   *  of the shape, as before (the fill writes the box). */
  mutateFrame?: boolean;
  /** A split design for the FUSE frame (TODO 4.7's fuse: the frame picked in
   *  the AI dialog, or the dress the card wears — layoutDesignTemplate): its
   *  brief is in `frameBrief`; linted, repaired and judged for each half's
   *  Fuse line (DesignSlot.fuse). With `layout: "split"` alone. */
  fuse?: boolean;
};

/** The Class / Case text a fill of the rules text keeps (TODO 4.5e PR 4):
 *  the card's own and its grammar — or null for any other fill. */
function keptClassCaseText(input: DesignCardFillInput): { text: string; sections: ClassCaseSections } | null {
  if (!input.want.includes("rules_text")) return null;
  if (input.locked.class_text !== undefined) return { text: input.locked.class_text, sections: "levels" };
  if (input.locked.case_text !== undefined) return { text: input.locked.case_text, sections: "solve" };
  return null;
}

/**
 * The rules text a fill hands back for a Spacecraft / Planet (TODO 4.27a,
 * PR 3) — the designed text for every other card, untouched.
 *
 * The design engine lints the card the MODEL returned; a fill keeps only the
 * wanted fields and the rest is the form's — so the card that is really
 * being written is the pinned identity with the designed text. That card is
 * put into the printed tier shape here (repairStationText: the autofix of
 * lib/ai/mtg-rules.ts, on the identity the form holds), and where the form's
 * text already has tiers, a tier left empty is the only line written
 * (mergeStationFill).
 */
function stationFillRules(input: DesignCardFillInput, designed: DesignedLike, text: string): string {
  const wantsType = input.want.includes("card_type");
  const wantsStats = input.want.includes("stats");
  const card = {
    card_type: (wantsType ? designed.card_type : input.locked.card_type) ?? designed.card_type,
    subtypes: (wantsType ? designed.subtypes : input.locked.subtypes) ?? designed.subtypes,
    rules_text: text,
    power: wantsStats ? designed.power : (input.locked.power ?? null),
    toughness: wantsStats ? designed.toughness : (input.locked.toughness ?? null),
  };
  if (!stationWordOf(card)) return text;
  const current = input.locked.station_text;
  if (current && emptyStationTiers(current).length > 0) {
    const merged = mergeStationFill(current, text);
    // The gap the maker left is what this fill was asked for: came back
    // unwritten, the fill is refused HERE — at plan time, before the job
    // (and its one credit) exists (owner 2026-10-14).
    const left = stationGapsLeftEmpty(current, merged);
    if (left.length > 0) {
      throw new StationGapUnfilledError(left.length, input.want.some((field) => field !== "rules_text"));
    }
    return merged;
  }
  return repairStationText(card);
}

export async function designCardFill(
  input: DesignCardFillInput,
): Promise<{ fields: CardFillResult; art_prompt: string; second_part?: SecondPartDesign | null; back_face?: BackFaceDesign | null }> {
  const wantsType = input.want.includes("card_type");
  const wantsRarity = input.want.includes("rarity");
  const wantsColors = input.want.includes("color_identity");
  // A card on the leveler frame whose own levels are in a shape the fill
  // won't guess at (TODO 4.5e, PR 2: one LEVEL line, three or more, one with
  // no P/T line) — refused HERE, before the AI is asked and before the job
  // (and its credit) exists: the fill never rewrites or drops a line of them.
  if (input.want.includes("rules_text") && input.locked.leveler_text !== undefined) {
    const others = input.want.some((field) => field !== "rules_text");
    const refusal = levelerFillRefusal(input.locked.leveler_text, others);
    if (refusal) throw new LevelerTextUnfitError(others, refusal);
  }
  // …and a card on a Class / Case frame whose own structure is a shape the
  // fill won't guess at (TODO 4.5e PR 4, owner Q6 (a): one level line, three
  // or more, a Case with one section of the two) — refused HERE, before the
  // AI is asked and before the job (and its credit) exists.
  const kept = keptClassCaseText(input);
  if (kept) {
    const others = input.want.some((field) => field !== "rules_text");
    const refusal = classCaseFillRefusal(kept.text, kept.sections, others);
    if (refusal) throw new ClassCaseTextUnfitError(kept.sections, others, refusal);
  }
  // The grammar the design is held to: the frame picked, else the card's own.
  const classFrame = input.classFrame ?? kept?.sections;
  const { cards } = await designCards({
    theme: input.theme,
    style: input.style,
    context: input.context,
    variety: input.variety,
    ...(input.assembled ? { assembled: true } : {}),
    ...(input.ownSymbols && input.ownSymbols.length > 0 ? { ownSymbols: input.ownSymbols } : {}),
    slots: [
      {
        cardType: wantsType ? input.steer.card_type : input.locked.card_type,
        avoidTypes: wantsType ? input.avoidTypes : undefined,
        rarity: wantsRarity ? input.steer.rarity : input.locked.rarity,
        colorHint:
          input.colorHint ??
          (!wantsColors ? input.locked.color_identity?.[0] : undefined),
        note: input.frameBrief
          ? [fillPromptNote(input.locked, input.want), input.frameBrief, input.layout && !isAiDfcKind(input.layout) ? secondPartPinNote(input.locked.back_face) : null]
              .filter(Boolean)
              .join(" ")
          : fillPromptNote(input.locked, input.want),
        ...(input.layout ? { layout: input.layout } : {}),
        ...(input.dfcFrame ? { dfcFrame: input.dfcFrame } : {}),
        ...(classFrame ? { classFrame } : {}),
        ...(input.mutateFrame && !classFrame ? { mutateFrame: true } : {}),
        ...(input.fuse && input.layout === "split" ? { fuse: true } : {}),
      },
    ],
  });
  const designed = cards[0];
  const fields = pickFillResult(designed, input.want);
  if (fields.rules_text !== undefined) {
    fields.rules_text = stationFillRules(input, designed, fields.rules_text);
    // A card on the leveler frame (TODO 4.5e, PR 2): the text in the
    // leveler's shape, its two levels kept; out of shape, the fill is
    // refused HERE — at plan time, before the job (and its credit) exists.
    if (input.locked.leveler_text !== undefined) {
      const text = levelerFillText(input.locked.leveler_text, fields.rules_text);
      if (text === null) throw new LevelerTextUnfitError(input.want.some((field) => field !== "rules_text"));
      fields.rules_text = text;
    }
    // A card on the Prototype frame (TODO 4.7, the frame's AI PR): its own
    // Prototype line kept byte for byte and the box written under it — or,
    // with no line yet, a whole prototype's text; out of shape, the fill is
    // refused HERE, at plan time, before the job (and its credit) exists.
    // A colour the fill writes is the prototype's (owner decision 3).
    if (input.locked.prototype_text !== undefined) {
      const text = prototypeFillText(input.locked.prototype_text, fields.rules_text);
      if (text === null) throw new PrototypeTextUnfitError(input.want.some((field) => field !== "rules_text"));
      fields.rules_text = text;
      if (fields.color_identity !== undefined) fields.color_identity = prototypeFillColors(text, fields.color_identity);
    }
    // A card on the mutate frame (TODO 4.7's mutate): its own Mutate line
    // kept character for character, the fill written as the box under it —
    // HERE, so the fill's receipt is the text the creator receives.
    if (input.locked.mutate_text !== undefined) fields.rules_text = mergeMutateFill(input.locked.mutate_text, fields.rules_text);
    // A card on the fuse dress (TODO 4.7's fuse): its own Fuse line kept
    // byte for byte and the effect written above it — print's line where it
    // has none — HERE, so the fill's receipt is the text the creator
    // receives and the bar never empties.
    if (input.locked.fuse_text !== undefined) fields.rules_text = mergeFuseFill(input.locked.fuse_text, fields.rules_text);
    // A Room's left door (Room PR 2c): never the unlock reminder — the
    // frame prints it once — taken out HERE, so the fill's receipt is the
    // text the creator receives.
    if (input.locked.room_door) fields.rules_text = withoutRoomReminder(fields.rules_text);
    // A card on a Class / Case frame (TODO 4.5e PR 4, owner Q6 (a)): its own
    // structure kept byte for byte and its parts written — or, with none yet,
    // a whole text in print's shape; out of shape, the fill is refused HERE,
    // at plan time, before the job (and its credit) exists.
    if (kept) {
      const text = classCaseFillText(kept.text, kept.sections, fields.rules_text, designSymbolMeanings(input.ownSymbols));
      if (text === null) throw new ClassCaseTextUnfitError(kept.sections, input.want.some((field) => field !== "rules_text"));
      fields.rules_text = text;
    }
  }
  if (input.layout && isAiDfcKind(input.layout)) {
    // A double-faced card's back (PR 3): the plan judges it and writes the
    // fill's back_face from it, with the colour its gate stores.
    return { fields, art_prompt: designed.art_prompt, back_face: designed.back_face ?? null };
  }
  if (input.layout) {
    // A saga's rows are its rules text (written from them by the engine);
    // a two-part card's second part goes to the creator's back_face paths.
    if (input.layout !== "saga" && designed.second_part) {
      fields.back_face = fillSecondPartOf(input.layout, designed.second_part, input.want, input.locked.back_face);
    }
    return { fields, art_prompt: designed.art_prompt, second_part: designed.second_part ?? null };
  }
  return { fields, art_prompt: designed.art_prompt };
}
