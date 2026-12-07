import { FUTURE_FOLLOWUPS_LAYOUT_VERSION } from "@/lib/cards/layout-version";

// ---------------------------------------------------------------------------
// The Future Sight frame's ticks across its follow-ups (TODO 4.15b / 4.15c,
// layout v79 — #882's check, owner 2026-12-07): production ticked every
// colour of `future` and `futureland` at v78, by eye, on looks this change
// replaces. A tick made before FUTURE_FOLLOWUPS_LAYOUT_VERSION judged the
// OLD look, so it publishes nothing of what changed — the 5.11a way
// (lib/cards/dfc.ts seeThroughTickKeys):
//
//   • `future/c` was the ARTIFACT frame. Since v79 a colourless ARTIFACT
//     still paints it (`a`, the very bytes), but any other colourless card
//     paints the LILAC see-through frame (FUT #115 Ghostfire). A `c` tick
//     before v79 keeps publishing the artifact (the `future/c` key), and the
//     lilac is published only by a `c` tick at v79 or later — the derived key
//     FUTURE_LILAC_KEY, which the gates ask of a colourless card that is no
//     artifact (lib/cards/frame-availability.ts lilacReviewKey).
//   • `futureland/<w u b r g>` drew the PLAIN land (render stand-ins ticked
//     by eye); since v79 they are the land in one colour (Dryad Arbor's
//     build). `futureland/m` keeps its master, but its tick now publishes
//     the ten two-colour lands (a pair rides its template's `m` tick). A
//     tick of any of the six before v79 publishes nothing: they are left out
//     of the verified set until ticked again (futureStaleTickKeys).
//
// And the 2024 redrawing's land (TODO 4.15d): `futurelandreprint/<w u b r
// g>` are the plain land, stand-ins with no print — a tick of them, whenever
// made, publishes nothing (FUTURE_LAND_REPRINT_STAND_IN_KEYS).
//
// Every other tick of the two templates (the 2007 spell colours, the plain
// land `c`) stays as it is: their looks didn't change.
// ---------------------------------------------------------------------------

/** The version the ticks below must be made at or after. */
export const FUTURE_FOLLOWUPS_TICK_SINCE = FUTURE_FOLLOWUPS_LAYOUT_VERSION;

/** The verified-key entry that publishes the lilac see-through `c` of
 *  `future` to a colourless card that is no artifact. Never a frame_reviews
 *  row of its own: derived from the `c` row's tick (futureTickKeys). The
 *  same form as the double-faced bodies' see-through key
 *  (lib/cards/dfc.ts seeThroughColorlessKey). */
export const FUTURE_LILAC_KEY = "future/c:see-through";

/** The `futureland` keys whose tick before v79 judged a stand-in that is
 *  gone (w u b r g) or now publishes the new pairs (m). */
export const FUTURE_LAND_RETICK_KEYS: readonly string[] = ["w", "u", "b", "r", "g", "m"];

/** The 2024 futureshifted land's stand-ins (TODO 4.15d, #886's check):
 *  `futurelandreprint` w u b r g draw the plain land — the 2024 drawing
 *  printed no land in one or two colours, and they have no reference. A
 *  tick of them, whenever made, publishes nothing: a coloured build would
 *  otherwise be a correction of a look ticked by eye, as 4.15b's 2007 land
 *  became at v79. (`c` and `m` are printed: the plain land.) */
export const FUTURE_LAND_REPRINT_STAND_IN_KEYS: readonly string[] = ["w", "u", "b", "r", "g"];

type TickRow = { template: string; color_key: string; verified?: boolean | null; verified_layout_version?: number | null };

const before = (row: Pick<TickRow, "verified_layout_version">) => (row.verified_layout_version ?? -1) < FUTURE_FOLLOWUPS_TICK_SINCE;

/** The combo keys ("template/color") of rows whose tick publishes nothing:
 *  `futureland/<w u b r g m>` ticked before v79 (too old to publish what the
 *  combo draws now) and `futurelandreprint/<w u b r g>` whenever ticked (a
 *  stand-in with no print). The verified-key readers leave them out
 *  (lib/cards/frame-reviews.ts verifiedKeysOfRows). */
export function futureStaleTickKeys(rows: readonly TickRow[]): Set<string> {
  const out = new Set<string>();
  for (const row of rows) {
    if (row.template === "futureland" && FUTURE_LAND_RETICK_KEYS.includes(row.color_key) && before(row)) out.add(`${row.template}/${row.color_key}`);
    if (row.template === "futurelandreprint" && FUTURE_LAND_REPRINT_STAND_IN_KEYS.includes(row.color_key)) out.add(`${row.template}/${row.color_key}`);
  }
  return out;
}

/** The derived keys a set of rows publishes: FUTURE_LILAC_KEY for a
 *  verified `future/c` row ticked at v79 or later. */
export function futureTickKeys(rows: readonly TickRow[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.template !== "future" || row.color_key !== "c" || row.verified === false) continue;
    if (before(row)) continue;
    out.push(FUTURE_LILAC_KEY);
  }
  return out;
}

/** Why a verified tick of `template` / `colorKey` made at
 *  `verifiedLayoutVersion` no longer stands for what the combo draws (the
 *  admin checklist's stale reason, lib/cards/frame-verification-state.ts),
 *  or null. */
export function futureTickStaleReason(template: string, colorKey: string, verifiedLayoutVersion: number | null | undefined): string | null {
  if (template === "futurelandreprint" && FUTURE_LAND_REPRINT_STAND_IN_KEYS.includes(colorKey)) {
    return "a render stand-in with no print (TODO 4.15d: the 2024 drawing printed no land in one or two colours — this key draws the plain land) — a tick of it publishes nothing";
  }
  if ((verifiedLayoutVersion ?? -1) >= FUTURE_FOLLOWUPS_TICK_SINCE) return null;
  if (template === "future" && colorKey === "c") {
    return `the colourless master is now the LILAC see-through frame for a colourless card that is no artifact (TODO 4.15b: FUT #115 Ghostfire) — this tick verified the artifact frame, which a colourless artifact still paints; the lilac isn't offered until the row is ticked again (layout v${FUTURE_FOLLOWUPS_TICK_SINCE})`;
  }
  if (template === "futureland" && colorKey === "m") {
    return `this key now publishes the ten two-colour lands too (TODO 4.15b: FUT #175–179, a pair rides the m tick) — neither is offered until the row is ticked again (layout v${FUTURE_FOLLOWUPS_TICK_SINCE})`;
  }
  if (template === "futureland" && FUTURE_LAND_RETICK_KEYS.includes(colorKey)) {
    return `this colour is now the land in one colour (TODO 4.15b: FUT #174 Dryad Arbor's build) where the tick judged the plain land standing in — it isn't offered until the row is ticked again (layout v${FUTURE_FOLLOWUPS_TICK_SINCE})`;
  }
  return null;
}
