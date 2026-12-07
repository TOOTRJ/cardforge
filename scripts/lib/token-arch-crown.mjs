// ---------------------------------------------------------------------------
// The legendary 2014–19 arch token's crown (TODO 4.53b; owner approved the
// build 2026-12-07) — the recipe, as DATA. scripts/build-token-arch-crown.mjs
// applies it; lib/cards/template-layout.ts (ARCH_TOKEN_CROWN) draws the
// result on the six arch PROFILES entries, and a unit test holds the two key
// lists and the band's size together.
//
// WHAT PRINT DOES (measured 2026-12-06 from Scryfall's 745 × 1040 scans
// scaled to 1500 × 2100, for measuring only — no scan is read by the build).
// Every 2015-frame token printing with Scryfall's `legendary` frame effect
// released before Core Set 2020 — seven printings, eight faces: TDOM #10
// Karox Bladewing (red, text box), TCM2 #15 Tuktuk the Returned (the
// colourless artifact dress, text box), TUMA #6 and TMH1 #6 Marit Lage
// (black, text box), TWAR #17 Voja, Friend to Elves (G|W), TGK1 #11 Voja
// (G|W, a double-sided token's front) and GS1 #T1 Mowu (green, both faces of
// a double-sided token). The legendary tokens printed before Dominaria (TAER
// #2 Ragavan, TORI #7 Ashaya, V16 #16 Marit Lage, TA25 #14 Stangg Twin) print
// none.
//   • ONE crown, always GOLD — on red, black, green, the G|W split, the
//     colourless artifact's silver alike — and none of the arch's own
//     colours.
//   • Its SHAPE is the full-art token's: Card Conjurer's floating crown with
//     its outline, the band the M20 tokens already publish
//     (`m20tokencrown/m`, TODO 4.48: TNEO #14 Mechtitan prints the very same
//     gold crown on the full-art design). The arch's name pill is M15's
//     title bar, as the full-art token's is, so the band's hole IS the
//     arch's pill: the band clears the window everywhere (no α over a
//     master's transparent pixel on any of the 42 arch masters) and repaints
//     only the pill's rim and ends, as print's crown carries them.
//   • Its PLACE is the band's as drawn: the crown's gold, fitted (best IoU
//     over ±8 px) to the band over the arch master, sits +1 … +4 px right —
//     the scans' own offset, which the frame's border edge reads the same
//     (+0 … +4) — and −5 … +2 px down (median −3); its top edge 6–13 px above
//     the pill's top line where the band draws it 10 px above. The M20
//     token's crown (4.48) read +2.5 px against Card Conjurer's and was used
//     as drawn; TNEO #14 reads the same −4 here. Nothing is moved: within
//     the scans' error, as drawn.
//   • Its TONE is a DEEPER gold than the band's: Card Conjurer's gold crown
//     body reads 243, 219, 132 (median over the band's opaque gold, eroded
//     4 px) — what TNEO #14's M20 crown prints (237, 216, 133) — but the
//     arch prints read 216–249, 174–226, 39–123 there (median 234, 195, 98).
//     Read per card against the same card's own name ink (owner Rounds
//     59 / 61: print read against the card itself, never a raw scan colour —
//     the arch's gold name is Card Conjurer's #fde367 = 253, 227, 103, the
//     49-print median of 4.53): the crown is 0.946 / 0.879 / 0.805 of the
//     ink, R G B (medians over the eight faces; GS1 #T1's back, the lightest
//     scan, 1.08 / 1.09 / 1.06) — 239, 199, 83 against the name the arch
//     draws. So the band's gold is TONED from 243, 219, 132 to 239, 199, 83
//     (toneSourceRegions: the colour multiplied by to ÷ from, the colour
//     part fading toward white so the bevel's highlights keep their hue —
//     the Universes Beyond tones' function). Alpha untouched; every pixel
//     the band has is in the one region.
//
// One key, `m`: the crown is gold whatever the card's colour, so the slot
// maps every colour key to it (ARCH_TOKEN_CROWN.keyMap) — never a band per
// colour, never the token's own colour.
// ---------------------------------------------------------------------------

import { WEBP, toneSourceRegions } from "./cc-frames.mjs";

export const ARCH_TOKEN_CROWN_RECIPE = Object.freeze({
  /** The folder the band is published under (`m15tokencrown/<key>.png`). */
  folder: "m15tokencrown",
  /** The published band it is cut from (`m20tokencrown/<fromKey>.png`). */
  from: "m20tokencrown",
  fromKey: "m",
  /** The keys built: gold only (print's crown is gold on every colour). */
  keys: Object.freeze(["m"]),
  width: 1500,
  rows: 260,
  /** The tone: the band's gold body (`from`, measured on the published band)
   *  onto print's, read per card against its own name ink (`to`). */
  tone: Object.freeze({ from: Object.freeze([243, 219, 132]), to: Object.freeze([239, 199, 83]) }),
  /** How the band's body tone is read (the build refuses a parent whose body
   *  is not `tone.from` within `bodyTolerance`): α 255, Rec. 709 luminance
   *  ≥ `minLuma`, eroded `erode` px; per-channel median. */
  body: Object.freeze({ minLuma: 150, erode: 4, tolerance: 2 }),
  /** The name pill's interior the band must leave clear (its hole —
   *  the full-art token's M20_TOKEN_PILL_HOLE, the arch's pill alike). */
  hole: Object.freeze({ x0: 120, x1: 1380, y0: 106, y1: 216 }),
  /** The WebP sibling's encode: the masters' (scripts/generate-frame-webp.mjs)
   *  with LOSSLESS alpha, so the browser preview's band has the bake's PNG's
   *  alpha exactly — the build refuses a difference, and a unit test encodes
   *  the published PNG with these settings and checks the same. */
  webp: Object.freeze({ ...WEBP, alphaQuality: 100 }),
});

/** Rec. 709 luminance (toneSourceRegions'). */
const luma = (d, o) => 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];

/**
 * The band's gold BODY tone (raw RGBA, `width` × `rows`): the per-channel
 * median over its opaque, light pixels (α 255, luminance ≥ `body.minLuma`)
 * that are that all round for `body.erode` px — the crown's face, not its
 * outline or bevel. Returns [r, g, b] and the pixel count.
 */
export function archCrownBodyTone(data, recipe = ARCH_TOKEN_CROWN_RECIPE) {
  const { width, rows, body } = recipe;
  if (data.length !== width * rows * 4) throw new Error(`archCrownBodyTone: ${data.length} bytes, expected ${width}×${rows} RGBA`);
  const light = new Uint8Array(width * rows);
  for (let p = 0; p < width * rows; p++) light[p] = data[p * 4 + 3] === 255 && luma(data, p * 4) >= body.minLuma ? 1 : 0;
  const r = [];
  const g = [];
  const b = [];
  const e = body.erode;
  for (let y = e; y < rows - e; y++) {
    for (let x = e; x < width - e; x++) {
      let all = true;
      for (let dy = -e; dy <= e && all; dy++) for (let dx = -e; dx <= e; dx++) if (!light[(y + dy) * width + x + dx]) { all = false; break; }
      if (!all) continue;
      const o = (y * width + x) * 4;
      r.push(data[o]);
      g.push(data[o + 1]);
      b.push(data[o + 2]);
    }
  }
  const med = (a) => {
    const s = [...a].sort((u, v) => u - v);
    return s.length === 0 ? NaN : s[Math.floor(s.length / 2)];
  };
  return { rgb: [med(r), med(g), med(b)], count: r.length };
}

/**
 * Tone one published band onto print's gold (raw RGBA, `width` × `rows`):
 * every pixel through toneSourceRegions from `tone.from` to `tone.to`, alpha
 * untouched. Throws when the band isn't the one the recipe was measured on
 * (its body tone off `tone.from` by more than `body.tolerance` on a
 * channel, or ink over the pill's interior). Returns a new buffer and what
 * it did.
 */
export function toneArchTokenCrown(data, recipe = ARCH_TOKEN_CROWN_RECIPE) {
  const { width, rows, tone, body, hole } = recipe;
  const n = width * rows;
  if (data.length !== n * 4) throw new Error(`toneArchTokenCrown: ${data.length} bytes, expected ${width}×${rows} RGBA`);
  const measured = archCrownBodyTone(data, recipe);
  if (measured.rgb.some((v, c) => !(Math.abs(v - tone.from[c]) <= body.tolerance))) {
    throw new Error(`toneArchTokenCrown: the band's gold body reads ${measured.rgb.join(", ")}, not ${tone.from.join(", ")} — not the band the recipe was measured on`);
  }
  for (let y = hole.y0; y < hole.y1; y++) {
    for (let x = hole.x0; x < hole.x1; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 0) throw new Error(`toneArchTokenCrown: α ${a} at ${x},${y}, over the name pill's interior`);
    }
  }
  const out = toneSourceRegions(data, width, rows, { crown: new Uint8Array(n).fill(255) }, { crown: { from: [...tone.from], to: [...tone.to] } });
  let changed = 0;
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (out[o + 3] !== data[o + 3]) throw new Error(`toneArchTokenCrown: alpha changed at ${p % width},${Math.floor(p / width)}`);
    if (out[o] !== data[o] || out[o + 1] !== data[o + 1] || out[o + 2] !== data[o + 2]) changed++;
  }
  return { out, changed, body: measured.rgb };
}
