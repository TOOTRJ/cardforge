"use client";

import {
  finishCardArtUploadAction,
  startCardArtUploadAction,
  type UploadArtServerResult,
} from "@/lib/cards/upload-art-server";
import {
  CARD_ART_TOO_LARGE_MESSAGE,
  cardArtFileProblem,
} from "@/lib/cards/art-upload-limits";
import {
  runStagedUpload,
  stagedPutErrorMessage,
  type StagedPut,
  type StagedPutError,
} from "@/lib/media/staged-upload-client";

// ---------------------------------------------------------------------------
// The browser half of a card-art upload (TODO 6.10; the server half and the
// why are in lib/cards/upload-art-server.ts): start → PUT → finish.
//
// The PUT itself is lib/media/staged-upload-client.ts — the ONE browser
// module that touches Supabase Storage (tests/unit/media/storage-callers
// .test.ts), only ever uploadToSignedUrl on the PRIVATE staging bucket with
// the key and token the start action minted. The file becomes card art only
// through finishCardArtUploadAction, which sniffs, strips, scans and writes
// it with the service role.
// ---------------------------------------------------------------------------

/** A storage refusal in words the uploader can toast. */
export function stagedUploadError(error: StagedPutError): string {
  return stagedPutErrorMessage(error, CARD_ART_TOO_LARGE_MESSAGE);
}

/**
 * Upload one card-art file; resolves to the stored object's public URL or a
 * message to show. Never throws — a dropped connection is a message too.
 */
export async function uploadCardArtFile(
  file: File,
  deps: {
    start?: typeof startCardArtUploadAction;
    put?: StagedPut;
    finish?: typeof finishCardArtUploadAction;
  } = {},
): Promise<UploadArtServerResult> {
  const problem = cardArtFileProblem(file);
  if (problem) return { ok: false, error: problem };
  const start = deps.start ?? startCardArtUploadAction;
  const finish = deps.finish ?? finishCardArtUploadAction;
  return runStagedUpload(file, {
    start: () => start({ size: file.size, type: file.type }),
    finish: (name) => finish(name),
    tooLargeMessage: CARD_ART_TOO_LARGE_MESSAGE,
    put: deps.put,
  });
}
