import {
  CARD_LAYOUT_VERSION,
  CASE_SEE_THROUGH_C_LAYOUT_VERSION,
  VERIFICATION_SCOPED_VERSIONS,
  isRenderStale,
} from "@/lib/cards/layout-version";
import { SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION, hasSeeThroughColorless } from "@/lib/cards/dfc";
import { futureTickStaleReason } from "@/lib/cards/future-ticks";

// ---------------------------------------------------------------------------
// Is a frame verification still meaningful? A tick in /admin/frame-compare
// records the renderer layout version and a hash of the template's layout
// override (migration 0115). The verification goes STALE when either moved
// on: a renderer bump that touches the template, or an edited/reset
// override. Rows ticked before 0115 carry no record — they are reported as
// `legacy` and judged as if ticked at LEGACY_TICK_LAYOUT_VERSION (v33), so
// the 71 existing verifications didn't all demand a re-tick at once, while a
// LATER bump that touches their template still stales them (TODO 4.49); the
// next tick stamps them. A verification-neutral bump
// (VERIFICATION_NEUTRAL_VERSIONS: v31's corner cut moves no slot; v32's M15
// family sizes and v33's rules layout are signed off on the round-8 / 9 print
// comparisons instead) never stales a tick. A bump whose slots move on fewer
// templates than its bakes change on is judged by its slot templates
// (layout-version.ts VERIFICATION_TEMPLATE_SCOPES): v34 stales the m15token /
// m15tokenartifact ticks (4.49 moved their P/T, type line and symbol) and no
// other — the token wording that reaches every template moves no slot. A
// stale tick stays VERIFIED (the creator still offers the combo); the admin
// pages show "needs re-verification" until it is ticked again.
//
// Pure: the page and the checklist derive their badges from it, tests pin
// the rules.
// ---------------------------------------------------------------------------

/** JSON with object keys sorted at every level, so equal overrides hash
 *  equal regardless of key order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Short stable fingerprint of a layout override ("none" when absent or
 *  empty). FNV-1a 32-bit over the canonical JSON — plenty for telling two
 *  overrides apart, and client-safe (no crypto import). */
export function overrideHash(override: unknown): string {
  if (
    override == null ||
    (typeof override === "object" && Object.keys(override as object).length === 0)
  ) {
    return "none";
  }
  const text = canonicalJson(override);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * The layout a legacy tick (no verified_layout_version: ticked before
 * migration 0115) is judged at. Every one predates layout v29, so the bumps
 * up to this one are waived — the exemption legacy rows always had (v31–v33
 * are verification-neutral anyway) — and any later bump that touches the
 * template and isn't in VERIFICATION_NEUTRAL_VERSIONS stales it, as it
 * stales a stamped tick. The first: TODO 4.49's token bump, which resets the
 * 14 m15token / m15tokenartifact ticks (all legacy, 2026-07-08; owner
 * decision 2026-09-29).
 */
export const LEGACY_TICK_LAYOUT_VERSION = 33;

/**
 * Templates whose colourless `c` master was REPLACED at a layout version —
 * not dressed beside the old one, as 5.11a's see-through `c` was (there the
 * artifact stand-in still dresses an artifact face, so the old tick keeps
 * verifying it). A `c` tick made before that version verified a master no
 * card draws any more: it is STALE (the admin pages ask for a re-tick) and
 * it PUBLISHES NOTHING (lib/cards/frame-reviews.ts verifiedKeysOfRows: the
 * creator, every save gate, the import's landing and the AI read no `c` on
 * the template until the row is ticked again).
 *
 *   case: layout v79 (TODO 4.5e PR 3) — the class pack's artifact frame
 *   standing in → the SEE-THROUGH colourless Case MKM #1 prints. Production
 *   ticked `case/c` on 2026-12-07 at v78, on the stand-in.
 *
 * This is how v79 judges a tick: verification-neutral for every other
 * Case colour (VERIFICATION_NEUTRAL_VERSIONS), judged at v79 for `case/c`.
 */
export const REPLACED_COLORLESS_MASTER_SINCE: Readonly<Record<string, number>> = {
  case: CASE_SEE_THROUGH_C_LAYOUT_VERSION,
};

/** Whether a tick of `template` in `colorKey` made at `verifiedLayoutVersion`
 *  (null: before 0115 recorded one) predates its template's replaced `c`
 *  master (REPLACED_COLORLESS_MASTER_SINCE) — it verified the old master. */
export function tickPredatesColorlessMaster(
  template: string,
  colorKey: string | null | undefined,
  verifiedLayoutVersion: number | null | undefined,
): boolean {
  if (colorKey !== "c") return false;
  const since = REPLACED_COLORLESS_MASTER_SINCE[template];
  return since !== undefined && (verifiedLayoutVersion ?? -1) < since;
}

export type VerificationSnapshot = {
  verified: boolean;
  verifiedLayoutVersion: number | null;
  verifiedOverrideHash: string | null;
  /** The row's colour key, where the caller knows it: a see-through `c`
   *  (TODO 5.11a) asks for its own tick. */
  colorKey?: string;
};

export type VerificationState = {
  verified: boolean;
  /** Verified, but the renderer or the override changed since. */
  stale: boolean;
  /** Verified before 0115 recorded what a tick measured. */
  legacy: boolean;
  reasons: string[];
};

export function verificationState(
  snapshot: VerificationSnapshot,
  template: string,
  currentOverrideHash: string,
  currentVersion: number = CARD_LAYOUT_VERSION,
): VerificationState {
  if (!snapshot.verified) {
    return { verified: false, stale: false, legacy: false, reasons: [] };
  }
  const reasons: string[] = [];
  const legacy =
    snapshot.verifiedLayoutVersion == null && snapshot.verifiedOverrideHash == null;
  const since = snapshot.verifiedLayoutVersion ?? (legacy ? LEGACY_TICK_LAYOUT_VERSION : null);
  if (
    since != null &&
    // A tick verifies the REGULAR frame: a finish-scoped bump (v26 etched)
    // must not stale every combo. Rarity stays unknown → rarity-scoped
    // bumps (v23) remain conservative, as before. Verification-neutral
    // bumps (v31, v32, v33) are scoped to no template here.
    isRenderStale(since, template, VERIFICATION_SCOPED_VERSIONS, currentVersion, {
      frame_style: { template, finish: "regular" },
    })
  ) {
    reasons.push(
      legacy
        ? `the renderer changed since this tick (made before layout v${LEGACY_TICK_LAYOUT_VERSION}; now v${currentVersion})`
        : `the renderer changed since layout v${since} (now v${currentVersion})`,
    );
  }
  if (
    snapshot.verifiedOverrideHash != null &&
    snapshot.verifiedOverrideHash !== currentOverrideHash
  ) {
    reasons.push("the layout override changed since this was verified");
  }
  // A modal body's `c` is the SEE-THROUGH frame since TODO 5.11a (no bump):
  // a tick from before verified the artifact stand-in, so the see-through
  // master is offered to a colourless face with no Artifact word only once
  // the row is ticked again (lib/cards/dfc.ts seeThroughTickKeys).
  if (
    snapshot.colorKey === "c" &&
    hasSeeThroughColorless(template) &&
    (snapshot.verifiedLayoutVersion ?? -1) < SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION
  ) {
    reasons.push(
      "the colourless master is now the see-through frame (TODO 5.11a: STX #6 Wandering Archaic) — this tick verified the artifact stand-in, so the see-through frame isn't offered until the row is ticked again",
    );
  }
  // A template whose `c` master was REPLACED (REPLACED_COLORLESS_MASTER_SINCE:
  // the see-through Case, layout v79): a tick from before verified the old
  // master, and the combo isn't offered until the row is ticked again.
  if (tickPredatesColorlessMaster(template, snapshot.colorKey, snapshot.verifiedLayoutVersion)) {
    reasons.push(
      `the colourless master was replaced at layout v${REPLACED_COLORLESS_MASTER_SINCE[template]} (TODO 4.5e PR 3: the see-through Case, MKM #1 Case of the Shattered Pact) — this tick verified the artifact stand-in, so the frame isn't offered in colourless until the row is ticked again`,
    );
  }
  // The Future Sight frame's follow-ups (TODO 4.15b, layout v80, no
  // verification bump): a `future/c` tick before v80 verified the artifact
  // frame, a `futureland/<w u b r g m>` one the plain land standing in —
  // what changed isn't offered until the row is ticked again
  // (lib/cards/future-ticks.ts).
  const futureReason = futureTickStaleReason(template, snapshot.colorKey ?? "", snapshot.verifiedLayoutVersion);
  if (futureReason) reasons.push(futureReason);
  return { verified: true, stale: reasons.length > 0, legacy, reasons };
}
