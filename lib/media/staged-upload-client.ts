"use client";

import { createClient } from "@/lib/supabase/client";
import {
  CARD_ART_INCOMING_BUCKET,
  CARD_ART_TYPE_MESSAGE,
  CARD_ART_UPLOAD_FAILED_MESSAGE,
} from "@/lib/cards/art-upload-limits";
import type { UploadLimitFields } from "@/lib/media/upload-rate-limit";

// ---------------------------------------------------------------------------
// The browser half of a staged upload (the server half and the why are in
// lib/media/staged-upload.ts): start → PUT → finish, for card art
// (lib/cards/art-upload-client.ts), profile pictures
// (lib/profile/media-upload-client.ts) and covers (lib/media/upload-cover.ts).
//
// This is the ONE browser module that touches Supabase Storage
// (tests/unit/media/storage-callers.test.ts): it only ever calls
// uploadToSignedUrl on the PRIVATE staging bucket, with the key and token a
// start action minted for one object in the caller's folder. The file
// becomes anything only through that path's finish action, which sniffs,
// strips, scans and writes it with the service role.
// ---------------------------------------------------------------------------

export type StagedPutError = { message?: string; statusCode?: string | number; status?: number };

export type StagedPut = (path: string, token: string, file: File) => Promise<{ error: StagedPutError | null }>;

/** The PUT to the signed URL (Supabase Storage enforces the staging bucket's
 *  20 MiB and MIME limits on it). */
export const putStaged: StagedPut = async (path, token, file) => {
  const { error } = await createClient()
    .storage.from(CARD_ART_INCOMING_BUCKET)
    .uploadToSignedUrl(path, token, file, { contentType: file.type, upsert: false });
  return { error: error as StagedPutError | null };
};

/** A storage refusal in words the uploader can show: the path's own
 *  too-large message, the type message, else the connection message. */
export function stagedPutErrorMessage(error: StagedPutError, tooLargeMessage: string): string {
  const status = Number(error.statusCode ?? error.status);
  const message = (error.message ?? "").toLowerCase();
  if (status === 413 || message.includes("maximum allowed size") || message.includes("too large")) {
    return tooLargeMessage;
  }
  if (status === 415 || message.includes("mime type")) return CARD_ART_TYPE_MESSAGE;
  return CARD_ART_UPLOAD_FAILED_MESSAGE;
}

type StartResult =
  | { ok: true; name: string; path: string; token: string }
  | ({ ok: false; error: string } & UploadLimitFields);

type Failure = { ok: false; error: string } & UploadLimitFields;

/**
 * start → PUT → finish for one file the caller has already checked. Resolves
 * to the finish action's answer, the start's refusal (the rate limit's typed
 * error included) or a message; never throws — a dropped connection is a
 * message too.
 */
export async function runStagedUpload<R extends { ok: boolean }>(
  file: File,
  steps: {
    start: () => Promise<StartResult>;
    finish: (name: string) => Promise<R>;
    /** What a 413 from Storage says (the path's own cap). */
    tooLargeMessage: string;
    put?: StagedPut;
  },
): Promise<R | Failure> {
  const put = steps.put ?? putStaged;
  try {
    const started = await steps.start();
    if (!started.ok) return started;
    const { error } = await put(started.path, started.token, file);
    if (error) return { ok: false, error: stagedPutErrorMessage(error, steps.tooLargeMessage) };
    return await steps.finish(started.name);
  } catch {
    return { ok: false, error: CARD_ART_UPLOAD_FAILED_MESSAGE };
  }
}
