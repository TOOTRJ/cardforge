// ---------------------------------------------------------------------------
// A frame that prints ONE type line for both parts (TODO 4.27: the Room's
// shared bar, FrameProfile.secondFace.sharedType). The second part's type
// words are not a value of their own there: they are the first part's,
// derived at every save — so the card page, the deck views and the play
// exports, which read each part's stored type, say what the card prints
// ("Enchantment — Room" for both doors), and the creator shows the second
// part no type fields at all (second-part-panels.tsx: one line says the
// first part's prints). Every other frame keeps the part's own type.
// Pure.
// ---------------------------------------------------------------------------

import { getFrameProfile } from "@/lib/cards/template-layout";
import { parseSubtypes } from "@/lib/creator/card-fields";

/** The front's type fields, as the creator's form holds them. */
export type SharedTypeSource = {
  card_type: string;
  supertype: string;
  printed_types?: string | null;
  subtypes_text: string;
};

/** The second part's type fields on a shared-type-line frame, from the
 *  first part's — the save's payload shape (`card_type`, `supertype`,
 *  `printed_types`, `subtypes`) — or null on any other frame. */
export function sharedTypeLineOf(
  template: string | null | undefined,
  front: SharedTypeSource,
): { card_type: string | undefined; supertype: string | undefined; printed_types: string | undefined; subtypes: string[] } | null {
  if (!template || !getFrameProfile(template as never).secondFace?.sharedType) return null;
  return {
    card_type: front.card_type || undefined,
    supertype: front.supertype.trim() || undefined,
    printed_types: typeof front.printed_types === "string" ? front.printed_types.trim() : undefined,
    subtypes: parseSubtypes(front.subtypes_text),
  };
}

/** True when `template` prints one type line for both parts. */
export function printsSharedTypeLine(template: string | null | undefined): boolean {
  return Boolean(template && getFrameProfile(template as never).secondFace?.sharedType);
}
