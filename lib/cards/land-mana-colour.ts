// ---------------------------------------------------------------------------
// The colour a LAND face's own text makes (TODO 5.8, owner 2026-12-05): the
// Ixalan parchment land back prints its rims in the colour of the mana the
// land adds — one colour where it adds one, GOLD where it adds "any colour"
// or two colours, the grey land where it adds colourless or nothing
// (Scryfall 2026-12-05: all 54 Ixalan / Rivals printings and Lost Caverns'
// 27 follow it — Lost Vale and Sanctum of the Sun gold behind a colourless
// artifact front, Treasure Cove grey, Vault of Catlacan gold although its
// second ability adds {U}). Read from the face's "Add …" sentences alone:
// a cost's symbols are no mana the land makes (Winged Temple of Orazca's
// {1}{G}{U} activation), and neither is a front's (Scryfall's card-level
// `produced_mana` counts Treasure Map's Treasures, so Treasure Cove would
// read every colour).
//
// ONE answer for the import (lib/scryfall/import-mapper.ts), the creator's
// follow and a remix's move (lib/creator/land-back-colour.ts), the AI fill's
// fit (lib/ai/dfc-design.ts) and the gate's grey-master rule
// (lib/cards/dfc.ts ixalanLandBackBodyFor). Pure and client-safe.
// ---------------------------------------------------------------------------

import type { ColorIdentity } from "@/types/card";

const LETTER_COLOUR: Readonly<Record<string, ColorIdentity>> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};
const WUBRG = ["W", "U", "B", "R", "G"] as const;

/** "Add one mana of any color", "… of any one color", "… any combination of
 *  colors", "… of the chosen color", "… of the color of your choice",
 *  "… of any of the exiled card's colors", "… mana of any type". */
const ANY_COLOUR =
  /\bany (?:one )?colou?r\b|\bany combination of colou?rs\b|\bchosen colou?r\b|\bcolou?r of your choice\b|\bany of\b[^.\n]*\bcolou?rs\b|\bmana of any type\b/i;

/** The coloured mana a land's text adds, as WUBRG letters in that order, and
 *  whether it adds any colour. Reminder text (in parentheses) is read as
 *  nothing. */
export function landManaLetters(rulesText: string | null | undefined): { letters: string[]; anyColour: boolean } {
  // (Innermost first, until none is left: a reminder inside a reminder.)
  let text = rulesText ?? "";
  for (let before = ""; before !== text; ) {
    before = text;
    text = text.replace(/\([^()]*\)/g, " ");
  }
  const found = new Set<string>();
  let anyColour = false;
  for (const clause of text.matchAll(/\badd\b([^.\n]*)/gi)) {
    const words = clause[1];
    if (ANY_COLOUR.test(words)) anyColour = true;
    for (const symbol of words.matchAll(/\{([^}]+)\}/g)) {
      for (const part of symbol[1].toUpperCase().split("/")) if ((WUBRG as readonly string[]).includes(part)) found.add(part);
    }
  }
  return { letters: WUBRG.filter((letter) => found.has(letter)), anyColour };
}

/** The frame colour of a land face by the mana its text adds: one colour →
 *  that colour; "any colour" or two or more → ["multicolor"] (gold); none —
 *  {C} or no mana ability — → ["colorless"]. */
export function landManaColorIdentity(rulesText: string | null | undefined): ColorIdentity[] {
  const { letters, anyColour } = landManaLetters(rulesText);
  if (anyColour || letters.length > 1) return ["multicolor"];
  if (letters.length === 1) return [LETTER_COLOUR[letters[0]]];
  return ["colorless"];
}
