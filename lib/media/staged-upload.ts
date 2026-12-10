import "server-only";

import { STAGED_TOMBSTONE, userUploadStaging } from "@/lib/media/user-storage";
import { CARD_ART_STAGED_MAX_AGE_MS } from "@/lib/cards/art-upload-limits";
import { claimStagedCardArt } from "@/lib/cards/art-upload-claim";
import { isUuid, randomId } from "@/lib/ids";

// ---------------------------------------------------------------------------
// The server half of every upload whose file is too big for a Vercel
// Function's request body (4.5 MB, 413 FUNCTION_PAYLOAD_TOO_LARGE before our
// code runs, whatever `serverActions.bodySizeLimit` says): card art (20 MiB,
// lib/cards/upload-art-server.ts), profile pictures (8 MB,
// lib/profile/upload-server.ts) and covers (5 MB,
// lib/media/upload-cover-server.ts). Each is three calls:
//
//   1. a START action — auth, the upload rate limit (counted there, once),
//      the declared size and type against ITS path's cap — then
//      startStagedUpload(): a signed upload URL for ONE server-made name in
//      the caller's folder of the PRIVATE staging bucket `card-art-incoming`
//      (migration 0131: 20 MiB, png / jpeg / webp / gif, no policy, never
//      public, no picture column accepts it — 0127);
//   2. the browser PUTs the file there (lib/media/staged-upload-client.ts);
//   3. a FINISH action — auth, then takeStagedUpload(): the name must be one
//      the start of THAT purpose makes, the finish CLAIMS it (migration
//      0132's claim_card_art_upload — generic per (user, name): exactly one
//      of any number of finishes racing on one name gets true), reads the
//      bytes back with the service role and consumes the staged object —
//      then the path's own checks run on the bytes (real size, byte sniff,
//      strip, scan) before anything is stored.
//
// The PURPOSE is bound into the staged name, so a start counted for one path
// can't be finished as another (each path has its own cap and its own
// processing): card art keeps `{uuid}.upload`, a profile picture is
// `{uuid}.profile.upload`, a cover `{uuid}.cover.upload`. Every name is a
// bare file name the server made; the key is forced into `{userId}/` by
// userUploadStaging (lib/media/user-storage.ts).
//
// Once read, the staged object is REPLACED by a tombstone rather than
// deleted: a signed upload URL (valid 2 hours) only refuses to overwrite, so
// a deleted key could be put again — and, without the claim, finished again
// on one counted upload. The tombstone goes with the user's next start once
// the URL has long expired (CARD_ART_STAGED_MAX_AGE_MS).
// ---------------------------------------------------------------------------

export type StagedUploadPurpose = "card-art" | "profile" | "cover";

const SUFFIX: Record<StagedUploadPurpose, string> = {
  "card-art": ".upload",
  profile: ".profile.upload",
  cover: ".cover.upload",
};

/** What a finish answers for a name it can't take: not one this purpose's
 *  start makes, claimed already, nothing staged, or consumed. */
export const STAGED_UPLOAD_NOT_FOUND = "That upload wasn't found — try again.";

/** What a start answers when no upload URL can be made. */
export const STAGED_UPLOAD_UNAVAILABLE = "Uploads aren't available right now.";

export type StagedUploadTicket = {
  /** The staged object's name — what the finish call names. */
  name: string;
  /** Its key in the staging bucket, `{userId}/{name}`, and the signed upload
   *  token (valid 2 hours, this one object only). */
  path: string;
  token: string;
};

/** A fresh staged name for `purpose`: `{uuid}` + the purpose's suffix. */
export function stagedUploadName(purpose: StagedUploadPurpose): string {
  return `${randomId()}${SUFFIX[purpose]}`;
}

/** True for a name the start of `purpose` makes — and only that purpose's:
 *  `{uuid}.profile.upload` ends in `.upload` too, but `{uuid}.profile` is no
 *  uuid, so card art refuses it. No other string reaches storage. */
export function isStagedUploadName(purpose: StagedUploadPurpose, name: unknown): name is string {
  const suffix = SUFFIX[purpose];
  return typeof name === "string" && name.endsWith(suffix) && isUuid(name.slice(0, -suffix.length));
}

/**
 * Step 1's storage half, AFTER the start action's auth, rate limit and
 * declared-size check: clear the user's staged objects whose finish never
 * came (best-effort — a failure here must not stop the upload), then sign a
 * fresh name of `purpose` in their staging folder.
 */
export async function startStagedUpload(
  userId: string,
  purpose: StagedUploadPurpose,
): Promise<({ ok: true } & StagedUploadTicket) | { ok: false; error: string }> {
  const staging = userUploadStaging(userId);
  try {
    await staging.removeOlderThan(CARD_ART_STAGED_MAX_AGE_MS);
  } catch {
    // ignore
  }

  const name = stagedUploadName(purpose);
  const { data, error } = await staging.createUploadUrl(name);
  if (error || !data) {
    return { ok: false, error: STAGED_UPLOAD_UNAVAILABLE };
  }
  return { ok: true, name, path: data.path, token: data.token };
}

/**
 * Step 3's storage half, AFTER the finish action's auth: the staged bytes of
 * `name`, read once. A name of another purpose, a lost or failed claim,
 * nothing staged or a tombstone is "not found" — and reads and stores
 * nothing. The bytes are NOT checked here: the caller runs its path's own
 * size, sniff, strip and scan on them.
 */
export async function takeStagedUpload(
  userId: string,
  purpose: StagedUploadPurpose,
  name: unknown,
): Promise<{ ok: true; bytes: Buffer } | { ok: false; error: string }> {
  if (!isStagedUploadName(purpose, name)) {
    return { ok: false, error: STAGED_UPLOAD_NOT_FOUND };
  }

  // ONE finish per staged upload, even when several arrive at once: only
  // the call that wins the claim goes on. A lost or failed claim reads and
  // stores nothing — the upload is started again.
  if (!(await claimStagedCardArt(userId, name))) {
    return { ok: false, error: STAGED_UPLOAD_NOT_FOUND };
  }
  const staging = userUploadStaging(userId);
  const staged = await staging.download(name);
  if (!staged.bytes || isTombstone(staged.bytes)) {
    return { ok: false, error: STAGED_UPLOAD_NOT_FOUND };
  }
  // The staged file has served its purpose once read: its bytes never
  // outlive this call. It is REPLACED by a tombstone rather than deleted
  // (see the header); if the tombstone can't be written it is removed — the
  // claim still stops a second finish.
  const consumed = await staging.markConsumed(name).catch(() => ({ error: { message: "tombstone failed" } }));
  if (consumed.error) {
    await staging.remove([name]).catch(() => undefined);
  }
  return { ok: true, bytes: staged.bytes };
}

/** A staged object a finish already consumed (user-storage markConsumed). */
function isTombstone(bytes: Buffer): boolean {
  return bytes.byteLength === STAGED_TOMBSTONE.byteLength && bytes.equals(Buffer.from(STAGED_TOMBSTONE));
}
