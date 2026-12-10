// ---------------------------------------------------------------------------
// Custom pip upload limits — ONE source for the manager's early check
// (components/creator/custom-pips-manager.tsx) and the upload action
// (lib/pips/actions.ts, which also sniffs the bytes). No "server-only": the
// browser reads it too, and a "use server" file may only export async
// functions.
//
// 4 MB fits a Vercel Function's 4.5 MB request body, so the file rides the
// action as FormData; the browser checks the same rule first, so a file the
// action would refuse never leaves it.
// ---------------------------------------------------------------------------

/** The largest pip picture (bytes). */
export const PIP_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

/** Declared types the action accepts (it sniffs the bytes as well). */
export const PIP_UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const PIP_UPLOAD_TYPE_MESSAGE = "Only PNG, JPEG, and WebP images are allowed.";
export const PIP_UPLOAD_EMPTY_MESSAGE = "Empty file.";
export const PIP_UPLOAD_TOO_LARGE_MESSAGE = "Image must be 4 MB or smaller.";
/** What the manager says when the action throws (a dropped connection). */
export const PIP_UPLOAD_FAILED_MESSAGE = "The pip didn't upload — check your connection and try again.";

/** Why a file can't be a pip, or null — the action's own rule, in its order
 *  (a file with no declared type is left to the byte sniff). */
export function pipFileProblem(file: { size: number; type: string }): string | null {
  if (file.type && !(PIP_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) return PIP_UPLOAD_TYPE_MESSAGE;
  if (file.size <= 0) return PIP_UPLOAD_EMPTY_MESSAGE;
  if (file.size > PIP_UPLOAD_MAX_BYTES) return PIP_UPLOAD_TOO_LARGE_MESSAGE;
  return null;
}
