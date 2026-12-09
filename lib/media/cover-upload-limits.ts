import {
  CARD_ART_EMPTY_MESSAGE,
  CARD_ART_TYPE_MESSAGE,
  isCardArtMimeType,
} from "@/lib/cards/art-upload-limits";

// ---------------------------------------------------------------------------
// Cover upload limits — deck covers, card set icons, the composer's article
// images and Re-art deck's reference pictures (the `set-covers` bucket).
// ONE source for the browser's early check (lib/media/upload-cover.ts) and
// the start / finish actions (lib/media/upload-cover-server.ts). No
// "server-only": the browser reads it too.
//
// 5 MB is more than a Vercel Function's 4.5 MB request body, so the file
// goes through the private staging bucket (start → PUT → finish,
// lib/media/staged-upload.ts) like card art. The types are the staging
// bucket's own (png / jpeg / webp / gif, migration 0131).
// ---------------------------------------------------------------------------

/** The largest cover file (bytes) — the set-covers bucket's cap. */
export const COVER_MAX_BYTES = 5 * 1024 * 1024;

export const COVER_TOO_LARGE_MESSAGE = "Cover image must be 5 MB or smaller.";

/** What the finish may store a cover as: the deck cover standard, an article
 *  image, a Re-art reference picture — or, with none, as uploaded (a set
 *  icon). */
export const COVER_UPLOAD_PURPOSES = ["deck-cover", "article-image", "reart-reference"] as const;

export type CoverUploadPurpose = (typeof COVER_UPLOAD_PURPOSES)[number];

/** A purpose from the wire, or null (a set icon) for anything else. */
export function coverUploadPurposeOf(value: unknown): CoverUploadPurpose | null {
  return (COVER_UPLOAD_PURPOSES as readonly unknown[]).includes(value) ? (value as CoverUploadPurpose) : null;
}

/** Why a picked file can't be a cover, or null. The start action asks the
 *  same of the declared size and type; the finish checks the bytes. */
export function coverFileProblem(file: { size: number; type: string }): string | null {
  if (!isCardArtMimeType(file.type)) return CARD_ART_TYPE_MESSAGE;
  if (file.size <= 0) return CARD_ART_EMPTY_MESSAGE;
  if (file.size > COVER_MAX_BYTES) return COVER_TOO_LARGE_MESSAGE;
  return null;
}
