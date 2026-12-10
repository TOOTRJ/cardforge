"use server";

import "server-only";

import sharp from "sharp";
import { getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { scanImageUrl } from "@/lib/moderation/image-scan";
import { prepareUploadBytes } from "@/lib/media/upload-bytes";
import { normalizeDeckCover } from "@/lib/decks/cover-normalize";
import { isUserStorageConfigured, userFolder } from "@/lib/media/user-storage";
import {
  startStagedUpload,
  takeStagedUpload,
  type StagedUploadTicket,
} from "@/lib/media/staged-upload";
import {
  CARD_ART_EMPTY_MESSAGE,
  CARD_ART_TYPE_MESSAGE,
} from "@/lib/cards/art-upload-limits";
import {
  COVER_MAX_BYTES,
  COVER_TOO_LARGE_MESSAGE,
  coverFileProblem,
  coverUploadPurposeOf,
  type CoverUploadPurpose,
} from "@/lib/media/cover-upload-limits";
import {
  checkUploadRateLimit,
  uploadRateLimitFailure,
  type UploadLimitFields,
} from "@/lib/media/upload-rate-limit";

// ---------------------------------------------------------------------------
// Moderated upload for the `set-covers` bucket — deck covers, custom card
// set icons, the composer's article images and Re-art deck's reference
// pictures (the bucket keeps its historical name; the sets feature itself
// was removed 2026-09-22). The bytes are validated with Sharp (never the
// client-declared MIME), stored under the caller's own folder (service-role
// write, folder forced from the session — lib/media/user-storage.ts), then
// run through the same NSFW scan as card art. Until 2026-09-21 these went
// browser → storage with no scan at all — a deck cover is public the moment
// the deck is.
//
// The bytes don't ride an action: the cap (5 MB,
// lib/media/cover-upload-limits.ts) is more than a Vercel Function's 4.5 MB
// request body, so an upload is three calls, like card art's
// (lib/media/staged-upload.ts; the browser half is lib/media/upload-cover.ts):
//
//   1. startCoverUploadAction({ size, type }) — auth, the upload rate limit
//      (counted HERE, once), the declared size and type, then a signed URL
//      for ONE `{uuid}.cover.upload` object in the caller's folder of the
//      PRIVATE staging bucket;
//   2. the browser PUTs the file there;
//   3. finishCoverUploadAction(name, purpose) — auth, then the staged bytes
//      (a cover name only, claimed once, consumed) through what the FormData
//      action ran: the real size, the Sharp sniff, the format whitelist,
//      prepareUploadBytes, the purpose's re-encode, the store and the scan.
// ---------------------------------------------------------------------------

const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp", "gif"]);
const EXTENSION_BY_FORMAT: Record<string, string> = {
  png: "png",
  jpeg: "jpg",
  webp: "webp",
  gif: "gif",
};
const CONTENT_TYPE_BY_FORMAT: Record<string, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/** The longest side an article image is stored at (the article column is
 *  48rem; 1600 px covers it at 2× and keeps the LCP picture light). */
const ARTICLE_IMAGE_MAX_PX = 1600;

/** The longest side a Re-art reference picture is stored at: what an image
 *  model is handed at most (lib/ai/image-gen.ts modelInputImage). */
const REART_REFERENCE_MAX_PX = 2048;

export type UploadCoverServerResult =
  | {
      ok: true;
      publicUrl: string;
      path: string;
      /** The stored picture's size — an article sets width/height from it
       *  (no layout shift). */
      width: number | null;
      height: number | null;
    }
  | ({ ok: false; error: string } & UploadLimitFields);

export type StartCoverUploadResult =
  | ({ ok: true } & StagedUploadTicket)
  | ({ ok: false; error: string } & UploadLimitFields);

type Ready = { ok: true; userId: string } | { ok: false; error: string };

async function uploader(): Promise<Ready> {
  if (!isSupabaseConfigured() || !isUserStorageConfigured()) {
    return { ok: false, error: "Uploads aren't configured." };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to upload an image." };
  return { ok: true, userId: user.id };
}

/**
 * Step 1 of a cover upload: a signed URL to put the file into the caller's
 * staging folder. Counts the upload against the rate limit.
 */
export async function startCoverUploadAction(input: {
  size: number;
  type: string;
}): Promise<StartCoverUploadResult> {
  const ready = await uploader();
  if (!ready.ok) return ready;
  // The per-user upload limit (lib/media/upload-rate-limit.ts),
  // before any work — this is the one call per upload that counts.
  const limit = await checkUploadRateLimit(ready.userId);
  if (!limit.ok) return uploadRateLimitFailure(limit);

  // The declared size and type are hints (the finish checks the bytes), but
  // an obviously wrong file is refused before any storage call.
  const problem = coverFileProblem({
    size: typeof input?.size === "number" && Number.isFinite(input.size) ? input.size : 0,
    type: typeof input?.type === "string" ? input.type : "",
  });
  if (problem) return { ok: false, error: problem };

  return startStagedUpload(ready.userId, "cover");
}

/**
 * Step 3 of a cover upload: take the staged file, check it, store it as its
 * purpose says (none = a set icon, as uploaded) and scan it. Once read, the
 * staged object is consumed (a tombstone).
 */
export async function finishCoverUploadAction(
  stagedName: string,
  purpose?: CoverUploadPurpose | null,
): Promise<UploadCoverServerResult> {
  const ready = await uploader();
  if (!ready.ok) return ready;
  const staged = await takeStagedUpload(ready.userId, "cover", stagedName);
  if (!staged.ok) return staged;
  return storeCover(ready.userId, staged.bytes, coverUploadPurposeOf(purpose));
}

/** The checks every cover passes before it is stored, its purpose's
 *  re-encode, the store and the scan — what the FormData action ran. */
async function storeCover(
  userId: string,
  buffer: Buffer,
  purpose: CoverUploadPurpose | null,
): Promise<UploadCoverServerResult> {
  if (buffer.byteLength === 0) return { ok: false, error: CARD_ART_EMPTY_MESSAGE };
  if (buffer.byteLength > COVER_MAX_BYTES) {
    return { ok: false, error: COVER_TOO_LARGE_MESSAGE };
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    return { ok: false, error: "That doesn't look like an image." };
  }
  const format = metadata.format;
  if (!format || !ALLOWED_FORMATS.has(format)) {
    return { ok: false, error: CARD_ART_TYPE_MESSAGE };
  }

  // Upright pixels, no EXIF orientation tag (lib/media/orientation.ts): the
  // deck page shows a phone-photo cover upright, and so must its OG image
  // and a set icon's bake (TODO 3.14). No camera metadata either — a public
  // deck's cover is public (lib/media/upload-bytes.ts, TODO 3.14a).
  let stored: Buffer;
  try {
    stored = await prepareUploadBytes(buffer, metadata, { maxBytes: COVER_MAX_BYTES });
  } catch {
    return { ok: false, error: "That doesn't look like an image." };
  }

  // A DECK cover is stored as the cover standard (TODO DK6.5): 1600×900
  // WebP, cropped to 16:9 around the picture's most interesting region
  // (sharp's attention strategy) — the box every deck surface draws — from
  // the upright, metadata-free bytes above (sharp writes no metadata of its
  // own). A card's set icon keeps its own shape and format.
  let extension = EXTENSION_BY_FORMAT[format];
  let contentType = CONTENT_TYPE_BY_FORMAT[format];
  if (purpose === "deck-cover") {
    try {
      const normalized = await normalizeDeckCover(stored);
      stored = Buffer.from(normalized.bytes);
      extension = "webp";
      contentType = normalized.contentType;
    } catch {
      return { ok: false, error: "That doesn't look like an image." };
    }
  }

  // An ARTICLE image (the composer, /admin/articles): no larger than the
  // page draws it, as WebP — the same upright, metadata-free bytes.
  if (purpose === "article-image") {
    try {
      stored = await sharp(stored)
        .resize({ width: ARTICLE_IMAGE_MAX_PX, height: ARTICLE_IMAGE_MAX_PX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      extension = "webp";
      contentType = "image/webp";
    } catch {
      return { ok: false, error: "That doesn't look like an image." };
    }
  }

  // A Re-art deck REFERENCE picture (migration 0214): the picture every
  // paint of the deck is handed with its prompt — no larger than a model is
  // given, as WebP, from the same upright, metadata-free bytes. Scanned
  // like every other upload, below.
  if (purpose === "reart-reference") {
    try {
      stored = await sharp(stored)
        .resize({ width: REART_REFERENCE_MAX_PX, height: REART_REFERENCE_MAX_PX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer();
      extension = "webp";
      contentType = "image/webp";
    } catch {
      return { ok: false, error: "That doesn't look like an image." };
    }
  }

  let width: number | null = null;
  let height: number | null = null;
  try {
    const finalMeta = await sharp(stored).metadata();
    width = finalMeta.width ?? null;
    height = finalMeta.height ?? null;
  } catch {
    // The size is a nicety; the upload stands without it.
  }

  const name = `${crypto.randomUUID()}.${extension}`;
  const covers = userFolder("set-covers", userId);
  const { error } = await covers.upload(name, stored, {
    cacheControl: "3600",
    contentType,
    upsert: false,
  });
  if (error) return { ok: false, error: error.message };

  const publicUrl = covers.publicUrl(name);

  // Fails open on a missing key / API error (a moderation hiccup never blocks
  // uploads); a positive flag removes the object and rejects the upload.
  const scan = await scanImageUrl(publicUrl);
  if (scan.flagged) {
    await covers.remove([name]);
    return {
      ok: false,
      error: "That image was flagged by our content filter and can't be uploaded.",
    };
  }

  return { ok: true, publicUrl, path: covers.path(name), width, height };
}
