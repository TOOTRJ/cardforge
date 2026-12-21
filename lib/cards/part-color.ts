// ---------------------------------------------------------------------------
// Each part in its own colour (TODO 4.26; docs/FRAMES.md "Each part in its
// own colour").
//
// A two-part card prints its SECOND part in that part's own colour: split's
// right half and aftermath's lower part are their colour's master past a
// hard seam (FrameProfile.partColorSeam — components/cards/frame-layer.tsx
// partColorSplitFor), and the Prepare spell's page is its colour's page (a
// `partPage` overlay slot — lib/cards/anatomy.ts partPageKeyOf). The second
// part's colour is card data, `back_face.color_identity` (absent or empty:
// the card's own colour), and the look is an ADDITION, opt-in per card:
// drawn only with `frame_style.partColor === true` — a new card starts on,
// an import follows its printing (on, its parts' colours from their costs),
// and a card stored before it keeps its look until its owner switches it on
// (owner rule 2026-09-29: no sweep, no badge).
//
// This module is the colour's DEFAULT: what a part's cost says, the one
// rule the import and the creator's follow share. Pure and client-safe.
// ---------------------------------------------------------------------------

import { canonicalColorSequence } from "@/lib/cards/mana-order";
import { anatomyOn, frameAnatomyOf, isPartColorList, pairColorIdentity, twoColorFromCost, type FrameAnatomyStyle, type TwoColorPair } from "@/lib/cards/anatomy";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { dungeonGateColors, pickFrameColorKey, plainLandMasterDrawn } from "@/lib/cards/frame-color-key";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

const LETTER_WORD: Record<string, ColorIdentity> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};

/** The WUBRG letters a cost's coloured pips name, in WUBRG order: {W} → W,
 *  a hybrid {W/U} both, a twobrid {2/W} and a Phyrexian {W/P} their one
 *  colour; generic, {X}, {C} and {S} none. */
function costLetters(cost: string | null | undefined): string[] {
  const letters = new Set<string>();
  for (const [, inner] of (cost ?? "").matchAll(/\{([^{}]+)\}/g)) {
    for (const part of inner.toUpperCase().split("/")) {
      const letter = part.trim();
      if (letter in LETTER_WORD) letters.add(letter);
    }
  }
  return "WUBRG".split("").filter((l) => letters.has(l));
}

/**
 * A part's colour as its cost says (the default the import stores and the
 * creator fills): one colour → that colour; two → the PAIR in printed order
 * (a pair page or seam's two colours — the dress follows the cost: an
 * all-hybrid cost the hybrid's, else the gold-split); three or more →
 * ["multicolor"] (gold); none (a colourless or cost-less part) → [] — the
 * part prints in the card's own colour.
 */
export function partColorFromCost(cost: string | null | undefined): ColorIdentity[] {
  const letters = costLetters(cost);
  if (letters.length === 0) return [];
  if (letters.length === 1) return [LETTER_WORD[letters[0]!]!];
  if (letters.length === 2) {
    const pair = twoColorFromCost(cost) as TwoColorPair | null;
    if (pair) return pairColorIdentity(pair);
    const ordered = canonicalColorSequence(letters);
    return ordered.split("").map((l) => LETTER_WORD[l]!);
  }
  return ["multicolor"];
}

/** True when `template` draws a second part in its own colour (a seam or a
 *  page) — where the creator offers the switch and the second part's
 *  colour row. */
export function drawsPartColor(template: FrameTemplate | string | null | undefined): boolean {
  return frameAnatomyOf(template).partColor === true;
}

/** Two identities name the same colour (order-free). */
export function samePartColor(a: readonly ColorIdentity[] | null | undefined, b: readonly ColorIdentity[] | null | undefined): boolean {
  const x = [...(a ?? [])].sort().join(",");
  const y = [...(b ?? [])].sort().join(",");
  return x === y;
}

/**
 * The colour a card's FRAME is verified in (TODO 4.26, M2): on a seam
 * frame with the look on, its first part's own colour where it names one
 * (`frame_style.firstPartColor` — the master the first half paints); else
 * the card's colour. The ONE answer the save's frame gate and the landings
 * read, so a card is gated on the masters it draws.
 */
export function frameGateColors(
  template: FrameTemplate | string | null | undefined,
  frameStyle: FrameAnatomyStyle | null | undefined,
  colors: readonly ColorIdentity[] | null | undefined,
): readonly ColorIdentity[] | null | undefined {
  const profile = getFrameProfile(template ?? undefined);
  // A dungeon (TODO 4.86, decision Q5): its frame is drawn, gated and
  // verified in its stone's tone (dungeonGateColors: stone `c`, slate `u`,
  // moss `g`, amethyst `b`) — the card is colourless in its data.
  if (profile.dungeon) return dungeonGateColors(frameStyle);
  // A two-colour Expedition's plain-land frame (TODO 4.11, owner
  // 2026-10-22): the frame paints — and is gated and verified in — its
  // plain land master `c`; the card stays gold in its data.
  if (plainLandMasterDrawn(profile, frameStyle, colors)) return ["colorless"];
  if (profile.partColorSeam === undefined || !anatomyOn(frameStyle, "partColor")) return colors;
  return isPartColorList(frameStyle?.firstPartColor) ? frameStyle.firstPartColor : colors;
}

/** What a landing on `template` can draw of a card's parts in their own
 *  colours (partColourVerdict). */
export type PartColourVerdict = {
  /** The frame draws a part in its own colour at all (split, aftermath,
   *  prepare). */
  drawn: boolean;
  /** Every part's colour is verified on the frame — the look may be on. */
  ok: boolean;
  /** The colours the landing is verified in: the first part's where the
   *  look is on and it names one of its own, else the card's. */
  frameColors: readonly ColorIdentity[];
};

/**
 * The colour keys of a card's parts that `template` is NOT verified in (TODO
 * 4.7's fuse: what the fuse dress still waits for, named in the import's
 * "not yet verified in …"): the first part's (`firstPartColor`, else the
 * card's) and the second part's (`backColors`; none = the first's), each
 * once, in that order. Empty where both are verified.
 */
export function partColourKeysMissing(
  template: FrameTemplate | string | null | undefined,
  colors: readonly ColorIdentity[] | null | undefined,
  firstPartColor: readonly ColorIdentity[] | null | undefined,
  backColors: readonly ColorIdentity[] | null | undefined,
  verifiedKeys: ReadonlySet<string>,
): string[] {
  const resolved = normalizeFrameTemplate(template ?? undefined);
  const first = firstPartColor && firstPartColor.length > 0 ? firstPartColor : (colors ?? []);
  const parts = [first, backColors && backColors.length > 0 ? backColors : first];
  const missing: string[] = [];
  for (const part of parts) {
    const key = pickFrameColorKey([...part]);
    if (!isFrameComboAvailable(resolved, key, verifiedKeys) && !missing.includes(key)) missing.push(key);
  }
  return missing;
}

/**
 * Whether a card (an import patch, a remix, an own card) may land on
 * `template` with each part in its own colour (TODO 4.26, M1): the first
 * part's colour (`firstPartColor`, else the card's) and the second part's
 * (`backColors`; none = the first's) both verified on the frame — a split
 * half's master, a Prepare page's colour. Short of it the card lands with
 * the look OFF — its whole colour, as before 4.26 — never a save the gate
 * refuses after the art.
 */
export function partColourVerdict(
  template: FrameTemplate | string | null | undefined,
  colors: readonly ColorIdentity[] | null | undefined,
  firstPartColor: readonly ColorIdentity[] | null | undefined,
  backColors: readonly ColorIdentity[] | null | undefined,
  verifiedKeys: ReadonlySet<string>,
): PartColourVerdict {
  const whole = colors ?? [];
  if (!drawsPartColor(template)) return { drawn: false, ok: false, frameColors: whole };
  const resolved = normalizeFrameTemplate(template ?? undefined);
  const seam = getFrameProfile(resolved).partColorSeam !== undefined;
  const first = seam && firstPartColor && firstPartColor.length > 0 ? firstPartColor : whole;
  const verified = (c: readonly ColorIdentity[]) => isFrameComboAvailable(resolved, pickFrameColorKey([...c]), verifiedKeys);
  const ok = verified(first) && (!backColors || backColors.length === 0 || verified(backColors));
  return { drawn: true, ok, frameColors: ok ? first : whole };
}

/** What an import patch says about its parts' colours
 *  (lib/scryfall/import-mapper.ts ScryfallImportPatch, finalized). */
export type ImportedPartColourFacts = {
  color_identity?: readonly ColorIdentity[] | null;
  printed_first_part_color?: readonly ColorIdentity[] | null;
  printed_part_color?: false;
  back_face?: { color_identity?: readonly ColorIdentity[] | null } | null;
};

/**
 * The parts' colour keys an imported card would be SHORT of on `template`
 * if it were OFFERED that frame (TODO 4.27's Room follow-up (b)) — the ONE
 * rule the import's frame chooser (frameFitsImport: its options, "Keep my
 * current frame", the creator's re-check of a pick) and the toast's "Use …"
 * offer (printingTreatmentOffer) read. A pick lands with the look the
 * import's LANDING decided (`printed_part_color`, importedAnatomy): where
 * that look is on, a frame that draws each part in its own colour keeps
 * both only where both colours are verified there (partColourVerdict) —
 * else the save's gate holds the second part to its colour
 * (partColorGateError) after the pick, so the frame is not offered. Empty —
 * nothing short — where the frame draws no part in its own colour, where
 * the look is off (the card is judged in its whole colour, as before), or
 * where both colours are verified; else the missing keys in part order
 * (partColourKeysMissing), never empty.
 */
export function importPartColoursShortOn(
  template: FrameTemplate | string | null | undefined,
  patch: ImportedPartColourFacts,
  verifiedKeys: ReadonlySet<string>,
): string[] {
  if (!drawsPartColor(template) || patch.printed_part_color === false) return [];
  const back = patch.back_face?.color_identity;
  if (partColourVerdict(template, patch.color_identity, patch.printed_first_part_color, back, verifiedKeys).ok) return [];
  const missing = partColourKeysMissing(template, patch.color_identity, patch.printed_first_part_color, back, verifiedKeys);
  return missing.length > 0 ? missing : [pickFrameColorKey([...(back ?? [])])];
}
