"use server";

import "server-only";

import sharp from "sharp";
import { getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { scanImageUrl } from "@/lib/moderation/image-scan";
import { prepareUploadBytes } from "@/lib/media/upload-bytes";
import { isUserStorageConfigured, userFolder } from "@/lib/media/user-storage";
import { startStagedUpload, takeStagedUpload } from "@/lib/media/staged-upload";
import {
  checkUploadRateLimit,
  uploadRateLimitFailure,
  type UploadLimitFields,
} from "@/lib/media/upload-rate-limit";
import {
  CARD_ART_EMPTY_MESSAGE,
  CARD_ART_MAX_BYTES,
  CARD_ART_TOO_LARGE_MESSAGE,
  CARD_ART_TYPE_MESSAGE,
  isCardArtMimeType,
} from "@/lib/cards/art-upload-limits";
import { randomId } from "@/lib/ids";

// ---------------------------------------------------------------------------
// Server-side card-art upload (Phase 11 chunk 14 — M1 hardening; TODO 6.10:
// up to 20 MiB, lib/cards/art-upload-limits.ts).
//
// The bytes no longer travel through this action: a Vercel Function takes at
// most 4.5 MB of request body, and print-quality art is 8–15 MiB. So an
// upload is three calls (lib/cards/art-upload-client.ts runs them):
//
//   1. startCardArtUploadAction({ size, type }) — auth, the per-user upload
//      rate limit (the upload is counted HERE, once), the declared size and
//      type, then a signed upload URL for ONE server-made `{uuid}.upload`
//      name in the caller's folder of the PRIVATE staging bucket
//      `card-art-incoming` (migration 0131: same 20 MiB + MIME limits as
//      card-art, no policies, never public, and no picture column accepts
//      it — 0127). The storage half is lib/media/staged-upload.ts, shared
//      with profile pictures and covers.
//   2. The browser PUTs the file to that URL (Supabase Storage enforces the
//      bucket's size and MIME limits).
//   3. finishCardArtUploadAction(name) — CLAIMS the upload first
//      (lib/cards/art-upload-claim.ts: migration 0132's primary key answers
//      true to exactly one of any number of finishes racing on one name),
//      then reads the staged object back with the service role
//      (takeStagedUpload) and runs what this action always ran on the bytes:
//        * size check against the actual bytes, not the declared length;
//        * Sharp decodes the header — throws on non-images;
//        * format whitelist: png / jpeg / webp / gif (not svg, avif, heif,
//          tiff…);
//        * EXIF orientation applied and camera metadata (EXIF incl. GPS,
//          XMP, IPTC…) stripped without touching the pixels
//          (lib/media/upload-bytes.ts, TODO 3.14 / 3.14a);
//        * the real object written with the service role into
//          `card-art/{userId}/{uuid}.{ext}` (lib/media/user-storage.ts —
//          users hold no storage write policy since 0126);
//        * the NSFW scan (a downscaled copy above 8 MiB, lib/media/
//          model-input.ts), and a flagged object removed.
//      Once read, the staged object is replaced by a tombstone (not
//      deleted: the signed URL could put a deleted key again). The claim
//      makes one counted start store at most one file — even with finishes
//      fired in parallel, which a tombstone written AFTER the read can't
//      stop (they would all read the file before the first overwrote it).
//
// Why the byte sniff matters: a bucket validates the DECLARED Content-Type,
// not the file bytes. Sharp reads the actual bytes and rejects anything that
// doesn't decode as a raster image — so nothing reaches card-art that isn't.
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

export type UploadArtServerResult =
  | { ok: true; publicUrl: string; path: string }
  | ({ ok: false; error: string } & UploadLimitFields);

export type StartCardArtUploadResult =
  | {
      ok: true;
      /** The staged object's name — what the finish call names. */
      name: string;
      /** Its key in the staging bucket, `{userId}/{name}`, and the signed
       *  upload token (valid 2 hours, this one object only). */
      path: string;
      token: string;
    }
  | ({ ok: false; error: string } & UploadLimitFields);

type Ready = { ok: true; userId: string } | { ok: false; error: string };

async function uploader(): Promise<Ready> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!isUserStorageConfigured()) {
    return { ok: false, error: "Uploads aren't available right now." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to upload artwork." };
  }
  return { ok: true, userId: user.id };
}

/**
 * Step 1 of a card-art upload: a signed URL to put the file into the
 * caller's staging folder. Counts the upload against the rate limit.
 */
export async function startCardArtUploadAction(input: {
  size: number;
  type: string;
}): Promise<StartCardArtUploadResult> {
  const ready = await uploader();
  if (!ready.ok) return ready;

  // The per-user upload limit (lib/media/upload-rate-limit.ts),
  // before any work — this is the one call per upload that counts.
  const limit = await checkUploadRateLimit(ready.userId);
  if (!limit.ok) return uploadRateLimitFailure(limit);

  // The declared size and type are hints (the finish action checks the
  // bytes), but an obviously wrong file is refused before any storage call.
  const size = typeof input?.size === "number" ? input.size : NaN;
  const type = typeof input?.type === "string" ? input.type : "";
  if (!isCardArtMimeType(type)) {
    return { ok: false, error: CARD_ART_TYPE_MESSAGE };
  }
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: CARD_ART_EMPTY_MESSAGE };
  }
  if (size > CARD_ART_MAX_BYTES) {
    return { ok: false, error: CARD_ART_TOO_LARGE_MESSAGE };
  }

  // Clears this user's uploads whose finish never came, then signs a fresh
  // `{uuid}.upload` name in their staging folder.
  return startStagedUpload(ready.userId, "card-art");
}

/**
 * Step 3 of a card-art upload: validate the staged file, store it in
 * `card-art/{userId}/…` without camera metadata, scan it, and return its
 * public URL. Once read, the staged object is consumed (a tombstone).
 */
export async function finishCardArtUploadAction(
  stagedName: string,
): Promise<UploadArtServerResult> {
  const ready = await uploader();
  if (!ready.ok) return ready;
  // A `{uuid}.upload` name only, claimed once (0132), read back and
  // consumed (a tombstone) — anything else is "not found" and stores nothing.
  const staged = await takeStagedUpload(ready.userId, "card-art", stagedName);
  if (!staged.ok) return staged;
  return storeCardArt(ready.userId, staged.bytes);
}

/** The checks every card-art file passes before it is stored — the same
 *  ones the FormData action ran before TODO 6.10. */
async function storeCardArt(userId: string, buffer: Buffer): Promise<UploadArtServerResult> {
  if (buffer.byteLength === 0) {
    return { ok: false, error: CARD_ART_EMPTY_MESSAGE };
  }
  if (buffer.byteLength > CARD_ART_MAX_BYTES) {
    return { ok: false, error: CARD_ART_TOO_LARGE_MESSAGE };
  }

  // The actual byte sniff. `sharp(buffer).metadata()` parses the header
  // chunks of the image and throws on anything that isn't a recognized
  // raster format. Default Sharp behavior REJECTS SVG inputs unless you
  // explicitly enable them via { failOn: "none" }, which we do not —
  // so SVG (and the embedded-JS risk it carries) is rejected by default.
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    return { ok: false, error: "That doesn't look like a valid image." };
  }

  const format = metadata.format;
  if (!format || !ALLOWED_FORMATS.has(format)) {
    return { ok: false, error: CARD_ART_TYPE_MESSAGE };
  }

  // Store upright pixels with no camera metadata: same format, the
  // orientation tag applied and dropped, EXIF/GPS/XMP removed losslessly
  // (untouched bytes when there is nothing to turn or remove).
  let stored: Buffer;
  try {
    stored = await prepareUploadBytes(buffer, metadata, { maxBytes: CARD_ART_MAX_BYTES });
  } catch {
    return { ok: false, error: "That doesn't look like a valid image." };
  }

  // Storage upload: `card-art/{userId}/{uuid}.{ext}`, written with the
  // service role into the folder of the user this action authenticated.
  const ext = EXTENSION_BY_FORMAT[format] ?? "bin";
  const name = `${randomId()}.${ext}`;
  const art = userFolder("card-art", userId);

  const { error } = await art.upload(name, stored, {
    cacheControl: "3600",
    // Use Sharp's detected MIME, not the client-declared one, so the
    // stored object's Content-Type reflects reality.
    contentType: CONTENT_TYPE_BY_FORMAT[format] ?? "application/octet-stream",
    upsert: false,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const publicUrl = art.publicUrl(name);

  // NSFW auto-scan. scanImageUrl fails open (missing key / API error → not
  // flagged) so a moderation hiccup never blocks uploads; a positive flag
  // removes the just-uploaded object and rejects the upload. The bytes let
  // it send a big file as a downscaled copy (OpenAI takes ≤ 20 MB).
  const scan = await scanImageUrl(publicUrl, { bytes: stored });
  if (scan.flagged) {
    await art.remove([name]);
    return {
      ok: false,
      error: "That image was flagged by our content filter and can't be uploaded.",
    };
  }

  return { ok: true, publicUrl, path: art.path(name) };
}
