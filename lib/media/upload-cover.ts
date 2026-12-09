"use client";

import {
  finishCoverUploadAction,
  startCoverUploadAction,
} from "@/lib/media/upload-cover-server";
import {
  COVER_TOO_LARGE_MESSAGE,
  coverFileProblem,
  type CoverUploadPurpose,
} from "@/lib/media/cover-upload-limits";
import { runStagedUpload } from "@/lib/media/staged-upload-client";

// Client entry point for deck-cover, card set-icon, article-image and
// Re-art reference-picture uploads. The checks, the store and the moderation
// scan run server-side (lib/media/upload-cover-server.ts); the file itself
// goes start → PUT to the private staging bucket → finish
// (lib/media/staged-upload-client.ts), since a 5 MB cover is more than a
// Vercel Function's 4.5 MB request body. This wrapper also gives instant
// feedback on the obvious rejections before the bytes leave the browser.

export type UploadCoverResult =
  | { ok: true; publicUrl: string; path: string; width: number | null; height: number | null }
  | { ok: false; error: string };

/**
 * Upload an image to the public `set-covers` bucket under the signed-in
 * user's folder. `_userId` is kept for call-site compatibility; the server
 * derives the owner from the session, never from the argument.
 * `purpose: "deck-cover"` stores it as the 16:9 cover standard (1600×900
 * WebP, lib/decks/cover-normalize.ts); `"article-image"` as WebP no larger
 * than ARTICLE_IMAGE_MAX_PX (the composer); `"reart-reference"` as WebP no
 * larger than an image model is handed (Re-art deck's reference picture); a
 * set icon is stored as uploaded. Never throws: every failure, a dropped
 * connection included, is `{ ok: false, error }`.
 */
export async function uploadCoverImage(
  _userId: string,
  file: File,
  options: { purpose?: CoverUploadPurpose } = {},
): Promise<UploadCoverResult> {
  const problem = coverFileProblem(file);
  if (problem) return { ok: false, error: problem };
  return runStagedUpload(file, {
    start: () => startCoverUploadAction({ size: file.size, type: file.type }),
    finish: (name) => finishCoverUploadAction(name, options.purpose ?? null),
    tooLargeMessage: COVER_TOO_LARGE_MESSAGE,
  });
}
