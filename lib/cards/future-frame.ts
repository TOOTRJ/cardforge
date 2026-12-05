// ---------------------------------------------------------------------------
// The futureshifted frame's own pieces (TODO 4.15; `future`, `futureland`):
// the COST set pip by pip on sockets down the art window's left arc, and the
// TYPE ICON — the card type's glyph in the disc at the top left. Profile
// data (FrameProfile.costArc / .typeIcon), read by BOTH renderers through the
// functions below — never a renderer's own copy of a socket or a rule.
// Client-safe: pure functions over profile data and the shared font
// metrics (no renderer, no I/O).
// ---------------------------------------------------------------------------

import type { CardType } from "@/types/card";
import type { FrameProfile } from "@/lib/cards/template-layout";
import { displayTextWidthEm, truncateDisplayLine } from "@/lib/cards/display-metrics";
import { RULES_TARGETS, RULES_TARGET_SCALE } from "@/lib/cards/rules-layout";
import { RULES_HD_WIDTH } from "@/lib/cards/typography";
import { footerFace } from "@/lib/cards/type-faces";

/** One socket's centre: % of the card's width and height. */
export type CostSocket = { xPct: number; yPct: number };

/** FrameProfile.costArc: the sockets the cost fills, in order, and a pip's
 *  diameter (ring included) as a fraction of the card's WIDTH. */
export type CostArcSlot = {
  sockets: readonly CostSocket[];
  discPct: number;
};

/** Where `count` pips sit: the first `count` sockets as printed while the
 *  cost fits them; a longer cost (never printed — six is the most, MB2 #138
 *  O-Kagachi) is spread evenly along the same arc, first socket to last, by
 *  length, its pips shrunk by the sockets' own spacing over the new one
 *  (owner 2026-12-05: "more than six shrink along the arc"). */
export function costArcPlacements(
  arc: CostArcSlot,
  count: number,
  aspect = 1.4,
): { xPct: number; yPct: number; discPct: number }[] {
  const sockets = arc.sockets;
  if (count <= 0) return [];
  if (count <= sockets.length) return sockets.slice(0, count).map((s) => ({ ...s, discPct: arc.discPct }));
  // Lengths in card-WIDTH units (y % of height × aspect).
  const pts = sockets.map((s) => ({ x: s.xPct, y: s.yPct * aspect }));
  const seg: number[] = [];
  for (let i = 1; i < pts.length; i += 1) seg.push(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = seg.reduce((a, b) => a + b, 0);
  const out: { xPct: number; yPct: number; discPct: number }[] = [];
  const step = total / (count - 1);
  for (let n = 0; n < count; n += 1) {
    let d = n * step;
    let i = 0;
    while (i < seg.length - 1 && d > seg[i]) {
      d -= seg[i];
      i += 1;
    }
    const t = seg[i] > 0 ? Math.min(1, d / seg[i]) : 0;
    out.push({
      xPct: pts[i].x + (pts[i + 1].x - pts[i].x) * t,
      yPct: (pts[i].y + (pts[i + 1].y - pts[i].y) * t) / aspect,
      discPct: arc.discPct * Math.min(1, step / (total / (sockets.length - 1))),
    });
  }
  return out;
}

/** FrameProfile.typeIcon: the disc's box (card %), the glyph's size (a
 *  fraction of the card's width) and its ink per colour key. */
export type TypeIconSlot = {
  rect: { topPct: number; leftPct: number; widthPct: number; heightPct: number };
  sizePct: number;
  colorHex: string;
  /** Per frame master: the glyph's ink (dark on the light frames). */
  inkByColorKey?: Partial<Record<string, string>>;
};

/** The mana-font suffix of a type icon: one per card type, `multiple` for a
 *  card of two or more card types (Kindred / Tribal counts: FUT #20 Bound
 *  in Silence, #24 Lucent Liminid, #56 Sarcomite Myr, #174 Dryad Arbor and
 *  MB2's artifact creatures print the multitype icon). */
export type TypeIconSuffix =
  | "creature"
  | "instant"
  | "sorcery"
  | "enchantment"
  | "artifact"
  | "land"
  | "planeswalker"
  | "battle"
  | "multiple";

const TYPE_WORDS: ReadonlyArray<readonly [string, TypeIconSuffix]> = [
  ["Artifact", "artifact"],
  ["Creature", "creature"],
  ["Enchantment", "enchantment"],
  ["Instant", "instant"],
  ["Land", "land"],
  ["Planeswalker", "planeswalker"],
  ["Sorcery", "sorcery"],
  ["Battle", "battle"],
  ["Kindred", "multiple"],
  ["Tribal", "multiple"],
];

const CARD_TYPE_ICON: Partial<Record<CardType, TypeIconSuffix>> = {
  creature: "creature",
  instant: "instant",
  sorcery: "sorcery",
  artifact: "artifact",
  enchantment: "enchantment",
  land: "land",
  planeswalker: "planeswalker",
  battle: "battle",
  spell: "instant",
};

/** The icon a card prints: from what the card IS — its card type and the
 *  card-type words of its supertype (never `printed_types`, display only).
 *  null for a card the icon has no glyph for (a token, an emblem). */
export function typeIconSuffix(cardType: CardType | null | undefined, supertype: string | null | undefined): TypeIconSuffix | null {
  const own = cardType ? CARD_TYPE_ICON[cardType] : undefined;
  if (!own) return null;
  const words = new Set((supertype ?? "").split(/\s+/).filter(Boolean));
  const types = new Set<TypeIconSuffix>([own]);
  let kindred = false;
  for (const [word, suffix] of TYPE_WORDS) {
    if (!words.has(word)) continue;
    if (suffix === "multiple") kindred = true;
    else types.add(suffix);
  }
  return kindred || types.size > 1 ? "multiple" : own;
}

/** The glyph's ink on master `masterKey`. */
export function typeIconInk(slot: TypeIconSlot, masterKey: string): string {
  return slot.inkByColorKey?.[masterKey] ?? slot.colorHex;
}

/** The room (in em of the footer's own size) a footer's line has after its
 *  riding brush and the brush's gap, on a bake `cardWidth` px wide — as the
 *  bake draws them there: the brush and the gap at that width's whole px
 *  (card-image.tsx's FooterBake call), the line at its whole-px size
 *  (`fpx`). */
function inlineBrushRoomEm(
  footer: NonNullable<FrameProfile["footer"]>,
  brush: NonNullable<FrameProfile["footerBrush"]>,
  cardWidth: number,
): number {
  const roomPx =
    (footer.rect.widthPct / 100) * cardWidth -
    Math.round((brush.rect.widthPct / 100) * cardWidth) -
    Math.round(((brush.inline?.gapPct ?? 0) / 100) * cardWidth);
  return roomPx / Math.round(footer.sizePct * cardWidth);
}

/** The artist line of a footer whose brush RIDES it (FrameProfile
 *  .footerBrush.inline — the futureshifted footer, right-aligned against the
 *  P/T): cut with ONE "…" to the room the band leaves after the brush and its
 *  gap — the SMALLEST of the bakes' rooms (the HD bake's and the 750 one's,
 *  RULES_TARGETS: each rounds the brush, the gap and the size to its own
 *  whole px), so every target and the preview print the same text, as the
 *  rules layout is checked at both bakes. Neither renderer's own
 *  text-overflow decides where a long line ends (Satori cuts at a word, the
 *  browser at a letter), so a cut line ends where every line ends. Any other
 *  footer: the line as given. */
export function inlineBrushFooterLine(profile: Pick<FrameProfile, "footer" | "footerBrush">, line: string): string {
  const { footer, footerBrush } = profile;
  if (!footer || !footerBrush?.inline) return line;
  const roomEm = Math.min(
    ...RULES_TARGETS.map((target) => inlineBrushRoomEm(footer, footerBrush, RULES_HD_WIDTH.portrait * RULES_TARGET_SCALE[target])),
  );
  const face = footerFace(footer).id;
  return truncateDisplayLine(line, roomEm, (s) =>
    displayTextWidthEm(s, { letterSpacingEm: footer.letterSpacingEm ?? 0, uppercase: footer.uppercase, face }),
  );
}
