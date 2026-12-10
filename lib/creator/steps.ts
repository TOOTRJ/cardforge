// Pure, React-free panel model for the card-creator editor. Kept side-effect
// free so it's unit-testable under the node test env and so both the client
// form and the tests derive the SAME panel list from the same rules.
//
// The editor is FRAME-AWARE: what each panel renders depends on the chosen
// frame template + card type + whether a back face exists. Field→panel
// routing is derived from the panel defs (no hand-kept map to drift).

import type { CardType, FrameTemplate } from "@/types/card";
import type { FormValues } from "@/lib/creator/form-types";
import {
  normalizeFrameTemplate,
  showsDefense,
  showsLoyalty,
  showsPowerToughness,
} from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import {
  KIND_DEFS,
  dfcLayoutForKind,
  rowsKindOf,
  templatePaintsSecondFace,
  type CardKind,
} from "@/lib/creator/card-kinds";

export type StepKey =
  | "card"
  | "identity"
  | "text"
  | "seticon"
  | "subscriber"
  | "publish";

/** Old step keys (pre-compaction) → their new home, so bookmarked/redirect
 *  `?step=` URLs keep resolving. */
export const LEGACY_STEP_ALIASES: Record<string, StepKey> = {
  kind: "card",
  frame: "card",
  pips: "identity",
  art: "identity",
};

export type StepContext = {
  template: FrameTemplate | string | undefined;
  cardType: CardType | "" | null | undefined;
  hasBackFace: boolean;
  /** Derived via kindFromCard(cardType, template) — the wizard-level "what
   *  am I making" that drives step visibility and per-kind panel config. */
  kind: CardKind;
  /** Edit / remix of an existing card: the structural fields (type, frame,
   *  variation, colour, type line, finish) are LOCKED, so the Card step is
   *  not offered at all — a saved card can't be turned into a bad one by
   *  changing what it structurally is (owner decision 2026-09-16). */
  revise?: boolean;
};

export type StepDef = {
  key: StepKey;
  /** Display label (see stepLabel()). */
  label: string;
  /** Short helper shown under the panel label on mobile. */
  description: string;
  /** Form fields this panel owns — drives per-panel validation + error routing. */
  fields: (keyof FormValues)[];
  /** Whether this panel appears for the given context. */
  isVisible: (ctx: StepContext) => boolean;
};

const always = () => true;

// ---------------------------------------------------------------------------
// Frame-derived predicates (thin wrappers so the form + tests agree).
// ---------------------------------------------------------------------------

/** True when the frame is the Adventure frame (its second "face" is the inline
 *  adventure spell, sourced from the back-face content). */
export function isAdventureFrame(
  template: FrameTemplate | string | undefined,
): boolean {
  return getFrameProfile(normalizeFrameTemplate(template)).adventure != null;
}

/** True when the frame has an INTRINSIC second face drawn from the back-face
 *  content (Adventure's storybook page, or a flip/split/aftermath rotated face).
 *  Such frames always show the back-face/layout panel — the second face isn't
 *  optional, it's part of the frame. Thin alias of the shared profile-derived
 *  predicate (card-kinds.ts) so this and KIND_DEFS.inlineSecondFace can never
 *  disagree. */
export function hasInlineBackFace(
  template: FrameTemplate | string | undefined,
): boolean {
  return templatePaintsSecondFace(template);
}

/** True when the frame paints no mana cost (tokens, some lands), so the cost
 *  field should be hidden. */
export function hidesCost(
  template: FrameTemplate | string | undefined,
): boolean {
  return getFrameProfile(normalizeFrameTemplate(template)).hideCost === true;
}

/** Which stat inputs are relevant for a card type — P/T vs loyalty vs defense.
 *  Mirrors the renderer's gating so the form never shows a stat the card can't
 *  display. Subtypes matter too: Vehicles/Spacecraft print P/T without being
 *  creatures — and a token's supertype: only a Creature token has a P/T (a
 *  Treasure has none, TODO 3b.15). */
export function statVisibility(
  cardType: CardType | "" | null | undefined,
  subtypes?: readonly string[] | null,
  supertype?: string | null,
): {
  pt: boolean;
  loyalty: boolean;
  defense: boolean;
} {
  const ct = (cardType || null) as CardType | null;
  return {
    pt: showsPowerToughness(ct, subtypes, supertype),
    loyalty: showsLoyalty(ct),
    defense: showsDefense(ct),
  };
}

// ---------------------------------------------------------------------------
// Panel definitions (declaration order = display order).
// ---------------------------------------------------------------------------

const STEP_DEFS: StepDef[] = [
  {
    // Everything that decides what the card IS: the type (incl. the
    // structural layouts — users just pick "Saga", they don't need to know
    // it's structurally different), the frame across every era + showcase,
    // and the frame's color. Each lives in its own collapsible so the step
    // stays compact; sensible defaults (Creature / M15 standard / colorless)
    // mean a user can skip straight past it.
    key: "card",
    label: "Card",
    description: "Type, frame & color",
    fields: ["card_type", "frame_style", "color_identity"],
    // Create only — see StepContext.revise.
    isVisible: (ctx) => !ctx.revise,
  },
  {
    // Who the card is: name (+ the type line under "More options") and the
    // artwork, with the inline second-face editor under the art block's
    // "More options". Rarity and cost moved to Text & stats (owner
    // decision 2026-09-16) so this step is name + picture.
    key: "identity",
    label: "Identity",
    description: "Name & art",
    fields: [
      "title",
      "nickname",
      "supertype",
      "subtypes_text",
      "game_system_id",
      "artist_credit",
      "art_url",
      "art_position",
      "has_back_face",
      "back_face",
    ],
    isVisible: always,
  },
  {
    // Everything printed in ink: the mana cost (the pips panel hides itself
    // for cost-less frames), rarity, rules + flavor and the front face's
    // stats (P/T for creatures/tokens, loyalty for planeswalkers, defense
    // for battles). Stats are gated inside the panel by card type; the step
    // itself is always present.
    key: "text",
    label: "Text & stats",
    description: "Cost, rarity, rules & numbers",
    fields: [
      "cost",
      "rarity",
      "rules_text",
      "loyalty_abilities",
      "saga_intro",
      "saga_chapters",
      // The saga creature's box (TODO 4.5d).
      "saga_creature_text",
      "flavor_text",
      "power",
      "toughness",
      "loyalty",
      "defense",
    ],
    isVisible: always,
  },
  {
    // The set symbol printed on the type line — a direct card field: a
    // preset Keyrune glyph, an uploaded image, or the default PipGlyph mark,
    // rarity-tinted either way — and, since TODO 4.9a, the collector
    // fields beside it: the PRINTED set code, the collector number and the
    // printing's language (cards.set_code / collector_number / lang).
    // Nothing draws those yet (4.9b's collector line is opt-in per card);
    // the Scryfall import fills them, and the step offers "Fill from the
    // printing" on an imported card that still has none. The key stays
    // "seticon" so bookmarked `?step=` URLs keep resolving.
    key: "seticon",
    label: "Set & collector info",
    description: "Set symbol, set code, number & language",
    fields: ["set_icon_url", "set_icon_code", "set_code", "collector_number", "lang"],
    isVisible: always,
  },
  {
    // Paid perks that touch THIS card (owner decision 2026-09-17): the
    // footer mark on downloads (removed by default), the watermark choice on
    // creatures/spells, and the custom-frames veil. Free accounts get the
    // same step as an upsell, so the step is always present.
    key: "subscriber",
    label: "Subscriber",
    description: "Footer mark, watermark & more",
    fields: ["footer_text"],
    isVisible: always,
  },
  {
    // Finish/treatment (frame_style.finish — error routing stays with the
    // Card panel, frame_style's primary owner, so it isn't listed here) plus
    // visibility, set, tags, save.
    key: "publish",
    label: "Publish",
    description: "Finish, visibility & save",
    fields: ["visibility", "slug", "source_scryfall_id", "tags_text", "watermark"],
    isVisible: always,
  },
];

// ---------------------------------------------------------------------------
// Public API.
// ---------------------------------------------------------------------------

/** The ordered list of panels visible for the given context. */
/** The fixed panel order — visibility filters this list, never reorders it.
 *  Useful for resolving a panel key from a URL before context is known. */
export const STEP_ORDER: StepKey[] = STEP_DEFS.map((s) => s.key);

export function visibleSteps(ctx: StepContext): StepDef[] {
  return STEP_DEFS.filter((step) => step.isVisible(ctx));
}

/** The display label for a panel. Static now that the back face lives inside
 *  the Identity step; kept as a function so callers don't need to change. */
export function stepLabel(step: StepDef): string {
  return step.label;
}

/** Map every owned field to its panel key, derived from the defs. Used to
 *  route a server validation error to the right panel. Note frame_style maps
 *  to "card" even though the finish now lives on the Publish step (the Card
 *  panel is the primary owner). */
export function buildFieldToStep(
  steps: StepDef[] = STEP_DEFS,
): Map<keyof FormValues, StepKey> {
  const map = new Map<keyof FormValues, StepKey>();
  for (const step of steps) {
    for (const field of step.fields) {
      if (!map.has(field)) map.set(field, step.key);
    }
  }
  return map;
}

/** Route a (possibly nested, e.g. "back_face.title") field name to a visible
 *  panel index, falling back to the last (publish) panel. */
export function stepIndexForField(
  fieldName: string,
  steps: StepDef[],
): number {
  const root = fieldName.split(".")[0] as keyof FormValues;
  const fieldToStep = buildFieldToStep(steps);
  const key = fieldToStep.get(root);
  const idx = key ? steps.findIndex((s) => s.key === key) : -1;
  return idx >= 0 ? idx : steps.length - 1;
}

// ---------------------------------------------------------------------------
// Per-kind panel configuration — which inputs the Identity (art) and Text
// steps render. Pure config consumed by the panels; the structured
// loyalty/saga editors are live, and "standard" panels ignore variants
// they don't know.
// ---------------------------------------------------------------------------

export type KindPanelConfig = {
  /** Art inputs the Identity step renders. "second" = the inline second face's own
   *  art window (split/aftermath halves each show their own illustration;
   *  flip and adventure share the front art). */
  artSlots: Array<"front" | "second">;
  /** Which rules editor the Text step renders for the front face.
   *  "loyalty" = the planeswalker ability-row editor; "saga" = the chapter
   *  editor; the rest use the standard rules textarea. */
  textVariant: "standard" | "loyalty" | "saga" | "adventure" | "split" | "flip";
  /** The frame paints an intrinsic second face — or the kind is a
   *  double-faced card whose back is intrinsic to it (TODO 5.2) —
   *  has_back_face is forced on and the back-face editor presents "clear",
   *  never "remove". */
  forcedBackFace: boolean;
};

export function panelConfigFor(ctx: StepContext): KindPanelConfig {
  const kind = ctx.kind;
  // (A double-faced card whose FRONT face is a planeswalker edits its rows
  // as the Planeswalker kind does — TODO 5.13d, rowsKindOf: keyed by the
  // face type, never the kind alone.)
  const textVariant =
    kind === "saga" || kind === "adventure" || kind === "flip"
      ? kind
      : rowsKindOf(kind, ctx.cardType) === "planeswalker"
        ? ("loyalty" as const)
        : kind === "split" || kind === "aftermath" || kind === "room"
          ? ("split" as const)
          : ("standard" as const);
  return {
    artSlots:
      kind === "split" || kind === "aftermath" ? ["front", "second"] : ["front"],
    textVariant,
    forcedBackFace: KIND_DEFS[kind].inlineSecondFace || dfcLayoutForKind(kind) !== null,
  };
}
