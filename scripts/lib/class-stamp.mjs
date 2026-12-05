// ---------------------------------------------------------------------------
// class-stamp.mjs — the holofoil stamp's notch on the Class and Case frames
// (TODO 4.5e PR 2; owner decision 10a, 2026-12-04: an addition each card
// opts into, `frame_style.stamp`). DATA only: the printed arch, measured
// once; scripts/build-class-stamp.mjs draws the piece from it and the app's
// copy is lib/cards/holo-stamp.ts CLASS_ARCH_LIFT_PX (a unit test holds the
// two equal).
//
// What print does (Scryfall PNGs, 745 × 1040 resampled to 1500 × 2100 with
// lanczos for measuring only; 2026-12-05): the stamp does NOT arch the
// pinline as M15's notch does — the type bar's bottom ring and the dark
// line under it stay straight, and the BLACK border rises into the frame's
// foot (the strip of frame under the type bar) along an arch over the oval
// (48 of the 62 plain black-bordered Classes, 16 of the 24 plain Cases: the
// rares, `security_stamp: oval`). On 21 of them (AFR #29 #202 #217 #222
// #228 #230 #233, CLB #663, BLB #6 #75 #124 #180, BLC #14 #22 #31 #36, MKC
// #19, MKM #10 #45 #114 #155; MKM #80 and BLB #111 are cropped off-centre)
// the strip's lower edge, read column by column against its own straight
// row (1928–1931), rises from |x − 750| = 66 to the strip's whole height
// (17 px on print) by |x − 750| ≈ 24 — 1.5 / 3.5 / 6 / 8 / 11 / 13 / 14 px
// at 64 / 60 / 56 / 50 / 42 / 36 / 30 (the median of the 21, both sides,
// symmetric within 1 px). One ellipse fits it within 0.6 px (lift = 51.04 ·
// √(1 − (d / 89.5)²) − 34, d = |x − 750|), which this table samples; past
// the strip's height it carries the arch on into the dark line under the
// ring (black on black there). The oval sits 6 px above M15's (its bright
// silver reads 686–814 × 1921–1986 on BLB / BLC / MKM / MKC, where M15's
// prints read 1927–1992): CLASS_HOLO_STAMP_OVAL in lib/cards/holo-stamp.ts.
//
// Our masters' foot (class/*, case/* — Card Conjurer's class pack): the
// ring 1896–1906, the dark line 1907–1917, the strip 1918–1932, the black
// border from 1933 (every key, and the Class's pair masters, whose foot is
// the gold master's). The notch is the border LIFTED: black, its alpha the
// share of each pixel the risen border covers — ONE piece for every master
// (over any foot it is the black rising there and nothing else), keyed `k`.
// ---------------------------------------------------------------------------

/** The arch's measure and the piece's geometry (HD px on the 1500 × 2100
 *  card). */
export const CLASS_STAMP = Object.freeze({
  measuredOn: "2026-12-05",
  scope: "21 stamped plain black-bordered printings of layout:class / layout:case (AFR, CLB, BLB, BLC, MKC, MKM)",
  /** How far the black border rises (HD px) at |x − 750| = 0, 2, 4, …
   *  (linear between; 0 from the last entry on). */
  lift: Object.freeze([
    17.0, 17.0, 17.0, 16.9, 16.8, 16.7, 16.6, 16.4, 16.2, 16.0, 15.7, 15.5, 15.2, 14.8, 14.5, 14.1, 13.7, 13.2, 12.7, 12.2,
    11.7, 11.1, 10.4, 9.8, 9.1, 8.3, 7.5, 6.7, 5.8, 4.9, 3.9, 2.8, 1.7, 0.5, 0,
  ]),
  /** The column the arch is centred on. */
  centerX: 750,
  /** The lift table's step (px of |x − centerX|). */
  stepPx: 2,
  /** The masters' first black row under the foot. */
  barTop: 1933,
  /** The piece's box (whole, even px: the 750 bake halves it exactly): every
   *  pixel the risen border covers — x 680–819, rows 1914–1933. */
  box: Object.freeze({ x: 680, y: 1914, width: 140, height: 20 }),
});

/** The border's rise at card column `x` (the column's centre, x + 0.5). */
export function classArchLiftAt(x, stamp = CLASS_STAMP) {
  const d = Math.abs(x + 0.5 - stamp.centerX) / stamp.stepPx;
  const i = Math.floor(d);
  if (i >= stamp.lift.length - 1) return 0;
  const t = d - i;
  return stamp.lift[i] * (1 - t) + stamp.lift[i + 1] * t;
}

/**
 * The notch piece: CLASS_STAMP.box-sized 8-bit RGBA, black, each pixel's
 * alpha the share of it the risen border covers (the border's edge at row
 * barTop − lift in its column). Returns the piece and the count of pixels
 * the arch would paint outside the box (0 for the published table).
 */
export function buildClassNotch(stamp = CLASS_STAMP) {
  const { box, barTop } = stamp;
  const piece = Buffer.alloc(box.width * box.height * 4);
  let outside = 0;
  for (let x = box.x - 8; x < box.x + box.width + 8; x += 1) {
    const lift = classArchLiftAt(x, stamp);
    if (lift <= 0) continue;
    const edge = barTop - lift;
    for (let y = Math.floor(edge); y < barTop; y += 1) {
      const cover = Math.min(1, Math.max(0, Math.min(y + 1, barTop) - Math.max(y, edge)));
      const a = Math.round(cover * 255);
      if (a === 0) continue;
      const inside = x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
      if (!inside) {
        outside += 1;
        continue;
      }
      const o = ((y - box.y) * box.width + (x - box.x)) * 4;
      piece[o + 3] = a;
    }
  }
  return { piece, outside };
}
