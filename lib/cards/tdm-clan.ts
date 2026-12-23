// ---------------------------------------------------------------------------
// The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B; template
// `tdmclan`) as DATA — the one copy the profile (lib/cards/template-layout.ts
// TDM_CLAN), the master build (scripts/build-tdm-clan-frames.mjs) and the
// tests read. Import-free, with no `@/` alias: the build loads it through
// Node's type stripping.
//
// Every number was measured on the 50 printings (TDM #327–376, Scryfall
// 2026-12-22: all borderless, frame 2015, `showcase` + `inverted`, the oval
// stamp, 36 rare and 14 mythic; 35 creatures (15 of them legendary), 5
// enchantments (one legendary), 5 sorceries, 3 instants and 2 artifacts;
// no land, walker, saga, token or two-faced card; mono-colour
// #327–351, three-colour #352–376, no two-colour card) on Scryfall's PNGs
// resampled to 1500 × 2100. docs/FRAMES.md "The Tarkir: Dragonstorm clan
// showcase".
//
//   - the art runs to the card's top and side edges and FADES into a black
//     body that carries everything below the name: the picture's colour
//     ends by row 1164 on the median print (≥ 5 % of a row still coloured;
//     half the row by 1097), and every row from ≈ 1176 down is the black
//     the bottom bar is — one black, no bar edge, no box, no colour;
//   - the black runs on behind the name: rows 0–250 are ≈ 80 % black on the
//     median print (the artist paints the name's ground);
//   - so the masters are ONE drawing: clear above TDM_CLAN_BODY_TOP_PX, the
//     body's black from there to the card's foot, the card corner cut — and
//     the fade and the name's ground are the INK WASH both renderers draw
//     over any picture (lib/cards/ink-wash.ts; TDM_CLAN_INK_WASH).
// ---------------------------------------------------------------------------

/** The black body's first row (HD px; even, so whole at the 750 px bake):
 *  the masters are opaque from here down, the art window ends here, and the
 *  ink wash reaches solid black on it. Print: the median picture's last
 *  coloured row 1164, the type line's capitals from 1225, the set symbol's
 *  ink from 1204. */
export const TDM_CLAN_BODY_TOP_PX = 1176;

/** The body's colour (the borderless frames' black — the scans' 8–14 is
 *  print's ink on a scan, as on every black border). */
export const TDM_CLAN_BODY_RGB = [0, 0, 0] as const;

/** The colour keys published — every one the same drawing (the frame has
 *  no colour; one file per key, as every template's masters are keyed). */
export const TDM_CLAN_KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;

/** The ink wash the frame draws (lib/cards/ink-wash.ts; the recommended
 *  option of the sign-off sheet): the picture faded into the body over
 *  the 256 px above it, and a ground behind the name and the cost — black
 *  at 0.7 down to row 200 (the name's baseline is 187), gone by 420. */
export const TDM_CLAN_INK_WASH = {
  bottom: { fromPx: 920, toPx: TDM_CLAN_BODY_TOP_PX },
  top: { alpha: 0.7, holdPx: 200, toPx: 420 },
} as const;
