import { fitRulesLayout, type RulesLayout, type RulesLayoutInput } from "@/lib/cards/rules-layout";
import { fromTopWhenOverflowing } from "@/lib/cards/rules-box";
import { manaCostWidthPct } from "@/lib/cards/title-band";
import { tokenSuffix, tokenize } from "@/components/cards/mana-cost-glyphs";
import { pipScale } from "@/lib/cards/mana-gem";
import { symbolStyleOf, type SymbolStyle } from "@/lib/cards/symbol-style";
import { PROTOTYPE, parsePrototypeText, prototypeBandText, prototypeCostBoxFor, type PrototypeLine } from "@/lib/cards/prototype";
import type { StationDrawing, StationPiece, StationValue } from "@/lib/cards/station-layout";
import type { FrameProfile, Rect, StatSlot } from "@/lib/cards/template-layout";
import { RULES_HD_WIDTH } from "@/lib/cards/typography";

// ---------------------------------------------------------------------------
// The PROTOTYPE frame's band (TODO 4.7; owner decisions 2026-12-04) — the
// `prototype` anatomy. The band, its plate and the frame round it are the
// master's pixels (scripts/build-prototype-frames.mjs); this module decides,
// for both bake targets, what is set ON the band:
//
//   the text  — the Prototype line's word and reminder (lib/cards/
//               prototype.ts prototypeBandText) as a box of the ONE rules
//               layout on the band's fixed rect, centred, at the largest
//               rung of the ladder ≤ 62 px that holds it (print's size on
//               every printing); a four- or five-symbol cost box is a
//               FLOAT of it (owner decision 7: the lines on its rows break
//               short of it);
//   the cost  — the prototype's mana cost as the cost row draws one (its
//               discs and their shadow) at print's place and size, in the
//               cost box its width needs (a frames-bucket piece,
//               prototypecost/<k>-<n>: print's short box for one or two
//               symbols, its long box for three, the long box run on for
//               four and five);
//   the P/T   — the prototype's power / toughness on the band's plate, in
//               white (M15's P/T slot moved up onto it).
//
// The box UNDER the band is the frame's own plain rules box (the profile's
// `rules`: lib/cards/rules-box.ts, both renderers' ordinary path) holding
// every other line of the text (parsePrototypeText's `rest`) and the
// flavour — so its keep-outs (the main plate, the holofoil stamp's arch),
// its divider and its fit are every card's.
//
// The result is the station's drawing type (lib/cards/station-layout.ts
// StationDrawing): the cost box piece, the P/T value, the band's text and
// the cost (`costs`) — both renderers draw it through the station's one
// path. A card with no Prototype line draws nothing on the band (the master
// paints it empty).
//
// Pure and isomorphic. No renderer import.
// ---------------------------------------------------------------------------

const HD_W = RULES_HD_WIDTH.portrait;
const HD_H = 2100;
const ASPECT = 7 / 5;

const pct = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  leftPct: (x0 / HD_W) * 100,
  topPct: (y0 / HD_H) * 100,
  widthPct: ((x1 - x0) / HD_W) * 100,
  heightPct: ((y1 - y0) / HD_H) * 100,
});

/** The cost row's box: right-aligned against print's right end, its rows
 *  centred on print's centre (80 px: the disc and its shadow). */
const COST_ROW_HALF_PX = 40;

export type PrototypeLayout = {
  /** The prototype (null when the text holds no Prototype line). */
  line: PrototypeLine | null;
  /** The band's text laid out (null without a Prototype line). */
  band: RulesLayout | null;
  /** The band's size (HD px). */
  sizePx: number;
  /** True when the band's text doesn't fit at the floor (drawn clipped). */
  clipped: boolean;
  /** The cost box the prototype's cost needs (null without a cost). */
  box: { symbols: number; x0: number } | null;
  /** The box under the band: every other line of the text. */
  rest: string;
};

export type PrototypeLayoutInput = {
  profile: Pick<FrameProfile, "rules" | "symbolStyle">;
  rulesText: string | null | undefined;
};

/** The prototype cost's drawn width at the band's disc and gap, HD px: its
 *  discs (a large pip — hybrid, Phyrexian — at its own scale, pipScale) and
 *  the band's own gap between them, as the cost row draws them (a text
 *  token, none a valid cost holds, by the cost row's estimate). */
export function prototypeCostWidthPx(cost: string, profile: Pick<FrameProfile, "symbolStyle">): number {
  const spec = prototypeCostSymbols(profile);
  const tokens = tokenize(cost.trim());
  if (tokens.length === 0) return 0;
  if (tokens.some((t) => t.kind === "text")) return manaCostWidthPct(cost, PROTOTYPE.cost.discPx / HD_W, spec) * HD_W;
  const { discPx, gapPx } = PROTOTYPE.cost;
  const discs = tokens.reduce((w, t) => w + discPx * pipScale(tokenSuffix(t) ?? "", spec), 0);
  return discs + (tokens.length - 1) * gapPx;
}

/** The frame's symbol style with the band's gap (6 px between 60 px
 *  discs: print's, as measured on the printings — PROTOTYPE.cost). */
function prototypeCostSymbols(profile: Pick<FrameProfile, "symbolStyle">) {
  return { ...symbolStyleOf(profile), costGapDiscs: PROTOTYPE.cost.gapPx / PROTOTYPE.cost.discPx };
}

/** The band's text input (the rules layout's), its floats the cost box
 *  when the box runs into the text column. */
function bandInput(input: PrototypeLayoutInput, text: string, box: PrototypeLayout["box"]): RulesLayoutInput {
  const slot = input.profile.rules;
  const pad = slot.padPx ?? { x: 4, y: 0 };
  const padLeft = typeof pad === "function" ? 4 : "x" in pad ? pad.x : pad.left;
  const t = PROTOTYPE.text;
  const floats = box && box.x0 < t.x1 ? [pct(box.x0 - 8, PROTOTYPE.costBoxRows.y0, t.x1, PROTOTYPE.costBoxRows.y1)] : [];
  return {
    rulesText: text,
    flavorText: null,
    rect: pct(t.x0, t.y0, t.x1, t.y1),
    aspect: ASPECT,
    sizePct: PROTOTYPE.ceilingPx / HD_W,
    ...(slot.lineHeight ? { lineHeight: slot.lineHeight } : {}),
    padPx: { x: padLeft, y: 0 },
    vAlign: "center",
    divider: false,
    ...(input.profile.symbolStyle ? { symbolStyle: input.profile.symbolStyle as SymbolStyle } : {}),
    ...(floats.length ? { floats } : {}),
  };
}

/** The band laid out (the module's header says how). */
export function prototypeLayout(input: PrototypeLayoutInput): PrototypeLayout {
  const { prototype, rest } = parsePrototypeText(input.rulesText);
  if (!prototype) return { line: null, band: null, sizePx: PROTOTYPE.ceilingPx, clipped: false, box: null, rest };
  const width = prototypeCostWidthPx(prototype.cost, input.profile);
  const box = width > 0 ? prototypeCostBoxFor(width) : null;
  const fitted = fitRulesLayout(bandInput(input, prototypeBandText(prototype), box));
  const band = fromTopWhenOverflowing(fitted);
  return {
    line: prototype,
    band,
    sizePx: band.sizePx,
    clipped: band.clipped,
    box: box ? { symbols: box.symbols, x0: box.x0 } : null,
    rest,
  };
}

/** The cost box piece's bucket path for the master `masterKey`, or null
 *  (no box: no cost; or a key with no band — `c`). */
export function prototypeCostPiecePath(layout: PrototypeLayout, masterKey: string): string | null {
  if (!layout.box || !PROTOTYPE_BAND_KEYS.includes(masterKey)) return null;
  return `/frames/prototypecost/${masterKey}-${layout.box.symbols}.png`;
}

/** The keys whose master draws a band (and whose cost boxes are
 *  published): w u b r g and gold m — not `c` (scripts/lib/
 *  prototype-2022.mjs BAND_KEYS). */
export const PROTOTYPE_BAND_KEYS: readonly string[] = ["w", "u", "b", "r", "g", "m"];

/** The prototype P/T's slot: the profile's P/T slot moved up onto the band's
 *  plate (no plate of its own: the master paints it), in the frame's
 *  digit ink. */
export function prototypePtSlot(pt: StatSlot, digitColorHex: string): StatSlot {
  const slot: StatSlot = {
    ...pt,
    rect: { ...pt.rect, topPct: (PROTOTYPE.ptTop / HD_H) * 100 },
    inkSpanPct: { leftPct: (PROTOTYPE.ptInk.x0 / HD_W) * 100, rightPct: (PROTOTYPE.ptInk.x1 / HD_W) * 100 },
    colorHex: digitColorHex,
  };
  delete slot.plateAssetPathTemplate;
  delete slot.plateRect;
  return slot;
}

/** The pieces, values, text and cost of a laid-out band, for the frame
 *  master `masterKey`. */
export function prototypeDrawing(
  layout: PrototypeLayout,
  profile: Pick<FrameProfile, "prototype" | "pt" | "symbolStyle">,
  masterKey: string,
): StationDrawing {
  const inks = profile.prototype ?? { textColorHex: "#000000", digitColorHex: "#ffffff" };
  const pieces: StationPiece[] = [];
  const values: StationValue[] = [];
  const line = layout.line;
  if (!line) return { pieces, values, texts: [], textColorHex: inks.textColorHex, costs: [] };
  const piecePath = prototypeCostPiecePath(layout, masterKey);
  if (piecePath) {
    const p = PROTOTYPE.costPiece;
    pieces.push({ kind: "box", href: "", path: piecePath, rect: pct(p.x, p.y, p.x + p.width, p.y + p.height) });
  }
  if (profile.pt && (line.power !== "" || line.toughness !== "")) {
    // On a master with no band (`c`: no prototype of no colour is printed,
    // never offered — a colourless card in the creator before its colour
    // follows the cost) the band's words sit on the plain box: the P/T in
    // the text's ink, as white would be lost there.
    const digits = PROTOTYPE_BAND_KEYS.includes(masterKey) ? inks.digitColorHex : inks.textColorHex;
    values.push({ slot: prototypePtSlot(profile.pt, digits), value: `${line.power}/${line.toughness}` });
  }
  const { cost } = PROTOTYPE;
  const costs = layout.box
    ? [
        {
          cost: line.cost,
          rect: pct(layout.box.x0, cost.cyPx - COST_ROW_HALF_PX, cost.rightPx, cost.cyPx + COST_ROW_HALF_PX),
          discPct: cost.discPx / HD_W,
          gapDiscs: cost.gapPx / cost.discPx,
        },
      ]
    : [];
  return { pieces, values, texts: layout.band ? [layout.band] : [], textColorHex: inks.textColorHex, costs };
}

/** The card fields the band reads. */
export type PrototypeCard = { rulesText?: string | null };

/** cardPrototype's first half — the layout alone (what the preview
 *  memoises); null on every frame without `prototype`. */
export function cardPrototypeLayout(profile: Pick<FrameProfile, "rules" | "symbolStyle" | "prototype">, card: PrototypeCard): PrototypeLayout | null {
  if (!profile.prototype) return null;
  return prototypeLayout({ profile, rulesText: card.rulesText });
}

/**
 * The band of a card on `profile`, laid out and ready to draw — null on
 * every frame without `prototype`. What BOTH renderers call beside the
 * station's cardStation and the leveler's cardLeveler (one path draws any).
 */
export function cardPrototype(
  profile: Pick<FrameProfile, "rules" | "symbolStyle" | "prototype" | "pt">,
  card: PrototypeCard,
  masterKey: string,
): { layout: PrototypeLayout; drawing: StationDrawing } | null {
  const layout = cardPrototypeLayout(profile, card);
  return layout ? { layout, drawing: prototypeDrawing(layout, profile, masterKey) } : null;
}

/** The box text a prototype frame draws under its band (the text without
 *  its Prototype line) — the frame's plain rules box's text; `rulesText`
 *  unchanged on every other frame. */
export function prototypeBoxRulesText(profile: Pick<FrameProfile, "prototype">, rulesText: string | null | undefined): string | null | undefined {
  return profile.prototype ? parsePrototypeText(rulesText).rest : rulesText;
}
