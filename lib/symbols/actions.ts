"use server";

import "server-only";

import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isUserStorageConfigured } from "@/lib/media/user-storage";
import { prepareUploadBytes } from "@/lib/media/upload-bytes";
import {
  checkUploadRateLimit,
  uploadRateLimitFailure,
  type UploadLimitFields,
} from "@/lib/media/upload-rate-limit";
import { scanImageBytes } from "@/lib/moderation/image-scan";
import { BLOCKED_CATEGORIES } from "@/lib/moderation/image-scan-core";
import { containsProfanity } from "@/lib/moderation/profanity";
import type { ToolAccessPath } from "@/lib/tools/access";
import { recordToolEventLater, type ToolEventProps } from "@/lib/tools/events";
import { checkToolAccess } from "@/lib/tools/queries";
import { PIP_FORGE_SLUG } from "@/lib/tools/pip-forge/model";
import { decodePng, fetchOwnPipFile, readOwnPip } from "@/lib/tools/pip-forge/server";
import {
  ownSymbolFileName,
  removeSymbolPictures,
  storeSymbolPicture,
  SYMBOL_PICTURE_PX,
} from "@/lib/symbols/write-symbol";
import { SYMBOL_COLUMNS, symbolFromRow, type SymbolRow } from "@/lib/symbols/queries";
import { rebakeCardsNamingSymbol, refreshSymbolOwnerPagesLater } from "@/lib/symbols/rebake";
import {
  SYMBOL_PICTURE_MAX_BYTES,
  SYMBOL_PICTURE_TYPE_MESSAGE,
  symbolPictureProblem,
} from "@/lib/symbols/picture-upload-limits";
import {
  CUSTOM_SYMBOLS_SLUG,
  LIVE_SYMBOL_CAP,
  SYMBOL_ROW_CAP,
  symbolDetailsSchema,
  symbolEditSchema,
  symbolFromForgeSchema,
  symbolIdSchema,
  symbolToken,
  type CustomSymbol,
  type SymbolDetails,
} from "@/lib/symbols/symbols";

// ---------------------------------------------------------------------------
// New mana symbols — the manager's writes (beta tool `custom-symbols`,
// migration 0193). Every action checks the viewer's access first
// (checkToolAccess: admins and testers while in beta) and records what it did
// (recordToolEventLater, after the response — counts and choices, never a
// name, a code or a picture): a success under the action's name (`create`,
// `edit`, `replace_picture`, `remove`, `restore`), a refusal under
// `<name>_failed` with a short `reason` (recordRefusal).
//
// A picture follows every upload path's rules: the upload rate limit right
// after the checks that need no bytes, a byte sniff, prepareUploadBytes
// (upright, no camera metadata), the image scan BEFORE anything is stored,
// then a 256 px PNG into the maker's own custom-pips folder
// (lib/symbols/write-symbol.ts). The row's caps (custom_symbols_guard) hold
// in the database for every role. Who WRITES the row is below: since 0205
// the insert and the edit are the server's, so for those two the tool gate
// and the picture's address are this module's to hold, not RLS's or 0127's
// media guard (which only checks an API role) — the picture is always the
// file `storeSymbolPicture` just wrote into the caller's own folder.
//
// "Remove" deletes a symbol no card of the maker's names; one a card names is
// KEPT as removed (a tombstone: the cards keep drawing it, Restore brings it
// back) — the database's delete guard decides, at the moment of the delete.
// It is not a lock: a card saved naming the code in that same instant can
// still name a deleted symbol, which the renderers draw as a placeholder.
//
// A symbol's name and code are read by anyone (a card that uses one draws for
// every viewer), so neither may hold strong language (owner decision 7,
// 2026-11-09: lib/moderation/profanity.ts, the card detector): refused with a
// field error — a symbol has no private mode to fall back to. And only THIS
// module writes them (owner 2026-11-11, migration 0205): no API role inserts
// a symbol or updates its `name`, so the check can't be skipped through the
// database API. The two writes that carry a symbol's words — the insert and
// the edit — go through the service role (`wordsClient`), AFTER the tool's
// gate and the words' check, always held to the caller's own id; every other
// write (the picture, remove, restore, delete) stays the owner's own role,
// under RLS.
//
// Nothing is revalidated: the manager follows each action's answer, and the
// renderers read the owner's symbols on every render (lib/pips/queries.ts).
// A revalidated tool page would also count as an `open` on every write. What
// a write leaves STORED — a card baked with the placeholder or the old
// picture — is re-baked after the response (lib/symbols/rebake.ts) when a
// symbol is made or its picture replaced.
// ---------------------------------------------------------------------------

const NO_ACCESS = "New mana symbols isn't open to your account right now.";
const UNAVAILABLE = "Saving symbols isn't available right now.";
const MAX_BYTES = SYMBOL_PICTURE_MAX_BYTES;
const UPLOAD_SCAN_TIMEOUT_MS = 20_000;
const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp"]);

export type SymbolResult =
  | { ok: true; symbol: CustomSymbol }
  | ({ ok: false; error: string; field?: "code" | "name" | "manaValue" | "baseColor" | "file" } & UploadLimitFields);

export type RemoveSymbolResult =
  | { ok: true; outcome: "deleted" | "kept"; symbol: CustomSymbol | null }
  | { ok: false; error: string };

type Viewer = { userId: string; via: ToolAccessPath | null };

type RefusedEvent = `${"create" | "edit" | "replace_picture" | "remove" | "restore"}_failed`;

/** A refused write, for the tool's analytics (after the response, never
 *  able to fail the action): why, as a short code — never the symbol's
 *  words. */
function recordRefusal(viewer: Viewer, event: RefusedEvent, reason: string, props: ToolEventProps = {}): void {
  recordToolEventLater({
    slug: CUSTOM_SYMBOLS_SLUG,
    userId: viewer.userId,
    event,
    access: viewer.via,
    props: { reason, ...props },
  });
}

function ready(): string | null {
  if (!isSupabaseConfigured() || !isUserStorageConfigured()) return UNAVAILABLE;
  return null;
}

/**
 * The client for the two writes that carry a symbol's public words: the
 * insert (code + name) and the edit (name). The service role — since 0205
 * no API role may make either. It bypasses RLS, so its callers do what RLS
 * did for them: they have passed `checkToolAccess` (the policy's
 * has_tool_access) and every statement names the caller's own id as
 * `owner_id`. Never hand it a row id alone.
 */
function wordsClient() {
  return createAdminClient();
}

/**
 * The DATABASE's answer to "is the tool open to this caller" — asked as the
 * caller, before a write the server's role makes for them. 0193's policies
 * asked `has_tool_access` of every insert and edit; the service role is
 * asked nothing, and the app's own gate (`checkToolAccess`) can say yes
 * where SQL says no (it reads the EFFECTIVE tier, which is Pro while billing
 * is off; SQL reads the real one). So the two writes that left RLS keep its
 * question: the server never does for a caller what their own role would
 * have been refused. A failed read is "no".
 */
async function toolOpenInDatabase(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_tool_access", { p_slug: CUSTOM_SYMBOLS_SLUG });
  return !error && data === true;
}

/** A database refusal in the maker's words. */
function writeError(error: { code?: string; message?: string } | null, code?: string): { error: string; field?: "code" } {
  const message = error?.message ?? "";
  if (error?.code === "23505") {
    return {
      error: code
        ? `You already have a symbol ${symbolToken(code)}. Pick another code (a removed one can be restored).`
        : "You already have a symbol with that code.",
      field: "code",
    };
  }
  if (message.includes("custom_symbol_limit")) {
    return { error: `You have ${LIVE_SYMBOL_CAP} symbols, the most you can keep. Remove one to make another.` };
  }
  if (message.includes("custom_symbol_row_limit")) {
    return {
      error: `You have ${SYMBOL_ROW_CAP} symbols counting removed ones. Delete a removed symbol no card uses to make another.`,
    };
  }
  if (message.includes("media_url_not_allowed")) return { error: "The picture couldn't be saved. Try again in a moment." };
  if (error?.code === "42501") return { error: NO_ACCESS };
  return { error: "The symbol couldn't be saved. Try again in a moment." };
}

/** The same refusal as a short code (writeError's branches, in its order),
 *  for the tool's analytics. */
function writeErrorReason(error: { code?: string; message?: string } | null): string {
  const message = error?.message ?? "";
  if (error?.code === "23505") return "duplicate";
  if (message.includes("custom_symbol_limit")) return "cap";
  if (message.includes("custom_symbol_row_limit")) return "row_cap";
  if (message.includes("media_url_not_allowed")) return "media_refused";
  if (error?.code === "42501") return "no_access";
  return "write_failed";
}

async function readOwnSymbol(ownerId: string, id: string): Promise<CustomSymbol | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_symbols")
    .select(SYMBOL_COLUMNS)
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !data) return null;
  return symbolFromRow(data as SymbolRow, ownerId);
}

/** The early, friendly checks before any bytes: the code is free and there
 *  is room. The database checks both again on the write. `reason` is the
 *  refusal's short code, for the tool's analytics. */
async function roomFor(
  ownerId: string,
  code: string,
): Promise<{ error: string; reason: "duplicate" | "duplicate_removed" | "cap" | "row_cap" } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_symbols")
    .select("code, deleted_at")
    .eq("owner_id", ownerId);
  if (error || !data) return null; // the write decides
  if (data.some((row) => row.code === code)) {
    const removed = data.find((row) => row.code === code)?.deleted_at;
    return removed
      ? {
          error: `You removed ${symbolToken(code)} earlier — restore it under "Removed symbols", or pick another code.`,
          reason: "duplicate_removed",
        }
      : { error: `You already have a symbol ${symbolToken(code)}. Pick another code.`, reason: "duplicate" };
  }
  if (data.filter((row) => row.deleted_at === null).length >= LIVE_SYMBOL_CAP) {
    return { error: `You have ${LIVE_SYMBOL_CAP} symbols, the most you can keep. Remove one to make another.`, reason: "cap" };
  }
  if (data.length >= SYMBOL_ROW_CAP) {
    return {
      error: `You have ${SYMBOL_ROW_CAP} symbols counting removed ones. Delete a removed symbol no card uses to make another.`,
      reason: "row_cap",
    };
  }
  return null;
}

type PictureRefusal = "no_file" | "empty_file" | "too_large" | "bad_type" | "not_an_image" | "blocked";

/** An uploaded file → the 256 px PNG to store, or the reason it can't be
 *  (in words, and as a short code for the tool's analytics). */
async function pictureFromUpload(
  file: FormDataEntryValue | null,
): Promise<{ png: Buffer } | { error: string; reason: PictureRefusal }> {
  if (!(file instanceof File)) return { error: "Choose a picture for the symbol.", reason: "no_file" };
  // The size and the declared type — the rule the manager checks first
  // (lib/symbols/picture-upload-limits.ts).
  const problem = symbolPictureProblem(file);
  if (problem) return problem;

  const buffer = Buffer.from(await file.arrayBuffer());
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    return { error: "That doesn't look like a valid image.", reason: "not_an_image" };
  }
  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    return { error: SYMBOL_PICTURE_TYPE_MESSAGE, reason: "bad_type" };
  }

  let stored: Buffer;
  try {
    stored = await prepareUploadBytes(buffer, metadata, { maxBytes: MAX_BYTES });
  } catch {
    return { error: "That doesn't look like a valid image.", reason: "not_an_image" };
  }

  // The upload scan, on the bytes BEFORE they are stored: a flagged picture
  // is never public. Fails open, like every upload scan.
  const scan = await scanImageBytes(stored, `image/${metadata.format}`, {
    categories: BLOCKED_CATEGORIES,
    timeoutMs: UPLOAD_SCAN_TIMEOUT_MS,
  });
  if (scan.flagged) {
    return { error: "That image was flagged by our content filter and can't be used.", reason: "blocked" };
  }

  try {
    // Cover-crop to a square: an off-square picture still fills the pip.
    const png = await sharp(stored)
      .resize(SYMBOL_PICTURE_PX, SYMBOL_PICTURE_PX, { fit: "cover" })
      .png()
      .toBuffer();
    return { png };
  } catch {
    return { error: "That doesn't look like a valid image.", reason: "not_an_image" };
  }
}

function detailsFrom(formData: FormData) {
  return symbolDetailsSchema.safeParse({
    code: formData.get("code") ?? "",
    name: formData.get("name") ?? "",
    manaValue: formData.get("manaValue") ?? "",
    baseColor: formData.get("baseColor") ?? "",
  });
}

/** Strong language in a symbol's public words → the field's error. */
function strongLanguageIn(words: { code?: string; name: string }): { error: string; field: "code" | "name" } | null {
  if (words.code !== undefined && containsProfanity(words.code)) {
    return { error: "Pick another code — a symbol's code is public, so it can't hold strong language.", field: "code" };
  }
  if (containsProfanity(words.name)) {
    return { error: "Pick another name — a symbol's name is public, so it can't hold strong language.", field: "name" };
  }
  return null;
}

function fieldOf(path: PropertyKey[] | undefined): "code" | "name" | "manaValue" | "baseColor" | undefined {
  const key = path?.[0];
  return key === "code" || key === "name" || key === "manaValue" || key === "baseColor" ? key : undefined;
}

async function insertSymbol(
  ownerId: string,
  details: SymbolDetails,
  png: Buffer,
  source: "upload" | "forge",
  /** Told why, as a short code, when the symbol isn't made (analytics only). */
  refused: (reason: string) => void,
): Promise<SymbolResult> {
  const stored = await storeSymbolPicture(ownerId, png);
  if (!stored.ok) {
    refused("storage_failed");
    return { ok: false, error: stored.error, field: "file" };
  }

  // The server's insert (0205): the words were checked by the caller.
  const { data, error } = await wordsClient()
    .from("custom_symbols")
    .insert({
      owner_id: ownerId,
      code: details.code,
      name: details.name,
      mana_value: details.manaValue,
      base_color: details.baseColor,
      image_url: stored.imageUrl,
      source,
    })
    .select(SYMBOL_COLUMNS)
    .single();
  if (error || !data) {
    await removeSymbolPictures(ownerId, [stored.fileName]);
    refused(writeErrorReason(error));
    return { ok: false, ...writeError(error, details.code) };
  }
  const symbol = symbolFromRow(data as SymbolRow, ownerId);
  if (!symbol) {
    refused("write_failed");
    return { ok: false, error: "The symbol couldn't be saved. Try again in a moment." };
  }
  return { ok: true, symbol };
}

/** A new symbol from an uploaded picture. */
export async function createSymbolAction(formData: FormData): Promise<SymbolResult> {
  const notReady = ready();
  if (notReady) return { ok: false, error: notReady };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };

  const refused = (reason: string, props: ToolEventProps = {}) =>
    recordRefusal(access, "create_failed", reason, { source: "upload", ...props });
  // The server's role makes this write: the database is asked what RLS
  // used to ask, as the caller (toolOpenInDatabase).
  if (!(await toolOpenInDatabase())) {
    refused("no_access");
    return { ok: false, error: NO_ACCESS };
  }

  const details = detailsFrom(formData);
  if (!details.success) {
    const issue = details.error.issues[0];
    refused("invalid", { field: fieldOf(issue?.path) ?? "other" });
    return { ok: false, error: issue?.message ?? "Check the symbol's details.", field: fieldOf(issue?.path) };
  }
  const strong = strongLanguageIn(details.data);
  if (strong) {
    refused("profanity", { field: strong.field });
    return { ok: false, ...strong };
  }
  const full = await roomFor(access.userId, details.data.code);
  if (full) {
    refused(full.reason);
    return { ok: false, error: full.error, field: full.error.includes("code") ? "code" : undefined };
  }

  // One symbol is one upload, counted before any bytes are read.
  const limit = await checkUploadRateLimit(access.userId);
  if (!limit.ok) {
    refused("rate_limited", { window: limit.window });
    return uploadRateLimitFailure(limit);
  }

  const picture = await pictureFromUpload(formData.get("file"));
  if ("error" in picture) {
    refused(picture.reason);
    return { ok: false, error: picture.error, field: "file" };
  }

  const result = await insertSymbol(access.userId, details.data, picture.png, "upload", refused);
  if (result.ok) {
    rebakeCardsNamingSymbol(access.userId, result.symbol.code);
    recordToolEventLater({
      slug: CUSTOM_SYMBOLS_SLUG,
      userId: access.userId,
      event: "create",
      access: access.via,
      props: { source: "upload", mana_value: details.data.manaValue, coloured: details.data.baseColor !== null },
    });
  }
  return result;
}

/** A new symbol from one of the maker's forged pips (Pip Forge): the pip's
 *  own 256 px picture, copied into the symbol's file. Needs both tools. */
export async function createSymbolFromForgedPipAction(input: unknown): Promise<SymbolResult> {
  const notReady = ready();
  if (notReady) return { ok: false, error: notReady };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };
  const refused = (reason: string, props: ToolEventProps = {}) =>
    recordRefusal(access, "create_failed", reason, { source: "forge", ...props });
  // The server's role makes this write: the database is asked what RLS
  // used to ask, as the caller (toolOpenInDatabase).
  if (!(await toolOpenInDatabase())) {
    refused("no_access");
    return { ok: false, error: NO_ACCESS };
  }
  if (!(await checkToolAccess(PIP_FORGE_SLUG))) {
    refused("no_forge_access");
    return { ok: false, error: "Pip Forge isn't open to your account right now." };
  }

  const parsed = symbolFromForgeSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    refused("invalid", { field: fieldOf(issue?.path) ?? "other" });
    return { ok: false, error: issue?.message ?? "Check the symbol's details.", field: fieldOf(issue?.path) };
  }
  const strong = strongLanguageIn(parsed.data);
  if (strong) {
    refused("profanity", { field: strong.field });
    return { ok: false, ...strong };
  }
  const full = await roomFor(access.userId, parsed.data.code);
  if (full) {
    refused(full.reason);
    return { ok: false, error: full.error, field: full.error.includes("code") ? "code" : undefined };
  }

  const limit = await checkUploadRateLimit(access.userId);
  if (!limit.ok) {
    refused("rate_limited", { window: limit.window });
    return uploadRateLimitFailure(limit);
  }

  const pip = await readOwnPip(access.userId, parsed.data.forgedPipId);
  if (!pip) {
    refused("pip_gone");
    return { ok: false, error: "That forged pip is gone." };
  }
  const bytes = await fetchOwnPipFile(access.userId, pip.files.pip, "pip");
  // The forge's file IS a 256 px PNG made by the server: checked, never
  // trusted blindly — a file of another size is refused, not resized.
  const pixels = bytes ? await decodePng(bytes) : null;
  if (!bytes || !pixels || pixels.width !== SYMBOL_PICTURE_PX || pixels.height !== SYMBOL_PICTURE_PX) {
    refused("pip_unreadable");
    return { ok: false, error: "The pip's picture couldn't be read. Try again in a moment." };
  }

  const details: SymbolDetails = {
    code: parsed.data.code,
    name: parsed.data.name,
    manaValue: parsed.data.manaValue,
    baseColor: parsed.data.baseColor,
  };
  const result = await insertSymbol(access.userId, details, Buffer.from(bytes), "forge", refused);
  if (result.ok) {
    rebakeCardsNamingSymbol(access.userId, result.symbol.code);
    recordToolEventLater({
      slug: CUSTOM_SYMBOLS_SLUG,
      userId: access.userId,
      event: "create",
      access: access.via,
      props: { source: "forge", mana_value: details.manaValue, coloured: details.baseColor !== null },
    });
  }
  return result;
}

/** A symbol's name and meaning (its code never changes). */
export async function updateSymbolAction(input: unknown): Promise<SymbolResult> {
  if (!isSupabaseConfigured() || !isAdminConfigured()) return { ok: false, error: UNAVAILABLE };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };
  const refused = (reason: string, props: ToolEventProps = {}) => recordRefusal(access, "edit_failed", reason, props);
  // The server's role makes this write: the database is asked what RLS
  // used to ask, as the caller (toolOpenInDatabase).
  if (!(await toolOpenInDatabase())) {
    refused("no_access");
    return { ok: false, error: NO_ACCESS };
  }
  const parsed = symbolEditSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    refused("invalid", { field: fieldOf(issue?.path) ?? "other" });
    return { ok: false, error: issue?.message ?? "Check the symbol's details.", field: fieldOf(issue?.path) };
  }
  const strong = strongLanguageIn({ name: parsed.data.name });
  if (strong) {
    refused("profanity", { field: strong.field });
    return { ok: false, ...strong };
  }
  const before = await readOwnSymbol(access.userId, parsed.data.id);
  if (!before) {
    refused("gone");
    return { ok: false, error: "That symbol is gone." };
  }
  if (before.deletedAt) {
    refused("removed");
    return { ok: false, error: "Restore the symbol to change it." };
  }

  // The server's update (0205: no API role writes `name`), held to the
  // caller's own row — the service role has no RLS to hold it for us.
  const { data, error } = await wordsClient()
    .from("custom_symbols")
    .update({ name: parsed.data.name, mana_value: parsed.data.manaValue, base_color: parsed.data.baseColor })
    .eq("id", parsed.data.id)
    .eq("owner_id", access.userId)
    .is("deleted_at", null)
    .select(SYMBOL_COLUMNS)
    .maybeSingle();
  const symbol = data ? symbolFromRow(data as SymbolRow, access.userId) : null;
  if (error || !symbol) {
    refused(writeErrorReason(error ?? null));
    return { ok: false, ...writeError(error ?? null) };
  }
  recordToolEventLater({
    slug: CUSTOM_SYMBOLS_SLUG,
    userId: access.userId,
    event: "edit",
    access: access.via,
    props: {
      renamed: before.name !== symbol.name,
      meaning_changed: before.manaValue !== symbol.manaValue || before.baseColor !== symbol.baseColor,
    },
  });
  refreshSymbolOwnerPagesLater(access.userId);
  return { ok: true, symbol };
}

/** A new picture for a symbol: a new file, then the row, then the old file
 *  goes. */
export async function replaceSymbolPictureAction(formData: FormData): Promise<SymbolResult> {
  const notReady = ready();
  if (notReady) return { ok: false, error: notReady };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };
  const refused = (reason: string, props: ToolEventProps = {}) =>
    recordRefusal(access, "replace_picture_failed", reason, props);
  const id = symbolIdSchema.safeParse({ id: formData.get("id") });
  if (!id.success) {
    refused("gone");
    return { ok: false, error: "That symbol is gone." };
  }
  const before = await readOwnSymbol(access.userId, id.data.id);
  if (!before) {
    refused("gone");
    return { ok: false, error: "That symbol is gone." };
  }
  if (before.deletedAt) {
    refused("removed");
    return { ok: false, error: "Restore the symbol to change it." };
  }

  const limit = await checkUploadRateLimit(access.userId);
  if (!limit.ok) {
    refused("rate_limited", { window: limit.window });
    return uploadRateLimitFailure(limit);
  }

  const picture = await pictureFromUpload(formData.get("file"));
  if ("error" in picture) {
    refused(picture.reason);
    return { ok: false, error: picture.error, field: "file" };
  }

  const stored = await storeSymbolPicture(access.userId, picture.png);
  if (!stored.ok) {
    refused("storage_failed");
    return { ok: false, error: stored.error, field: "file" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_symbols")
    .update({ image_url: stored.imageUrl })
    .eq("id", id.data.id)
    .eq("owner_id", access.userId)
    .is("deleted_at", null)
    .select(SYMBOL_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    await removeSymbolPictures(access.userId, [stored.fileName]);
    refused(writeErrorReason(error ?? null));
    return { ok: false, ...writeError(error ?? null) };
  }
  const symbol = symbolFromRow(data as SymbolRow, access.userId);
  if (!symbol) {
    refused("write_failed");
    return { ok: false, error: "The picture couldn't be saved. Try again in a moment." };
  }
  const old = ownSymbolFileName(access.userId, before.imageUrl);
  if (old && old !== stored.fileName) await removeSymbolPictures(access.userId, [old]);
  rebakeCardsNamingSymbol(access.userId, symbol.code);
  recordToolEventLater({
    slug: CUSTOM_SYMBOLS_SLUG,
    userId: access.userId,
    event: "replace_picture",
    access: access.via,
  });
  return { ok: true, symbol };
}

/** Remove a symbol: deleted for good when no card of the maker's names it,
 *  else kept as removed (its cards keep drawing it). A removed symbol no card
 *  names any more is deleted for good the same way. */
export async function removeSymbolAction(input: unknown): Promise<RemoveSymbolResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: UNAVAILABLE };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };
  const refused = (reason: string, props: ToolEventProps = {}) => recordRefusal(access, "remove_failed", reason, props);
  const parsed = symbolIdSchema.safeParse(input);
  if (!parsed.success) {
    refused("gone");
    return { ok: false, error: "That symbol is already gone." };
  }
  const before = await readOwnSymbol(access.userId, parsed.data.id);
  if (!before) {
    refused("gone");
    return { ok: false, error: "That symbol is already gone." };
  }

  const supabase = await createClient();
  const { data: deleted, error: deleteError } = await supabase
    .from("custom_symbols")
    .delete()
    .eq("id", parsed.data.id)
    .eq("owner_id", access.userId)
    .select("id");

  let outcome: "deleted" | "kept";
  let symbol: CustomSymbol | null = null;
  if (!deleteError && deleted?.length) {
    outcome = "deleted";
    const file = ownSymbolFileName(access.userId, before.imageUrl);
    if (file && isUserStorageConfigured()) await removeSymbolPictures(access.userId, [file]);
  } else if (deleteError?.message?.includes("custom_symbol_in_use")) {
    if (before.deletedAt) {
      refused("in_use", { was_removed: true });
      return {
        ok: false,
        error: `A card still uses ${symbolToken(before.code)}, so it stays here for that card. Take it off your cards first.`,
      };
    }
    const { data, error } = await supabase
      .from("custom_symbols")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", parsed.data.id)
      .eq("owner_id", access.userId)
      .is("deleted_at", null)
      .select(SYMBOL_COLUMNS)
      .maybeSingle();
    symbol = data ? symbolFromRow(data as SymbolRow, access.userId) : null;
    if (error || !symbol) {
      refused("write_failed", { was_removed: false });
      return { ok: false, error: "The symbol couldn't be removed. Try again in a moment." };
    }
    outcome = "kept";
  } else {
    if (deleteError?.code === "42501") {
      refused("no_access", { was_removed: before.deletedAt !== null });
      return { ok: false, error: NO_ACCESS };
    }
    refused("write_failed", { was_removed: before.deletedAt !== null });
    return { ok: false, error: "The symbol couldn't be removed. Try again in a moment." };
  }

  recordToolEventLater({
    slug: CUSTOM_SYMBOLS_SLUG,
    userId: access.userId,
    event: "remove",
    access: access.via,
    props: { kept: outcome === "kept", was_removed: before.deletedAt !== null },
  });
  refreshSymbolOwnerPagesLater(access.userId);
  return { ok: true, outcome, symbol };
}

/** Bring a removed symbol back (it counts toward the cap again). */
export async function restoreSymbolAction(input: unknown): Promise<SymbolResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: UNAVAILABLE };
  const access = await checkToolAccess(CUSTOM_SYMBOLS_SLUG);
  if (!access) return { ok: false, error: NO_ACCESS };
  const refused = (reason: string) => recordRefusal(access, "restore_failed", reason);
  const parsed = symbolIdSchema.safeParse(input);
  if (!parsed.success) {
    refused("gone");
    return { ok: false, error: "That symbol is gone." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custom_symbols")
    .update({ deleted_at: null })
    .eq("id", parsed.data.id)
    .eq("owner_id", access.userId)
    .not("deleted_at", "is", null)
    .select(SYMBOL_COLUMNS)
    .maybeSingle();
  const symbol = data ? symbolFromRow(data as SymbolRow, access.userId) : null;
  if (error) {
    refused(writeErrorReason(error));
    return { ok: false, ...writeError(error) };
  }
  if (!symbol) {
    refused("gone");
    return { ok: false, error: "That symbol isn't in your removed symbols any more." };
  }
  recordToolEventLater({ slug: CUSTOM_SYMBOLS_SLUG, userId: access.userId, event: "restore", access: access.via });
  refreshSymbolOwnerPagesLater(access.userId);
  return { ok: true, symbol };
}
