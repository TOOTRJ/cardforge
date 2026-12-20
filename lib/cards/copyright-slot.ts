// ---------------------------------------------------------------------------
// The © slot of a two-line footer (TODO 4.10a, layout v46 — centred, the
// 1997 frame; TODO 4.10b — set from its left end, the 2003 frame; TODO
// 4.10c — the 1993 frame, whose strip holds ONE line: its slot is the black
// border under the frame, ENDING where the border mark ended; era
// design 2026-10-06, decision D2) — what FrameProfile.copyrightSlot draws,
// decided ONCE for both renderers and the print path (which renders through
// the bake). Client-safe.
//
// The 1997 prints set `Illus. <artist>` over a centred © line. PipGlyph
// prints no Wizards line; the collector line's precedent (owner 2026-09-29)
// says what the slot holds instead:
//
//   display surfaces      the pipglyph.com mark, centred on the slot, at the
//                         printed line's em — so the mark is ON the frame
//                         and no longer on the border. Its standard white
//                         (with its own soft shadow) on every master but
//                         those in `darkMarkKeys`, where the print's line is
//                         dark and the mark takes that ink, flat (the
//                         brand's single-ink treatment);
//   a paid clean download the card's `footer_text`, centred, in the slot's
//                         face and the line's printed ink, no shadow; cut
//                         with ONE "…" past `maxWidthPct`;
//   …with no footer text  nothing.
//
// Before this slot a centred footer DROPPED a paid viewer's custom footer
// text (TextSlot.prefix: "a custom mark then has no place on this line").
//
// A slot ON the border (the 1993 frame's) takes ONE flat ink on a WHITE
// border (TODO 4.30b, CopyrightSlot.whiteBorderInkHex): the mark in the
// brand's single-ink treatment and a clean download's footer text in the
// same dark ink — the light mark and the strip's silver are for the black.
// The renderers hand the border they draw (`border`); without one, or on any
// other slot, nothing here changes.
//
// A TURNED slot (layout v77: split and battle, LANDSCAPE_COPYRIGHT) is the
// legal line down a landscape card's left border: its positions are the
// UNTURNED card's (the portrait card the landscape one is a quarter turn
// of), so the layout below is in that box's percents — x of its width, y of
// its height — and carries `turn`; both renderers set its content in
// copyrightSlotBox() and turn the box in place, as the footer turns
// (FrameProfile.footerTurn). Sizes stay fractions of the card's width.
// ---------------------------------------------------------------------------

import { BRAND_MARK_GEOMETRY, brandMarkWidthPct, type CollectorMarkAnchor, type CollectorSurface } from "@/lib/cards/collector-layout";
import { displayTextWidthEm, truncateDisplayLine } from "@/lib/cards/display-metrics";
import { rulesTextWidthEm } from "@/lib/cards/rules-metrics";
import { baseMasterKey } from "@/lib/cards/master-key";
import { slotInk, unturnedRect, type CopyrightSlot, type FrameProfile, type Rect } from "@/lib/cards/template-layout";
import { BRAND_FACE, slotFace, TEXT_DEFAULT_FACE, type TypeFace } from "@/lib/cards/type-faces";
import type { FrameMasterKey } from "@/lib/cards/frame-reference-registry";

/** The mark's standard ink and shadow — the renderers' own (the border
 *  mark's and the collector slot's): 82 % white, a soft 1 px shadow. */
export const BRAND_MARK_LIGHT_INK = "rgba(255,255,255,0.82)";
export const BRAND_MARK_LIGHT_SHADOW = "0 1px 3px rgba(0,0,0,0.8)";

export type CopyrightMarkInk =
  /** The standard white mark with its soft shadow. */
  | { kind: "light" }
  /** One flat colour, no shadow: the line's printed ink. */
  | { kind: "flat"; colorHex: string };

/** A turned slot's quarter turn (CopyrightSlot.turn): its layout's
 *  percents are the unturned box's (copyrightSlotBox), not the card's. */
type Turned = { turn?: 90 };

export type CopyrightSlotLayout =
  | ({ kind: "brand"; anchor: CollectorMarkAnchor; ink: CopyrightMarkInk } & Turned)
  | ({
      kind: "text";
      text: string;
      face: TypeFace;
      /** The pen x and the line box's top, % of the card's width / height
       *  (a turned slot's: of the unturned box's). */
      xPct: number;
      topPct: number;
      baselinePct: number;
      sizePct: number;
      /** The line box as a multiple of the size: the face's ascent + descent
       *  (so the baseline lands `ascent` em below the top in both
       *  renderers — the collector line's rule). */
      lineHeight: number;
      widthPct: number;
      colorHex: string;
    } & Turned)
  | { kind: "none" };

/** The whole card as a rect, % of itself. */
const FULL_CARD: Rect = { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 };

/**
 * The box a TURNED slot's layout is set in (CopyrightSlot.turn, layout v77):
 * the whole card's unturned box — the portrait card a landscape card is a
 * quarter turn of, centred on it (unturnedRect: for the 2100 × 1500 card,
 * 1500 × 2100 px from 300 px in and 300 px above) — which, rotated `turn`°
 * clockwise about its centre, lands exactly on the card. Both renderers draw
 * the slot's mark or text inside it and turn it in place. Null for a slot
 * that isn't turned (the layout is then in the card's own percents). `aspect`
 * is the card's height ÷ width.
 */
export function copyrightSlotBox(layout: CopyrightSlotLayout | null, aspect: number): Rect | null {
  if (!layout || layout.kind === "none") return null;
  return unturnedCardBox(layout.turn, aspect);
}

/** The whole card's unturned box for a piece turned `turn`° (copyrightSlotBox
 *  above; the Room's collector line, CollectorLayout.turn — TODO 4.27), or
 *  null for a piece that isn't turned. */
export function unturnedCardBox(turn: 90 | undefined, aspect: number): Rect | null {
  return turn ? unturnedRect(FULL_CARD, turn, aspect) : null;
}

const lineBox = (face: TypeFace) => face.ascentEm + face.descentEm;

/** The face a © slot's footer text is set in. */
export function copyrightFace(slot: Pick<CopyrightSlot, "font">): TypeFace {
  return slotFace(slot, TEXT_DEFAULT_FACE);
}

/** The printed ink of the slot's line on master `masterKey`. */
export function copyrightInk(slot: CopyrightSlot, masterKey: string): string {
  return slotInk({ colorHex: slot.colorHex, inkByColorKey: slot.inkByColorKey }, masterKey).colorHex;
}

/**
 * What the © slot of `profile` draws on master `masterKey` for `surface` —
 * null when the profile has no slot (every frame but the centred-footer
 * ones: the border mark and the footer's own custom text, as before).
 * Positions are % of the card's width (x, widths) or height (tops,
 * baselines); sizes are fractions of the width.
 */
export function copyrightSlotLayout(
  profile: Pick<FrameProfile, "copyrightSlot" | "orientation">,
  masterKey: string,
  surface: CollectorSurface,
  border: { color: string } | null = null,
): CopyrightSlotLayout | null {
  const slot = profile.copyrightSlot;
  if (!slot) return null;
  // On a white border, a slot on the border has its ONE flat ink (TODO
  // 4.30b); every other slot and border: the master's.
  const onWhite = border?.color === "white" && slot.whiteBorderInkHex !== undefined ? slot.whiteBorderInkHex : null;
  const aspect = profile.orientation === "landscape" ? 1500 / 2100 : 2100 / 1500;
  // The frame the slot's positions are in: the card, or — a turned slot —
  // its unturned box, as tall as the card is wide and as wide as it is tall.
  const turned = slot.turn === 90;
  // % of the frame's height one unit of "fraction of the card's width" is.
  const emToHeightPct = (sizePct: number, em: number) => (turned ? em * sizePct * 100 : (em * sizePct * 100) / aspect);
  // A width in % of the card's width, as % of the frame's width.
  const frameWidthPct = (cardWidthPct: number) => (turned ? cardWidthPct / aspect : cardWidthPct);
  const turn: Turned = turned ? { turn: 90 } : {};
  const ink = onWhite ?? copyrightInk(slot, masterKey);
  if (surface.kind === "display") {
    // The mark at the slot's em — its text at `markSizePct` where the slot
    // sets one, else at `sizePct` — star and gap in proportion
    // (brandMarkWidthPct's scale).
    const markSizePct = slot.markSizePct ?? slot.sizePct;
    const scale = markSizePct / BRAND_MARK_GEOMETRY.fontPct;
    const widthPct = frameWidthPct(brandMarkWidthPct(scale));
    const dark = slot.darkMarkKeys?.includes(baseMasterKey(masterKey) as FrameMasterKey) ?? false;
    return {
      kind: "brand",
      anchor: {
        line: 2,
        // Centred on the slot, or (the 2003 frame) starting at its left end,
        // or (the 1993 frame and a turned slot) ending at its right end.
        rightPct: slot.endPct !== undefined ? slot.endPct : slot.startPct !== undefined ? slot.startPct + widthPct : slot.centerPct + widthPct / 2,
        baselinePct: slot.baselinePct,
        topPct: slot.baselinePct - emToHeightPct(markSizePct, BRAND_FACE.ascentEm),
        sizePct: markSizePct,
        lineHeight: lineBox(BRAND_FACE),
        widthPct,
      },
      ink: dark || onWhite ? { kind: "flat", colorHex: ink } : { kind: "light" },
      ...turn,
    };
  }
  const typed = (surface.footerText ?? "").trim();
  if (!typed) return { kind: "none" };
  const face = copyrightFace(slot);
  // The face's own advances: what both renderers lay the run out by.
  const widthEm = (s: string) => (face.id === "display" ? displayTextWidthEm(s) : rulesTextWidthEm(s));
  const text = truncateDisplayLine(typed, slot.maxWidthPct / slot.sizePct, widthEm);
  const widthPct = frameWidthPct(widthEm(text) * slot.sizePct * 100);
  return {
    kind: "text",
    text,
    face,
    xPct: slot.endPct !== undefined ? slot.endPct - widthPct : slot.startPct !== undefined ? slot.startPct : slot.centerPct - widthPct / 2,
    topPct: slot.baselinePct - emToHeightPct(slot.sizePct, face.ascentEm),
    baselinePct: slot.baselinePct,
    sizePct: slot.sizePct,
    lineHeight: lineBox(face),
    widthPct,
    colorHex: ink,
    ...turn,
  };
}
