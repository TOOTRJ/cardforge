"use server";

import "server-only";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { scanImageUrl } from "@/lib/moderation/image-scan";
import { prepareUploadBytes } from "@/lib/media/upload-bytes";
import {
  fileNameInFolder,
  isUserStorageConfigured,
  userFolder,
} from "@/lib/media/user-storage";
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
  PROFILE_MEDIA_MAX_BYTES,
  PROFILE_MEDIA_TOO_LARGE_MESSAGE,
  profileMediaFileProblem,
} from "@/lib/profile/media-upload-limits";
import {
  checkUploadRateLimit,
  uploadRateLimitFailure,
  type UploadLimitFields,
} from "@/lib/media/upload-rate-limit";
import {
  isDefaultProfileMedia,
  type ProfileMediaKind,
} from "@/lib/profile/default-media";
import { revalidateProfileEmbeds, revalidateProfileMedia, revalidateProfilePage } from "@/lib/profile/username";
import { randomId } from "@/lib/ids";

// ---------------------------------------------------------------------------
// Profile-media upload (avatar / banner): validates bytes via Sharp, uploads
// to the `profile-media` bucket under `{owner_id}/{kind}-{uuid}.{ext}`, and
// writes the public URL onto the corresponding profiles column (avatar_url
// or banner_url).
//
// The bytes don't ride an action: the cap (8 MB,
// lib/profile/media-upload-limits.ts) is more than a Vercel Function's
// 4.5 MB request body, so an upload is three calls, like card art's
// (lib/media/staged-upload.ts; the browser half is
// lib/profile/media-upload-client.ts):
//
//   1. startProfileMediaUploadAction({ kind, size, type }) — auth, the kind,
//      the upload rate limit (counted HERE, once), the declared size and
//      type, then a signed URL for ONE `{uuid}.profile.upload` object in the
//      caller's folder of the PRIVATE staging bucket;
//   2. the browser PUTs the file there;
//   3. finishProfileMediaUploadAction(kind, name) — auth, the kind, then the
//      staged bytes (a profile name only, claimed once, consumed) through
//      what the FormData action ran: the real size, the Sharp sniff, the
//      format whitelist, prepareUploadBytes, the store, the NSFW scan, the
//      row update and the previous object's removal.
//
// Objects are written and removed with the service role, only ever inside
// the signed-in user's own folder (lib/media/user-storage.ts — users hold no
// storage write policy since migration 0126).
//
// Two kinds share one bucket so we can pin a single 8 MB cap. Per-kind size
// hints (banner is much wider) are a UI/UX detail enforced on the client;
// the server's job is "no bigger than the cap, no non-image formats."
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

/**
 * Pulls the bucket-relative key out of a Supabase Storage public URL so we
 * can pass it to `.remove()`. Returns null if the URL doesn't belong to the
 * given bucket (e.g. a stale URL from before this code shipped, or a hand-
 * pasted one). Tolerant of trailing query strings.
 */
function extractBucketPath(url: string, bucket: string): string | null {
  try {
    const u = new URL(url);
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = u.pathname.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(u.pathname.slice(idx + marker.length));
  } catch {
    return null;
  }
}

export type UploadProfileMediaResult =
  | { ok: true; publicUrl: string }
  | ({ ok: false; error: string } & UploadLimitFields);

export type StartProfileMediaUploadResult =
  | ({ ok: true } & StagedUploadTicket)
  | ({ ok: false; error: string } & UploadLimitFields);

type Ready = { ok: true; userId: string } | { ok: false; error: string };

/** Configured, signed in, and `kind` one of the two known kinds (it arrives
 *  from the browser and names the stored file). */
async function uploader(kind: unknown): Promise<Ready> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!isUserStorageConfigured()) {
    return { ok: false, error: "Uploads aren't available right now." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to upload media." };
  }
  if (kind !== "avatar" && kind !== "banner") {
    return { ok: false, error: "Unknown image kind." };
  }
  return { ok: true, userId: user.id };
}

/**
 * Step 1 of an avatar / banner upload: a signed URL to put the file into the
 * caller's staging folder. Counts the upload against the rate limit.
 */
export async function startProfileMediaUploadAction(input: {
  kind: ProfileMediaKind;
  size: number;
  type: string;
}): Promise<StartProfileMediaUploadResult> {
  const ready = await uploader(input?.kind);
  if (!ready.ok) return ready;

  // The per-user upload limit (lib/media/upload-rate-limit.ts),
  // before any work — this is the one call per upload that counts.
  const limit = await checkUploadRateLimit(ready.userId);
  if (!limit.ok) return uploadRateLimitFailure(limit);

  // The declared size and type are hints (the finish checks the bytes), but
  // an obviously wrong file is refused before any storage call.
  const problem = profileMediaFileProblem({
    size: typeof input?.size === "number" && Number.isFinite(input.size) ? input.size : 0,
    type: typeof input?.type === "string" ? input.type : "",
  });
  if (problem) return { ok: false, error: problem };

  return startStagedUpload(ready.userId, "profile");
}

/**
 * Step 3 of an avatar / banner upload: take the staged file, check, store,
 * scan it and point the profile at it. Once read, the staged object is
 * consumed (a tombstone).
 */
export async function finishProfileMediaUploadAction(
  kind: ProfileMediaKind,
  stagedName: string,
): Promise<UploadProfileMediaResult> {
  const ready = await uploader(kind);
  if (!ready.ok) return ready;
  const staged = await takeStagedUpload(ready.userId, "profile", stagedName);
  if (!staged.ok) return staged;
  return storeProfileMedia(ready.userId, kind, staged.bytes);
}

/** The checks every avatar / banner passes before it is stored, the store,
 *  the scan and the row — what the FormData action ran on its file. */
async function storeProfileMedia(
  userId: string,
  kind: ProfileMediaKind,
  buffer: Buffer,
): Promise<UploadProfileMediaResult> {
  if (buffer.byteLength === 0) {
    return { ok: false, error: CARD_ART_EMPTY_MESSAGE };
  }
  if (buffer.byteLength > PROFILE_MEDIA_MAX_BYTES) {
    return { ok: false, error: PROFILE_MEDIA_TOO_LARGE_MESSAGE };
  }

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

  // Upright pixels, no EXIF orientation tag (lib/media/orientation.ts): the
  // settings page shows a phone-photo avatar upright, and so must the
  // profile OG image, which is drawn by Satori (TODO 3.14). No camera
  // metadata — a selfie's GPS is where someone lives (TODO 3.14a).
  let stored: Buffer;
  try {
    stored = await prepareUploadBytes(buffer, metadata, { maxBytes: PROFILE_MEDIA_MAX_BYTES });
  } catch {
    return { ok: false, error: "That doesn't look like a valid image." };
  }

  const ext = EXTENSION_BY_FORMAT[format] ?? "bin";
  // Random filename per upload (a new public URL, so no CDN copy of the old
  // image can answer for it). The previous object (if any) is deleted just
  // below so the bucket doesn't accumulate dead files per user.
  const name = `${kind}-${randomId()}.${ext}`;
  const media = userFolder("profile-media", userId);
  const supabase = await createClient();

  // Remember the previous object for this kind; it is deleted only AFTER
  // the new upload, its moderation scan and the profile update all
  // succeed. Deleting first meant a failed upload (or a flagged image) left
  // the profile pointing at an object that no longer existed.
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select(kind === "avatar" ? "avatar_url" : "banner_url")
    .eq("id", userId)
    .maybeSingle();
  const previousUrl =
    (existingProfile as Record<string, string | null> | null)?.[
      kind === "avatar" ? "avatar_url" : "banner_url"
    ] ?? null;
  const previousName = ownMediaName(userId, previousUrl);

  const { error: uploadErr } = await media.upload(name, stored, {
    cacheControl: "3600",
    contentType: CONTENT_TYPE_BY_FORMAT[format] ?? "application/octet-stream",
    upsert: false,
  });

  if (uploadErr) {
    return { ok: false, error: uploadErr.message };
  }

  const publicUrl = media.publicUrl(name);

  // NSFW auto-scan, same as card art (lib/cards/upload-art-server.ts) — the
  // profile copy of this pipeline predates the scan and never got it, so an
  // avatar/banner was the one human upload that skipped moderation. Fails
  // open on a missing key; a positive flag removes the object and rejects.
  const scan = await scanImageUrl(publicUrl);
  if (scan.flagged) {
    await media.remove([name]);
    return {
      ok: false,
      error: "That image was flagged by our content filter and can't be used.",
    };
  }

  const update =
    kind === "avatar"
      ? { avatar_url: publicUrl }
      : { banner_url: publicUrl };
  const { error: updateErr } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", userId);

  if (updateErr) {
    // The new object is orphaned but the profile still shows the OLD image —
    // remove the new one so nothing dangles.
    await media.remove([name]);
    return { ok: false, error: updateErr.message };
  }

  // Best-effort cleanup of the previous object, now that the row points at
  // the new one — only ever an object in this user's own folder.
  if (previousName && previousName !== name) {
    await media.remove([previousName]);
  }

  // Bust both the settings page (so the form re-renders the new URL) and
  // any profile view of this user.
  revalidatePath("/settings");
  await revalidateProfilePage(supabase, userId);
  // …and the card pages that show the picture (static for a day).
  revalidateProfileEmbeds(userId);

  return { ok: true, publicUrl };
}

/** File name of the object behind a stored avatar/banner URL — only when it
 *  sits in `userId`'s own profile-media folder. A default path, an OAuth
 *  avatar, or a URL pointing into ANOTHER user's folder (profiles.avatar_url
 *  is the owner's to write) is null: the service role never deletes it. */
function ownMediaName(userId: string, url: string | null): string | null {
  const path = url ? extractBucketPath(url, "profile-media") : null;
  return path ? fileNameInFolder(userId, path) : null;
}

/** The file name behind the profile's current avatar/banner, if it is one of
 *  the user's own uploads (see ownMediaName). */
async function storedMediaName(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  kind: ProfileMediaKind,
): Promise<string | null> {
  const column = kind === "avatar" ? "avatar_url" : "banner_url";
  const { data } = await supabase
    .from("profiles")
    .select(column)
    .eq("id", userId)
    .maybeSingle();
  const currentUrl = (data as Record<string, string | null> | null)?.[column] ?? null;
  return ownMediaName(userId, currentUrl);
}

/** Use one of the built-in images (public/defaults). `path` must be a value
 *  from lib/profile/default-media — anything else is refused, so this can
 *  never be used to point a profile at an arbitrary URL. */
export async function chooseDefaultProfileMediaAction(
  kind: ProfileMediaKind,
  path: string,
): Promise<UploadProfileMediaResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in first." };
  if (!isDefaultProfileMedia(path, kind)) {
    return { ok: false, error: "That isn't one of the built-in images." };
  }

  const supabase = await createClient();
  const previousName = await storedMediaName(supabase, user.id, kind);
  const { error } = await supabase
    .from("profiles")
    .update(kind === "avatar" ? { avatar_url: path } : { banner_url: path })
    .eq("id", user.id);
  if (error) return { ok: false, error: "Couldn't save that image. Please try again." };

  // The uploaded image goes only once the row no longer points at it (a
  // failed update must not leave the profile on a deleted object).
  // Best-effort: without service-role storage the file is merely orphaned.
  if (previousName && isUserStorageConfigured()) {
    await userFolder("profile-media", user.id).remove([previousName]);
  }

  await revalidateProfileMedia(supabase, user.id);
  return { ok: true, publicUrl: path };
}
