"use server";

import "server-only";

import sharp from "sharp";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isUserStorageConfigured } from "@/lib/media/user-storage";
import {
  checkUploadRateLimit,
  uploadRateLimitFailure,
  type UploadLimitFields,
} from "@/lib/media/upload-rate-limit";
import { deleteCustomPipRow, finishPipChange, removeCustomPipObject } from "@/lib/pips/remove-pip";
import { writeCustomPip } from "@/lib/pips/write-pip";
import { pipFileProblem } from "@/lib/pips/pip-upload-limits";
import {
  isCustomPipSymbol,
  type CustomPipSymbol,
} from "@/lib/pips/override";

// ---------------------------------------------------------------------------
// Custom pip writes — upload/replace and remove a per-user pip icon.
//
// Upload hardening mirrors lib/cards/upload-art-server.ts: auth gate, size
// cap (lib/pips/pip-upload-limits.ts — 4 MB fits a Vercel Function's request
// body, so the file rides this action), Sharp byte-sniff (rejects SVG and
// non-images), then the bytes are NORMALIZED to a 256×256 PNG (cover crop,
// transparency preserved) so every stored pip is a uniform square the
// renderers can trust.
//
// The write itself — staging, the scan, the canonical object, the row and the
// re-bake — is THE custom-pip write, lib/pips/write-pip.ts (Pip Forge's
// "Use as a pip" goes through it too). Storage path is deterministic —
// custom-pips/{userId}/{symbol}.png with upsert — so replacing a pip never
// orphans objects; objects are written and removed with the service role,
// only inside the signed-in user's folder (lib/media/user-storage.ts).
// ---------------------------------------------------------------------------

const PIP_SIZE = 256;

export type CustomPipActionResult =
  | { ok: true; symbol: CustomPipSymbol; imageUrl: string | null }
  | ({ ok: false; error: string } & UploadLimitFields);

export async function saveCustomPipAction(
  formData: FormData,
): Promise<CustomPipActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!isUserStorageConfigured()) {
    return { ok: false, error: "Uploads aren't available right now." };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to customize pips." };
  }
  // The per-user upload limit (lib/media/upload-rate-limit.ts) — one
  // pip is one upload, however many objects it stages.
  const limit = await checkUploadRateLimit(user.id);
  if (!limit.ok) return uploadRateLimitFailure(limit);

  const symbolRaw = formData.get("symbol");
  if (typeof symbolRaw !== "string" || !isCustomPipSymbol(symbolRaw)) {
    return { ok: false, error: "Unknown pip symbol." };
  }
  const symbol = symbolRaw;

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "No file uploaded." };
  }
  // The declared type and the size — the rule the manager checks first
  // (lib/pips/pip-upload-limits.ts).
  const problem = pipFileProblem(file);
  if (problem) {
    return { ok: false, error: problem };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Byte sniff + normalize in one pass. Sharp throws on anything that isn't
  // a recognized raster image (SVG rejected by default). Auto-orient first
  // (EXIF, TODO 3.14): the PNG we write carries no tag, so a phone photo
  // would otherwise be stored sideways for good. Cover-crop to a square so
  // off-square uploads still fill the pip circle.
  let pngBytes: Buffer;
  try {
    pngBytes = await sharp(buffer)
      .autoOrient()
      .resize(PIP_SIZE, PIP_SIZE, { fit: "cover" })
      .png()
      .toBuffer();
  } catch {
    return { ok: false, error: "That doesn't look like a valid image." };
  }

  const written = await writeCustomPip(user.id, symbol, pngBytes);
  if (!written.ok) {
    return { ok: false, error: written.error };
  }
  return { ok: true, symbol, imageUrl: written.imageUrl };
}

export async function deleteCustomPipAction(
  symbolRaw: string,
): Promise<CustomPipActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to customize pips." };
  }
  if (!isCustomPipSymbol(symbolRaw)) {
    return { ok: false, error: "Unknown pip symbol." };
  }
  const symbol = symbolRaw;

  // The shared remove (lib/pips/remove-pip.ts — the flagged-file rescan
  // removes a pip the same way): the row, then the object, then the caches
  // and the re-bake of the owner's cards that draw it.
  const supabase = await createClient();
  const { error } = await deleteCustomPipRow(supabase, user.id, symbol);
  if (error) {
    return { ok: false, error };
  }
  await removeCustomPipObject(user.id, symbol);

  finishPipChange(user.id, symbol);
  return { ok: true, symbol, imageUrl: null };
}
