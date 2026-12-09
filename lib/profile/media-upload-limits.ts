import {
  CARD_ART_EMPTY_MESSAGE,
  CARD_ART_TYPE_MESSAGE,
  isCardArtMimeType,
} from "@/lib/cards/art-upload-limits";

// ---------------------------------------------------------------------------
// Profile picture (avatar / banner) upload limits — ONE source for the
// browser's early check (lib/profile/media-upload-client.ts) and the start /
// finish actions (lib/profile/upload-server.ts). No "server-only": the
// browser reads it too.
//
// 8 MB is more than a Vercel Function's 4.5 MB request body, so the file
// goes through the private staging bucket (start → PUT → finish,
// lib/media/staged-upload.ts) like card art. The types are the staging
// bucket's own (png / jpeg / webp / gif, migration 0131).
// ---------------------------------------------------------------------------

/** The largest avatar or banner file (bytes). */
export const PROFILE_MEDIA_MAX_BYTES = 8 * 1024 * 1024;

export const PROFILE_MEDIA_TOO_LARGE_MESSAGE = "Image must be 8 MB or smaller.";

/** Why a picked file can't be an avatar or banner, or null. The start action
 *  asks the same of the declared size and type; the finish checks the bytes. */
export function profileMediaFileProblem(file: { size: number; type: string }): string | null {
  if (!isCardArtMimeType(file.type)) return CARD_ART_TYPE_MESSAGE;
  if (file.size <= 0) return CARD_ART_EMPTY_MESSAGE;
  if (file.size > PROFILE_MEDIA_MAX_BYTES) return PROFILE_MEDIA_TOO_LARGE_MESSAGE;
  return null;
}
