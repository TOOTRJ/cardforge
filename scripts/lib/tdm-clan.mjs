// ---------------------------------------------------------------------------
// The Tarkir: Dragonstorm clan showcase's master (TODO 4.36 part B; template
// `tdmclan`) as a pure function — written by
// scripts/build-tdm-clan-frames.mjs and read by its test
// (tests/unit/frames/tdm-clan.test.ts), so the bucket holds what the data
// says. The numbers are lib/cards/tdm-clan.ts's (the one copy).
// ---------------------------------------------------------------------------
import { applyCardCornerMask, cardCornerRadiusPx } from "../../lib/cards/card-corner.ts";
import { TDM_CLAN_BODY_RGB, TDM_CLAN_BODY_TOP_PX } from "../../lib/cards/tdm-clan.ts";

export const W = 1500;
export const H = 2100;

/** One master: transparent above the body, the body opaque, the card's
 *  corner cut (lib/cards/card-corner.ts, the importer's cut). RGBA8. */
export function buildTdmClanMaster() {
  const buf = Buffer.alloc(W * H * 4, 0);
  const [r, g, b] = TDM_CLAN_BODY_RGB;
  for (let y = TDM_CLAN_BODY_TOP_PX; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = 255;
    }
  }
  applyCardCornerMask(buf, W, H, cardCornerRadiusPx(W, H));
  return buf;
}
