// ---------------------------------------------------------------------------
// Custom watermark / land icon upload limits — ONE source for the server
// action (lib/cards/upload-watermark-server.ts, which also sniffs the bytes),
// the pickers' early check before they send a file (watermark-picker.tsx,
// land-icon-panel.tsx) and the guest creator's on a picture it keeps in the
// browser until sign-in (TODO HM3). No "server-only": the browser reads it
// too. 2 MB fits a Vercel Function's 4.5 MB request body, so the file rides
// the action as FormData.
// ---------------------------------------------------------------------------

/** The largest watermark file (bytes). */
export const WATERMARK_MAX_BYTES = 2 * 1024 * 1024;

/** Transparency-capable types only: an opaque mark stamps a rectangle. */
export const WATERMARK_MIME_TYPES = ["image/png", "image/webp"] as const;

export const WATERMARK_TYPE_MESSAGE = "Watermarks must be PNG or WebP (transparency required).";
export const WATERMARK_TOO_LARGE_MESSAGE = "Watermark images must be 2 MB or smaller.";
/** What a picker says when the action throws (a dropped connection). */
export const WATERMARK_UPLOAD_FAILED_MESSAGE = "The upload didn't go through — check your connection and try again.";

/** Why a picked file can't be a watermark, or null. The server checks the
 *  bytes themselves when it is uploaded — so, like the action, a file the
 *  browser gives no type (no extension) goes on to that check. */
export function watermarkFileProblem(file: { size: number; type: string }): string | null {
  if (file.type && !(WATERMARK_MIME_TYPES as readonly string[]).includes(file.type)) return WATERMARK_TYPE_MESSAGE;
  if (file.size <= 0) return "Empty file.";
  if (file.size > WATERMARK_MAX_BYTES) return WATERMARK_TOO_LARGE_MESSAGE;
  return null;
}
