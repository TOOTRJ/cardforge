"use client";

import {
  finishProfileMediaUploadAction,
  startProfileMediaUploadAction,
  type UploadProfileMediaResult,
} from "@/lib/profile/upload-server";
import {
  PROFILE_MEDIA_TOO_LARGE_MESSAGE,
  profileMediaFileProblem,
} from "@/lib/profile/media-upload-limits";
import type { ProfileMediaKind } from "@/lib/profile/default-media";
import { runStagedUpload } from "@/lib/media/staged-upload-client";

// ---------------------------------------------------------------------------
// The browser half of an avatar / banner upload (the server half is
// lib/profile/upload-server.ts): the early check, then start → PUT to the
// private staging bucket → finish (lib/media/staged-upload-client.ts) — an
// 8 MB picture is more than a Vercel Function's 4.5 MB request body.
// ---------------------------------------------------------------------------

/**
 * Upload one avatar or banner; resolves to its public URL (the profile
 * already points at it) or a message to show. Never throws — a dropped
 * connection is a message too.
 */
export async function uploadProfileMediaFile(
  kind: ProfileMediaKind,
  file: File,
): Promise<UploadProfileMediaResult> {
  const problem = profileMediaFileProblem(file);
  if (problem) return { ok: false, error: problem };
  return runStagedUpload(file, {
    start: () => startProfileMediaUploadAction({ kind, size: file.size, type: file.type }),
    finish: (name) => finishProfileMediaUploadAction(kind, name),
    tooLargeMessage: PROFILE_MEDIA_TOO_LARGE_MESSAGE,
  });
}
