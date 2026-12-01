import "server-only";

import sharp from "sharp";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { UPRIGHT_TURN_DEGREES } from "@/lib/cards/upright";
import { isLandscapeRender } from "@/lib/render/card-image";

export { UPRIGHT_TURN_DEGREES };

// ---------------------------------------------------------------------------
// A landscape card's DOWNLOAD comes out upright (owner 2026-11-30). A Battle
// or a Split (FrameProfile.orientation "landscape") is drawn 7:5 everywhere
// it is SHOWN: the stored bake, /render-cdn, the share image, the card page
// and the creator stay landscape, untouched. Every file it is DOWNLOADED as
// is the physical card, portrait: the design turned a quarter turn
// ANTICLOCKWISE, its title running up the left edge (bottom to top) and its
// first half at the bottom. That is how Wizards prints them (Scryfall's
// portrait scans of Invasion of Zendikar and Fire // Ice), so the file
// reads when turned clockwise, like the real card. It is the same turn the
// PDF has always made (lib/render/card-pdf.ts cardSlotPlacement) and MPC's
// file made before this.
//
// Two places turn, both through this module:
//   * a PRINT file (800 ppi, a bleed, MPC, the exports' print=1) is turned
//     inside lib/render/card-print.ts, on its raw pixels after the bleed
//     (each edge's bleed is drawn in the render's own orientation first),
//     so its pHYs density is kept and nothing is decoded twice;
//   * every other download (the free stored bake, a paid live render; PNG
//     and JPEG, round and square, both faces) is turned at the end of the
//     png route's renderFace — after the corners are cut or squared, before
//     two faces are put side by side and before a JPEG is encoded.
// The turn is lossless (a quarter turn moves pixels, it never resamples), so
// a free download is still the stored bake, pixel for pixel: the corner is
// 4.3 % of the SHORT side, the same arc either way up, and the square
// corners' fills are the border's on all four corners of both frames.
//
// Never route a stored bake, a thumb, /render-cdn or the OG image through
// it: those are display. (A play export's upright PICTURE is /render-cdn's
// `turn=upright` copy of the stored bake — lib/render/upright-image.ts —
// the same turn, lib/cards/upright.ts.)
// ---------------------------------------------------------------------------

/** True when a face's download is turned upright: its frame is landscape
 *  (Battle, Split — profile overrides never change the orientation). */
export function downloadTurnsUpright(card: CardPreviewData): boolean {
  return isLandscapeRender(card);
}

/** A finished landscape PNG turned upright (a quarter turn anticlockwise):
 *  the same pixels, alpha included, as a PNG. */
export async function turnUpright(png: Uint8Array | Buffer): Promise<Buffer> {
  return sharp(png).rotate(UPRIGHT_TURN_DEGREES).png().toBuffer();
}

/** A face's download, upright: turned when the face is landscape, else the
 *  bytes as they are. */
export async function uprightDownload(card: CardPreviewData, png: Uint8Array | Buffer): Promise<Uint8Array> {
  return new Uint8Array(downloadTurnsUpright(card) ? await turnUpright(png) : png);
}
