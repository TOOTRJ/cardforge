import { getFrameProfile } from "@/lib/cards/template-layout";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { DEFAULT_DUNGEON_TONE, dungeonToneForKey, type DungeonTone } from "@/lib/cards/dungeon";

// ---------------------------------------------------------------------------
// A dungeon frame's ROWS (TODO 4.86, decision Q5): on the dungeon frame a
// row's colour key is a STONE's tone — c Stone, u Slate, g Moss, b Amethyst
// (FrameStyle.dungeonTone) — never a colour; the card is colourless. The
// compare tool, the sign-off's side-by-side and the creator's walkthrough
// draw a row through this, so each row shows ITS master and floor (the
// owner ticks a tone looking at that tone, never at stone).
// ---------------------------------------------------------------------------

/** Whether `template` is a dungeon frame (it draws the map). */
export function isDungeonFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).dungeon);
}

/** The tone a dungeon frame's row `colorKey` draws; null on any other frame
 *  or a key with no tone (w, r, m). */
export function dungeonRowTone(template: string | null | undefined, colorKey: string | null | undefined): DungeonTone | null {
  return colorKey && isDungeonFrame(template) ? dungeonToneForKey(colorKey) : null;
}

/** A row's preview on its own stone: the tone set (stone = no key, as a
 *  saved card stores it), the card colourless. Any other frame unchanged. */
export function withDungeonRowTone<T extends { frameStyle?: object | null; colorIdentity?: readonly string[] | null }>(
  preview: T,
  template: string | null | undefined,
  colorKey: string | null | undefined,
): T {
  const tone = dungeonRowTone(template, colorKey);
  if (!tone) return preview;
  const frameStyle: Record<string, unknown> = { ...(preview.frameStyle ?? {}) };
  if (tone === DEFAULT_DUNGEON_TONE) delete frameStyle.dungeonTone;
  else frameStyle.dungeonTone = tone;
  return { ...preview, frameStyle, colorIdentity: ["colorless"] };
}
