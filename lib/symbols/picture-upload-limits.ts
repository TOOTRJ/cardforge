// ---------------------------------------------------------------------------
// New mana symbols' picture upload limits — ONE source for the manager's
// early check (components/tools/custom-symbols/symbols-manager.tsx) and the
// create / replace-picture actions (lib/symbols/actions.ts, which also sniff
// the bytes). No "server-only": the browser reads it too, and a "use server"
// file may only export async functions.
//
// 4 MB fits a Vercel Function's 4.5 MB request body, so the file rides the
// action as FormData; the browser checks the same rule first, so a file the
// action would refuse never leaves it.
// ---------------------------------------------------------------------------

/** The largest symbol picture (bytes). */
export const SYMBOL_PICTURE_MAX_BYTES = 4 * 1024 * 1024;

/** Declared types the actions accept (they sniff the bytes as well). */
export const SYMBOL_PICTURE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const SYMBOL_PICTURE_EMPTY_MESSAGE = "That file is empty.";
export const SYMBOL_PICTURE_TOO_LARGE_MESSAGE = "Pictures can be up to 4 MB.";
export const SYMBOL_PICTURE_TYPE_MESSAGE = "Use a PNG, JPEG or WebP picture.";
/** What the manager says when an action carrying a picture throws (a
 *  dropped connection). */
export const SYMBOL_PICTURE_UPLOAD_FAILED_MESSAGE = "The picture didn't upload — check your connection and try again.";

export type SymbolPictureProblem = {
  error: string;
  /** The short code the tool's analytics record (lib/tools/events.ts). */
  reason: "empty_file" | "too_large" | "bad_type";
};

/** Why a file can't be a symbol's picture, or null — the actions' own rule,
 *  in their order (a file with no declared type is left to the sniff). */
export function symbolPictureProblem(file: { size: number; type: string }): SymbolPictureProblem | null {
  if (file.size <= 0) return { error: SYMBOL_PICTURE_EMPTY_MESSAGE, reason: "empty_file" };
  if (file.size > SYMBOL_PICTURE_MAX_BYTES) return { error: SYMBOL_PICTURE_TOO_LARGE_MESSAGE, reason: "too_large" };
  if (file.type && !(SYMBOL_PICTURE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { error: SYMBOL_PICTURE_TYPE_MESSAGE, reason: "bad_type" };
  }
  return null;
}
