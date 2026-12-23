// ---------------------------------------------------------------------------
// Per-frame layout profile — the single source of truth for WHERE every piece
// of a card is drawn, shared by the live preview (card-preview.tsx) and the
// Satori bake (card-image.tsx). Both renderers position every region from the
// same numbers, so the editor preview and the exported PNG are identical by
// construction instead of two hand-tuned approximations that drift apart.
//
// THE MODEL
// ---------
// Every frame master (1500×2100, 2100×1500 landscape — in git under
// public/frames/<template>/ or, for the Card Conjurer frames, only in the
// frames storage bucket; frameUrl() resolves both) paints its own title
// plate, type bar, text box, and (sometimes) a P/T plate. The art window is
// a transparent cut-out, so the user's art renders on a layer BELOW the
// frame and the painted slot border sits on top — exactly like a real
// printed card.
//
// We therefore DON'T draw any plates of our own. We only drop text and stat
// values onto the frame at measured, card-relative coordinates. Every region is
// a `Rect` in PERCENT of the full card (0–100, origin top-left) — the same
// coordinate space the frame PNG fills — and every font size is a fraction of
// the card WIDTH so it scales identically in the responsive preview (via `cqw`
// container units) and the fixed-size bake (via `px = sizePct × cardWidth`).
//
// ADDING A FRAME: docs/FRAMES.md "Adding a frame" — the masters, the
// template registration in types/card.ts, one entry in PROFILES below, the
// checks every master passes (edge contract, art window, square corners),
// the import registry, and verification. No renderer code changes — both
// consume this profile generically. A template is a BODY: the kind anatomy
// it draws (P/T, the walker shield + ability rows, defense, the chapter
// rail…) is declared here, on its own entry — a walker body through
// walkerAnatomy() — and decides which kinds it may dress
// (lib/cards/kind-anatomy.ts; docs/FRAMES.md "Kind anatomy and bodies").
// Never add a kind's anatomy to a template that already exists: that
// re-dresses its stored cards (tests/unit/cards/kind-capability-baseline
// .test.ts). An edge-to-edge or full-art frame opts
// into the pieces it needs (TODO 3.23 / 3.24): `brandMark:
// BRAND_MARK_ON_ART` and `footerOnArt` where the bottom corner is art,
// `basicSymbol` for a basic land's symbol socket, `type.split` for a
// two-box type line, `textless` for a frame with no text box. Etched is
// hidden on any frame whose art window reaches the card edge
// (artReachesCardEdge) until 4.28.
//
// TUNING happens in the admin visual editor (/admin/frame-compare → Edit
// layout): adjustments save to the frame_profile_overrides table and merge
// over these values at render time (lib/cards/profile-override.ts — extend
// its zod schema when adding new numeric fields here). Fold-back workflow:
// once a template's override is stable, use the editor's "Copy as TS",
// merge the values into the profile below, and delete the DB row so code
// stays the single source of truth. docs/mse-profile-report.md holds the
// original MSE baselines for comparison.
// ---------------------------------------------------------------------------

import type { FrameColorKey, FrameMasterKey } from "@/lib/cards/frame-reference-registry";
import {
  M15BORDERLESS_HOLO_STAMP_KEEP_OUT,
  M15BORDERLESS_HOLO_STAMP_KEEP_OUT_SHAPE,
  M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT,
  M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT_SHAPE,
  M15PW_HOLO_STAMP_KEEP_OUT,
  M15UB_HOLO_STAMP_BOX,
  M15UB_HOLO_STAMP_KEEP_OUT,
  M15PW_HOLO_STAMP_OVAL,
  M15_HOLO_STAMP_KEEP_OUT,
  M15_HOLO_STAMP_OVAL,
  CLASS_HOLO_STAMP_KEEP_OUT,
  CLASS_HOLO_STAMP_OVAL,
  MH2SKETCH_HOLO_STAMP_KEEP_OUT,
  MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE,
  OMEN_HOLO_STAMP_KEEP_OUT,
  OMEN_HOLO_STAMP_KEEP_OUT_SHAPE,
  PREPARE_HOLO_STAMP_KEEP_OUT,
  PREPARE_HOLO_STAMP_KEEP_OUT_SHAPE,
  ROOM_HOLO_STAMP_KEEP_OUT,
  ROOM_HOLO_STAMP_OVAL,
  SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT,
  SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE,
  SOURCE_MATERIAL_TRIANGLE_KEEP_OUT,
  SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE,
  SOURCE_MATERIAL_HOLO_STAMP_OVAL,
  type HoloStampArt,
} from "@/lib/cards/holo-stamp";
import { baseMasterKey } from "@/lib/cards/master-key";
import { ROOM_REMINDER_TEXT } from "@/lib/cards/room";
import { LEVELER } from "@/lib/cards/leveler";
import { DFC_ICON_PRINT_GLYPH_KEYS, DFC_ICON_PRINT_KEYS } from "@/lib/cards/dfc-icons";
import { MUTATE } from "@/lib/cards/mutate";
import { PROTOTYPE } from "@/lib/cards/prototype";
import { WALKER_NICKNAME_PILL, type NicknameSlot } from "@/lib/cards/nickname";
import type { CostArcSlot, TypeIconSlot } from "@/lib/cards/future-frame";
import { RETIRED_FRAME_TEMPLATES, type FrameTemplate, type Rarity } from "@/types/card";
import {
  ADVENTURE_PANEL_COST_PCT,
  ADVENTURE_PANEL_PCT,
  CC_M15_COST_DISC_PCT,
  COST_DISC_PCT,
  MDFC_STRIP_LINE_PX,
  MDFC_STRIP_WORD_PX,
  SET_SYMBOL_BOX_PCT,
  SET_SYMBOL_BOX_PCT_THIN_BAR,
  SPLIT_COST_DISC_PCT,
  SPLIT_SET_SYMBOL_BOX_PCT,
  SPLIT_TITLE_SIZE_PCT,
  SPLIT_TYPE_SIZE_PCT,
  TITLE_SIZE_PCT,
  TOKEN_ARCH_SMALL_CAP_EM,
  TOKEN_ARCH_TITLE_SIZE_PCT,
  DUNGEON_FOOTER_SIZE_PCT,
  DUNGEON_TITLE_SIZE_PCT,
  TOKEN_ARCH_TITLE_TRACKING_EM,
  ALPHA_ARTIST_SIZE_PCT,
  ALPHA_COPYRIGHT_SIZE_PCT,
  ALPHA_COST_DISC_PCT,
  ALPHA_PT_SIZE_PCT,
  ALPHA_SET_SYMBOL_BOX_PCT,
  ALPHA_TITLE_SIZE_PCT,
  ALPHA_TYPE_SIZE_PCT,
  MODERN_ARTIST_SIZE_PCT,
  MODERN_COPYRIGHT_SIZE_PCT,
  MODERN_COST_DISC_PCT,
  MODERN_PT_SIZE_PCT,
  MODERN_TITLE_SIZE_PCT,
  MODERN_TYPE_SIZE_PCT,
  FUTURE_ARTIST_SIZE_PCT,
  FUTURE_COPYRIGHT_SIZE_PCT,
  FUTURE_COST_DISC_PCT,
  FUTURE_PT_SIZE_PCT,
  FUTURE_TITLE_SIZE_PCT,
  FUTURE_TYPE_SIZE_PCT,
  FUTURE_REPRINT_ARTIST_SIZE_PCT,
  FUTURE_REPRINT_TITLE_SIZE_PCT,
  FUTURE_REPRINT_TYPE_SIZE_PCT,
  FUTURE_REPRINT_SET_SYMBOL_BOX_PCT,
  RETRO_ARTIST_SIZE_PCT,
  RETRO_COPYRIGHT_SIZE_PCT,
  RETRO_COST_DISC_PCT,
  RETRO_PT_SIZE_PCT,
  RETRO_TITLE_SIZE_PCT,
  RETRO_TYPE_SIZE_PCT,
  ROOM_REMINDER_SIZE_PX,
  ROOM_SET_SYMBOL_BOX_PCT,
  ROOM_TYPE_SIZE_PCT,
  RULES_SIZE_PX,
  TYPE_SIZE_PCT,
  displayPct,
  rulesPxToPct,
} from "@/lib/cards/typography";
import { walkerAnatomy } from "@/lib/cards/kind-anatomy";
import type { SymbolStyle } from "@/lib/cards/symbol-style";
import type { TextOutline } from "@/lib/cards/text-outline";
import type { InkWashSpec } from "@/lib/cards/ink-wash";
import { TDM_CLAN_BODY_TOP_PX, TDM_CLAN_INK_WASH } from "@/lib/cards/tdm-clan";
import { WHITE_BORDER_1993_LINE_HEX, type WhiteBorderSlot } from "@/lib/cards/white-border";
import type { GoldBorderSlot } from "@/lib/cards/gold-border";
import { LIST_STAMP_M15_TEMPLATES, LIST_STAMP_TAB_TEMPLATES, type ListStampSlot } from "@/lib/cards/list-stamp";
import type { SilverBorderSlot } from "@/lib/cards/silver-border";
import type { MastheadSpec } from "@/lib/cards/masthead";
import { TYPE_FACES, typeFace, type SlotFace } from "@/lib/cards/type-faces";

/** A rectangle in card-relative percent (0–100), origin top-left. The card's
 *  full outer rect (corner to corner, the area the frame PNG fills) is the
 *  reference box. */
export type Rect = {
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
};

export type SlotAlign = "start" | "center" | "end";

/** A text region painted onto the frame. */
export type TextSlot = {
  rect: Rect;
  /** Font size as a fraction of card WIDTH (e.g. 0.05 = 5% of card width). */
  sizePct: number;
  colorHex: string;
  /** Horizontal alignment of the text within the rect. Default "start". */
  align?: SlotAlign;
  /** Vertical alignment within the rect. Default "center". */
  vAlign?: SlotAlign;
  weight?: number;
  italic?: boolean;
  uppercase?: boolean;
  letterSpacingEm?: number;
  lineHeight?: number;
  /** The face the slot's text is set in: "display" → CardDisplay (Beleren
   *  Bold: names, type lines, the footer), "body" → MPlantin (rules; and
   *  what the 1997 prints set their type and artist lines in). Every
   *  shipped slot names one; unset = "display" on a name, type line or strip
   *  word, "body" on a footer; a RULES box is always the body face (its
   *  lines are broken on MPlantin's advances). Read by BOTH renderers and every
   *  fit through lib/cards/type-faces.ts slotFace (TODO 4.8.0) — never by a
   *  renderer's own literal. Code-owned: not part of the override schema. */
  font?: SlotFace;
  /** FOOTER only (TODO 4.8.0): what the artist line starts with — "Art: "
   *  when unset (FOOTER_PREFIX; the 1993–2003 prints say "Illus. "). Both
   *  renderers build the line with lib/cards/card-display.ts
   *  footerArtistLine. The footer's `align` is read too: unset / "start" =
   *  the line at the rect's start and a clean download's custom mark at its
   *  end (every profile today); "center" = the line centred in the rect
   *  (the 1997 prints from Exodus on) — a custom mark then has no place on
   *  this line. Code-owned: not part of the override schema. */
  prefix?: string;
  /** FOOTER only (TODO 4.10c, owner 2026-10-08): what a card with NO artist
   *  prints — unset = the prefix and "Unknown" (every frame but the 1993
   *  pair); "omit" = no credit line at all, in both renderers
   *  (footerArtistLine returns null and neither draws the footer). Only for
   *  a profile with a `copyrightSlot`: a footer that also carries a clean
   *  download's custom text at its end would lose it with the line (a unit
   *  test holds that). Code-owned: not part of the override schema. */
  noArtist?: "omit";
  /** CSS text-shadow for text sitting directly on the frame (e.g. agclassic
   *  P/T, planeswalker loyalty). */
  shadowCss?: string;
  /** Per-frame-master ink — see InkByColorKey. Honoured on the footer
   *  (footerInk), the stat slots (slotInk) and the title and type bands
   *  (bandTextStyle), identically in both renderers. */
  inkByColorKey?: InkByColorKey;
  /** Translucent fill drawn behind the text — used when a frame's text region
   *  is a transparent cut-out over the art (M15 planeswalker abilities) so the
   *  words stay legible regardless of the artwork underneath. */
  backdropHex?: string;
  /** Draw `backdropHex` even when the box has no text (TODO 4.33, owner
   *  round 15, 2026-09-29): a borderless walker's ability window is a
   *  see-through cut-out, so a walker with no ability text shows the first
   *  stripe's light ground instead of the bare art — in both renderers,
   *  which ask drawsRulesBackdrop (lib/cards/rules-backdrop.ts). Never under
   *  ability rows, the editor's hint rows or a saga rail, never on a
   *  textless frame. Code-owned: not part of the override schema. */
  backdropWhenEmpty?: boolean;
  /** TYPE LINE ONLY — print it in two boxes split at the em dash (TODO
   *  3.24): "Basic Land" in `leftRect`, "Forest" in `rightRect`, the way
   *  Zendikar-style basics print either side of their medallion. Both parts
   *  share one size (the smaller of their single-line fits), and the set
   *  symbol draws only in the profile's `symbolRect`. Code-owned: not part of
   *  the override schema. */
  split?: TypeLineSplit;
  /** Vertical nudge of the slot's TEXT only, as a fraction of card WIDTH
   *  (the unit of sizePct; negative = up) — TODO 4.20, layout v32. The rect
   *  stays put, and with it the mana cost (costDy moves that), an inline set
   *  symbol and any symbolRect: a slot whose size grows keeps its baseline,
   *  or moves onto the print's, without re-verifying what shares its band.
   *  The same mechanism as costDy: the preview translates the text span by
   *  dy in cqw, the bake by the whole px (Math.round(dy × width)).
   *  FRONT-FACE title and type line only (both halves of a `split` type
   *  line): a second face (FrameProfile.secondFace) and the adventure panel
   *  ignore it and keep centring their text in the rect — but a MEASURED
   *  unturned second face (split's right half, see `fit`), which reads its
   *  own slots' dy as the front reads its own. Code-owned: not part of the
   *  override schema. */
  dy?: number;
  /** How a single-line display slot (title / type line) fits its room —
   *  TODO 4.20, layout v32. "measured": shrink by the text's measured
   *  display width to the room the band really leaves it, instead of the
   *  character estimate and an ellipsis, down to 5 pt of the card's own
   *  orientation. Unset = the old path, byte for byte (every frame outside
   *  the M15-era family, and the full-art basics). Both renderers read it
   *  through the shared fits: a title (the front face's, the adventure
   *  panel's) through lib/cards/title-band.ts fitTitleBand, a type line
   *  through lib/cards/render-tiers.ts fitTypeLine. A second face fits
   *  with its own `fitLines` — unless its own title and type slots are
   *  measured (split's right half, TODO 4.21b): an UNTURNED second face
   *  (rotation 0) with measured slots draws its two bands exactly as the
   *  front draws its own — the same fit, the same `dy`, the pips at their
   *  own size — so both halves of a split card are set alike.
   *  Code-owned: not part of the override schema. */
  fit?: TextSlotFit;
  /** A MEASURED TITLE band's gap between the name and its INLINE cost, as a
   *  fraction of card width (TODO 4.27, Room follow-up (c), layout v85).
   *  Unset = the band gap every band draws (BAND_GAP_PCT, 2 % of the card's
   *  width: the preview's `gap: 2cqw`, the bake's `gap: fpx(0.02)`). Read by
   *  the fit's room (lib/cards/title-band.ts titleBandRoomPct) and by both
   *  renderers' band gap (the bake's Band, the preview's BandSlot), so the
   *  room the fit gives the name is the room the band leaves it. The Room's
   *  doors set 0 (ROOM_TITLE): print sets every door name at full size, its
   *  ink as close as ~20 px to the first disc. Code-owned: not part of the
   *  override schema. */
  bandGapPct?: number;
  /** RULES boxes only (layout v33, TODO 3.29): the box's padding in HD px —
   *  px of the 1500 px portrait / 2100 px landscape card, one physical
   *  scale — `x` either side, `y` above and below. Unset, the consumer's
   *  default (lib/cards/rules-box.ts): RULES_BOX_PAD_PX (9 / 18, the old
   *  0.6 % / 1.2 %) on a main box, the adventure page's and a second face's
   *  own. M15 sets the prints' margins, 4 / 0: its printed text runs to
   *  within a few px of the box; split gives each side its own (its boxes
   *  hold the textbox border, SPLIT_RULES_PAD_PX). Code-owned: not part of
   *  the override schema. */
  padPx?: { x: number; y: number } | { left: number; right: number; top: number; bottom: number };
  /** RULES boxes only (TODO 4.49 (b)): "center" sets the text centred on
   *  its line when the shared wrap (lib/cards/rules-layout.ts) gives ONE
   *  line in all — rules text only, no flavor — as the token prints do
   *  ("Vigilance", TDOM #2; "Flying, vigilance", TM19 #1); two or more
   *  lines start at the box's left, as ever. The layout places the line
   *  (its whole-px indent at each target), so both renderers draw it where
   *  the fit checked it. Unset: every line starts at the left (every
   *  profile before 4.49 (b)). "centerAny" centres ONE flavour line alone
   *  too (the saga creature's box, TODO 4.5d). Code-owned: not part of the
   *  override schema. */
  alignSingleLine?: "center" | "centerAny";
  /** RULES boxes only (TODO 4.5d): the padding a layout of ONE line is
   *  placed with instead of `padPx` — the saga creature's box centres its
   *  one line where print does (above the P/T plate's top), while a longer
   *  text keeps the whole box. Code-owned. */
  singleLinePadPx?: { left: number; right: number; top: number; bottom: number };
  /** RULES boxes only (TODO 4.5d): the drawn P/T plate is a FLOAT of this
   *  box (RulesLayoutInput.floats), not a keep-out — the saga creature's
   *  box runs down beside the plate, so the lines whose rows meet it break
   *  short of it, as on print, where a keep-out could only shrink the text.
   *  Code-owned. */
  ptFloat?: true;
  /** RULES boxes only (TODO 4.48): the paragraph gap, HD px, a text may be
   *  squeezed to before its size steps down — the full-art token's TALL box,
   *  where the prints keep 9 pt by closing the gaps between abilities (TBLB
   *  #5: 10–13 px) instead of shrinking. The shared fit tries each size with
   *  the gaps from RULES_TEXT.paragraphGapPx down to this and takes the
   *  widest that fits (lib/cards/rules-layout.ts); the layout carries the
   *  gap it placed, so both renderers draw it. Unset: the gap never moves
   *  (every other box). Code-owned: not part of the override schema. */
  paragraphGapMinPx?: number;
  /** FRONT-FACE TITLE only (TODO 4.53): the name set in SYNTHESIZED small
   *  caps of the slot's face — every capital at the slot's size, every
   *  lower-case letter as its capital at this fraction of it (the 2014–19
   *  arch token's Beleren Small Caps name, TDOM #3, TM19 #6 … — the same
   *  synthesis as the collector line's artist, 4.9b; no font file is
   *  added). `letterSpacingEm` is of the CAPITAL size on every run. The
   *  fit measures it (lib/cards/small-caps.ts smallCapsWidthEm, through
   *  fitTitleBand) and both renderers draw its runs (smallCapsRuns) on one
   *  baseline. Unset = the name as typed (every other profile). Code-owned:
   *  not part of the override schema. */
  smallCaps?: number;
  /** The on-art STROKE (TODO 4.36, the source-material frame): a round
   *  outline of `px` card px outside every glyph and pip of the slot, drawn
   *  as an outline layer UNDER all of its ink by both renderers
   *  (lib/cards/text-outline.ts). Read on the front face's title and type
   *  bands (the name's pips too) and its main rules box (its pips too,
   *  never the flavour bar). Unset = no outline (every other profile). Code-owned:
   *  not part of the override schema. */
  outline?: TextOutline;
};

/** TextSlot.fit's policies. */
export type TextSlotFit = "measured";

/** A type line printed in two boxes — see TextSlot.split. */
export type TypeLineSplit = {
  leftRect: Rect;
  rightRect: Rect;
  /** Default "start" (Card Conjurer's left type box). */
  leftAlign?: SlotAlign;
  /** Default "center" (Card Conjurer's right type box, packZendikarBasic-1.js). */
  rightAlign?: SlotAlign;
};

/** A stat value (P/T, loyalty, defense) drawn onto the frame, optionally with a
 *  color-keyed plate PNG behind it — or in a badge the frame master paints
 *  (`paintedRect`). */
export type StatSlot = {
  rect: Rect;
  sizePct: number;
  colorHex: string;
  weight?: number;
  /** The face the value is set in — TextSlot.font's twin (TODO 4.8.0):
   *  unset = "display". The stat fit measures the value in this face
   *  (lib/cards/stat-fit.ts) and both renderers draw it in it
   *  (lib/cards/type-faces.ts slotFace). Code-owned: not part of the
   *  override schema. */
  font?: SlotFace;
  /** Horizontal alignment of the value in `rect`. Default "center" (every
   *  plate and badge); "end" for a value set against a rect's right edge —
   *  the transform front's reverse P/T in its grey tab (TODO 5.1a). */
  align?: SlotAlign;
  /** With `align: "end"`: the value's KERNED run ends on the rect's right
   *  edge in the bake too. Satori lays a run out in a box the sum of its
   *  advances wide and draws it kerned from the left, so a pair that pulls in
   *  (`4/4`: − 11 px at 86 px) would end that far short of the edge the
   *  browser sets it against; the bake moves its box by the run's kerning
   *  (lib/cards/stat-fit.ts statKernEm). The 1997 frame's P/T (TODO 4.10a:
   *  the prints end every value at one px). Not set on the transform front's
   *  reverse P/T (5.1a), whose bakes keep Satori's own box. Code-owned. */
  endKerned?: true;
  /** A CENTRED display-face value set as ONE kerned run (a dungeon room's
   *  name, TODO 4.86: words joined by displayLine's no-break spaces): Satori
   *  centres a box the sum of its advances wide and draws the run kerned
   *  from its left, so the ink lands left of the browser's by half the
   *  run's kerning ("Copyist’s Cell": Beleren kerns ’ + s by −224/2048 em).
   *  The bake makes the value's flex item the kerned width (displayRunPx),
   *  as alignedText does for a band; the preview's box is the kerned run
   *  already. Code-owned. */
  kernedRun?: true;
  /** Plate PNG template, {color} → frame color key. Renders behind the value
   *  (M15 P/T plate). */
  plateAssetPathTemplate?: string;
  shadowCss?: string;
  /** Per-frame-master ink — see InkByColorKey (resolved by slotInk). */
  inkByColorKey?: InkByColorKey;
  /** Vertical nudge of the value text within the plate, in em (negative = up).
   *  Corrects the display font's baseline asymmetry — digits sit low in their
   *  line box, so a geometrically-centered value reads too close to the bottom.
   *  Applied to the TEXT only, so the plate PNG stays aligned to the frame. */
  valueDyEm?: number;
  /** Horizontal nudge of the value text within the plate, in em (positive =
   *  right). Text-only, like valueDyEm. */
  valueDxEm?: number;
  /** The plate's own box when it differs from the value's (TODO 4.18): Card
   *  Conjurer measures the M15 P/T plate {75.73, 88.48, 18.8 × 7.33} and the
   *  digits' box separately {79.28, 90.2, 13.67 × 3.72}. Without it the plate
   *  fills `rect`. */
  plateRect?: Rect;
  /** The x-range (card %) the value's INK may cover — the face the frame
   *  draws for it, measured on the digits' rows: a plate's light interior up
   *  to its bevel, a strip up to its pinstripe. It may be wider or narrower
   *  than `rect` (the value stays centred in `rect` and never wraps), and
   *  lopsided about the value's centre. A value whose ink would run past it
   *  shrinks (lib/cards/stat-fit.ts). Without it the ink may fill `rect`. */
  inkSpanPct?: { leftPct: number; rightPct: number };
  /** The frame MASTER paints this stat's badge itself (TODO 4.21b: the
   *  battle's defense shield, part of Card Conjurer's master): the badge's
   *  ink box in card percents. The value is drawn in `rect` with no plate
   *  (the renderers draw no badge of their own), and the rules lines keep
   *  out of this box on EVERY card on the frame — the shield is on the
   *  master whether or not a value is drawn (lib/cards/rules-layout.ts
   *  statKeepOuts). Code-owned: not part of the override schema. */
  paintedRect?: Rect;
  /** The on-art STROKE round the value (TODO 4.36) — TextSlot.outline's
   *  twin, drawn under the value by both renderers. Code-owned. */
  outline?: TextOutline;
};

/** A frame colour key — the {color} of every frame asset
 *  (pickFrameColorKey: one colour → its letter, none → "c", several → "m"). */
export type { FrameColorKey };

/** A frame MASTER key — the file a render paints, public/frames/{template}/
 *  {key}.png (FRAME_MASTER_KEYS). Every colour key is one; "a" is the Alpha
 *  frame's colourless ARTIFACT card, which a profile paints instead of "c"
 *  for an artifact (FrameProfile.artifactMasterKeys, resolved by
 *  frameMasterKey in components/cards/frame-layer.tsx). Not a colour: the
 *  colour picker, the frame_reviews gate and the stat plates stay on the
 *  colour key. */
export type { FrameMasterKey };

/** The ink of text printed straight onto the frame. */
export type SlotInk = { colorHex: string; shadowCss?: string };

/** Ink per frame master, for a slot whose masters differ in tone: printed
 *  Alpha cards letter the P/T and "Illus." line in dark ink on the white
 *  frame but in embossed silver on every other colour. A key that is missing
 *  keeps the slot's own colorHex (and, on stat slots, shadowCss); an entry
 *  replaces both — except on the title and type bands, where an entry
 *  without a shadowCss keeps the band's own shadowCss (the text span
 *  inherits it; see bandTextStyle). Keyed by the MASTER the text sits on
 *  (frameMasterKey), so the Alpha artifact card ("a") and the grey
 *  colourless card ("c") can differ. */
export type InkByColorKey = Partial<Record<FrameMasterKey, SlotInk>>;

/** The ink a stat slot (P/T, loyalty, defense) prints in on master `masterKey`. */
export function slotInk(
  slot: { colorHex: string; shadowCss?: string; inkByColorKey?: InkByColorKey },
  masterKey: string,
): SlotInk {
  // A crowned twin (`w-legendary`, 4.6f) prints the plain master's ink.
  const entry = slot.inkByColorKey?.[baseMasterKey(masterKey) as FrameMasterKey];
  return entry
    ? { colorHex: entry.colorHex, shadowCss: entry.shadowCss }
    : { colorHex: slot.colorHex, shadowCss: slot.shadowCss };
}

/** The rules box's ink on master `masterKey` (TODO 4.15b): the rules slot's
 *  own colour, or its inkByColorKey entry for that master — the
 *  futureshifted dual lands print their rules WHITE on a box toned dark in
 *  their colours (FUT #175, #176, #179) and dark on the pairs with a light
 *  side (#177, #178). Rules, reminder and flavour alike; no shadow. A
 *  profile without an entry draws its colorHex, as every profile did. */
export function rulesInkHex(rules: Pick<TextSlot, "colorHex" | "inkByColorKey">, masterKey: string): string {
  return rules.inkByColorKey?.[baseMasterKey(masterKey) as FrameMasterKey]?.colorHex ?? rules.colorHex;
}

/** The footer's ink on master `masterKey`. Like slotInk, except that the
 *  footer draws its own `shadowCss` only on a profile that prints it on the
 *  art (FrameProfile.footerOnArt, TODO 3.8 / 3.23) — ON_ART_OUTLINE when it
 *  declares none. Elsewhere only an inkByColorKey entry brings a shadow
 *  (FULLARTLAND declares one that has never printed; drawing it without the
 *  opt-in would change those bakes). */
export function footerInk(
  footer: TextSlot,
  masterKey: string,
  profile?: Pick<FrameProfile, "footerOnArt">,
): SlotInk {
  const ink = slotInk({ colorHex: footer.colorHex, inkByColorKey: footer.inkByColorKey }, masterKey);
  if (!profile?.footerOnArt || ink.shadowCss) return ink;
  return { colorHex: ink.colorHex, shadowCss: footer.shadowCss ?? ON_ART_OUTLINE };
}

/** The style a title or type band's TEXT (the name, the type line) adds on
 *  master `masterKey`: an inkByColorKey entry's colour and shadow, or
 *  nothing — the band keeps its own colorHex / shadowCss, as on every frame
 *  without an entry. An entry without a shadowCss sets only the colour, so
 *  the text keeps the band's own shadowCss (inherited from the band) rather
 *  than dropping it as slotInk would. Only the text span takes it: the mana
 *  pips and set symbol beside it keep their own discs and ink, and a
 *  band-level text-shadow would emboss the pip glyphs too (the browser and
 *  Satori both inherit it). */
export function bandTextStyle(slot: TextSlot, masterKey: string): { color?: string; textShadow?: string } {
  const entry = slot.inkByColorKey?.[baseMasterKey(masterKey) as FrameMasterKey];
  // A zero-blur outline the BAND declares (OUTLINE_SHADOW, tarkirghostfire)
  // is its text's alone (layout v74, TODO 3.25): the band never sets it, so
  // the pips beside the text are not outlined — in the bake its copies.
  const outline = slot.shadowCss && shadowDrawsAsCopies(slot.shadowCss) ? { textShadow: slot.shadowCss } : {};
  if (!entry) return outline;
  return entry.shadowCss ? { color: entry.colorHex, textShadow: entry.shadowCss } : { color: entry.colorHex, ...outline };
}

/** Art drawn UNDER the whole frame for see-through frames (TODO 4.17): CC's
 *  colourless "Eldrazi" frame, every devoid frame and the colourless token
 *  let the art show through their bars, borders and text box, like the
 *  printed cards. The art window keeps its exact crop (artSlot); this second
 *  layer covers `rect` with the same art (object-fit cover at the card's
 *  focal point) beneath it, and the frame's opaque window border hides the
 *  seam. `colors` limits it to some frame MASTER keys (M15's "c" only) —
 *  underFrameArtRect is given the master the card paints (frameMasterKey), so
 *  a profile that also dresses a colour by type (artifactMasterKeys) lists
 *  the dressed master too if that one is see-through as well.
 *
 *  The two layers are cropped separately (each its own cover fit), so where
 *  they meet the picture jumps: the join must lie on an OPAQUE part of the
 *  master — the window's own outline (m15/c, devoid; the art-window check
 *  holds every see-through master to it, lib/frames/art-window.ts). A
 *  see-through master whose window has no outline where the profile's slot
 *  ends draws its window in `artSlot` instead (layout v35): a slot of its
 *  own on that outline, or `rect` itself — ONE picture, the window a part of
 *  it and no second layer (m15pw/c: translucent from the border to the
 *  window, no outline down the ability box). (The colourless tokens' join
 *  lies in their silver too, but their arched window has translucent silver
 *  above it, so no rectangle would do — TODO 4.17c.) Only under art, like
 *  the under-frame layer: a card without art draws its empty-art box in the
 *  profile's own `artSlot`. */
export type UnderFrameArt = {
  rect: Rect;
  colors?: readonly string[];
  artSlot?: Rect;
};

/** The art a face paints under its frame on master `colorKey`, as both
 *  renderers and the foil mask draw it: the window's `slot` (a see-through
 *  master's own UnderFrameArt.artSlot when it has one and there is art) and
 *  the see-through master's `under` rect (only under art) — null when there
 *  is none, or when the slot IS that rect (one picture: no second layer). */
export function artLayersFor(
  profile: FrameProfile,
  colorKey: string,
  hasArt: boolean,
): { slot: Rect; under: Rect | null } {
  const under = hasArt ? underFrameArtRect(profile, colorKey) : null;
  if (!under) return { slot: profile.artSlot, under: null };
  const slot = underFrameArtSlot(profile, colorKey) ?? profile.artSlot;
  return { slot, under: sameRect(slot, under) ? null : under };
}

/** Two rects with the same four numbers. */
export function sameRect(a: Rect, b: Rect): boolean {
  return a.topPct === b.topPct && a.leftPct === b.leftPct && a.widthPct === b.widthPct && a.heightPct === b.heightPct;
}

/**
 * The box both renderers DRAW for a slot whose content is turned `turn`°
 * clockwise in place (FrameProfile.footerTurn — TODO 4.21b; 4.9d's collector
 * line on the same band reuses it): `band` is what the turned content covers
 * ON THE CARD, in card percents; the result is the unturned box centred on
 * it — for a quarter turn as wide as the band is tall and as tall as it is
 * wide, in px — which, rotated `turn`° about its centre, lands exactly on
 * the band. It may reach off the card before the turn (a tall band's box is
 * wide). `aspect` is the card's height ÷ width (7/5 portrait, 5/7 landscape).
 */
export function unturnedRect(band: Rect, turn: 0 | 90 | 180 | 270, aspect: number): Rect {
  if (turn === 0 || turn === 180) return band;
  // The band's px sides, in percents of the OTHER axis.
  const widthPct = band.heightPct * aspect;
  const heightPct = band.widthPct / aspect;
  return {
    leftPct: band.leftPct + band.widthPct / 2 - widthPct / 2,
    topPct: band.topPct + band.heightPct / 2 - heightPct / 2,
    widthPct,
    heightPct,
  };
}

/** A frame drawn in two halves for a two-colour card — see
 *  FrameProfile.twoColorSplit. */
export type TwoColorSplit = {
  /** The seam, as % of the card's width: the first colour's frame is drawn
   *  left of it, the second colour's right of it. */
  atPct: number;
};

/** A per-part colour seam (TODO 4.26) — see FrameProfile.partColorSeam.
 *  `x`: the first part's master left of `atPct` (% of the card's width),
 *  the second part's right of it; `y`: above / below `atPct` (% of the
 *  card's height). The seam runs through flat black on every master, so a
 *  whole-pixel cut at any bake size shows no line.
 *  `exact`: the seam ALSO crosses translucent pixels (the Room's type bar
 *  and reminder band, α ≈ 0.63), so the halves meet with NO overlap — the
 *  left half's 1 px under the right (FRAME_SPLIT_OVERLAP_PX, the finish
 *  masks' SPLIT_OVERLAP) would draw that column twice and double its alpha
 *  (a dark line down the bar). Each renderer cuts both halves on one pixel
 *  boundary instead (frameSplitHalfStyles: complementary hard-stop masks in
 *  the preview; the bake's whole-px FrameSlice; crisp clip rects in both
 *  finish masks). */
export type PartColorSeam = { axis: "x" | "y"; atPct: number; exact?: true };

/** The fuse bar's line — see FrameProfile.fuseBar. */
export type FuseBarSlot = {
  /** The box: its rect (the bar's paper), size (the ladder's ceiling), ink
   *  and padding. Every line centred on it. */
  rules: TextSlot;
};

/** A box of the frame's own words — see FrameProfile.reminderBand. */
export type ReminderBandSlot = {
  /** The box: its rect, size (the ladder's ceiling), ink and padding. */
  rules: TextSlot;
  /** The words, as rules text (a parenthesised reminder sets italic). */
  text: string;
};

/** How a two-colour card's frame prints (TODO 4.6b; lib/cards/anatomy.ts
 *  twoColorDressOf): "split" — the gold frame with a split pinline and text
 *  box, the printed look of any two-colour cost; "hybrid" — the split outer
 *  frame with grey bars, when every coloured pip is a two-colour hybrid (or
 *  a nonland has no coloured pip). */
export type TwoColorDress = "split" | "hybrid";

/** A piece of printed anatomy drawn OVER the frame master (TODO 4.6.0): the
 *  legendary crown band (4.6a), the transform icon glyph (5.1a), the
 *  holofoil stamp's notch (4.9c). One image per key, stretched over `rect`,
 *  right after the frame master in both renderers and inside both finish
 *  masks (lib/cards/anatomy.ts resolveFrameOverlays). `anatomy` is the
 *  discriminant: it names the rule that decides whether the card draws it
 *  and with which key — the crown: FrameStyle.crown === true on a Legendary
 *  card that is not a planeswalker, token, battle or emblem, keyed by the
 *  pinline of the master drawn; the icon rider: a double-faced face's icon
 *  family (CardPreviewData.dfc, lib/cards/faces.ts), keyed by the family's
 *  glyph for the face's role (lib/cards/dfc.ts DFC_ICON_GLYPHS), no
 *  per-card switch; the stamp: FrameStyle.stamp wanting it (lib/cards/
 *  holo-stamp.ts holoStampWanted), keyed by the colour key — each later
 *  rider adds its own member here and its own branch in
 *  resolveFrameOverlays. Code-owned: never part of the override schema.
 *  Set only on a PROFILES entry, never on a base another profile spreads
 *  (M15 is spread by 11 profiles, M15LAND by m15snowland), so a template
 *  gains an overlay only on purpose. */
export type FrameOverlaySlot =
  | (FrameOverlaySlotBase & {
      anatomy: "crown";
      /** The crown is a TOKEN design's own (TODO 4.48: the M20 full-art
       *  token's floating crown round its name pill, M20_TOKEN_CROWN): a
       *  Legendary token qualifies for it (lib/cards/anatomy.ts
       *  qualifiesForCrown). Every other crown is never a token's. */
      tokens?: true;
      /** A two-colour card wears the PAIR's split crown although the
       *  template draws no pair masters (its frame stays the gold "m"):
       *  print's legendary textless promos split the crown over the gold
       *  rim (PF26 #15 / #16, PL22 #2). Absent = the pair's crown only where
       *  the two-colour look is drawn (resolveTwoColor). */
      pairCrownOnGold?: true;
    })
  | (FrameOverlaySlotBase & {
      anatomy: "dfcIcon";
      /** Glyphs re-cut onto print under keys of their own (TODO 5.13b, owner
       *  Q7): the glyph → its key, where `{color}` is the face's colour key
       *  (lib/cards/anatomy.ts dfcIconRiderColorKey) — the spark front's
       *  disc is the frame's colour darkened on print, one rider per colour
       *  (`spark/{color}`); the walker back's planeswalker glyph is print's
       *  size (`planeswalker/print`). A glyph not named keys by its name. */
      glyphKeys?: Readonly<Record<string, string>>;
      /** The colour key → the rider's colour where they differ (`c` → `a`:
       *  a colourless face on these bodies is the artifact stand-in's). */
      glyphColorKeyMap?: Readonly<Record<string, string>>;
    })
  /** The modal flipside strip rider (TODO 5.1c): the OTHER face's colour's
   *  tab over the one the master paints, keyed by `dfc.otherFace.stripKey`
   *  (lib/cards/faces.ts) and drawn only when that key is not the master's
   *  own (lib/cards/anatomy.ts resolveFrameOverlays). */
  | (FrameOverlaySlotBase & { anatomy: "mdfcStrip" })
  /** The Prepare spell's PAGE in the spell's own colour (TODO 4.26): the
   *  page cut out of each master (`prepare/page/<key>`), keyed by the
   *  second part's page key (lib/cards/part-color.ts partPageKeyOf: a
   *  colour, `m`, `c`, a pair or a pair's hybrid `-h`) and drawn only with
   *  `frame_style.partColor === true` where that key is not the page the
   *  card's master already paints. */
  | (FrameOverlaySlotBase & { anatomy: "partPage" })
  /** The fuse bar's fade (TODO 4.7's fuse, FUSE_BAR_FADE_SLOTS): where a
   *  card's two parts paint two masters past the seam (partColorSplitFor),
   *  print fades the full-width fuse bar from one colour into the other
   *  across it. Each piece is one key's master cut beside the seam over the
   *  bar's rows, its alpha a linear ramp (`fuse/barfade/<side>/<key>`):
   *  `in`, left of the seam, keyed by the SECOND part's master (rising over
   *  the first); `out`, right of it, by the FIRST part's (falling over the
   *  second). Drawn only where the two masters differ (AnatomyFacts.
   *  partSeam); together the two masters read lerped across the ramp. */
  | (FrameOverlaySlotBase & { anatomy: "partBar"; side: "in" | "out" })
  | (FrameOverlaySlotBase & {
      anatomy: "holoStamp";
      /** The stamp this notch is cut for: its shape, the oval the art
       *  bitmap fills and the rules keep-out over the arch. */
      stamp: HoloStampArt;
      /** Key a two-colour card's notch by the MASTER drawn (`wu`, or the
       *  hybrid dress's `wu-h`), not by the pair alone: the Prepare notch
       *  (TODO 4.27b) is its master's foot lifted, and its top edge is cut
       *  against the strip under the page, which the two dresses paint
       *  differently. Absent: one piece per pair serves both dresses. */
      keyByMaster?: true;
      /** Key the notch by the part PAGE too, where the profile's `partPage`
       *  slot draws one (`<key>/page-<page>`, lib/cards/anatomy.ts
       *  resolveFrameOverlays): the Omen notch (TODO 4.27) lifts the box's
       *  foot, and its page side is the page's own foot — the page's bevel,
       *  rim and outline in the PAGE's colour, M15's pinline under it in the
       *  creature's. A piece built over one master would paint that
       *  master's page over another colour's: each pair is built over the
       *  master with the page drawn on it. Absent: the notch is the
       *  master's alone. */
      pageKeyed?: true;
    });

export type FrameOverlayAnatomy = FrameOverlaySlot["anatomy"];

type FrameOverlaySlotBase = {
  /** Where the image is stretched, in card percent. */
  rect: Rect;
  /** The image per key: `{key}` → the key, e.g. "/frames/m15crown/{key}.png"
   *  (a frames-bucket path, like the masters). */
  assetPathTemplate: string;
  /** Every key the slot publishes. A card whose key is not listed draws no
   *  overlay — never a stand-in ("c" was the masters' old fallback, which
   *  would crown a land in the Eldrazi colourless band). */
  keys: readonly string[];
  /** The frame colour key → the slot's key where they differ: the crown of
   *  a colourless artifact is the artifact silver ("c" → "a" on
   *  m15artifact), a colourless land's the land grey ("c" → "l" on
   *  m15land). */
  keyMap?: Readonly<Record<string, string>>;
  /** The frame colour key → the slot's key for an ARTIFACT (the Artifact
   *  card type or supertype word), read before `keyMap` — for a template
   *  that dresses one colour key in two masters by type
   *  (FrameProfile.artifactMasterKeys): the Lord of the Rings scroll's
   *  colourless artifact wears the light-blue `a` crown and notch over its
   *  `a` master, a colourless land the brown `l` ones over `c` (TODO 4.11). */
  artifactKeyMap?: Readonly<Record<string, string>>;
};

/** A double-faced BODY (TODO 5.0a, design 2026-10-02 §2.2): the profile
 *  dresses one printed FACE of a transform or modal double-faced card. A
 *  front body is a card's `frame_style.template` (the kind gate reads
 *  `role`); a back body is stored in `back_face.frame_style.template` and is
 *  never a front (lib/cards/dfc.ts). Declared on a PROFILES entry only,
 *  never on a base another profile spreads; code-owned (the override schema
 *  refuses it). NO profile declares one yet — 5.1a brings the transform
 *  bodies, 5.1b the modal ones; the icon rider, the reverse P/T and the
 *  strip arrive with them. Declaring one changes no stored card: a legacy
 *  `back_face` (no body) keeps drawing on the front's template. */
export type DfcProfile = {
  /** The printed layout: a transform (the back has no cost, the front's tab
   *  prints the back's P/T) or a modal double-faced card (the strip). */
  layout: "transform" | "modal";
  /** Which face this body dresses. */
  role: "front" | "back";
  /** Which side of the title bar the icon well (transform) or the drop
   *  housing (modal) sits on — the side the glyph rider draws and the name's
   *  inset follows: `left` on every front and on the 2016–22 back, `right`
   *  on the ▼ back printed since 2022-11. */
  well: "left" | "right";
  /** A land body: no mana cost, and on the back no P/T or indicator. */
  land?: true;
  /** The body's LOOK (TODO 5.7): `borderless` — the dark borderless bodies
   *  (m15borderless's floating bars with the double-faced pieces). Absent =
   *  the bordered M15 bodies. A card's back follows its FRONT's look
   *  (lib/cards/dfc.ts bodyFor / dfcLookOf). */
  look?: "borderless";
  /** The BATTLE front (TODO 5.5): the landscape Siege card, whose face is a
   *  battle (never one of the wave-1 face types) and whose back is the
   *  portrait transform back `bodyFor` derives (the ▼ at the right: every
   *  battle printed, MOM 2023, is the plain family). Its back is OPTIONAL:
   *  a battle saved before 5.5 has none, or a LEGACY back (its content with
   *  no body, drawn on the battle frame as it always was), and keeps it —
   *  only a back that names a body is a back of its own (lib/cards/dfc-gate.ts
   *  resolveDfcBackFace). The front prints no icon rider (the master paints
   *  its ▲) and no family; it is not a front of the Transform kind. */
  battle?: true;
  /** The double-faced SAGA front (TODO 5.5 (b)): a transform front that is
   *  the SAGA kind's frame (the chapter rail, the icon well, the reverse P/T
   *  at the rail's foot), never a front of the Transform kind; its back is
   *  required, as on every transform front (the master paints the well),
   *  and it wears the card's icon family (NEO's fans, TLA's arrows). */
  saga?: true;
  /** A WALKER body (TODO 5.13a): it dresses a PLANESWALKER face — the
   *  ability rows and the loyalty shield — and nothing else, as a land body
   *  dresses a land (lib/cards/dfc.ts dfcFaceKindOf / dfcBodyFaceKind): a
   *  planeswalker face never draws on a spell or land body, and no other
   *  face on a walker body (the gate refuses both, lib/cards/dfc-gate.ts).
   *  The transform walker bodies are 5.13b's (m15pwdfcfront and the three
   *  backs, in lib/cards/dfc.ts's body tables); the modal ones 5.13c's
   *  (m15pwmdfcfront / m15pwmdfcback), in those tables since the editor's
   *  walker faces (5.13d). */
  walker?: true;
};

/** The modal strip's two text slots (FrameProfile.flipside) and the painted
 *  strip's own rect, which the rules lines keep out of (DrawnStats.strip,
 *  lib/cards/rules-box.ts): the prints cut the strip INTO the text box's
 *  paper, so a long text's last lines end above it or stop at its chevron
 *  (KHM #15 Halvar, KHM #114 Valki) — judged glyph by glyph like a plate. */
export type FlipsideSlots = {
  word: TextSlot;
  line: TextSlot;
  keepOut: Rect;
};

export type FrameProfile = {
  label: string;
  /** How the frame's era drew its mana symbols — the cost discs, their
   *  shadow, the inline pips and {T} (TODO 4.8.0 / 4.24; lib/cards/
   *  symbol-style.ts). Unset = "modern", the only style there is today:
   *  M15's discs, hard offset shadow and tap. Profile data and a
   *  CORRECTION when a frame changes it — never a per-card switch (era
   *  design D8). Both renderers and both shadow models (the rules layout's
   *  inline pip, the cost row's) read it through symbolStyleOf. Code-owned:
   *  not part of the override schema. */
  symbolStyle?: SymbolStyle;
  /** Printed anatomy drawn over the frame master — see FrameOverlaySlot.
   *  Opt-in per card (FrameStyle.crown), so declaring one never changes a
   *  stored card. Code-owned. */
  overlays?: readonly FrameOverlaySlot[];
  /** A masthead painted in the master that makes room for the cost row as
   *  print does (the OTJ Breaking News showcase: lib/cards/masthead.ts) —
   *  its pieces drawn right after the frame, the row translated. Nothing
   *  changes on a card whose row fits. Code-owned; a PROFILES entry's. */
  masthead?: MastheadSpec;
  /** This template is one FACE of a double-faced card — see DfcProfile.
   *  Code-owned; set only on PROFILES entries (none yet). */
  dfc?: DfcProfile;
  /** The two-colour dresses this template has pair masters for (TODO 4.6b):
   *  `<template>/<pair>.png` for "split", `<template>/<pair>-h.png` for
   *  "hybrid" (TWO_COLOR_MASTER_KEYS). A card with a stored colour pair and
   *  FrameStyle.twoColor === true paints its dress's pair master instead of
   *  the gold "m" (lib/cards/anatomy.ts resolveTwoColor). Unrelated to
   *  `twoColorSplit` (Dragon Wing's older two-halves rule, which reads the
   *  pair with no switch). Code-owned; set only on PROFILES entries. */
  twoColorMasters?: readonly TwoColorDress[];
  /** The pair masters are a LAND frame's split (m15land: the land frame and
   *  bars in the two land tints, MKM #259–271). A land card draws the
   *  two-colour frame only on a profile that says so: on m15 or m15artifact
   *  it would wear a nonland frame's gold-split (Shadowwood Hollow and
   *  Sunfade Citadel, lands stored with no template and drawn on m15), so
   *  the creator hides its switch there, the save drops it and the renderers
   *  don't draw it (owner round 17, 2026-09-30; lib/cards/anatomy.ts
   *  twoColorFits). Code-owned; set only on PROFILES entries. */
  twoColorForLands?: boolean;
  /** The stat plate a card drawn as its PAIR master paints (TODO 4.48:
   *  the full-art token's two-colour prints set the P/T on the grey
   *  colourless plate, `c` — 204/197/192 on 11 prints, `m15/pt/c` reads
   *  203/196/191), in either dress (lib/cards/anatomy.ts plateKeyFor).
   *  Absent: the split dress keeps the card's colour key (gold "m"), the
   *  hybrid dress the grey "c". Code-owned; set only on PROFILES entries. */
  twoColorPlate?: string;
  /** A pair paints its OWN plate, `pt/<masterKey>` — `<pair>` or
   *  `<pair>-h` (TODO 4.15d: the futureshifted 2024 redrawing's two-colour
   *  cards print the gold face inside the SECOND colour's rim, MB2 #137
   *  #250–#253; its hybrid a pale grey-olive face inside it, MB2 #136
   *  Hogaak) — where `twoColorPlate` names none. Code-owned; set only on
   *  PROFILES entries. */
  pairPlates?: true;
  /** The stat plate a COLOURLESS card paints when no two-colour look names
   *  one (lib/cards/anatomy.ts plateKeyFor): TODO 4.25's Universes Beyond
   *  extended-art frame, whose `c` master is the pack's ARTIFACT frame —
   *  "a", the silver artifact plate (WHO #1071 Solemn Simulacrum), while
   *  its grey "c" plate stays the hybrid dress's. Absent: the colour key
   *  ("c"). A FRAME_PLATE_KEYS key its plate folder holds. Code-owned. */
  colorlessPlateKey?: string;
  /** The stat plate an ARTIFACT paints, by colour key, where the plate
   *  follows the type-dressed MASTER (artifactMasterKeys) rather than the
   *  colour key (lib/cards/anatomy.ts plateKeyFor, isArtifactFrameType):
   *  TODO 4.61's Ravnica City, { c: "a" } — a colourless artifact paints
   *  the pack's artifact plate on its artifact master, any other colourless
   *  card the colourless plate on its colourless master. Read only when no
   *  two-colour look names a plate, and before colorlessPlateKey. Absent
   *  (every other profile, the artifactMasterKeys ones included): the plate
   *  keeps the colour key. FRAME_PLATE_KEYS keys its plate folder holds.
   *  Code-owned; set only on profiles. */
  artifactPlateKeys?: Partial<Record<FrameColorKey, string>>;
  /** The legendary crown is baked INTO this template's masters (TODO 4.6f,
   *  wave 2a): beside each `<template>/<key>.png` a `<key>-legendary.png`
   *  draws the same frame with the crown — the borderless FLOATING crown,
   *  where Card Conjurer ERASES a strip of the frame under it (the master's
   *  title-bar ring), which no overlay can do. A Legendary card with
   *  FrameStyle.crown === true paints that twin instead (frameMasterKey →
   *  lib/cards/anatomy.ts crownedMasterKey), for its colour key or its pair
   *  (LEGENDARY_MASTER_KEYS); what is keyed by the master — ink, the
   *  under-frame art — reads the plain key (baseMasterKey; the
   *  square-corner table names no key of these templates). The crown's
   *  switch, hint, import rule and registry gap are the overlay crown's
   *  (frameAnatomyOf: `crown` is true either way). Opt-in per card:
   *  declaring it changes no stored card. Code-owned; set only on PROFILES
   *  entries (M15BORDERLESS is spread by the artifact and land dresses). */
  crownMasters?: true;
  /** Two-colour cards draw the frame SPLIT down a hard vertical seam — the
   *  first colour's PNG left of `atPct`, the second's right of it, in printed
   *  pair order (twoColorFrameKeys: WU WB UB UR BR BG RG RW GW GU) — instead
   *  of the gold "m" PNG. Mono, colourless, 3+ colour and "multicolor"
   *  identities are unaffected, and stat plates keep the "m" key. Code-owned:
   *  not part of the override schema. Both renderers draw it
   *  (FrameLayer's two clip-path halves; the bake's two overflow:hidden
   *  FrameSlice boxes), and the etched sheen
   *  masks with both halves. */
  twoColorSplit?: TwoColorSplit;
  /** Each part in its own colour (TODO 4.26): a two-part frame whose halves
   *  are each a whole master — split (a vertical seam through the black
   *  gutter between the halves) and aftermath (a horizontal seam through
   *  the black band between the two parts). With the card's
   *  `frame_style.partColor === true` and a second-part colour
   *  (`back_face.color_identity`) whose master differs from the card's, the
   *  second part's master is drawn past the seam — the twoColorSplit
   *  machinery on an axis of its own (lib/cards/part-color.ts). The Prepare
   *  page is a `partPage` overlay slot instead. Code-owned; set only on
   *  PROFILES entries. */
  partColorSeam?: PartColorSeam;
  /** The frame paints its plain land master `c` for a gold-keyed card whose
   *  frame_style says `plainLandMaster` (TODO 4.11, owner 2026-10-22): a
   *  two-colour Zendikar Expedition, whose pinline prints its two colours,
   *  while the frame draws no two-colour pinline. The card stays gold in its
   *  data; the frame is drawn, gated and verified in `c`
   *  (lib/cards/part-color.ts frameGateColors). Set on the two Expedition
   *  PROFILES entries only. */
  plainLandStandIn?: true;
  /** Masters dressed by the card's TYPE as well as its colour: colour key →
   *  the master an ARTIFACT of that colour paints instead (isArtifactFrameType:
   *  the Artifact card type, or "Artifact" in the supertype). Alpha:
   *  { c: "a" } — a colourless artifact prints on the brown artifact card
   *  (agclassic/a.png), any other colourless card on the grey one (c.png).
   *  frameMasterKey (components/cards/frame-layer.tsx) resolves it for both
   *  renderers, the foil/etched masks, the bake's preload and the creator's
   *  frame tiles; the ink maps are keyed by the master. The colour key stays
   *  the card's colour everywhere else: the frame_reviews gate (verifying
   *  agclassic/c publishes both of its masters), the stat plates (but
   *  where a profile's artifactPlateKeys follows this dressing, TODO 4.61)
   *  and the watermark tint. Code-owned: not part of the override schema. A profile
   *  that spreads one carrying this must decide whether it keeps it. */
  artifactMasterKeys?: Partial<Record<FrameColorKey, FrameMasterKey>>;
  /** Transparent art cut-out — the user's art renders here, below the frame. */
  artSlot: Rect;
  /** Where the art-window check (lib/frames/art-window.ts) looks for the
   *  window the art fills: a point inside it, as percents of the card. By
   *  default the slot's centre — wrong for a slot that runs from a window
   *  to a box below an opaque bar crossing its centre (the MH2 sketch
   *  walker's tall type bar, TODO 4.67 follow-up). Read by nothing else.
   *  Code-owned: not part of the override schema. */
  artWindowSeed?: { leftPct: number; topPct: number };
  /** Art under the whole frame for see-through frames — see UnderFrameArt. */
  underFrameArt?: UnderFrameArt;
  /** Title band. Name renders left-aligned; mana cost right-aligned in the
   *  same band. */
  title: TextSlot;
  /** Type band. Type line left; rarity set-symbol right. */
  type: TextSlot;
  /** Rules + flavor text box. Its `sizePct` is one of the named HD-px
   *  ceilings in lib/cards/typography.ts RULES_SIZE_PX (rulesPxToPct — 76 px,
   *  the prints' 9 pt, on a full box; 68 / 64 on half boxes and walkers,
   *  layout v33); the fit ladder shrinks from there. `lineHeight` is left
   *  unset so the standard leading applies. */
  rules: TextSlot;
  /** Draw the M15-family hairline between rules and flavor text. Pre-M15
   *  frames (1997 retro, 2003 modern, Alpha-era) separate them with a gap
   *  only. Default true. */
  flavorDivider?: boolean;
  /** Bottom info line (artist credit + brand). */
  footer?: TextSlot;
  /** The footer's line is printed TURNED a quarter turn clockwise (TODO
   *  4.21b / 3.8): a landscape card's artist credit runs down its left
   *  border — the portrait card's bottom border, turned with the card
   *  (split, battle; MH2 #123, MOM #149) — reading from the top, its
   *  letters' heads toward the card. `footer.rect` is then the BAND the
   *  line covers on the card (narrow and tall); both renderers draw the
   *  footer in unturnedRect(rect, …) and turn it in place. Code-owned: not
   *  part of the override schema. */
  footerTurn?: 90;
  /** The card's TEXT ALIGNMENT choice (TODO 4.21e; owner 2026-10-07: every
   *  kind of card may choose it): a frame whose text is set in plain rules
   *  boxes offers it by default — the boxes are set left, or, when the
   *  card's own switch says so (FrameStyle.rulesAlign === "center"), every
   *  line centred on its box (lib/cards/rules-layout.ts RulesLayoutInput
   *  .align). `false` opts a frame OUT. profileOffersRulesAlign is the one
   *  reading: a frame that prints no rules text (`textless`), sets it in a
   *  saga's chapter rows (`chapters`) or in a walker's ability rows
   *  (`loyaltyRows` — the text sits beside its badges) never offers it.
   *  An ADDITION, opt-in per card: no stored card changes, and a card on a
   *  frame without the choice never keeps the key (normalizeAnatomy).
   *  Code-owned: not part of the override schema. */
  rulesAlignSwitch?: false;
  /** The station frame's TIERS (TODO 4.27a; lib/cards/station.ts): the text
   *  box is a top band (rules + the Station reminder) over 0–3 charge-tier
   *  bands, each with its "N+" badge, one of them carrying the card's P/T on
   *  a drawn plate. A frame that declares it sets ALL its rules text through
   *  lib/cards/station-layout.ts (one size for the whole box, the ONE rules
   *  layout's lines per band) — both renderers only draw: bands, badges and
   *  plate are frame pieces under the finishes, as the saga's badges. Such a
   *  frame has no `pt` slot (the plate moves with its tier) and offers no
   *  text alignment. The geometry is STATION's (measured on the prints);
   *  the profile holds only the inks. Code-owned: not in the override schema. */
  tiers?: { textColorHex: string; digitColorHex: string };
  /** The Class and Case frames' text column (TODO 4.5e; lib/cards/class-case
   *  .ts is the text's grammar, lib/cards/class-layout.ts its layout):
   *  `levels` — a Class: print's reminder pinned in a band of its own, then
   *  level 1 and every later level under its drawn level header (its cost
   *  and "Level N"); `solve` — a Case: the Case's own text, then To solve
   *  and Solved, each after a bar. A frame that declares it sets ALL its
   *  rules text through class-layout.ts (one size for every section, the
   *  ONE rules layout's lines) — both renderers only draw: the headers and
   *  bars are frame pieces under the finishes, as the station's bands. Such
   *  a frame has no `pt` slot and offers no text alignment. The geometry is
   *  CLASS_LAYOUT's (measured on the prints); the profile holds the ink.
   *  Code-owned: not in the override schema. */
  classText?: { sections: "levels" | "solve"; textColorHex: string };
  /** The DUNGEON card's map (TODO 4.86; lib/cards/dungeon.ts is the text's
   *  grammar and the map, lib/cards/dungeon-layout.ts its layout): the
   *  whole window is a map of rooms laid out from the rules text — each
   *  room's name (the display face) and effect (the ONE rules layout, one
   *  size for every room) between walls, doorways and ▽ arrows the layout
   *  draws as ONE inline SVG (lib/cards/dungeon-art.ts). A frame that
   *  declares it sets ALL its rules text there — both renderers only draw,
   *  through the station's drawing contract — and with no picture of the
   *  maker's own paints its stone FLOOR in the art slot: the bucket bitmap
   *  `floorPathTemplate` with `{key}` the master's (the tone's,
   *  FrameStyle.dungeonTone). Such a frame has no `pt` slot, prints no type
   *  line and offers no text alignment. Code-owned: not in the override
   *  schema. */
  dungeon?: { textColorHex: string; floorPathTemplate: string };
  /** The LEVELER frame's text box (TODO 4.5e; lib/cards/leveler-layout.ts):
   *  three FIXED bands the master paints — the top band, then two LEVEL
   *  bands, each with its "LEVEL N-M" arrow and a P/T plate (print's rule:
   *  the bands never move with the text, owner decision 3a). The layout sets
   *  each band's text, the two levels' P/Ts on their plates and the arrows'
   *  labels; the top band's P/T is the profile's own `pt` slot (the card's
   *  base power / toughness). The geometry is LEVELER's (lib/cards/
   *  leveler.ts, measured on the prints); the profile holds only the inks.
   *  Code-owned: not in the override schema. */
  levels?: { textColorHex: string; digitColorHex: string };
  /** The MUTATE frame's text box (TODO 4.7's mutate; lib/cards/
   *  mutate-layout.ts): the master's see-through band at the top of the box
   *  holds the card's Mutate line (its first line, lib/cards/mutate.ts), the
   *  box under the band every other line — both at ONE size, print's rule.
   *  The geometry is MUTATE's (lib/cards/mutate.ts, measured on the prints);
   *  the profile holds the ink. Code-owned: not in the override schema. */
  mutate?: { textColorHex: string };
  /** The PROTOTYPE frame's band (TODO 4.7; lib/cards/prototype-layout.ts):
   *  the inset band at the top of the text box the master paints, in the
   *  prototype cost's colour — its text (the Prototype line's word and
   *  reminder), the prototype's cost in a cost box the band's own (a
   *  frames-bucket piece, its length the cost's) and the prototype's P/T on
   *  the band's plate. The box under the band is the profile's plain
   *  `rules` box, holding every other line. The geometry is PROTOTYPE's
   *  (lib/cards/prototype.ts, measured on the prints); the profile holds
   *  only the inks. Code-owned: not in the override schema. */
  prototype?: { textColorHex: string; digitColorHex: string };
  /** The nickname plate (TODO 6.3; lib/cards/nickname.ts): a card with a
   *  nickname prints it in the title bar and its own name on a plate
   *  hanging from the art window's top, as every black-bordered
   *  flavour-name printing does. Declared on the M15-skeleton PROFILES
   *  entries whose window and pinline the plate was measured on (never on
   *  a base another profile spreads); a card without a nickname draws
   *  nothing of it. Code-owned: not in the override schema. */
  nickname?: NicknameSlot;
  /** The INK WASH the frame lays over its own art (TODO 4.36 part B;
   *  lib/cards/ink-wash.ts): the black the Tarkir: Dragonstorm clan
   *  showcase's art fades into, and the ground behind its name — our own
   *  inline SVGs, drawn by both renderers right after the frame, under both
   *  finishes, which mask with them (the station pieces' place). Unset on
   *  every other profile: nothing is drawn. Code-owned: not in the override
   *  schema. */
  inkWash?: InkWashSpec;
  /** The printed collector line's slot (TODO 4.9b) — the two lines in the
   *  bottom border a card switches on (FrameStyle.collector, opt-in per
   *  card: declaring it changes no stored card). When the line is drawn it
   *  REPLACES the footer, and the brand mark moves into its © slot. Set only
   *  on PROFILES entries (COLLECTOR_TEMPLATES), never on a base another
   *  profile spreads; code-owned (the override schema refuses it). */
  collector?: CollectorSlot;
  /** The footer's SECOND line — the © slot of a frame whose prints set a
   *  centred two-line footer (TODO 4.10a: the 1997 frame; era design D2, the
   *  collector line's precedent). PipGlyph prints no Wizards © line, so the
   *  slot carries: on DISPLAY surfaces the pipglyph.com mark — which then
   *  leaves the border (`brandMark` is not read) — and on a paid viewer's
   *  clean download the card's footer text, or nothing. Both renderers and
   *  the print path draw it from lib/cards/copyright-slot.ts. Without it a
   *  centred footer has no place for the custom text (TextSlot.prefix).
   *  A landscape card's slot is TURNED down its left border (layout v77,
   *  split and battle: CopyrightSlot.turn, LANDSCAPE_COPYRIGHT).
   *  Code-owned (the override schema refuses it). */
  copyrightSlot?: CopyrightSlot;
  /** The paintbrush the 2003 prints set before the artist (TODO 4.10b;
   *  lib/cards/footer-brush.ts): its ink box in card percents, drawn by both
   *  renderers in the footer's ink on that master whenever the footer
   *  prints (never beside a collector line). Code-owned (the override
   *  schema refuses it). */
  footerBrush?: {
    rect: Rect;
    /** The brush rides the artist line (TODO 4.15: the futureshifted
     *  footer is RIGHT-aligned, so the brush sits before the name wherever
     *  it starts): only the rect's width and height are read, the brush is
     *  drawn in the footer's own row `gapPct` (of the card's width) before
     *  the line, both renderers. */
    inline?: { gapPct: number };
  };
  /** The printed WHITE BORDER a card switches on (TODO 4.30;
   *  FrameStyle.border "white", opt-in per card: declaring it changes no
   *  stored card): the master's black border on each edge, which the white
   *  covers, and the keyline printed inside it — drawn by both renderers
   *  from lib/cards/white-border.ts. Set only on PROFILES entries, never on
   *  a base another profile spreads; a profile that declares it keeps the
   *  pipglyph.com mark OFF the border (a `copyrightSlot` inside the frame —
   *  tests/unit/cards/white-border.test.ts). Code-owned (the override
   *  schema refuses it). */
  whiteBorder?: WhiteBorderSlot;
  /** The printed GOLD BORDER a card switches on (TODO 4.69; FrameStyle.
   *  border "gold", opt-in per card: declaring it changes no stored card):
   *  the master's black border on each edge with its anti-aliased edge
   *  pixel, which the gold covers — no keyline (the World Championship
   *  decks print none) — drawn by both renderers from
   *  lib/cards/gold-border.ts. Set only on PROFILES entries beside
   *  `whiteBorder` (the same © slot rule holds), never on a base. Code-owned
   *  (the override schema refuses it). */
  goldBorder?: GoldBorderSlot;
  /** The List's stamp a card switches on (TODO 4.76; FrameStyle.listStamp
   *  `true`, opt-in per card: declaring it changes no stored card): the
   *  white planeswalker symbol in the bottom-left corner, on the old frames
   *  over a black tab cut into the frame's corner — drawn by both renderers
   *  from lib/cards/list-stamp.ts. Declared through the lists there
   *  (set after the PROFILES literal), never on a base another profile spreads.
   *  Code-owned (the override schema refuses it). */
  listStamp?: ListStampSlot;
  /** The printed SILVER BORDER a card switches on (TODO 4.78; FrameStyle.
   *  border "silver", opt-in per card): the Un-sets' — on the 1997 and 2003
   *  frames the white border's geometry and keyline in silver (`ring`), on
   *  the 2015 frame the traced shape of lib/cards/silver-border-m15.ts
   *  (`m15`: the bottom border stays black). Drawn by both renderers from
   *  lib/cards/silver-border.ts. Set only on PROFILES entries, never on a
   *  base another profile spreads. Code-owned. */
  silverBorder?: SilverBorderSlot;
  pt?: StatSlot;
  loyalty?: StatSlot;
  defense?: StatSlot;
  /** A transform FRONT body's grey reverse P/T (TODO 5.1a; design 2026-10-02
   *  §2.2): the BACK face's P/T in the tab at the text box's bottom right,
   *  which the master paints — digits only (no plate), end-aligned, drawn by
   *  both renderers from CardPreviewData.dfc.otherFace and only when the
   *  back prints a P/T (`printsPt`); the tab prints empty otherwise (owner
   *  decision Q7). Code-owned; set on a PROFILES entry only. */
  reversePt?: StatSlot;
  /** The colour-indicator dot (TODO 5.1a; design D4, lib/cards/
   *  color-indicator.ts): "coloured" — drawn on every face whose colour
   *  identity names a colour (one disc, two split diagonally, three or more
   *  in wedges), with the type line indented past it, as every coloured
   *  transform back prints (INR #60, MOM #43); none on an artifact or
   *  colourless face. Intrinsic to the body, not a per-card switch (4.6c's
   *  switch for ordinary cards reuses the module). Code-owned. */
  indicator?: "coloured";
  /** The colour-indicator dot's move DOWN from its M15 place, % of the
   *  card's height (TODO 5.5 (b), PR 2): the double-faced saga back's type
   *  bar is m15dfcback's moved onto the saga's type row, and the prints'
   *  dot rides it (MOM #12 / #65 / #169: centred ≈ 1832 px against the ▼
   *  back's 1239). Absent = 0, every other body. Code-owned. */
  indicatorDyPct?: number;
  /** A modal double-faced body's flipside STRIP texts (TODO 5.1b; design
   *  2026-10-02 §2.2, D9): two text slots in the strip CC paints into the
   *  master (its housing-coloured tab at the text box's bottom left) — the
   *  OTHER face's last type word (`word`: Beleren Bold, from the box's left
   *  edge) and its mana cost or, for a land, its mana ability (`line`: the
   *  rules font with inline pips, v36's run, set against the box's right
   *  edge). Both renderers draw them from CardPreviewData.dfc.otherFace
   *  (lib/cards/faces.ts typeWordOf / manaLineOf) and nothing else; white
   *  ink on a front's dark strip, dark on a back's light one. Code-owned;
   *  set on a PROFILES entry only. */
  flipside?: FlipsideSlots;
  /** When set, the mana cost renders absolutely inside THIS rect
   *  (right-aligned, vertically centered) instead of inline at the title
   *  band's right edge — lets the pips move independently of the name.
   *  Front face only; editable via the admin layout editor ("cost"). */
  costRect?: Rect;
  /** The futureshifted cost (TODO 4.15, lib/cards/future-frame.ts): each pip
   *  on its own socket down the art window's left arc — never in the title
   *  band, so the name has the whole band. Both renderers place the pips
   *  through costArcPlacements. Code-owned (the override schema refuses
   *  it). */
  costArc?: CostArcSlot;
  /** The futureshifted type icon (TODO 4.15, lib/cards/future-frame.ts):
   *  the card type's glyph (the Mana font's) in the master's disc at the top
   *  left, chosen from what the card is (typeIconSuffix). Code-owned. */
  typeIcon?: TypeIconSlot;
  /** Mana-cost pip size — the visual DISC DIAMETER as a fraction of card
   *  width (MSE m15 spec: 15px on a 375px card = 0.04), right-aligned in the
   *  title band. Defaults to `title.sizePct`. Both renderers treat this as the
   *  disc size: the preview divides by mana-font's 1.3em disc ratio, the bake
   *  draws the disc at exactly this size. */
  costSizePct?: number;
  /** Vertical nudge of the mana cost, as a fraction of card WIDTH (the unit
   *  of costSizePct; negative = up). Moves the pips without moving the name
   *  (inline or in costRect) and keeps the name's ellipsis against the pips.
   *  Front face only. */
  costDy?: number;
  /** Horizontal nudge of the mana cost, as a fraction of card WIDTH
   *  (positive = right; layout v61, the CC-framed M15 family's 2 px). Moves
   *  the discs only: the name's room is measured against the row where the
   *  band lays it out, so a name never gains or loses room by it. Both
   *  renderers translate the row by it as by costDy. */
  costDx?: number;
  /** When set, the rarity set-symbol renders absolutely inside THIS rect
   *  (right-aligned, vertically centered) instead of inline at the type
   *  band's right edge — lets the symbol move independently of the type
   *  line. Front face only; editable via the layout editor ("set symbol"). */
  symbolRect?: Rect;
  /** How the set symbol sits in `symbolRect`: unset = at its right edge
   *  (every profile before TODO 5.8), "center" = centred in it — the Ixalan
   *  parchment land back prints its set symbol centred under the name. Both
   *  renderers read it. Code-owned: not part of the override schema. */
  symbolAlign?: "center";
  /** The frame prints NO set symbol (TODO 4.36: the source-material
   *  prints set the type line alone on the art): neither renderer draws
   *  one, inline or in a `symbolRect`, and the measured type line has the
   *  whole band (fitTypeLineBand with no symbol). Unset = the symbol as
   *  ever. Code-owned: not part of the override schema. */
  noSetSymbol?: true;
  /** Set-symbol BOX (fraction of card width), right-aligned in the type band
   *  or the symbolRect (layout v32, TODO 4.20; lib/cards/set-symbol-size.ts):
   *  an uploaded icon and the default mark draw contained in a square of
   *  this side, and a Keyrune glyph is fitted to it by its ink — font =
   *  min(box × KEYRUNE_EM_PER_BOX, box ÷ ink height, 0.12 W ÷ ink width).
   *  Unset, the box is `type.sizePct × 1.1` and a Keyrune glyph's font size
   *  equals it (every frame outside the M15-era family, unchanged). */
  symbolSizePct?: number;
  /** How a Keyrune glyph fills the set-symbol box (layout v32, TODO 4.20):
   *  "ink" draws it at the size its set PRINTS at when the set was measured
   *  (lib/cards/set-symbol-prints.ts, layout v36, TODO 4.46), else fits it
   *  to the box by its ink (lib/cards/set-symbol-size.ts); "ink-box" is the
   *  box fit alone (the full-art basics, whose glyph size 4.39 print-checked
   *  in their own pill); "ink-height" fills the box's height with the
   *  glyph's ink whatever its shape (the split card's thin type bar, TODO
   *  4.21b: its prints set every symbol 47–50 px tall); unset, its font size
   *  IS the box, as before v32. "ink" is set on the M15-era family only
   *  (lib/cards/m15-family.ts), "ink-height" on split alone. Code-owned: not
   *  part of the override schema, so an override's symbolSizePct resizes the
   *  box but never switches a frame outside the family to the ink fit. */
  setSymbolFit?: "ink" | "ink-box" | "ink-height";
  /** When true, never render the mana cost (tokens/emblems have none, and the
   *  frame's title bar has no cost area). */
  hideCost?: boolean;
  /** Card aspect. "portrait" (default) is the 5:7 every normal frame uses;
   *  "landscape" is the 7:5 rotated card used by Battle frames — it flips the
   *  preview container's aspect ratio and the bake's render dimensions. All
   *  rect/sizePct values are then relative to the landscape card. */
  orientation?: "portrait" | "landscape";
  /** Planeswalker ability rows. When set and the card is a planeswalker, the
   *  rules box renders as per-ability rows — a loyalty-cost badge rail on the
   *  left (+1 / -3 / 0) with alternating translucent row shading, exactly like
   *  printed M15 planeswalkers — instead of the plain text body. Lines without
   *  a leading loyalty cost (static abilities) render unbadged. */
  loyaltyRows?: {
    /** The walker text's ceiling (layout v33): the ability rows, and a
     *  walker drawn in the plain box, never set above this (nor above the
     *  rules slot's own size — lib/cards/rules-box.ts walkerSizePct). The
     *  rules slot's size is then what any OTHER card on the frame gets. */
    maxSizePct?: number;
    badgeTextHex: string;
    /** The face the loyalty-cost badges' numerals are set in (TODO 4.8.0;
     *  lib/cards/type-faces.ts faceOf "badge"). Unset = "display". */
    badgeFont?: SlotFace;
    /** Alternating row backdrops (odd/even), translucent over the art. */
    stripeAHex: string;
    stripeBHex: string;
    /** Where the ability rows END, card % from the top, when that is above
     *  the rules slot's own bottom (TODO 5.13a, owner Q6): the modal walker
     *  bodies' rows stop at the flipside strip's top, as every print's do
     *  (5.13c: MDFC_WALKER_ROWS_BOTTOM_PCT). Unset = the rules slot's bottom
     *  — every other walker frame. Read through loyaltyRowsRect
     *  (lib/cards/loyalty-rows.ts) by the layout, both renderers' row boxes
     *  and the crowding note; the rows' foot (loyaltyRowsFootRect) fills the
     *  slot below it. */
    rowsBottomPct?: number;
    /** Where the STRIPES start, card % from the left, when the window opens
     *  right of the rules slot's left (TODO 5.13c, the modal walker bodies:
     *  the window's inner edge at 180 px — MDFC_WALKER_STRIPE_LEFT_PCT — so
     *  no stripe tints the red rim, and the box's left corners are square on
     *  the window's outline). Only the stripes (and the foot) move: the
     *  layout, the text and the badges stay where the slot puts them. Unset
     *  = the slot's left, every other walker frame (m15pw's stripes start at
     *  127.5 px, over its rim — left as printed by it). Read through
     *  loyaltyStripeRect (lib/cards/loyalty-rows.ts). */
    stripeLeftPct?: number;
    /** The body's own loyalty-cost badges (TODO 4.5b b3): the three shapes'
     *  art, the M15 set's geometry (LOYALTY_BADGE_ART). Unset = MSE's M15
     *  set, every walker's but the MH2 sketch walker's (its print's white
     *  badges, TODO 4.67 follow-up). Read through loyaltyBadgeAssetFor by
     *  both renderers and the bake's preload. Code-owned. */
    badgeSet?: LoyaltyBadgeSet;
    /** Where the body's badge set prints its numerals (TODO 4.5b b3): each
     *  shape's digits centred this many HD px from their row's centre.
     *  Unset = the M15 set's place, on its face (lib/cards/loyalty-rows.ts
     *  LOYALTY_BADGE_PRINT: faceDyPx + numeralDyPx — −11 / +5 / −1 for
     *  "+" / "−" / "0"). The Tarkir ghostfire walker's prints set every
     *  shape's digits ~3 px above the colon (TDM #399 / #401), its smaller
     *  badges centred there too. Read by loyaltyBadgesDrawing (both
     *  renderers). Code-owned. */
    badgeNumeralDyPx?: Readonly<Record<"up" | "down" | "zero", number>>;
  };
  /** Saga chapter rail (TODO 4.21c = 3.7). When set, the card's rules text is
   *  parsed into a reminder block and chapters (parseChapters in
   *  lib/cards/card-display) and drawn as the printed rail — REPLACING the
   *  normal rules box: the reminder (the intro) in its own block, then one
   *  row per chapter, each sized by its text and never shorter than its
   *  stack of chapter badges, a divider at each row's top. The geometry is
   *  the frame's (card percents, HD px in the comments); the layout that
   *  turns it into rows, lines, badges and dividers for both renderers is
   *  lib/cards/saga-rail.ts sagaRail(). The Saga's art is a separate
   *  right-column artSlot. */
  chapters?: {
    /** The chapter TEXT column, from the rail's top — where the rows start
     *  on a saga with no reminder block — to its foot. */
    rect: Rect;
    /** Chapter-text ceiling, as a fraction of card width: the top of the
     *  rules ladder the rows share. */
    sizePct: number;
    /** The chapter text's line pitch (× the size); RULES_TEXT's when unset. */
    lineHeight?: number;
    textColorHex: string;
    /** The reminder block above chapter I: its box (a long reminder steps
     *  down the ladder inside it; only one the box can't hold at the
     *  ladder's floor outgrows it — saga-rail.ts), its ceiling and its line
     *  pitch. `keepOuts` (card percents) are the parts of that box the frame
     *  paints: no line's ink may enter them, judged glyph by glyph like a
     *  stat badge's (RulesLayoutInput.keepOuts). */
    intro: { rect: Rect; sizePct: number; lineHeight?: number; keepOuts?: readonly Rect[] };
    /** Where the rows start UNDER a reminder block (card %H): the first
     *  divider. Without one they start at `rect`'s top. */
    rowsTopPct: number;
    /** The chapter badge — a bitmap both renderers draw (a frames-bucket
     *  object; frameAssetPathsFor preloads it): its left edge and size, the
     *  centre-to-centre pitch of a stack (roomy while the rows have room,
     *  down to the tight one before the text steps down), and its numeral. */
    badge: {
      assetPath: string;
      leftPct: number;
      widthPct: number;
      heightPct: number;
      /** Stack pitch, card %H: [tight, roomy]. */
      pitchPct: { min: number; max: number };
      /** The numeral's size (fraction of card width) and ink. */
      numeralSizePct: number;
      numeralColorHex: string;
      /** The face the chapter numerals are set in (TODO 4.8.0;
       *  lib/cards/type-faces.ts faceOf "numeral"). Unset = "body", the
       *  prints' MPlantin (the numeral's vertical centring is the bitmap
       *  badge's own, lib/cards/saga-rail.ts). */
      numeralFont?: SlotFace;
    };
    /** The row divider — the pack's bitmap, drawn centred on each row's top
     *  edge (a first row at the rail's own top has none). */
    divider: { assetPath: string; leftPct: number; widthPct: number; heightPct: number };
    /** The SAGA CREATURE's second box (TODO 4.5d, FIN's "Summon:" cards):
     *  the frame's plain rules box (`rules`, under the raised type bar) is
     *  drawn beside the rail, holding the creature's own abilities — the
     *  lines after the last chapter (lib/cards/saga-creature.ts) — and the
     *  card's flavour, clear of the drawn P/T plate. Unset: the rail replaces
     *  the rules box, as on every other saga. */
    creatureBox?: true;
  };
  /** Adventure (Eldraine) sub-panel. When set, the frame is a creature whose
   *  lower text area is an open storybook: this LEFT page holds an "adventure"
   *  spell — a second name / type / cost / rules block sourced from the card's
   *  BACK-FACE content — while the creature's own `rules` box is the RIGHT page.
   *  Both show at once (the renderers suppress the DFC flip for adventure
   *  frames). The adventure name + type sit on the panel's colored bars, so
   *  they're light ink; the adventure rules sit on the cream page, so dark. */
  adventure?: {
    title: TextSlot;
    type: TextSlot;
    rules: TextSlot;
    /** Adventure mana-cost size (fraction of card width). Defaults to the
     *  adventure title's sizePct. */
    costSizePct?: number;
    /** The name drawn while the part has none (code-owned; "Adventure" when
     *  absent — the Prepare page says "Spell"). */
    placeholderName?: string;
    /** The editor's hint on an empty page (never baked; the adventure's
     *  when absent). */
    rulesHint?: string;
  };
  /** A second face/half drawn from the card's BACK-FACE content, optionally
   *  ROTATED — the multi-panel frames where two cards share one piece of
   *  cardboard. Each slot is positioned in normal card coordinates and then
   *  rotated `rotation`° in place (matching MSE's per-element `angle`):
   *    • Flip (180°): the upside-down bottom creature; shares the front art.
   *    • Aftermath (90°): the sideways bottom spell.
   *    • Split (0°, landscape): the right half; brings its own `artSlot`.
   *    • Room (0°, landscape, TODO 4.27): the right door — its name, cost
   *      and box; its type line the front's (`sharedType`: one type line
   *      for both doors) and no art of its own (one picture across both).
   *  Both renderers draw it inline (the DFC flip is suppressed). */
  secondFace?: {
    rotation: 0 | 90 | 180 | 270;
    title: TextSlot;
    type: TextSlot;
    /** The card prints ONE type line for both parts (the Room's shared bar,
     *  TODO 4.27): the face's `type` is the front's own slot, and neither
     *  renderer draws the part's type words. Code-owned. */
    sharedType?: true;
    rules: TextSlot;
    /** Mana-cost size (fraction of card width); when set, the title band
     *  renders name + cost (split/aftermath). Omit for flip (no second cost). */
    costSizePct?: number;
    /** P/T for a creature second face (flip). */
    pt?: StatSlot;
    /** A second art window (split); omit when the face shares the front art. */
    artSlot?: Rect;
    /** The name bar (name + cost, shrinking as one) and the type line fit
     *  their bars on one line, measured in Beleren's widths
     *  (secondFaceLineSizes), instead of ellipsizing at the profile's sizes
     *  — aftermath's sideways bars are short. Code-owned. */
    fitLines?: boolean;
  };
  /** A box of the FRAME's own words (TODO 4.27, the Room): the reminder
   *  every Room prints once in the translucent band under its shared type
   *  bar — the same words on all 51 plain printings, while Scryfall's
   *  Oracle text repeats them under each door (the import drops them
   *  there: lib/cards/room.ts). Both renderers set `text` through the ONE
   *  rules layout (lib/cards/rules-box.ts reminderBandLayout), every line
   *  centred on the box, and draw it like any rules box. Code-owned. */
  reminderBand?: ReminderBandSlot;
  /** The FUSE bar (TODO 4.7's fuse): the full-width bar under a fuse split
   *  card's halves, where print sets the card's Fuse line ONCE — "Fuse (You
   *  may cast one or both halves of this card from your hand.)" — while
   *  Oracle's text repeats it at the end of each half. Its words are the
   *  CARD's, read at render time (lib/cards/fuse.ts fuseBarText: the first
   *  half's Fuse line, else the second's), and both halves' boxes leave
   *  their Fuse lines out (withFuseBar) — the stored text is never changed.
   *  Both renderers set it through the ONE rules layout (lib/cards/
   *  rules-box.ts fuseBarLayout), centred, and draw it like any rules box.
   *  Code-owned. */
  fuseBar?: FuseBarSlot;
  /** Where the pipglyph.com brand mark sits, for frames whose bottom black
   *  border is thinner than M15's — the default straddles their coloured
   *  frame edge (the Alpha, 1997, 2003, battle and split frames have since
   *  moved the mark into their © slot, `copyrightSlot`, and this is not
   *  read there). Values centre the mark's ink in the frame's own border.
   *  On a bar-less edge-to-edge
   *  treatment the mark lands on the art: set `pill` (BRAND_MARK_ON_ART).
   *  Omit for the default (BRAND_MARK_PLACEMENT). Code-owned: not part of the
   *  override schema. */
  brandMark?: BrandMarkPlacement;
  /** The artist line prints straight on the art (a bar-less edge-to-edge
   *  treatment, TODO 3.23 / 3.8): the footer draws its own `shadowCss` —
   *  ON_ART_OUTLINE when it declares none — in both renderers (footerInk).
   *  Without it a footer's `shadowCss` is not drawn (FULLARTLAND declares
   *  one that has never printed). Code-owned, opt-in. */
  footerOnArt?: boolean;
  /** A keyline around a preset Keyrune set symbol — a zero-blur multi-layer
   *  text shadow, SET_SYMBOL_KEYLINE (white) — for a profile whose type bar
   *  is dark (4.32's borderless bars). Keyrune glyphs print in flat rarity
   *  ink with no outline (RARITY_INK; common #0f0f12), so on a dark bar a
   *  common all but disappears; prints outline the symbol in white. The
   *  preview draws it as a CSS text-shadow, the bake as offset copies under
   *  the glyph (textShadowCopies: librsvg keeps only one layer of a
   *  multi-layer shadow, TODO 3.25). An uploaded icon (the owner's art) and
   *  the default PipGlyph mark (its own keyline) are drawn as before.
   *  Code-owned, opt-in: a profile without it bakes as before. Read through
   *  setSymbolKeylineOf, which lays `setSymbolKeylineByRarity` over it. */
  setSymbolKeyline?: string;
  /** The keyline a rarity wears INSTEAD of `setSymbolKeyline` (TODO 4.27,
   *  "Room follow-ups" (d), layout v85): the Room's dark type bar outlines a
   *  common's black symbol in white, and an uncommon's, a rare's and a
   *  mythic's light ink in BLACK (DSK #34 / #43 / #91 / #147 / #181 / #235,
   *  #3 / #44 / #118 / #227 / #230, #4 / #67 / #100 / #129 / #205 and the
   *  borderless #334–343) — the same 0.05 em ring, so the symbol's size and
   *  room are `setSymbolKeyline`'s (lib/cards/set-symbol-size.ts). Only
   *  beside a `setSymbolKeyline`. Both renderers read it through
   *  setSymbolKeylineOf. Code-owned, opt-in: unset, every rarity wears
   *  `setSymbolKeyline` (every other profile). */
  setSymbolKeylineByRarity?: Readonly<Partial<Record<Rarity, string>>>;
  /** A BASIC land's mana symbol in its own slot (TODO 3.24) instead of the
   *  automatic big watermark in the rules box — see BasicSymbolSlot.
   *  Profiles without it (m15land, modernland, alphaland …) are unchanged.
   *  Code-owned, opt-in. */
  basicSymbol?: BasicSymbolSlot;
  /** The frame prints no text box (TODO 3.24; real textless printings: SCH
   *  #3, P07 #1, PF19 #1): both renderers hide the type line, the rules and
   *  flavour text (and the rules box's backdrop, watermark, planeswalker rows
   *  and saga rail), and the set symbol unless `symbolRect` places it; they
   *  keep the title, cost, P/T, loyalty, footer, brand mark and basic-land
   *  symbol; the rules fit estimate is skipped. The card keeps its text (the
   *  Text step says so) and prints it on any other frame. Code-owned, opt-in. */
  textless?: boolean;
  /** A `textless` frame that still prints its TYPE LINE (and the set symbol
   *  beside it): the full-art token's textless height has no box but a type
   *  pill (TODO 4.48, TFDN #6 "Token Creature — Soldier"). Both renderers
   *  draw the type band as on any frame; the rules, flavour, watermark and
   *  their box stay hidden. Code-owned, opt-in; meaningless without
   *  `textless`. */
  textlessTypeLine?: boolean;
  /** The creator's frame tile (FrameThumb) draws its sample art in this
   *  profile's art slot under the master, as it does for every art-first
   *  frame (artFillsCard) — TODO 4.45, owner decision 2026-09-27. For a tall
   *  window whose master is see-through there, so the bare master read as a
   *  near-black tile on the tile's dark ground, although the art does not
   *  fill the card: Ghostfire, the ZNR hedron (`fullart`), both M15
   *  textless frames and Nyx (Anime, the owner's sixth, is art-first since
   *  its full bleed, TODO 4.11 / 4.35 layout v70). A hand-picked list, not a rule — M15
   *  planeswalker, the tokens and Expedition Land sit between these on both
   *  window size and tile brightness and keep their tiles. Picker-only:
   *  FrameThumb is its one reader; no card, preview, bake or finish reads
   *  it, so it never needs a layout bump. Code-owned, opt-in, and set on the
   *  PROFILES entry itself, never on a base another profile spreads (FULLART
   *  → M15TEXTLESS → M15TEXTLESSLAND), so no new profile inherits it. */
  pickerSampleArt?: boolean;
};

/** Where a basic land's symbol prints — FrameProfile.basicSymbol (TODO
 *  3.24). When a profile sets it, a BASIC land (basicLandManaKey ≠ null)
 *  draws its symbol here and the rules-box watermark is skipped; nothing is
 *  drawn centred on the art. An explicit watermark swaps into the slot: a
 *  mana watermark swaps the symbol, a preset or custom image is contained in
 *  it. Every other card on the profile keeps the rules-box watermark.
 *    • "disc"  — a filled disc in `rect` (under the frame, so a see-through
 *                socket's painted ring overlaps its edge — today's MSE
 *                fullartland master) with the symbol on it.
 *    • "glyph" — the symbol alone, above the frame: the frame paints its own
 *                disc or medallion (Card Conjurer's Fullart Basics 2022 disc
 *                at 4.13/83.43/11.2×8.0 %, the ZEN medallion).
 *    • "none"  — nothing: the frame master prints the symbol itself. */
export type BasicSymbolSlot = {
  rect: Rect;
  style: "disc" | "glyph" | "none";
  /** The symbol image per mana key, `{symbol}` → w/u/b/r/g/c (Card
   *  Conjurer's `textless/2022/s{w,u,b,r,g,c}.png`), contained in `rect`
   *  instead of the Mana-font glyph. A public/frames or frames-bucket path:
   *  frameAssetPathsFor lists it, so the bake preloads it on Vercel. */
  assetPathTemplate?: string;
};

/** Card Conjurer's Fullart Basics (2022) symbol box (`packTextlessBasics2022
 *  .js`: 62/1752 px, 168 × 168 on 1500 × 2100): the frame paints the disc,
 *  the symbol goes on top. For 4.39's `m15fullartland` / re-sourced
 *  `fullartland`; add `assetPathTemplate` once the `s?.png` symbols are
 *  published (frames bucket only — Card Conjurer art never enters git). */
export const BASIC_SYMBOL_CC_2022: BasicSymbolSlot = {
  rect: { topPct: 83.43, leftPct: 4.13, widthPct: 11.2, heightPct: 8.0 },
  style: "glyph",
};

/** Today's `fullartland` master (MSE `magic-m15-full-art-basic-land-symbol`)
 *  has a see-through socket at the left end of its type bar: clear from
 *  54–251 px × 1743–1929 px on 1500 × 2100, inside a dark painted ring. The
 *  disc runs 2 px under the ring all round. */
export const BASIC_SYMBOL_MSE_SOCKET: BasicSymbolSlot = {
  rect: { topPct: 82.62, leftPct: 3.47, widthPct: 13.47, heightPct: 9.62 },
  style: "disc",
};

/** Card Conjurer's Zendikar basic (`packZendikarBasic-1.js`): the medallion
 *  between the two halves of the type line (4.40). */
export const BASIC_SYMBOL_ZEN_MEDALLION: BasicSymbolSlot = {
  rect: { topPct: 78.67, leftPct: 42, widthPct: 16, heightPct: 11.43 },
  style: "glyph",
};

/** …and its type line: "Basic Land" left of the medallion, the subtype
 *  centred right of it (CC's `type` and `typeright` boxes, y 81.96 %). */
export const TYPE_SPLIT_ZEN: TypeLineSplit = {
  leftRect: { topPct: 81.96, leftPct: 8.54, widthPct: 33.47, heightPct: 5.43 },
  rightRect: { topPct: 81.96, leftPct: 58, widthPct: 28, heightPct: 5.43 },
};

/** The brand mark's box offsets from the card's right and bottom edges, as %
 *  of the card's width and height (the same CSS `right` / `bottom` both
 *  renderers set). `pill` backs the mark with a dark rounded pill
 *  (BRAND_MARK_PILL) for a mark that sits on the art; the offsets then place
 *  the pill's box. */
export type BrandMarkPlacement = { rightPct: number; bottomPct: number; pill?: boolean };

/**
 * The collector line's geometry (TODO 4.9b): where lib/cards/collector-
 * layout.ts sets its runs. Horizontal values are % of the card's width,
 * baselines % of its height, sizes fractions of the width (as every font
 * size is). The one slot is M15's (M15_COLLECTOR), measured on the prints.
 */
export type CollectorSlot = {
  /** The pen x of both lines. */
  leftPct: number;
  /** The © slot's right edge (the brand mark's, a clean download's footer
   *  text's). */
  rightPct: number;
  /** Line 1's baseline (the number line). */
  line1BaselinePct: number;
  /** Line 2's baseline (set • language, the brush, the artist). */
  line2BaselinePct: number;
  /** The brush's pen x — and the 2015 style's rarity-letter column. */
  brushLeftPct: number;
  /** The collector face's size (the number, the set and language codes). */
  sizePct: number;
  /** The artist's size (the display face's synthesized small caps). */
  artistSizePct: number;
  /** The © slot's text size (a clean download's footer text, body face). */
  markTextSizePct: number;
  /** The © slot's line where the FRAME's own art carries a stat shield in
   *  line 1's corner, whatever the card draws there: always 2. Unset, the
   *  slot is on line 2 only when the renderer draws a stat plate (a P/T, the
   *  loyalty shield, the defense badge) and on line 1 without one. */
  markLine?: 2;
  /** The line is TURNED a quarter turn clockwise with a landscape card that
   *  is the portrait card turned (TODO 4.27: the Room, ROOM_COLLECTOR) —
   *  down its LEFT border, as the turned © slot (CopyrightSlot.turn). Every
   *  value above is then the UNTURNED (portrait) card's — x of its width,
   *  baselines of its height, sizes fractions of its width — and both
   *  renderers set the line in that box (copyrightSlotBox's) and turn it in
   *  place (lib/cards/collector-layout.ts). */
  turn?: 90;
};

/** A two-line footer's second line (FrameProfile.copyrightSlot): centred
 *  under a centred artist line (the 1997 frame) or set from its left end
 *  under the artist's brush (`startPct`, the 2003 frame). */
export type CopyrightSlot = {
  /** The line's centre, % of the card's width (unused with `startPct`). */
  centerPct: number;
  /** The line's LEFT end, % of the card's width (TODO 4.10b: the 2003
   *  prints start their © line under the brush): the mark's star and a
   *  clean download's footer text start here, and `centerPct` is not read. */
  startPct?: number;
  /** The line's RIGHT end, % of the card's width (TODO 4.10c: the 1993
   *  frame's slot is the black border under the frame, where the mark has
   *  always sat at the right): the mark and a clean download's footer text
   *  END here, and neither `centerPct` nor `startPct` is read. */
  endPct?: number;
  /** Its baseline, % of the card's height. */
  baselinePct: number;
  /** The size of a clean download's footer text, a fraction of the card's
   *  width — and the em the brand mark is scaled to (its text; the star and
   *  the gap in proportion). */
  sizePct: number;
  /** The face the footer text is set in ("body" when unset). The mark is
   *  always the brand's. */
  font?: SlotFace;
  /** The line's PRINTED ink: the footer text's colour, and — where it is
   *  dark (`markInk: "line"` on that master) — the mark's. */
  colorHex: string;
  inkByColorKey?: InkByColorKey;
  /** The masters on which the mark takes the line's ink as ONE flat colour
   *  with no shadow (the brand's single-ink treatment): where the print's
   *  second line is dark and the white mark would not read (the 1997 white
   *  frame). On every other master the mark is its standard white with its
   *  own soft shadow. */
  darkMarkKeys?: readonly FrameMasterKey[];
  /** The widest the footer text is drawn, a fraction of the card's width:
   *  a longer one is cut with ONE "…". */
  maxWidthPct: number;
  /** The line is printed TURNED a quarter turn clockwise (layout v77: split
   *  and battle — LANDSCAPE_COPYRIGHT): a landscape card's legal line runs
   *  down its LEFT border, the portrait card's bottom border turned with the
   *  card, in the column of the collector line's first line (MH2 #123, MOM
   *  #149), as the artist line beside it does (FrameProfile.footerTurn).
   *  The slot's POSITIONS (`centerPct` / `startPct` / `endPct`,
   *  `baselinePct`) are then the UNTURNED card's — the portrait card the
   *  landscape one is a quarter turn of: % of its width (the landscape
   *  card's height) and of its height (the landscape card's width) — and
   *  both renderers draw the line in the whole card's unturned box
   *  (lib/cards/copyright-slot.ts copyrightSlotBox), turned in place. Sizes
   *  (`sizePct`, `markSizePct`, `maxWidthPct`) stay fractions of the CARD's
   *  width. */
  turn?: 90;
  /** The brand mark's em, a fraction of the card's width, where it is not
   *  `sizePct` (the turned slot: the mark at its normal size — the border
   *  mark's 0.026 of a portrait card's width, short-side scaled — while a
   *  clean download's footer text takes the collector line's © size).
   *  Unset: the mark is scaled to `sizePct`, the printed line's em. */
  markSizePct?: number;
  /** A slot that sits ON the border (the 1993 frame's, `endPct`): the ONE
   *  flat ink its mark and a clean download's footer text take on a WHITE
   *  border (TODO 4.30b — the brand's single-ink treatment: the light mark
   *  and the strip's silver would not read on the white), whatever the
   *  master. Unset: the slot's ink is the master's, border or none — every
   *  slot inside the frame (lib/cards/copyright-slot.ts). */
  whiteBorderInkHex?: string;
};

/** Default placement: inside the M15 black border (≈73 px of black above the
 *  ink on a 1500×2100 card, 34 px below). */
export const BRAND_MARK_PLACEMENT: BrandMarkPlacement = { rightPct: 3.5, bottomPct: 1.8 };

/** The dark pill behind a brand mark on the art (TODO 3.23). Padding is a
 *  fraction of the card's width at portrait scale (brandMarkLayout's `scale`
 *  applies), so the preview (cqw) and the bake (px) draw the same pill. The
 *  watermark policy keeps the mark on every display surface; on bright art
 *  the plain 82 % white mark with its 1 px shadow all but vanishes. */
export const BRAND_MARK_PILL = {
  padXPct: 0.009,
  padYPct: 0.0035,
  /** Corner radius = this many em of the mark's font + the vertical padding:
   *  half the pill's height (the display face's line box is ≈1.2 em), so the
   *  ends are round in both renderers without relying on radius clamping. */
  radiusEm: 0.6,
  fill: "rgba(12,12,16,0.62)",
} as const;

/** Placement for a bar-less edge-to-edge treatment whose bottom-right corner
 *  is art (fullartland, 4.36 text-on-art, 4.37 tokens): the pill, inside the
 *  printed safe margin. Opt in with `brandMark: BRAND_MARK_ON_ART`. */
export const BRAND_MARK_ON_ART: BrandMarkPlacement = { rightPct: 3.5, bottomPct: 1.6, pill: true };

/** Brand-mark placement + size scale for a profile. The mark is sized off
 *  the card's SHORT side — 2.6% of a portrait card's width — so a landscape
 *  card (battle, split) prints it at the same physical size instead of 1.4×
 *  larger. Both renderers read this, so preview and bake can't drift. */
export function brandMarkLayout(
  profile: FrameProfile,
): BrandMarkPlacement & { scale: number } {
  return {
    ...(profile.brandMark ?? BRAND_MARK_PLACEMENT),
    scale: profile.orientation === "landscape" ? 5 / 7 : 1,
  };
}

/** True when the art window reaches a card edge (TODO 3.23) — an
 *  edge-to-edge treatment (borderless, full-art without a border). The same
 *  test 7.7's edge contract makes of an `art` edge. The etched finish masks
 *  by the frame's luminance, so on a mostly see-through frame it all but
 *  vanishes: the creator hides it on these frames until the etched frame
 *  treatment (4.28).
 *
 *  An edge-to-edge treatment's window reaches the card's TOP or BOTTOM
 *  edge. The extended-art frame's (TODO 4.7, layout v58) reaches only the
 *  SIDE edges, between its title bar and type bar, and is not one: its bars,
 *  box and border are opaque (the etched mask keeps them), and Scryfall's
 *  art_crop of an extended-art printing is the window's whole width (WOE
 *  #325: 745 × 460), so its import keeps the frame and never lands on a
 *  bordered twin. (7.7's edge contract states every edge itself.)
 *
 *  …and its window is TALLER than it is wide: the whole card or nearly
 *  (borderless 1500 × 1937, a full-art basic the card). The Avatar
 *  elemental showcase's art runs out of the top edge (TODO 4.11, layout
 *  v69: TLA #317, #343) in a window wider than tall (1500 × 1168) under
 *  opaque bars, box and footer — Scryfall's art_crop of its printings is
 *  the classic 626 × 457 (TLA #338), which fills that window with 6 % of its
 *  width trimmed, and the etched mask keeps the frame: not one either.
 *
 *  A LANDSCAPE card is a portrait card turned a quarter (split, battle, the
 *  Room): the portrait card's top and bottom are its SIDES, so its art
 *  reaches the edge on the left or the right, in a window WIDER than it is
 *  tall. The borderless Room (TODO 4.27, Room PR 2b: 1947.5 × 1500, from the
 *  left border's black strip to the right edge) is the first; split, fuse,
 *  battle and the plain Room reach no side. */
export function artReachesCardEdge(profile: Pick<FrameProfile, "artSlot" | "orientation">): boolean {
  const a = profile.artSlot;
  if (profile.orientation === "landscape") {
    if (!(a.leftPct <= 0 || a.leftPct + a.widthPct >= 100 - 1e-9)) return false;
    return a.widthPct * 2100 > a.heightPct * 1500;
  }
  if (!(a.topPct <= 0 || a.topPct + a.heightPct >= 100)) return false;
  return a.heightPct * 2100 > a.widthPct * 1500;
}

/** A full-art basic's window spans at least this much of the card on both
 *  axes: all of it inside the ring (m15fullartland: 92.14 × 89.29 %). */
const FULL_ART_WINDOW_MIN_PCT = 85;

/** True when the art is (nearly) the whole card, so the frame master is
 *  see-through almost everywhere and a thumbnail of the bare master reads as
 *  a black tile (TODO 4.45): an edge-to-edge treatment (artReachesCardEdge —
 *  the borderless M15 skins, the borderless full-art basic) or a full-art
 *  basic inside its ring (a basic land's symbol slot, `basicSymbol`, on a
 *  window of FULL_ART_WINDOW_MIN_PCT or more each way — m15fullartland).
 *  The creator's frame tiles draw a sample art under these masters
 *  (FrameThumb); cards, previews and bakes never read it. Five other
 *  tall-window frames whose tiles read as near-black (Ghostfire, the ZNR
 *  hedron, the two textless frames, Nyx) are not art-first: their tiles opt
 *  in by name (FrameProfile.pickerSampleArt, owner 2026-09-27; Anime, the
 *  sixth, is art-first since its full bleed, TODO 4.11 / 4.35 layout v70). */
export function artFillsCard(profile: Pick<FrameProfile, "artSlot" | "basicSymbol" | "orientation">): boolean {
  if (artReachesCardEdge(profile)) return true;
  const a = profile.artSlot;
  return (
    profile.basicSymbol !== undefined &&
    a.widthPct >= FULL_ART_WINDOW_MIN_PCT &&
    a.heightPct >= FULL_ART_WINDOW_MIN_PCT
  );
}

/** Resolve a per-color asset path from a template like "/frames/m15/pt/{color}.png". */
export function resolveColorAsset(pathTemplate: string, colorKey: string): string {
  return pathTemplate.replace("{color}", colorKey);
}

// ---------------------------------------------------------------------------
// Shared ink colors. Painted MSE plates are warm cream/tan, so card text is
// near-black; values that sit directly on the frame (footer on a dark border,
// loyalty on a drawn badge) flip to a warm white.
// ---------------------------------------------------------------------------
// Printed-MTG loyalty badges — the real MSE mainframe-planeswalker shield
// assets (public/frames/m15pw/loyalty*.png, silver rim + black fill), shared
// by the live preview and the Satori bake so both draw identical icons.
// +N = peaked top, -N = pointed bottom, 0/static = flat hexagon.
const LOYALTY_BADGE_ASSETS = {
  up: "/frames/m15pw/loyaltyup.png",
  down: "/frames/m15pw/loyaltydown.png",
  zero: "/frames/m15pw/loyaltynaught.png",
} as const;

/** A body's own loyalty-cost badges, by shape (FrameProfile.loyaltyRows
 *  .badgeSet): art drawn on the M15 badges' geometry. */
export type LoyaltyBadgeSet = Readonly<Record<keyof typeof LOYALTY_BADGE_ASSETS, string>>;

export function loyaltyBadgeShapeFor(
  cost: string,
): keyof typeof LOYALTY_BADGE_ASSETS {
  if (cost.startsWith("+")) return "up";
  if (cost.startsWith("-") || cost.startsWith("\u2212")) return "down";
  return "zero";
}

/** The badge PNG for a loyalty cost ("+1" → the peaked-top shield) — the
 *  body's own set where its profile names one (loyaltyRows.badgeSet), else
 *  the M15 set. */
export function loyaltyBadgeAssetFor(cost: string, set?: LoyaltyBadgeSet | null): string {
  return (set ?? LOYALTY_BADGE_ASSETS)[loyaltyBadgeShapeFor(cost)];
}

const INK_DARK = "#17120c";
const INK_DARK_SOFT = "#2a2118";
const INK_LIGHT = "#f4eee2";

/**
 * A shadow or outline length as a fraction of the CARD'S WIDTH (layout v74,
 * TODO 3.5): `px` px of a 750 px wide card, written in `cqw` — the preview's
 * card is a size container, so the browser draws it at every editor width
 * as the same share of the card; the bake materialises it in px at its own
 * width (bakeShadowCss, textShadowCopies): 1 px at 750, 2 px at HD. Until
 * v74 these were CSS px — the same px at every size, so the HD bake drew
 * them at HALF the preview's share of the card (the parity harness's HD
 * preview, 750 CSS px at 2×, drew them twice the bake's) and a 250 px tile
 * three times it.
 */
export function cardPx(px: number): string {
  return `${Number(((px * 100) / 750).toFixed(5))}cqw`;
}

const CQW_LENGTH = /(-?(?:\d+\.?\d*|\.\d+))cqw/g;

/** A CSS shadow with its card-width lengths (cardPx) in px at a card
 *  `cardWidthPx` wide — what the bake hands Satori (which knows no `cqw`),
 *  to the thousandth of a px (`0.13333cqw` is 1 px at 750, 2 at 1500). Any
 *  other length is left as it is. */
export function bakeShadowCss(shadowCss: string, cardWidthPx: number): string {
  return shadowCss.replace(CQW_LENGTH, (_, v: string) => `${Math.round(((Number(v) * cardWidthPx) / 100) * 1000) / 1000}px`);
}

const OUTLINE_SHADOW = [
  `${cardPx(1)} ${cardPx(1)} 0 #000`,
  `-${cardPx(1)} ${cardPx(1)} 0 #000`,
  `${cardPx(1)} -${cardPx(1)} 0 #000`,
  `-${cardPx(1)} -${cardPx(1)} 0 #000`,
].join(", ");
/** Outline for small text set straight on the art (the footer of a bar-less
 *  treatment, TODO 3.8): in em, like ALPHA_EMBOSS, so the preview and the
 *  bake draw it at the same size at every scale (OUTLINE_SHADOW was a CSS
 *  1 px until layout v74 — a hairline at HD and a smear on a 250 px tile).
 *  Card Conjurer outlines its bottom info the same way. */
export const ON_ART_OUTLINE =
  "0.06em 0.06em 0 #000, -0.06em 0.06em 0 #000, 0.06em -0.06em 0 #000, -0.06em -0.06em 0 #000";

/** The white keyline a printed set symbol wears on a dark type bar
 *  (FrameProfile.setSymbolKeyline, 4.32): eight zero-blur copies 0.05 em out
 *  — the width of Keyrune's own `.ss-border` outline (a 0.1 em stroke
 *  painted under the fill) — axis and diagonal, so the ring is even on
 *  every edge. In em, like ON_ART_OUTLINE: the same keyline at every render
 *  size in the preview (a CSS text-shadow) and the bake (offset copies,
 *  textShadowCopies). */
export const SET_SYMBOL_KEYLINE =
  "0.05em 0 0 #ffffff, -0.05em 0 0 #ffffff, 0 0.05em 0 #ffffff, 0 -0.05em 0 #ffffff, " +
  "0.035em 0.035em 0 #ffffff, -0.035em 0.035em 0 #ffffff, 0.035em -0.035em 0 #ffffff, -0.035em -0.035em 0 #ffffff";

/** SET_SYMBOL_KEYLINE's eight copies in BLACK: the keyline a set symbol
 *  wears where print outlines it in black — on the Ixalan land back's
 *  parchment, and an uncommon's, a rare's and a mythic's on the Room's dark
 *  bar (FrameProfile.setSymbolKeylineByRarity, layout v85). */
export const SET_SYMBOL_KEYLINE_BLACK =
  "0.05em 0 0 #000000, -0.05em 0 0 #000000, 0 0.05em 0 #000000, 0 -0.05em 0 #000000, " +
  "0.035em 0.035em 0 #000000, -0.035em 0.035em 0 #000000, 0.035em -0.035em 0 #000000, -0.035em -0.035em 0 #000000";

/** The keyline a card's set symbol wears on a profile: the rarity's own
 *  (FrameProfile.setSymbolKeylineByRarity — the Room's dark keyline on an
 *  uncommon, rare or mythic, layout v85), else the profile's
 *  `setSymbolKeyline`. A null rarity is the common the symbol is inked as.
 *  BOTH renderers draw the keyline this answers — never the profile's field
 *  directly. */
export function setSymbolKeylineOf(
  profile: Pick<FrameProfile, "setSymbolKeyline" | "setSymbolKeylineByRarity">,
  rarity: Rarity | null | undefined,
): string | undefined {
  if (!profile.setSymbolKeyline) return profile.setSymbolKeyline;
  return profile.setSymbolKeylineByRarity?.[rarity ?? "common"] ?? profile.setSymbolKeyline;
}

/** Whether a text shadow is drawn as offset COPIES of its text in the bake
 *  (textShadowCopies: two or more zero-blur layers — OUTLINE_SHADOW,
 *  ON_ART_OUTLINE) rather than as CSS. Such a shadow belongs to its TEXT
 *  only, in both renderers (layout v74, TODO 3.25): a band sets it on its
 *  name or type line, never on the band, whose pips would inherit it. */
export function shadowDrawsAsCopies(shadowCss: string): boolean {
  return textShadowCopies(shadowCss, 1, 1) !== null;
}

/** One layer of a multi-layer text shadow, in px at the text's font size —
 *  or (`strokePx`) one STROKE of an on-art outline (TODO 4.36,
 *  lib/cards/text-outline.ts): the text in `color`, stroked that wide, not
 *  moved. */
export type TextShadowCopy = { dx: number; dy: number; color: string; strokePx?: number };

const SHADOW_LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))(px|em|cqw)?$/;

/**
 * A text shadow of TWO OR MORE zero-blur layers (ON_ART_OUTLINE,
 * OUTLINE_SHADOW) as px offsets at `fontPx` (em) and a card `cardWidthPx`
 * wide (cardPx's `cqw`), or null. The bake draws these as offset copies of
 * the text under it instead of a CSS text-shadow: Satori writes one
 * feDropShadow per layer and merges them, and the bake's rasteriser (sharp
 * → librsvg) keeps only the last layer, so a four-way outline baked as a
 * one-sided up-left shadow while the browser drew all four (new-frames
 * review 2026-09-26; the footer then, the bands and stat values since
 * layout v74, TODO 3.25). A single layer rasterises correctly, and a blurred
 * one can't be drawn as a copy: both stay CSS (null). A `cqw` length with no
 * card width can't be read: null.
 */
export function textShadowCopies(shadowCss: string, fontPx: number, cardWidthPx?: number): TextShadowCopy[] | null {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < shadowCss.length; i += 1) {
    const ch = shadowCss[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "," && depth === 0) {
      layers.push(shadowCss.slice(start, i));
      start = i + 1;
    }
  }
  layers.push(shadowCss.slice(start));
  if (layers.length < 2) return null;
  const copies: TextShadowCopy[] = [];
  for (const layer of layers) {
    const tokens = layer.trim().match(/[a-z]+\([^)]*\)|[^\s]+/gi) ?? [];
    const lengths: number[] = [];
    let color: string | null = null;
    for (const token of tokens) {
      const m = SHADOW_LENGTH.exec(token);
      if (m) {
        if (m[2] === undefined && Number(m[1]) !== 0) return null;
        if (m[2] === "cqw" && cardWidthPx === undefined) return null;
        lengths.push(
          m[2] === "em"
            ? Number(m[1]) * fontPx
            : m[2] === "cqw"
              ? Math.round(((Number(m[1]) * cardWidthPx!) / 100) * 1000) / 1000
              : Number(m[1]),
        );
      } else if (color === null) {
        color = token;
      } else {
        return null;
      }
    }
    // Offsets, then an optional blur that must be zero.
    if (lengths.length < 2 || lengths.length > 3 || (lengths[2] ?? 0) !== 0 || !color) return null;
    copies.push({ dx: lengths[0], dy: lengths[1], color });
  }
  return copies;
}

// Printed Alpha/Beta lettering on the frame — the P/T and the "Illus." line:
// dark ink on the white frame, an embossed silver-grey on every other colour
// (a dark lower-right edge, no highlight). Measured on 19 LEA/LEB scans (the
// brightest 0.7 % of the stroke cores after a 1 px blur; shadow = darkest):
//   u #b4c2c2 · b #969c9f–#a6aeae · r #939792–#9c9e98 · g #7a8585–#99a09f ·
//   artifact #76807f–#7e8c8e · shadow ≈ black at 75 % over the frame.
// Alpha printed no gold cards, so m takes the colours' median. The artifact
// master ("a", MSE's artifact card: dark warm brown like the print,
// scripts/build-alpha-frames.mjs) takes the print's artifact grey. Our grey
// colourless master ("c", a colourless NON-artifact, which Alpha never
// printed) is a mid-grey (strip ≈ 113) where the printed artifact frame is
// dark brown (≈ 79), so c keeps the print's CONTRAST (≈ 2.3 : 1) rather than
// its grey, which would all but vanish. The shadow is in em, so the preview
// and the bake draw it at the same size at every scale.
const ALPHA_EMBOSS = "0.035em 0.035em 0 rgba(0,0,0,0.75)";
/** Silver for a mid-tone frame (our grey colourless, the brown land). */
const ALPHA_SILVER_MID = "#b0b4b4";
const ALPHA_INK: InkByColorKey = {
  u: { colorHex: "#b4c0c2", shadowCss: ALPHA_EMBOSS },
  b: { colorHex: "#9da4a6", shadowCss: ALPHA_EMBOSS },
  r: { colorHex: "#989b96", shadowCss: ALPHA_EMBOSS },
  g: { colorHex: "#858c8c", shadowCss: ALPHA_EMBOSS },
  c: { colorHex: ALPHA_SILVER_MID, shadowCss: ALPHA_EMBOSS },
  a: { colorHex: "#7e888c", shadowCss: ALPHA_EMBOSS },
  m: { colorHex: "#989c9a", shadowCss: ALPHA_EMBOSS },
};
// The name and type line (bandTextStyle) print in the same silver only where
// the dark ink all but vanishes: the black frame's marble (title band: dark
// 1.15 : 1, silver 6.4 : 1) and the brown artifact card's (dark 1.44 : 1,
// silver 3.57 : 1). The print letters them silver on every colour, but on
// our blue the silver reads worse than the dark ink (2.4 : 1 against 4.1),
// and on red and green it changes little (2.4 vs 2.8, 2.3 vs 2.4), so those,
// white, gold and the grey colourless card keep the dark name and type line
// (owner decision 2026-09-25).
const ALPHA_BAND_INK: InkByColorKey = {
  b: ALPHA_INK.b,
  a: ALPHA_INK.a,
};
/** The 1993 frame's text offsets (TODO 4.10c), HD px — each line lowered
 *  from its band's middle onto the prints' baseline (measured on real bakes
 *  with the tool that read the prints: tests/unit/render/alpha-1993-bake). */
const ALPHA_TITLE_DY_PX = 6;
const ALPHA_TYPE_DY_PX = 9;
/** Where the name's and the type line's boxes START, HD px — the pen
 *  positions that put OUR ink on the prints' first ink column (owner, round
 *  44). The name: 109.0 ± 2.9 px on 48 white Alpha / Beta prints; ours
 *  108.0 ± 1.2 — print − ours + 1.5 px by the median, − 0.1 by the mean,
 *  − 5.8…+ 5.1 by the first letter (the prints' Goudy B, D and H start at
 *  104–106 px where Beleren's stand 6–7 px into their advance: − 4…− 5;
 *  a printed C, G or W starts at 109–113 where ours inks 3–4 px in: + 2…
 *  + 4). The type line: 155.1 ± 0.9 px on 36; ours 154.0 (MPlantin's I, S
 *  and E ink 4 px in). Both EVEN, so the 750 px bake's boxes are whole px
 *  and what hangs on their right ends — the cost row, the set symbol — is
 *  the same pixels as before the move at both bake sizes (an odd pen set
 *  each a 750 px pixel to the right). */
const ALPHA_TITLE_LEFT_PX = 104;
const ALPHA_TYPE_LEFT_PX = 150;
/** The name band's right end, % of the card's width: the last cost disc's
 *  end, 1365 px — written a hair UNDER 91 %. The 750 px bake rounds the
 *  band's left and width to whole px each: an exact 91 % from the 104 px pen
 *  is 52 + 630.5 → 683 px, a pixel right of the 682 the cost row has always
 *  ended on there (it was 89.025 + 593.475 → 89 + 593). 90.999 % is
 *  52 + 630.49 → 682 at 750 px and 104 + 1260.985 → 1365 at HD: both bakes'
 *  cost rows keep the pixels they had before the name moved (held on real
 *  bakes of the stored cards, round 44). */
const ALPHA_TITLE_RIGHT_PCT = 90.999;
/** Where the type band ends, HD px: the set symbol's end (4 px inside the
 *  text box's outline). */
const ALPHA_TYPE_RIGHT_PX = 1314;
/** The credit's and the P/T's boxes, % of the card's height. */
const ALPHA_FOOTER_TOP_PCT = 89.886;
const ALPHA_PT_TOP_PCT = 88.969;

// ---------------------------------------------------------------------------
// M15-era display sizes (TODO 4.20, layout v32). Every frame in
// lib/cards/m15-family.ts prints its name, type line, pips and set symbol at
// the ONE set of sizes in lib/cards/typography.ts (TITLE_SIZE_PCT 80 px,
// TYPE_SIZE_PCT 68 px, COST_DISC_PCT 72.75 px, SET_SYMBOL_BOX_PCT 86 px at
// HD) — Card Conjurer's, which match the prints — instead of per-frame
// literals that ran 5–24 % small. The rects did not move: the bands, the
// pips (costDy) and the set symbol stay where v24–v31 verified them, and a
// band whose text grew keeps its BASELINE with TextSlot.dy (keepBaseline).
// Only the Card Conjurer masters' type line also moves onto the prints'
// baseline (CC_M15_TYPE_DY); the MSE-framed spreads keep theirs until the
// Card Conjurer re-source (TODO 4.21).
// ---------------------------------------------------------------------------

/** Beleren Bold's baseline below the centre of its line box, per em:
 *  (hhea ascender 1917 − descender 552) ÷ 2 ÷ 2048 units — the display
 *  face's own, from the generated table (lib/cards/type-faces.ts, TODO
 *  4.8.0). Both renderers centre a band's single line box (line-height
 *  normal = the hhea box, 1.2056 em) in its rect, so a band whose font
 *  grows by Δ (a fraction of the card's width) lowers its baseline by
 *  this × Δ. tests/unit/cards/m15-text-sizes.test.ts re-reads the TTF. */
export const DISPLAY_BASELINE_BELOW_CENTRE_EM = TYPE_FACES.display.baselineBelowCentreEm;

/** The TextSlot.dy that keeps a centred band's baseline where it printed at
 *  `fromPct` once its size is `toPct` (both fractions of the card's width,
 *  the unit of dy): the text moves up by the baseline's drop. Exact in the
 *  preview; the bake rounds it to whole pixels (≤ 1 px from the old
 *  baseline at 750 and 1500 px, measured on bakes of every family slot). */
function keepBaseline(fromPct: number, toPct: number, font?: SlotFace): number {
  return -typeFace(font).baselineBelowCentreEm * (toPct - fromPct);
}

/**
 * The dy a front-face band's text is drawn with at `drawnSizePct` (both
 * renderers — the preview's textDy, the bake's textDyBake; layout v32): the
 * slot's own dy while it prints at its size, and for a measured line the
 * fit SHRANK, the same baseline — keepBaseline from the slot's size to the
 * drawn one, on top of the slot's dy — as a print sets a condensed name or
 * type line on its band's common baseline (a centred shrunk line used to
 * climb ≈ 0.33 px per px it lost: Vinnie 'Goldfang' Lupo at 46 px sat 11 px
 * above every full-size name). The bake passes its whole-px size.
 */
export function slotTextDy(slot: Pick<TextSlot, "dy" | "fit" | "sizePct" | "font">, drawnSizePct: number): number {
  const dy = slot.dy ?? 0;
  if (slot.fit !== "measured" || !(drawnSizePct < slot.sizePct)) return dy;
  // The baseline is the slot's own face's (TODO 4.8.0).
  return dy + keepBaseline(slot.sizePct, drawnSizePct, slot.font);
}

/** The M15 name: 0.05 → TITLE_SIZE_PCT, baseline kept — it already sits on
 *  the prints' (188.7 vs 188.0–188.2 px on 2023+ prints at HD). Spread with
 *  M15.title by every frame on the M15 skeleton. */
const M15_TITLE_DY = keepBaseline(0.05, TITLE_SIZE_PCT);
/** The M15 type line: 0.0435 → TYPE_SIZE_PCT, baseline kept. The MSE-framed
 *  spreads (adventure, extended art, Expedition, Nyx) keep it; their print
 *  offsets belong to the Card Conjurer re-source (TODO 4.21). */
const M15_TYPE_DY = keepBaseline(0.0435, TYPE_SIZE_PCT);
/** Card Conjurer's M15 masters (frames swap 4.4) print the type line ~4 px
 *  lower than the cards: 1263.7 px at HD vs 1259.6 on 22 black-bordered and
 *  borderless 2023+ prints (4.20 print review; pre-2023 prints sit at
 *  1262.2). The correction lifts it 4.2 px at HD (0.2 %H, the review's
 *  rendered check: 1259.7) onto the print's baseline — only on the
 *  profiles that draw those masters (the registry m15 entry, land, snow
 *  land, artifact, snow, devoid, borderless and its artifact, the
 *  planeswalker's M15 type slot), NOT on M15 itself, whose geometry the
 *  MSE-framed families spread (as with CC_M15_COST_DY). The tokens' pill
 *  prints LOWER than ours (1800.4 vs 1796 px): TODO 4.49 (d) moves their
 *  type line down instead (TOKEN_TYPE_PRINT_DY). */
const CC_M15_TYPE_PRINT_DY = -0.0028;
const CC_M15_TYPE_DY = M15_TYPE_DY + CC_M15_TYPE_PRINT_DY;
/** The art slot of the Card Conjurer M15 masters (TODO 4.4 (2), layout v35):
 *  their window is 116–1384 × 238–1165 px on every colour of m15, land,
 *  snow land, artifact, snow and devoid, 1–1.6 px wider and taller on every
 *  side than the inherited MSE slot 7.8/11.4/84.4 × 44.0 (117–1383 ×
 *  239.4–1163.4), so a #101015 hairline framed every such card's art. CC's
 *  own artBounds (packM15RegularNew.js: 7.67/11.29/84.76 × 44.29 →
 *  115.05–1386.45 × 237.09–1167.18) cover it but for the top: 0.91 px of
 *  overscan there, and the art-window check (TODO 7.6) asks 1.05 px. So:
 *  CC's left, width and bottom edge, the top 0.04 % higher (11.25 %,
 *  236.25 px). Overscan 0.95 / 2.45 / 1.75 / 2.18 px (left, right, top,
 *  bottom). Only on the profiles that draw those masters, NOT on M15, whose
 *  slot the MSE-framed adventure spreads (as with CC_M15_COST_DY). */
const CC_M15_ART_SLOT: Rect = { topPct: 11.25, leftPct: 7.67, widthPct: 84.76, heightPct: 44.33 };

// ---------------------------------------------------------------------------
// Profiles. Coordinates measured from the 1500×2100 white frame PNGs by
// scanning the center column for transparent (art) and painted (plate) runs;
// every color variant shares the same slots (same MSE template).
// ---------------------------------------------------------------------------

// M15 — the Magic 2015 modern frame. Painted title plate (5–10%), art window
// (11–55%), type bar (56–61%), text box (63–93%), dark bottom border, and a
// painted P/T plate via the pt/ asset set.
const M15: FrameProfile = {
  label: "M15",
  // Pip disc measured on a real DOM Serra Angel scan (frame-compare tool,
  // 745px PNG): ~34px ≈ 4.6% of card width; 0.0485 lands our disc there.
  costSizePct: COST_DISC_PCT,
  artSlot: { topPct: 11.4, leftPct: 7.8, widthPct: 84.4, heightPct: 44.0 },
  // Card Conjurer's M15 symbol box (setSymbolBounds 0.12 W × 0.041 H, 86 px
  // at HD; layout v32): the default mark and an uploaded icon fill it, a
  // Keyrune glyph is fitted to it by its ink (lib/cards/set-symbol-size.ts,
  // setSymbolFit "ink") — 0.83–1.07 of the prints' keyline-inclusive height
  // on compact and medium glyphs (DOM, BFZ, KTK, TLA, SPM, IKO, FIN, EOE,
  // MSC; print checks 2026-09-28), where type.sizePct × 1.1 drew 0.60–0.82;
  // wide ones (M20/M21/SLD, DSK, NEO, OTJ, WOE, MH3, LTR) stay 0.51–0.62,
  // capped by box × KEYRUNE_EM_PER_BOX (TODO 4.46). Every profile that
  // spreads M15 inherits it.
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  title: {
    // 7-card scan sweep: title ink starts at 8.3–8.9% of card width (avg
    // 8.55). Cost pips end at 92.2%W — the dark cluster at ~94% that an
    // earlier pass took for the pip edge is the name bar's right bevel
    // shading (identical in every card's title AND type band).
    rect: { topPct: 4.8, leftPct: 8.5, widthPct: 83.7, heightPct: 6.0 },
    sizePct: TITLE_SIZE_PCT,
    dy: M15_TITLE_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    letterSpacingEm: 0.01,
  },
  type: {
    // Measured on the scan: type ink center sits at 59.13% of card height and
    // its cap height is ~86% of the title's — real M15 type lines are much
    // larger than the old 0.034. Long lines shrink via fitSingleLineSizePct
    // instead of ellipsizing. Shared by snow/devoid.
    // Right edge 92.2%W: the real set symbol's ink ends at ~92%W (685px on
    // the 745px scans), well left of the bar's bevel shading.
    rect: { topPct: 56.5, leftPct: 8.5, widthPct: 83.7, heightPct: 5.2 },
    sizePct: TYPE_SIZE_PCT,
    dy: M15_TYPE_DY,
    fit: "measured",
    colorHex: INK_DARK_SOFT,
    weight: 600,
    font: "display",
  },
  rules: {
    // Top 63.6 centers the block at 77.6% of card height — the measured
    // block center across all seven reference scans (77.2–78.0 regardless
    // of text length).
    rect: { topPct: 63.6, leftPct: 8.5, widthPct: 83, heightPct: 28.0 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    // Real M15 cards vertically center the rules block when it doesn't fill
    // the box (see any short-text printing, e.g. DOM Serra Angel) — full
    // boxes render identically either way.
    vAlign: "center",
    font: "body",
    // The prints' margins (layout v33, TODO 3.29): full-box print ink runs
    // y 1333–1927 and from x 134 on an HD card, within a few px of this box
    // (1335.6–1923.6, x 127.5) — not the 18 / 9 px the old padding kept. No
    // vertical padding at all: a 0.98 em line box already holds 0.07 em of
    // air above its ascenders and 0.016 em below its descenders, so the
    // first ascender lands at y ≈ 1340 (the prints' 1333–1343) and the last
    // descender ends ≈ 1.4 px inside the box; an accented capital's extra
    // height is the layout's headroom (insetTop), never clipped. (6 px, the
    // first cut, left ≈ 23 px of the prints' box unused: 113 of 706 public
    // boxes and 5 of 25 prints one 2 px step small — layout v33 review.) The
    // profiles that spread M15 inherit them; borderless and extended art,
    // whose drawn boxes differ, keep the default (a by-eye item on the
    // round-9 sheet).
    padPx: { x: 4, y: 0 },
  },
  footer: {
    // The real artist line's ink centers at ~96.2% of card height and its
    // bright text starts at ~6.4% of width (7-card sweep); ours sat a full
    // 1% higher and 1.6% right.
    rect: { topPct: 94.6, leftPct: 6.5, widthPct: 87, heightPct: 3.2 },
    sizePct: 0.019,
    colorHex: INK_LIGHT,
    uppercase: true,
    letterSpacingEm: 0.06,
    font: "display",
  },
  pt: {
    // Card Conjurer's measured M15 geometry (TODO 4.18, frames swap 4.4):
    // the plate is its own box at its native 2.04 aspect — the old single
    // rect (23 × 5.8 %) stretched it ~40 % too wide — and the digits centre
    // in CC's text box, which lands them on the printed (86.1 %W, 91.9 %H).
    rect: { topPct: 90.2, leftPct: 79.28, widthPct: 13.67, heightPct: 3.72 },
    plateRect: { topPct: 88.48, leftPct: 75.73, widthPct: 18.8, heightPct: 7.33 },
    // The plate's face on the digits' rows: from 1185 px (past the lit
    // bevel) to the shaded bevel, whose half-way line bows from 1392.5 to
    // 1396.4 px and averages 1395.4 — the same on every colour and on the
    // artifact / snow / devoid plates.
    inkSpanPct: { leftPct: 79, rightPct: 93.027 },
    sizePct: 0.05,
    colorHex: INK_DARK,
    weight: 700,
    plateAssetPathTemplate: "/frames/m15/pt/{color}.png",
    valueDyEm: -0.04,
  },
};

// M15 Land — M15 card geometry (art window, type bar, text box, dark bottom
// border, P/T plate) with the stone land texture. Two land-specific tweaks:
//   • hideCost — the MSE land frame paints no cost box, so suppress the cost for
//     ANY card type on this frame (matches ALPHALAND; lands have no cost anyway).
//     Without this, a non-land card placed on the land frame would still paint a
//     cost into dead space.
//   • title inset — the MSE land frame once painted a color-indicator orb at
//     the left of the title bar, which pushed the name to 14%. The orb was
//     removed from the PNGs (f15273e) and the name moved back to 8.4% — a DB
//     override on production since 2026-07-08, folded into code 2026-09-25
//     (migration 0114). The band's RIGHT edge is M15's (8.5 + 83.7 =
//     92.2 %W — lands print no cost, so the name may run that far): 8.4 +
//     83.8 here, 9.1 + 83.1 on the snow land (layout v74, TODO 3.22 — the
//     band kept its old 77.5 % width when the left edge moved, so it ended at
//     85.9 / 86.6 %W and long names shrank early; Card Conjurer's box ends
//     at 91.28).
// A Card Conjurer master (4.4): the type line sits on the prints' baseline
// (CC_M15_TYPE_DY), the art on CC's window (CC_M15_ART_SLOT, layout v35).
const M15LAND: FrameProfile = {
  ...M15,
  label: "M15 Land",
  hideCost: true,
  artSlot: CC_M15_ART_SLOT,
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, leftPct: 8.4, widthPct: 83.8 },
  },
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
};

// Snow land — the frosted land skin. Its title bar starts a touch further
// right than the plain land's (measured in the compare tool; production
// override since 2026-07-08, folded 2026-09-25).
const M15SNOWLAND: FrameProfile = {
  ...M15LAND,
  label: "M15 Snow Land",
  title: {
    ...M15LAND.title,
    // Its right edge stays M15's 92.2 %W (TODO 3.22, layout v74).
    rect: { ...M15LAND.title.rect, leftPct: 9.1, widthPct: 83.1 },
  },
};

// AgClassic — the 1993 Alpha/Beta frame (TODO 4.10c, layout v48: sizes,
// footer and symbols on the prints; proof 3, 118 LEA / LEB scans). MSE's
// magic-agclassic art, re-cut to the printed card's proportions and lines
// (scripts/build-alpha-frames.mjs; HD px on 1500 × 2100): black border
// 80 px at the sides, 89 above and 100 below the frame (its pinstripe = the
// outer ~10 px, one dark line); title band 100–198; art opening 178–1319 ×
// 219–1138; type band 1164–1247; text box 186–1318 × 1247–1855 (one outline,
// then a bevel to the textured area 201–1300 × 1265–1835); P/T strip
// 1855–1991. Masters and ink are the 2026-09-25 decisions, untouched.
//
// INK: rules are dark; the `Illus.` credit and the P/T share one line in the
// strip, embossed silver on every frame colour but white (ALPHA_INK); the
// name and type line are dark but on the black frame and the artifact card
// (ALPHA_BAND_INK). The prints emboss every line — a dark body under a light
// upper-left edge; ours is the face plus ALPHA_EMBOSS's dark edge 0.035 em
// down and right. The name and the type line (flat dark on five keys of
// seven) sit ON the prints' dark layer; the credit and the P/T (embossed on
// six of seven) sit half that edge up and left of it, so the white frame's
// flat ink and the other keys' dark edge are each within 1.5 px of it.
//
// SIZES (lib/cards/typography.ts ALPHA_*): name Beleren 72 px, type line
// MPlantin 70, credit MPlantin 70, P/T MPlantin 84 set against its right
// end, cost discs 72 px — all `fit: "measured"` where a line can run long.
// The LEFT starts of the name and the type line are the PRINTS' (owner,
// round 44, 2026-10-08 — round 4's 178 px margin is retired): the name's
// ink starts at 109.0 ± 2.9 px (48 white prints), the type line's at
// 155.1 ± 0.9 (36) — ALPHA_TITLE_LEFT_PX / ALPHA_TYPE_LEFT_PX are the PEN
// positions that put our faces' ink there. The set symbol keeps the size it
// had before the type line grew (ALPHA_SET_SYMBOL_BOX_PCT, same round).
//
// FOOTER: the printed credit, `Illus. <artist>`, mixed case (the prints say
// `Illus. © <artist>`; PipGlyph prints no © of its own making); a card with
// NO artist prints no credit at all (`noArtist: "omit"`, same round). The 1993
// card has ONE line in the strip, so the © slot (`copyrightSlot`) is the
// black border under the frame, ending where the mark has always sat: the
// pipglyph.com mark on display, a clean download's footer text there — on
// main that text was set at the END of the credit line, in its face.
//
// SYMBOLS (4.24): `symbolStyle: "original"` — flat 72 px discs 84 px apart,
// the five colour symbols as 1993 drew them (frames-bucket images), the
// tilted-T tap.
//
// A colourless ARTIFACT paints the brown artifact card (a.png, from MSE's
// acard.jpg) — every colourless card Alpha printed is one (Sol Ring,
// Juggernaut) — and any other colourless card the grey c.png (ccard.jpg).
/** The 1993 frame's © slot: the black border under the frame. */
const ALPHA_COPYRIGHT: CopyrightSlot = {
  centerPct: 50,
  // The mark's right end where the border mark sat (3.5 % in from the edge).
  endPct: 96.5,
  // On the 100 px black band under the frame (rows 2000–2100): the mark's
  // text on the row the border mark printed it on.
  baselinePct: (2059 / 2100) * 100,
  sizePct: ALPHA_COPYRIGHT_SIZE_PCT,
  font: "body",
  // A clean download's footer text: the strip's silver, on black.
  colorHex: ALPHA_SILVER_MID,
  maxWidthPct: 0.62,
  // On Unlimited's white border (TODO 4.30b): the mark and that text in the
  // dark ink, flat — the brand's single-ink treatment.
  whiteBorderInkHex: INK_DARK,
};
const AGCLASSIC: FrameProfile = {
  flavorDivider: false,
  label: "Alpha (1993)",
  artifactMasterKeys: { c: "a" },
  symbolStyle: "original",
  // The set symbol's box as it was before v48 (owner, round 44): pinned, so
  // it no longer follows the type line's size (70 px × 1.1 made it 77 px).
  // Alpha and Beta print no set symbol; it still ends where the type band's
  // box does and stays centred in it.
  symbolSizePct: ALPHA_SET_SYMBOL_BOX_PCT,
  costSizePct: ALPHA_COST_DISC_PCT,
  // The discs' row on the prints (142.5 px): a pixel under the band's middle.
  costDy: 1 / 1500,
  // Covers the 178–1319 × 219–1138 opening with ~6 px under the bevel.
  artSlot: { topPct: 10.15, leftPct: 11.45, widthPct: 76.9, heightPct: 44.3 },
  // The band: from the prints' start (ALPHA_TITLE_LEFT_PX) to the last cost
  // disc's end (1365 px on the prints), centred on the discs' row
  // (142.5 px). The name's baseline is the prints' 171.5 px: `dy` lowers the
  // text alone.
  title: {
    rect: {
      topPct: 4.386,
      leftPct: (ALPHA_TITLE_LEFT_PX / 1500) * 100,
      widthPct: ALPHA_TITLE_RIGHT_PCT - (ALPHA_TITLE_LEFT_PX / 1500) * 100,
      heightPct: 4.8,
    },
    sizePct: ALPHA_TITLE_SIZE_PCT,
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    fit: "measured",
    dy: ALPHA_TITLE_DY_PX / 1500,
    // Embossed silver where the dark ink all but vanishes (the black frame,
    // the artifact card).
    inkByColorKey: ALPHA_BAND_INK,
  },
  // MPlantin, the printed face: baseline 1227.4 px on the prints, starting
  // where the prints' does (ALPHA_TYPE_LEFT_PX). The band is the type band's
  // middle for the set symbol, which ends ~4 px inside the text box's
  // outline (1314 vs 1318); `dy` lowers the text alone.
  type: {
    rect: {
      topPct: 55.1,
      leftPct: (ALPHA_TYPE_LEFT_PX / 1500) * 100,
      widthPct: ((ALPHA_TYPE_RIGHT_PX - ALPHA_TYPE_LEFT_PX) / 1500) * 100,
      heightPct: 4.0,
    },
    sizePct: ALPHA_TYPE_SIZE_PCT,
    colorHex: INK_DARK,
    font: "body",
    fit: "measured",
    dy: ALPHA_TYPE_DY_PX / 1500,
    inkByColorKey: ALPHA_BAND_INK,
  },
  // Inside the textured area with ~30 px at the sides, ~20 above, ~12 below.
  rules: {
    rect: { topPct: 61.2, leftPct: 15.4, widthPct: 69.2, heightPct: 25.6 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "start",
    font: "body",
  },
  // The credit and the P/T share one line in the strip under the text box:
  // `Illus. <artist>` from 152.5 px, baseline 1949 px; its box ends before
  // the widest P/T's ink (1150 px), so a long credit takes its "…" there.
  footer: {
    rect: { topPct: ALPHA_FOOTER_TOP_PCT, leftPct: 10.09, widthPct: 66.58, heightPct: 4.0 },
    sizePct: ALPHA_ARTIST_SIZE_PCT,
    colorHex: INK_DARK,
    prefix: "Illus. ",
    // A card with no artist prints no credit (owner, round 44).
    noArtist: "omit",
    font: "body",
    inkByColorKey: ALPHA_INK,
  },
  copyrightSlot: ALPHA_COPYRIGHT,
  // The 1993 cards print the P/T on the strip BELOW the text box, not on a
  // plate, in the credit's Plantin, set against a fixed RIGHT end: a
  // one-digit pair's ink covers 1270–1378 px (16 white prints) and a
  // two-digit one grows to the LEFT at the same size (DRK #30 10/10, ICE
  // #89 11/11, ALL #112 10/4 end their ink at 1383–1392 px). The rect's
  // right edge is the pen's end (1380.6 px: MPlantin's digits are 0.552 em
  // wide with a 0.065 em bearing). The strip is free from the credit's box
  // (1150 px) to the pinstripe's dark line (~1405 px): a value whose ink
  // would pass 1160 px shrinks.
  pt: {
    rect: { topPct: ALPHA_PT_TOP_PCT, leftPct: 78.04, widthPct: 14, heightPct: 5.5 },
    align: "end",
    endKerned: true,
    inkSpanPct: { leftPct: 77.33, rightPct: 93.6 },
    sizePct: ALPHA_PT_SIZE_PCT,
    colorHex: INK_DARK,
    font: "body",
    inkByColorKey: ALPHA_INK,
  },
};

/**
 * Card Conjurer's starting-loyalty shield, drawn on every CC-cut walker body
 * (m15pw, the borderless walkers) with THAT body's plate: the value's box is
 * CC's loyalty box (packPlaneswalkerRegular.js: x .806, y .902, 14 × 3.72 %;
 * digits 0.0372 of the card HEIGHT = 0.052 of the width). CC draws the
 * ability stripes BEFORE the frame, so the shield painted into its masters
 * sits on top of them; ours are an overlay above the frame and washed the
 * shield out (owner review 2026-09-25). The importer cuts each master's
 * shield out (SHIELD_BOX in scripts/lib/cc-frames.mjs — plateRect is that
 * box in percent) and it is drawn again here, above the stripes,
 * pixel-for-pixel on the frame's. A walker body is built with
 * walkerAnatomy() (lib/cards/kind-anatomy.ts, TODO 4.5.0).
 */
function ccWalkerShield(plateAssetPathTemplate: string): StatSlot {
  return {
    rect: { topPct: 90.2, leftPct: 80.6, widthPct: 14, heightPct: 3.72 },
    // The shield's dark face is 1233–1395 px wide on the digits' upper rows
    // and tapers to its point below them, so the ink keeps to 1239–1389 px
    // (three digits fit) instead of printing over the silver rim.
    inkSpanPct: { leftPct: 82.6, rightPct: 92.6 },
    plateRect: { topPct: 87.667, leftPct: 79.6, widthPct: 16, heightPct: 7.333 },
    plateAssetPathTemplate,
    sizePct: 0.052,
    colorHex: "#ffffff",
    weight: 700,
    shadowCss: OUTLINE_SHADOW,
  };
}
/** The M15 walker's badge ink and text ceiling (layout v33: the walker
 *  prints' 7.5 pt), shared by every CC walker body. */
const WALKER_BADGE_TEXT_HEX = "#f5f0e4";
const WALKER_MAX_SIZE_PCT = rulesPxToPct(RULES_SIZE_PX.compact);

// Printed planeswalkers stripe each ability row and badge its loyalty cost
// in the left rail; parseLoyaltyAbilities supplies the rows. The lower
// window is a transparent cut-out, so the rules slot gets a translucent
// cream backdrop for legibility (a walker's rows, or any other card's
// rules on the frame).
const M15PW_WALKER = walkerAnatomy({
  shield: ccWalkerShield("/frames/m15pw/loyalty/{color}.png"),
  stripes: { a: "rgba(244,238,226,0.78)", b: "rgba(229,221,202,0.78)" },
  badgeTextHex: WALKER_BADGE_TEXT_HEX,
  maxSizePct: WALKER_MAX_SIZE_PCT,
  rulesBackdropHex: "rgba(244,238,226,0.72)",
});

// M15 Planeswalker — title plate (3.5–8.5%), upper art window (10–55%), type
// bar (56–61%), and a LOWER cut-out (63–91%) that is also transparent: the art
// fills both windows and the abilities text floats over the art, so its rules
// slot gets a translucent cream backdrop for legibility. The loyalty shield is
// the frame's own, redrawn above that backdrop (see `loyalty`). Its walker
// anatomy (shield, rows, backdrop) is M15PW_WALKER above.
const M15PW: FrameProfile = {
  label: "M15 Planeswalker",
  // MSE m15-planeswalker spec: name 23–46px, image 52–479.5, type 296–316,
  // text 330–478 (indented past the loyalty badge rail), loyalty 462+.
  artSlot: { topPct: 9.9, leftPct: 6.7, widthPct: 86.4, heightPct: 81.7 },
  // Title/type tops, the detached cost box and the set-symbol box were tuned
  // in the compare tool (production override 2026-07-09, folded 2026-09-25).
  // Layout v32 (TODO 4.20): the box ends where the printed walkers' pips do
  // — 1380–1383 px at HD on all four measured prints (BFZ #29, DOM #1, KLD
  // #110, AKH #97), and where M15's inline pips end (its band's right edge,
  // 92.2 %W) — not 15 px short of them (91.2 %, tuned on the MSE frame's
  // 64 px discs). With the family's 72.75 px discs that is what lets a name
  // as long as the print's "Chandra, Torch of Defiance" keep full size
  // (owner decision 2026-09-28; lib/cards/title-band.ts fitTitleBand).
  costRect: { topPct: 3.8, leftPct: 52.2, widthPct: 40, heightPct: 4.4 },
  // That box was tuned on the MSE frame. Card Conjurer's planeswalker title
  // bar (frames swap 4.4) runs ~9 px lower at HD (plate 77–192 px vs
  // 73–183 on eight printed M15 planeswalkers, 1500 × 2100), so the pips —
  // centred at 126 px — sat high in it (owner review, round 3). Printed pips
  // centre 48.0 % of the way down the plate (47.3–48.8 %); 6 px down puts
  // ours there (132 px).
  // Layout v60 (WALKER_COST_ROW_LAYOUT_VERSION): that read the plate, not
  // the print. Measured on the prints themselves (1500 × 2100, a circle fit
  // on the white, blue and generic discs), every walker since 2023 centres
  // its pips at 127.3–127.7 px — regular (WOE #78, LCI #238, MKM #211, OTJ
  // #271, BLB #230, DSK #220, EOE #2) and borderless (LCI #307, OTJ #305,
  // BLB #341, FDN #357 / #359, INR #322) alike — and the earlier ones at
  // 124.7–127.3 (ELD #197, KHM #225, NEO #238), so 132.2 sat ~5 px low. Two
  // whole HD px (one at 750) under the box's centre puts the pips at 128.2:
  // the same px in both bakes and the preview.
  costDy: 2 / 1500,
  // Layout v32: the M15 disc (the prints' pips are ~70 px on a planeswalker
  // as on M15; the old default, the 64 px name size, left them small under
  // an 80 px name — owner decision 2026-09-28). The row stays centred in
  // costRect, so the pips' centre does not move.
  // Layout v61 (TODO 3.34, owner 2026-10-22): the walkers take the family's
  // printed disc too — 70 px, the 78 pitch, the 84 large pip — and their
  // row ends 4 px further right (costDx, a translate: the name's room is
  // measured against the box): on 17 walkers since 2023, regular and
  // borderless, the last disc centres 4.2–4.6 px right of ours read the same
  // way (print 1350.4–1351.2 px; docs/FRAMES.md "The cost row as printed
  // since 2023"). The place #597 set (costDy, centre 128) is untouched.
  costSizePct: CC_M15_COST_DISC_PCT,
  costDx: 4 / 1500,
  // Layout v36 (TODO 4.47): the symbol ends where M15's does (92.2 %W, 1383
  // px at HD) — the walker prints put it where their set's regular cards do
  // (BFZ #29, DOM #1, WAR #1, DMU #1, M19 #3, M20 #2, M21 #1: +0.1 px from
  // the regular prints on average, −3.1 … +4.7), 1380–1392 px; at 79 %W it
  // ended 18 px short (1365).
  symbolRect: { topPct: 56.9, leftPct: 80.2, widthPct: 12, heightPct: 3.8 },
  // CC's planeswalker symbol box (0.12 W × 0.0381 H = 80 px, the rect's
  // height; layout v32) — see M15's symbolSizePct.
  symbolSizePct: SET_SYMBOL_BOX_PCT_THIN_BAR,
  setSymbolFit: "ink",
  title: {
    // The name sat just as high: caps centre 125.5 px = 42 % of the plate,
    // level with the old pips. Printed names centre 49–51 % down (126.8–129.2
    // px on eleven M15 walkers), about 2 px below their pips. 3.8 → 4.18
    // (8 px lower at HD) puts ours at 133.5 px = 49 %, 2 px below the pips,
    // the print's relation.
    // Layout v32 grows it 64 → 80 px and keeps it CENTRED on the plate (no
    // dy): CC's plate sits 6–9 px lower than the prints', so the prints'
    // absolute baseline (156 px) would lift the caps ~6 px above the pips.
    // Centred, the caps stay level with the pips, as the owner placed them
    // in round 3 (plate-relative, owner decision 2026-09-28).
    // Layout v60 puts the name on the prints' own rows as the pips move up
    // to theirs: 4 HD px up (2 at 750), baseline ~157 and capitals ~97 px
    // where print sets them at ~156 / ~98 — the text only (`dy`); the rect,
    // and with it what shares the band, stays put.
    rect: { topPct: 4.18, leftPct: 8.5, widthPct: 80, heightPct: 4.4 },
    dy: -4 / 1500,
    sizePct: TITLE_SIZE_PCT,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    letterSpacingEm: 0.01,
  },
  // Layout v32: M15's type slot. Printed planeswalkers put the type line on
  // M15's baseline (1259.6 px at HD, three BFZ/DOM/AKH walkers) starting at
  // 8.5 %W; ours sat 10 px higher, 8 px right and a quarter small.
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  // Layout v33: a planeswalker's text (its ability rows, or the plain box
  // with its shield drawn) is capped at loyaltyRows.maxSizePct — the walker
  // prints' 7.5 pt; this 8 pt ceiling is for any other card on the frame
  // (v32's 67 px → 68, never a shrink).
  rules: {
    rect: { topPct: 63.1, leftPct: 8.5, widthPct: 83.5, heightPct: 28.3 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.reduced),
    colorHex: INK_DARK,
    vAlign: "start",
    font: "body",
    ...M15PW_WALKER.rulesPatch,
  },
  loyaltyRows: M15PW_WALKER.loyaltyRows,
  footer: {
    rect: { topPct: 93.4, leftPct: 9, widthPct: 70, heightPct: 3.0 },
    sizePct: 0.016,
    colorHex: INK_LIGHT,
    uppercase: true,
    letterSpacingEm: 0.05,
    font: "display",
  },
  loyalty: M15PW_WALKER.loyalty,
};

// M15 Token — the 2014–19 arch token frame (CC 'Textless (Bordered M15)').
// A dark title bar (light, centered name, no cost), a large arched art
// window (12–81%), a cream type pill at the bottom, and the M15 P/T plate
// on the lower band. Token abilities render over the lower art on a dark
// scrim (until 4.49 (b)'s text-box template). The arched top of the window
// is covered by the frame; the artSlot is the bounding box.
// Layout v32: the M15 name and type sizes (the prints' type line is M15's
// ~68 px; the name's Beleren Small Caps is 4.53); the set symbol in M15's
// 86 px box, inside the ~101 px pill.
// TODO 4.49 (a) + (d): the type line starts at CC's 8.54 %W and the set
// symbol is right-anchored in CC's box (below), as every 2014–19 token
// prints them (TDOM #3, TM19 #6, TBFZ #1 …); the P/T sits on M15's plate.
/** How far the token's type band moved up onto the CC pill's centre (82.6 →
 *  82.14 %H, layout v32), as a fraction of card WIDTH (dy's unit): 0.46 %H ×
 *  7/5. The type text's dy moves it back down by exactly this. */
const TOKEN_PILL_LIFT_PCT = (0.46 / 100) * (7 / 5);
/** TODO 4.49, owner decision 2026-09-29: the textless token masters are
 *  RE-CUT (scripts/lib/cc-frames.mjs TOKEN_TEXTLESS_RECUT, whose `shift` a
 *  unit test holds to this): CC's window edge, type pill and the pill's
 *  shadow move down as one piece onto the fifteen 2014–19 textless pins,
 *  which print them 8.2 px below CC's on average (the title bar, the
 *  texture under the pill and the border stay). HD px; the art slot's
 *  bottom, the type band and the set symbol's box move with it. */
export const TOKEN_RECUT_PX = 8;
/** TOKEN_RECUT_PX in card %H. */
const TOKEN_RECUT_PCT = (TOKEN_RECUT_PX / 2100) * 100;
/** CC's textless token pill after the re-cut (card px at HD, interior rows,
 *  inclusive): CC's interior 1716–1822 (between the dark outline's rising
 *  edge at 1715.5 and the bottom bevel's first shaded row, 1823) moved down
 *  TOKEN_RECUT_PX. The prints' interiors run ~1724–1828 (mean of the fifteen
 *  pins; their bottom bevel prints a little higher than CC's). The set
 *  symbol keeps clear of both ends (a unit test holds it). */
export const TOKEN_PILL_INTERIOR_PX = { top: 1716 + TOKEN_RECUT_PX, bottom: 1822 + TOKEN_RECUT_PX };
/** CC's type band on its own (un-moved) pill: layout v32 centred the band
 *  on CC's pill (82.6 → 82.14 %H, TOKEN_PILL_LIFT_PCT). A frame that draws
 *  CC's pill somewhere else (4.49 (b)'s text-box token) derives its band
 *  from this one. */
const TOKEN_CC_TYPE_TOP_PCT = 82.14;
/** TODO 4.49 (d) on CC's own (un-moved) pill: the band rule drew the type
 *  line's baseline at 1796 px, and 4.49 (d) moved it down to the prints'
 *  1800 (+0.0027, a fraction of card WIDTH, dy's unit). A frame that draws
 *  CC's pill somewhere else (4.49 (b)'s text-box token) derives its dy from
 *  this one, with TOKEN_CC_TYPE_TOP_PCT. */
const TOKEN_CC_TYPE_PRINT_DY = 0.0027;
/** TODO 4.49 (d), re-derived for the re-cut: the band rides the moved pill
 *  (TOKEN_RECUT_PX lower), and the text comes back UP onto the prints'
 *  type-line baseline, as a fraction of card WIDTH (dy's unit). The band
 *  rule sets the baseline 4 px lower in its pill than the prints do: on
 *  CC's un-moved pill it drew 1796 px and 4.49 (d) moved it down to 1800
 *  (TOKEN_CC_TYPE_PRINT_DY, +0.0027); the pill moved 8 px, the baseline
 *  does not — 0.0027 − 8/1500. Fifteen 2014–19 token prints (TDOM #2–#11,
 *  TM19, TBFZ, TWAR, TMH1, TKLD, TC18, TEMN; Scryfall PNGs at 1500 × 2100)
 *  print it at 1797–1803, mean 1800.4; the type line's pixels are the same
 *  as before the re-cut. */
const TOKEN_TYPE_PRINT_DY = TOKEN_CC_TYPE_PRINT_DY - TOKEN_RECUT_PX / 1500;
/** CC's setSymbolBounds on its textless token (packTokenTextlessM15.js):
 *  right edge 92.13 %W, centred on 84.39 %H — its own pill's centre. A
 *  frame that moves CC's pill with the symbol (a re-cut master: 4.49 (b)'s
 *  text-box token, and M15TOKEN's own re-cut) derives its box from this
 *  one. */
const TOKEN_CC_SYMBOL_RECT: Rect = { topPct: 82.34, leftPct: 80.13, widthPct: 12, heightPct: 4.1 };
/** TODO 4.49 (a), print pass: M15's plate box (CC's 88.48 %H top) 0.13 %H
 *  (2.7 px at HD) lower on the token frames — where the prints put the
 *  plate. Each of the fifteen prints' plate profile (rim, inner line and
 *  bottom bevel over the plate's flat middle, x 1255–1335 px) aligned to
 *  ours by correlation: CC's plate sits 2.7 px above them on average
 *  (median 3.75; −5.5 to +3.5 print to print, as the prints are cut). The
 *  value box stays M15's (4.18) — the digits were already on the prints
 *  (1291 × 1929.8 px, 15 prints; ours 1291.5 × 1928.5). */
const TOKEN_PLATE_PRINT_DY_PCT = 0.13;

/** TODO 4.53 (e): the arch token's art slot onto the print — the window the
 *  art fills on the prints, with 7.6's overscan, instead of a box 17 px
 *  wider each side and 11 px taller (6.5 / 12 / 87 × 69.4, which drew every
 *  picture 2.7 % larger than the print and cropped it past the window).
 *  The prints' keyline round the window (49 prints of 2014–19, its darkest
 *  line at mid-height and across the bottom; HD px): left 113.1, right
 *  1386.8, bottom 1708.1 textless / 1406.3 with a text box — the masters'
 *  own within 1 px (112.5 / 1387.5 / 1708.3; 1407.6), so the windows are
 *  the prints' and the slot is the window. Card Conjurer's artBounds
 *  (7.67 / 12.48 / 84.76 × 68.43) is that window on its un-re-cut master;
 *  ours is measured on the masters (HD px, the see-through window's first
 *  and last clear columns and rows + 1, exclusive):
 *    • every opaque colour master of m15token / m15tokentext and the
 *      colourless artifact dress: 115–1385 × 263–1705 (textless; 1405 with
 *      the text box);
 *    • the see-through colourless masters (m15token/c, m15tokentext/c) and
 *      the coloured artifact dresses (m15tokenartifact*, w u b r g m):
 *      111–1389 × 259–1709 (1409) — 4 px more each side.
 *  Each slot is its window plus 1 px across and 2 px down (7.6's 0.75 /
 *  1.05 px), on whole HD px. */
type TokenArtWindowPx = { left: number; right: number; top: number; bottom: number };
const TOKEN_ART_WINDOW_PX: TokenArtWindowPx = { left: 115, right: 1385, top: 263, bottom: 1705 };
const TOKEN_ART_WIDE_WINDOW_PX: TokenArtWindowPx = { left: 111, right: 1389, top: 259, bottom: 1709 };
/** How far the text-box arch's window ends above the textless one's (HD px):
 *  1405 / 1409 against 1705 / 1709. */
const TOKEN_TEXT_WINDOW_UP_PX = 300;
/** TODO 4.55: how far the TALL box's window, type pill and box top sit above
 *  the regular text box's (HD px) — the prints' 238 (21 tall-box printings,
 *  scripts/lib/token-tall.mjs), the distance the masters' cut moves them
 *  (TOKEN_TALL_RECIPE.up; a unit test holds the two equal). */
export const TOKEN_TALL_UP_PX = 238;
/** A token art slot: `window` + 1 px across and 2 px down, in card %. The
 *  text box shortens the window by TOKEN_TEXT_WINDOW_UP_PX, the tall box by
 *  TOKEN_TALL_UP_PX more. */
function tokenArtSlot(window: TokenArtWindowPx, box: "none" | "text" | "tall" = "none"): Rect {
  const bottom =
    window.bottom - (box === "none" ? 0 : TOKEN_TEXT_WINDOW_UP_PX) - (box === "tall" ? TOKEN_TALL_UP_PX : 0);
  return {
    topPct: ((window.top - 2) / 2100) * 100,
    leftPct: ((window.left - 1) / 1500) * 100,
    widthPct: ((window.right + 1 - (window.left - 1)) / 1500) * 100,
    heightPct: ((bottom + 2 - (window.top - 2)) / 2100) * 100,
  };
}
/** The arch token's slots (TODO 4.53 (e)): the opaque windows', and the
 *  wider see-through / artifact-dress windows'. */
export const TOKEN_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WINDOW_PX);
export const TOKEN_TEXT_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WINDOW_PX, "text");
export const TOKEN_WIDE_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WIDE_WINDOW_PX);
export const TOKEN_TEXT_WIDE_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WIDE_WINDOW_PX, "text");
/** The tall box's slots (TODO 4.55): the text box's, 238 px shorter. */
export const TOKEN_TALL_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WINDOW_PX, "tall");
export const TOKEN_TALL_WIDE_ART_SLOT: Rect = tokenArtSlot(TOKEN_ART_WIDE_WINDOW_PX, "tall");

/** TODO 4.53 (c): the arch token's name is GOLD on its black bar, as all 49
 *  prints measured set it (the ink's median 254, 222, 102; the scans run
 *  226,200,85 → 255,244,159 as they are lit) — Card Conjurer's #fde367
 *  (253, 227, 103). */
export const TOKEN_ARCH_TITLE_INK = "#fde367";
/** The name's baseline onto the prints' (see TOKEN_ARCH_TITLE_SIZE_PCT): the
 *  band centres a 90 px line box on the bar and sets the baseline at
 *  193.8 px; the prints' is 192.5 (the 49 prints' last full row of ink,
 *  191.8 / 193.8 at the scans' 2 px rows). A fraction of card WIDTH (dy's
 *  unit): whole HD px. */
const TOKEN_ARCH_TITLE_PRINT_DY = -1 / 1500;

const M15TOKEN: FrameProfile = {
  label: "M15 Token",
  hideCost: true,
  // TODO 4.53 (e): the window the art fills on the prints, with 7.6's
  // overscan (TOKEN_ART_SLOT, 114–1386 × 261–1707 px). Until v59 the slot
  // was 6.5 / 12 / 87 × 69.4 (97.5–1402.5 × 252–1709): 17 px wider each
  // side than the window, so the cover fit drew every picture 2.7 % larger
  // than the print and cropped it past the window's edges.
  artSlot: TOKEN_ART_SLOT,
  // CC's token symbol box, M15's (0.041 H = 86 px; layout v32).
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  // CC's setSymbolBounds (TOKEN_CC_SYMBOL_RECT), right edge 92.13 %W (TODO
  // 4.49 (d); it rode the end of a centred type line before), moved down
  // with the re-cut pill: centred on the pill again, 84.77 %H (1780.2 px).
  // The prints centre their symbols on their pill the same way (ink centre
  // 1781.0 px, mean of the fifteen pins; their pill's outline centres on
  // 1780.7); the print pass's 84.78 %H on CC's un-moved pill put tall glyphs
  // on its bottom bevel, 8 px above the prints'.
  symbolRect: { ...TOKEN_CC_SYMBOL_RECT, topPct: TOKEN_CC_SYMBOL_RECT.topPct + TOKEN_RECUT_PCT },
  // TODO 4.53 (c): the name as the prints set it — gold
  // (TOKEN_ARCH_TITLE_INK), centred, in small caps synthesized from Beleren
  // Bold (TextSlot.smallCaps: capitals at 90 px, lower-case letters as
  // capitals at 0.78 of it; lib/cards/typography.ts
  // TOKEN_ARCH_TITLE_SIZE_PCT), on the prints' baseline. Until v59: light
  // Beleren Bold at the M15 name size (80 px), 1.8 px higher.
  title: {
    rect: { topPct: 4.6, leftPct: 9, widthPct: 82, heightPct: 6.4 },
    sizePct: TOKEN_ARCH_TITLE_SIZE_PCT,
    dy: TOKEN_ARCH_TITLE_PRINT_DY,
    fit: "measured",
    colorHex: TOKEN_ARCH_TITLE_INK,
    weight: 600,
    align: "center",
    font: "display",
    letterSpacingEm: TOKEN_ARCH_TITLE_TRACKING_EM,
    smallCaps: TOKEN_ARCH_SMALL_CAP_EM,
  },
  // Measured: the cream type pill spans 82.2–87.0% (was rendered at 87.5+,
  // a band too low); MSE token type font is 14/375.
  // Layout v32: the band is centred on Card Conjurer's pill (interior 1716–
  // 1822 px at HD on every m15token / m15tokenartifact master; at 82.6 %H it
  // centred 9.7 px below it — hidden by the old 55 px symbol, but the 86 px
  // one sat on the pill's bottom bevel, 4.20 print review); the type line
  // kept its baseline — its dy takes the move back as well as the size
  // change.
  // TODO 4.49 (d): left-aligned from CC's 8.54 %W to the set symbol's box
  // (symbolRect, 92.13 %W; the measured fit keeps TYPE_SYMBOL_GAP_PCT before
  // its ink). The band rides the re-cut pill (TOKEN_RECUT_PX lower) and the
  // text sits TOKEN_TYPE_PRINT_DY from the band rule, on the prints'
  // baseline.
  type: {
    rect: { topPct: TOKEN_CC_TYPE_TOP_PCT + TOKEN_RECUT_PCT, leftPct: 8.54, widthPct: 83.59, heightPct: 4.2 },
    sizePct: TYPE_SIZE_PCT,
    dy: keepBaseline(0.034, TYPE_SIZE_PCT) + TOKEN_PILL_LIFT_PCT + TOKEN_TYPE_PRINT_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  // A textless token prints no text (TDOM #3, TM19 #6): its text goes to the
  // text-box arch (M15TOKENTEXT) — automatically in the creator, the import
  // and the AI jobs, and migration 0129 moved the stored cards with text
  // there (TODO 4.49 (b), owner decision 5). This box and its scrim are the
  // FALLBACK for a card that carries text on this frame anyway — a variation
  // the user picked by hand (it sticks), an older client's save — so the
  // text is never lost nor set straight on the art. Both renderers draw them
  // only when there is text (hasRulesBoxText).
  rules: {
    rect: { topPct: 60.5, leftPct: 12, widthPct: 76, heightPct: 12 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_LIGHT,
    vAlign: "center",
    font: "body",
    backdropHex: "rgba(10,8,6,0.5)",
  },
  footer: {
    rect: { topPct: 94.0, leftPct: 10, widthPct: 80, heightPct: 3.0 },
    sizePct: 0.016,
    colorHex: INK_LIGHT,
    uppercase: true,
    letterSpacingEm: 0.05,
    font: "display",
  },
  // TODO 4.49 (a): every 2014–19 token prints its P/T on the M15 plate
  // (78.1–93.6 %W × 89.7–94.6 %H of ink, TDOM #3, TM19 #6, TBFZ #1 …), not
  // on the band's edge (MSE's 88.6–94.8 %H rect put the digits into the
  // black border at ~1948 px). M15's slot as a whole: CC's plate box, the
  // value box (4.18), its ink span, size and dark ink; the plate masters are
  // M15's own (m15/pt, and m15artifact/pt on the artifact token below).
  // The plate box alone moves down onto the prints (TOKEN_PLATE_PRINT_DY_PCT):
  // the digits centre in the value box, not the plate's.
  pt: {
    ...M15.pt!,
    plateRect: { ...M15.pt!.plateRect!, topPct: M15.pt!.plateRect!.topPct + TOKEN_PLATE_PRINT_DY_PCT },
  },
};

// M15 Token with a text box — TODO 4.49 (b): Card Conjurer 'Regular
// (Bordered M15)' (packTokenRegularM15.js), re-cut onto the prints by the
// importer (scripts/lib/cc-frames.mjs TOKEN_REGULAR_RECUT: the lower band
// 64 px down). The same arch, title bar, P/T plate and footer as M15TOKEN;
// the window ends at 1404 px (66.9 %H) and the type pill sits 292 px above
// the textless one, over a cream text box (74.2–92.7 %H) that replaces the
// scrim over the art — the prints: TDOM #2 Knight, TM19 #1 Angel, TC17 #9
// Cat Dragon, TXLN #7 / #10 Treasure, TC16 #9 Thopter.
/** How far the text-box token's pill sits above CC's textless one's: 292 px
 *  at HD (1712 → 1420 px, the pill's top outline; the prints' 1420–1422),
 *  in %H. CC's un-moved textless pill: the textless masters' own re-cut
 *  (TOKEN_RECUT_PX) puts M15TOKEN's 8 px lower, which this one ignores. */
const TOKEN_TEXT_PILL_UP_PCT = (292 / 2100) * 100;
/** Twelve 2014–19 text-box prints set the type line's baseline at 1500 px
 *  (the "Token" ink ends 1498–1505, mean 1501.6, Scryfall PNGs at 1500 ×
 *  2100): 8 px higher against the pill than the textless prints' 1800, so
 *  the text rises 8 px at HD after the band moves up with the pill (a
 *  fraction of card WIDTH, dy's unit). */
const TOKEN_TEXT_TYPE_PRINT_DY = -8 / 1500;
const M15TOKENTEXT: FrameProfile = {
  ...M15TOKEN,
  label: "M15 Token, text box",
  // The re-cut window runs 115–1385 × 263–1405 px on the opaque masters
  // (111–1389 × 259–1409 on the see-through `c` and the coloured artifact
  // dresses): TODO 4.53 (e)'s slot, the window with 7.6's overscan
  // (TOKEN_TEXT_ART_SLOT). Until v59: 6.5 / 12 / 87 × 55.2.
  artSlot: TOKEN_TEXT_ART_SLOT,
  // CC's setSymbolBounds (y 0.6743, centre) moved down with the band:
  // centred 70.48 %H on the pill, right edge 92.13 %W as on M15TOKEN. From
  // CC's own box (TOKEN_CC_SYMBOL_RECT), not M15TOKEN's: the re-cut moved
  // CC's pill onto the prints with the symbol, so M15TOKEN's print pass
  // (its symbol 8 px lower on CC's un-moved pill) does not apply here.
  symbolRect: { ...TOKEN_CC_SYMBOL_RECT, topPct: TOKEN_CC_SYMBOL_RECT.topPct - TOKEN_TEXT_PILL_UP_PCT },
  // CC's token band (TOKEN_CC_TYPE_TOP_PCT, centred on CC's textless pill)
  // on this pill, 292 px up (the pill's interior 1424–1530 px), left-aligned
  // from 8.54 %W as on M15TOKEN; the text on CC's pill's print offset
  // (TOKEN_CC_TYPE_PRINT_DY) and 8 px higher to the prints' baseline. From
  // CC's band, not M15TOKEN's: that one rides the textless master's own
  // re-cut (TOKEN_RECUT_PX lower, its dy as much higher), which this master
  // does not have — its own re-cut (TOKEN_REGULAR_RECUT) already put CC's
  // pill on the prints.
  type: {
    ...M15TOKEN.type,
    rect: { ...M15TOKEN.type.rect, topPct: TOKEN_CC_TYPE_TOP_PCT - TOKEN_TEXT_PILL_UP_PCT },
    dy: keepBaseline(0.034, TYPE_SIZE_PCT) + TOKEN_PILL_LIFT_PCT + TOKEN_CC_TYPE_PRINT_DY + TOKEN_TEXT_TYPE_PRINT_DY,
  },
  // CC's rules box (8.6 / 71.43 / 82.8 × 20.48) with its top moved down
  // with the band (1564 px), 5 px inside the drawn box (1559–1947 px) at
  // both ends — CC's ended at 1930, so a centred line sat 5 px above the
  // prints' (their single lines centre on 1751–1753, the drawn box's
  // centre). Dark ink on the cream box, no scrim, the text centred in the
  // box and ONE line centred on it (the prints: "Vigilance" TDOM #2,
  // "Flying" TC17 #9, "This creature is all colors." TWAR #16); two or more
  // lines start at the left (TWAR #6, TM19 #9, TXLN #7). The prints' ink
  // runs x 130–1372: 2 px of padding either side.
  rules: {
    rect: { topPct: 74.48, leftPct: 8.6, widthPct: 82.8, heightPct: 18 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    alignSingleLine: "center",
    font: "body",
    padPx: { x: 2, y: 0 },
  },
  // The P/T: M15TOKEN's slot as is (by the spread) — M15's value box, and
  // CC's plate box 0.13 %H lower (TOKEN_PLATE_PRINT_DY_PCT). The text-box
  // prints put their plate where the textless ones do: on CC's 88.48 %H
  // box the plate sat 4.1 px above TDOM #2 / TM19 #1 / TC16 #9 (2.5 on
  // average over nine text-box prints), 1.4 px after the move.
};

// M15 Token with the TALL text box — TODO 4.55: PipGlyph's own cut of the
// text-box masters (scripts/build-token-tall-frames.mjs, the recipe and its
// measurements in scripts/lib/token-tall.mjs): the window's lower rows, the
// type pill and the box's top edge 238 px higher (TOKEN_TALL_UP_PX), the box
// 238 px taller; the title bar, the arch, the box's bottom, the plate and
// the border exactly M15TOKENTEXT's. The 21 printings: TAKH #1/5/6/12/15,
// THOU #2/3/4/6, TC18 #4/10/19, TSOI #11–16, TDOM #7, TRIX #1, TUST #18 —
// their pills, box tops and window edges 233–241 px above the regular
// box's (median 238), their type line's capitals and baseline 237 px above
// it, their rules centred in the taller box (ink centres 1621–1635 px, the
// drawn box's 1634).
/** TOKEN_TALL_UP_PX in card %H. */
const TOKEN_TALL_UP_PCT = (TOKEN_TALL_UP_PX / 2100) * 100;
const M15TOKENTALL: FrameProfile = {
  ...M15TOKENTEXT,
  label: "M15 Token, tall text box",
  // The window runs 115–1385 × 263–1167 px on the opaque masters (111–1389
  // × 259–1171 on the see-through `c` and the coloured artifact dresses):
  // the text box's slot rule, 238 px shorter (TOKEN_TALL_ART_SLOT).
  artSlot: TOKEN_TALL_ART_SLOT,
  // Everything on the pill rides it: the set symbol's box (centred 59.15
  // %H) and the type band, their dy as on the regular box — the prints set
  // the type line's baseline 237 px above the regular box's (1263 px,
  // eleven prints 1262–1266), within 1 px of the pill's move.
  symbolRect: { ...M15TOKENTEXT.symbolRect!, topPct: M15TOKENTEXT.symbolRect!.topPct - TOKEN_TALL_UP_PCT },
  type: {
    ...M15TOKENTEXT.type,
    rect: { ...M15TOKENTEXT.type.rect, topPct: M15TOKENTEXT.type.rect.topPct - TOKEN_TALL_UP_PCT },
  },
  // The rules box from 5 px inside the drawn box's moved top (1326 px) to
  // the regular box's end (1942 px, 5 px inside its bottom), centred
  // vertically as the prints centre theirs; ONE line still centred on it,
  // the plate still a keep-out (its ink, as on the regular box).
  rules: {
    ...M15TOKENTEXT.rules,
    rect: {
      ...M15TOKENTEXT.rules.rect,
      topPct: M15TOKENTEXT.rules.rect.topPct - TOKEN_TALL_UP_PCT,
      heightPct: M15TOKENTEXT.rules.rect.heightPct + TOKEN_TALL_UP_PCT,
    },
  },
};

// The emblem — TODO 4.52: Card Conjurer 'Planeswalker Emblems'
// (packEmblem.js), the M20 design every emblem since 2019-07-12 prints (TM20
// #11, TFDN #24 / #25, TBLB #30, TDSK #17, TFRA #16). One silver master for
// every colour (CR 114: an emblem is colourless; the emblem kind forces c).
// CC's master sits on the prints as it is (feature registration over those
// six plus TKHM #20 and TAFR #16: the title bar, type bar, box bottom and
// sides within 3 px), so it is imported 1:1 — no re-cut. CC's box runs to
// 1946 px (92.67 %H) like the prints' (1947); 4.52's "90.24 %H" was where
// the spark's tail ends inside it.
/** The emblem's slots, measured on the master and the prints (HD px):
 *  the type pill's interior (between its outlines) and the text box's. */
export const EMBLEM_TYPE_PILL_INTERIOR_PX = { top: 1422, bottom: 1528 };
export const EMBLEM_BOX_INTERIOR_PX = { top: 1556, bottom: 1937 };
/** Scryfall's emblem art_crop box on the card (HD px): a 603 × 576 crop at
 *  72.5 / 124 of the 744 × 1040 scan. */
export const EMBLEM_SCRYFALL_CROP_PX = { x: 146.2, y: 250.4, width: 1215.7, height: 1163.1 };
/** The art window: that box exactly, so the art_crop an import brings is
 *  drawn at the print's own scale and place (owner evidence 2026-09-29: the
 *  box grown up to 232 px, 1.6 % taller and wider, drew the art 1.6–1.8 %
 *  larger than the prints; the registration's best fit is now 1.002 — the
 *  744 × 1040 scan's own 0.16 % stretch). */
const EMBLEM_ART_SLOT: Rect = {
  topPct: (EMBLEM_SCRYFALL_CROP_PX.y / 2100) * 100,
  leftPct: (EMBLEM_SCRYFALL_CROP_PX.x / 1500) * 100,
  widthPct: (EMBLEM_SCRYFALL_CROP_PX.width / 1500) * 100,
  heightPct: (EMBLEM_SCRYFALL_CROP_PX.height / 2100) * 100,
};
/** The name's print offset: the band rule's baseline (193 px) up to the
 *  prints' 190, as a fraction of card WIDTH (dy's unit). */
const EMBLEM_TITLE_PRINT_DY = -3 / 1500;
/** The type line's print offset: the pill-centred band's baseline (1498 px)
 *  up to the prints' 1496. */
const EMBLEM_TYPE_PRINT_DY = -2 / 1500;
/** CC's rules box (82.8 %W) plus 10 px on the right: 129–1381 px. */
const EMBLEM_RULES_WIDTH_PCT = ((1381 - 129) / 1500) * 100;
const EMBLEM: FrameProfile = {
  label: "Emblem",
  // No cost, P/T, loyalty or defense slot: an emblem has none (CR 114).
  hideCost: true,
  // The art window is Scryfall's emblem art_crop box, which IS a crop of the
  // printed card around the spark (603 × 576 px at 72.5 / 124 on the 744 px
  // scans of TFDN #24 / #25 and TDSK #17, matched pixel for pixel at scale
  // 1: 146 / 250 px, 1216 × 1163 at HD), so an imported emblem's art lands
  // where it printed, at its printed size. The spark's clear cut-out is
  // inside it: CC's centre ray (732–767 px across) ran on up to the bar,
  // above the crop, where an art_crop has no pixels; the master's silver
  // closes over its top instead and the ray ends at 251 px (owner decision
  // 2026-09-29; scripts/lib/cc-frames.mjs EMBLEM_RAY_BRIDGE), so no second
  // picture shows there. CC's artBounds (14.2 / 4.96 / 71.6 × 85.48 — a
  // tall box, which blew a landscape art up ~2.3× past the prints') is the
  // under-frame layer: the spark's tail runs on through the type bar and
  // the box as CC's 80 % white (α 204) to 1896 px, and the art shows
  // faintly there, as on the prints.
  artSlot: EMBLEM_ART_SLOT,
  underFrameArt: { rect: { topPct: 4.96, leftPct: 14.2, widthPct: 71.6, heightPct: 85.48 } },
  // M15's 86 px symbol box with the ink fit, in CC's setSymbolBounds (right
  // edge 92.13 %W, centred on 70.43 %H — the pill's centre). The symbol is
  // black on the prints; ours keeps the card's rarity ink (an emblem saves
  // as common — 4.9's E and black symbol come later).
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  symbolRect: { topPct: 70.43 - 4.1 / 2, leftPct: 80.13, widthPct: 12, heightPct: 4.1 },
  // The source's name, white and centred on the dark bar (CC: 8.54 / 5.22 /
  // 82.92 × 5.43, Beleren Small Caps at 0.0381 H = 80 px = TITLE_SIZE_PCT;
  // small caps are 4.8). The band rule sets the baseline at 193 px; the
  // prints' is 190 (the name's last ink row 189 on TFDN #24 / #25, TBLB #30,
  // TDSK #17, TFRA #16 and TKHM #20; 192 on TM20 #11), so the text rises
  // 3 px (EMBLEM_TITLE_PRINT_DY).
  title: {
    rect: { topPct: 5.22, leftPct: 8.54, widthPct: 82.92, heightPct: 5.43 },
    sizePct: TITLE_SIZE_PCT,
    dy: EMBLEM_TITLE_PRINT_DY,
    fit: "measured",
    colorHex: INK_LIGHT,
    weight: 600,
    align: "center",
    font: "display",
    letterSpacingEm: 0.01,
  },
  // "Emblem", left from CC's 8.54 %W on the light pill, in dark ink, fitted
  // to the set symbol's box. The band is the pill's interior
  // (EMBLEM_TYPE_PILL_INTERIOR_PX), whose centre sets the baseline at
  // 1498 px; the prints' "Emblem" ends at 1495–1496 on all eight, so the
  // text rises 2 px (EMBLEM_TYPE_PRINT_DY).
  type: {
    rect: {
      topPct: (EMBLEM_TYPE_PILL_INTERIOR_PX.top / 2100) * 100,
      leftPct: 8.54,
      widthPct: 83.59,
      heightPct: ((EMBLEM_TYPE_PILL_INTERIOR_PX.bottom - EMBLEM_TYPE_PILL_INTERIOR_PX.top) / 2100) * 100,
    },
    sizePct: TYPE_SIZE_PCT,
    dy: EMBLEM_TYPE_PRINT_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  // CC's rules box (8.6 / 74.43 / 82.8 × 17.48), dark ink on the light box,
  // centred vertically, ONE line centred on it (TDSK #17 "Ninjas you control
  // get +1/+1.", TFRA #16) and two or more from the left (TFDN #24, TBLB
  // #30) — 4.49 (b)'s alignSingleLine. The prints' ink starts at 131–134 px
  // and a centred line centres on 751–753 px (TDSK #17, TFRA #16), 10 px
  // right of the drawn box's own centre (its inner lines run 95–1385):
  // CC's box, 1242 px wide, centred ours on 745–748. The rect keeps CC's
  // left edge and runs 10 px further right (1381 px, still inside the box's
  // inner line), which puts a centred line on 751–753 and changes no wrap
  // of the prints' texts. Vertically the lines land within 2 px of the
  // prints' (one, two and three lines).
  rules: {
    rect: { topPct: 74.43, leftPct: 8.6, widthPct: EMBLEM_RULES_WIDTH_PCT, heightPct: 17.48 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    alignSingleLine: "center",
    font: "body",
    padPx: { x: 2, y: 0 },
  },
  // The artist line in the black border under the box (the prints' collector
  // line sits at 1995–2030 px); the brand mark keeps its default place,
  // bottom right in the same border.
  footer: M15.footer,
};

// ---------------------------------------------------------------------------
// The DUNGEON — TODO 4.86 (owner decisions 2026-12-16, Q1–Q12): AFR's
// dungeons (TAFR #20–22, 2021) and CLB's Undercity (TCLB #20, 2022). The
// whole card is a map: a stone surround in one of print's four tones
// (FrameStyle.dungeonTone: the masters dungeon/<c u g b>, Card Conjurer's
// dungeon pack toned onto the prints — scripts/build-dungeon-frames.mjs), a
// dark title pill with the name in white small caps, and under it a 16 × 19
// grid of 80 px cells (110–1390 × 289–1809, the masters' window) holding the
// rooms, laid out from the rules text (lib/cards/dungeon-layout.ts). No type
// line, cost, set symbol, P/T or rarity is printed.
// ---------------------------------------------------------------------------

/** The map's art slot: the masters' window (110–1390 × 289–1809, Card
 *  Conjurer's interior — the grid's) with 2 px to spare each side (TODO
 *  7.6: a slot covers its window), on even px: 108–1392 × 287–1811. The
 *  stone floor (FrameProfile.dungeon.floorPathTemplate) is drawn here, the
 *  same size, when the card has no picture. */
export const DUNGEON_ART_SLOT_PX = { x0: 108, y0: 287, x1: 1392, y1: 1811 } as const;
/** The dark title pill (Card Conjurer's frame.svg: 78–1422 × 89–233). */
export const DUNGEON_PILL_PX = { x0: 78, y0: 89, x1: 1422, y1: 233 } as const;
const DUNGEON_INK = "#111111";
const DUNGEON_PROFILE: FrameProfile = {
  label: "Dungeon",
  // A dungeon has no cost, P/T, set symbol or rarity (CR 202.1b, 309).
  hideCost: true,
  noSetSymbol: true,
  rulesAlignSwitch: false,
  artSlot: {
    leftPct: (DUNGEON_ART_SLOT_PX.x0 / 1500) * 100,
    topPct: (DUNGEON_ART_SLOT_PX.y0 / 2100) * 100,
    widthPct: ((DUNGEON_ART_SLOT_PX.x1 - DUNGEON_ART_SLOT_PX.x0) / 1500) * 100,
    heightPct: ((DUNGEON_ART_SLOT_PX.y1 - DUNGEON_ART_SLOT_PX.y0) / 2100) * 100,
  },
  // The art-window check's seed: a cell's middle (790, 1049 px) — the
  // slot's centre is on the grid line at x 750, where the master's window
  // is the grid's translucent ink, not clear.
  artWindowSeed: { leftPct: (790 / 1500) * 100, topPct: (1049 / 2100) * 100 },
  // The name, white Beleren small caps (TextSlot.smallCaps: capitals at
  // 86 px, the lower-case letters at 0.77 of them — CLB #20's 61 / 47 px),
  // centred in the pill (its rounded ends 28 px in) on print's baseline
  // (191 px on CLB #20; the band rule centres the line in the pill and
  // `dy` puts it there).
  title: {
    rect: {
      leftPct: ((DUNGEON_PILL_PX.x0 + 34) / 1500) * 100,
      topPct: (DUNGEON_PILL_PX.y0 / 2100) * 100,
      widthPct: ((DUNGEON_PILL_PX.x1 - DUNGEON_PILL_PX.x0 - 68) / 1500) * 100,
      heightPct: ((DUNGEON_PILL_PX.y1 - DUNGEON_PILL_PX.y0) / 2100) * 100,
    },
    sizePct: DUNGEON_TITLE_SIZE_PCT,
    fit: "measured",
    colorHex: "#ffffff",
    weight: 600,
    align: "center",
    font: "display",
    letterSpacingEm: TOKEN_ARCH_TITLE_TRACKING_EM,
    smallCaps: 0.77,
  },
  // No type line is printed (Tabak: the word "Dungeon" never appears): the
  // renderers hide the band on a dungeon (hidesTypeLine), so this draws
  // nothing — its rect the stone under the map (1840–1894 px), where the
  // parity suite's "type" region finds the frame alone.
  type: {
    rect: { topPct: (1840 / 2100) * 100, leftPct: 8.54, widthPct: 82.92, heightPct: (54 / 2100) * 100 },
    sizePct: TYPE_SIZE_PCT,
    colorHex: DUNGEON_INK,
    weight: 600,
    font: "display",
  },
  // The rooms' text: the map's layout sets every room's effect through the
  // ONE rules layout from this ceiling down (RULES_SIZE_PX.dungeon); the slot
  // itself draws nothing (FrameProfile.dungeon).
  rules: {
    rect: { leftPct: (110 / 1500) * 100, topPct: (289 / 2100) * 100, widthPct: (1280 / 1500) * 100, heightPct: (1520 / 2100) * 100 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.dungeon),
    colorHex: DUNGEON_INK,
    font: "body",
  },
  dungeon: { textColorHex: DUNGEON_INK, floorPathTemplate: "/frames/dungeon/floor/{key}.png" },
  // The artist — only of the maker's own picture (decision Q6: print's
  // maps credit no one): white in the black border under the stone, at the
  // left where print's collector line starts ("021 T" at 92 px); no line
  // without an artist. The © slot at the right, where print's "™ & ©"
  // line ends (1404 px): the pipglyph.com mark, a clean download's footer
  // text.
  footer: {
    // (Its band centred 10 px above M15's, so the line sits on the © slot's
    // baseline.)
    rect: { topPct: 94.1, leftPct: (92 / 1500) * 100, widthPct: 52, heightPct: 3.2 },
    sizePct: DUNGEON_FOOTER_SIZE_PCT,
    colorHex: INK_LIGHT,
    letterSpacingEm: 0.04,
    font: "display",
    noArtist: "omit",
  },
  copyrightSlot: {
    centerPct: 75,
    endPct: (1404 / 1500) * 100,
    baselinePct: (2014 / 2100) * 100,
    sizePct: DUNGEON_FOOTER_SIZE_PCT,
    colorHex: INK_LIGHT,
    maxWidthPct: 0.4,
  },
};

// ---------------------------------------------------------------------------
// The full-art token design, M20 (2019-07-12) → today — TODO 4.48 / 4.50:
// Card Conjurer's 'Textless', 'Short' and 'Tall' token packs
// (packTokenTextless-1.js, packTokenShort-1.js, packTokenTall-1.js; the
// importer's m20TokenTemplate). The art runs to the 60 px black ring; a name
// pill in the token's colour (89–232 px), a light type pill, and — on the two
// text heights — a translucent box down to the colour strip (1937–1948 px);
// the P/T on M15's plate, the artist line in the bottom border. Three
// printed heights, one design: the type pill's top at 81.0 %H (textless,
// re-cut 5 px onto the prints: M20_TOKEN_TEXTLESS_RECUT), 66.9 (the regular
// box: CC 'Short') and 55.7 (the tall box). New templates, no stored card:
// no layout bump (4.48 "Rollout").
// ---------------------------------------------------------------------------

/** The printed heights of the full-art token (TODO 4.48). */
export type M20TokenHeight = "textless" | "regular" | "tall";

/** The textless master's re-cut (scripts/lib/cc-frames.mjs
 *  M20_TOKEN_TEXTLESS_RECUT, whose `shift` a unit test holds to this): its
 *  type pill 5 px below CC's, where 28 M20+ prints put it. HD px. */
export const M20_TOKEN_TEXTLESS_RECUT_PX = 5;

/** Each height's type pill on its master, HD px (interior rows, inclusive:
 *  below the rim's dark top line, down to the bottom outline). The type band
 *  centres on it; a unit test reads the masters. */
export const M20_TOKEN_PILL_INTERIOR_PX: Readonly<Record<M20TokenHeight, { top: number; bottom: number }>> = {
  textless: { top: 1719 + M20_TOKEN_TEXTLESS_RECUT_PX, bottom: 1829 + M20_TOKEN_TEXTLESS_RECUT_PX },
  regular: { top: 1422, bottom: 1532 },
  tall: { top: 1188, bottom: 1298 },
};

/** The name's ink on the dark pills: white, as printed (CC's title colour). */
const M20_TOKEN_TITLE_INK = "#ffffff";
/** The name's baseline, onto the prints': centred in CC's name box the
 *  line sets it at 194 px; 63 M20+ prints (Scryfall PNGs at 1500 × 2100,
 *  every height) set it at 190 (median; the ink's last full row). A fraction
 *  of card WIDTH (dy's unit): 4 px up at HD, 2 at 750. */
const M20_TOKEN_TITLE_PRINT_DY = -4 / 1500;
/** The type line's baseline per height, onto the prints': the band centres
 *  its line box on the pill (M20_TOKEN_PILL_INTERIOR_PX), which sets the
 *  baseline at 1803 / 1501 / 1267 px; the prints set it at 1797 (28
 *  textless), 1496 (19 regular) and 1261 (16 tall) — medians, ~18 px below
 *  the pill's centre on all three. Whole HD px, as fractions of card WIDTH. */
const M20_TOKEN_TYPE_PRINT_DY: Readonly<Record<M20TokenHeight, number>> = {
  textless: -6 / 1500,
  regular: -5 / 1500,
  tall: -6 / 1500,
};
/** Each height's set-symbol centre, HD px: the prints' (the symbol's ink box
 *  centre inside the pill, medians of 22 / 16 / 14 prints from 2023 on;
 *  Keyrune glyphs differ by set, so the box centre, not the ink, is what a
 *  frame fixes). CC's setSymbolBounds centres are 1772 + the 5 px re-cut
 *  (1777), 1475 and 1241. */
export const M20_TOKEN_SYMBOL_CENTRE_PX: Readonly<Record<M20TokenHeight, number>> = {
  textless: 1775,
  regular: 1476,
  tall: 1241.5,
};
/** The P/T digits sit 3.5 px higher on the M20 prints than M15's value box
 *  sets them (the digits' ink box, 14 / 12 / 28 regular / tall / textless
 *  prints with a P/T: +3.5 px median at HD), on M15's plate, which the
 *  prints put where CC's box does (its profile within ±1 px). An em of the
 *  value's 0.05 W (75 px at HD) size, on top of M15's valueDyEm. */
const M20_TOKEN_PT_PRINT_DY_EM = -3.5 / 75;

/** Card %H of an HD px row (2100 px card). */
const hdRowPct = (px: number) => (px / 2100) * 100;

/** The name band's box, HD px: CC's name box (109.62 + 114.03 px) on whole
 *  px at both bake targets — even HD rows, so the 750 px bake's box is whole
 *  px too (55 + 57). A unit test holds every full-art token to it. */
export const M20_TOKEN_TITLE_BOX_PX = { top: 110, height: 114 } as const;

/** CC's set-symbol box (0.12 W × 0.041 H — M15's 86 px box, layout v32),
 *  its right edge at CC's 92.13 %W (setSymbolBounds x 0.9213,
 *  right-anchored), centred where the prints centre theirs
 *  (M20_TOKEN_SYMBOL_CENTRE_PX). */
function m20TokenSymbolRect(height: M20TokenHeight): Rect {
  return { topPct: hdRowPct(M20_TOKEN_SYMBOL_CENTRE_PX[height]) - 2.05, leftPct: 80.13, widthPct: 12, heightPct: 4.1 };
}

/** The type band on a pill: its interior, left from CC's 8.54 %W to the
 *  symbol box's right edge (92.13 %W; the measured fit keeps
 *  TYPE_SYMBOL_GAP_PCT before the glyph's ink), dark ink. The band centres
 *  its line box on the pill, and `dy` sets the baseline where the prints
 *  do (M20_TOKEN_TYPE_PRINT_DY). */
function m20TokenTypeSlot(height: M20TokenHeight): TextSlot {
  const { top, bottom } = M20_TOKEN_PILL_INTERIOR_PX[height];
  return {
    rect: { topPct: hdRowPct(top), leftPct: 8.54, widthPct: 83.59, heightPct: hdRowPct(bottom + 1 - top) },
    sizePct: TYPE_SIZE_PCT,
    dy: M20_TOKEN_TYPE_PRINT_DY[height],
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  };
}

/** The name pill's ink (4.48): white on the blue, black, red, green, gold
 *  and colourless pills and on every artifact template's silver pill; dark
 *  on the white pill (TFDN #6 / #27). Keyed by frame master. */
const M20_TOKEN_TITLE_INK_DARK_ON: InkByColorKey = { w: { colorHex: INK_DARK } };

/** The regular box (CC 'Short'): the base the other heights spread. */
const M20TOKENTEXT: FrameProfile = {
  label: "Token, text box",
  hideCost: true,
  // CC artBounds 4 / 2.86 / 92 × 89.53 (the black ring's inner edge, 60 px,
  // to the colour strip), with 7.6's overscan: the clear window runs
  // 60–1439 × 60–1936 px on every master.
  artSlot: { topPct: 2.8, leftPct: 3.9, widthPct: 92.2, heightPct: 89.6 },
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  symbolRect: m20TokenSymbolRect("regular"),
  // CC's name box (x 0.0854, y 0.0522, 0.8292 × 0.0543 — the name pill's
  // interior, 104–217 px), centred, the M15 name size (CC 0.0381 H =
  // TITLE_SIZE_PCT); Beleren Small Caps waits for 4.8. Its rows snapped to
  // whole px at BOTH bake targets (M20_TOKEN_TITLE_BOX_PX: 110 + 114 px at
  // HD, 55 + 57 at 750): CC's 109.62 + 114.03 px put the band's edges
  // between pixels, and the browser and Satori round a fractional box
  // differently — the preview's name sat 2 px above the 750 bake's (1 px
  // on the arch token's whole-px box). The bake's baseline is unchanged.
  title: {
    rect: {
      topPct: hdRowPct(M20_TOKEN_TITLE_BOX_PX.top),
      leftPct: 8.54,
      widthPct: 82.92,
      heightPct: hdRowPct(M20_TOKEN_TITLE_BOX_PX.height),
    },
    sizePct: TITLE_SIZE_PCT,
    dy: M20_TOKEN_TITLE_PRINT_DY,
    fit: "measured",
    colorHex: M20_TOKEN_TITLE_INK,
    inkByColorKey: M20_TOKEN_TITLE_INK_DARK_ON,
    weight: 600,
    align: "center",
    font: "display",
    letterSpacingEm: 0.01,
  },
  type: m20TokenTypeSlot("regular"),
  // The translucent box (1548–1936 px on every master), 7 px inside its top
  // and 2 px inside its bottom, CC's 8.6 / 82.8 %W across (CC's rules y
  // 74.24 %H, 17.67 %H tall, sat 11 px inside the top and 6 px inside the
  // bottom): dark ink, the block centred in the box, ONE line centred on it
  // (TFDN #7 "Flying", TFDN #30 "This token can't block."), two or more from
  // the left (TFDN #27). The prints centre their block 2 px lower than the
  // box's middle (single lines and the regular prints' multi-line blocks,
  // 15 prints: our block 2–3 px high in the drawn box's middle), so the rect
  // sits 2 px below it.
  rules: {
    rect: { topPct: hdRowPct(1555), leftPct: 8.6, widthPct: 82.8, heightPct: hdRowPct(1934 - 1555) },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    alignSingleLine: "center",
    font: "body",
    padPx: { x: 2, y: 0 },
  },
  // The artist line in the bottom border, as on M15.
  footer: M15.footer,
  // M15's P/T slot: CC's plate box (the token packs' bounds 0.7573 / 0.8848
  // / 0.188 × 0.0733 — where the prints put the plate: its profile within
  // ±1 px on 63 prints), the 4.18 value box, its ink span and dark ink; the
  // digits 3.5 px higher, as the M20 prints set them.
  pt: { ...M15.pt!, valueDyEm: (M15.pt!.valueDyEm ?? 0) + M20_TOKEN_PT_PRINT_DY_EM },
};

/** The textless height (no box): `textless` hides the rules, flavour and
 *  watermark — the card keeps its text, and the Text step says so — and
 *  `textlessTypeLine` keeps the type pill's line (TFDN #6). */
const M20TOKEN: FrameProfile = {
  ...M20TOKENTEXT,
  label: "Token",
  symbolRect: m20TokenSymbolRect("textless"),
  type: m20TokenTypeSlot("textless"),
  textless: true,
  textlessTypeLine: true,
};

/** The tall box's rules rect, HD px: 1326–1922, 596 px — the fullest tall
 *  prints' text block (TLCI #17 / TBIG #7 Map: eight lines at 9 pt, ink
 *  1335–1920; no tall print sets more), on even rows so the 750 px bake's
 *  box is whole px too, centred 1 px above the box's middle (1314–1936).
 *  Calibrated on the tall prints set at 9 pt with our line breaks (TBIG #7,
 *  TBLB #11 / #21, TLCI #17, TDRC #2, TMKC #5; Scryfall PNGs at 1500 × 2100,
 *  2026-09-29): centred on the box's middle our first and last baselines sat
 *  +2 / +2.5 px below theirs (median); here +0.5 / +1. The 1319–1932 rect
 *  let a text run right up to the box's top edge (TBLB #9, squeezed into
 *  eight lines), where the prints keep ≥ 20 px. */
export const M20_TOKEN_TALL_RULES_PX = { top: 1326, bottom: 1922 } as const;
/** The tall box closes the gaps between abilities before its text shrinks
 *  (TextSlot.paragraphGapMinPx): TBLB #5 Warren Warleader prints its modes
 *  and reminder at 9 pt with 10–13 px gaps, where the standard 24 px ran its
 *  last line into the P/T plate and stepped it down to 70 px. */
export const M20_TOKEN_TALL_PARAGRAPH_GAP_MIN_PX = 10;

/** The tall box (TLCI #17 Map, TBLB #5): the pill at 55.7 %H, the box
 *  1314–1936 px, the rules rect M20_TOKEN_TALL_RULES_PX (CC's rules 63.03
 *  %H, 28.75 %H tall), its paragraph gaps squeezed before a size step
 *  (M20_TOKEN_TALL_PARAGRAPH_GAP_MIN_PX). */
const M20TOKENTALL: FrameProfile = {
  ...M20TOKENTEXT,
  label: "Token, tall text box",
  symbolRect: m20TokenSymbolRect("tall"),
  type: m20TokenTypeSlot("tall"),
  rules: {
    ...M20TOKENTEXT.rules,
    rect: {
      topPct: hdRowPct(M20_TOKEN_TALL_RULES_PX.top),
      leftPct: 8.6,
      widthPct: 82.8,
      heightPct: hdRowPct(M20_TOKEN_TALL_RULES_PX.bottom - M20_TOKEN_TALL_RULES_PX.top),
    },
    paragraphGapMinPx: M20_TOKEN_TALL_PARAGRAPH_GAP_MIN_PX,
  },
};

/** An artifact token template (4.50): the silver pills take white name ink
 *  on every colour, and the plates are M15's artifact set (CC's silver
 *  m15PTa for colourless — TEOC #14 Golem — the colour's plate on a
 *  coloured one, TDSK #7 Toy, TMOC #25 Gremlin). */
function m20ArtifactToken(profile: FrameProfile, label: string): FrameProfile {
  const title: TextSlot = { ...profile.title };
  delete title.inkByColorKey;
  return {
    ...profile,
    label,
    title,
    pt: { ...profile.pt!, plateAssetPathTemplate: "/frames/m15artifact/pt/{color}.png" },
  };
}

// M15 Snow (Kaldheim/Coldsnap frosty frame) and M15 Devoid (Eldrazi washed-out
// colorless frame) share the M15 geometry exactly — same title/art/type/text
// regions and the same painted P/T plate — so they're straight clones with a
// different frame PNG. Their plates are light (silver/pale), so the dark M15
// ink reads on them unchanged.
//
// Card Conjurer's M15 title bar (frames swap 4.4) ends higher, with a darker
// bottom bevel, than the MSE bar the band was tuned on: pips centred in the
// band (7.8 %H) sat 0.5–0.7 % of the card height below six real printings
// (owner review 2026-09-25). Lift them 0.55 %H on the CC-framed profiles —
// NOT on M15 itself, whose geometry the older MSE-framed families spread.
// The same profiles put the type line on the prints' baseline
// (CC_M15_TYPE_DY, layout v32) and the art on CC's window (CC_M15_ART_SLOT,
// layout v35).
//
// Layout v61 (TODO 3.34 + the 2023 pip move, owner 2026-10-22: "match
// current cards") puts the cost row where CURRENT print draws it. Measured
// 2026-10-21 on 308 Scryfall PNGs against our own bakes of the same names and
// costs, both read by one circle fit, each print registered on its own title
// bar's outline (docs/FRAMES.md "The cost row as printed since 2023"):
//   - the centre: 4.6 px lower than v24–v60's on June-2023+ prints (+4.58 ±
//     0.05 on every 4- and 5-pip cost; the median of 77 cards), ~1 px lower
//     on 2014–April 2023 prints (scans, ± 2) — so the stored bake's discs
//     move down 5 px, onto 157.0 px at HD, and an older card now sits ≈ 4 px
//     below its own print;
//   - the disc 70 px, the pitch 78, the large pip 84 (CC_M15_COST_DISC_PCT:
//     the same on both eras — only the place moved in 2023);
//   - the row's right end 2 px further right (the last disc ends at 1385;
//     1384.4–1385.4 on 2023+ prints, 1383 drawn) — CC_M15_COST_DX moves the
//     discs only, never the name's room.
// The disc and the nudge right are whole HD px. The lift is not, on
// purpose: the bake lays the 70 px disc out on Satori's whole px (the band's
// centre 163.8 − 35 = 128.8 → 129) and moves it by the whole px nearest the
// lift (−7: discs on 122–192, centred on 157.0), while the preview places it
// at the exact fraction; −6.6 puts the preview's disc within 0.4 px of the
// bake's (the parity check, tests/parity), where −7 left it 0.8 px high.
const CC_M15_COST_DY = -6.6 / 1500;
const CC_M15_COST_DX = 2 / 1500;
/** The cost row of every Card Conjurer-framed M15 profile (36 templates):
 *  disc, lift and right-end nudge — one spread, so no profile takes one
 *  without the others. */
const CC_M15_COST = {
  costSizePct: CC_M15_COST_DISC_PCT,
  costDy: CC_M15_COST_DY,
  costDx: CC_M15_COST_DX,
} as const satisfies Pick<FrameProfile, "costSizePct" | "costDy" | "costDx">;
const M15ARTIFACT: FrameProfile = {
  ...M15,
  label: "M15 Artifact",
  ...CC_M15_COST,
  artSlot: CC_M15_ART_SLOT,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15artifact/pt/{color}.png" },
};
/** The Vehicle plate's digits (TODO 4.5c): white, as every printed Vehicle
 *  sets them on its brown plate. */
const VEHICLE_PT_INK = "#ffffff";
const M15SNOW: FrameProfile = {
  ...M15,
  label: "M15 Snow",
  ...CC_M15_COST,
  artSlot: CC_M15_ART_SLOT,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15snow/pt/{color}.png" },
};

/** Where the art runs under see-through frames: from the black border's
 *  inner edge (TODO 4.17a, layout v35) — 55.5–1444.5 × 56.7–2016 px. The
 *  see-through body of CC's colourless M15 / devoid / token / planeswalker
 *  masters starts at the border's inner edge, 58–59 px in (α 7–89 between the
 *  border and the title bar); v24's 4/4/92 × 92 started 84 px down and left
 *  a 25 px #101015 band above every such title bar. The prints' border ends
 *  2.69–2.88 %H down and 3.76–4.16 %W in (BFZ #10/#15/#57, OGW #13, TBFZ
 *  #1/#2, DOM #1, M21 #1, STX #4, measured 2026-09-29), so this starts at or
 *  outside every one of them; the bottom stays at 96 %, under the opaque
 *  bottom border. The art-window check (lib/frames/art-window.ts) holds it
 *  to the window and the whole see-through body with 0.05 % to spare. */
const UNDER_FRAME_RECT: Rect = { topPct: 2.7, leftPct: 3.7, widthPct: 92.6, heightPct: 93.3 };
/** The station frame's inks (TODO 4.27a): black text on every key, WHITE
 *  digits on the black plate (255 on 21 of 21 prints; owner round 54). */
/** The station frame's picture (TODO 4.27a): the under-frame rect, 3 px
 *  wider — our cut field ends at column 1444 on the right (the M15 masters'
 *  border is 2 px thinner there than on the left), so the rect that covers
 *  it with the art-window check's 0.05 % to spare ends at 1447.5 px, as far
 *  under the right border as it starts under the left one (55.5 / 58). */
const STATION_ART_RECT: Rect = { ...UNDER_FRAME_RECT, widthPct: 92.8 };
const STATION_INKS = { textColorHex: "#000000", digitColorHex: "#ffffff" } as const;
/** The leveler frame (TODO 4.5e): black text, the arrows' labels and the
 *  plates' digits dark as M15's plates' (every print). */
const LEVELER_INKS = { textColorHex: INK_DARK, digitColorHex: INK_DARK } as const;
/** The leveler's BASE P/T (TODO 4.5e): M15's slot on the TOP band's plate,
 *  which the master paints (no plate asset) — the digits' ink centred on
 *  1416 px on print (lib/cards/leveler.ts LEVELER.ptTops), the face from
 *  1182 to 1384 px (Card Conjurer's plate sheet). The level bands' P/Ts are
 *  the same slot moved down (lib/cards/leveler-layout.ts). */
const LEVELER_PT: StatSlot = (() => {
  const slot: StatSlot = {
    ...M15.pt!,
    rect: { ...M15.pt!.rect, topPct: (LEVELER.ptTops[0] / 2100) * 100 },
    inkSpanPct: { leftPct: (LEVELER.ptInk.x0 / 1500) * 100, rightPct: (LEVELER.ptInk.x1 / 1500) * 100 },
  };
  delete slot.plateAssetPathTemplate;
  delete slot.plateRect;
  return slot;
})();
/** The mutate frame (TODO 4.7's mutate): ONE picture from the window's top
 *  to the band's foot, as wide as the see-through type bar (x 92–1409, y
 *  1186–1581 on the masters, with the art window check's spare) — the
 *  window, the type bar and the band show the same crop, as print runs one
 *  continuous painting under them (`underFrameArt.artSlot` = the rect: the
 *  station frames' and m15pw/c's one-picture rule; #862's check: a second,
 *  separately cropped layer jumped at the window's foot). */
const MUTATE_UNDER_ART_RECT: Rect = { topPct: 11.2, leftPct: 6.0, widthPct: 88.13, heightPct: 64.25 };
/** The prototype frame (TODO 4.7): black text on the band, white digits on
 *  its plate (every print: BRO #34 to MH3 #120). */
const PROTOTYPE_INKS = { textColorHex: INK_DARK, digitColorHex: "#ffffff" } as const;
/** The prototype frame's MAIN P/T (TODO 4.7): M15's slot on the artifact's
 *  silver plate whatever the band's colour — every prototype prints its own
 *  P/T on the artifact plate (BRO #34–#292, MH3 #120): the frame's own plate
 *  folder holds m15artifact/pt/c under every key (scripts/build-prototype-
 *  frames.mjs), as the borderless light box's does. */
const PROTOTYPE_PT: StatSlot = { ...M15.pt!, plateAssetPathTemplate: "/frames/prototype/pt/{color}.png" };
/** A profile without its corner P/T slot (the station frame: the plate is
 *  drawn on a tier, never in the corner). */
function withoutPt(profile: FrameProfile): FrameProfile {
  const rest = { ...profile };
  delete rest.pt;
  return rest;
}
// Devoid re-dresses the M15 frame; the Eldrazi type bar sits 0.1% higher
// than the plain frame's and the set symbol lives in its own box
// (production override 2026-07-14, folded 2026-09-25).
const M15DEVOID: FrameProfile = {
  ...M15,
  label: "M15 Devoid (Eldrazi)",
  ...CC_M15_COST,
  artSlot: CC_M15_ART_SLOT,
  // Every devoid frame is see-through (CC text box alpha ~179): the art
  // runs under the whole frame like printed devoid cards (4.17).
  underFrameArt: { rect: UNDER_FRAME_RECT },
  pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15devoid/pt/{color}.png" },
  type: { ...M15.type, rect: { ...M15.type.rect, topPct: 56.4 }, dy: CC_M15_TYPE_DY },
  symbolRect: { topPct: 56.2, leftPct: 80.2, widthPct: 12, heightPct: 5.2 },
};

// M15 Borderless — the 2019+ borderless frame (frames plan 4.32; Card
// Conjurer 'Borderless (Alt)', packBorderless.js @2fcddba, frames bucket
// only). The art runs to the card's top and side edges (CC artBounds 0/0/100
// × 92.24) under dark translucent bars and text box (the box is RGBA
// 0,0,0,128, baked into the master), above an opaque black bottom bar that
// carries the artist line and the brand mark (the default placement lands
// in it). CC's text bounds are its regular M15 bounds (title y 5.22, type y
// 56.64, rules 63.03 h 28.75), so the measured M15 slots carry over, with
// CC's white ink on the title, type line, rules and P/T. The set symbol
// keeps M15's inline place: right edge 92.2, centred 59.1 (CC 92.13 /
// 59.10). The P/T plate is the pack's own 274 × 140 (CC bounds 1146/1861 on
// 1500 × 2100 = 76.4/88.62/18.27 × 6.67, its native 1.96 aspect); the
// digits keep M15's box (CC's pt box 79.28/90.2/13.67 × 3.72) and may use
// the plate's face from 1188 px (past the lit bevel) to 1394 px (the shaded
// bevel), measured on the digits' rows of the plates. Colourless is CC's
// see-through C frame: the art is under it already, so no underFrameArt.
// The cost gets the Card Conjurer lift (CC mana y 0.0613, as on M15). The
// set symbol wears the prints' white keyline (SET_SYMBOL_KEYLINE): a
// common's #0f0f12 ink vanished on the dark type bar (owner evidence
// 2026-09-26).
const BORDERLESS_INK = "#ffffff";
const M15BORDERLESS: FrameProfile = {
  ...M15,
  label: "M15 Borderless",
  ...CC_M15_COST,
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 92.24 },
  title: { ...M15.title, colorHex: BORDERLESS_INK },
  type: { ...M15.type, colorHex: BORDERLESS_INK, dy: CC_M15_TYPE_DY },
  // The default rules padding, not M15's print margins (layout v33): the
  // translucent box is drawn differently.
  rules: { ...M15.rules, colorHex: BORDERLESS_INK, padPx: undefined },
  pt: {
    ...M15.pt!,
    plateRect: { topPct: 88.62, leftPct: 76.4, widthPct: 18.27, heightPct: 6.67 },
    inkSpanPct: { leftPct: 79.2, rightPct: 92.93 },
    colorHex: BORDERLESS_INK,
    plateAssetPathTemplate: "/frames/m15borderless/pt/{color}.png",
  },
};
// …and its artifact dress: CC's A frame for a colourless artifact (with
// the pack's artifact plate), the colour frames for a coloured one — a
// borderless frame has no body for 4.16's artifact interior, and the prints
// (FDN #295, FRA #327) wear the colour's bars. Same geometry.
const M15BORDERLESSARTIFACT: FrameProfile = {
  ...M15BORDERLESS,
  label: "M15 Borderless Artifact",
  pt: { ...M15BORDERLESS.pt!, plateAssetPathTemplate: "/frames/m15borderlessartifact/pt/{color}.png" },
};
// …and its LIGHT box (TODO 4.37, owner approval 2026-11-30): Card Conjurer's
// 'Borderless' pack (packGenericShowcase.js, groupShowcase-5.js:48; frames
// bucket only) — the same bars, box, pinline, bottom bar and fins as the
// dark frame, pixel for pixel (CC's two packs share one geometry and one
// Pinline mask), with the title bar, the type bar and the text box a LIGHT
// translucent fill — the pack's white toned onto print (owner decision
// 2026-12-01, BORDERLESS_LIGHT_PRINT_TONES): 203 / 211 / 231, the bars at
// α 0.90 (230, the pack's own), the box at α 0.89 (226; the pack's 191) —
// and the pinline in the card's colour (scripts/lib/cc-frames.mjs
// borderlessLightLayers). Print sets that look on its light borderless
// double-faced fronts — Delver SLD #722, Esika / Avacyn / Bloodline Keeper
// SLD #1155–1157 — and the ZNR / KHM pathways: the same light fill on every
// colour, dark ink on the name, the type line and the rules, and M15's own
// light silver P/T plate at M15's place (the plate's ink 1157–1416 ×
// 1865–1990 px at HD; the prints 1160–1415 × 1862–1987). So the profile is
// the dark frame's, slot for slot, with M15's ink and plate: no set-symbol
// keyline (a light bar, as on M15), the plate CC's regular silver artifact
// plate under every key (`m15borderlesslight/pt/<key>`, m15PTA's bytes).
const BORDERLESS_LIGHT_PT: NonNullable<FrameProfile["pt"]> = {
  ...M15.pt!,
  plateAssetPathTemplate: "/frames/m15borderlesslight/pt/{color}.png",
};
const M15BORDERLESSLIGHT: FrameProfile = {
  ...M15BORDERLESS,
  label: "M15 Borderless Light Box",
  setSymbolKeyline: undefined,
  title: { ...M15BORDERLESS.title, colorHex: M15.title.colorHex },
  type: { ...M15BORDERLESS.type, colorHex: M15.type.colorHex },
  rules: { ...M15BORDERLESS.rules, colorHex: M15.rules.colorHex },
  pt: BORDERLESS_LIGHT_PT,
};
// …and its nonbasic land (frames plan 4.34): the same pack and geometry —
// the land prints' title bar, type bar and text box sit where the spells'
// do (outline rows 88–89 / 222, 1167 / 1300 and 1950 px at HD on 14
// borderless land prints and 5 spells, 2026-09-29) — with the land's
// tinted type bar and box in the master (scripts/lib/cc-frames.mjs
// borderlessLandLayers) and M15 Land's anatomy: no cost, and the rules
// centred in the box (M15's vAlign, kept). The name keeps the borderless
// band (8.5–92.2 %W): with no pips the prints set a long name across it
// (Meduseld, Golden Hall of Edoras LTC #361). A land creature prints on
// the borderless plates (m15borderless's, in the land's colour key).
// ONE rules line starts at the box's left, like M15's (no alignSingleLine;
// owner round 15, 2026-09-29): the only non-SLD borderless nonbasic lands
// that print a single line, the ZNR / KHM pathways (#284, #286, #290,
// #293: "{T}: Add {X}."), start it 35 px inside the box, 142–147 px at HD,
// with ~900 px of room on its right. Only Secret Lair centres one — the
// artifact lands SLD #300–304, ink centred on 748–756 px.
const M15BORDERLESSLAND: FrameProfile = {
  ...M15BORDERLESS,
  label: "M15 Borderless Land",
  hideCost: true,
};

// M15 Borderless Planeswalker — the light borderless walker (frames plan
// 4.33; Card Conjurer 'Borderless' planeswalker pack, packPlaneswalker
// Borderless.js @2fcddba, frames bucket only; 199 of the 245 non-showcase
// borderless walker printings, e.g. Oko ELD #271, Basri Ket M21 #280). Card
// Conjurer's regular planeswalker master with the frame body and border
// taken away: the same title bar (57–211 px), type bar (1160–1313 px),
// ability window (x 180–1383, from 1315 px), badge rim and shield, over art
// that runs to the top and side edges (CC artBounds 0/0/100 × 91.53) down to
// an opaque black bottom bar from 1922 px, with fins up the side edges from
// ~80 % H. So m15pw's anatomy carries over whole (4.19 / 3.13 — the rail,
// the rows sized by their text, the detached cost, M15's type slot, the
// footer and brand mark in the bottom bar), with the full-bleed art slot and
// the master's own shield (cut out of each master like m15pw's, loyalty/, and
// drawn above the stripes). The rows are Card Conjurer's NEUTRAL light
// stripes (versionPlaneswalker.js: white at 0.608, #a4a4a4 at 0.706), as the
// light prints show them (Oko ELD #271: a white row, then a grey one) — not
// m15pw's cream, which 4.19 still owes the bordered frame. Dark ink on the
// light bars and rows, as on m15pw. Printings with `inverted` rows (dark
// stripes, white ink: Ashiok WOE #297) resolve to this frame as `nearest`
// (owner decision 2026-09-26).
const BORDERLESS_PW_STRIPE_A = "rgba(255,255,255,0.608)";
const BORDERLESS_PW_STRIPE_B = "rgba(164,164,164,0.706)";
/** The borderless walkers' anatomy (4.5b b1, through walkerAnatomy): the
 *  CC shield cut from their own masters, the neutral stripes, and the plain
 *  box on the first stripe's light ground — a walker whose text isn't
 *  ability rows, another card forced onto the frame, and a walker with NO
 *  ability text (owner round 15, 2026-09-29): the window is a see-through
 *  cut-out, never left showing the bare art. The editor still shows its
 *  hint rows there (as on m15pw). */
function borderlessWalker(plateAssetPathTemplate: string) {
  return walkerAnatomy({
    shield: ccWalkerShield(plateAssetPathTemplate),
    stripes: { a: BORDERLESS_PW_STRIPE_A, b: BORDERLESS_PW_STRIPE_B },
    badgeTextHex: WALKER_BADGE_TEXT_HEX,
    maxSizePct: WALKER_MAX_SIZE_PCT,
    rulesBackdropHex: BORDERLESS_PW_STRIPE_A,
    rulesBackdropWhenEmpty: true,
  });
}
const M15BORDERLESSPW_WALKER = borderlessWalker("/frames/m15borderlesspw/loyalty/{color}.png");
const M15BORDERLESSPWTALL_WALKER = borderlessWalker("/frames/m15borderlesspwtall/loyalty/{color}.png");
const M15BORDERLESSPW: FrameProfile = {
  ...M15PW,
  label: "M15 Borderless Planeswalker",
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 91.53 },
  rules: { ...M15PW.rules, ...M15BORDERLESSPW_WALKER.rulesPatch },
  loyaltyRows: M15BORDERLESSPW_WALKER.loyaltyRows,
  loyalty: M15BORDERLESSPW_WALKER.loyalty,
};
// Extended Art Planeswalker — TODO 4.5b b2 (owner 2026-09-29: follow Card
// Conjurer's 'Extended Art' planeswalker pack, packPlaneswalkerBoxTopper.js
// @2fcddba, and the prints — PUMA #U2 Karn Liberated and #U10 Liliana of the
// Veil, the only extended-art walker printings Scryfall lists). The pack's
// masters are m15pw's drawing (the bottom bar from row 1996 the same bytes,
// the shield's box and the box's foot within 8 levels on > 99 % of their
// pixels) with the art window open to the side edges between the title
// bar's border (row 222) and the type bar (row 1175), and both bars
// see-through over the art: the frosted title bar keeps m15pw's dark name,
// the dark type bar takes the white type line (the pack's `color: 'white'`,
// as extendedart's) and the white set-symbol keyline the dark bars wear.
// The art slot is the pack's artBounds (0 / 3.62 / 100 × 88: rows 76–1924,
// under both bars and the ability window). The rows are the borderless
// walkers' NEUTRAL stripes (4.33's light prints, owner 2026-09-29), with the
// plain box on the first stripe's ground — the window is a cut-out over the
// art, as the borderless walker's. Everything else — the cost row, the
// name, the set symbol's box, the rail, the shield cut from each master
// (loyalty/), the footer — is m15pw's, so it is in the M15 family.
const EXTENDEDARTPW_WALKER = borderlessWalker("/frames/extendedartpw/loyalty/{color}.png");
const EXTENDEDARTPW: FrameProfile = {
  ...M15PW,
  label: "Extended Art Planeswalker",
  artSlot: { topPct: 3.62, leftPct: 0, widthPct: 100, heightPct: 88 },
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  type: { ...M15PW.type, colorHex: "#ffffff" },
  rules: { ...M15PW.rules, ...EXTENDEDARTPW_WALKER.rulesPatch },
  loyaltyRows: EXTENDEDARTPW_WALKER.loyaltyRows,
  loyalty: EXTENDEDARTPW_WALKER.loyalty,
};
/** How far Card Conjurer's TALL planeswalker masters draw the type bar and
 *  the ability window above the regular ones: the type bar's top edge at
 *  1022 px vs 1160 px on every colour of both packs (CC type y 0.4967 vs
 *  0.5625, first ability 0.5581 vs 0.6239, set symbol 0.5234 vs 0.5891), as
 *  a percent of the card's height. */
export const TALL_WALKER_SHIFT_PCT = (138 / 2100) * 100;
// …and its tall twin (Card Conjurer 'Tall Borderless', packPlaneswalker
// TallBorderless.js): the same master with the type bar and the ability
// window's top 138 px higher, for four ability rows (Teferi, Master of Time
// M21 #281; Liliana, Dreadhorde General FDN #359; Ajani, Sleeper Agent DMU
// #375). The title, rail, shield, bottom bar and footer stay put; the type
// slot, the set symbol and the rules box's top move up with the bar.
const M15BORDERLESSPWTALL: FrameProfile = {
  ...M15BORDERLESSPW,
  label: "M15 Borderless Planeswalker, tall",
  type: {
    ...M15BORDERLESSPW.type,
    rect: { ...M15BORDERLESSPW.type.rect, topPct: M15BORDERLESSPW.type.rect.topPct - TALL_WALKER_SHIFT_PCT },
  },
  symbolRect: {
    ...M15BORDERLESSPW.symbolRect!,
    topPct: M15BORDERLESSPW.symbolRect!.topPct - TALL_WALKER_SHIFT_PCT,
  },
  rules: {
    ...M15BORDERLESSPW.rules,
    rect: {
      ...M15BORDERLESSPW.rules.rect,
      topPct: M15BORDERLESSPW.rules.rect.topPct - TALL_WALKER_SHIFT_PCT,
      heightPct: M15BORDERLESSPW.rules.rect.heightPct + TALL_WALKER_SHIFT_PCT,
    },
  },
  // Its own walker anatomy: the same rows and backdrop as the regular
  // borderless walker, the shield cut from the tall masters.
  loyaltyRows: M15BORDERLESSPWTALL_WALKER.loyaltyRows,
  loyalty: M15BORDERLESSPWTALL_WALKER.loyalty,
};
// The BORDERED planeswalker's tall twin (TODO 4.7's tall walker, the
// prerequisite of 5.13f): Card Conjurer's 'Tall' planeswalker pack
// (packPlaneswalkerTall.js) — m15pw's drawing with the type bar and the
// ability window's top TALL_WALKER_SHIFT_PCT higher, for four printed
// ability rows or more, as the prints set them (Teferi, Master of Time M21
// #75; Liliana, Dreadhorde General WAR #97; The Wandering Emperor NEO #42).
// The title bar, the barrel window's top, the rail, the shield, the foot
// and the bottom bar are m15pw's rows; the type slot, the set symbol and the
// rules box's top move up with the bar (the tall borderless walker's
// rule), and its walker anatomy is m15pw's — the cream stripes and
// backdrop, the shield cut from its own masters. The rows pick it
// (lib/cards/walker-row-twins.ts WALKER_ROW_TWINS), never a pick.
const M15PWTALL_WALKER = walkerAnatomy({
  shield: ccWalkerShield("/frames/m15pwtall/loyalty/{color}.png"),
  stripes: { a: "rgba(244,238,226,0.78)", b: "rgba(229,221,202,0.78)" },
  badgeTextHex: WALKER_BADGE_TEXT_HEX,
  maxSizePct: WALKER_MAX_SIZE_PCT,
  rulesBackdropHex: "rgba(244,238,226,0.72)",
});
const M15PWTALL: FrameProfile = {
  ...M15PW,
  label: "M15 Planeswalker, tall",
  // The art fills the window from m15pw's top to under the box (m15pw's
  // slot). Its centre (1066 px) falls on the type bar the tall walker moved
  // up to 1022–1176 px, so the art-window check is told where the window
  // is — the middle of the barrel window (616 px), as on the sketch walker.
  artWindowSeed: { leftPct: 50, topPct: (616 / 2100) * 100 },
  type: { ...M15PW.type, rect: { ...M15PW.type.rect, topPct: M15PW.type.rect.topPct - TALL_WALKER_SHIFT_PCT } },
  symbolRect: { ...M15PW.symbolRect!, topPct: M15PW.symbolRect!.topPct - TALL_WALKER_SHIFT_PCT },
  rules: {
    ...M15PW.rules,
    ...M15PWTALL_WALKER.rulesPatch,
    rect: {
      ...M15PW.rules.rect,
      topPct: M15PW.rules.rect.topPct - TALL_WALKER_SHIFT_PCT,
      heightPct: M15PW.rules.rect.heightPct + TALL_WALKER_SHIFT_PCT,
    },
  },
  loyaltyRows: M15PWTALL_WALKER.loyaltyRows,
  loyalty: M15PWTALL_WALKER.loyalty,
};

// Alpha Land — the 1993 frame's land variant ({color}lcard from
// magic-agclassic.mse-style, re-cut by the same build-alpha-frames.mjs):
// agclassic's opening and text layout, a land treatment and no cost. Its
// lines follow the land print (7 LEA/LEB basics): pinstripe, art-box border
// and text-box ring are dark · colour · dark in the land's colour, the art
// border OUTSIDE the non-land outline (art box 145–1356.5 × 189.5–1172; type
// band 1172–1249; text box 187–1318 × 1249–1854.5, ring 12–17 px; strip
// 1854.5–1984.5). Its frame is the same brown land texture on every colour
// key (strip ≈ #7e6657), so the "Illus." line and a P/T print in the one
// silver on all seven. The name and "Land" keep the dark ink: the land print
// letters them silver too, but on our brown the silver reads no better
// (≈ 2.8 : 1 against the dark ink's 3.1), so like red and green they stay
// dark (owner decision 2026-09-25: silver name and type line on the black
// frame only).
const ALPHA_LAND_INK: InkByColorKey = Object.fromEntries(
  (["w", "u", "b", "r", "g", "c", "m"] as const).map((k) => [
    k,
    { colorHex: ALPHA_SILVER_MID, shadowCss: ALPHA_EMBOSS },
  ]),
);
const ALPHALAND: FrameProfile = {
  ...AGCLASSIC,
  label: "Alpha Land",
  hideCost: true,
  // One brown land frame for every colour: no artifact card (Alpha printed
  // no artifact land, and MSE has no artifact land card).
  artifactMasterKeys: undefined,
  // The land's brown is neither the black frame nor the artifact card.
  title: { ...AGCLASSIC.title, inkByColorKey: undefined },
  // The band 5 px lower than agclassic's, clear of the wider art border (the
  // set symbol with it); "Land" prints on the basics a pixel under the
  // other cards' type line (baseline 1228 px), so the text's `dy` gives
  // back four of the five.
  type: {
    ...AGCLASSIC.type,
    rect: { ...AGCLASSIC.type.rect, topPct: 55.35 },
    dy: (ALPHA_TYPE_DY_PX - 4) / 1500,
    inkByColorKey: undefined,
  },
  footer: { ...AGCLASSIC.footer!, inkByColorKey: ALPHA_LAND_INK },
  pt: { ...AGCLASSIC.pt!, inkByColorKey: ALPHA_LAND_INK },
};

// ---------------------------------------------------------------------------
// Retro (1997) — the pre-8th-Edition "old border" as the ORIGINAL cards
// printed it, Mirage 1996 → Scourge 2003 (TODO 4.10a, layout v46; owner
// 2026-10-07: the originals, not the 2021+ reprints). The name and type line
// sit directly on the frame (no plates), the P/T in the frame's bottom-right
// corner, a centred two-line footer under the text box.
//
// MASTERS: the frames bucket. Seven keys are Card Conjurer's Seventh drawing
// re-cut edge by edge and toned region by region onto the prints, gold is
// the MSE artwork cut with the same edge map (scripts/lib/seventh-1997.mjs;
// docs/FRAMES.md "The 1997 frame"). Every px below is the 1500 × 2100
// master's; every text measure is the prints' (lib/cards/typography.ts
// RETRO_*; 54 prints for baselines and centres).
//
// INK (104 prints, no exception): name, type line, P/T and artist line are
// WHITE (≈ #f0f3ef) with a hard black drop shadow on EVERY frame colour,
// white included — right / down at HD: name + 5 / + 3 px, type line
// + 4.5 / + 3.3, artist line + 3.5 / + 3.5, P/T about twice the name's
// (+ 6.7 / + 5.7). The shadows are per-key ink entries, never the band's own
// `shadowCss`: a band-level shadow would emboss the pips beside the name.
//
// FOOTER (era design D1 / D2): the centred layout of Exodus 1998 on —
// `Illus. <artist>` in MPlantin over the © slot (`copyrightSlot`), whose
// printed ink is black on the white frame and white on every other from
// Mercadian Masques 1999. PipGlyph prints no Wizards line: the slot holds
// the pipglyph.com mark on display (off the border on this pair) and a
// clean download's footer text.
//
// SYMBOLS (4.24): `symbolStyle: "1997"` — flat 73 px discs, the 1997 tap.
// ---------------------------------------------------------------------------
/** The 1997 prints' white ink and its drop shadow's black. */
const RETRO_WHITE = "#f0f3ef";
const RETRO_SHADOW_HEX = "#181311";
const RETRO_KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
/** White ink with a hard shadow `dxPx` right and `dyPx` down at `sizePx`
 *  (HD px), in em so both renderers scale it — one entry per master. */
function retroInk(sizePx: number, dxPx: number, dyPx: number): InkByColorKey {
  const em = (px: number) => Number((px / sizePx).toFixed(4));
  const shadowCss = `${em(dxPx)}em ${em(dyPx)}em 0 ${RETRO_SHADOW_HEX}`;
  return Object.fromEntries(RETRO_KEYS.map((k) => [k, { colorHex: RETRO_WHITE, shadowCss }]));
}
/** The 1997 masters' art window (4.10a): 175–1326 × 208–1136 px on every key
 *  of both templates (the re-cut puts the pack's one window on the prints';
 *  the MSE gold's is cut onto the same edges), covered with ≥ 0.05 % of the
 *  card to spare: 174–1328 × 206.6–1137.8 px. */
const RETRO_ART_SLOT: Rect = { topPct: 9.84, leftPct: 11.6, widthPct: 76.934, heightPct: 44.34 };
/** The © slot: centred on the artist line's centre (748 px), baseline at
 *  1976 px; black on the white frame, white elsewhere (the late prints'
 *  rule, Mercadian Masques 1999 on). */
const RETRO_COPYRIGHT: CopyrightSlot = {
  centerPct: 49.87,
  baselinePct: (1976 / 2100) * 100,
  sizePct: RETRO_COPYRIGHT_SIZE_PCT,
  font: "body",
  colorHex: RETRO_WHITE,
  inkByColorKey: { w: { colorHex: INK_DARK } },
  darkMarkKeys: ["w"],
  maxWidthPct: 0.5,
};
const RETRO: FrameProfile = {
  flavorDivider: false,
  label: "Retro (1997)",
  symbolStyle: "1997",
  costSizePct: RETRO_COST_DISC_PCT,
  artSlot: RETRO_ART_SLOT,
  // The band: from the name's start (166 px on the prints) to the last cost
  // disc's end (1383 px), centred on the discs' row (137 px). The name's
  // baseline is the prints' 163 px: `dy` lowers the text alone.
  title: {
    rect: { topPct: 4.224, leftPct: 10.87, widthPct: 81.33, heightPct: 4.6 },
    sizePct: RETRO_TITLE_SIZE_PCT,
    colorHex: RETRO_WHITE,
    inkByColorKey: retroInk(71, 5, 3),
    weight: 600,
    font: "display",
    fit: "measured",
    dy: 3.4 / 1500,
  },
  // MPlantin, the printed face: baseline 1229 px, starting at 162 px; the
  // band is centred between the art ring and the text box (1204.5 px) for
  // the set symbol, the text lowered onto its baseline by `dy`.
  type: {
    rect: { topPct: 55.5, leftPct: 10.53, widthPct: 79.47, heightPct: 3.714 },
    sizePct: RETRO_TYPE_SIZE_PCT,
    colorHex: RETRO_WHITE,
    inkByColorKey: retroInk(67, 4.5, 3.3),
    font: "body",
    fit: "measured",
    dy: 6.1 / 1500,
  },
  // ONE rules box for seven masters whose printed text boxes differ (the
  // re-cut is per key): it fits the smallest — inside the trim ring of every
  // outlined box (175–1325 × 1276–1846 px across both templates), clear of
  // green's ragged plank and black's burnt rim. 183–1317 × 1270–1846 with
  // the default 9 / 18 px padding sets the text in 192–1308 px, the pack's
  // own text column.
  rules: {
    rect: { topPct: 60.476, leftPct: 12.2, widthPct: 75.6, heightPct: 27.43 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
  },
  // Line 1: "Illus. <artist>", centred on 748 px, baseline 1933 px; its box
  // ends before the widest P/T's ink (1160 px), so a long credit takes its
  // "…" there.
  footer: {
    rect: { topPct: 89.69, leftPct: 22.4, widthPct: 54.93, heightPct: 3.2 },
    sizePct: RETRO_ARTIST_SIZE_PCT,
    colorHex: RETRO_WHITE,
    inkByColorKey: retroInk(58, 3.5, 3.5),
    align: "center",
    prefix: "Illus. ",
    font: "body",
  },
  copyrightSlot: RETRO_COPYRIGHT,
  // White with the heavier shadow, baseline 1963 px, set against a fixed
  // RIGHT edge as the prints set it: every value's ink ends at 1364–1370 px
  // — a one-digit pair covers 1253–1367 (centre 1309, 54 prints), and a
  // two-digit one grows to the LEFT at the same size (NEM #116 10/10
  // 1160–1370, MIR #315 12/12 1164–1364, LGN #130 13/13 1170–1368, P02 #35
  // 11/11: digits 59–61 px tall on all four). The rect's right edge is the
  // digits' ink end plus Beleren's right bearing (3.9 px at 86). The corner
  // is free from the artist line's box (1160 px): a value whose ink would
  // pass it shrinks ("10/10", wider in Beleren than in the prints' face, to
  // 97 %; "100/100" to two thirds). The hard shadow (+ 6.7 px) stays 39 px
  // short of the outer bevel (1413 px).
  pt: {
    rect: { topPct: 89.31, leftPct: 77.36, widthPct: 14, heightPct: 5.6 },
    align: "end",
    endKerned: true,
    inkSpanPct: { leftPct: 77.47, rightPct: 94.2 },
    sizePct: RETRO_PT_SIZE_PCT,
    colorHex: RETRO_WHITE,
    shadowCss: `${(6.7 / 86).toFixed(4)}em ${(5.7 / 86).toFixed(4)}em 0 ${RETRO_SHADOW_HEX}`,
    weight: 700,
  },
};

// Retro land — the 1997 land frame: the same geometry, no mana cost. `c` is
// the plain land (the orange box of Fifth Edition 1997 on), w–g the basics'
// coloured boxes, `m` a stand-in that is never ticked (4.6h). One brown land
// frame under every key's footer: the © slot is white on all seven.
const RETROLAND: FrameProfile = {
  ...RETRO,
  label: "Retro Land",
  hideCost: true,
  copyrightSlot: { ...RETRO_COPYRIGHT, inkByColorKey: undefined, darkMarkKeys: undefined },
};

// ---------------------------------------------------------------------------
// Retro, 2021 reprints (TODO 4.10e; owner 2026-12-05) — the 1997 frame as
// its REPRINTS print it, Time Spiral Remastered 2021 → today, defined by the
// newest family (Ravnica Remastered, Modern Horizons 3, Innistrad
// Remastered): the originals' layout, lettering and ink — so every text
// slot is RETRO's — in the reprints' colours, on their shape.
//
// MASTERS: the frames bucket. Card Conjurer's Seventh drawing (the
// reprints' own) re-cut edge by edge onto the 2024 prints, as drawn but for
// blue, black and gold, which are toned onto them (scripts/lib/
// seventh-reprint.mjs; docs/FRAMES.md "The 1997 frame's reprint look").
// `c` is the 2024 COLOURLESS (Eldrazi) frame; a colourless ARTIFACT paints
// the artifact frame `a` (artifactMasterKeys).
//
// What differs from RETRO, measured on 46 prints of the 2024 family:
//   - the art window: 173.3–1328.0 × 210.3–1136.5 px (the frame 2.5 px
//     wider a side than the originals', the window's top 2 px lower);
//   - the name sits 5 px lower, the type line 4 px and the P/T 6 px higher
//     (white-ink rows: name baseline 168 against 163, type line 1225
//     against 1229, P/T 1956 against 1962; the artist line within 1 px).
// No white border (no reprint prints one), no two-colour gold (one gold
// card, as the originals).
// ---------------------------------------------------------------------------
/** The reprint masters' art window (173.3–1328.0 × 210.3–1136.5 px on every
 *  key of both templates), covered with ≥ 0.05 % of the card to spare. */
const RETRO_REPRINT_ART_SLOT: Rect = { topPct: 9.9667, leftPct: 11.4933, widthPct: 77.1, heightPct: 44.1952 };
const RETROREPRINT: FrameProfile = {
  ...RETRO,
  label: "Retro (2021 reprints)",
  artSlot: RETRO_REPRINT_ART_SLOT,
  artifactMasterKeys: { c: "a" },
  title: { ...RETRO.title, dy: (3.4 + 5) / 1500 },
  type: { ...RETRO.type, dy: (6.1 - 4) / 1500 },
  pt: { ...RETRO.pt!, rect: { ...RETRO.pt!.rect, topPct: RETRO.pt!.rect.topPct - (6 / 2100) * 100 } },
};
// Retro land, 2021 reprints: the land frame of the same masters — `c` the
// plain land's orange box, w–g the basics' coloured boxes, `m` a stand-in
// never ticked; no mana cost.
const RETROLANDREPRINT: FrameProfile = {
  ...RETROREPRINT,
  label: "Retro Land (2021 reprints)",
  hideCost: true,
  artifactMasterKeys: undefined,
  copyrightSlot: { ...RETRO_COPYRIGHT, inkByColorKey: undefined, darkMarkKeys: undefined },
};

// ---------------------------------------------------------------------------
// Modern border (2003) — the frame of Eighth Edition 2003 → Journey into Nyx
// 2014 as its LATER drawing printed it (Champions of Kamigawa 2004 on; TODO
// 4.10b; owner 2026-10-07: the artwork swapped in the same sweep as the text
// fix). A light beveled frame with a title bar, a type bar and a separate
// beveled P/T box bottom-right (a real plate PNG, like M15).
//
// MASTERS: the frames bucket. Card Conjurer's 8th drawing re-cut onto the
// prints with one piecewise-linear map per axis and toned region by region
// through the pack's own masks (scripts/lib/eighth-2003.mjs; docs/FRAMES.md
// "The 2003 frame"). Every px below is the 1500 × 2100 master's; every text
// measure is the prints' (lib/cards/typography.ts MODERN_*; 79 prints).
//
// INK: name, type line and P/T are black with NO shadow on every colour
// (the bars and the plate are light even on the black frame). The footer —
// the brush, the artist and the line under it — is black on white, blue,
// red, green, gold and the artifact frame and WHITE on the black frame and
// on every land (4.23a's map, layout v44).
//
// FOOTER (era design D2): the prints' two left-aligned lines — the brush
// and the artist over the © line. The brush is our own path
// (`footerBrush`, lib/cards/footer-brush.ts: the MSE masters had one
// painted in, Card Conjurer's have none); PipGlyph prints no Wizards line:
// the slot under it (`copyrightSlot`, set from its left end) holds the
// pipglyph.com mark on display (off the border on this pair) and a clean
// download's footer text.
//
// SYMBOLS (4.24): `symbolStyle: "2003"` — 66 px cost discs with a black
// shadow 6 px down and 2 px to the left, flat pips in the rules text, the
// modern tap.
//
// Names, type lines, P/T and the artist are Beleren Bold: the prints' Matrix
// Bold is not in the repo and is not being added (owner 2026-10-07).
// ---------------------------------------------------------------------------
// Placement constants tuned on real bakes against the prints' rows (the
// retro-style `dy`: the text alone moves, its band stays the bar's face).
const MODERN_TYPE_DY = 2 / 1500;
const MODERN_FOOTER_TOP_PCT = 91.33;
const MODERN_PT_TOP_PCT = 89.52;
/** The plate's box: the pack draws its 322 × 176 image at 1084–1406 ×
 *  1847–2023 px, where its outline covers 1114–1373 × 1875–1990.5; moved and
 *  scaled (× 1.0127 / × 1.005) onto the printed outline. */
const MODERN_PLATE_RECT: Rect = { topPct: (1852.9 / 2100) * 100, leftPct: (1082.2 / 1500) * 100, widthPct: (326.1 / 1500) * 100, heightPct: (177.1 / 2100) * 100 };
/** The 2003 frame's footer where the prints set it in WHITE (TODO 4.23a,
 *  layout v44): on the black frame and on every land. Eighth Edition →
 *  Journey into Nyx print the footer black on white, blue, red, green, gold
 *  and the artifact frame, and white on black (M12 #81: #fcfdf8) and on
 *  lands (M12 #224: #f9fcf9) — Card Conjurer's pack8th.js encodes the same
 *  rule. No shadow: the prints have none. */
const MODERN_FOOTER_WHITE = "#ffffff";
const MODERN_KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
/** `modernland`'s footer ink: one brown land frame under the artist line on
 *  all seven colour keys, so all seven print white. */
const MODERN_LAND_FOOTER_INK: InkByColorKey = Object.fromEntries(
  MODERN_KEYS.map((k) => [k, { colorHex: MODERN_FOOTER_WHITE }]),
);
/** The © slot (4.10b): from 128 px (under the brush), baseline 2015 px, in
 *  the footer's printed ink — dark on every `modern` master but the black
 *  one. Where the line is dark the mark takes that ink, flat (the brand's
 *  single-ink treatment); a clean download's footer text runs to 1095 px,
 *  short of the P/T box (1112 px). */
const MODERN_COPYRIGHT: CopyrightSlot = {
  centerPct: 50,
  startPct: (128 / 1500) * 100,
  baselinePct: (2015 / 2100) * 100,
  sizePct: MODERN_COPYRIGHT_SIZE_PCT,
  font: "body",
  colorHex: INK_DARK,
  inkByColorKey: { b: { colorHex: MODERN_FOOTER_WHITE } },
  darkMarkKeys: ["w", "u", "r", "g", "c", "m"],
  maxWidthPct: 967 / 1500,
};
const MODERN: FrameProfile = {
  flavorDivider: false,
  label: "Modern border (2003)",
  symbolStyle: "2003",
  costSizePct: MODERN_COST_DISC_PCT,
  // The cost row: its last disc ends at 1370 px, the discs on rows 140–205
  // (the rect's middle is 172.4 px; 84 prints, CHK 2004 → JOU 2014, by a circle fitted to the shadow's
  // outer arc — black against the bar on every colour: radius 33.4 px,
  // lowest point row 211.9, left-most 1302.0 px; the disc's own edges, where
  // it stands clear of its bar: rows 139.7–206.7, ending at 1369.9 px,
  // centre 172.8 ± 1.4 — 6.5 px below the middle of the bar's face, ours
  // 6.8).
  costRect: { topPct: 5.9, leftPct: 52.333, widthPct: 39, heightPct: 4.62 },
  // The set symbol: its right end at 1366 px, centred on the type bar's
  // face (row 1240).
  symbolRect: { topPct: 57.1, leftPct: 79.07, widthPct: 12, heightPct: 3.9 },
  // The masters' window is 130–1370 × 252–1161 px (the artifact frame's and
  // the gold land's a pixel or two larger: 129–1371 × 249–1163), covered
  // with ≥ 0.05 % of the card to spare: 127.5–1372.5 × 247.5–1164.5 px.
  artSlot: { topPct: 11.786, leftPct: 8.5, widthPct: 83, heightPct: 43.667 },
  // The name: starts at 133 px, baseline 198.5 px (the band is the title
  // bar's face, 121–218 px; `dy` lowers the text alone). Before the detached
  // cost it shrinks to fit (fitTitleBand).
  title: {
    rect: { topPct: 5.762, leftPct: 8.733, widthPct: 82.533, heightPct: 4.62 },
    sizePct: MODERN_TITLE_SIZE_PCT,
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    fit: "measured",
  },
  // The type line: starts at 151 px, baseline 1264 px; the band is the type
  // bar's face (1196–1284 px) up to the set symbol's box.
  type: {
    rect: { topPct: 56.952, leftPct: 9.933, widthPct: 68.133, heightPct: 4.19 },
    sizePct: MODERN_TYPE_SIZE_PCT,
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    fit: "measured",
    dy: MODERN_TYPE_DY,
  },
  // The text box's face is 130–1370 × 1314–1904 px; the prints start their
  // lines at 153 px (79 prints, sd 2.3) and keep the same margin on the
  // right. 144–1356 × 1318–1900 with the default 9 / 18 px padding sets the
  // text in 153–1347 px.
  rules: {
    rect: { topPct: 62.762, leftPct: 9.6, widthPct: 80.8, heightPct: 27.714 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
  },
  // Line 1: the artist, mixed case, from 235 px (after the brush), baseline
  // 1967 px; its box ends before the P/T box (1112 px), so a long credit
  // takes its "…" there.
  footer: {
    rect: { topPct: MODERN_FOOTER_TOP_PCT, leftPct: 15.533, widthPct: 57.733, heightPct: 3 },
    sizePct: MODERN_ARTIST_SIZE_PCT,
    colorHex: INK_DARK,
    // White on the black frame, as the prints (4.23a). `c` stays dark: on
    // `modern` it is the artifact frame, whose print is black.
    inkByColorKey: { b: { colorHex: MODERN_FOOTER_WHITE } },
    prefix: "",
    font: "display",
  },
  // The brush before the artist: 118–227 × 1946–1969 px on every print.
  footerBrush: { rect: { topPct: (1946 / 2100) * 100, leftPct: (118 / 1500) * 100, widthPct: (109 / 1500) * 100, heightPct: (23 / 2100) * 100 } },
  copyrightSlot: MODERN_COPYRIGHT,
  // The P/T box is a separate beveled plate (the pack's own, 322 × 176),
  // drawn at `plateRect` so its outline lands on the printed box
  // (1112.5–1374.8 × 1880.8–1996.9 px; the MSE plate was drawn 17 px too
  // flat). The prints CENTRE every value on 1258 px — the plate's face,
  // right of the outline's centre by its left bulge — at ONE size, digits
  // 1901–1959 px: M12 #1 5/5 1203–1312, CON #121 10/10 1168–1349, WWK #57
  // 13/13 1170–1349, RTR #140 15/15 1177–1343, RAV #191 9/14 1181–1332.
  // The face on the digits' rows is 1134–1367 px: a longer value shrinks to
  // that rather than print over the bevel.
  pt: {
    rect: { topPct: MODERN_PT_TOP_PCT, leftPct: 77.267, widthPct: 13.333, heightPct: 4.762 },
    plateRect: MODERN_PLATE_RECT,
    inkSpanPct: { leftPct: 75.6, rightPct: 91.13 },
    sizePct: MODERN_PT_SIZE_PCT,
    colorHex: INK_DARK,
    weight: 700,
    plateAssetPathTemplate: "/frames/modern/pt/{color}.png",
  },
};

/** The ten pair master keys in printed order (TWO_COLOR_PAIRS,
 *  lib/cards/frame-reference-registry.ts — a unit test holds the two
 *  together; this file may not import that module's values). */
const OLD_FRAME_PAIR_KEYS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"] as const;

/** A profile whose ten pair masters print master `from`'s ink (TODO 4.6h):
 *  every per-master ink entry of `from` — name, type line, footer, P/T, the
 *  © slot — is repeated for the pair keys, and the mark is dark on them
 *  where it is dark on `from`. A slot without an entry for `from` keeps its
 *  own colour on the pairs, as on `from`. */
function withPairInk(profile: FrameProfile, from: FrameMasterKey): FrameProfile {
  const inked = (map: InkByColorKey | undefined): InkByColorKey | undefined => {
    const entry = map?.[from];
    return map && entry ? { ...map, ...Object.fromEntries(OLD_FRAME_PAIR_KEYS.map((k) => [k, entry])) } : map;
  };
  const slot = <T extends { inkByColorKey?: InkByColorKey }>(s: T | undefined): T | undefined =>
    s && s.inkByColorKey ? { ...s, inkByColorKey: inked(s.inkByColorKey) } : s;
  const copyright = profile.copyrightSlot;
  return {
    ...profile,
    title: slot(profile.title)!,
    type: slot(profile.type)!,
    footer: slot(profile.footer),
    pt: slot(profile.pt),
    copyrightSlot: copyright && {
      ...slot(copyright)!,
      darkMarkKeys: copyright.darkMarkKeys?.includes(from) ? [...copyright.darkMarkKeys, ...OLD_FRAME_PAIR_KEYS] : copyright.darkMarkKeys,
    },
  };
}

/** The 1997 frame's white border (TODO 4.30): the masters' black border is
 *  73 px at the sides, 82 px on top and 81 px below on thirteen of the
 *  fourteen masters of both templates (the MSE gold is 74 / 71 / 80 / 81:
 *  the keyline is drawn, so it is 3 px there too) — and the white of 36
 *  prints (5ED, 6ED, 7ED, ATH, BRB, BTD, DKM) ends at 73.6 / 73.4 px, 81.9
 *  and 80.8. Keyline: 3.1 px on 5ED / 6ED and the box sets, 3.9 on 7ED. */
const RETRO_WHITE_BORDER: WhiteBorderSlot = { insetPx: { top: 82, right: 73, bottom: 81, left: 73 }, keylinePx: 3 };
/** The 2003 frame's: the masters' black border is 70–71 px on every edge of
 *  all 34 masters, and the white of the 9ED prints ends at 70.5 px on all
 *  four (12 prints; the 8ED scans sit up to 8 px off-centre). Keyline:
 *  3.9 px on 9ED, 4.3 on 8ED. */
const MODERN_WHITE_BORDER: WhiteBorderSlot = { insetPx: { top: 70, right: 70, bottom: 70, left: 70 }, keylinePx: 4 };
/** The 1993 frame's white border (TODO 4.30b; owner 2026-12-09: UNLIMITED,
 *  the Alpha drawing with a white border — never Revised, Fourth Edition or
 *  Chronicles, other drawings). Measured on 49 2ED scans (scripts/lib/
 *  white-border-1993.mjs): the white ends 86.7 px in on top, 84.6 below,
 *  71.2 on the left and 70.3 on the right; a dark grey line ≈ 7 px wide
 *  runs OUTSIDE the frame; and the frame — the Alpha drawing, at its size —
 *  sits ≈ 5 px LOWER on the card than on the Alpha / Beta prints the
 *  masters are cut to (its own top edge 93.5 px from the card's against
 *  88.4, its bottom 94 px from the bottom against 99.4).
 *  So on a white-bordered card the frame moves 6 px DOWN (`frameDyPx`,
 *  even: 3 px at 750), and the masters' black border — 87 / 77 / 98 / 78 px
 *  (top / right / bottom / left) on all fifteen — is then 93 / 77 / 92 /
 *  78: the white runs to 7 px short of it (86 / 70 / 85 / 71) and the line
 *  is those 7 px, in Unlimited's grey. */
const ALPHA_WHITE_BORDER: WhiteBorderSlot = {
  insetPx: { top: 86, right: 70, bottom: 85, left: 71 },
  keylinePx: 7,
  keylineHex: WHITE_BORDER_1993_LINE_HEX,
  frameDyPx: 6,
  // An import draws it only from an Unlimited printing (printed_border_
  // unlimited): every other white printing lands here black, as before.
  importedOnlyFrom: "unlimited",
};
/** The 1997 frame's GOLD border (TODO 4.69): the World Championship decks of
 *  1997–2002 print no keyline — the gold meets the frame's edge as the black
 *  does — so the gold covers the masters' black border with its
 *  anti-aliased edge pixel: 82 px on top, 81 below (black to 79, a
 *  near-black pixel at 80), 74 at the sides (black to 72, a dark edge pixel
 *  at 73, which left in place would be a 1 px line no print has). The MSE
 *  gold master's softer edge (74 / 71 / 80 / 81) is covered the same way.
 *  lib/cards/gold-border.ts has the measurements. */
const RETRO_GOLD_BORDER: GoldBorderSlot = { insetPx: { top: 82, right: 74, bottom: 81, left: 74 } };
/** The 2003 frame's (WC03, WC04), both templates: black to 69 on every
 *  edge of every master and a soft edge two pixels wide — 70 and 71, 15–65 %
 *  of the way to the frame's colour (the land frame's bottom a pixel lower:
 *  71 near-black) — so the gold runs to 72 all round, and the frame's first
 *  pixel inside it is its own colour. On the prints the gold runs straight
 *  into the frame, ending where the black of the same card's black-bordered
 *  printing ends. */
const MODERN_GOLD_BORDER: GoldBorderSlot = { insetPx: { top: 72, right: 72, bottom: 72, left: 72 } };
/** The old frames' SILVER border (TODO 4.78): Unglued (1997) and Unhinged
 *  (2003) print the white border's black keyline inside the silver (the
 *  luma between the silver and the frame dips to 32–50 on 1997 and to 13–21
 *  on 2003, as a white card's keyline does) — so the white border's own
 *  geometry, in silver. */
const RETRO_SILVER_BORDER: SilverBorderSlot = { shape: "ring", ...RETRO_WHITE_BORDER };
const MODERN_SILVER_BORDER: SilverBorderSlot = { shape: "ring", ...MODERN_WHITE_BORDER };
/** The 2015 frame's (Unstable, Unsanctioned): the traced shape — the black
 *  border eroded by 4 px, the bottom border left black on its foot
 *  (scripts/build-silver-border-path.mjs). The same on m15, m15artifact and
 *  m15land: their borders trace within a pixel of each other. */
const M15_SILVER_BORDER: SilverBorderSlot = { shape: "m15" };

// Modern land — the 2003 land frame: the same geometry, no mana cost. `c` is
// the plain land, w–g the basics' coloured frames, `m` the gold land. One
// brown land frame under every key's footer: the footer and the © slot are
// white on all seven (4.23a).
const MODERNLAND: FrameProfile = {
  ...MODERN,
  label: "Modern Land",
  hideCost: true,
  footer: { ...MODERN.footer!, inkByColorKey: MODERN_LAND_FOOTER_INK },
  copyrightSlot: { ...MODERN_COPYRIGHT, colorHex: MODERN_FOOTER_WHITE, inkByColorKey: undefined, darkMarkKeys: undefined },
};

// ---------------------------------------------------------------------------
// The futureshifted frame (TODO 4.15; `future`, `futureland`) — Future
// Sight 2007's: the art in a round window, the cost down its left arc, the
// type icon in a disc at the top left, a see-through type bar, the footer
// set against the P/T plate on the RIGHT (owner 2026-12-05: the 2007
// originals are the reference; the 2024 Mystery Booster 2 redrawing is a
// follow-up).
//
// MASTERS: the frames bucket. Card Conjurer's 'Future Shifted' drawing
// re-cut onto the 2007 prints and toned region by region
// (scripts/lib/future-2007.mjs; docs/FRAMES.md "The Future Sight frame").
// Every px below is the 1500 × 2100 master's; every text measure the
// prints' (lib/cards/typography.ts FUTURE_*).
//
// INK: the name, the type line, the P/T, the footer and the type icon are
// DARK on the white frame and the artifact frame (`c`) and LIGHT on blue,
// black, red, green and gold — no shadow (FUT #31 / #167 against #61 / #91
// / #122 / #153). On the land frame the name and type line are dark on the
// tan bars and the footer, P/T and icon light (FUT #175–#180).
//
// The art shows through the title bar's lower half, the type bar and the
// top of the text box (the window's circle runs under all three on every
// print): the slot is the masters' whole see-through region.
//
// Names, type lines, P/T and the artist are Beleren Bold (the prints'
// Matrix Bold is not in the repo, owner 2026-10-07).
// ---------------------------------------------------------------------------
const FUTURE_LIGHT = "#f3f1ea";
/** The light ink's dark twin on the white frame, the lilac colourless frame
 *  (`c`, TODO 4.15b: FUT #115) and the artifact frame (`a`, the master a
 *  colourless artifact paints — `c` until 4.15b). */
const FUTURE_DARK_KEYS: InkByColorKey = { w: { colorHex: INK_DARK }, c: { colorHex: INK_DARK }, a: { colorHex: INK_DARK } };
/** The lilac colourless frame's picture (TODO 4.15b): Ghostfire's frame is
 *  SEE-THROUGH everywhere inside the black border (the field α 0.6, the
 *  bars and box 0.9–0.95), so its art is ONE picture under the whole frame
 *  — the border's inner edge (70.8–1429.0 × 71.4–2028.6 px on print; the
 *  master's translucent pixels reach 70–1431 × 70–2031) with the art-window
 *  check's 0.05 % to spare: 69–1432 × 68–2033. */
const FUTURE_UNDER_RECT: Rect = { topPct: (68 / 2100) * 100, leftPct: (69 / 1500) * 100, widthPct: (1363 / 1500) * 100, heightPct: (1965 / 2100) * 100 };
/** The sockets of the 2007 prints' cost: circles fitted to 16 prints'
 *  pips (FUT #25 #29 #31 #52 #61 #83 #91 #122 #124 #153 #167, MB2 #137
 *  #138 #175 #191, PF25 #15 for the fourth to sixth — the 2024 redrawing's
 *  geometry is the same), centres in HD px. */
const FUTURE_COST_ARC: CostArcSlot = {
  sockets: [
    [239, 348],
    [183, 480],
    [161, 628],
    [159, 782],
    [188, 942],
    [280, 1092],
  ].map(([x, y]) => ({ xPct: (x / 1500) * 100, yPct: (y / 2100) * 100 })),
  discPct: FUTURE_COST_DISC_PCT,
};
/** The type icon: the master's disc at 95–175 × 100–180 px (its ring
 *  87–182 × 94–186), the glyph 60 px of ink. */
const FUTURE_TYPE_ICON: TypeIconSlot = {
  rect: { topPct: (100 / 2100) * 100, leftPct: (95 / 1500) * 100, widthPct: (80 / 1500) * 100, heightPct: (80 / 2100) * 100 },
  sizePct: 64 / 1500,
  colorHex: FUTURE_LIGHT,
  inkByColorKey: { w: INK_DARK, c: INK_DARK, a: INK_DARK },
};
/** The © slot: right-aligned at 1108 px, baseline 1979 px, in the footer's
 *  ink; a clean download's footer text runs no further left than 408 px. */
const FUTURE_COPYRIGHT: CopyrightSlot = {
  centerPct: 50,
  endPct: (1108 / 1500) * 100,
  baselinePct: (1979 / 2100) * 100,
  sizePct: FUTURE_COPYRIGHT_SIZE_PCT,
  font: "body",
  colorHex: FUTURE_LIGHT,
  inkByColorKey: FUTURE_DARK_KEYS,
  darkMarkKeys: ["w", "c", "a"],
  maxWidthPct: 700 / 1500,
};
const FUTURE: FrameProfile = {
  flavorDivider: false,
  label: "Futureshifted (2007)",
  symbolStyle: "future",
  costSizePct: FUTURE_COST_DISC_PCT,
  costArc: FUTURE_COST_ARC,
  typeIcon: FUTURE_TYPE_ICON,
  // The colourless key (TODO 4.15b): `c` is the pack's lilac colourless
  // frame (FUT #115 Ghostfire), SEE-THROUGH — one picture under the whole
  // frame; a colourless ARTIFACT paints the artifact frame `a` (FUT #167 /
  // #168, the bytes `c` held until 4.15b) and its plate, so every stored
  // colourless card — an artifact: the kind gate refused any other — draws
  // exactly as before.
  artifactMasterKeys: { c: "a" },
  artifactPlateKeys: { c: "a" },
  underFrameArt: { rect: FUTURE_UNDER_RECT, colors: ["c"], artSlot: FUTURE_UNDER_RECT },
  // The set symbol in the ring at the type bar's right end (1306–1414 ×
  // 1196–1304 px; its face 1318–1402).
  symbolRect: { topPct: (1212 / 2100) * 100, leftPct: (1322 / 1500) * 100, widthPct: (76 / 1500) * 100, heightPct: (76 / 2100) * 100 },
  // The masters' see-through region: the round window 137–1427 × 264–1248
  // px, the title bar's lower half from row 152, the type bar and the text
  // box's top to row 1408 — covered with 0.05 % to spare.
  artSlot: { topPct: (150 / 2100) * 100, leftPct: (70 / 1500) * 100, widthPct: (1360 / 1500) * 100, heightPct: (1260 / 2100) * 100 },
  // The name: from 268 px (past the type icon's disc), baseline 195 px; the
  // band is the title bar's face (118–224 px) to its right end. No cost in
  // the band (costArc): the name has all of it.
  title: {
    rect: { topPct: (118 / 2100) * 100, leftPct: (268 / 1500) * 100, widthPct: (1117 / 1500) * 100, heightPct: (106 / 2100) * 100 },
    sizePct: FUTURE_TITLE_SIZE_PCT,
    colorHex: FUTURE_LIGHT,
    inkByColorKey: FUTURE_DARK_KEYS,
    weight: 600,
    font: "display",
    fit: "measured",
    dy: -3 / 1500,
  },
  // The type line: from 188 px, baseline 1258 px; the band is the type bar's
  // face (1196–1290 px) up to the set symbol's ring.
  type: {
    rect: { topPct: (1196 / 2100) * 100, leftPct: (186 / 1500) * 100, widthPct: (1109 / 1500) * 100, heightPct: (94 / 2100) * 100 },
    sizePct: FUTURE_TYPE_SIZE_PCT,
    colorHex: FUTURE_LIGHT,
    inkByColorKey: FUTURE_DARK_KEYS,
    weight: 600,
    font: "display",
    fit: "measured",
    dy: -6 / 1500,
  },
  // The text box: lines from 158 px and broken short of 1343 px (the
  // prints'), with the default 9 px padding; the barrel's narrowest rows
  // 1318–1868 px; the P/T plate is the box's keep-out.
  rules: {
    rect: { topPct: (1318 / 2100) * 100, leftPct: (149 / 1500) * 100, widthPct: (1203 / 1500) * 100, heightPct: (550 / 2100) * 100 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
  },
  // The artist: RIGHT-aligned, ending at 1109 px (before the P/T plate),
  // baseline 1935 px; the brush rides before it.
  footer: {
    rect: { topPct: (1898 / 2100) * 100, leftPct: (409 / 1500) * 100, widthPct: (700 / 1500) * 100, heightPct: (40 / 2100) * 100 },
    sizePct: FUTURE_ARTIST_SIZE_PCT,
    colorHex: FUTURE_LIGHT,
    inkByColorKey: FUTURE_DARK_KEYS,
    prefix: "",
    font: "display",
    align: "end",
  },
  // The brush: 96 × 17 px, 9 px before the name, on the line's middle.
  footerBrush: { rect: { topPct: 0, leftPct: 0, widthPct: (96 / 1500) * 100, heightPct: (17 / 2100) * 100 }, inline: { gapPct: (9 / 1500) * 100 } },
  copyrightSlot: FUTURE_COPYRIGHT,
  // The P/T plate (the pack's, 129 × 81) drawn on the printed box
  // 1142–1396 × 1852–2013 px; the value CENTRED on 1261 px, digits
  // 1897–1958 px. The face on the digits' rows is 1160–1383 px.
  pt: {
    rect: { topPct: (1878 / 2100) * 100, leftPct: (1161 / 1500) * 100, widthPct: (200 / 1500) * 100, heightPct: (100 / 2100) * 100 },
    plateRect: { topPct: (1852 / 2100) * 100, leftPct: (1142 / 1500) * 100, widthPct: (254 / 1500) * 100, heightPct: (161 / 2100) * 100 },
    inkSpanPct: { leftPct: (1160 / 1500) * 100, rightPct: (1383 / 1500) * 100 },
    sizePct: FUTURE_PT_SIZE_PCT,
    colorHex: FUTURE_LIGHT,
    inkByColorKey: FUTURE_DARK_KEYS,
    weight: 700,
    plateAssetPathTemplate: "/frames/future/pt/{color}.png",
  },
};

// The futureshifted land (TODO 4.15): the same geometry on the pack's land
// frame — its see-through region runs to row 1470 (the text box's top is
// clearer than the spells') and its tan bars carry dark names. `c` is the
// plain land (Zoetic Cavern, FUT #180), `m` its stand-in for three colours
// or more. The land body IN ITS COLOURS (TODO 4.15b, PipGlyph's own
// derivation, scripts/build-future-frames.mjs): w u b r g the one-colour
// land (FUT #174 Dryad Arbor: the spell frame of the colour — its bars, rim
// and disc — over the land's rock, the land's light box), and the ten pairs
// (FUT #175–179 print the allied five): the plain land with its rim and box
// blended left to right through the two colours.
//
// INK (FUT #174–#180): the name and type line dark on the plain land's tan
// bars (c, m and every pair) and on white's light bars, light on the four
// darker colours' bars; the type icon's glyph dark on a light disc (c, m,
// w, and a pair whose left colour — its disc's — is white), light on the
// rest; the RULES dark on the light boxes (c, m, w–g, and the pairs with a
// white side but white-and-black — FUT #177 Horizon Canopy, #178 Nimbus
// Maze), WHITE on the pairs whose box is dark (FUT #175 Graven Cairns, #176
// Grove of the Burnwillows, #179 River of Tears; wb's black half wins); the
// footer, © and P/T light on the rock as before.
const FUTURELAND_LIGHT_BARS: InkByColorKey = Object.fromEntries((["u", "b", "r", "g"] as const).map((k) => [k, { colorHex: FUTURE_LIGHT }]));
const FUTURELAND_LIGHT_RULES: InkByColorKey = Object.fromEntries((["wb", "ub", "ur", "br", "bg", "rg", "gu"] as const).map((k) => [k, { colorHex: FUTURE_LIGHT }]));
const FUTURELAND: FrameProfile = {
  ...FUTURE,
  label: "Futureshifted Land (2007)",
  hideCost: true,
  // The land has no lilac or artifact dress: its `c` is the plain land.
  artifactMasterKeys: undefined,
  artifactPlateKeys: undefined,
  underFrameArt: undefined,
  artSlot: { ...FUTURE.artSlot, heightPct: (1322 / 2100) * 100 },
  title: { ...FUTURE.title, colorHex: INK_DARK, inkByColorKey: FUTURELAND_LIGHT_BARS },
  type: { ...FUTURE.type, colorHex: INK_DARK, inkByColorKey: FUTURELAND_LIGHT_BARS },
  rules: { ...FUTURE.rules, inkByColorKey: FUTURELAND_LIGHT_RULES },
  footer: { ...FUTURE.footer!, inkByColorKey: undefined },
  // The plain land's disc is light: its glyph prints dark (FUT #180); a
  // coloured land's disc is its (left) colour's.
  typeIcon: {
    ...FUTURE_TYPE_ICON,
    colorHex: INK_DARK,
    inkByColorKey: Object.fromEntries(["u", "b", "r", "g", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"].map((k) => [k, FUTURE_LIGHT])),
  },
  copyrightSlot: { ...FUTURE_COPYRIGHT, inkByColorKey: undefined, darkMarkKeys: undefined },
  pt: { ...FUTURE.pt!, inkByColorKey: undefined, plateAssetPathTemplate: "/frames/futureland/pt/{color}.png" },
};

/** How far the textless body moves the type bar down (TODO 4.15c): 546 px,
 *  3 × 182 (scripts/lib/future-2007.mjs FUTURE_TEXTLESS_GROWTH_PX — a unit
 *  test holds them together). */
export const FUTURE_TEXTLESS_GROWTH_PX = 546;
/** The textless prints' type line sits 4 px lower in its bar than the
 *  regular frame's (its baseline 1809 against 1258 + 546). */
const FUTURE_TEXTLESS_TYPE_DY_PX = 4;
/** …and their footer 33 px lower (the artist 1936–1969 px against 1903–1937,
 *  the © 1987–2012 against 1954–1982; FUT #19 #49 against #31 #61). */
const FUTURE_TEXTLESS_FOOTER_DY_PX = 33;

// The futureshifted frame's full-art TEXTLESS body (TODO 4.15c): FUT #19
// #49 #88 #114 #148 — the round window grown down into a tall one, the
// socket column running straight down its left side, the type bar 546 px
// lower and no text box (`textless` + `textlessTypeLine`, as the borderless
// textless frame: the card keeps its text and prints it on any other
// frame). PipGlyph's own derivation of the published `future` masters
// (scripts/build-future-frames.mjs); `c` is the artifact frame grown down
// (artifactPlateKeys sends its plate to `a`), as `future` was before 4.15b.
// The name, the type icon, the P/T plate and its value stand where the
// regular frame's do (measured: the plate's box within 3 px); the cost
// fills nine sockets down the grown column; the footer sits 33 px lower.
const FUTURETEXTLESS_DY = (FUTURE_TEXTLESS_GROWTH_PX / 2100) * 100;
/** A rect moved down `dyPct` (movedRect is declared further down). */
const futureLower = (rect: Rect, dyPct: number): Rect => ({ ...rect, topPct: rect.topPct + dyPct });
const FUTURETEXTLESS: FrameProfile = {
  ...FUTURE,
  label: "Futureshifted Textless (2007)",
  artifactMasterKeys: undefined,
  artifactPlateKeys: { c: "a" },
  underFrameArt: undefined,
  // The window and the see-through type bar: rows 150–1866 (the bar's foot,
  // 1320 + 546).
  artSlot: { ...FUTURE.artSlot, heightPct: ((1320 + FUTURE_TEXTLESS_GROWTH_PX - 150) / 2100) * 100 },
  costArc: {
    ...FUTURE_COST_ARC,
    // The regular frame's first four sockets, two more down the grown
    // column (182 px apart, its socket period), and the lower arc's three
    // moved down with it.
    sockets: [
      [239, 348],
      [183, 480],
      [161, 628],
      [159, 782],
      [163, 964],
      [163, 1146],
      [159, 782 + FUTURE_TEXTLESS_GROWTH_PX],
      [188, 942 + FUTURE_TEXTLESS_GROWTH_PX],
      [280, 1092 + FUTURE_TEXTLESS_GROWTH_PX],
    ].map(([x, y]) => ({ xPct: (x / 1500) * 100, yPct: (y / 2100) * 100 })),
  },
  symbolRect: futureLower(FUTURE.symbolRect!, FUTURETEXTLESS_DY),
  type: { ...FUTURE.type, rect: futureLower(FUTURE.type.rect, FUTURETEXTLESS_DY), dy: FUTURE.type.dy! + FUTURE_TEXTLESS_TYPE_DY_PX / 1500 },
  footer: { ...FUTURE.footer!, rect: futureLower(FUTURE.footer!.rect, (FUTURE_TEXTLESS_FOOTER_DY_PX / 2100) * 100) },
  copyrightSlot: { ...FUTURE_COPYRIGHT, baselinePct: FUTURE_COPYRIGHT.baselinePct + (FUTURE_TEXTLESS_FOOTER_DY_PX / 2100) * 100 },
  textless: true,
  textlessTypeLine: true,
};

// The futureshifted frame's 2024 REDRAWING (TODO 4.15d; owner 2026-12-06: its
// own frame, a pick-only Variation of Future Sight): Mystery Booster 2 and
// every futureshifted printing since. The same geometry — the masters are
// 4.15's cut toned onto the 2024 prints (scripts/lib/future-2024.mjs) — and
// the same cost sockets, type icon, rules column and P/T plate; the name
// 12.5 px and the type line 9 px lower and larger, the artist larger and
// 6 px lower, the © line 8 px lower, the P/T 5–7 px lower (its digits as
// tall as 2007's) (FUTURE_REPRINT_* in lib/cards/typography.ts, 10 MB2
// prints; each slot's offset set on a bake of eight MB2 printings against
// their scans: the name's and type line's baselines within 1 px). `c` is the
// ARTIFACT frame (the 2024 prints' blue-silver; every colourless 2024
// printing is an artifact), so there is no lilac frame and nothing under
// the frame. Ink as 2007: dark on the white and artifact frames.
const FUTURE_REPRINT_TITLE_DY_PX = 11.5;
const FUTURE_REPRINT_TYPE_DY_PX = 7.5;
const FUTURE_REPRINT_ARTIST_DY_PX = 6;
const FUTURE_REPRINT_COPYRIGHT_BASELINE_PX = 1987;
const FUTURE_REPRINT_PT_DY_PX = 8;
// TWO COLOURS on the 2024 drawing (TODO 4.15b's 2024 part): the gold card
// with its RIM in the pair's two colours (MB2 #137, #250–#253: the left
// arc the cost's first colour, the rest of the rim its second — the
// `split` dress) and the HYBRID split (MB2 #136 Hogaak: the frame, rim and
// box split left to right, the bars the plain land's tan — `hybrid`). Each
// pair paints its own plate (`pairPlates`: the gold face, or the hybrid's
// pale grey-olive one with dark digits, inside the second colour's rim). PipGlyph's own
// derivation of the published masters (scripts/build-future-frames.mjs
// --only reprint-pairs). The name and type line print dark on the hybrid's
// tan bars, light on the gold.
const FUTURE_REPRINT_HYBRID_KEYS = OLD_FRAME_PAIR_KEYS.map((pair) => `${pair}-h` as const);
const FUTURE_REPRINT_BAR_INK: InkByColorKey = {
  ...FUTURE_DARK_KEYS,
  ...Object.fromEntries(FUTURE_REPRINT_HYBRID_KEYS.map((k) => [k, { colorHex: INK_DARK }])),
};
const FUTUREREPRINT: FrameProfile = {
  ...FUTURE,
  label: "Futureshifted (2024 reprints)",
  artifactMasterKeys: undefined,
  artifactPlateKeys: undefined,
  underFrameArt: undefined,
  twoColorMasters: ["split", "hybrid"],
  pairPlates: true,
  // The set symbol's box stays the 2007 frame's (the same ring): without it
  // the box follows the larger type line (setSymbolBoxPct: type × 1.1,
  // 74.8 px against 68.2) and the mark crowds its ring.
  symbolSizePct: FUTURE_REPRINT_SET_SYMBOL_BOX_PCT,
  // The hybrid's type icon sits on its FIRST colour's disc (dark on white);
  // its P/T prints dark on its own pale grey-olive plate (every hybrid key).
  typeIcon: { ...FUTURE_TYPE_ICON, inkByColorKey: { ...FUTURE_TYPE_ICON.inkByColorKey, "wu-h": INK_DARK, "wb-h": INK_DARK } },
  title: {
    ...FUTURE.title,
    sizePct: FUTURE_REPRINT_TITLE_SIZE_PCT,
    rect: futureLower(FUTURE.title.rect, (FUTURE_REPRINT_TITLE_DY_PX / 2100) * 100),
    inkByColorKey: FUTURE_REPRINT_BAR_INK,
  },
  type: {
    ...FUTURE.type,
    sizePct: FUTURE_REPRINT_TYPE_SIZE_PCT,
    rect: futureLower(FUTURE.type.rect, (FUTURE_REPRINT_TYPE_DY_PX / 2100) * 100),
    inkByColorKey: FUTURE_REPRINT_BAR_INK,
  },
  footer: { ...FUTURE.footer!, sizePct: FUTURE_REPRINT_ARTIST_SIZE_PCT, rect: futureLower(FUTURE.footer!.rect, (FUTURE_REPRINT_ARTIST_DY_PX / 2100) * 100) },
  copyrightSlot: { ...FUTURE_COPYRIGHT, baselinePct: (FUTURE_REPRINT_COPYRIGHT_BASELINE_PX / 2100) * 100 },
  pt: {
    ...FUTURE.pt!,
    rect: futureLower(FUTURE.pt!.rect, (FUTURE_REPRINT_PT_DY_PX / 2100) * 100),
    inkByColorKey: { ...FUTURE.pt!.inkByColorKey, ...Object.fromEntries(FUTURE_REPRINT_HYBRID_KEYS.map((k) => [k, { colorHex: INK_DARK }])) },
    plateAssetPathTemplate: "/frames/futurereprint/pt/{color}.png",
  },
};
// …and its land (MB2 #239–#242, #256, #257, MBC #79, #80): the plain land
// under every key — `c` and `m` are printed (a land tapping for every colour
// imports as `m` and prints plain), and the 2024 drawing printed no land in
// one or two colours, so w u b r g are its render stand-ins, never ticked —
// dark names on its tan bars, the glyph dark on its light disc, the footer
// light on the rock.
const FUTURELANDREPRINT: FrameProfile = {
  ...FUTURELAND,
  label: "Futureshifted Land (2024 reprints)",
  twoColorMasters: undefined,
  twoColorForLands: undefined,
  // The 2007 land's set-symbol box (the same ring), as the spell frame's.
  symbolSizePct: FUTURE_REPRINT_SET_SYMBOL_BOX_PCT,
  title: { ...FUTURELAND.title, sizePct: FUTURE_REPRINT_TITLE_SIZE_PCT, rect: FUTUREREPRINT.title.rect, inkByColorKey: undefined },
  type: { ...FUTURELAND.type, sizePct: FUTURE_REPRINT_TYPE_SIZE_PCT, rect: FUTUREREPRINT.type.rect, inkByColorKey: undefined },
  rules: { ...FUTURELAND.rules, inkByColorKey: undefined },
  typeIcon: { ...FUTURELAND.typeIcon!, inkByColorKey: undefined },
  footer: { ...FUTURELAND.footer!, sizePct: FUTURE_REPRINT_ARTIST_SIZE_PCT, rect: FUTUREREPRINT.footer!.rect },
  copyrightSlot: { ...FUTURELAND.copyrightSlot!, baselinePct: FUTUREREPRINT.copyrightSlot!.baselinePct },
  pt: { ...FUTURELAND.pt!, rect: FUTUREREPRINT.pt!.rect, plateAssetPathTemplate: "/frames/futurelandreprint/pt/{color}.png" },
};

// ---------------------------------------------------------------------------
// The landscape layouts (TODO 4.21b, layout v43): battle and split on Card
// Conjurer's masters (the frames bucket, scripts/lib/cc-frames.mjs), each
// 2100 × 1500. Every rect below is % of the LANDSCAPE card; every px is HD
// (2100 × 1500). Placement rule for both: a text or a value sits where the
// PRINTS set it RELATIVE TO ITS OWN BAR of the master (a baseline below its
// bar's face, a name's start past its bar's left end, a cost's end before
// its bar's right end), measured on Scryfall PNGs registered bar by bar —
// so the card reads right on the frame it is drawn on. Where Card
// Conjurer's pack itself leaves the prints, the importer moves whole blocks
// of the master onto them through its flat border (SPLIT_RECUT_PX,
// BATTLE_LOWER_RECUT_PX, BATTLE_TOP_RECUT_PX — the px below are the PACK's,
// and ride those moves as the tokens ride TOKEN_RECUT_PX); what a block
// move can't reach — the battle's bars ended 8–10 px short of the prints',
// its shield 12 px left of theirs — the importer re-cuts (TODO 4.21d,
// layout v45: BATTLE_RIGHT_RECUT_PX, which the slots ride the same way;
// docs/FRAMES.md "The landscape layouts").
// ---------------------------------------------------------------------------

/** How far the importer moves Card Conjurer's two split halves onto the
 *  prints, HD px (negative = left; scripts/lib/cc-frames.mjs
 *  SPLIT_HALF_RECUT — a unit test holds the two together): the pack's
 *  collector border is 160 px where the prints' is 147–148, so the left
 *  half moves 11 px and the right half 3. */
export const SPLIT_RECUT_PX = { left: -11, right: -3 } as const;
/** How far the importer moves the battle's lower block (type bar, text box,
 *  shield) DOWN onto the prints, HD px (BATTLE_BLOCK_RECUT's second block). */
export const BATTLE_LOWER_RECUT_PX = 4;
/** How far the importer moves the battle's top block (the name pill, the
 *  icon, the arc's upper curve) onto the prints, HD px (negative = up;
 *  BATTLE_BLOCK_RECUT's first block — TODO 4.21d). */
export const BATTLE_TOP_RECUT_PX = -2;
/** How far the importer re-cuts the battle's right side onto the prints, HD
 *  px to the right (TODO 4.21d; scripts/lib/cc-frames.mjs
 *  BATTLE_RIGHT_RECUT's bands and BATTLE_SHIELD.dx — a unit test holds them
 *  together): the name pill's paper is stretched 10 px, the type bar's and
 *  the text box's 8, and the shield is set 12 px right, over the border. */
export const BATTLE_RIGHT_RECUT_PX = { pill: 10, bars: 8, shield: 12 } as const;

/** A portrait footer slot as a LANDSCAPE card carries it (TODO 4.21b; 3.8's
 *  slice for split and battle): the printed card is the portrait card turned
 *  a quarter turn clockwise, so its bottom border — where M15 prints the
 *  artist line — is the landscape card's LEFT border, and the line runs
 *  down it from the top, its letters' heads toward the card (MH2 #123, TSR
 *  #186, MOM #149: the prints' second border line is centred 75–79 px from
 *  the left edge and starts 97–99 px down; M15's slot, turned, is centred on
 *  79.8 px and starts at 97.5). The result's `rect` is the BAND the turned
 *  line covers (FrameProfile.footerTurn draws it), its size the same px. */
function footerTurnedWithCard(footer: TextSlot): TextSlot {
  const r = footer.rect;
  return {
    ...footer,
    rect: { topPct: r.leftPct, heightPct: r.widthPct, leftPct: 100 - (r.topPct + r.heightPct), widthPct: r.heightPct },
    sizePct: displayPct(footer.sizePct, "landscape"),
  };
}

// Battle — the March of the Machine Siege frame, FRONT face (LANDSCAPE, 7:5;
// MOM #149 Invasion of Tarkir and the 36 MOM battles). Card Conjurer's
// 'Battle' master (packBattle.js, 2814 × 2010 → 2100 × 1500 in one Lanczos
// pass) replaces the MSE 'm15 mainframe battles' one, which had no border,
// no siege arc, no battle icon and no defense shield (a transparent ring
// round a drawn disc). On every colour the PACK is: the black border
// (its inner edge the window's: 168–2039 × 61 px, the arc bulging left),
// the battle icon's ring at x 220–362, the name pill's face 375–1967 ×
// 76–181, the type bar's face 242–1967 × 871–975, the text box's paper
// 253–1943 × 1006–1430, the defense shield 1881–2045 × 1300–1466 (its
// black interior 1920–2007 on the digits' rows) and the bottom border from
// 1442. Nine MOM prints set the type bar 5.3–5.5 px, the box's top 4.6, its
// bottom 2.5 and the shield 2.8–5.0 px lower than the pack, the name pill
// 1.4–2.5 px higher, the pill's right end 10.0 px, the type bar's 8.6 and
// the box's 7.6 px further right and the shield 11.7 px right, over the
// border. The importer re-cuts the master onto them (TODO 4.21b + 4.21d):
// the lower block BATTLE_LOWER_RECUT_PX (4 px) down, the top block
// BATTLE_TOP_RECUT_PX (2 px) up, the pill's paper stretched 10 px right,
// the type bar's and the box's 8, the shield set 12 px right
// (BATTLE_RIGHT_RECUT_PX) and the icon's rings redrawn at the prints'
// radii — every one of those edges within 1.5 px of the prints' mean (the
// right side within 0.7). The px below are the PACK's; each slot rides the
// re-cut that moved its bar.
//   • Art — ONE rect for every colour, from the border's inner edge to the
//     bottom border (BATTLE_ART_RECT): on the master the full-art window is
//     clear from 168 to 2039 px across and from 61 down to 1387, and again
//     in a sliver between the shield's right point and the border down to
//     1433 (α < 250 over 166–2041 × 59–1436), which a slot ending at the
//     text box's row would leave on #101015. Card Conjurer's own artBounds
//     (167–2040 × 60–1431) run the art under the text box the same way, as
//     the printed card does.
//   • Colourless — CC's see-through 'Colorless Frame' (MOM #1 Invasion of
//     Ravnica): its pill, type bar and text box are translucent (α 190–250)
//     down to the bottom border, so the PROFILES entry declares the same
//     rect as its under-frame art (ONE picture: nothing to seam).
//   • The name — the pill's face rows (the pack's 76–181.5, 2 px up with
//     the top block), from 388 px: the prints start it 18–20 px past the
//     pill's left end, right of the icon (3.28: the MSE rect began 269 px
//     in, under the icon; 4.21d's skeptic pass: from 392 px the "I" of
//     "Invasion" stood 398.2 px in where nine prints set it 391.0–394.2,
//     and the word ended 2.5 px right of theirs — 4 px left centres ours
//     on theirs, start −1.5 / end +1.5), 2 px below the row a centred 80 px
//     line sets it on (dy: a whole px at HD and at 750, so the bake and the preview
//     move it alike). It RIDES the top block (TODO 4.21d): on nine bakes of
//     the prints' own names the letters' feet were on row 158 where the
//     prints' are on 156–157 (v43 took 158.4 for theirs), and "Invasion of"
//     as a whole lay 1.6 px below the prints' (a 2-D correlation of the
//     region; its top the same 1.7) — 0.4 px above them after the move.
//   • The cost — at the family's disc, right-aligned to the pack's 1942.3
//     px + the pill's 10: the prints end their last disc 24 px before the
//     pill's face ends (MOM #22 / #147 / #149: 1952–1953 px; ours 1952.3).
//     Its ROWS do not ride the top block (costDy gives the 2 px back): the
//     prints centre their discs 128.5–129.3 px down, 2 px below the middle
//     of their pill's face — the same nine bakes' last disc lies 0.5 px
//     below the prints' where it is and would lie 1.5 px above them had it
//     moved with the name.
//   • The type line — the type bar's face rows (the pack's 871–975.5),
//     from 268 px (the prints' "Battle — Siege" starts 271.2–272.2), its
//     baseline 76.9 px below the face's top as on the prints, 2 px below
//     centred (dy).
//   • The type line and the set symbol ride the type bar's 8 px: the line's
//     rect ends at the pack's 1935 px + 8, the symbol's box — CC's (180 ×
//     86 px, the family's), its right edge 25 px before the bar's face ends
//     as on the prints — at the pack's 1942 + 8 = 1950 px, centred on the
//     bar's face (the pack's 925 px); a Keyrune glyph takes the family's
//     ink fit.
//   • Rules — CC's box (the pack's 272–1933 × 1008–1422), the block centred
//     in it as the prints centre theirs (their six-line blocks centre 209 px
//     below the box's top ± 1), the lines from 273 px (the prints' 272–275),
//     at the 9 pt ladder top (the prints' line pitch is 74–75 px on MOM
//     #21, a 76 px text; #147 sets 72 px, #63 67, the fuller boxes 59–66).
//     The box does NOT ride the text box's 8 px (TODO 4.21d): the prints'
//     lines do run to about 1942 px, but they WRAP round the shield, where
//     ours keep out of it by stepping the size down — with the pack's
//     column nine bakes of the prints' texts set every one within 1.5 px
//     of the print's own size (64 / 76 / 60 / 68 / 60 / 72 / 58 / 60 / 62
//     against 65.4 / 75.8 / 61.3 / 67.5 / 61.5 / 71.9 / 59.3 / 61.3 /
//     63.3); 8 px wider, four of them came out 2–6 px smaller (longer
//     lines meet the shield). A wider column needs the shield as a rules
//     FLOAT first (a follow-up).
//   • Defense — in the shield the MASTER paints (`paintedRect`: the pack's
//     Defense mask 12 px right, where the importer sets the shield — the
//     rules keep-out on every battle): the value in white
//     at 78 px, centred where the prints centre their digit in the shield
//     (81 px right of its left point and 82 px below its top one; the digit
//     57–58 px tall on nine prints, ours 56–59). The drawn disc and its
//     outline are gone (owner 2026-09-29).
//   • The artist credit — M15's footer line turned with the card, down the
//     left border (footerTurnedWithCard), ending 24 px before the turned ©
//     slot can start (layout v77, LANDSCAPE_FOOTER). The collector number,
//     set and language beside it are TODO 4.9d's.
//   • The brand mark — in the legal line's place on print, down the left
//     border in the collector line's first column (LANDSCAPE_COPYRIGHT,
//     layout v77; until then in the 54 px bottom border, its right end
//     clear of the shield's left point).
/** The battle's art rect: the PACK's window 58.2–1436.85 px down (164.85–
 *  2042.25 across), its top 2 px up with the top block (the window's upper
 *  edge is the pill's lower rim and the border's inner edge, which the
 *  block carries: the see-through frame starts at row 57 on the master). */
export const BATTLE_ART_RECT: Rect = {
  topPct: 3.88 + BATTLE_TOP_RECUT_PX / 15,
  leftPct: 7.85,
  widthPct: 89.4,
  heightPct: 91.91 - BATTLE_TOP_RECUT_PX / 15,
};
/** A row of the battle PACK's lower block (the type bar, the text box, the
 *  shield, everything on them), where the master has it: % of the card's
 *  height. */
const battleLowerPct = (packPx: number) => (packPx + BATTLE_LOWER_RECUT_PX) / 15;
/** A column of the battle PACK's shield (and the value in it), where the
 *  master has it: % of the card's width. */
const battleShieldPct = (packPx: number) => (packPx + BATTLE_RIGHT_RECUT_PX.shield) / 21;
/** The defense shield the battle master paints, in card percents: the
 *  pack's Defense mask at the master's size, moved with the lower block and
 *  set 12 px right (scripts/lib/cc-frames.mjs BATTLE_SHIELD.box — a unit
 *  test keeps the two in step). */
export const BATTLE_SHIELD_RECT: Rect = { topPct: battleLowerPct(1300), leftPct: battleShieldPct(1881), widthPct: 164 / 21, heightPct: 166 / 15 };
/** The turned © slot's reach (layout v77): a paid clean download's footer
 *  text is at most as long as the prints' © line — "™ & © … Wizards of the
 *  Coast" runs 898–1401 px down MH2 #123 and MOM #149: 500 HD px — so the
 *  slot never starts above 1403 − 500 = 903 px. The mark is shorter (291
 *  px; 298 at the 1050 px bake, whose em rounds up). */
export const LANDSCAPE_COPYRIGHT_TEXT_MAX_PX = 500;
/** The air, HD px, between the turned artist credit's end and the turned ©
 *  slot's farthest start (layout v77): print ends its second line well
 *  before the © line (the artist's ink to 815 px at most — DMR #215's two
 *  names — the © from 898). */
export const LANDSCAPE_CREDIT_AIR_PX = 24;
/** The legal line on a LANDSCAPE card (layout v77, split and battle; owner
 *  2026-11-30): the © slot TURNED with the card (CopyrightSlot.turn). The
 *  2018+ prints set the collector block down the left border — the portrait
 *  card's bottom border, turned: line 1 (the number) at x 100–130 px, line 2
 *  (set, language, the artist) at x 62–92, where LANDSCAPE_FOOTER prints the
 *  credit — and the "™ & © … Wizards of the Coast" line on LINE 1's column,
 *  its baseline 2100 − 1997.5 = 102.5 px from the left edge (the portrait
 *  prints' 1996.5–2000.5; MKM #246 1990) and its end 1395–1401 px down: MH2
 *  #123, MH2 #60, TSR #161, GRN #221, MKM #246; MOM #1, #22, #63, #149 — a
 *  battle's on line 1 too, whatever its defense (the shield is in the
 *  portrait card's top corner, never beside the line; the collector line's
 *  "a plate moves the slot to line 2" rule is not this slot's). PipGlyph
 *  prints no Wizards line: the slot carries the pipglyph.com mark on
 *  display, at its normal size (`markSizePct`: the border mark's 0.026 of a
 *  portrait card's width), and a paid clean download's footer text as the
 *  collector line's © slot sets it (MPlantin at 34 px of the portrait card),
 *  cut with one "…" at the prints' © line's length
 *  (LANDSCAPE_COPYRIGHT_TEXT_MAX_PX), both ENDING where M15's © slot ends
 *  (M15_COLLECTOR.rightPct, 93.54 % of the portrait width: 1403 px down —
 *  restated here, as this module defines M15_COLLECTOR after the landscape
 *  profiles; a unit test holds the two together). Until v77 the mark lay
 *  flat in the bottom border (split: right 3.5 %, bottom 0.57 %; battle:
 *  right 11 %, bottom 0.47 %) — the pre-2018 split arrangement's place (C16
 *  #239) beside the 2018+ artist line. The positions are the UNTURNED
 *  (portrait) card's; the sizes fractions of the landscape card's width. */
export const LANDSCAPE_COPYRIGHT: CopyrightSlot = {
  turn: 90,
  // (Not read: the line ENDS at `endPct`.)
  centerPct: 50,
  endPct: 93.54,
  baselinePct: (1997.5 / 2100) * 100,
  sizePct: displayPct(34 / 1500, "landscape"),
  markSizePct: displayPct(0.026, "landscape"),
  font: "body",
  // The footer's ink: the prints' legal line is the credit's white.
  colorHex: INK_LIGHT,
  maxWidthPct: displayPct(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX / 1500, "landscape"),
};
/** How far down a landscape card (HD px) a TURNED © slot starts at its
 *  longest: its end less its widest footer text (the mark is shorter). */
export function turnedCopyrightStartPx(slot: Pick<CopyrightSlot, "endPct" | "maxWidthPct">): number {
  return ((slot.endPct ?? 100) / 100) * 1500 - slot.maxWidthPct * 2100;
}
/** A turned footer band (footerTurnedWithCard) ended `airPx` before a turned
 *  © slot's farthest start, so a long credit is cut with its "…" there in
 *  both renderers (layout v77) — never running down into the mark or a
 *  clean download's text, as print never does. Its start and column stay. */
function creditEndingBefore(footer: TextSlot, slot: CopyrightSlot, airPx: number): TextSlot {
  const endPct = ((turnedCopyrightStartPx(slot) - airPx) / 1500) * 100;
  return { ...footer, rect: { ...footer.rect, heightPct: endPct - footer.rect.topPct } };
}
/** The artist credit turned down a landscape card's left border (4.21b):
 *  M15's footer line turned with the card — the band from 97.5 px down —
 *  ENDING (layout v77) LANDSCAPE_CREDIT_AIR_PX before the turned © slot's
 *  farthest start: 879.1 px down, 781.6 px of credit (about 47 capitals;
 *  print's longest second line — DMR #215's set, language and two names —
 *  ends 815 px down). */
const LANDSCAPE_FOOTER: TextSlot = creditEndingBefore(
  footerTurnedWithCard({
    rect: { topPct: 94.6, leftPct: 6.5, widthPct: 87, heightPct: 3.2 },
    sizePct: 0.019,
    colorHex: INK_LIGHT,
    uppercase: true,
    letterSpacingEm: 0.06,
    font: "display",
  }),
  LANDSCAPE_COPYRIGHT,
  LANDSCAPE_CREDIT_AIR_PX,
);
const BATTLE: FrameProfile = {
  label: "Battle (Siege)",
  orientation: "landscape",
  artSlot: BATTLE_ART_RECT,
  costSizePct: displayPct(COST_DISC_PCT, "landscape"),
  // The discs stay on the prints' rows (centred 128.75 px down) while the
  // name rides the top block 2 px up: a whole px at HD and at 750.
  costDy: -BATTLE_TOP_RECUT_PX / 2100,
  symbolSizePct: displayPct(SET_SYMBOL_BOX_PCT, "landscape"),
  setSymbolFit: "ink",
  symbolRect: { topPct: battleLowerPct(925 - 43), leftPct: (1942 + BATTLE_RIGHT_RECUT_PX.bars - 180) / 21, widthPct: 180 / 21, heightPct: 86 / 15 },
  title: {
    rect: { topPct: (76 + BATTLE_TOP_RECUT_PX) / 15, leftPct: 388 / 21, widthPct: (1942.3 + BATTLE_RIGHT_RECUT_PX.pill - 388) / 21, heightPct: 105.5 / 15 },
    sizePct: displayPct(TITLE_SIZE_PCT, "landscape"),
    dy: 2 / 2100,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
    // M15's own tracking: untracked, an 80 px name came out 2.5–2.8 % short
    // of the nine prints' at the same cap height (MOM #149 632 px against
    // 615); tracked it is within 0.5 %.
    letterSpacingEm: 0.01,
  },
  type: {
    rect: { topPct: battleLowerPct(871), leftPct: 268 / 21, widthPct: (1935 + BATTLE_RIGHT_RECUT_PX.bars - 268) / 21, heightPct: 104.5 / 15 },
    sizePct: displayPct(TYPE_SIZE_PCT, "landscape"),
    dy: 2 / 2100,
    fit: "measured",
    // The family's type-line ink (M15's), as its size.
    colorHex: INK_DARK_SOFT,
    weight: 600,
    font: "display",
  },
  rules: {
    rect: { topPct: battleLowerPct(1008), leftPct: 272 / 21, widthPct: (1933 - 272) / 21, heightPct: 414 / 15 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard, "landscape"),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
    padPx: { x: 1, y: 0 },
  },
  footer: LANDSCAPE_FOOTER,
  footerTurn: 90,
  // The legal line's place: the mark on display, a clean download's footer
  // text (layout v77).
  copyrightSlot: LANDSCAPE_COPYRIGHT,
  defense: {
    rect: { topPct: battleLowerPct(1382.9 - 61.5), leftPct: battleShieldPct(1962 - 43), widthPct: 86 / 21, heightPct: 123 / 15 },
    paintedRect: BATTLE_SHIELD_RECT,
    // The shield's black interior on the digits' rows (the pack's 1350–1412).
    inkSpanPct: { leftPct: battleShieldPct(1920), rightPct: battleShieldPct(2007) },
    sizePct: 78 / 2100,
    colorHex: "#ffffff",
    weight: 700,
  },
};

/** The saga's chapter-badge stack pitch, HD px (centre to centre): tight
 *  (LTC #58, WHO #99) and roomy (DOM #21, THB #160) — see SAGA.chapters. Even,
 *  so the 750 px bake draws exactly half. */
export const SAGA_BADGE_PITCH_PX = { min: 138, max: 160 } as const;
/** The chapter numeral's size, HD px (MPlantin; the prints' Plantin semibold
 *  is TODO 4.8). */
export const SAGA_NUMERAL_SIZE_PX = 72;
/** The fold's corner inside the saga's reminder box, HD px: [the paper's
 *  first column, from row, to row] — the curve's steps (see SAGA.chapters
 *  .intro.keepOuts). */
const SAGA_FOLD_CORNER_PX: readonly (readonly [right: number, top: number, bottom: number])[] = [
  [138, 572, 580],
  [144, 580, 588],
  [152, 588, 597],
];
/** The saga type line's print offset, a fraction of the card's width
 *  (TextSlot.dy): 9.3 px down at HD (see SAGA.type). */
const SAGA_TYPE_PRINT_DY = 9.3 / 1500;

// Saga — the M15 Saga frame: the chapter rail on the LEFT (the reminder
// block, then the chapters down a ribbon that carries their numbered badges —
// they replace the normal rules box) and a tall art column on the RIGHT, with
// a title bar (name + cost) on top and a type bar at the bottom. Masters:
// Card Conjurer's 'Regular Frames' saga pack, native 1500 × 2100 (TODO 4.21c
// = 3.7, scripts/lib/cc-frames.mjs CC_TEMPLATES.saga) — the 375 px MSE cut
// had no ribbon and a window that started 26 px left of the prints'.
// Layout v32: printed sagas set the name and type line at M15's sizes (81 /
// 68 px on DOM #21 / #90 / #122; ours were 64 / 52) and their pips at M15's
// ~70 px (owner decision 2026-09-28). The name keeps the prints' baseline
// (184.7 px); the type line took its print offset with the CC masters.
const SAGA: FrameProfile = {
  label: "Saga",
  // The saga's title bar is M15's (the pack's Title mask is m15MaskTitle; the
  // masters' bar faces span 104–210 px against M15's 104–208), and the prints
  // set the pips where M15's are: the generic disc centres on 151.5 px on DOM
  // #122 and 153 px on 40K #126 (segmented by its colour) — v24–v60 put ours
  // on 152.25; since layout v61 the saga takes the family's current-print row
  // (CC_M15_COST: 70 px discs centred on 157 px; LTR / PIP / MH3 sagas sit
  // 4.6 px below the old row, as every 2023+ M15 print does).
  ...CC_M15_COST,
  // The masters' window + 0.1 % (752–1384 × 237–1758 px on every colour,
  // the land saga included; packSagaRegular.js artBounds 0.5 / 0.1124 /
  // 0.4247 × 0.7253 sit flush with it).
  artSlot: { topPct: 11.19, leftPct: 50.03, widthPct: 42.4, heightPct: 72.68 },
  // CC's saga symbol box (packSagaRegular 0.12 W × 0.0381 H = 80 px; layout
  // v32) — see M15's symbolSizePct.
  symbolSizePct: SET_SYMBOL_BOX_PCT_THIN_BAR,
  setSymbolFit: "ink",
  // The pack's symbol box: its right edge at 92.27 %W (1384 px), centred on
  // 87.39 %H (1835 px) — the prints' symbols end at 1380–1384 px and centre
  // on 1835–1836.5 (DOM #122, 40K #126, THB #160), where the type band's own
  // centre put them 8 px high and 23 px left.
  symbolRect: { topPct: 87.39 - 3.81 / 2, leftPct: 92.27 - 12, widthPct: 12, heightPct: 3.81 },
  title: {
    // Ends where M15's band does (92.2 %W, 1383 px): the prints' last disc
    // ends at 1383.5–1386 px (DOM #90 / #122 / #173, LTC #58).
    rect: { topPct: 5.4, leftPct: 8.5, widthPct: 83.7, heightPct: 4.8 },
    sizePct: TITLE_SIZE_PCT,
    dy: keepBaseline(0.0427, TITLE_SIZE_PCT),
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  type: {
    // 85.1, not the MSE 84.9: production override 2026-07-08, folded 2026-09-25.
    // From 8.5 %W (the prints' type line starts 5–9 px left of the old 8.8)
    // to M15's 92.2.
    rect: { topPct: 85.1, leftPct: 8.5, widthPct: 83.7, heightPct: 3.9 },
    sizePct: TYPE_SIZE_PCT,
    // …and on the prints' baseline: 1854–1857 px on DOM #21 / #42 / #90 /
    // #122 / #173 (mean 1855.3), 9.3 px below where the MSE bar's centre had
    // it (the +0.0065 W the 4.20 review measured).
    dy: keepBaseline(0.0347, TYPE_SIZE_PCT) + SAGA_TYPE_PRINT_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  // Required by the type, but the chapter rail replaces it (rendered only when
  // a frame has no `chapters`).
  rules: {
    rect: { topPct: 11.5, leftPct: 8, widthPct: 41, heightPct: 72 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
    colorHex: INK_DARK,
    font: "body",
  },
  // The printed rail (TODO 4.21c; lib/cards/saga-rail.ts lays it out). HD px
  // of a 1500 × 2100 card; prints are Scryfall PNGs at that size.
  chapters: {
    // The chapter text column: x 203–728 — the pack's 0.35 W column (ability
    // text 0.1334 / 0.35 W), 3 px right of it: the prints' ink starts at
    // 204–206 px (DOM #21, #90, LTC #58, 40K #126), ours from 200 started at
    // 201–202 — from the rail's top at 237 px (11.29 %H: where the rows start
    // on a saga with no reminder, owner decision 2026-09-29) to its foot at
    // 1759 px (83.76 %H, the window's and the paper's bottom edge).
    rect: { topPct: 11.29, leftPct: 13.53, widthPct: 35, heightPct: 72.47 },
    // 64 px on a 62 px pitch: the prints' chapter text (DOM #21's "Create a
    // 2/2 white" 504 px wide against our 503 at 64; x-height 29–30 px; the
    // line pitch 62.0 px on DOM #21 / #42 / #90 / #122 / #173, 59.7 on LTC
    // #58's 62 px text — 0.969 em, not the rules standard's 0.98).
    sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
    lineHeight: 0.97,
    textColorHex: INK_DARK,
    intro: {
      // x 132–736 (the pack's 0.0867 / 0.404 W box from 130; the prints'
      // "(" inks from 133, ours from 130 at 131), from the rail's top; 360 px
      // tall, its text centred — the standard four-line reminder then sits
      // on the prints' baselines (341 / 403 / 465 / 527 px on DOM #21, LTC
      // #58, WHO #99, MH2 #259).
      rect: { topPct: 11.29, leftPct: 8.8, widthPct: 40.27, heightPct: 17.14 },
      // 62 px on a 62 px pitch. The prints set the reminder at the chapters'
      // 64 px, but in an italic narrower than ours (public/fonts/
      // mplantin-italic.ttf sets "step, add a lore counter." 614 px wide at
      // 64 px; the prints' is 591): at 62 px ours is 594 and breaks into the
      // prints' four lines, where 64 px took five.
      sizePct: rulesPxToPct(62),
      lineHeight: 1,
      // The fold's corner. The ribbon folds out of the frame's left edge
      // under the reminder, and its edge bulges into the box's bottom-left
      // corner: on every master the paper starts at x 133 at y 572, 138 at
      // 580, 144 at 588 and 151 at 596 px (169 at the first divider). A
      // reminder that fills its box (six lines or more: 120 characters and
      // up) would start its last line ON the fold — three steps of the
      // curve the lines keep out of.
      keepOuts: SAGA_FOLD_CORNER_PX.map(([right, top, bottom]) => ({ leftPct: 0, widthPct: right / 15, topPct: top / 21, heightPct: (bottom - top) / 21 })),
    },
    // 621 px: the divider under the reminder block on every print measured
    // (619–621 on 50 of the 54 prints measured, DOM → MH3 — 613.6–622.8 over
    // all, mean 620.1; the pack starts its rows at 608).
    rowsTopPct: 29.57,
    badge: {
      assetPath: "/frames/saga/chapter/badge.png",
      // The pack's box (0.0386 W, 0.0787 W × 0.0629 H): 118 × 132 px from
      // x 58, centred on x 117 over the ribbon — the prints' badge reads
      // 119–120 × 130–132 px, centred on x 117 ± 1.5.
      leftPct: 3.86,
      widthPct: 7.87,
      heightPct: 6.29,
      // A stack's pitch: 160 px on DOM, THB, KHM, 40K, WOE and PIP (DOM #21
      // 159.8, DOM #173 160.1, THB #160 161), 134–142 px on LTR, LTC, WHO
      // and MH3 (LTC #58 138.3 / 138.6, WHO #99's five 138.0) — the pack's
      // 150 is neither. Roomy while the rows have room, tight before the
      // text steps down (saga-rail.ts).
      pitchPct: { min: SAGA_BADGE_PITCH_PX.min / 21, max: SAGA_BADGE_PITCH_PX.max / 21 },
      numeralSizePct: SAGA_NUMERAL_SIZE_PX / 1500,
      numeralColorHex: INK_DARK,
    },
    divider: {
      assetPath: "/frames/saga/chapter/divider.png",
      // The pack's: x 150–742 (0.1 / 0.3947 W), 0.0029 H = 6 px tall.
      leftPct: 10,
      widthPct: 39.47,
      heightPct: 0.29,
    },
  },
  // Standard M15-family bottom border — same artist line as M15.
  footer: {
    rect: { topPct: 94.6, leftPct: 6.5, widthPct: 87, heightPct: 3.2 },
    sizePct: 0.019,
    colorHex: INK_LIGHT,
    uppercase: true,
    letterSpacingEm: 0.06,
    font: "display",
  },
};

// The Class and Case body (TODO 4.5e; owner decisions 2026-12-04) — ONE
// body under two templates: the art in a tall column on the LEFT, the text
// in a column on the RIGHT, the M15 title bar on top and the saga body's
// type bar at the foot (Card Conjurer's class pack: packClass.js and
// packCase.js load the same eight frames — the frames bucket, never git;
// scripts/lib/cc-frames.mjs CC_TEMPLATES.class / .case, the text column's
// paper toned to M15's). Measured on 62 plain Class printings (AFR 2021,
// CLB, BLB / BLC 2024) and 24 plain Case printings (MKM / MKC 2024) at
// 1500 × 2100: every edge within 2–3 px of the masters'; the title, type
// line, pips and set symbol where the saga's are (the type line's baseline
// 1853 px on BLB / MKM against the saga slot's 1855, the symbol's box the
// saga's); the collector line on M15's rows (line 1 ink 1965–1988, line 2
// 1999–2027 on every BLB / BLC / MKM / TMT print). The text column is laid
// out by lib/cards/class-layout.ts (FrameProfile.classText). ADDITIONS: new
// templates no stored card sits on — no bump, no sweep, no badge.
const CLASS_BODY: Omit<FrameProfile, "label" | "classText"> = {
  ...CC_M15_COST,
  // The masters' window + 0.1 % (115–747 × 237–1758 px on every colour —
  // the saga's window mirrored: the same 0.4247 W × 0.7253 H, packClass.js
  // artBounds 0.0753 / 0.1124 sit flush with it).
  artSlot: { topPct: 11.19, leftPct: 7.57, widthPct: 42.4, heightPct: 72.68 },
  symbolSizePct: SAGA.symbolSizePct,
  setSymbolFit: SAGA.setSymbolFit,
  symbolRect: SAGA.symbolRect,
  title: SAGA.title,
  type: SAGA.type,
  // The text column (752–1385 px, the paper): the rules slot the layout
  // reads its column, ceiling and ink from — x 758–1374 with 4 px of
  // padding a side, so the text's pen starts at 762 (the prints' ink from
  // 764–770 px: a capital's side bearing) and its lines end by 1370 (Card
  // Conjurer's 0.5093 + 0.404 W); top to bottom the column's paper.
  rules: {
    rect: { topPct: (237 / 2100) * 100, leftPct: (758 / 1500) * 100, widthPct: (616 / 1500) * 100, heightPct: ((1758 - 237) / 2100) * 100 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    font: "body",
  },
  footer: SAGA.footer,
  rulesAlignSwitch: false,
};
const CLASS: FrameProfile = { ...CLASS_BODY, label: "Class", classText: { sections: "levels", textColorHex: INK_DARK } };
const CASE: FrameProfile = { ...CLASS_BODY, label: "Case", classText: { sections: "solve", textColorHex: INK_DARK } };

// Adventure — the M15 Eldraine frame. The creature uses the M15 title + type
// bars and art window, but the lower text area is an open storybook: the
// adventure spell (name/type/cost/rules from the card's back-face) fills the
// LEFT page, and the creature's own rules move to the narrow RIGHT page. The
// adventure name + type sit on the page's colored bars (light ink + a soft
// shadow so they read on any color); the rules sit on the cream page (dark ink).
//
// Layout v38 (TODO 4.21a): Card Conjurer's 'Adventure' master (the frames
// bucket, scripts/lib/cc-frames.mjs) — the M15 frame with the storybook as
// the ELD / WOE / MKM prints draw it — replacing the MSE composite (the MSE
// m15 master + double_page + null_page) whose window ran 10 / 6 px narrow.
// Geometry is packAdventure.js's, in percent:
//   • art 7.57/11.19/84.87 × 44.44 — PINNED (design 2026-09-29 D4): the
//     masters' window is 115–1385 × 237–1166 px on every colour, covered
//     with 1.45 / 1.6 / 2.0 / 2.2 px to spare; neither M15's MSE slot nor
//     CC_M15_ART_SLOT is inherited, so a later move of either is not an
//     adventure bake change;
//   • the panel's name and type line from 8.14 to 48.14 %W at 62 px, its
//     pips right-aligned to 48.14 (60 px); the pages: the adventure's rules
//     8.54–48.01 × 73.58–88.58, the creature's 52.67–91.34 × 65.0–88.58
//     (both clear of the P/T plate);
//   • the title, type line, pips and set symbol are M15's (the master's bars
//     ARE CC's M15 bars: symbol right 92.13 %W, centred 59.10 %H — M15's
//     inline band), with the Card Conjurer type-line baseline and cost lift
//     the CC-framed M15 profiles print (CC_M15_TYPE_DY, CC_M15_COST_DY).
// The panel's bars onto ELD #115 Bonecrusher Giant (Scryfall PNG at
// 1500 × 2100): the panel ignores dy (it centres its text), so its name
// band is centred where the print's name sits (baseline 1388 px: band
// centre 1367.3) and its type band on the print's type line (baseline
// 1481: centre 1460.3) — 6 and 7 px above CC's box centres, which CC fills
// from the top. P/T plate: M15's, as the pack draws it (m15PT<K>.png at
// M15's bounds).
// In card-width px (cardPx, layout v74 — TODO 3.5): 1 / 2 px at 750.
const ADV_SHADOW = `0 ${cardPx(1)} ${cardPx(2)} rgba(0,0,0,0.6), 0 0 ${cardPx(2)} rgba(0,0,0,0.5)`;
const ADVENTURE_PANEL_BAND_PCT = 4.0;
const ADVENTURE: FrameProfile = {
  ...M15,
  label: "Adventure",
  ...CC_M15_COST,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  artSlot: { topPct: 11.19, leftPct: 7.57, widthPct: 84.87, heightPct: 44.44 },
  // Creature rules → the RIGHT page (CC rules2). Both pages centre their
  // text, as the prints do (ELD #115: the creature's two abilities and
  // flavour run 1391–1815 px in the 1365–1860 page, the adventure's three
  // lines 1611–1803 in the 1545–1860 page — centred, not from the top).
  rules: {
    rect: { topPct: 65.0, leftPct: 52.67, widthPct: 38.67, heightPct: 23.58 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.reduced),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
  },
  // Layout v32: the panel's name and type line at Card Conjurer's name2 /
  // type2 (ADVENTURE_PANEL_PCT, 62 px at HD; were 48 / 38) and its pips at
  // mana2 (ADVENTURE_PANEL_COST_PCT, 60 px; were 45). The panel keeps
  // centring its text on its bars (TextSlot.dy is front-face only).
  adventure: {
    // Adventure name (+ its cost) — CC title2 / mana2: 8.14–48.14 %W,
    // centred on the print's name (1367.3 px).
    title: {
      rect: { topPct: 1367.3 / 21 - ADVENTURE_PANEL_BAND_PCT / 2, leftPct: 8.14, widthPct: 40.0, heightPct: ADVENTURE_PANEL_BAND_PCT },
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 700,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    // Adventure type line — CC type2, centred on the print's (1460.3 px).
    type: {
      rect: { topPct: 1460.3 / 21 - ADVENTURE_PANEL_BAND_PCT / 2, leftPct: 8.14, widthPct: 40.0, heightPct: ADVENTURE_PANEL_BAND_PCT },
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 600,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    // Adventure rules — the LEFT page (CC rules), centred like the print's.
    rules: {
      rect: { topPct: 73.58, leftPct: 8.54, widthPct: 39.47, heightPct: 15.0 },
      sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
    },
    costSizePct: ADVENTURE_PANEL_COST_PCT,
  },
};

// Prepare — the M15 frame Secrets of Strixhaven (2026) prints its Prepare
// creatures on (TODO 4.27). The adventure's two parts, mirrored: the
// creature's rules stay in M15's box on the LEFT and the spell sits on a
// PAGE on the RIGHT — a name bar (name + cost) and a type bar in the card's
// colour, white ink, and a box of its own, darker paper (Abigale, Poet
// Laureate SOS #170; Seething Song on SOS #109). The `adventure` capability
// with its own rects: the renderers draw the page from them, the creator's
// second part is the spell, and the spell has no picture of its own.
//
// Masters: PipGlyph's own derivation (scripts/build-prepare-frames.mjs, the
// numbers in scripts/lib/prepare-2026.mjs) — the published m15/<key>
// (m15artifact/c for c) with the adventure master's page bars. Everything
// above the type bar is M15's, so M15's slots, art window, cost lift and
// type-line baseline are the card's; the P/T is M15's plate, which print
// draws on the frame field under the page.
//
// Measured on the 93 plain printings (2026-10-21, 1500 × 2100):
//   • the creature's text: ink from x 127 to 733 (the box ends at 736),
//     1333–1927 down like M15's, CENTRED in its box, at up to 76 px (most
//     cards' lines pitch 66, but SOS #27 sets 74 px: the standard ceiling,
//     the fit stepping a long text down — owner Round 79);
//   • the page's name: baseline 1388 (the adventure's — band centre 1367.3),
//     ink from x 783, the pips' right edge at 1392; its type line baseline
//     1490 (cap 1447–1493, the adventure panel's 46 px capitals: the same
//     62 px), band centre 1469.3; both white;
//   • the page's text: ink x 775–1387, y 1545–1849, left-aligned, centred
//     down its box (1536–1855), at 68 px on most cards (pitch 66–67).
const PREPARE_PANEL_BAND_PCT = 4.0;
// The page's pen: its ink lands on print's columns — on SOS #109, "Seething
// Song" from x 783, "Instant" 785, "Add" 778, on the bake as on print (owner
// Round 79: the first cut's rects sat 5 px left, at 775 / 769).
const PREPARE_PAGE_LEFT_PX = 780;
const PREPARE_PAGE_RIGHT_PX = 1397;
const PREPARE_PANEL_RECT = (centerPx: number): Rect => ({
  topPct: centerPx / 21 - PREPARE_PANEL_BAND_PCT / 2,
  leftPct: PREPARE_PAGE_LEFT_PX / 15,
  widthPct: (PREPARE_PAGE_RIGHT_PX - PREPARE_PAGE_LEFT_PX) / 15,
  heightPct: PREPARE_PANEL_BAND_PCT,
});
const PREPARE: FrameProfile = {
  ...M15,
  label: "Prepare",
  ...CC_M15_COST,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  artSlot: CC_M15_ART_SLOT,
  // The creature's rules → the LEFT box (M15's box, up to the page), at
  // the standard ceiling (owner Round 79: SOS #27 prints its text at 74 px;
  // the fit still steps a long text down).
  rules: {
    rect: { topPct: 63.6, leftPct: 121 / 15, widthPct: (736 - 121) / 15, heightPct: 28.0 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
    padPx: { x: 4, y: 0 },
  },
  adventure: {
    title: {
      rect: PREPARE_PANEL_RECT(1367.3),
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 700,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    type: {
      rect: PREPARE_PANEL_RECT(1469.3),
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 600,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    // The page's box: 1540–1852 down, from x 774 (ink at 778–780, print's)
    // to its right edge at 1390.
    rules: {
      rect: { topPct: 1540 / 21, leftPct: 774 / 15, widthPct: (1390 - 774) / 15, heightPct: (1852 - 1540) / 21 },
      sizePct: rulesPxToPct(RULES_SIZE_PX.reduced),
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
      padPx: { x: 4, y: 0 },
    },
    costSizePct: ADVENTURE_PANEL_COST_PCT,
    placeholderName: "Spell",
    rulesHint: "The spell's rules (cast as a copy while prepared).",
  },
};

// Omen — the M15 frame Tarkir: Dragonstorm (2025) prints its Omen cards on
// (TODO 4.27, the layout family's first step; owner Round 79: Omen before
// Room). The Prepare page MIRRORED: the Omen spell on a PAGE on the LEFT — a
// light name bar (name + cost) and a dark type bar in the spell's colour,
// white ink, and a box of its own, darker paper, the whole page outlined in
// black down to the box's foot — and the creature's rules in M15's box on
// the RIGHT (Bloomvine Regent // Claim Territory, TDM #136; Riling
// Dawnbreaker // Signaling Roar, TDM #21). The `adventure` capability on its
// own rects: the renderers draw the page from them, the creator's second
// part is the spell, and the spell has no picture of its own.
//
// Masters: PipGlyph's own derivation (scripts/build-prepare-frames.mjs
// --only omen, the numbers in scripts/lib/omen-2025.mjs) — the published
// m15/<key> (m15artifact/c for c) with the adventure master's page bars.
// Everything above the type bar is M15's, so M15's slots, art window, cost
// lift and type-line baseline are the card's; the P/T is M15's plate on the
// creature's box.
//
// Measured on the 21 plain paper printings (2026-12-02, 1500 × 2100; the
// left edge of Scryfall's TDM renders read against TDM's own M15 box — they
// draw the box ~7 px narrower than the masters):
//   • the page's name: baseline 1388 (the Prepare page's and the adventure
//     panel's: band centre 1367.3), 62 px, ink from x 131 on the render
//     (≈ 128 on the master), the pips' right edge at 711; its type line
//     baseline 1490 (band centre 1469.3); both white;
//   • the page's text: ink x 127–728, left-aligned, in its box (paper
//     1538–1916), pitch 62 on most cards — 64 px, the 7.5 pt ceiling (a
//     long text steps down: TDM #136 sets 52);
//   • the creature's text: ink from x 782, in M15's box, pitch 62–63 even on
//     a three-line text (TDM #124, #232) — 64 px, the same ceiling;
//   • the collector line on M15's rows (TDM #21, #136 against #3, #150).
const OMEN_PANEL_BAND_PCT = 4.0;
// The page's pen: ink at ≈ 128 (print's 131 on the render), the cost's pips
// ending at 711 as print's.
const OMEN_PAGE_LEFT_PX = 125;
const OMEN_PAGE_RIGHT_PX = 716;
const OMEN_PANEL_RECT = (centerPx: number): Rect => ({
  topPct: centerPx / 21 - OMEN_PANEL_BAND_PCT / 2,
  leftPct: OMEN_PAGE_LEFT_PX / 15,
  widthPct: (OMEN_PAGE_RIGHT_PX - OMEN_PAGE_LEFT_PX) / 15,
  heightPct: OMEN_PANEL_BAND_PCT,
});
const OMEN: FrameProfile = {
  ...M15,
  label: "Omen",
  ...CC_M15_COST,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  artSlot: CC_M15_ART_SLOT,
  // The creature's rules → the RIGHT box (M15's box from the page's outline;
  // its bevel at 754), at the 7.5 pt ceiling print sets even a short text at.
  rules: {
    rect: { topPct: 63.6, leftPct: 778 / 15, widthPct: (1372.5 - 778) / 15, heightPct: 28.0 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
    padPx: { x: 4, y: 0 },
  },
  adventure: {
    title: {
      rect: OMEN_PANEL_RECT(1367.3),
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 700,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    type: {
      rect: OMEN_PANEL_RECT(1469.3),
      sizePct: ADVENTURE_PANEL_PCT,
      fit: "measured",
      colorHex: INK_LIGHT,
      weight: 600,
      font: "display",
      shadowCss: ADV_SHADOW,
    },
    // The page's box: its paper 1538–1916 down, from x 121 (ink at ≈ 126)
    // to its shading at 733.
    rules: {
      rect: { topPct: 1541 / 21, leftPct: 121 / 15, widthPct: (733 - 121) / 15, heightPct: (1913 - 1541) / 21 },
      sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
      padPx: { x: 4, y: 0 },
    },
    costSizePct: ADVENTURE_PANEL_COST_PCT,
    placeholderName: "Omen",
    rulesHint: "The Omen spell's rules (cast it, then shuffle the card into your library).",
  },
};

// The Omen spell's PAGE in its own colour (TODO 4.26's machinery; print:
// TDM #178 Disruptive Stormbrood, a green creature with a black Omen page,
// #213 / #221 / #232 / #234 and PLST's two): `omen/page/<key>` — every pixel
// each Omen master's page build painted (scripts/build-prepare-frames.mjs
// omenPageOverlay), cols 54..753 × rows 1300..1941 of the HD card (even px:
// whole px at the 750 bake); clear elsewhere (the outline over the
// creature's own frame field is the creature master's). Keys: the seven
// colours; a two-colour spell's page is the gold one (no two-colour Omen
// spell is printed — the adventure's rule).
export const OMEN_PAGE_KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
const OMEN_PAGE_PAIRS_TO_GOLD: Record<string, string> = Object.fromEntries(
  ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"].flatMap((pair) => [
    [pair, "m"],
    [`${pair}-h`, "m"],
  ]),
);
export const OMEN_PAGE: FrameOverlaySlot = {
  anatomy: "partPage",
  rect: { topPct: (1300 / 2100) * 100, leftPct: (54 / 1500) * 100, widthPct: (700 / 1500) * 100, heightPct: (642 / 2100) * 100 },
  assetPathTemplate: "/frames/omen/page/{key}.png",
  keys: OMEN_PAGE_KEYS,
  keyMap: OMEN_PAGE_PAIRS_TO_GOLD,
};

// The spell's PAGE in its own colour (TODO 4.26; docs/FRAMES.md "Each part
// in its own colour"): `prepare/page/<key>` — the page of every Prepare
// master (scripts/build-prepare-frames.mjs, R.page), cols 746..1413 × rows
// 1314..1875 of the HD card (even px: whole px at the 750 bake). Keys: the
// seven colours and the twenty pair keys (the gold-split `wu` and the
// hybrid `wu-h`; lib/cards/part-color.ts partPageKeyOf).
export const PREPARE_PAGE_KEYS = [
  "w", "u", "b", "r", "g", "m", "c",
  "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu",
  "wu-h", "wb-h", "ub-h", "ur-h", "br-h", "bg-h", "rg-h", "rw-h", "gw-h", "gu-h",
] as const;
export const PREPARE_PAGE: FrameOverlaySlot = {
  anatomy: "partPage",
  rect: { topPct: (1314 / 2100) * 100, leftPct: (746 / 1500) * 100, widthPct: (668 / 1500) * 100, heightPct: (562 / 2100) * 100 },
  assetPathTemplate: "/frames/prepare/page/{key}.png",
  keys: PREPARE_PAGE_KEYS,
};

// The ADVENTURE spell's page in its own colour (TODO 4.26, owner decision
// 2026-10-22: pre-cut pieces; docs/FRAMES.md "Each part in its own
// colour"): `adventure/page/<key>` — the storybook's LEFT page (its name and
// type bars, paper, curled edge and the left half of the spine) of each
// published adventure master, cut through Card Conjurer's bookLeft mask
// (scripts/lib/cc-frames.mjs ADVENTURE_PAGE_CUT), x 72..753 × y 1312..1937
// of the HD card (even px: whole px at the 750 bake). Print paints it in
// the SPELL's colour beside the creature's (WOE #221 Callous Sell-Sword //
// Burn Together: a red page beside a black frame). Keys: the five colours
// and gold `m`; a two-colour spell's page (no print beside a creature of
// other colours) is the gold one — the gold-split pair and its hybrid dress
// both map to `m`, which a gold creature's master already paints.
export const ADVENTURE_PAGE_KEYS = ["w", "u", "b", "r", "g", "m"] as const;
const ADVENTURE_PAGE_PAIRS_TO_GOLD: Record<string, string> = Object.fromEntries(
  ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"].flatMap((pair) => [
    [pair, "m"],
    [`${pair}-h`, "m"],
  ]),
);
export const ADVENTURE_PAGE: FrameOverlaySlot = {
  anatomy: "partPage",
  rect: { topPct: (1312 / 2100) * 100, leftPct: (72 / 1500) * 100, widthPct: (682 / 1500) * 100, heightPct: (626 / 2100) * 100 },
  assetPathTemplate: "/frames/adventure/page/{key}.png",
  keys: ADVENTURE_PAGE_KEYS,
  keyMap: ADVENTURE_PAGE_PAIRS_TO_GOLD,
};

// Flip — the M15 Kamigawa flip frame. ONE card, two creatures: the top reads
// normally (name → small text box → type bar) and the bottom is printed
// UPSIDE-DOWN — its name / type / rules / P-T come from the back-face content
// and render rotated 180° in place (matching MSE's per-element `angle: 180`).
// They share the single middle art window.
//
// Layout v38 (TODO 4.21a): Card Conjurer's 'Flip' master (the frames
// bucket, scripts/lib/cc-frames.mjs), replacing the 375 px MSE composite
// that sat 30–80 px low from the title bar down (its window 648–1393 px
// against the prints' 626–1308). Every rect is packFlip.js's, in percent of
// the 1500×2100 card (a rotation-180 box spans x − w … x, y − h … y):
//   • art 7.57/29.57/84.87 × 32.91 — the masters' window 115–1385 ×
//     623–1310 px on every colour with 1.45 / 1.6 / 2.0 / 2.1 px to spare
//     (7.6's 0.05 %). Layout v39 (TODO 4.21a follow-up, owner decision
//     2026-10-02): CC drew the bottom half as the top half turned, and the
//     prints are not that symmetric — on C18 #134 and CM2 #71 the window's
//     inner line and the upside-down type bar's dark top band sit 7 px
//     higher than CC's (the line centred 1311 against 1318.5), the bar's
//     bottom outline and the text box's top edge 5 px higher (1444.7 against
//     1449.7; 1466.5 against 1470.8), the upside-down name bar where CC has
//     it — so the importer re-cuts the masters' lower half in two pieces
//     (scripts/lib/cc-frames.mjs FLIP_LOWER_RECUT): the window now ends at
//     1310 px (was 1317; the slot's bottom follows, 33.25 → 32.91 %H), the
//     bar's face spans 1339–1444 (was 1344–1449) and the box's paper starts
//     at 1467 (was 1472; the rules rect follows). The top half, the cost and
//     the plates are v38's;
//   • the top name bar 3.86–9.29 %H and type bar 23.53–28.96, the text box
//     10.2–22.2; the bottom name bar 83.05–88.48, type bar 63.43–68.86 (its
//     face 1339–1444 px since v39), text box 70.1–82.1 (its paper from
//     69.86 %H since v39); the set symbol's box ends at 78.4 %W, centred on
//     26.0 %H (setSymbolBounds);
//   • the P/T plates — every printed M15 flip creature carries one per half
//     (C18 #134 Budoka Gardener, CM2 #71 Nezumi Graverobber; owner decision
//     2026-09-29: a correction, not the vehicle plate's opt-in): CC's pack
//     draws both plates from one image, cut by the importer into
//     pt/<k>-top.png and pt/<k>-bottom.png (FLIP_PT_BOXES, 1176–1419 ×
//     475–635 and 53–296 × 1321–1481 px: the boxes here); a plate draws only
//     when its half has a P/T. The bottom plate is upside-down in the
//     source, so both renderers draw it at its box UNTURNED and turn only
//     the value, as the printed card shows it. The value boxes are CC's pt
//     / pt2 widths centred where the prints centre their digits' ink (1311
//     px on the top plate, both prints — 13.5 px right of CC's box centre;
//     the box centres at 1313.5, Beleren's "1" sitting 2.5 px inside its
//     advance; 191 px on the bottom one — the bottom box widened to
//     6.2–19.27 %W so its ink span lies inside it, as every second face's
//     must); the ink spans are each plate's light face on the digits' rows
//     (1215–1395 and 93–272 px, measured on every colour).
// Text onto the prints (C18 #134 and CM2 #71, Scryfall PNGs at 1500 × 2100;
// the two scans agree within 3–5 px, the mean taken): the top name's
// baseline 155.5 px where CC's box centres ours at 164.7 (dy −9.2 px), the
// top type line's 569 against 573.9 (−4.9 px); the pips centred on the
// name's capitals (128.5 px: costDy −9.6 px from CC's box centre) and ending
// where the prints' do: the last disc's right edge is 1387 px on C18 #134
// and 1388.5 on CM2 #71 — packFlip.js right-aligns its MANA box at 92.92 %W,
// not at its title box's 91.46 (1372 px) — so the title rect, which carries
// the cost at its right end, runs to 92.5 %W (1387.5 px; M15's to 92.2, its
// ELD prints' discs ending 3–5 px further right). The upside-down
// half ignores dy (a second face centres its text), so its bars
// are placed where the prints' text centres: the type line's baseline
// 1370.5 px and the name's 1783.5 (in card space, the text reading up from
// them), 4 px and 9 px below CC's box centres — and stay there through
// v39: the re-cut moves the bar under the line, not the line (the prints
// set their type line's body 30–34 px below the bar's face top; ours
// 32–33). Sizes are the family's on both halves (layout v32); the
// upside-down name bar and type line fit their bars (fitLines); the type
// line starts after the bottom plate.
// Colourless = CC's see-through 'Colorless Frame' (the PROFILES entry draws
// the art under it, underFrameArt); no crown (the C18 / CM2 legendary
// halves print none). The artist credit sits on M15's footer line (3.8's
// slice; the prints' second border line centres at 2019–2020 px).
const FLIP_PT_SIZE_PCT = 0.05;
const FLIP: FrameProfile = {
  label: "Flip",
  costSizePct: COST_DISC_PCT,
  costDy: -0.0064,
  // The window's bottom moved up 7 px with the v39 re-cut: 1310 px on
  // every colour, the slot's bottom at 1312.1 (2.1 px to spare).
  artSlot: { topPct: 29.57, leftPct: 7.57, widthPct: 84.87, heightPct: 32.91 },
  // CC's flip symbol box, M15's (packFlip 0.12 W × 0.041 H = 86 px; layout
  // v32) — see M15's symbolSizePct — in its own box left of the plate.
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  symbolRect: { topPct: 23.95, leftPct: 66.4, widthPct: 12, heightPct: 4.1 },
  title: {
    // CC's title box from its left edge (8.54) to where the prints' cost
    // ends (92.5 %W — the pack's mana box, not its 91.46 title box).
    rect: { topPct: 3.86, leftPct: 8.54, widthPct: 83.96, heightPct: 5.43 },
    sizePct: TITLE_SIZE_PCT,
    dy: -9.2 / 1500,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  type: {
    rect: { topPct: 23.53, leftPct: 8.54, widthPct: 82.92, heightPct: 5.43 },
    sizePct: TYPE_SIZE_PCT,
    dy: -4.9 / 1500,
    fit: "measured",
    colorHex: INK_DARK_SOFT,
    weight: 600,
    font: "display",
  },
  rules: {
    rect: { topPct: 10.2, leftPct: 8.6, widthPct: 82.8, heightPct: 12.0 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
  },
  pt: {
    rect: { topPct: 24.48, leftPct: 82.73, widthPct: 9.67, heightPct: 3.72 },
    plateRect: { topPct: 475 / 21, leftPct: 1176 / 15, widthPct: 243 / 15, heightPct: 160 / 21 },
    inkSpanPct: { leftPct: 81.0, rightPct: 93.0 },
    sizePct: FLIP_PT_SIZE_PCT,
    colorHex: INK_DARK,
    weight: 700,
    plateAssetPathTemplate: "/frames/flip/pt/{color}-top.png",
    valueDyEm: -0.04,
  },
  footer: M15.footer,
  secondFace: {
    rotation: 180,
    // Layout v32 (TODO 4.20): the upside-down name and type line fit their
    // bars as the front's do (secondFaceLineSizes), instead of ellipsizing
    // at the profile's sizes — at the family's name size a long flip name
    // ("Rune-Tail, Kitsune Ascendant") reaches its bar's end.
    fitLines: true,
    title: {
      rect: { topPct: 83.49, leftPct: 8.53, widthPct: 82.94, heightPct: 5.43 },
      sizePct: TITLE_SIZE_PCT,
      colorHex: INK_DARK,
      weight: 600,
      font: "display",
    },
    // From the bottom plate's box (19.73 %W) to CC's bar end: turned, the
    // line runs from the card's right edge and ends before the plate.
    type: {
      rect: { topPct: 63.63, leftPct: 20.6, widthPct: 70.87, heightPct: 5.43 },
      sizePct: TYPE_SIZE_PCT,
      colorHex: INK_DARK_SOFT,
      weight: 600,
      font: "display",
    },
    // CC's rules2 box started on its paper's first row (1472 px); the v39
    // re-cut moved the box's top edge up 5 px (the paper from 1467), so the
    // rect follows it — the text, centred, with it.
    rules: {
      rect: { topPct: 69.86, leftPct: 8.6, widthPct: 82.8, heightPct: 12.24 },
      sizePct: rulesPxToPct(RULES_SIZE_PX.compact),
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
    },
    pt: {
      rect: { topPct: 64.19, leftPct: 6.2, widthPct: 13.07, heightPct: 3.72 },
      plateRect: { topPct: 1321 / 21, leftPct: 53 / 15, widthPct: 243 / 15, heightPct: 160 / 21 },
      inkSpanPct: { leftPct: 6.2, rightPct: 18.13 },
      sizePct: FLIP_PT_SIZE_PCT,
      colorHex: INK_DARK,
      weight: 700,
      plateAssetPathTemplate: "/frames/flip/pt/{color}-bottom.png",
      // No nudge: the prints centre the bottom digits' ink on this box
      // (1386.5–1387 px against its 1387), where the top plate's sit 4 px
      // above theirs (549.5 against 553: the front's −0.04 em). A nudge
      // here moves the ink the other way in card space (the value is
      // drawn in the turned frame).
      valueDyEm: 0,
    },
  },
};

// Split — the M15 split frame (LANDSCAPE, layout v43, TODO 4.21b): two
// upright half-cards side by side, each a small card of its own (name +
// cost → art → type → rules). The LEFT half is the front content; the RIGHT
// half is the back-face content — a second face with rotation 0 and its OWN
// art window. Both halves share the card's colour (per-part colour is TODO
// 4.26). Card Conjurer's 'Split' master (packSplit.js, drawn portrait and
// turned a quarter turn clockwise by the importer, no resample) replaces the
// MSE composite (two magic-m15-split-fusable half-frames on a black canvas),
// which drew no coloured body round either half and set the title bars 31 px
// and both windows 37 px above the prints' (the left window 69 px left of
// theirs: 133–952 × 201–800 px against 202–1018 × 238–796).
// On every colour the PACK's left half is: the body 160–1080 px, the name
// bar's face 200–1049 × 105–210, the window 215–1028 × 239–795, the thin
// type bar's face 204–1046 × 814–882, the text box's paper 211–1025 ×
// 913–1431; its right half is the same 958 px over (its window 1174–1986).
// The importer moves the left half 11 px left and the right half 3 px
// (SPLIT_RECUT_PX: the pack's collector border is 160 px, the prints'
// 147–148), so on the MASTER the left window is 204–1017 and the right one
// 1171–1983, every edge of both halves within 3.6 px of the mean of MH2
// #123 / #60 and TSR #161 / #186 (5.4 px of any one; rows within 2.7 px,
// untouched). Every px below is the pack's and rides the move
// (splitLeftPct / splitRightPct).
//   • Art — the windows + 0.1 % (2.1 px across, 1.5 px down, to spare).
//   • Sizes — the prints', smaller than the M15 family's on every line
//     (lib/cards/typography.ts: the name 76 px, the type line 53 px on its
//     69 px bar, the pips 68 px, the set symbol's box 48 px), which is why
//     split is not in lib/cards/m15-family.ts.
//   • The name and the cost — the name bar's face rows (104.5–209.5): at 76
//     px a centred name's baseline is 182.3 px, the prints' 182.7 (nine
//     halves of MH2 #123, MH2 #60, TSR #161 / #186, GRN #224: 180.8–184.4),
//     and the pips centre on 157.0, the prints' 156.6 (circle fits) — no dy,
//     no costDy on either half. From 226 px (the prints' names start 30–32
//     px past the bar's left end; ours 4 px into its rect) to 1030 px (the
//     prints' last disc ends 19 px before the bar's face does).
//   • The type line — rows 815–884 (its baseline the prints' 867.9 px, a
//     centred 53 px line's 867.2), from 226 px; the left half's set symbol
//     inline at 1030 px (MH2's ends 20–21 px before the bar's face ends).
//     The right half draws no symbol (TODO 3.9).
//   • Rules — 228–1008 × 927–1426 inside the paper, the lines from the
//     rect's edge (the prints' left-aligned text starts 17.7–18.3 px inside
//     the paper: GRN #224, WHO #77, MH2 #60), the block centred as the
//     prints centre theirs (ink centred on 1178.5 px ± 2), at the 9 pt
//     ladder top (TSR #161 and #186 set two and three lines at 76 px, a
//     74–75 px pitch; MH2's halves 69–74). Some prints also CENTRE a
//     text's lines (MH2 #123, TSR #156 / #161 / #186, C16 #239), others
//     set theirs left (MH2 #60, GRN #224, DMR #209's one- and two-line
//     texts): ours is left-aligned unless the CARD says centred
//     (FrameStyle.rulesAlign, TODO 4.21e — both halves alike).
//   • Both halves are set ALIKE: the right half's title and type slots are
//     `fit: "measured"` too, which an unturned second face draws exactly as
//     the front draws its own (both renderers).
//   • The artist credit and the brand mark — as the battle's.
/** How far the frame's textbox border reaches into a half's rules rect, HD
 *  px: none — the Card Conjurer rules rects lie inside the paper (17–20 px
 *  from its sides: the pack's 211–1025 round 228–1008, 1169–1983 round
 *  1186–1966), where the MSE profile's spanned the window's width and held
 *  33 / 38 px of border. tests/unit/cards/rules-box.test.ts measures the
 *  paper on every colour master. */
export const SPLIT_TEXTBOX_BORDER_PX = { left: 0, right: 0 } as const;
const SPLIT_RULES_PAD_PX = {
  left: SPLIT_TEXTBOX_BORDER_PX.left,
  right: SPLIT_TEXTBOX_BORDER_PX.right,
  top: 0,
  bottom: 0,
} as const;
/** A column of the split PACK's left half, where the master has it: % of
 *  the card's width. */
const splitLeftPct = (packPx: number) => (packPx + SPLIT_RECUT_PX.left) / 21;
/** The same for a column of the pack's RIGHT half. */
const splitRightPct = (packPx: number) => (packPx + SPLIT_RECUT_PX.right) / 21;
/** The right half's slots: the left half's, one half over — the pack's
 *  958 px and the 8 px the two halves' moves differ by (966 px). */
export const SPLIT_HALF_DX_PCT = (958 + SPLIT_RECUT_PX.right - SPLIT_RECUT_PX.left) / 21;
const SPLIT_TITLE: TextSlot = {
  rect: { topPct: 104.5 / 15, leftPct: splitLeftPct(226), widthPct: 804 / 21, heightPct: 105 / 15 },
  sizePct: SPLIT_TITLE_SIZE_PCT,
  fit: "measured",
  colorHex: INK_DARK,
  weight: 600,
  font: "display",
};
const SPLIT_TYPE: TextSlot = {
  rect: { topPct: 815 / 15, leftPct: splitLeftPct(226), widthPct: 804 / 21, heightPct: 69 / 15 },
  sizePct: SPLIT_TYPE_SIZE_PCT,
  fit: "measured",
  colorHex: INK_DARK_SOFT,
  weight: 600,
  font: "display",
};
const SPLIT_RULES: TextSlot = {
  rect: { topPct: 927 / 15, leftPct: splitLeftPct(228), widthPct: 780 / 21, heightPct: 499 / 15 },
  sizePct: rulesPxToPct(RULES_SIZE_PX.standard, "landscape"),
  colorHex: INK_DARK,
  vAlign: "center",
  font: "body",
  padPx: SPLIT_RULES_PAD_PX,
};
const rightHalf = (slot: TextSlot): TextSlot => ({ ...slot, rect: { ...slot.rect, leftPct: slot.rect.leftPct + SPLIT_HALF_DX_PCT } });

const SPLIT: FrameProfile = {
  label: "Split",
  orientation: "landscape",
  // The pack's left window 215–1028 × 239–795, + 0.1 % each side.
  artSlot: { topPct: 15.83, leftPct: splitLeftPct(212.9), widthPct: 817.2 / 21, heightPct: 37.27 },
  costSizePct: SPLIT_COST_DISC_PCT,
  symbolSizePct: SPLIT_SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink-height",
  title: SPLIT_TITLE,
  type: SPLIT_TYPE,
  rules: SPLIT_RULES,
  footer: LANDSCAPE_FOOTER,
  footerTurn: 90,
  // The legal line's place: the mark on display, a clean download's footer
  // text (layout v77).
  copyrightSlot: LANDSCAPE_COPYRIGHT,
  secondFace: {
    rotation: 0,
    costSizePct: SPLIT_COST_DISC_PCT,
    // The pack's right window 1174–1986 × 239–795, + 0.1 % each side.
    artSlot: { topPct: 15.83, leftPct: splitRightPct(1171.9), widthPct: 816.2 / 21, heightPct: 37.27 },
    title: rightHalf(SPLIT_TITLE),
    type: rightHalf(SPLIT_TYPE),
    rules: rightHalf(SPLIT_RULES),
  },
};

// Fuse — the split frame's FUSE dress (TODO 4.7's fuse; research 2026-12-04,
// design-backup/mutate/research). Card Conjurer's 'Fuse' pack is its split
// pack with each half's text box 96 px shorter, a full-width fuse bar under
// the halves and the halves' name and type bars joined across the spine;
// the importer moves its halves onto the prints exactly as split's
// (FUSE_HALF_RECUT = SPLIT_HALF_RECUT's blocks, the spine resampled), so
// every slot is split's — the left half the front, the right half the
// second part — but the boxes and the bar (px of the MASTER, 2100 × 1500;
// measured 2026-12-05 on CMR #456 Wear // Tear, GK1 #45 Turn // Burn, DMC
// #174 and the published master):
//   • The rules boxes — the paper from 913 to 1336 on every key (print's to
//     1339–1342: the pack's lower rows sit 3 px high, as its bar does; no
//     flat zone lets them move), so each half's rules rect is split's from
//     927 to 1331 (split's: to 1426 in a box to 1432) — the same 5 px above
//     the paper's foot.
//   • The fuse bar — its paper 1351–1428 (print's 1354–1431) from the left
//     half's end to the right half's. Print sets ONE line on it in MPlantin
//     (the keyword roman, the reminder italic), centred on the bar (ink
//     centred on 1092–1100 px, CMR / GK1 / DMC / TMC #35 / MOC #343), at
//     about 56 px (FUSE_BAR_SIZE_PX: the line's ink 1534–1597 px wide, the
//     F's stem 36–38 px tall; our MPlantin sets the same words 1548 px wide
//     at 56), its baseline 48–51 px below the paper's top (1404 / 1405 on
//     CMR / GK1 under a top at 1354, 1401 on DMC under 1353) — ours 50 px
//     below the master's (1401 under 1351: FUSE_BAR_RECT, its rows the
//     bar's paper 4 px up).
// Each half in its own colour (TODO 4.26) as split's: the same seam
// (SPLIT_PART_SEAM, x 1092 in the black spine — the joints' tips meet
// there), and the bar's fade across it (FUSE_BAR_FADE_SLOTS).
/** The fuse bar's text size, HD px (see above). */
export const FUSE_BAR_SIZE_PX = 56;
/** Where a half's rules box ends on the fuse masters, HD px (the paper's
 *  foot at 1336, split's 5 px above it). */
const FUSE_RULES_BOTTOM_PX = 1331;
const FUSE_RULES: TextSlot = {
  ...SPLIT_RULES,
  rect: { ...SPLIT_RULES.rect, heightPct: (FUSE_RULES_BOTTOM_PX - 927) / 15 },
};
/** The fuse bar's line: across the bar's paper (1351–1428, from 200 to
 *  1990 px), its rows 4 px up so a centred 56 px line's baseline lands
 *  50 px below the paper's top, as print's does (checked by
 *  tests/unit/render/fuse-bake.test.tsx). */
export const FUSE_BAR_RECT: Rect = { topPct: 1347 / 15, leftPct: 200 / 21, widthPct: 1790 / 21, heightPct: 78 / 15 };
const FUSE: FrameProfile = {
  ...SPLIT,
  label: "Fuse",
  rules: FUSE_RULES,
  secondFace: { ...SPLIT.secondFace!, rules: rightHalf(FUSE_RULES) },
  fuseBar: {
    rules: {
      rect: FUSE_BAR_RECT,
      sizePct: rulesPxToPct(FUSE_BAR_SIZE_PX, "landscape"),
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
      padPx: { x: 0, y: 0 },
    },
  },
};
/** The fuse bar's fade pieces (TODO 4.7's fuse; scripts/lib/cc-frames.mjs
 *  FUSE_BAR_FADE — print's ramp across the seam, measured on GK1 #45, TMC
 *  #35, CMR #456 and DMC #174): x 1036–1092 (in) and 1092–1148 (out) over
 *  the bar's rows 1336–1444 — even px, whole at the 1050 bake. */
const FUSE_BAR_FADE_KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
const fuseBarFadeRect = (x0: number, x1: number): Rect => ({ topPct: 1336 / 15, leftPct: x0 / 21, widthPct: (x1 - x0) / 21, heightPct: (1444 - 1336) / 15 });
export const FUSE_BAR_FADE_SLOTS: readonly FrameOverlaySlot[] = [
  { anatomy: "partBar", side: "in", rect: fuseBarFadeRect(1036, 1092), assetPathTemplate: "/frames/fuse/barfade/in/{key}.png", keys: FUSE_BAR_FADE_KEYS },
  { anatomy: "partBar", side: "out", rect: fuseBarFadeRect(1092, 1148), assetPathTemplate: "/frames/fuse/barfade/out/{key}.png", keys: FUSE_BAR_FADE_KEYS },
];

// Aftermath — the M15 Aftermath frame. A normal TOP half (cast from hand) over a
// BOTTOM half rotated 90° (cast from the graveyard). The top half is a standard
// spell layout (name/cost → small art → type → rules); the bottom half is the
// back-face content rendered ROTATED 90° CLOCKWISE (read by turning the card
// anticlockwise), like the printed Cut // Ribbons and Card Conjurer: the name
// reads top → bottom with its cost at the bottom. (MSE measures its
// `angle: 270` anticlockwise — the same quarter turn — but CSS rotate() turns
// clockwise, so copying it as rotate(270°) turned the half the wrong way,
// TODO 0.22.) The bottom slots are WIDE boxes centered on the rotated bars —
// rotate(90°) around each center lands it on the vertical bar (the box may
// extend off-card before rotation, which is fine). The master is Card
// Conjurer's (layout v38, below); the MSE stack's builder is retired.
//
// Both halves print their text at ONE set of sizes (AFTERMATH_TEXT), like the
// printed cards and Card Conjurer (title/title2, type/type2, rules/rules2 and
// mana/mana2 each share a size). Measured on the 745 px Cut // Ribbons and
// Commit // Memory scans (word widths fitted in our Beleren, cross-checked on
// glyph heights): the name is 0.049–0.053 of the card's width on EITHER half,
// the type line 0.043–0.045, the cost discs ≈ 35 px on both — a regular M15
// card's sizes (DOM Serra Angel measures 0.0525 / 0.0443 the same way), so
// both halves take M15's scan-calibrated title / type / cost sizes. The old
// top half (0.04 / 0.0347 / 0.04) printed a fifth under the card. Rules start
// at the 9 pt standard on both halves and shrink on the ladder. The sideways
// bars are a third of the card long, so a name + cost too long for them at
// these sizes shrinks as one (pips with the name), and a long type line
// shrinks alone (fitLines); the printed cards keep the full sizes.
// Layout v32: M15's sizes are now the shared display sizes (80 / 68 px,
// 72.75 px discs; were 75 / 65 px); the top half keeps its baselines
// (TextSlot.dy), the sideways half keeps centring its text in its bars.
// Layout v38 (TODO 4.21a): Card Conjurer's 'Aftermath' master (the frames
// bucket, scripts/lib/cc-frames.mjs) with its textured cream text boxes,
// replacing the MSE stack of two per-colour pieces with flat white boxes.
// The art slots are the masters' windows + 0.1 %: the top window 115–1385 ×
// 237–704 px on every colour (7.57/11.19/84.87 × 22.44, 1.45 / 1.6 / 2.0 /
// 2.2 px to spare), the sideways window 828–1252 × 1181–1918 (the
// pre-rotation box 44.63/63.62/49.41 × 20.33 centred on it: turned, 826.5–
// 1253.5 × 1178.9–1920.1, 1.5 / 2.1 px to spare). The set symbol draws in
// CC's box (setSymbolBounds: right edge 92.13 %W, centred 37.1 %H) — the
// text slots stay as today (print-matched in 0.22 and v32). The artist
// credit sits on M15's footer line (3.8's slice; AKH Insult // Injury
// centres its second border line at 2015 px, M15's 2020). Colourless = CC's
// artifact frame as a render stand-in, never offered (owner 2026-09-29).
const AFTERMATH_TEXT = {
  titleSizePct: TITLE_SIZE_PCT,
  typeSizePct: TYPE_SIZE_PCT,
  costSizePct: COST_DISC_PCT,
  rulesSizePct: rulesPxToPct(RULES_SIZE_PX.standard),
} as const;

const AFTERMATH: FrameProfile = {
  label: "Aftermath",
  // CC's aftermath symbol box, M15's (packAftermath 0.12 W × 0.041 H = 86 px;
  // layout v32) — see M15's symbolSizePct — in CC's own box (v38).
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  symbolRect: { topPct: 37.1 - 4.1 / 2, leftPct: 80.13, widthPct: 12, heightPct: 4.1 },
  artSlot: { topPct: 11.19, leftPct: 7.57, widthPct: 84.87, heightPct: 22.44 },
  footer: M15.footer,
  costSizePct: AFTERMATH_TEXT.costSizePct,
  // Layout v39 (TODO 4.21a follow-up, owner decision 2026-10-02): the top
  // half's cost onto the prints. AKH #210–214 and HOU #157 (Scryfall PNGs
  // at 1500 × 2100) end their last disc at 1383–1385 px (mean 1384.0) and
  // centre the discs on row 158–161 (mean 159.4); v38's rect ended at
  // 90.5 %W (1357.5 px — the last disc's edge at 1357, 27 px short) with the
  // discs centred 168 px (8.6 px low). The rect runs to 92.3 %W (1384.5
  // px: the cost right-aligns at its end) and costDy lifts the discs 8.6
  // px; the name's baseline (dy) and left edge do not move.
  costDy: -8.6 / 1500,
  title: {
    rect: { topPct: 5.7, leftPct: 8.5, widthPct: 83.8, heightPct: 4.4 },
    sizePct: AFTERMATH_TEXT.titleSizePct,
    dy: keepBaseline(0.05, AFTERMATH_TEXT.titleSizePct),
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    font: "display",
  },
  type: {
    rect: { topPct: 35.4, leftPct: 8, widthPct: 82.7, heightPct: 3.8 },
    sizePct: AFTERMATH_TEXT.typeSizePct,
    dy: keepBaseline(0.0435, AFTERMATH_TEXT.typeSizePct),
    fit: "measured",
    colorHex: INK_DARK_SOFT,
    weight: 600,
    font: "display",
  },
  rules: {
    rect: { topPct: 40.9, leftPct: 7.5, widthPct: 84.5, heightPct: 13.0 },
    sizePct: AFTERMATH_TEXT.rulesSizePct,
    colorHex: INK_DARK,
    vAlign: "start",
    font: "body",
  },
  secondFace: {
    rotation: 90,
    costSizePct: AFTERMATH_TEXT.costSizePct,
    fitLines: true,
    // The bottom half's art window (CC's master: 828–1252 × 1181–1918 px in
    // card space). Like the text slots this is the PRE-rotation wide box
    // centered on the window — rotate(90°) in place lands exactly on it and
    // the art reads upright when the card is turned (layout v38).
    artSlot: { topPct: 63.62, leftPct: 44.63, widthPct: 49.41, heightPct: 20.33 },
    // Wide boxes centered on each rotated bar (rotate 90° → vertical bar).
    // Turned, the name and the type line both start at y 56.5% and the cost
    // ends at 90.8% (Card Conjurer's title2, and the print); the type box is
    // centred on its bar (x 46.4–54.8%).
    title: {
      rect: { topPct: 70.125, leftPct: 64.5, widthPct: 48, heightPct: 7 },
      sizePct: AFTERMATH_TEXT.titleSizePct,
      colorHex: INK_DARK,
      weight: 600,
      font: "display",
    },
    type: {
      rect: { topPct: 70.125, leftPct: 26.6, widthPct: 48, heightPct: 7 },
      sizePct: AFTERMATH_TEXT.typeSizePct,
      colorHex: INK_DARK_SOFT,
      weight: 600,
      font: "display",
    },
    // Card Conjurer's rotated rules box: x 6.94–44.94%, y 57.0–90.57% once
    // turned. Its long side is the line length (47% W = 705 px), its short
    // side the stack of lines (27.15% H = 570 px), so wide text stays inside
    // the white box instead of running into the type bar and off the card.
    rules: {
      rect: { topPct: 60.21, leftPct: 2.44, widthPct: 47, heightPct: 27.15 },
      sizePct: AFTERMATH_TEXT.rulesSizePct,
      colorHex: INK_DARK,
      vAlign: "center",
      font: "body",
    },
  },
};

// Each half in its own colour (TODO 4.26): split's second half (the right,
// after the clockwise turn) and aftermath's lower part are their own
// colour's master past a hard seam. Both seams run through flat black on
// all seven masters: split's gutter is black on every row from x 1071 to
// 1114 (the seam at its centre, 1092 px = 52 %W — 546 px at the 750 bake;
// the prints' gutter centre, DMR #210 / #214 / #215, is 1092.5), and
// aftermath's band between the parts is black on every column from row
// 1135 to 1143 (the seam at 1140 = 54.2857 %H, 570 px at the 750 bake).
export const SPLIT_PART_SEAM: PartColorSeam = { axis: "x", atPct: 52 };
export const AFTERMATH_PART_SEAM: PartColorSeam = { axis: "y", atPct: (1140 / 2100) * 100 };

// Room — Duskmourn's two-door enchantment (LANDSCAPE, TODO 4.27): two door
// bodies side by side, each with its name bar (name + cost) and its text
// box, under ONE picture across the card, with ONE type bar across it
// ("Enchantment — Room", white on a translucent dark face the art runs
// under) and a translucent reminder band under that, where the unlock
// reminder prints once (FrameProfile.reminderBand). The LEFT door is the
// card's front; the RIGHT door its second part (`back_face`) — a second
// face with rotation 0, no type line and no picture of its own.
// Masters: PipGlyph's own derivation from the published split masters
// (scripts/build-room-frames.mjs, numbers scripts/lib/room-2024.mjs —
// measured on the 51 plain paper printings: DSK 24, PDSK 20, DSC 5, PLST 2):
// split's two halves (the left one 5 px right: the pack's −6 px where
// split's is −11), the name-bar block 32 px up, the box block 4 px up, one
// art window, split's type bar run across the card. Every px below is the
// MASTER's (2100 × 1500), measured on the prints:
//   • Names — on the name bars' faces (74–186 px), split's rect 32 px up
//     (its baseline 150.3 px against print's 150.5, DSK #43 / #3 / #227 /
//     #91): the ink starts 229–233 px across on the left door, 1186–1192 on
//     the right — the rects from 225 and 1186 (ROOM_DOOR_DX: the doors'
//     961 px apart, the pack's 958 and the halves' 3 px). The last pip ends
//     where print's does (1026 / 1987 px: DSK #3, #227). The pips sit where
//     print's do on both doors (Room PR 2 measured all 55 scans, 2026-12-19:
//     the disc shadow's bottom row 164 px on every one and on our bake, the
//     discs' centres within ±1 px — no costDy on either door).
//   • The type line — white Beleren at 50 px (ROOM_TYPE_SIZE_PCT), on the
//     shared bar's face (812–886): print's baseline 872 px, its "E" from
//     223 px. The set symbol right of it, SMALLER than on DSK's
//     other cards (DSK's prints 39 px tall here, 73 on the M15 frame —
//     set-symbol-prints.ts): its ink as tall as a 34 px box, the white
//     keyline round it (the dark bar) ~3 px a side
//     (ROOM_SET_SYMBOL_BOX_PCT, "ink-height" as split's), its right edge at
//     print's 1975 px, centred on 852.5 (DSK #43 / #3 / #91 / #129: 1893–
//     1975 × 833–872).
//   • The reminder band — the frame's words (lib/cards/room.ts) in MPlantin
//     italic, white, centred, at print's 6 pt (ROOM_REMINDER_SIZE_PX), in a
//     1600 px column centred on print's (its first line 328–1871 px: the
//     line breaks after "sorcery," as print's does) on the band's face rows
//     912–1029.
//   • The doors' text — the box paper (206–1017, 1168–1979 × 1057–1426), the
//     lines from print's 222 px to 1008 (DSK #43 / #227 / #34 / #91 / #158:
//     ink 222–224 → 1007; the right door's 1181–1186 → 1966), the block
//     centred as print centres it (ink centred on 1239–1247 px), at 72 px
//     (RULES_SIZE_PX.door: print sets the doors smaller than split's halves).
//   • Art — ONE picture under the window (210–1983 × 206–795) AND the bar's
//     and the band's translucent faces down to the band's bevel (1029): the
//     rect the master's see-through pixels span (lib/frames/art-window.ts).
//   • The artist credit and the brand mark — the landscape pair's, down the
//     left border (LANDSCAPE_FOOTER, LANDSCAPE_COPYRIGHT): print's Room sets
//     its collector block and © line there as split and battle do.
// Each door in its own colour (TODO 4.26): the seam runs through the black
// gutter between the bodies (1080–1112 px; 1096) — across the type bar's and
// the band's rims, which print ramps from one door's colour to the other's
// across the gutter (DSK #227 / #230 / #235): ROOM_RIM_FADE_SLOTS (Room PR 2;
// until layout v83 ours switched at the seam).
// Room PR 2 (TODO 4.27) adds, opt-in per card on the PROFILES entry: the
// holofoil stamp on the left border (ROOM_HOLO_STAMP) and the collector line
// down it (ROOM_COLLECTOR) — the portrait card's bottom border, turned.
/** How far the right door's slots sit from the left door's, px: the split
 *  pack's halves 958 px apart, the Room's halves moved 6 and 3 px. */
export const ROOM_DOOR_DX_PX = 961;
const roomPx = (px: number) => px / 21;
// A door's name runs right up to its cost (TODO 4.27, "Room follow-ups" (c),
// layout v85): print sets EVERY plain door name at the full 76 px — the 51
// paper printings, Porcelain Gallery {4}{W}{W} and Restricted Office
// {2}{W}{W} included, their ink as close as 20–21 px to the first disc — so
// the band keeps no gap of its own before the cost (TextSlot.bandGapPct 0:
// the landscape card's 2 % was 42 px, which with the measure's 2 % headroom
// set those names 11–13 % small). The cost row's own shadow and rounding
// stay in the room (costRowWidthPct), and so does the headroom.
const ROOM_TITLE: TextSlot = {
  rect: { topPct: (104.5 - 32) / 15, leftPct: roomPx(225), widthPct: roomPx(801), heightPct: 105 / 15 },
  sizePct: SPLIT_TITLE_SIZE_PCT,
  fit: "measured",
  bandGapPct: 0,
  colorHex: INK_DARK,
  weight: 600,
  font: "display",
};
const ROOM_RULES: TextSlot = {
  rect: { topPct: 1068 / 15, leftPct: roomPx(222), widthPct: roomPx(786), heightPct: 356 / 15 },
  sizePct: rulesPxToPct(RULES_SIZE_PX.door, "landscape"),
  colorHex: INK_DARK,
  vAlign: "center",
  font: "body",
  padPx: SPLIT_RULES_PAD_PX,
};
/** The white ink of the Room's type line and reminder (print's: 241–243 on
 *  every key). */
const ROOM_INK_WHITE = "#f2f2f0";
/** The shared type bar's line (both doors'). */
const ROOM_TYPE: TextSlot = {
  rect: { topPct: 820 / 15, leftPct: roomPx(220), widthPct: roomPx(1795 - 220), heightPct: 69 / 15 },
  sizePct: ROOM_TYPE_SIZE_PCT,
  fit: "measured",
  colorHex: ROOM_INK_WHITE,
  weight: 600,
  font: "display",
};
const roomRightDoor = (slot: TextSlot): TextSlot => ({ ...slot, rect: { ...slot.rect, leftPct: slot.rect.leftPct + roomPx(ROOM_DOOR_DX_PX) } });
/** The see-through span of the Room masters — the window (its black line's
 *  own soft rows from 202), the bar's and the band's translucent faces: 189–
 *  2003 × 202–1029 on every key — + 1.5 / 1 px each side
 *  (ART_WINDOW_OVERSCAN_PCT: 1.05 / 0.75 px). */
export const ROOM_ART_RECT: Rect = { topPct: 201 / 15, leftPct: roomPx(187.5), widthPct: roomPx(1818), heightPct: 830 / 15 };
/** The rarities whose set symbol print outlines in BLACK on the Room's dark
 *  type bar (TODO 4.27, "Room follow-ups" (d), layout v85; measured on the 61
 *  Duskmourn Room printings: every uncommon, rare and mythic, plain and
 *  borderless) — a common's black symbol keeps the white keyline. The ONE
 *  list: v85's card scope reads it too (lib/cards/layout-version.ts). */
export const ROOM_DARK_KEYLINE_RARITIES: readonly Rarity[] = ["uncommon", "rare", "mythic"];
const ROOM_SET_SYMBOL_KEYLINES: Readonly<Partial<Record<Rarity, string>>> = Object.fromEntries(
  ROOM_DARK_KEYLINE_RARITIES.map((rarity) => [rarity, SET_SYMBOL_KEYLINE_BLACK]),
);
const ROOM: FrameProfile = {
  label: "Room",
  orientation: "landscape",
  artSlot: ROOM_ART_RECT,
  costSizePct: SPLIT_COST_DISC_PCT,
  symbolSizePct: ROOM_SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink-height",
  symbolRect: { topPct: (852.5 - 20) / 15, leftPct: roomPx(1975 - 180), widthPct: roomPx(180), heightPct: 40 / 15 },
  // A Keyrune glyph in flat rarity ink on the dark bar: a common's black
  // outlined in white, an uncommon's, a rare's and a mythic's light ink in
  // black, as print outlines them there (layout v85; until then white on
  // every rarity).
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  setSymbolKeylineByRarity: ROOM_SET_SYMBOL_KEYLINES,
  title: ROOM_TITLE,
  type: ROOM_TYPE,
  rules: ROOM_RULES,
  reminderBand: {
    rules: {
      rect: { topPct: 912 / 15, leftPct: roomPx(300), widthPct: roomPx(1600), heightPct: (1029 - 912) / 15 },
      sizePct: rulesPxToPct(ROOM_REMINDER_SIZE_PX, "landscape"),
      colorHex: ROOM_INK_WHITE,
      vAlign: "center",
      font: "body",
      padPx: { x: 0, y: 0 },
    },
    text: ROOM_REMINDER_TEXT,
  },
  footer: LANDSCAPE_FOOTER,
  footerTurn: 90,
  copyrightSlot: LANDSCAPE_COPYRIGHT,
  secondFace: {
    rotation: 0,
    costSizePct: SPLIT_COST_DISC_PCT,
    title: roomRightDoor(ROOM_TITLE),
    // One type line for both doors: the front's bar (never drawn twice).
    type: ROOM_TYPE,
    sharedType: true,
    rules: roomRightDoor(ROOM_RULES),
  },
};
/** The Room's per-door colour seam: the gutter's centre (1096 px). It
 *  crosses the translucent type bar and band, so it is `exact` (no overlap:
 *  an overlapped column there drew a dark line down the bar). */
export const ROOM_PART_SEAM: PartColorSeam = { axis: "x", atPct: (1096 / 2100) * 100, exact: true };
/** The rims' ramp across the doors' seam (TODO 4.27, Room PR 2; owner
 *  decision 3; layout v83): print fades the three rims that run across both
 *  doors — the type bar's top rim, the rim between the bar and the band and
 *  the rim under the band — from one door's colour into the other's across
 *  the gutter (DSK #227 / #230 / #235 and their PDSK turns: the second
 *  door's share 0 by ≈ 1025 px, ½ at 1088–1094, 1 by ≈ 1165). Each piece is
 *  one key's master over the rims' flat pixels beside the seam, its alpha a
 *  linear ramp from 0 at 1028 px to 1 at 1158 (scripts/lib/room-2024.mjs
 *  ROOM_RIM_FADE, scripts/build-room-pieces.mjs): `in` left of the seam
 *  (1028–1096) in the SECOND door's colour, `out` right of it (1096–1158) in
 *  the first's — the fuse bar's mechanism (FUSE_BAR_FADE_SLOTS), drawn only
 *  where the two doors paint two masters. Rows 796–1050: even px, whole at
 *  the 1050 bake. */
const ROOM_RIM_FADE_KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
const roomRimFadeRect = (x0: number, x1: number): Rect => ({ topPct: 796 / 15, leftPct: x0 / 21, widthPct: (x1 - x0) / 21, heightPct: (1050 - 796) / 15 });
export const ROOM_RIM_FADE_SLOTS: readonly FrameOverlaySlot[] = [
  { anatomy: "partBar", side: "in", rect: roomRimFadeRect(1028, 1096), assetPathTemplate: "/frames/room/rimfade/in/{key}.png", keys: ROOM_RIM_FADE_KEYS },
  { anatomy: "partBar", side: "out", rect: roomRimFadeRect(1096, 1158), assetPathTemplate: "/frames/room/rimfade/out/{key}.png", keys: ROOM_RIM_FADE_KEYS },
];

// The Room's BORDERLESS dress (TODO 4.27, Room PR 2b) — Duskmourn's ten
// borderless Rooms, DSK #334–343 (every one `inverted`, the oval stamp):
// the art from the left border to the top, right and bottom edges; each
// door's name on the borderless frame's floating bar; the type bar, the band
// and the boxes where the plain Room has them, outlined in black, the boxes
// the borderless frame's translucent dark box; the plain Room's left border
// with its collector block, stamp and © line. Masters: PipGlyph's own
// derivation of the published room and m15borderless masters
// (scripts/build-room-borderless-frames.mjs, numbers scripts/lib/
// room-borderless-2024.mjs). Measured on the ten printings (2026-12-19):
//   • Every slot is the plain Room's: the names' ink from 225–230 px (the
//     plain prints' 229–233), the doors' text from 223–226 (222–224), the
//     type line, the set symbol and the reminder on the same bar and band —
//     the floating bars sit on the Room's bars' rows within 2 px.
//   • The ink: the names and the doors' text pure white (255 on all ten, as
//     m15borderless's BORDERLESS_INK), the type line and the reminder the
//     plain Room's (252 / 240 on both looks: ROOM_INK_WHITE).
//   • The art: ONE picture from the left border's edge (154 px; 1.5 px of
//     overscan) to the other three edges — under the bars, the band and the
//     boxes, which are all translucent.
//   • The stamp's notch and the collector line: the plain Room's pieces,
//     unchanged (print's arch on the borderless Rooms within 2 px of
//     ROOM_STAMP's: 182–191 px across rows 700–800 against 184–193).
const ROOM_BORDERLESS_INK = "#ffffff";
/** The borderless Room's art: from the left border's edge (154 px) to the
 *  card's other three edges (+ 1.5 px of overscan on the left). */
export const ROOM_BORDERLESS_ART_RECT: Rect = { topPct: 0, leftPct: roomPx(152.5), widthPct: roomPx(2100 - 152.5), heightPct: 100 };
const M15BORDERLESSROOM: FrameProfile = {
  ...ROOM,
  label: "Borderless Room",
  artSlot: ROOM_BORDERLESS_ART_RECT,
  title: { ...ROOM_TITLE, colorHex: ROOM_BORDERLESS_INK },
  rules: { ...ROOM_RULES, colorHex: ROOM_BORDERLESS_INK },
  secondFace: {
    ...ROOM.secondFace!,
    title: roomRightDoor({ ...ROOM_TITLE, colorHex: ROOM_BORDERLESS_INK }),
    rules: roomRightDoor({ ...ROOM_RULES, colorHex: ROOM_BORDERLESS_INK }),
  },
};

// ---------------------------------------------------------------------------
// Showcase set families — per-set "showcase" frame treatments from popular
// recent sets. The MSE pieces ship with their art window already transparent
// (built by scripts/build-showcase-frames.mjs), so these are layout-only
// profiles.
// ---------------------------------------------------------------------------
// In card-width px (cardPx, layout v74 — TODO 3.5): 1 / 2 px at 750.
const SHOWCASE_SHADOW = `0 ${cardPx(1)} ${cardPx(2)} rgba(0,0,0,0.65), 0 0 ${cardPx(2)} rgba(0,0,0,0.5)`;

// The Avatar elemental (TLA #336–353, TLE #305–317) and the Bloomburrow
// woodland (BLB #295–336) showcases (TODO 4.11, layout v69): MSE's drawings
// (magic-m15-showcase-avatar-elemental / -bloomburrow-woodland, upscaled by
// scripts/build-showcase-frames.mjs) with what MSE paints at render time
// built in — the Avatar's ornate title bar (every print wears it) and black
// footer, the woodland's footer in the colour's own tone
// (scripts/lib/mse-showcase-borders.mjs). Both print the M15 text layout:
// the name, type line, rules box, P/T and collector line sit where the
// sets' regular printings set them (TLA / BLB #1–14, same scans: name
// baseline 189 px, type line 1259–1261, the collector rows 1988 / 2027), so
// the profiles are M15's slots at the M15-era family's sizes (`fit:
// "measured"`) with the CC M15 cost row (print: 70.2 px discs, a 78.5 px
// pitch, the row ending at 1386.2 / 1386.3 px). The art runs to the top
// and side edges (the Avatar) or to the side edges between the woodland's
// top band and its medallions — borderless, both, over the footer. White
// name and type ink, no shadow (print's 255,255,255 on every bar); dark
// rules on the paper.
const SHOWCASE_WHITE_INK = "#ffffff";
/** The Avatar's art slot: the masters' window (α < 250 on 0–1499 × 0–1165
 *  px on every key) with the art-window check's 0.05 % to spare. */
export const AVATAR_ART_SLOT: Rect = { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (1168 / 2100) * 100 };
/** The woodland's: its window (0–1499 × 234–1183 on every key). */
export const BLOOMBURROW_ART_SLOT: Rect = { topPct: (232 / 2100) * 100, leftPct: 0, widthPct: 100, heightPct: (954 / 2100) * 100 };
/** MSE's P/T boxes as the builder crops them: the Avatar's framed
 *  parchment box (1159, 1859, 270 × 141 px), the woodland's box with its
 *  vine flourishes (1038, 1863, 445 × 131). */
const AVATAR_PLATE_RECT: Rect = { topPct: (1859 / 2100) * 100, leftPct: (1159 / 1500) * 100, widthPct: (270 / 1500) * 100, heightPct: (141 / 2100) * 100 };
const BLOOMBURROW_PLATE_RECT: Rect = { topPct: (1863 / 2100) * 100, leftPct: (1038 / 1500) * 100, widthPct: (445 / 1500) * 100, heightPct: (131 / 2100) * 100 };
const AVATAR: FrameProfile = {
  ...M15,
  label: "Avatar",
  ...CC_M15_COST,
  artSlot: AVATAR_ART_SLOT,
  title: { ...M15.title, colorHex: SHOWCASE_WHITE_INK },
  type: { ...M15.type, dy: CC_M15_TYPE_DY, colorHex: SHOWCASE_WHITE_INK },
  pt: { ...M15.pt!, plateRect: AVATAR_PLATE_RECT, plateAssetPathTemplate: "/frames/avatar/pt/{color}.png" },
};
const BLOOMBURROW: FrameProfile = {
  ...M15,
  label: "Bloomburrow",
  ...CC_M15_COST,
  artSlot: BLOOMBURROW_ART_SLOT,
  title: { ...M15.title, colorHex: SHOWCASE_WHITE_INK },
  type: { ...M15.type, dy: CC_M15_TYPE_DY, colorHex: SHOWCASE_WHITE_INK },
  pt: { ...M15.pt!, plateRect: BLOOMBURROW_PLATE_RECT, plateAssetPathTemplate: "/frames/bloomburrow/pt/{color}.png" },
};

// The Streets of New Capenna ART DECO showcase (TODO 4.11 wave 2) — SNC
// #296–340, the five families' three-colour cards, and their gilded-foil
// twins #361–405: Card Conjurer's 'Golden Age (SNC)' pack
// (packSNCGilded.js, 1500 × 2100 native; scripts/lib/cc-frames.mjs
// SNC_DECO), which is the frame these cards print — CC's 'Art Deco (SNC)'
// pack draws the Golden Age cards #341–359 instead. ONE master under every
// colour key (print draws one gold filigree for all 90; every card is three
// colours) and its crowned twin (`-legendary`: the arch over the title bar
// every legendary printing carries, the pack's 'Legendary Frame' — its bar
// drawn where the legendary prints draw theirs, 6 px above the plain
// prints', which no flat zone lets us re-cut). The art runs under the
// translucent title bar, type bar and text box (underFrameArt): the window
// is its own slot, the two layers meeting on the opaque gold round it. An
// ADDITION: a new template, no stored card.
/** The window (α < 250 on 120–1379 × 238–1167 px on every master: the
 *  stepped fins narrow it to 143–1356 at its top) with the art-window
 *  check's 0.05 % to spare: 119–1381 × 236–1170 — every edge on the
 *  opaque gold (the fins, the title bar's foot rim, the art's foot rim). */
export const SNCARTDECO_ART_SLOT: Rect = { topPct: (236 / 2100) * 100, leftPct: (119 / 1500) * 100, widthPct: (1262 / 1500) * 100, heightPct: (934 / 2100) * 100 };
/** The art under the frame: every translucent pixel of both masters (α <
 *  250 on 98–1399 × 116–1933 px, the crowned twin's arch from 79) with the
 *  check's spare: 96–1404 × 77–1936 (Card Conjurer's artBounds 96 / 78 /
 *  1308 × 1857, a row higher for the arch). */
export const SNCARTDECO_UNDER_RECT: Rect = { topPct: (77 / 2100) * 100, leftPct: (96 / 1500) * 100, widthPct: (1308 / 1500) * 100, heightPct: (1859 / 2100) * 100 };
/** The pack's plate at its bounds (1156 / 1857, 254 × 134 px, 1:1). */
const SNCARTDECO_PLATE_RECT: Rect = { topPct: (1857 / 2100) * 100, leftPct: (1156 / 1500) * 100, widthPct: (254 / 1500) * 100, heightPct: (134 / 2100) * 100 };
/** White ink on the dark bars and box (print's 255,255,255 at the glyphs'
 *  core), no shadow. */
const SNCARTDECO_INK = "#ffffff";
// Measured on all 90 printings at 1500 × 2100, our bake of each card
// registered on its print region by region (the cost row by normalised
// cross-correlation over our discs' own pixels; the name and type line by
// their white ink). The plain printings (60) set their name and cost row ~4
// px LOWER than the legendary ones (30), under a title bar 6 px lower; one
// slot serves both (no slot follows the crown), so each takes the mean of
// the 90: the name 1 px up (plain +1, legendary −5); the cost row 8 px down
// (plain +9.3, legendary +5.2) and 1.5 px right. Across, the name's pen
// rides its LEFT ink edge (#622 review): print's first ink column against
// ours on the same name, all 90 — 2 px right of ours at −3 px (median, plain
// and legendary alike: print 128–138, e.g. #296 136, #301 131) — so 1 px
// left of M15's pen.
const SNCARTDECO_TITLE_DX_PX = -1;
const SNCARTDECO_TITLE_DY_PX = -1;
const SNCARTDECO_COST_DY_PX = 8;
const SNCARTDECO_COST_DX_PX = 1.5;
/** The type line 4.5 px under the CC baseline (plain +5, legendary +3); the
 *  band's RECT 3 px wider so the set symbol ends 3 px further right (the
 *  legendary prints, where its ink registers; its rows within 1 px). */
const SNCARTDECO_TYPE_DY_PX = 4.5;
const SNCARTDECO_SYMBOL_DX_PX = 3;
const SNCARTDECO: FrameProfile = {
  ...M15,
  label: "Art Deco",
  ...CC_M15_COST,
  costDy: CC_M15_COST.costDy + SNCARTDECO_COST_DY_PX / 1500,
  costDx: CC_M15_COST.costDx + SNCARTDECO_COST_DX_PX / 1500,
  artSlot: SNCARTDECO_ART_SLOT,
  underFrameArt: { rect: SNCARTDECO_UNDER_RECT },
  title: {
    ...M15.title,
    rect: {
      ...M15.title.rect,
      leftPct: M15.title.rect.leftPct + (SNCARTDECO_TITLE_DX_PX / 1500) * 100,
      widthPct: M15.title.rect.widthPct - (SNCARTDECO_TITLE_DX_PX / 1500) * 100,
    },
    dy: M15.title.dy! + SNCARTDECO_TITLE_DY_PX / 1500,
    colorHex: SNCARTDECO_INK,
  },
  type: {
    ...M15.type,
    rect: { ...M15.type.rect, widthPct: M15.type.rect.widthPct + (SNCARTDECO_SYMBOL_DX_PX / 1500) * 100 },
    dy: CC_M15_TYPE_DY + SNCARTDECO_TYPE_DY_PX / 1500,
    colorHex: SNCARTDECO_INK,
  },
  // M15's box: the run's full boxes set their last descender as low as
  // 1922 px (#335) and their lines from x 133; the arch keeps out.
  rules: { ...M15.rules, colorHex: SNCARTDECO_INK },
  // The pack's plate; the digits 4.5 px left of M15's box and 1 px lower,
  // where the run sets them on it (the 30 creatures registered), white; the
  // plate's dark face runs 1180–1384 px (its gold rim either side).
  pt: {
    ...M15.pt!,
    rect: { ...M15.pt!.rect, leftPct: M15.pt!.rect.leftPct - (4.5 / 1500) * 100, topPct: M15.pt!.rect.topPct + (1 / 2100) * 100 },
    inkSpanPct: { leftPct: (1186 / 1500) * 100, rightPct: (1378 / 1500) * 100 },
    colorHex: SNCARTDECO_INK,
    plateRect: SNCARTDECO_PLATE_RECT,
    plateAssetPathTemplate: "/frames/sncartdeco/pt/{color}.png",
  },
};

// MUL Tarkir "Dragon Wing" (TODO 4.11, layout v67) — Card Conjurer's
// 'Tarkir' pack (packTarkir.js, "Tarkir Sketch (MOM)", 1500 × 2100 native;
// scripts/lib/cc-frames.mjs TARKIR), the Multiverse Legends showcase of MUL
// #1 Anafenza, Kin-Tree Spirit (W) and #60 Taigam, Ojutai Master (W/U) and
// their halo-foil twins #131 / #131z / #190 / #190z. Not a Tarkir:
// Dragonstorm frame (those are Draconic, Ghostfire and the borderless clan
// frame). Silver bars and a dark text box, the colour on the dragon wings
// alone — so a two-colour card splits its wings (twoColorSplit; any two
// masters differ only on the wings), a gold card wears gold wings. Its text
// layout is the accurate M15 pack's (the pack's own slots are M15's but for
// the title band, 5.6 px higher in CC, and the type band, 7.4 px higher):
// so M15's slots and the M15-era family's sizes, each laid on the PACK's own
// bars as the six prints lay it on theirs. The pack's drawing is kept as
// drawn — print is the same drawing 0.66 % taller (its title bar 6 px
// higher, its box bottom 6 px lower; docs/FRAMES.md "The MUL Tarkir
// showcase") — and every slot rides the pack's bars.
/** The art slot: the masters' window and its soft shadow (α < 250 on
 *  131–1365 × 232–1158 px on every key — CC's artBounds 131 / 233 / 1235 ×
 *  926) with the art-window check's 0.05 % to spare: 130–1367 × 231–1160. */
const TARKIRDRAGON_ART_SLOT: Rect = { topPct: (231 / 2100) * 100, leftPct: (130 / 1500) * 100, widthPct: (1237 / 1500) * 100, heightPct: (929 / 2100) * 100 };
/** The pack's plate at its ptBounds (1155 / 1850, 274 × 150 px). */
const TARKIRDRAGON_PLATE_RECT: Rect = { topPct: (1850 / 2100) * 100, leftPct: (1155 / 1500) * 100, widthPct: (274 / 1500) * 100, heightPct: (150 / 2100) * 100 };
// Measured on MUL #1 / #60 (and #131 / #190) at 1500 × 2100, each slot
// against its OWN bar: the print registered on the pack's drawing region by
// region (the title bar +2 / −6.4 px on the left / right, the type bar +2 /
// +0.8, the plate +8 / +6), the slot then set where print sets it on its bar.
/** The name and the cost row ride the pack's title bar 7 px above M15's
 *  band (print's baseline 174.5 / 173.8 px under a bar 6.4 px higher than
 *  the pack's: 181.5 on the pack's, where M15's band set it on 188.5; the
 *  pack's own text box agrees, its title y 104 against M15's 109.6). */
const TARKIRDRAGON_TITLE_DY_PX = -7;
/** …and the name's pen 2 px left (print's capitals at 126–127 px, the bar
 *  2 px right of the pack's; Card Conjurer's pack moves it 4). */
const TARKIRDRAGON_TITLE_DX_PX = -2;
/** The type band 4.5 px above M15's — its line on print's baseline (1255.7
 *  under a bar 0.8 px lower: 1254.9 on the pack's, against the CC M15
 *  baseline 1259.5) and the inline set symbol with it (print's centre 1237
 *  → 1236.2; ours sat on 1240.5; the pack's own symbol bounds centre it on
 *  1234) — and its pen 5 px left (print's L at 130 px on the pack's bar,
 *  ours 135; Card Conjurer's pack: 123 against M15's 128). */
const TARKIRDRAGON_TYPE_DY_PX = -4.5;
const TARKIRDRAGON_TYPE_DX_PX = -5;
const TARKIRDRAGON: FrameProfile = {
  ...M15,
  label: "Dragon Wing",
  // The CC M15 row (70 px discs, 78 pitch, its right end — print's right
  // disc ends 1392.5 px, 7 right of ours where the bar is 7 right too),
  // its lift reduced by the band's 7 px move: the discs centred on 155 px,
  // print's 148.75 under its bar (+6.55 → 155.3).
  ...CC_M15_COST,
  costDy: -1.7 / 1500,
  // Two-colour cards split the wings like MUL #60 Taigam (W/U): white wings
  // left, blue right, the gold P/T plate (owner decision 2026-09-25) — the
  // pack's own two-colour dress (packTarkir.js 'Right Half' =
  // tarkir/maskFrame.png, a ramp across 41.7–61.3 %W). Any two of the
  // pack's masters differ only on the wings (x 47–442 and 1069–1457), so
  // the hard seam at 50 %W crosses identical pixels and reads as the ramp.
  // 3+ colours wear the gold "m" wings.
  twoColorSplit: { atPct: 50 },
  artSlot: TARKIRDRAGON_ART_SLOT,
  title: {
    ...M15.title,
    rect: {
      topPct: M15.title.rect.topPct + (TARKIRDRAGON_TITLE_DY_PX / 2100) * 100,
      leftPct: M15.title.rect.leftPct + (TARKIRDRAGON_TITLE_DX_PX / 1500) * 100,
      widthPct: M15.title.rect.widthPct - (TARKIRDRAGON_TITLE_DX_PX / 1500) * 100,
      heightPct: M15.title.rect.heightPct,
    },
  },
  // Black on the silver bar (print's ink 20,22,12: the name's, not M15's
  // softer type ink).
  type: {
    ...M15.type,
    rect: {
      topPct: M15.type.rect.topPct + (TARKIRDRAGON_TYPE_DY_PX / 2100) * 100,
      leftPct: M15.type.rect.leftPct + (TARKIRDRAGON_TYPE_DX_PX / 1500) * 100,
      widthPct: M15.type.rect.widthPct - (TARKIRDRAGON_TYPE_DX_PX / 1500) * 100,
      heightPct: M15.type.rect.heightPct,
    },
    dy: CC_M15_TYPE_DY,
    colorHex: INK_DARK,
  },
  // White on the dark box (print's ink 255,255,255 at its core). M15's box
  // but its foot: the pack's box ends at 1926 px (M15's at 1949), and the
  // prints' full box (MUL #60, nine lines at the 64 px step) sets its last
  // descender on 1912 px, 1906.5 on the pack's — so the box ends at 1911,
  // the layout's last descender 1.4 px inside it.
  rules: {
    ...M15.rules,
    rect: { ...M15.rules.rect, heightPct: ((1911 - 1335.6) / 2100) * 100 },
    colorHex: "#ffffff",
  },
  // The pack's plate; the digits where print sets them on it: the ink-
  // weighted centre of MUL #1 "2/2" and #60 "3/4" at 1928.4 / 1928.0 px on
  // the pack's plate (each print registered on the plate's ends and top
  // rim: +5.8 px), where a 4.4 px lift left it on 1925.8 / 1925.6 and a
  // 1.9 px one on 1927.6 / 1927.4 (the bake lays the box on whole px) — so
  // the box 1.2 px above M15's, its top on a whole px (1893.0): the bake's
  // centre 1928.5. Across, "2/2" (MUL #1) sits within 1 px of print; MUL
  // #60's "3/4" ink ~4 px left of print's — most likely the digits' own
  // ink asymmetry (the box is centred; a 4 and a 3 are not): left as it is,
  // TODO 4.11.
  pt: {
    ...M15.pt!,
    rect: { ...M15.pt!.rect, topPct: M15.pt!.rect.topPct - (1.2 / 2100) * 100 },
    inkSpanPct: { leftPct: (1193 / 1500) * 100, rightPct: (1391 / 1500) * 100 },
    plateRect: TARKIRDRAGON_PLATE_RECT,
    plateAssetPathTemplate: "/frames/tarkirdragon/pt/{color}.png",
  },
};
// The Dungeons & Dragons SOURCEBOOK showcase (TODO 4.11 wave 2) — Card
// Conjurer's 'D&D Sourcebook' pack (packDNDSourcebook.js, 1500 × 2100
// native; scripts/lib/cc-frames.mjs DND), the parchment page of AFR #299–349
// and CLB #375–450. ONE master for every colour key (the page is the same
// on every print; the colour is the art's background). An ADDITION: a new
// template, no stored card. Its text layout is the M15 frame's on the
// page's own lines — the slots measured on print, each against its own
// line, and laid on the pack's (DND_* below).
/** The art slot: the master's window and its torn, half-transparent edges
 *  (α < 250 on 93–1439 × 227–1180 px on every key — CC's artBounds 60 /
 *  231 / 1380 × 949) with the art-window check's 0.05 % to spare:
 *  92–1441 × 226–1183. */
export const DNDSOURCEBOOK_ART_SLOT: Rect = { topPct: (226 / 2100) * 100, leftPct: (92 / 1500) * 100, widthPct: (1349 / 1500) * 100, heightPct: (957 / 2100) * 100 };
/** The pack's plate (260 × 132 px, 1:1) where PRINT sets it — not at the
 *  pack's ptBounds (1161 / 1861): registered on 115 creatures of the run
 *  (the pack's plate matched to each print's rim and outlines, digits left
 *  out), its top edge on 1867 in both sets and its left edge on 1158 (AFR,
 *  50) / 1167 (CLB, 65) — the median of all, 1167 / 1867: 6 px right of and
 *  6 px below the pack's bounds. */
export const DNDSOURCEBOOK_PLATE_PX = { x: 1167, y: 1867, width: 260, height: 132 } as const;
const DNDSOURCEBOOK_PLATE_RECT: Rect = {
  topPct: (DNDSOURCEBOOK_PLATE_PX.y / 2100) * 100,
  leftPct: (DNDSOURCEBOOK_PLATE_PX.x / 1500) * 100,
  widthPct: (DNDSOURCEBOOK_PLATE_PX.width / 1500) * 100,
  heightPct: (DNDSOURCEBOOK_PLATE_PX.height / 2100) * 100,
};
/** The P/T's text box: M15's, moved with the plate (6 px right, 5 px down
 *  — print sets the digits' ink centre 129.5 / 66 px from the plate's
 *  top-left corner, the 115 prints' median; M15's box on the pack's bounds
 *  put ours on 129.5 / 67). */
/** The name's pen 2 px left of M15's (the median first-ink offset over
 *  all 127 prints; AFR's alone 5, CLB's 1). */
const DNDSOURCEBOOK_TITLE_DX_PX = 2;
const DNDSOURCEBOOK_PT_DX_PX = 6;
const DNDSOURCEBOOK_PT_DY_PX = 5;
const DNDSOURCEBOOK: FrameProfile = {
  ...M15,
  label: "D&D Sourcebook",
  ...CC_M15_COST,
  costDy: CC_M15_COST.costDy - 3 / 1500,
  costDx: 12 / 1500,
  artSlot: DNDSOURCEBOOK_ART_SLOT,
  // The name 1.5 px up (its baseline 42.5 px above the title rule on the
  // 127 prints, both sets) and its pen 2 px left (the first ink: ours 5 px
  // right of AFR's, 1 px right of CLB's — the median of all 127, 2).
  title: {
    ...M15.title,
    rect: {
      ...M15.title.rect,
      leftPct: M15.title.rect.leftPct - (DNDSOURCEBOOK_TITLE_DX_PX / 1500) * 100,
      widthPct: M15.title.rect.widthPct + (DNDSOURCEBOOK_TITLE_DX_PX / 1500) * 100,
    },
    dy: M15.title.dy! - 1.5 / 1500,
  },
  type: { ...M15.type, rect: { ...M15.type.rect, topPct: M15.type.rect.topPct + (7 / 2100) * 100 }, dy: CC_M15_TYPE_DY + 3 / 1500 },
  rules: { ...M15.rules, rect: { ...M15.rules.rect, heightPct: ((1877.5 - 1335.6) / 2100) * 100 } },
  pt: {
    ...M15.pt!,
    rect: {
      ...M15.pt!.rect,
      leftPct: M15.pt!.rect.leftPct + (DNDSOURCEBOOK_PT_DX_PX / 1500) * 100,
      topPct: M15.pt!.rect.topPct + (DNDSOURCEBOOK_PT_DY_PX / 2100) * 100,
    },
    // The plate's face on the digits' rows: inside its inner outline
    // (pt.png's columns 24–27 and 232–235), on the plate as placed.
    inkSpanPct: { leftPct: ((DNDSOURCEBOOK_PLATE_PX.x + 28) / 1500) * 100, rightPct: ((DNDSOURCEBOOK_PLATE_PX.x + 231) / 1500) * 100 },
    plateRect: DNDSOURCEBOOK_PLATE_RECT,
    plateAssetPathTemplate: "/frames/dndsourcebook/pt/{color}.png",
  },
};
// The Dominaria United STAINED GLASS showcase (TODO 4.11 wave 2) — Card
// Conjurer's 'Stained Glass (DMU)' pack (packDMUStainedGlass.js, 1500 × 2100
// native; scripts/lib/cc-frames.mjs SG), the leaded-glass frame of DMU
// #287–368 and the Multiverse Legends Dominaria legends (MUL #5 … #59 and
// their twins). w u b r g m masters (c the gold one: no colourless print),
// the ten two-colour pair masters (gold frame, the box turning from the
// first colour to the second), the pack's plates; white ink everywhere (the
// glass is dark). An ADDITION: a new template, no stored card. Its text
// layout is the M15 frame's on the pack's own bars — the slots measured on
// print, each against its own bar (STAINEDGLASS_* below).
/** The art slot: the masters' window (α < 250 on 60–1439 × 233–1167 px on
 *  every key — CC's artBounds 60 / 232 / 1380 × 937) with the art-window
 *  check's 0.05 % to spare: 59–1441 × 231–1170. */
export const STAINEDGLASS_ART_SLOT: Rect = { topPct: (231 / 2100) * 100, leftPct: (59 / 1500) * 100, widthPct: (1382 / 1500) * 100, heightPct: (939 / 2100) * 100 };
/** The pack's plate at its ptBounds (1162 / 1863, 262 × 127 px, 1:1). */
const STAINEDGLASS_PLATE_RECT: Rect = { topPct: (1863 / 2100) * 100, leftPct: (1162 / 1500) * 100, widthPct: (262 / 1500) * 100, heightPct: (127 / 2100) * 100 };
const STAINEDGLASS_INK = { colorHex: SHOWCASE_WHITE_INK } as const;
// Measured on the run's 50 base printings (DMU #287–327, MUL #5 … #59;
// Scryfall PNGs at 1500 × 2100) against our bakes of the same names, types
// and costs, each text registered on its own bar (the prints' title bar sits
// 2.5 px above the pack's, the type bar 2 px below, the box's foot 2 px
// below): white ink (print's name, type line, rules and P/T are white on
// every key, the glass being dark).
/** The name 4.5 px above M15's (its baseline, registered on the title bar:
 *  the median of the 50, M15's sat 4.5 px low); its pen within 1 px. */
const STAINEDGLASS_TITLE_DY_PX = -4.5;
/** The type line 1 px under the CC M15 baseline (registered on the type
 *  bar); its pen within 1 px. */
const STAINEDGLASS_TYPE_DY_PX = 1;
const STAINEDGLASS: FrameProfile = {
  ...M15,
  label: "Stained Glass",
  // The CC M15 disc (70 px, 68–69 px of ink on print, the same pitch) on
  // the run's row: the last disc's ink ends at 1392–1393 px on print, 9.5
  // px right of the CC M15 row's 1383 (whose costDx is 2), and its centre
  // sits 1 px higher against the bar (153.5 under a bar 2.5 px higher than
  // the pack's, where ours sat on 157).
  ...CC_M15_COST,
  costDy: CC_M15_COST.costDy - 1 / 1500,
  costDx: 11.5 / 1500,
  artSlot: STAINEDGLASS_ART_SLOT,
  title: { ...M15.title, dy: M15.title.dy! + STAINEDGLASS_TITLE_DY_PX / 1500, ...STAINEDGLASS_INK },
  type: { ...M15.type, dy: CC_M15_TYPE_DY + STAINEDGLASS_TYPE_DY_PX / 1500, ...STAINEDGLASS_INK },
  // M15's margins (the prints' lines from x 130–133, ours within 1 px) on a
  // box 8.5 px shorter at each end, on M15's centre (1629.6 px: the short
  // texts' ink centres on print and ours agree within 1 px — DMU #292, #294,
  // #323, MUL #19): the run's full boxes end their last descenders on
  // 1912–1918 px (DMU #314, #316, #322, #325, #327, MUL #55), 1908–1914 on
  // the pack's foot (4 px higher than print's: the pack's box ends at 1922,
  // M15's at 1949), and start their first ascenders on 1348–1356.
  rules: { ...M15.rules, rect: { ...M15.rules.rect, topPct: (1345.2 / 2100) * 100, heightPct: ((1914 - 1345.2) / 2100) * 100 }, ...STAINEDGLASS_INK },
  pt: {
    ...M15.pt!,
    ...STAINEDGLASS_INK,
    plateRect: STAINEDGLASS_PLATE_RECT,
    plateAssetPathTemplate: "/frames/stainedglass/pt/{color}.png",
  },
};
// Tarkir draconic (TODO 4.11, layout v68): the gold Tarkir: Dragonstorm
// dragon showcase, TDM #292–326 — MSE's drawing (magic-m15-showcase-tarkir-
// draconic, 646 px, upscaled by scripts/build-showcase-frames.mjs), with the
// black border MSE paints at render time painted under it (the band below
// and beside the dragons; scripts/lib/mse-showcase-borders.mjs). Its text
// layout is the M15 frame's: on the 35 prints the name, type line, rules box
// and collector line sit where the set's regular printings set them (TDM #1–
// 12, same scans) — so M15's slots and the M15-era family's sizes, `fit:
// "measured"`, and the CC M15 cost row as it is (print: 70.4 px discs at a
// 77 px pitch, the row ending at 1385.4 px; registered as #598 registers
// it, the {U} disc's centre 157.0 px against TDM #295's 156.5–157.5 — the
// row is on print; a raw circle fit of the scans reads ~4 px lower, #598's
// image offset and W / B / R / G traps, never a reason to move it). Black
// ink on the parchment bars.
/** The art slot: the master's window (α < 250 on 64–1451 × 242–1179 px on
 *  every key) and the six see-through holes between the dragons' claws at
 *  its edges (from row 240), with the art-window check's 0.05 % to spare. */
export const TARKIRDRACONIC_ART_SLOT: Rect = { topPct: (239 / 2100) * 100, leftPct: (63 / 1500) * 100, widthPct: (1390 / 1500) * 100, heightPct: (944 / 2100) * 100 };
const TARKIRDRACONIC: FrameProfile = {
  ...M15,
  label: "Draconic",
  ...CC_M15_COST,
  artSlot: TARKIRDRACONIC_ART_SLOT,
  // `c` is MSE's STEEL artifact drawing, not its brown colourless one: every
  // colourless printing of the run is an artifact (TDM #323–325, within 3
  // levels of print) — scripts/build-showcase-frames.mjs `sourceKeys`, the
  // plate and the stamp rim with it. (#326, a land that taps for any colour,
  // is a gold `m` card by the importer's land rule.)
  // The type line 2 px below the CC M15 baseline: MSE's type bar sits 2 px
  // lower than the Card Conjurer M15 master's (its outlines at 1185 / 1303
  // px — print's own, TDM #292–326 — against 1184 / 1301), and print sets
  // the line on it as M15 sets it on its own (1263 px; the regular TDM
  // printings 1261 under theirs).
  type: { ...M15.type, dy: CC_M15_TYPE_DY + 2 / 1500 },
  // The P/T in black on MSE's light box ringed by serpents (TDM #321 Ureni
  // "10/10", #301 Magmatic Hellkite): MSE's pt/<c>pt.png, cropped by the
  // builder to 1132,1813 368×188 (it runs to the card's right edge). MSE's
  // pt field (516,811 82×34 on 646×902) centres the value at 1293 × 1928
  // px, where the scans print it; the ink may use the box's light face
  // inside the serpents, 1187–1398 px, so `10/10` and `20/20` print at full
  // size like Ureni's (owner review 2026-09-25, #386).
  pt: {
    rect: { topPct: 89.911, leftPct: 79.876, widthPct: 12.693, heightPct: 3.769 },
    inkSpanPct: { leftPct: 79.1333, rightPct: 93.2 },
    plateRect: { topPct: 86.3333, leftPct: 75.4667, widthPct: 24.5333, heightPct: 8.9524 },
    plateAssetPathTemplate: "/frames/tarkirdraconic/pt/{color}.png",
    sizePct: 0.05,
    colorHex: INK_DARK,
    weight: 700,
  },
};

// LOTR Ring (TODO 4.11, layout v65) — Card Conjurer's 'Ring' pack
// (packRing.js, 1500 × 2100 native; scripts/lib/cc-frames.mjs RING), whose
// text layout is the accurate M15 pack's but for the title bar, which sits
// lower under the scalloped crown every print carries: so M15's slots and
// the M15-era family's sizes, measured against the LTR prints below. The
// pack's drawing is kept as drawn — its top block 12 px below print, its box
// 6 px above (owner 2026-10-22: no lossless re-cut exists) — and every slot
// rides the pack's own bars.
/** The ring's art slot: the pack's own artBounds (149 / 252 / 1202 × 918
 *  px). The masters are opaque but for the round window — see-through on
 *  150–1350 × 254–1160 px with its soft white foot (α 90) down to row 1170,
 *  on every key — so the slot covers it as ONE plain rect and the frame
 *  hides the rect's corners round the circle. */
const LOTR_ART_SLOT: Rect = { topPct: (252 / 2100) * 100, leftPct: (149 / 1500) * 100, widthPct: (1202 / 1500) * 100, heightPct: (918 / 2100) * 100 };
/** The ring pack's plate at its ptBounds (1148 / 1857, 268 × 134 px). */
const LOTR_PLATE_RECT: Rect = { topPct: (1857 / 2100) * 100, leftPct: (1148 / 1500) * 100, widthPct: (268 / 1500) * 100, heightPct: (134 / 2100) * 100 };
/** The name and the cost row ride the pack's title bar, LOTR_TITLE_DY_PX
 *  lower than M15's (CC: title y 120 against M15's 109.6 of 2100). */
const LOTR_TITLE_DY_PX = 10.4;
const LOTR: FrameProfile = {
  ...M15,
  label: "Ring",
  // The CC M15 row (70 px discs, 78 pitch, its right end), CENTRED on the
  // title bar as the prints centre it: the disc's face 124.5–193.5 px under a
  // bar whose outlines are 100.5 / 218.5 on LTR #307 / #310 / #312 (centre
  // −0.3 px off the bar's), where the v61 lift left ours 6 px above it. The
  // bar here is the pack's (113.5 / 231.5): the band's centre 174.2, lifted
  // 2 px — 172.2 in the preview, 172 in the bake's whole px.
  ...CC_M15_COST,
  costDy: -2 / 1500,
  artSlot: LOTR_ART_SLOT,
  // A colourless ARTIFACT paints the pack's blue-grey artifact frame; any
  // other colourless card the brown land frame `c` (the scroll's split,
  // #604 — the ring run prints no colourless card).
  artifactMasterKeys: { c: "a" },
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, topPct: M15.title.rect.topPct + (LOTR_TITLE_DY_PX / 2100) * 100 },
    colorHex: INK_LIGHT,
  },
  // The type line on the CC baseline 2 px lower: the ring prints set it on
  // 1261 px (6 prints) under the same bar as ours, where the CC M15 lift
  // left it on 1259.
  type: { ...M15.type, dy: CC_M15_TYPE_DY + 2 / 1500, colorHex: INK_LIGHT },
  pt: {
    ...M15.pt!,
    // The digits centred on the plate's face (1185–1393 px, its centre
    // 1289): the prints centre them there (1290.3 px on LTR #302 / #310 /
    // #312 / #313 / #328, 4 px below its middle) — CC's box (1184 / 1887)
    // set them 8 px left and 1 px high.
    rect: { topPct: (1888 / 2100) * 100, leftPct: (1191 / 1500) * 100, widthPct: 13.67, heightPct: 3.72 },
    inkSpanPct: { leftPct: (1185 / 1500) * 100, rightPct: (1393 / 1500) * 100 },
    plateRect: LOTR_PLATE_RECT,
    plateAssetPathTemplate: "/frames/lotr/pt/{color}.png",
    colorHex: INK_LIGHT,
  },
};

// LOTR Scroll (TODO 4.11, layout v62) — Card Conjurer's 'Scroll' pack
// (packScroll.js; scripts/lib/cc-frames.mjs SCROLL), whose text layout is
// the accurate M15 pack's number for number (title 8.54/5.22, type
// 8.54/56.64, rules 8.6/63.03/82.8 × 28.75, the P/T box, the set symbol's
// 0.9213 / 0.591): so M15's slots and the M15-era family's sizes, measured
// against the LTR / LTC prints below.
/** The scroll's art window (LOTRSCROLL_ART_SLOT): the masters' see-through
 *  region — the window and the parchment wash over its edges — is 111–1388
 *  × 230–1168 px on every key (CC's artBounds 150/311/1711 × 1252 of 2010 ×
 *  2814 = 111.9–1388.5 × 232.1–1166.4), covered with the art-window check's
 *  0.05 % to spare. */
const LOTRSCROLL_ART_SLOT: Rect = { topPct: 10.9, leftPct: 7.35, widthPct: 85.3, heightPct: 44.82 };
/** The scroll pack's plate at its ptBounds (1492 / 2422, 435 × 266 of the
 *  2010 × 2814 card: 1113.4–1438.1 × 1806.4–2004.9 px at HD). */
const LOTRSCROLL_TITLE_LEFT_PCT = (4 / 1500) * 100;
const LOTRSCROLL_PLATE_RECT: Rect ={ topPct: (2422 / 2814) * 100, leftPct: (1492 / 2010) * 100, widthPct: (435 / 2010) * 100, heightPct: (266 / 2814) * 100 };
const LOTRSCROLL: FrameProfile = {
  ...M15,
  label: "Scroll",
  ...CC_M15_COST,
  artSlot: LOTRSCROLL_ART_SLOT,
  // A colourless ARTIFACT paints the pack's light-blue artifact frame; any
  // other colourless card the brown land frame `c` — a land on print (LTR
  // #712 Shire Terrace; #711 The Shire is green). A colourless creature that
  // is neither draws `c` with the artifact's plate: no print has that shape.
  artifactMasterKeys: { c: "a" },
  // The name starts 4 HD px left of M15's (127.5 → 123.5 px: the median of
  // 12 prints, −1…−7), its band's right end — the cost row's — unchanged.
  title: { ...M15.title, rect: { ...M15.title.rect, leftPct: M15.title.rect.leftPct - LOTRSCROLL_TITLE_LEFT_PCT, widthPct: M15.title.rect.widthPct + LOTRSCROLL_TITLE_LEFT_PCT } },
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  pt: {
    ...M15.pt!,
    plateRect: LOTRSCROLL_PLATE_RECT,
    plateAssetPathTemplate: "/frames/lotrscroll/pt/{color}.png",
  },
};

// The Murders at Karlov Manor DOSSIER showcase (TODO 4.11 wave 2) — Card
// Conjurer's 'Dossier' pack (packDossier.js, 2010 × 2814, downscaled once;
// scripts/lib/cc-frames.mjs DOSSIER), the case-file folder of MKM #336–389
// and #433: a photo clipped to a parchment page, the colour on its corners,
// the bands' rules and the two seals. An ADDITION: a new template, no stored
// card. Its text layout is the M15 frame's at the M15-era family's sizes,
// each slot measured on the run's prints against the pack's own drawing
// (print IS the pack's drawing: the stamp's arch within 1 px) — DOSSIER_*
// below. The title and type bands are tilted on print (their rules rise ~1°
// and ~0.7° left to right, and print sets the name and the type line along
// them); PipGlyph draws its text level, each line where print sets it at
// the band's LEFT end, the cost row where print sets it at the right.
// The measured nudges, HD px — each slot measured on the 41 MKM prints
// without the invisible ink (Scryfall PNGs at 1500 × 2100), the ink read as
// what differs from the built master of the card's colour, and then on our
// own bakes the same way:
/** The name band's right end — and with it the cost row's — 38 px left of
 *  M15's: the folder's clip covers the band's right end, and print ends the
 *  row at 1345 px (the last disc's ring) where the CC M15 row ends at 1380. */
const DOSSIER_COST_IN = 38;
/** The CC M15 disc row 19 px lower: print centres its discs on 176 px (the
 *  band's middle under the tilted rules), where the CC M15 row sat on 157. */
const DOSSIER_COST_DY = 19;
/** The set symbol's right end (the type band's) 17 px left of M15's:
 *  print's MKM symbol spans 1259–1365 px, centred on (1312, 1240), where
 *  M15's band set it on 1278–1381. */
const DOSSIER_SYMBOL_IN = 17;
/** The name's baseline 2 px above M15's: print's 187, ours sat on 189. */
const DOSSIER_TITLE_DY = -2;
/** The type line 4 px under the CC baseline: print's 1264, ours sat on 1260. */
const DOSSIER_TYPE_DY = 4;
/** M15's digit box on the pack's tag 7.5 px up and 1 px left: print's digits'
 *  ink centres on (1289.5, 1914), ours sat on (1290.5, 1921). */
const DOSSIER_PT_DY = -7.5;
const DOSSIER_PT_DX = -1;
/** The collector lines 5 / 4 px above M15's rows (DOSSIER_COLLECTOR). */
const DOSSIER_COLL1_DY = -5;
const DOSSIER_COLL2_DY = -4;
/** The art slot: the masters' tilted photo — see-through (α < 16) on 79–
 *  1392 × 274–1127 px, its anti-aliased rim (α < 250) on 77–1393 × 273–1128,
 *  on every key; CC's artBounds 103 / 365 / 1766 × 1149 of 2010 × 2814 =
 *  76.9–1394.8 × 272.4–1130.0 — with the art-window check's 0.05 % to
 *  spare: 76–1395 × 272–1131. The frame hides the rect's corners round the
 *  tilted photo. */
const DOSSIER_ART_SLOT: Rect = { topPct: (272 / 2100) * 100, leftPct: (76 / 1500) * 100, widthPct: (1319 / 1500) * 100, heightPct: (859 / 2100) * 100 };
/** The pack's P/T tag at its ptBounds (1538 / 2468, 392 × 195 of the 2010 ×
 *  2814 card: 1147.6–1440.1 × 1841.9–1987.4 px at HD). */
const DOSSIER_PLATE_RECT: Rect = { topPct: (2468 / 2814) * 100, leftPct: (1538 / 2010) * 100, widthPct: (392 / 2010) * 100, heightPct: (195 / 2814) * 100 };
const DOSSIER: FrameProfile = {
  ...M15,
  label: "Dossier",
  ...CC_M15_COST,
  costDy: CC_M15_COST_DY + DOSSIER_COST_DY / 1500,
  artSlot: DOSSIER_ART_SLOT,
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, widthPct: M15.title.rect.widthPct - (DOSSIER_COST_IN / 1500) * 100 },
    dy: M15.title.dy! + DOSSIER_TITLE_DY / 1500,
  },
  type: {
    ...M15.type,
    rect: { ...M15.type.rect, widthPct: M15.type.rect.widthPct - (DOSSIER_SYMBOL_IN / 1500) * 100 },
    dy: CC_M15_TYPE_DY + DOSSIER_TYPE_DY / 1500,
  },
  pt: {
    ...M15.pt!,
    rect: { ...M15.pt!.rect, topPct: M15.pt!.rect.topPct + (DOSSIER_PT_DY / 2100) * 100, leftPct: M15.pt!.rect.leftPct + (DOSSIER_PT_DX / 1500) * 100 },
    plateRect: DOSSIER_PLATE_RECT,
    plateAssetPathTemplate: "/frames/dossier/pt/{color}.png",
  },
};

// The Strixhaven MYSTICAL ARCHIVE showcase (TODO 4.11 wave 2) — Card
// Conjurer's 'Mystical Archive (STA)' pack (packMysticalArchive.js, 2010 ×
// 2814, downscaled once; scripts/lib/cc-frames.mjs MA), the gold ornament
// over edge-to-edge art of STA #1–63 (2021, English). An ADDITION: a new
// template, no stored card. Its text layout is the M15 frame's (the pack's
// own numbers are M15's but for the rules box), each slot measured on the
// 63 prints against its own line.
/** The art slot: the masters' see-through region — edge to edge, 0–1500 ×
 *  253–1822 px on every key (CC's artBounds 0 / 0.1205 / 1 × 0.7539: 253–
 *  1836 px) — covered with the art-window check's 0.05 % to spare. */
export const MYSTICALARCHIVE_ART_SLOT: Rect = { topPct: (251 / 2100) * 100, leftPct: 0, widthPct: 100, heightPct: (1587 / 2100) * 100 };
/** The pack's plate at its ptBounds (1135 / 1848, 317 × 159 px). */
const MYSTICALARCHIVE_PLATE_RECT: Rect = { topPct: (1848 / 2100) * 100, leftPct: (1135 / 1500) * 100, widthPct: (317 / 1500) * 100, heightPct: (159 / 2100) * 100 };
/** The name's pen 2 px left of M15's, the type line's 5 px (print: ink from
 *  129 / 128 px, the median over the 63 prints; ours from 131 / 133). */
const MYSTICALARCHIVE_TITLE_LEFT_PCT = (2 / 1500) * 100;
const MYSTICALARCHIVE_TYPE_LEFT_PCT = (5 / 1500) * 100;
const MYSTICALARCHIVE: FrameProfile = {
  ...M15,
  label: "Mystical Archive",
  ...CC_M15_COST,
  // The cost row on print's (the 63 prints: the last symbol's outline ring
  // 77 px across, centred on 1352.5 / 151.5 px — its right edge 1391, q
  // 1389–1394; top 113, foot 190): the family's 70 px disc on that centre,
  // 6 px above and 4 px right of the CC M15 row's (1348 / 157). Print draws
  // its symbols in Card Conjurer's OUTLINE style (a pale disc, the symbol in
  // its colour, a dark ring, no shadow) — no symbol style draws that yet:
  // the discs are the family's.
  costDy: CC_M15_COST.costDy - 6 / 1500,
  costDx: CC_M15_COST.costDx + 4 / 1500,
  artSlot: MYSTICALARCHIVE_ART_SLOT,
  // A colourless ARTIFACT paints the pack's silver artifact frame; any other
  // colourless card its 'Land Frame' `c` — the scroll's split, unprinted.
  artifactMasterKeys: { c: "a" },
  // The name's baseline 5 px above M15's (print 184, ours 189), its pen 2 px
  // left; the band's right end — the cost row's room — unchanged.
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, leftPct: M15.title.rect.leftPct - MYSTICALARCHIVE_TITLE_LEFT_PCT, widthPct: M15.title.rect.widthPct + MYSTICALARCHIVE_TITLE_LEFT_PCT },
    dy: M15.title.dy! - 5 / 1500,
  },
  // The type line 1 px below the CC M15 baseline (print 1261, ours 1260),
  // its pen 5 px left; the band's right end (the set symbol) unchanged.
  type: {
    ...M15.type,
    rect: { ...M15.type.rect, leftPct: M15.type.rect.leftPct - MYSTICALARCHIVE_TYPE_LEFT_PCT, widthPct: M15.type.rect.widthPct + MYSTICALARCHIVE_TYPE_LEFT_PCT },
    dy: CC_M15_TYPE_DY + 1 / 1500,
  },
  // The rules block 3 px higher and 2 px left of M15's (the 63 prints'
  // blocks against ours of the same text: first ink +4, last +4, first-ink
  // x +2 — the same breaks and size, the block moved).
  rules: { ...M15.rules, rect: { ...M15.rules.rect, topPct: M15.rules.rect.topPct - (3 / 2100) * 100, leftPct: M15.rules.rect.leftPct - (2 / 1500) * 100 } },
  pt: {
    ...M15.pt!,
    plateRect: MYSTICALARCHIVE_PLATE_RECT,
    plateAssetPathTemplate: "/frames/mysticalarchive/pt/{color}.png",
  },
};

// The Doctor Who TARDIS showcase (TODO 4.11 wave 2) — Card Conjurer's
// 'TARDIS' pack (packTARDIS.js, 1500 × 2100 native; scripts/lib/cc-frames.mjs
// TARDIS), the police box of WHO #535–564, their serialized twins and their
// surge-foil twins #1126–1155: the blue doors round the art, the black name
// and type bars, the paneled blue text box, a stripe down each side and a
// brace at the window's top corners in the card's colour; white ink
// everywhere (the bars are black, the box dark blue). An ADDITION: a new
// template, no stored card. Its text layout is the M15 frame's at the
// family's sizes on the pack's own bars (the title bar 104–223 px, the type
// bar 1179–1305 — M15's within 1 px), each slot measured on the run's 30
// base printings (Scryfall PNGs at 1500 × 2100, registered on the pack's
// drawing: the scans sit 3 px right of it) against our bakes of the same
// names, types and costs — TARDIS_* below. Print sets the name and the type
// line in a sans serif's capitals and the P/T in a serif; PipGlyph keeps
// its faces (no font is added for a frame).
/** The art slot: the masters' window — see-through (α < 16) on 116–1384 ×
 *  265–1160 px, its anti-aliased rim (α < 250) on 115–1385 × 264–1161, on
 *  every key; CC's artBounds 115 / 264 / 1271 × 898 — with the art-window
 *  check's 0.05 % to spare: 114–1387 × 262–1164. The brace hides the
 *  rect's top corners. */
export const TARDIS_ART_SLOT: Rect = { topPct: (262 / 2100) * 100, leftPct: (114 / 1500) * 100, widthPct: (1273 / 1500) * 100, heightPct: (902 / 2100) * 100 };
/** The set symbol's ring on the type bar: white, 1271–1400 × 1170–1312 px,
 *  centred on (1335.5, 1241) — print centres the set's symbol in it. */
const TARDIS_SYMBOL_CENTRE_PX = { x: 1335.5, y: 1241 } as const;
/** The symbol box, right-aligned in its rect (FrameProfile.symbolRect), so
 *  the rect's right end is the ring's centre plus half the box: a square
 *  icon is centred in the ring. */
const TARDIS_SYMBOL_BOX_PX = SET_SYMBOL_BOX_PCT * 1500;
export const TARDIS_SYMBOL_RECT: Rect = {
  topPct: ((TARDIS_SYMBOL_CENTRE_PX.y - TARDIS_SYMBOL_BOX_PX / 2) / 2100) * 100,
  leftPct: ((TARDIS_SYMBOL_CENTRE_PX.x + TARDIS_SYMBOL_BOX_PX / 2 - 180) / 1500) * 100,
  widthPct: 12,
  heightPct: (TARDIS_SYMBOL_BOX_PX / 2100) * 100,
};
/** The type line ends 9 px short of the ring's left edge (1271 px). */
const TARDIS_TYPE_RIGHT_PX = 1262;
/** The pack's P/T box at its ptBounds (1133 / 1850, 299 × 173 px, 1:1). */
const TARDIS_PLATE_RECT: Rect = { topPct: (1850 / 2100) * 100, leftPct: (1133 / 1500) * 100, widthPct: (299 / 1500) * 100, heightPct: (173 / 2100) * 100 };
/** The P/T digits' box: CC's (1193 / 1891, 195 × 78 px) — centred on the
 *  box's black face (1186–1388 × 1879–1969 px). */
const TARDIS_PT_RECT: Rect = { topPct: (1891 / 2100) * 100, leftPct: (1193 / 1500) * 100, widthPct: (195 / 1500) * 100, heightPct: (78 / 2100) * 100 };
const TARDIS_INK = { colorHex: SHOWCASE_WHITE_INK } as const;
// The measured nudges, HD px (the run's 30 base printings against our bakes
// of the same names, types and costs; print registered on the pack):
/** The name's baseline 3 px above M15's: print's 185 on every printing,
 *  ours sat on 188. Its pen within 3 px of print's (126–131 by the first
 *  letter; M15's 129–132), kept. */
const TARDIS_TITLE_DY = -3;
/** The CC M15 disc row 4 px lower: print centres its discs on 160.5 px (the
 *  title bar's black is 104–223), where the CC M15 row sits on 156.5; the
 *  row's right end is print's (1384) and so is its pitch. */
const TARDIS_COST_DY = 4;
/** The type line 2 px under the CC baseline: print sets a full-size line on
 *  1261–1263 px (#535, #538, #549, #550), ours sat on 1259. (Print CENTRES a
 *  long line it sets smaller — "LEGENDARY CREATURE — TIME LORD DOCTOR" on
 *  1255 —, where PipGlyph keeps a shrunk line on its band's baseline.) */
const TARDIS_TYPE_DY = 2;
/** CC's digit box 2 px left and 1 px up: print's digits' ink centres on
 *  (1285, 1924) — a serif's, 60 px tall — ours on (1288.5, 1925). */
const TARDIS_PT_DX = -2;
const TARDIS_PT_DY = -1;
/** The collector lines 6 / 5 px above M15's rows (TARDIS_COLLECTOR). */
const TARDIS_COLL1_DY = -6;
const TARDIS_COLL2_DY = -5;
/** The rules box: M15's margins on print's rows — the run's full boxes set
 *  their first ascenders on 1354–1360 px and their last descenders on
 *  1877–1897 (registered), 14 px under M15's first line. */
const TARDIS_RULES_TOP_PX = 1350;
const TARDIS_RULES_BOTTOM_PX = 1902;
const TARDIS: FrameProfile = {
  ...M15,
  label: "TARDIS",
  ...CC_M15_COST,
  costDy: CC_M15_COST_DY + TARDIS_COST_DY / 1500,
  artSlot: TARDIS_ART_SLOT,
  symbolRect: TARDIS_SYMBOL_RECT,
  title: { ...M15.title, dy: M15.title.dy! + TARDIS_TITLE_DY / 1500, ...TARDIS_INK },
  type: {
    ...M15.type,
    rect: { ...M15.type.rect, widthPct: ((TARDIS_TYPE_RIGHT_PX - (M15.type.rect.leftPct / 100) * 1500) / 1500) * 100 },
    dy: CC_M15_TYPE_DY + TARDIS_TYPE_DY / 1500,
    ...TARDIS_INK,
  },
  rules: {
    ...M15.rules,
    rect: { ...M15.rules.rect, topPct: (TARDIS_RULES_TOP_PX / 2100) * 100, heightPct: ((TARDIS_RULES_BOTTOM_PX - TARDIS_RULES_TOP_PX) / 2100) * 100 },
    ...TARDIS_INK,
  },
  pt: {
    ...M15.pt!,
    ...TARDIS_INK,
    rect: { ...TARDIS_PT_RECT, topPct: TARDIS_PT_RECT.topPct + (TARDIS_PT_DY / 2100) * 100, leftPct: TARDIS_PT_RECT.leftPct + (TARDIS_PT_DX / 1500) * 100 },
    inkSpanPct: { leftPct: (1186 / 1500) * 100, rightPct: (1389 / 1500) * 100 },
    plateRect: TARDIS_PLATE_RECT,
    plateAssetPathTemplate: "/frames/tardis/pt/{color}.png",
  },
};

// The RAVNICA CITY showcase (TODO 4.61) — Card Conjurer's 'Ravnica City
// (MOM)' pack (packRavnica.js, 1500 × 2100 native; scripts/lib/cc-frames.mjs
// RAVNICA), the city skyline of Multiverse Legends' Ravnica legends, MOM
// #303, MAT #90 / #219 and MKM #317–323: towers and domes in the card's
// colour round the art, one beige parchment for the bars and the box in
// every colour, a domed roofline over the title bar on every (legendary)
// print. An ADDITION: a new template, no stored card. The pack's text layout
// is the accurate M15 pack's number for number (title 8.54 / 5.22, type 8.54
// / 56.64, rules 8.6 / 63.03 / 82.8 × 28.75, the P/T box 79.28 / 90.2, the
// set symbol 0.9213 / 0.591) and its bars are M15's rows, so the profile is
// M15's slots at the M15-era family's sizes with the Card Conjurer M15 cost
// row, each slot measured on the run's 14 plain printings (Scryfall PNGs at
// 1500 × 2100, registered on the pack's drawing) against our bakes of the
// same names, types and costs — RAVNICACITY_* below. Print sets the name and
// the type line in Beleren and the rules in MPlantin, as PipGlyph does.
/** The art slot: the masters' window — see-through (α = 0) on 109–1388 ×
 *  239–1164 px, its anti-aliased rim (α < 250) on 108–1389 × 237–1166, on
 *  every key (CC's artBounds 108 / 237, 1283 × 930) — with the art-window
 *  check's 0.05 % to spare: 107–1391 × 236–1168. The towers and domes hide
 *  the rect's lower corners. */
export const RAVNICACITY_ART_SLOT: Rect = { topPct: (236 / 2100) * 100, leftPct: (107 / 1500) * 100, widthPct: (1284 / 1500) * 100, heightPct: (932 / 2100) * 100 };
/** The pack's P/T plate at its ptBounds (1152 / 1855, 287 × 145 px, 1:1). */
const RAVNICACITY_PLATE_RECT: Rect = { topPct: (1855 / 2100) * 100, leftPct: (1152 / 1500) * 100, widthPct: (287 / 1500) * 100, heightPct: (145 / 2100) * 100 };
// The measured nudges, HD px (the run's 14 plain printings, registered on
// the pack, against our bakes of the same names, types and costs):
/** The name's baseline 2 px above M15's: print's 186 on 12 of the 14
 *  (185–187), ours sat on 188. */
const RAVNICACITY_TITLE_DY = -2;
/** The CC M15 disc row as it is: print's last disc ends and centres where
 *  ours does (within 2 px; its discs ~67 px against the family's 70). */
const RAVNICACITY_COST_DY = 0;
/** The type line 2 px under the CC baseline: print's full-size lines sit on
 *  1259–1261 (the median card 2 px under ours, 1258–1259). Print sets a long
 *  line smaller and CENTRED (MKM #318's "Shapeshifter Detective" on 1256),
 *  where PipGlyph keeps a shrunk line on its band's baseline. */
const RAVNICACITY_TYPE_DY = 2;
/** M15's digit box on the pack's plate 3.5 px right: print's digits' ink
 *  centres on 1289.5–1293.5 × 1927–1929 (61 px tall), ours on 1284.5–1292.5
 *  × 1928 (59) for the same digits — the median card 3.5 px left. */
const RAVNICACITY_PT_DX = 3.5;
const RAVNICACITY_PT_DY = 0;
/** The plate's face on the digits' rows (1899–1958 px), measured on the
 *  plate itself — never M15's span, which sits 3.5 px left of this box: a
 *  cushion inside a dark outline, 1199–1390 px at the rows' ends and
 *  1185–1407 at their middle, whose half-way line (luminance 120 between
 *  the ~205 face and the outline) averages 1190.8 and 1399.7 px over those
 *  rows — the same on every plate (the gems sit above and below them). M15's
 *  rule (the average of its bowed bevel); the digit box's centre (1295.2)
 *  sits mid-face, 104.2 px of room left and 104.8 right. */
const RAVNICACITY_PT_INK_SPAN = { leftPct: (1191 / 1500) * 100, rightPct: (1400 / 1500) * 100 };
/** The collector lines 3 / 3 px above M15's rows (RAVNICACITY_COLLECTOR). */
const RAVNICACITY_COLL1_DY = -3;
const RAVNICACITY_COLL2_DY = -3;
const RAVNICACITY: FrameProfile = {
  ...M15,
  label: "Ravnica City",
  ...CC_M15_COST,
  costDy: CC_M15_COST_DY + RAVNICACITY_COST_DY / 1500,
  artSlot: RAVNICACITY_ART_SLOT,
  // A colourless ARTIFACT paints the pack's 'Artifact Frame'; any other
  // colourless card its 'Colorless Frame' `c` (the run prints neither).
  artifactMasterKeys: { c: "a" },
  title: { ...M15.title, dy: M15.title.dy! + RAVNICACITY_TITLE_DY / 1500 },
  type: { ...M15.type, dy: CC_M15_TYPE_DY + RAVNICACITY_TYPE_DY / 1500 },
  pt: {
    ...M15.pt!,
    rect: { ...M15.pt!.rect, topPct: M15.pt!.rect.topPct + (RAVNICACITY_PT_DY / 2100) * 100, leftPct: M15.pt!.rect.leftPct + (RAVNICACITY_PT_DX / 1500) * 100 },
    inkSpanPct: RAVNICACITY_PT_INK_SPAN,
    plateRect: RAVNICACITY_PLATE_RECT,
    plateAssetPathTemplate: "/frames/ravnicacity/pt/{color}.png",
  },
  // The plate follows the master drawn (plateKeyFor): a colourless
  // ARTIFACT paints the pack's artifact plate `a` on its artifact master,
  // any other colourless card the colourless plate `c` on the 'Colorless
  // Frame' (the run prints neither).
  artifactPlateKeys: { c: "a" },
};

// The Innistrad: DOUBLE FEATURE frame (TODO 5.9, its one-faced part) — Card
// Conjurer's 'Double Feature (DBL)' pack (packDoubleFeature.js, 2010 × 2814,
// downscaled once; scripts/lib/cc-frames.mjs DBL), the black-and-white
// "silver screen" dress of DBL 2022: dark bars and a dark text box, a thin
// field in the card's colour, white ink everywhere. An ADDITION: two new
// templates, no stored card. The pack's window, bars, box and plate are the
// regular M15 frame's (the window 116–1383 × 238–1164 px on every key, M15's
// own), so the text layout is the Card Conjurer M15 frames' — the cost row
// (CC_M15_COST), the type line's baseline (CC_M15_TYPE_DY) and the art
// window (CC_M15_ART_SLOT) — with white ink, measured on the run's printings
// against our bakes of the same cards (DOUBLEFEATURE_* below). Print sets the
// name and the type line in Beleren and the rules in MPlantin, as PipGlyph
// does; no font is added.
const DOUBLEFEATURE_INK = { colorHex: SHOWCASE_WHITE_INK } as const;
/** The pack's P/T box at its bounds (1555 / 2492, 353 × 179 of the 2010 ×
 *  2814 card → 1160.4 / 1859.6, 263.4 × 133.6 px): a dark face in a rim of
 *  the card's colour, no drop shadow. */
const DOUBLEFEATURE_PLATE_RECT: Rect = { leftPct: (1555 / 2010) * 100, topPct: (2492 / 2814) * 100, widthPct: (353 / 2010) * 100, heightPct: (179 / 2814) * 100 };
/** The plate's dark face on the digits' row: 1183–1399 px (the pack's x
 *  30–321 of 353). */
const DOUBLEFEATURE_PT_INK_SPAN = { leftPct: (1183 / 1500) * 100, rightPct: (1399 / 1500) * 100 };
/** Every artifact of the run prints the pack's artifact frame, whatever its
 *  colour (DBL #23 Hedgewitch's Mask white, #111 Mask of Griselbrand black,
 *  #142 Geistflame Reservoir red, #171 Bramble Armor green, #252 The
 *  Celestus colourless): every colour key's ARTIFACT paints `a`. */
const DOUBLEFEATURE_ARTIFACT_MASTERS = { w: "a", u: "a", b: "a", r: "a", g: "a", m: "a", c: "a" } as const;
// The measured nudges, HD px — 25 one-faced printings (DBL #1 … #305, every
// colour, gold, artifacts; Scryfall PNGs at 1500 × 2100) against our bakes of
// the same names, types, costs and P/T, each print registered on the bake by
// the bars' edges and ends with a scale and a shift per axis (the scans run
// 0.5 % larger than the card: a tighter crop):
/** The name's baseline 2 px above M15's: print's 186 on 22 of 25 printings
 *  (184–187), ours sat on 188. Its pen within 1 px of print's, kept. */
const DOUBLEFEATURE_TITLE_DY = -2;
/** The type line 5 px under the CC M15 baseline: print sets it on 1264 (24
 *  of 25 within 1263–1265), ours on 1259 — DBL (2022) is a pre-2023 print,
 *  which sets its type line lower than the 2023+ prints CC_M15_TYPE_DY is
 *  measured on. Its pen 2 px left of ours, kept. */
const DOUBLEFEATURE_TYPE_DY = 5;
// Kept as M15's: the cost row (print's discs 1.4 px lower, −2.8 … +4.2, the
// row's right end on ours), the P/T digits (0, −1 … +1) and the collector
// line's first row (0 on all 25); its second row is DOUBLEFEATURE_COLLECTOR's.
const DOUBLEFEATURE_PT = {
  ...M15.pt!,
  ...DOUBLEFEATURE_INK,
  inkSpanPct: DOUBLEFEATURE_PT_INK_SPAN,
  plateRect: DOUBLEFEATURE_PLATE_RECT,
  plateAssetPathTemplate: "/frames/doublefeature/pt/{color}.png",
} satisfies FrameProfile["pt"];
const DOUBLEFEATURE: FrameProfile = {
  ...M15,
  label: "Double Feature",
  ...CC_M15_COST,
  artSlot: CC_M15_ART_SLOT,
  artifactMasterKeys: DOUBLEFEATURE_ARTIFACT_MASTERS,
  title: { ...M15.title, dy: M15.title.dy! + DOUBLEFEATURE_TITLE_DY / 1500, ...DOUBLEFEATURE_INK },
  type: { ...M15.type, dy: CC_M15_TYPE_DY + DOUBLEFEATURE_TYPE_DY / 1500, ...DOUBLEFEATURE_INK },
  rules: { ...M15.rules, ...DOUBLEFEATURE_INK },
  pt: DOUBLEFEATURE_PT,
};
/** Its land dress: M15LAND's slots (no cost) with the same ink and nudges;
 *  a land creature draws the spell frame's plates (the pack has no land
 *  plate). */
const DOUBLEFEATURELAND: FrameProfile = {
  ...M15LAND,
  label: "Double Feature Land",
  title: { ...M15LAND.title, dy: M15LAND.title.dy! + DOUBLEFEATURE_TITLE_DY / 1500, ...DOUBLEFEATURE_INK },
  type: { ...M15LAND.type, dy: M15LAND.type.dy! + DOUBLEFEATURE_TYPE_DY / 1500, ...DOUBLEFEATURE_INK },
  rules: { ...M15LAND.rules, ...DOUBLEFEATURE_INK },
  pt: DOUBLEFEATURE_PT,
};

// The Modern Horizons 2 SKETCH showcase (TODO 4.67) — Card Conjurer's
// 'Sketch Cards (MH2)' pack (packMH2.js, 1500 × 2100 native; scripts/lib/
// cc-frames.mjs MH2), the pencil-and-wash frame of MH2 #327–380 — and its
// artifact dress (the artifact frame's field under the colour's bars and
// box, as the run's coloured artifacts print it). ADDITIONS: two new
// templates, no stored card. The pack is drawn on the regular M15 frame's
// geometry (its window 115–1384 × 237–1165 px, a px wider and taller than
// the accurate masters', and the M15 pack's text layout), so the text layout
// is the Card Conjurer M15 frames' — the cost row (CC_M15_COST) and the type
// line's baseline (CC_M15_TYPE_DY) — with the art slot the pack's own window
// (MH2SKETCH_ART_SLOT: CC_M15_ART_SLOT misses its extra px), the plate at the
// pack's bounds and the nudges measured on the run's printings against our
// bakes of the same cards (MH2SKETCH_* below). Print sets the name and the type line in Beleren and
// the rules in MPlantin, as PipGlyph does; no font is added.
/** The pack's P/T box at its bounds (0.748 / 0.8796, 0.204 × 0.072 of the
 *  card → 1122 / 1847.2, 306 × 151.2 px): the plate's face in a rim of the
 *  card's colour, a sketched shadow under it. */
const MH2SKETCH_PLATE_RECT: Rect = { leftPct: 74.8, topPct: 87.96, widthPct: 20.4, heightPct: 7.2 };
/** The plate's face on the digits' rows: between its inner outline's two
 *  sides (the pack's x 67–71 and 278–288 of 306 → 1192–1403 px). */
const MH2SKETCH_PT_INK_SPAN = { leftPct: (1192 / 1500) * 100, rightPct: (1403 / 1500) * 100 };
/** The digits' box: the pack's own text bounds (packMH2.js `pt`: 0.796 /
 *  0.9029, 0.1367 × 0.0372), 4.8 px right of and 1.9 px under M15's — the
 *  plate's face sits there. */
const MH2SKETCH_PT_RECT: Rect = { leftPct: 79.6, topPct: 90.29, widthPct: 13.67, heightPct: 3.72 };
const MH2SKETCH_PT = {
  ...M15.pt!,
  rect: MH2SKETCH_PT_RECT,
  inkSpanPct: MH2SKETCH_PT_INK_SPAN,
  plateRect: MH2SKETCH_PLATE_RECT,
  plateAssetPathTemplate: "/frames/mh2sketch/pt/{color}.png",
} satisfies FrameProfile["pt"];
/** The pack's art window (115–1384 × 237–1165 px on every master, one px
 *  left of and above the accurate masters' that CC_M15_ART_SLOT is cut for)
 *  covered with the art-window check's 0.05 % to spare: the pack's own
 *  artBounds (0.0767 / 0.1129 / 0.8476 × 0.4429 → 115.05–1386.45 ×
 *  237.09–1167.18 px) moved out to 114 / 235.2 px on its left and top, its
 *  right and bottom kept (overscan 1 / 1.45 / 1.8 / 1.6 px). */
const MH2SKETCH_ART_SLOT: Rect = { topPct: 11.2, leftPct: 7.6, widthPct: 84.83, heightPct: 44.38 };
// The measured nudges, HD px — 14 mono-colour creature printings (MH2 #333,
// #335, #337, #339, #343, #344, #347, #350–353, #355, #356, #358; Scryfall
// PNGs at 1500 × 2100) against our bake of the same frame, each print
// registered on the pack's master by a scale and a shift per axis, each
// line's baseline the last row holding ≥ 35 % of its peak ink:
/** The name's baseline 3 px above M15's: print's 183–185 (median 184)
 *  against our 187. */
const MH2SKETCH_TITLE_DY = -3;
/** The type line 3 px under the CC M15 baseline: print's 1258–1263 (median
 *  1260) against our 1257 — MH2 (2021) is a pre-2023 print, which sets its
 *  type line lower than the 2023+ prints CC_M15_TYPE_DY is measured on (the
 *  Double Feature frame's 5 px, 2022). */
const MH2SKETCH_TYPE_DY = 3;
// Kept: the collector line's rows (print's 1993 / 2031 against our 1991 /
// 2031 — within the scans' spread, 1991–1996 / 2028–2033), and the P/T: print
// sets the plate 3 px higher than the pack draws it (its face's outline at
// 1886 / 1970 against 1889 / 1973) and the digits with it (1954 against
// 1957), but the pack's plate is a patch of the card's corner — its box
// foot and border are the master's own pixels — so it stays as drawn, and
// the digits on its face.
const MH2SKETCH: FrameProfile = {
  ...M15,
  label: "Sketch",
  ...CC_M15_COST,
  artSlot: MH2SKETCH_ART_SLOT,
  title: { ...M15.title, dy: M15.title.dy! + MH2SKETCH_TITLE_DY / 1500 },
  type: { ...M15.type, dy: CC_M15_TYPE_DY + MH2SKETCH_TYPE_DY / 1500 },
  pt: MH2SKETCH_PT,
};
/** Its artifact dress: the same slots; the artifact's silver plate under
 *  every key (`mh2sketchartifact/pt/<key>`, one image). */
const MH2SKETCHARTIFACT: FrameProfile = {
  ...MH2SKETCH,
  label: "Sketch Artifact",
  pt: { ...MH2SKETCH_PT, plateAssetPathTemplate: "/frames/mh2sketchartifact/pt/{color}.png" },
};

// …and its drawing on two LAYOUTS (TODO 4.67's follow-ups): PipGlyph's own
// re-cut of the sketch masters onto the aftermath and saga masters'
// geometry (scripts/build-mh2-sketch-layout-frames.mjs) — the same windows,
// bars and boxes, so each is its layout's profile on its own masters (the
// art-window check holds them). Measured 2026-12-05 on the one print of each
// (Scryfall PNG at 1500 × 2100) against our bake of the same card, each
// line's baseline the last row holding ≥ 35 % of its peak ink:
//   • the aftermath's TOP half sets its name 8 px higher than the aftermath
//     frame's slot (MH2 #376 Road: 182 against 190) and its type line 6 px
//     higher (798 against 804) — the sketch's bars, not Amonkhet's; its
//     rules start where the sketch box's paper does, clear of its inked
//     outline (print's first letter at 149 px, the slot's 112 — the line
//     ran into the outline; the right edge print's 1368) — the rules rect
//     from 141 to 1368 px, the aftermath's rows. The turned half's slots are
//     the aftermath's (Ruin and Sorcery within 2–4 px of print);
//   • the saga's slots are the saga's (MH2 #380: the name's baseline 184
//     against 183, the type line's 1854 against 1854).
const MH2SKETCH_AFTERMATH_TITLE_DY = -8;
const MH2SKETCH_AFTERMATH_TYPE_DY = -6;
// …and its cost row with the name: the discs' ink 8 px higher (print's
// 121–194, ours 132–198) and the last disc's end 8 px further right (print's
// 1381, ours 1373) — the aftermath's own lift (−8.6 px, AKH / HOU) and 8 more.
const MH2SKETCH_AFTERMATH_COST_DY = -8;
const MH2SKETCH_AFTERMATH_COST_DX = 8;
const MH2SKETCH_AFTERMATH_RULES_RECT: Rect = { ...AFTERMATH.rules.rect, leftPct: (141 / 1500) * 100, widthPct: ((1368 - 141) / 1500) * 100 };
const MH2SKETCHAFTERMATH: FrameProfile = {
  ...AFTERMATH,
  label: "Sketch Aftermath",
  costDy: AFTERMATH.costDy! + MH2SKETCH_AFTERMATH_COST_DY / 1500,
  costDx: MH2SKETCH_AFTERMATH_COST_DX / 1500,
  title: { ...AFTERMATH.title, dy: AFTERMATH.title.dy! + MH2SKETCH_AFTERMATH_TITLE_DY / 1500 },
  type: { ...AFTERMATH.type, dy: AFTERMATH.type.dy! + MH2SKETCH_AFTERMATH_TYPE_DY / 1500 },
  rules: { ...AFTERMATH.rules, rect: MH2SKETCH_AFTERMATH_RULES_RECT },
};
const MH2SKETCHSAGA: FrameProfile = { ...SAGA, label: "Sketch Saga" };
// …and its WALKER body (TODO 4.67 follow-up, owner 2026-12-05: the walker
// rule lifted; scripts/lib/mh2-sketch-walker.mjs): MH2 #363 Dakkon, Shadow
// Slayer, #367 Geyadrone Dihada and #368 Grist, the Hunger Tide — each a
// static ability over three loyalty rows, so all three print the TALL walker:
// the M15 walker's title bar, barrel window, rail and shield with the type
// bar and the box's top TALL_WALKER_SHIFT_PCT higher (1021 px, as the tall
// borderless walker's). So the profile is M15PW's with the tall borderless
// walker's shift, and its own walker anatomy: print's shield has a WHITE face
// and a dark rim with BLACK digits (the m15pw shield's luma inverted, cut
// into its own plate) and its rows one even white wash (no alternate stripe;
// print separates them with a pencil line no renderer draws yet). Its
// loyalty-cost badges are its own (4.5b b3, loyaltyRows.badgeSet): print's
// WHITE badges with black digits — the M15 set's art by rule D (the face
// inverted, the ring at 0.6, a 2 px black line on both its sides:
// scripts/lib/mh2-sketch-walker.mjs sketchBadge). No crown (none prints); M15's
// collector line, opt-in; the two-colour dress from the pack's HYBRID pair
// masters (#368 Grist, gold, prints white bars over a black | green field).
const MH2SKETCHPW_STRIPE = "rgba(248,248,250,0.88)";
const MH2SKETCHPW_WALKER = (() => {
  const { shadowCss: _outline, ...shield } = ccWalkerShield("/frames/mh2sketchpw/loyalty/{color}.png");
  void _outline;
  return walkerAnatomy({
    shield: { ...shield, colorHex: INK_DARK },
    stripes: { a: MH2SKETCHPW_STRIPE, b: MH2SKETCHPW_STRIPE },
    badges: { up: "/frames/mh2sketchpw/loyaltyup.png", down: "/frames/mh2sketchpw/loyaltydown.png", zero: "/frames/mh2sketchpw/loyaltynaught.png" },
    badgeTextHex: INK_DARK,
    maxSizePct: WALKER_MAX_SIZE_PCT,
    rulesBackdropHex: MH2SKETCHPW_STRIPE,
  });
})();
const MH2SKETCHPW: FrameProfile = {
  ...M15PW,
  label: "Sketch Planeswalker",
  // The art fills the window and shows through the box: m15pw's slot, from
  // the window's top. Its centre (1066 px) falls on the type bar the tall
  // walker moved up to 1021–1176, so the art-window check is told where the
  // window is (the middle of the window, 616 px).
  artWindowSeed: { leftPct: 50, topPct: (616 / 2100) * 100 },
  type: { ...M15PW.type, rect: { ...M15PW.type.rect, topPct: M15PW.type.rect.topPct - TALL_WALKER_SHIFT_PCT } },
  symbolRect: { ...M15PW.symbolRect!, topPct: M15PW.symbolRect!.topPct - TALL_WALKER_SHIFT_PCT },
  rules: {
    ...M15PW.rules,
    ...MH2SKETCHPW_WALKER.rulesPatch,
    rect: {
      ...M15PW.rules.rect,
      topPct: M15PW.rules.rect.topPct - TALL_WALKER_SHIFT_PCT,
      heightPct: M15PW.rules.rect.heightPct + TALL_WALKER_SHIFT_PCT,
    },
  },
  loyaltyRows: MH2SKETCHPW_WALKER.loyaltyRows,
  loyalty: MH2SKETCHPW_WALKER.loyalty,
};

// The Wilds of Eldraine ENCHANTING TALES showcase (TODO 4.11 wave 2) — Card
// Conjurer's 'Enchanting Tales' pack (packEnchantingTales.js, 2010 × 2814,
// downscaled once; scripts/lib/cc-frames.mjs ETALES), the swirled storybook
// frame of the bonus sheet WOT #1–63. An ADDITION: a new template, no stored
// card. Borderless: the art runs under the whole frame from the title bar
// down, to the side edges, and on under the translucent text box; dark name
// and type ink on the light bars, WHITE rules on the box (print's), the
// collector line in white on the colour's dark footer. Its text layout is
// the M15 frame's at the family's sizes, measured on all 63 prints (Scryfall
// PNGs at 1500 × 2100, each slot against the pack's own lines): the pack's
// LOWER block is moved onto print by the importer (ETALES_LOWER_RECUT, 3 px
// up), so the type line, the rules box, the plate, the stamp and the
// collector line sit where print sets them; its TOP block is kept as drawn,
// 3.5 px above print's, so the name and the cost row ride the pack's title
// bar as print sets them on its own.
/** The art slot: CC's artBounds (0 / 111, 1500 × 1821 px) — the window's
 *  see-through rows (from 116 at the top-right shoulder) and the
 *  translucent text box down to row 1928 (the box's moved foot), with the
 *  art-window check's spare. */
export const ENCHANTINGTALES_ART_SLOT: Rect = { topPct: (111 / 2100) * 100, leftPct: 0, widthPct: 100, heightPct: (1821 / 2100) * 100 };
/** The lower block's move onto print (scripts/lib/cc-frames.mjs
 *  ETALES_LOWER_RECUT): what the pack places in it rides it. */
const ENCHANTINGTALES_LOWER_DY_PX = -3;
/** The pack's plate at its bounds (1535 / 2458, 373 × 206 of the 2010 ×
 *  2814 card = 1145.5 / 1834.3, 278.4 × 153.7 px), 3 px up with the lower
 *  block. No print draws one (the run has no creature). */
const ENCHANTINGTALES_PLATE_RECT: Rect = {
  topPct: (2458 / 2814) * 100 + (ENCHANTINGTALES_LOWER_DY_PX / 2100) * 100,
  leftPct: (1535 / 2010) * 100,
  widthPct: (373 / 2010) * 100,
  heightPct: (206 / 2814) * 100,
};
/** The name 3.5 px above M15's band: print sets its baseline 88 px under
 *  its title bar's top outline (188.5 against 100.5 px, all 63 prints), and
 *  the pack draws that bar 3.5 px higher (97). Its pen is M15's (print's
 *  ink from 132–133 px, ours 132). */
const ENCHANTINGTALES_TITLE_DY_PX = -3.5;
const ENCHANTINGTALES: FrameProfile = {
  ...M15,
  label: "Enchanting Tales",
  // The CC M15 row (70 px discs, 78 pitch), 3 px further right: registered
  // on all 63 prints' cost rows (36 at +3 / +3, 26 at +2 / +2 or +3 / +2,
  // ours → print), its lift kept — print's row sits 2.5–3 px lower than the
  // CC M15 row on a bar 3.5 px lower than the pack's.
  ...CC_M15_COST,
  costDx: CC_M15_COST_DX + 3 / 1500,
  artSlot: ENCHANTINGTALES_ART_SLOT,
  title: { ...M15.title, dy: M15.title.dy! + ENCHANTINGTALES_TITLE_DY_PX / 1500 },
  // The type line on the CC baseline, where print sets it (1259–1260 px,
  // all 63, ours 1259; its pen within a pixel), black on the light bar.
  type: { ...M15.type, dy: CC_M15_TYPE_DY, colorHex: INK_DARK },
  // White on the translucent box, Card Conjurer's text rect (129 / 1316,
  // 1242 × 604 px) 3 px up with the lower block: 1313–1917. Print's lines
  // start at 132–133 px (ours 133) and its fullest boxes run 1313–1911.
  rules: {
    ...M15.rules,
    rect: { leftPct: 8.6, topPct: ((1316 + ENCHANTINGTALES_LOWER_DY_PX) / 2100) * 100, widthPct: 82.8, heightPct: 28.75 },
    colorHex: "#ffffff",
  },
  pt: {
    ...M15.pt!,
    // Card Conjurer's box (1605 / 2538 of 2010 × 2814, 0.1367 × 0.0372),
    // 3 px up with the plate.
    rect: { leftPct: (1605 / 2010) * 100, topPct: (2538 / 2814) * 100 + (ENCHANTINGTALES_LOWER_DY_PX / 2100) * 100, widthPct: 13.67, heightPct: 3.72 },
    plateRect: ENCHANTINGTALES_PLATE_RECT,
    plateAssetPathTemplate: "/frames/enchantingtales/pt/{color}.png",
  },
};

// The Outlaws of Thunder Junction BREAKING NEWS showcase (TODO 4.11 wave 2)
// — Card Conjurer's 'Breaking News' pack (packBreakingNews.js, 2010 × 2814,
// downscaled once; scripts/lib/cc-frames.mjs BREAKING_NEWS), the front page
// of "The Prosperity Post" on OTP #1–65: a borderless newspaper page, the
// cost in the masthead, the name on its own band below it, the picture, the
// type band with the set symbol in its box, the rules box, a charcoal strip
// with the collector line. An ADDITION: a new template, no stored card. Its
// text layout is the M15 family's sizes on the page's own bands, each slot
// measured on the run's prints (Scryfall PNGs at 1500 × 2100, ≥ 250 ms apart)
// against the pack's own drawing. The pack IS print's drawing at the CARD's
// proportions (63 × 88 mm, the scans' 745 × 1040): print stretched onto
// 1500 × 2100 sits 0.22 % lower down the card (the bands' rules on 36 / 188.5
// / 332 / 1215.5 / 1244 / 1348.5 px of the pack, 36.5 / 189.5 / 333.5 / 1218.5
// / 1246.5 / 1351.5 on print; the page's foot 1918 / 1922 — horizontally the
// two agree to the px), so every slot is print's row × 0.9978, on the pack's
// band where print sets it on its own. The measured nudges, HD px:
/** Print's rows on the pack's drawing (× 0.9978: the scans are the card's
 *  63 × 88 mm stretched 0.22 % taller than the pack's 5 : 7 page). */
const breakingNewsRow = (printPx: number) => printPx * 0.9978;
/** The name: CENTRED on the page (print's ink centres on 742–755 px; Card
 *  Conjurer's title box 258–1752 of 2010 is centred too), in capitals as
 *  printed (print's face is a western display face, Card Conjurer's
 *  'saloongirl'; ours the family's Beleren, no font is added for a frame).
 *  The band between the masthead's two boxes: 175–1325 px. Print's
 *  capitals stand on 298 px (median of the 63 printings) → 297.3 on the
 *  pack; the M15 title slot, in capitals, sets their foot 24 px under its
 *  rect's centre (our bakes), so the rect centres on 273.3. */
const BREAKING_NEWS_TITLE_BASELINE_PX = breakingNewsRow(298);
const BREAKING_NEWS_TITLE_RECT: Rect = { topPct: ((BREAKING_NEWS_TITLE_BASELINE_PX - 24 - 63) / 2100) * 100, leftPct: (175 / 1500) * 100, widthPct: (1150 / 1500) * 100, heightPct: 6.0 };
/** The cost row in the masthead's right end: the discs centre on 112 px on
 *  print (a 70 px disc on 77–147 at the centre column, every printing) and
 *  the last one ends on 1411 (all 63) — Card Conjurer's mana box ends on
 *  1891 / 2010 = 1411.2 too. The family's 70 px disc, at the CC M15 pitch
 *  (print's 79–80). A detached box (costRect): the name keeps its room. */
const BREAKING_NEWS_COST_RECT: Rect = { topPct: (77 / 2100) * 100, leftPct: (811 / 1500) * 100, widthPct: (600 / 1500) * 100, heightPct: (70 / 2100) * 100 };
/** The type line: print's first ink on 130 px (M15's pen) and its capitals
 *  on 1324 → 1321.1 on the pack; the CC M15 type slot, in capitals, sets
 *  their foot 17.8 px under its rect's centre (our bakes). Capitals as
 *  printed. */
const BREAKING_NEWS_TYPE_BASELINE_PX = breakingNewsRow(1324);
/** The set symbol in the type band's box at its right end: print's OTP
 *  vault inks 1279–1380 × 1253–1341 (88 px tall, every printing) → centred
 *  on 1294.1 of the pack, its right end on 1380. A box of its own
 *  (symbolRect), the family's 86 px box: Keyrune's OTP glyph inks 1.4 px
 *  above the box's centre and 2 px short of its right end (our bakes), so
 *  the box centres on 1295.5 and ends on 1382. */
const BREAKING_NEWS_SYMBOL_RECT: Rect = { topPct: ((breakingNewsRow(1297) + 1.4 - 43) / 2100) * 100, leftPct: (1182 / 1500) * 100, widthPct: (200 / 1500) * 100, heightPct: (86 / 2100) * 100 };
/** The rules box: the page's box between its rules (the pack's 1366–1901 px
 *  inside them); print's full boxes ink from 1378 to 1898 → 1374.9–1893.7
 *  on the pack, its first ink on 132 px. M15's box puts the first ascender
 *  ≈ 4 px under its top and the last descender ≈ 1.4 px over its bottom. */
const BREAKING_NEWS_RULES_RECT: Rect = { topPct: ((breakingNewsRow(1378) - 4) / 2100) * 100, leftPct: 8.4, widthPct: 83.2, heightPct: ((breakingNewsRow(1898) - breakingNewsRow(1378) + 5.4) / 2100) * 100 };
/** The art slot: the masters' window — see-through on 106–1907 × 479–1613
 *  of 2010 × 2814 (79.1–1423.1 × 357.5–1203.8 px), its rounded corners and
 *  anti-aliased rim inside — with the art-window check's 0.05 % to spare. */
const BREAKING_NEWS_ART_SLOT: Rect = { topPct: (356 / 2100) * 100, leftPct: (78 / 1500) * 100, widthPct: (1347 / 1500) * 100, heightPct: (850 / 2100) * 100 };
/** The pack's P/T box at its ptBounds (1507 / 2464, 406 × 200 of the 2010 ×
 *  2814 card: 1124.6–1427.6 × 1838.7–1987.9 px at HD), the value in Card
 *  Conjurer's text box (1599 / 2529, 0.1367 W × 0.0372 H). */
const BREAKING_NEWS_PLATE_RECT: Rect = { topPct: (2464 / 2814) * 100, leftPct: (1507 / 2010) * 100, widthPct: (406 / 2010) * 100, heightPct: (200 / 2814) * 100 };
/** Card Conjurer's value box 8 px lower: print's ★/★ on #64 centres on 1925.6
 *  px (1921.4 on the pack's page), ours sat on 1913.6. */
const BREAKING_NEWS_PT_DY = 8;
/** Print's name, type line and P/T ink: 51,46,48 (the median of the run's
 *  dark ink in those bands; Card Conjurer draws #332e2e). */
const BREAKING_NEWS_INK = "#332e30";
const BREAKING_NEWS: FrameProfile = {
  ...M15,
  label: "Breaking News",
  costSizePct: CC_M15_COST_DISC_PCT,
  costRect: BREAKING_NEWS_COST_RECT,
  artSlot: BREAKING_NEWS_ART_SLOT,
  // A colourless ARTIFACT paints the pack's slate artifact frame (OTP
  // #61–64); any other colourless card the brown land frame `c` — a land on
  // print (#65 Dust Bowl).
  artifactMasterKeys: { c: "a" },
  symbolRect: BREAKING_NEWS_SYMBOL_RECT,
  title: {
    ...M15.title,
    rect: BREAKING_NEWS_TITLE_RECT,
    align: "center",
    uppercase: true,
    colorHex: BREAKING_NEWS_INK,
  },
  type: {
    ...M15.type,
    rect: { topPct: ((BREAKING_NEWS_TYPE_BASELINE_PX - 17.8 - 54.6) / 2100) * 100, leftPct: 8.5, widthPct: ((1380 - 127.5) / 1500) * 100, heightPct: 5.2 },
    dy: CC_M15_TYPE_DY,
    uppercase: true,
    colorHex: BREAKING_NEWS_INK,
  },
  rules: { ...M15.rules, rect: BREAKING_NEWS_RULES_RECT },
  pt: {
    ...M15.pt!,
    rect: { topPct: (2529 / 2814) * 100 + (BREAKING_NEWS_PT_DY / 2100) * 100, leftPct: (1599 / 2010) * 100, widthPct: 13.67, heightPct: 3.72 },
    plateRect: BREAKING_NEWS_PLATE_RECT,
    // The box's paper face on the digits' rows: 1172–1400 px (its torn
    // right end and its brackets past them).
    inkSpanPct: { leftPct: (1172 / 1500) * 100, rightPct: (1400 / 1500) * 100 },
    plateAssetPathTemplate: "/frames/breakingnews/pt/{color}.png",
    colorHex: BREAKING_NEWS_INK,
  },
};

// (borderlessShowcase(), the art-forward layout the anime last wore —
// inset art, a 0.55 scrim on the rules box, the name 44 px — left with TODO
// 4.11 / 4.35's layout v70.)
// The Bloomburrow anime showcase (BLB #343–355, the raised-foil legends;
// TODO 4.11 / 4.35, layout v70): ONE master for every key
// (scripts/build-showcase-frames.mjs `layered`: MSE's recolour template in
// print's flat stroke tone with its copper rim on the strokes' upper edges,
// the name and text boxes at print's opacity, the
// footer through MSE's border mask — scripts/lib/mse-showcase-borders.mjs
// ANIME_*). Its own text layout, measured on the 12 creature scans, each
// registered on MSE's stroke shapes (the raised-foil crops wander 0–12 px;
// medians): the name's baseline 164 px (25 above M15's), its pen at 125;
// the cost discs 70 px on 139.5, the row ending at ~1389; the type line on
// the CC M15 baseline (1261); the rules ink from x 128.5 in MSE's text rect
// (125–1372.5 × 1320–1882 px, centred on print's 1601.5), white; the P/T digits on (1282,
// 1930) inside MSE's outline (pt.png, the plate). The art runs under the
// whole card (full bleed, as printed).
/** The name band 25 px above M15's (print's baseline 164 against 189), its
 *  pen 6 px left (print's ink from 125). */
const BLOOMANIME_TITLE_DY_PX = -25;
const BLOOMANIME_TITLE_DX_PX = -6;
/** The type line's pen 4 px left of M15's (print's ink from 127). */
const BLOOMANIME_TYPE_DX_PX = -4;
const BLOOMANIME_ART_SLOT: Rect = { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 };
const BLOOMANIME_PLATE_RECT: Rect = { leftPct: (1157 / 1500) * 100, topPct: (1846 / 2100) * 100, widthPct: (254 / 1500) * 100, heightPct: (151 / 2100) * 100 };
const BLOOMANIME: FrameProfile = {
  ...M15,
  label: "Anime",
  ...CC_M15_COST,
  // The CC M15 disc, its row ON print's: the band's 25 px lift leaves the
  // discs on 131.5 where print centres them on 139.5 (8 px down), and the
  // row ends 4.5 px further right (1389 against 1384.4).
  costDy: CC_M15_COST_DY + 8 / 1500,
  costDx: CC_M15_COST_DX + 4.5 / 1500,
  artSlot: BLOOMANIME_ART_SLOT,
  title: {
    ...M15.title,
    rect: {
      topPct: M15.title.rect.topPct + (BLOOMANIME_TITLE_DY_PX / 2100) * 100,
      leftPct: M15.title.rect.leftPct + (BLOOMANIME_TITLE_DX_PX / 1500) * 100,
      widthPct: M15.title.rect.widthPct - (BLOOMANIME_TITLE_DX_PX / 1500) * 100,
      heightPct: M15.title.rect.heightPct,
    },
    colorHex: SHOWCASE_WHITE_INK,
  },
  type: {
    ...M15.type,
    rect: {
      ...M15.type.rect,
      leftPct: M15.type.rect.leftPct + (BLOOMANIME_TYPE_DX_PX / 1500) * 100,
      widthPct: M15.type.rect.widthPct - (BLOOMANIME_TYPE_DX_PX / 1500) * 100,
    },
    dy: CC_M15_TYPE_DY,
    colorHex: SHOWCASE_WHITE_INK,
  },
  rules: {
    ...M15.rules,
    // Print's lines from x 128.5, the widest to ~1362–1366 (BLB #352, #344:
    // the box's right stroke at 1387–1395, ~17 px of margin inside it), so
    // the rect ends where M15's does (1372.5); centred on 1601.5 px:
    // 1320–1882 (MSE's rect, 1334–1896, centres them 14 px lower).
    rect: { leftPct: (125 / 1500) * 100, topPct: (1320 / 2100) * 100, widthPct: ((1372.5 - 125) / 1500) * 100, heightPct: ((1882 - 1320) / 2100) * 100 },
    colorHex: SHOWCASE_WHITE_INK,
  },
  pt: {
    ...M15.pt!,
    // The digits on print's (centred on 1282 × 1930): MSE's pt rect (1200–
    // 1379 × 1878–1969 px) 6 px left and 12 px down.
    rect: { leftPct: (1194 / 1500) * 100, topPct: (1890 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (90 / 2100) * 100 },
    plateRect: BLOOMANIME_PLATE_RECT,
    plateAssetPathTemplate: "/frames/bloomanime/pt/{color}.png",
    inkSpanPct: undefined,
    colorHex: SHOWCASE_WHITE_INK,
  },
};

// Ghostfire — the Tarkir: Dragonstorm ghostfire showcase (TDM #399–418;
// #399–408 black-bordered, #409–418 the white halo-foil run, 4.30). MSE's
// style (magic-m15-showcase-tarkir-ghostfire) draws its namebox / typebox /
// textbox in teal (#03586b) at 60 % opacity UNDER the pale-cyan outline,
// puts a teal ribbon under the P/T, and sets every font white.
// scripts/build-showcase-frames.mjs bakes the three boxes into the PNGs and
// crops the ribbon to pt/<c>.png, so the bars are dark translucent teal and
// take white ink (owner review 2026-09-25). Since TODO 4.11 (layout v68) it
// also paints the black ring and footer MSE draws at render time (the
// window 78–1420 × 80–1884 px, scripts/lib/mse-showcase-borders.mjs: print's
// ring, 78 / 80 / 80 px on the bright-art prints) — the frame's own geometry, so
// the slots stay this profile's, at the M15-era family's sizes with `fit:
// "measured"` (print's name, type line and cost discs are the family's: 70.2
// px discs at a 78 px pitch, the row ending at 1386 px, its centre 157.7 —
// where this title band centres them). Geometry measured on the new c.png's
// bands (name 5.05–10.43 %H, type 51.38–56.86, text box 57.3–87.4) and on
// the real TDM #400 scan. MSE's swap_fonts are all "white" and the scan's
// ink is (255,255,255) — pure white, not the house cream (INK_LIGHT).
const GHOSTFIRE_INK = "#ffffff";
/** The art slot: the ring's window (78–1420 × 80–1884 px; the translucent
 *  boxes inside it) with the art-window check's 0.05 % to spare. */
export const TARKIRGHOSTFIRE_ART_SLOT: Rect = { topPct: (79 / 2100) * 100, leftPct: (77 / 1500) * 100, widthPct: (1344 / 1500) * 100, heightPct: (1806 / 2100) * 100 };
const TARKIRGHOSTFIRE: FrameProfile = {
  label: "Ghostfire",
  artSlot: TARKIRGHOSTFIRE_ART_SLOT,
  // The family's 70 px disc (CC M15's), centred in the title rect as print
  // centres it (157.7 px; the rect sits 0.09 %H above the name band's
  // centre so name and pips each land within 2 px of the scans).
  costSizePct: CC_M15_COST_DISC_PCT,
  // The family's set symbol: Card Conjurer's 86 px box, the glyph fitted by
  // its ink (M15's rule).
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink",
  title: {
    rect: { topPct: 4.96, leftPct: 8.55, widthPct: 83.85, heightPct: 5.38 },
    sizePct: TITLE_SIZE_PCT,
    dy: keepBaseline(0.0535, TITLE_SIZE_PCT),
    fit: "measured",
    colorHex: GHOSTFIRE_INK,
    weight: 600,
    font: "display",
    shadowCss: OUTLINE_SHADOW,
  },
  type: {
    rect: { topPct: 51.38, leftPct: 8.5, widthPct: 83.5, heightPct: 5.48 },
    sizePct: TYPE_SIZE_PCT,
    // 2 px above the old baseline: print sets the line on 1158 px (TDM
    // #399–408, the title bar within 1 px of ours on every scan).
    dy: keepBaseline(0.0445, TYPE_SIZE_PCT) - 2 / 1500,
    fit: "measured",
    colorHex: GHOSTFIRE_INK,
    weight: 600,
    font: "display",
    shadowCss: OUTLINE_SHADOW,
  },
  // MSE's text field (66,610)–(678,905) on 744 × 1039, widened so the ink
  // starts at the scan's 9.0 %W past our box padding. 9 pt, the platform
  // rules base (the scan's short text prints larger). No scrim: the baked
  // textbox is the backdrop now.
  rules: {
    rect: { topPct: 58.71, leftPct: 8.3, widthPct: 83.4, heightPct: 28.39 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: GHOSTFIRE_INK,
    vAlign: "center",
    font: "body",
  },
  // The artist credit on the black footer the master now paints (layout
  // v68): every print sets it there (TDM #399–408, in the collector line's
  // second row); with the collector line off, M15's footer slot draws it as
  // on every M15 card (it had none: no credit at all).
  footer: M15.footer,
  // MSE's pt field (590,917 99 × 46 on 744 × 1039) on the ribbon, which the
  // build crops at 1093,1768 385 × 208 on the 1500 × 2100 card. The white
  // ink may use the ribbon from its pale left flare (1153 px) to its cyan rim
  // (1404 px, where it curves in lowest on the digits' rows).
  pt: {
    rect: { topPct: 88.26, leftPct: 79.3, widthPct: 13.31, heightPct: 4.43 },
    inkSpanPct: { leftPct: 76.8667, rightPct: 93.6 },
    plateRect: { topPct: 84.1905, leftPct: 72.8667, widthPct: 25.6667, heightPct: 9.9048 },
    plateAssetPathTemplate: "/frames/tarkirghostfire/pt/{color}.png",
    sizePct: 0.05,
    colorHex: "#ffffff",
    weight: 700,
    shadowCss: OUTLINE_SHADOW,
  },
};

// …and its WALKER bodies (TODO 4.5b b3): MSE's
// magic-m15-showcase-tarkir-ghostfire-walker style, built as the base's
// masters are (scripts/build-ghostfire-walker-frames.mjs, frames bucket):
// the base's drawing, name bar and type bar, the box with a lighter rail
// strip down its left, and a TALL drawing — the type bar and the box's top
// higher (MSE: 37 of 1039 px). Print has two ghostfire walkers, both TALL
// (a static run over three loyalty rows): TDM #399 Ugin, Eye of the Storms
// (c) and #401 Elspeth, Storm Slayer (w), and their white halo-foil twins
// #409 / #411. Measured 2026-12-20 on Scryfall's PNGs (1500 × 2100): the
// name on the base's baseline (187 px on #399 / #401 as on #400 / #403);
// the type line 73 px higher (1083–1084 against the base's 1155–1158 —
// MSE's own move is 74.8; the master's bar reads ~3 px above print's, MSE's
// drawing, not re-cut); the starting-loyalty shield's black face 1227–1401 ×
// 1866–1970 (MSE's teal-rimmed shield, cut to m15pw's plate box), its digit
// centred on 1313.5 × 1925; the badges' faces x 97–212, the digits ~3 px
// above the colon on every shape (badgeNumeralDyPx); the text columns where
// every walker's start (ability 275 px, static 207 — the rows' rail from
// m15pw's 127.5 px box edge). No stripes and no backdrop (the style's
// `loyalty_stripe_alpha` and `loyalty_textbox_background_alpha` are 0):
// the baked translucent box is the backdrop. No crown (MSE's is off; none
// prints), no stamp; M15's collector line, opt-in. The regular box has no
// print (no ghostfire walker with fewer than four rows is printed): it is
// MSE's drawing on the base's slots, picked by the rows like m15pw / m15pwtall
// (WALKER_ROW_TWINS).
const GHOSTFIRE_TALL_SHIFT_PCT = (73 / 2100) * 100;
const GHOSTFIRE_WALKER_STRIPE = "rgba(0,0,0,0)";
const GHOSTFIRE_SHIELD = ccWalkerShield("/frames/tarkirghostfirepw/loyalty/{color}.png");
const TARKIRGHOSTFIREPW_WALKER = walkerAnatomy({
  shield: GHOSTFIRE_SHIELD,
  stripes: { a: GHOSTFIRE_WALKER_STRIPE, b: GHOSTFIRE_WALKER_STRIPE },
  badges: {
    up: "/frames/tarkirghostfirepw/loyaltyup.png",
    down: "/frames/tarkirghostfirepw/loyaltydown.png",
    zero: "/frames/tarkirghostfirepw/loyaltynaught.png",
  },
  badgeNumeralDyPx: { up: -3, down: -3, zero: -3 },
  badgeTextHex: GHOSTFIRE_INK,
  maxSizePct: WALKER_MAX_SIZE_PCT,
});
/** The walker's box: the base's text field from m15pw's left edge (the
 *  rows' rail puts the ability text at 275 px and a static's at 207.5, as
 *  print sets both), to the base's right edge (1375.5 px). */
const TARKIRGHOSTFIREPW_RULES_RECT: Rect = { topPct: 58.71, leftPct: 8.5, widthPct: 83.2, heightPct: 28.39 };
const TARKIRGHOSTFIREPW: FrameProfile = {
  label: "Ghostfire Planeswalker",
  artSlot: TARKIRGHOSTFIRE_ART_SLOT,
  // The window's middle (the art-window check's seed): clear of the tall
  // body's type bar.
  artWindowSeed: { leftPct: 50, topPct: (616 / 2100) * 100 },
  costSizePct: TARKIRGHOSTFIRE.costSizePct,
  symbolSizePct: TARKIRGHOSTFIRE.symbolSizePct,
  setSymbolFit: TARKIRGHOSTFIRE.setSymbolFit,
  title: TARKIRGHOSTFIRE.title,
  type: TARKIRGHOSTFIRE.type,
  rules: {
    ...TARKIRGHOSTFIRE.rules,
    rect: TARKIRGHOSTFIREPW_RULES_RECT,
    ...TARKIRGHOSTFIREPW_WALKER.rulesPatch,
  },
  loyaltyRows: TARKIRGHOSTFIREPW_WALKER.loyaltyRows,
  footer: TARKIRGHOSTFIRE.footer,
  loyalty: TARKIRGHOSTFIREPW_WALKER.loyalty,
};
const TARKIRGHOSTFIREPWTALL: FrameProfile = {
  ...TARKIRGHOSTFIREPW,
  label: "Ghostfire Planeswalker, tall",
  type: { ...TARKIRGHOSTFIRE.type, rect: { ...TARKIRGHOSTFIRE.type.rect, topPct: TARKIRGHOSTFIRE.type.rect.topPct - GHOSTFIRE_TALL_SHIFT_PCT } },
  rules: {
    ...TARKIRGHOSTFIREPW.rules,
    rect: {
      ...TARKIRGHOSTFIREPW_RULES_RECT,
      topPct: TARKIRGHOSTFIREPW_RULES_RECT.topPct - GHOSTFIRE_TALL_SHIFT_PCT,
      heightPct: TARKIRGHOSTFIREPW_RULES_RECT.heightPct + GHOSTFIRE_TALL_SHIFT_PCT,
    },
  },
};

// ---------------------------------------------------------------------------
// 2026-07 variation frames (scripts/build-variation-frames.mjs). Geometry
// from the MSE style specs (375×523 / 750×1046 → percent); fine-tune in the
// admin layout editor before verifying — all five start unpublished.
// ---------------------------------------------------------------------------

// Extended Art (TODO 4.7, layout EXTENDED_ART_LAYOUT_VERSION) — Card
// Conjurer's accurate 'Extended Art Frames' pack (frames bucket; the 744 px
// MSE masters in git are retired): the accurate M15 pack's title bar, black
// type bar, text box and bottom border — its text layout is the M15 pack's,
// number for number — with the art window opened to the card's SIDE EDGES
// from the title bar to the type bar, as every print runs it (0 px of black
// beside the art on 13 of 14 measured prints, WOE #325 … TLA #367). So the
// m15 entry's slots carry over (its cost lift, type baseline and print
// margins), with:
//   • the art slot = CC's artBounds (0 / 8.39 % × 100 / 54.37 %, rows
//     176–1318 at HD): the window and the soft shade the pack draws over the
//     art under the title bar (rows 183–236) and above the type bar (from
//     row 1180) — the art-window check holds it to both;
//   • WHITE type ink and the set symbol's white keyline on the black type
//     bar (Moonshaker Cavalry WOE #325, Artificer's Dragon BRO #376);
//   • the colourless dress of print: a colourless ARTIFACT paints the pack's
//     silver artifact frame (`a`, artifactMasterKeys), any other colourless
//     card the see-through 'Eldrazi Frame' (`c`) with the art under it as
//     ONE picture from the border's inner edge to the card's sides
//     (EXTENDED_UNDER_FRAME_RECT: STX #285, CMM #746, MSC #292 show the art
//     through the bars and the box).
const EXTENDED_ART_SLOT: Rect = { topPct: 8.39, leftPct: 0, widthPct: 100, heightPct: 54.37 };
/** The see-through colourless extended frame's picture: UNDER_FRAME_RECT's
 *  rows (the border's inner edge to under the bottom border) across the
 *  card's whole width — the window beside the art reaches the side edges. */
const EXTENDED_UNDER_FRAME_RECT: Rect = { topPct: UNDER_FRAME_RECT.topPct, leftPct: 0, widthPct: 100, heightPct: UNDER_FRAME_RECT.heightPct };
const EXTENDEDART: FrameProfile = {
  ...M15,
  label: "Extended Art",
  ...CC_M15_COST,
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  artSlot: EXTENDED_ART_SLOT,
  underFrameArt: { rect: EXTENDED_UNDER_FRAME_RECT, colors: ["c"], artSlot: EXTENDED_UNDER_FRAME_RECT },
  artifactMasterKeys: { c: "a" },
  type: { ...M15.type, dy: CC_M15_TYPE_DY, colorHex: "#ffffff" },
};

// The extended-art LAND frame (TODO 4.7, owner Round 63 2026-10-14): the
// same pack's land frames (the grey `l`, the land tints `l<k>`, the gold
// any-colour `lm`), as m15land is M15's — a land on extended art prints
// them (FDN #487, NEO #501–505, CMR #705). EXTENDEDART's slots with the
// land entry's differences: no cost, M15LAND's wider title band. No
// see-through colourless master (the grey land frame is opaque) and no
// artifact master. Its two-colour pairs are declared on its PROFILES entry.
const EXTENDEDARTLAND: FrameProfile = {
  ...EXTENDEDART,
  label: "Extended Art Land",
  hideCost: true,
  title: M15LAND.title,
  underFrameArt: undefined,
  artifactMasterKeys: undefined,
};

// The Universes Beyond extended-art frames (TODO 4.25, owner 2026-11-25):
// Card Conjurer's 'Universes Beyond (Extended art)' (frames bucket, 1500 px
// native) — the streaked Universes Beyond dress on the extended frame that
// WHO, PIP, FIN, FIC, LTR, LTC and ACR print (1,120 printings, 2023–25). The
// pack is drawn on the regular M15 pack's geometry, and its bars, box and
// rims register on the prints within ±3 px — within that of the accurate
// extended frame's — so each is its extended twin's profile, slot for slot
// (EXTENDEDART / EXTENDEDARTLAND), with:
//   • the Universes Beyond plates — the pack draws m15ub's own (`m15/ub/pt`):
//     the land frame reads /frames/m15ub/pt (its grey `c` the colourless
//     land's); the spell frame its own set, /frames/extendedartub/pt — the
//     same seven and the pack's silver 'Artifact' plate under `a`, which a
//     colourless card paints (colorlessPlateKey: WHO #1071 Solemn
//     Simulacrum), while the grey `c` stays the hybrid dress's;
//   • the colourless master = the pack's ARTIFACT frame (it lists no
//     colourless frame): no see-through `c`, no art under the frame, no
//     type-dressed master — and so a colourless card wears it only with an
//     Artifact word (lib/creator/card-kinds.ts colorlessFrameFits: the
//     three colourless non-artifact printings, FIN #421 and WHO #923 / #332,
//     print a see-through frame — not built).
// Their crown band and triangle notch are declared on their PROFILES entries.
const EXTENDEDARTUB: FrameProfile = {
  ...EXTENDEDART,
  label: "Extended Art Universes Beyond",
  underFrameArt: undefined,
  artifactMasterKeys: undefined,
  pt: { ...EXTENDEDART.pt!, plateAssetPathTemplate: "/frames/extendedartub/pt/{color}.png" },
  colorlessPlateKey: "a",
};
const EXTENDEDARTUBLAND: FrameProfile = {
  ...EXTENDEDARTLAND,
  label: "Extended Art Universes Beyond Land",
  pt: { ...EXTENDEDARTLAND.pt!, plateAssetPathTemplate: "/frames/m15ub/pt/{color}.png" },
};

// Extended art in the Nyx and snow dresses (TODO 4.72, owner 2026-12-01):
// extendedart's master of each letter RECOLOURED in the dress's regions
// (scripts/lib/cc-frames.mjs EXTENDED_NYX) — the alpha, the bars' and box's
// geometry and the black type bar are the extended file's own, so each is
// EXTENDEDART's profile slot for slot, with:
//   • the Nyx dress: the older 'Extended Art (Regular)' pack's starfield in
//     the frame field only (116 plain printings, THB 2020 → TRC 2026: the
//     strips beside the title bar, the type bar and the box); its
//     colourless key the artifact starfield, as m15nyx's (no see-through
//     master, no art under the frame); M15's plates, as m15nyx's;
//   • the snow dress: the snow pack's (m15snow's) frosted title bar, box,
//     pinline and field around the BLACK type bar (KHM #340–362); its
//     colourless key the snow ARTIFACT frame, as m15snow's, and m15snow's
//     plates (the colourless one the artifact plate).
// Their crown bands and the Nyx pairs are declared on their PROFILES
// entries.
const EXTENDEDARTNYX: FrameProfile = {
  ...EXTENDEDART,
  label: "Extended Art Nyx",
  underFrameArt: undefined,
  artifactMasterKeys: undefined,
};
const EXTENDEDARTSNOW: FrameProfile = {
  ...EXTENDEDART,
  label: "Extended Art Snow",
  underFrameArt: undefined,
  artifactMasterKeys: undefined,
  pt: { ...EXTENDEDART.pt!, plateAssetPathTemplate: "/frames/m15snow/pt/{color}.png" },
};

// The extended-art PREPARE dress (TODO 4.27b): 29 printings (SOS #309–342,
// SOC #63–98, FRA #425–430) print the extended-art frame — the art to the
// side edges between the title bar and the BLACK type bar — over the Prepare
// frame's lower half. Masters: PipGlyph's merge of the published extendedart
// and prepare masters (scripts/build-prepare-frames.mjs --only extended,
// PREPARE_EXTENDED in scripts/lib/prepare-2026.mjs: the pack is M15's pixels
// below its type bar), so the slots are the Prepare frame's with the
// extended-art top: its art slot, white type ink and the set symbol's
// keyline. The colourless key is the pack's silver artifact frame (no
// see-through master, no artifact master key).
const EXTENDEDARTPREPARE: FrameProfile = {
  ...PREPARE,
  label: "Extended Art Prepare",
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  artSlot: EXTENDED_ART_SLOT,
  type: { ...PREPARE.type, colorHex: "#ffffff" },
};

// The Zendikar Expeditions (TODO 4.11 wave 1, layout
// EXPEDITION_CC_LAYOUT_VERSION) — Card Conjurer's two Expedition packs,
// 1500 × 2100 native (frames bucket; the 375 px MSE masters left git). Both
// print the same anatomy: a light title bar, the art down to the type bar
// with a LIGHT translucent rules panel over its lower part and dark ink on
// it, the type bar at the bottom, no cost and no P/T. Measured at 1500 ×
// 2100 against Scryfall's scans (2026-10-21; HD px):
//   • the name: Beleren at the family's 80 px, ink from ~127 px — M15's band
//     with its text 2 px up (EXPEDITION_TITLE_DY), baseline 186; on ZNE the
//     band rides the title block's 4 px re-cut (182, the prints' 181–183);
//   • the type line: the family's 68 px, "Land" from ~130 px;
//   • the rules: the standard 76 px (ZNE #21 Ancient Tomb's two lines pitch
//     75 px), text from 145 / 135 px, centred in the panel as printed;
//   • the set symbol right-aligned in its own box (symbolRect) at the
//     prints' right end and height;
//   • the collector line (4.9b) in the black border under the stone.
// Neither frame draws a crown (EXP #38 Eye of Ugin, #41 Kor Haven print
// none), a stamp notch (the prints' oval sits on a cut the masters don't
// draw: a follow-up) or two-colour pinlines (pair masters: a follow-up).
/** The name's text 2 HD px above M15's (whole px at 750 and 1500). */
const EXPEDITION_TITLE_DY = M15_TITLE_DY - 2 / 1500;
/** A type band whose single 68 px line sits on `baselinePx` (HD): the band
 *  is CC's height (0.0543 H) centred DISPLAY_BASELINE_BELOW_CENTRE_EM × the
 *  size above the baseline, no dy. */
function expeditionTypeSlot(baselinePx: number): TextSlot {
  const heightPx = 114;
  const centrePx = baselinePx - DISPLAY_BASELINE_BELOW_CENTRE_EM * TYPE_SIZE_PCT * 1500;
  return {
    ...M15.type,
    rect: { topPct: ((centrePx - heightPx / 2) / 2100) * 100, leftPct: 8.5, widthPct: 83.7, heightPct: (heightPx / 2100) * 100 },
    dy: 0,
    colorHex: INK_DARK,
  };
}
/** A rules box from its HD px edges: standard size, dark ink, centred, the
 *  M15 print margins. */
function expeditionRulesSlot(leftPx: number, topPx: number, rightPx: number, bottomPx: number): TextSlot {
  return {
    rect: { topPct: (topPx / 2100) * 100, leftPct: (leftPx / 1500) * 100, widthPct: ((rightPx - leftPx) / 1500) * 100, heightPct: ((bottomPx - topPx) / 2100) * 100 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_DARK,
    vAlign: "center",
    font: "body",
    padPx: { x: 4, y: 0 },
  };
}
/** The set symbol's box from its right end and centre (HD px): M15's 12 %W
 *  × 80 px box, the glyph right-aligned and centred in it. */
function expeditionSymbolRect(rightPx: number, centrePx: number): Rect {
  return { topPct: ((centrePx - 40) / 2100) * 100, leftPct: ((rightPx - 180) / 1500) * 100, widthPct: 12, heightPct: (80 / 2100) * 100 };
}

/** The ZNE masters' re-cut onto the prints (owner 2026-10-22; the importer's
 *  EXPEDITION_ZNR_RECUT in scripts/lib/cc-frames.mjs — a unit test holds the
 *  two together): the title block (pack rows 60–729) 4 px UP, the lower
 *  block (rows 777–1938: the window's foot, the panel, the type bar, the
 *  bottom stone) 11 px DOWN. Every slot below rides its block. */
export const EXPEDITION_ZNR_TITLE_UP_PX = 4;
export const EXPEDITION_ZNR_LOWER_DOWN_PX = 11;

// ZNE 2020 — CC 'ZNR Expeditions (2020)', re-cut onto the ZNE prints: the
// hedron stone, the art window 60–1440 × 226–1197 px and the panel (white,
// α 153) 124–1386 × 1197–1722 under the same picture, the type bar
// 1723–1871 (the pack's 230 / 1186 / 1711 / 1712–1860, its blocks moved).
//   • art: the window + the panel, with 7.6's overscan (59–1441 × 224–1724);
//   • the name rides the title block: M15's band 4 px up with its text 2 px
//     up (EXPEDITION_TITLE_DY) — baseline 182, the ZNE prints' 181–183;
//   • type: baseline 1805 on the moved bar — "Land" bakes at 1804, the ZNE
//     prints' 1802–1806 (#1 … #30);
//   • the set symbol: right end 1419 px (ZNE #1 … #30: 1417–1420), centre
//     1783 (the prints' 1781–1786);
//   • rules: 141–1365 × 1219–1713 px on the moved panel (Valakut ZNE #29:
//     text 145–1360).
const EXPEDITIONLAND: FrameProfile = {
  ...M15,
  label: "Expedition Land",
  hideCost: true,
  artSlot: { topPct: (224 / 2100) * 100, leftPct: (59 / 1500) * 100, widthPct: (1382 / 1500) * 100, heightPct: (1500 / 2100) * 100 },
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, topPct: M15.title.rect.topPct - (EXPEDITION_ZNR_TITLE_UP_PX / 2100) * 100 },
    dy: EXPEDITION_TITLE_DY,
  },
  type: expeditionTypeSlot(1794 + EXPEDITION_ZNR_LOWER_DOWN_PX),
  symbolRect: expeditionSymbolRect(1419, 1772 + EXPEDITION_ZNR_LOWER_DOWN_PX),
  rules: expeditionRulesSlot(141, 1208 + EXPEDITION_ZNR_LOWER_DOWN_PX, 1365, 1702 + EXPEDITION_ZNR_LOWER_DOWN_PX),
};

// EXP 2015 — CC 'BFZ Expeditions (2015)': the carved stone round an arched
// window 113–1387 × 233–1238 px, an opaque rule under it (1239–1258), the
// panel (white, α 166 — lifted from the pack's 128 onto the prints' ~0.65)
// 113–1386 × 1259–1700 over the same picture, the type bar 1716–1830. CC's
// title bar registers within 0–2 px of the EXP prints and its type bar with
// no one offset (+2 … +8 at its top, −1 … +7 at its foot): not re-cut.
//   • the name: M15's band, its text 2 px up — baseline 186 (prints 187);
//   • art: the window + the panel, with 7.6's overscan (112–1388 ×
//     231–1702);
//   • type: baseline 1798 (EXP #1 / #16 / #38: 1797–1799);
//   • the set symbol: right end 1371 px, centre 1776 (EXP #36: ink
//     1331–1371 × 1746–1818 on a bar 7 px low; the rest centre 1777–1781);
//   • rules: 131–1365 × 1262–1694 px (EXP #38 Eye of Ugin: text 135–1345,
//     five lines centred in the panel);
//   • the collector line 6.5 px above M15's (EXPEDITION_BFZ_COLLECTOR).
const EXPEDITIONLANDBFZ: FrameProfile = {
  ...EXPEDITIONLAND,
  label: "Expedition Land (2015)",
  title: { ...M15.title, dy: EXPEDITION_TITLE_DY },
  artSlot: { topPct: (231 / 2100) * 100, leftPct: (112 / 1500) * 100, widthPct: (1276 / 1500) * 100, heightPct: (1471 / 2100) * 100 },
  type: expeditionTypeSlot(1798),
  symbolRect: expeditionSymbolRect(1371, 1776),
  rules: expeditionRulesSlot(131, 1262, 1365, 1694),
};

// Nyx constellation — M15 layout at 750×1046 with a starfield border and a
// baked-in translucent dark text box (light ink).
// The art runs under the WHOLE translucent type bar and text box, as on the
// Theros Beyond Death constellation prints (THB #258 Daxos, #259 Heliod,
// #268 Klothys — one picture from the window to the box's bottom; owner
// decision 2026-09-29, TODO 4.17b, layout v35). The box runs 110–1391 ×
// 1319–1946 px; the slot used to end at 81.2 % (1705 px), so the box's top
// showed the art and its last 241 px #101015 — a seam across the rules text.
// It now ends at 93 % (1953 px), under the opaque bottom border. Since layout
// v37 (TODO 4.17e) the masters' black is the prints' darkness: α 171 in the
// box (a third of the art shows through; the prints 0.28–0.39) and α 150 on
// the type bar (0.41; the prints 0.36–0.46), where MSE painted both at α ≈
// 128 (scripts/lib/nyx-tone.mjs).
//
// GEOMETRY ON PRINT (TODO 4.11, layout v66 — NYX_GEOMETRY_LAYOUT_VERSION).
// Measured 2026-10-22 on THB #258–268 (Scryfall's 745 × 1040 PNGs at
// 1500 × 2100) against our bakes of the same names, costs, type lines and
// texts, EACH TEXT REGISTERED ON ITS OWN BAR (the outlines' darkness
// centroid, median over the text-free columns): a scan's crop wanders, and
// these scans sit ~6 px high against the cards' frame — the same cards'
// regular printings (THB #9 … #220) sit 5.6 px above the print-verified
// M15 master's bar too, so the "8 px" the 4.11 read saw at the title bar
// is the scans'; registered on the regular printings the masters' bar is
// within 1.3 px of print (Round 59: −0.9), and no master is re-cut.
//   • cost row (NYX_COST): 70 px discs at the 78 px pitch (the prints:
//     69.9 / 78.0, the CC-framed M15 family's — the MSE row was 72.75 /
//     82), the centres 8.8 px above the bar's middle (median of 10 cards,
//     −7.0 … −10.1; ours sat 2.8 BELOW it, 164.1 px) → 152.5 on our bar
//     (161.3), and the last disc's right edge 22.6 px inside the bar's right
//     outline (median of 10; ours 28.2) → 1388 — set on whole px at 750
//     AND HD (NYX_COST): 152.0 / 1388.5;
//   • the name (NYX_TITLE_DY): baseline 26.1 px below the bar's middle on
//     print (median of 11, 23.7 … 26.7), ours 28.1 → 2 px up; same size
//     (x-height 40 px on both);
//   • the type line and the set symbol (NYX_TYPE_DOWN_PX): print sets the
//     constellation's type row LOW in its bar — the baseline 31.6 px above
//     the bar's bottom outline (median of 11; the regular printings ~37) and
//     the symbol's centre 6 px below the bar's middle (the regular ones on
//     it) — where ours sat 10.7 / 10 px higher: the band moves 10 px down,
//     and ends 6 px further left (the symbol's right end 33 px inside the
//     bar's right outline on print, ours 26);
//   • unchanged, within the scans' wander: the rules (size, breaks, pitch
//     62/86 px against our 63/87, first baseline 0–6 px), the P/T plate
//     and digits (≤ 3 px), and every text's left edge (2–3 px). The type
//     bar itself sits LOW on print — TODO 4.17f's 5.2 / 3.7 px (top /
//     bottom; the independent check read 3.0 / 3.3 / 7.4) — so this line is
//     on print against its own bar, and 4.17f's re-source moves it again
//     with the bar. The plate's printed colour (white digits on the card's
//     colour) is 4.17g's look, not geometry.
//
// THE LOWER FRAME ON PRINT (TODO 4.17f, layout v73 — ADVENTURE_NYX_
// LAYOUT_VERSION). The masters are Card Conjurer's 'Nyx Showcase' (frames
// bucket; scripts/lib/cc-frames.mjs NYX_SHOWCASE), the same drawing on the
// regular M15 pack's geometry: the type bar 5.0 / 5.4 px higher than MSE's
// (top / bottom outline), the box's bottom 8.1 px higher — on print to
// within 2.1 px — and the title bar, rims and art window within 1.2 px of
// where they were. So the type band follows its bar 4 px up
// (NYX_TYPE_DOWN_PX 10 → 6). The rules box and the P/T plate are M15's own
// (M15.rules, M15.pt — the CC-framed M15 family's) and the new box IS the
// M15 pack's box (its bottom 1.5 px above m15's): they sat 6–8 px high in
// MSE's box and sit in this one as on every M15 card, without moving. The
// art slot keeps running under the whole box (93 % = 1953 px, past the
// box's new bottom at 1937). The title band and the cost row stay (the
// title bar moved 1.2 px, under the scans' registration).
/** The cost row on the constellation prints (see above): the CC-framed M15
 *  family's disc and pitch, lifted 12 px and moved 6 px right on M15's
 *  title band — both WHOLE px at 750 and at HD (6 / 3 at 750), so neither
 *  bake rounds a half px away from the preview. On the HD bake the band
 *  lays the disc out from 128.8 → 129 px: centre 152.0 (print 152.5;
 *  preview 151.8), the last disc ending 1388.5 (print 1388). */
const NYX_COST = {
  costSizePct: CC_M15_COST_DISC_PCT,
  costDy: -12 / 1500,
  costDx: 6 / 1500,
} as const satisfies Pick<FrameProfile, "costSizePct" | "costDy" | "costDx">;
/** The name 2 px up onto the prints' baseline (see above). */
const NYX_TITLE_DY = M15_TITLE_DY - 2 / 1500;
/** The type band 6 px down — its text and the inline set symbol with it —
 *  and 6 px shorter on the right, where the prints end the symbol. v66 set
 *  it 10 px down against the MSE masters' bar; TODO 4.17f's Card Conjurer
 *  masters draw the bar 5.0 / 5.4 px higher (top / bottom outline), so the
 *  band follows it 4 px up (even: whole px at the 750 bake) — the baseline
 *  31.0 px above the bar's bottom outline (print 31.7, v66's 32.4). */
const NYX_TYPE_DOWN_PX = 6;
const NYX_TYPE_SHORTER_PX = 6;
const NYX: FrameProfile = {
  ...M15,
  label: "Nyx Constellation",
  ...NYX_COST,
  artSlot: { topPct: 11.2, leftPct: 6, widthPct: 88, heightPct: 81.8 },
  title: { ...M15.title, dy: NYX_TITLE_DY, colorHex: INK_LIGHT, shadowCss: SHOWCASE_SHADOW },
  type: {
    ...M15.type,
    rect: {
      ...M15.type.rect,
      topPct: M15.type.rect.topPct + (NYX_TYPE_DOWN_PX / 2100) * 100,
      widthPct: M15.type.rect.widthPct - (NYX_TYPE_SHORTER_PX / 1500) * 100,
    },
    colorHex: INK_LIGHT,
    shadowCss: SHOWCASE_SHADOW,
  },
  rules: { ...M15.rules, colorHex: INK_LIGHT },
  footer: { ...M15.footer!, colorHex: INK_LIGHT },
};

// Zendikar Rising showcase — the hedron frame (ZNR #290–313; template key
// `fullart` for history: it is not full art). Since layout v63 (TODO 4.11,
// wave 1) the masters are Card Conjurer's 'Zendikar Rising' pack
// (packZendikarRising.js, frames bucket only; scripts/lib/cc-frames.mjs
// ZNR_* block): each colour's frame whole with its title pill's ends, 1500
// native — they replaced MSE's 375 px `zendikar` masters, upscaled 4× and
// missing MSE's hedron `back` layer, whose type line printed at 73.6 %H
// inside the box (the painted bar is 56.4–62.7 %).
//
// GEOMETRY. CC's bars sit on the M15 pack's rows: the title bar's outline
// 101.5 / 219.5 px (m15/r 101.2 / 220.7), the type bar's 1182.5 / 1300.5
// (m15/r 1182.6 / 1302.1); measured on ZNR #290–313 (Scryfall PNGs at
// 1500 × 2100, the outlines' darkness centroid, median over 60 columns) the
// prints' title bar sits 4.3 px higher (median mid 155.9 against 160.3) and
// their type bar 1.8 px higher — under the 2–3 px a Scryfall PNG wanders,
// and the masters are CC's as drawn (no re-cut). So the text slots are the
// CC-framed M15 profile's own (title, type, the set symbol's box, the rules
// box, the plate bounds — CC's text options for this pack are M15's numbers
// but the title's y), every text registered on its own bar; the type line
// takes the 2014–22 prints' baseline (ZNR_TYPE_DY). Checked on our bakes of
// #290–313 against the prints, each registered on its own bar: name within
// 1.1 px, type line within 1 px (after ZNR_TYPE_DY), cost discs within
// 0.5 px, the P/T digits within 2 px.
//
// ART. One picture under the whole frame (CC's artBounds 4/2.86/92 ×
// 86.48 %): the window (60–1439 × 60–1169 px, α < 16; the strip above the
// title bar is window too) and the V in the text box (α < 250 down to 1874)
// are see-through on every key, the hedron panels beside the V opaque. The
// slot covers the window and the V with the art-window check's 0.05 % to
// spare: 58.5–1441.5 × 58.8–1877.4 (the rest is under the opaque border).
//
// INK (ZNR #290–313): the name and the type line are BLACK on the white
// key's ivory bars (#290 / #291 / #292 / #293 / #294, no shadow) and WHITE
// with a soft dark shadow on every other key (blue, black, red, green, the
// gold bars of #311 / #312 / #313, and the colourless key's see-through
// grey); the rules white on every key (the box is dark under its V); the P/T
// black on the light plates (w, m — #311 / #312 / #313's cream gold plate —
// and c) and white on the coloured ones (u b r g).
//
// COST ROW (the 4.11 cost-row read; ZNR_COST): 70 px discs at the M15 pitch,
// on the 2014–23 row the prints set: their disc centres sit 6.7 px above
// their own title bar's middle (median of 11 prints: #295 – #313), the last
// disc's centre 56.3 px left of the pill's right outline — 153.6 px down
// and 1351.2 px across on our bar, 3 px above and 1.7 px right of the
// CC-framed M15 row (157 / 1349.5, layout v61's current-print row). Before
// v63 the MSE masters' row sat at 165.2 px with 72.75 px discs.
const ZNR_COST = {
  costSizePct: CC_M15_COST_DISC_PCT,
  costDy: CC_M15_COST_DY - 3 / 1500,
  costDx: 4 / 1500,
} as const satisfies Pick<FrameProfile, "costSizePct" | "costDy" | "costDx">;
/** The type line on the ZNR prints' baseline: registered on its own type
 *  bar, the prints' line sits 5.6 px lower than the CC-framed M15 slot's
 *  (CC_M15_TYPE_DY, current print's 1259.6 px): median of #290 / #293 /
 *  #294 / #299 / #301 (4.5–6.2) — the 2014–22 baseline (pre-2023 M15 prints
 *  sit at 1262.2, 2.6 px under the 2023+ ones). The name needs nothing: it
 *  sits within 1.1 px of the prints on its bar (#295 / #296 / #297 / #299 /
 *  #307). */
const ZNR_TYPE_DY = CC_M15_TYPE_DY + 5.6 / 1500;
const ZNR_INK_LIGHT: SlotInk = { colorHex: "#ffffff", shadowCss: SHOWCASE_SHADOW };
/** The bars' ink by master key: white with a shadow on every key but the
 *  white one's ivory bars (the band's own dark ink). */
const ZNR_BAND_INK: InkByColorKey = { u: ZNR_INK_LIGHT, b: ZNR_INK_LIGHT, r: ZNR_INK_LIGHT, g: ZNR_INK_LIGHT, m: ZNR_INK_LIGHT, c: ZNR_INK_LIGHT };
/** The P/T's ink: white on the coloured plates, the plate's dark default on
 *  the light ones (w, m, c). */
const ZNR_PT_INK: InkByColorKey = { u: { colorHex: "#ffffff" }, b: { colorHex: "#ffffff" }, r: { colorHex: "#ffffff" }, g: { colorHex: "#ffffff" } };
const FULLART: FrameProfile = {
  ...M15,
  label: "Zendikar Rising Hedron",
  ...ZNR_COST,
  // The prints ring the set symbol in white on every bar (#293, #299 …),
  // as the borderless bars do — a common's ink is lost on the black key's.
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  artSlot: { topPct: 2.8, leftPct: 3.9, widthPct: 92.2, heightPct: 86.6 },
  title: { ...M15.title, inkByColorKey: ZNR_BAND_INK },
  type: { ...M15.type, dy: ZNR_TYPE_DY, inkByColorKey: ZNR_BAND_INK },
  rules: { ...M15.rules, colorHex: "#ffffff" },
  footer: { ...M15.footer!, colorHex: INK_LIGHT },
  pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/fullart/pt/{color}.png", inkByColorKey: ZNR_PT_INK },
};

/** The ZNR showcase's oval: the one CC paints in its notch (685–814 ×
 *  1927–1990 px on every key, scripts/lib/cc-frames.mjs ZNR_NOTCH.oval) —
 *  4 px narrower and 3 px shorter than M15's, on the same centre within
 *  half a pixel. */
export const ZNR_HOLO_STAMP_OVAL: Rect = { leftPct: (685 / 1500) * 100, topPct: (1927 / 2100) * 100, widthPct: (130 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch: its bevel's top (1895 px at the
 *  centre, the rim 1905) down past the box's bottom, over the arch's span
 *  656–844 px. */
export const ZNR_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (656 / 1500) * 100, topPct: (1895 / 2100) * 100, widthPct: (188 / 1500) * 100, heightPct: (30 / 2100) * 100 };
/**
 * The ZNR showcase's holofoil stamp notch (TODO 4.11): CC's frames paint
 * the box's bottom rim arched over a hologram oval on every key, the prints
 * only on a rare or mythic, so the importer writes each master with the
 * straight bar and splits the arch off as this piece (`fullart/holostamp/
 * <key>`, 220 × 125 px at 640, 1880, 1:1 at HD; ZNR_NOTCH in
 * scripts/lib/cc-frames.mjs), its oval cut clear for our oval art. Keys:
 * the masters' (the template draws no pair masters: a two-colour card's
 * gold `m`). Opt-in per card like every stamp (FrameStyle.stamp: "auto" =
 * a rare or mythic, as ZNR prints it). Set only on the `fullart` PROFILES
 * entry.
 */
export const ZNR_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (640 / 1500) * 100, topPct: (1880 / 2100) * 100, widthPct: (220 / 1500) * 100, heightPct: (125 / 2100) * 100 },
  assetPathTemplate: "/frames/fullart/holostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: ZNR_HOLO_STAMP_OVAL, keepOut: ZNR_HOLO_STAMP_KEEP_OUT, ownShapeOnly: true },
};
/**
 * The ZNR showcase's legendary crown (TODO 4.11): `fullartcrown/<key>.png`,
 * the pack's crown — the title pill's two ends drawn bigger, with their
 * hedron points — at CC's bounds 2.94 / 2.34 / 94.14 × 11.67 %, rows 0–299
 * of the card (scripts/lib/cc-frames.mjs ZNR_CROWN_BAND). #300 Moraug, #312
 * Omnath, #313 Phylath. Keys: the masters' w u b r g m c and the ten pairs
 * (the first colour's end left, the second's right — #313 prints R|G over
 * its gold bars; `pairCrownOnGold`: the template draws no pair masters).
 * An ADDITION on this frame: opt-in per card (FrameStyle.crown === true —
 * new cards on, stored cards keep their look, imports follow the printing).
 * Set only on the `fullart` PROFILES entry.
 */
export const ZNR_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (300 / 2100) * 100 },
  assetPathTemplate: "/frames/fullartcrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  pairCrownOnGold: true,
};

// Full-art basic lands — Card Conjurer 'Fullart Basics (2022)' (frames plan
// 4.39; packTextlessBasics2022.js @2fcddba, frames bucket only): a light
// title bar, then a "Basic Land — Plains" bar with the mana symbol's disc
// at its left end, as printed since P23 (ONE, MOM, LTR … FDN, HOB). The bars
// measure 4.24–11.10 and 83.95–90.81 % H on the masters (CC title y 5.22,
// type x 18.87 / y 84.81). The text slots are Card Conjurer's (title x
// 0.0854, size 0.0381 H = 80 px at HD; type x 283/1500, size 0.0324 H = 68
// px), measured against 17 prints (FDN #282–290, TDM/DSK/DFT #272–276, FRA
// #382–394, FIN #309; new-frames print review 2026-09-26): the name's ink
// then starts within 1 px of the print at its width (M15's slots, kept from
// the old MSE master, set it 7–9 px right and ~6 % small, the type line
// 10–12 px left, 6 px low and 5 % small). The set symbol prints at the
// print's size (78–91 px of ink; type.sizePct × 1.1 gave 57–60). Dark ink
// on the light bars (M15's). Basic lands only (0.26's
// BASIC_ONLY_TEMPLATES, lib/creator/card-kinds.ts): no cost, and a basic
// prints no rules — its symbol goes in the frame's own disc (3.24's
// basicSymbol, "glyph": CC paints the disc, its 168 px s?.png symbol is
// drawn on it; frames bucket), never across the art. The set symbol is
// right-anchored at 92.13 %W and centred on 87.39 %H (CC setSymbolBounds).
// `rules` only places a non-basic's text and watermark, which the basic-only
// gate keeps off these frames.
// Layout v32: these slots already print at the family's sizes (they ARE
// TITLE_SIZE_PCT / TYPE_SIZE_PCT) on print-verified rects, so they take
// none of M15's v32 text changes: no baseline dy and the old fit path (both
// set explicitly — the slots spread M15's). The set symbol's box is M15's
// (SET_SYMBOL_BOX_PCT, 86 px, inside the 4.1 %H symbolRect): a Keyrune
// glyph keeps its print-checked 0.065 font (box × KEYRUNE_EM_PER_BOX), the
// default mark and an uploaded icon fill the box (they drew 97.5 px).
const FULL_ART_BASIC: FrameProfile = {
  ...M15,
  hideCost: true,
  title: {
    ...M15.title,
    rect: { topPct: 5.4, leftPct: 8.54, widthPct: 80.46, heightPct: 4.6 },
    sizePct: TITLE_SIZE_PCT,
    dy: 0,
    fit: undefined,
  },
  type: {
    ...M15.type,
    rect: { topPct: 85.1, leftPct: 18.87, widthPct: 65.13, heightPct: 4.2 },
    sizePct: TYPE_SIZE_PCT,
    dy: 0,
    fit: undefined,
  },
  symbolRect: { topPct: 85.34, leftPct: 80.13, widthPct: 12, heightPct: 4.1 },
  // CC's box, the rect's height (layout v32; it was a 0.065 font size, which
  // drew the mark and an icon at 97.5 px, past the rect). A Keyrune glyph
  // still draws at 0.065 W unless its ink would stand taller than the box —
  // never at the type bars' printed sizes (layout v36, TODO 4.46): its size
  // here was print-checked on the basics' own pill (4.39).
  symbolSizePct: SET_SYMBOL_BOX_PCT,
  setSymbolFit: "ink-box",
  rules: {
    rect: { topPct: 16, leftPct: 15, widthPct: 70, heightPct: 62 },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    colorHex: INK_LIGHT,
    font: "body",
  },
};

/** The basic-symbol slot of a Fullart Basics (2022) template: CC's disc box,
 *  with the template's own copy of CC's symbols (bucket objects
 *  `<template>/symbol/{w,u,b,r,g,c}.png`, 168 × 168 — the box's exact size). */
function fullArtBasicSymbol(template: "m15fullartland" | "fullartland" | "m15fullartlandub"): BasicSymbolSlot {
  return { ...BASIC_SYMBOL_CC_2022, assetPathTemplate: `/frames/${template}/symbol/{symbol}.png` };
}

// …black-bordered (NEW, 4.39): the pack's full composite. The art sits
// inside the black ring (CC artBounds 3.94/2.81/92.14 × 89.29; the ring
// measures 3.93 % at the sides, 2.86 % on top, from 92.10 % H below), and
// the artist line and brand mark print in the bottom border, as on M15.
const M15FULLARTLAND: FrameProfile = {
  ...FULL_ART_BASIC,
  label: "Full-Art Basic Land",
  artSlot: { topPct: 2.81, leftPct: 3.94, widthPct: 92.14, heightPct: 89.29 },
  basicSymbol: fullArtBasicSymbol("m15fullartland"),
};

/**
 * The Universes Beyond full-art basic's TRIANGLE stamp notch (TODO 4.25):
 * print hangs the stamp under the type bar, the black border running up
 * round it across the band of art under the bar. The pack's 'Gray Holo
 * Stamp' — that black notch — 1:1 at its bounds, a 190 × 100 box at 655,
 * 1905 px (UB_BASIC_NOTCH_BOX in scripts/lib/cc-frames.mjs: 2 px round the
 * piece and past the hole's foot), its capture blacked out and the
 * Universes Beyond hole cut clear, with our triangle art over it — the
 * prints' triangle sits there within 3 px (top edge 1920–1921 px on LTR,
 * PIP, ACR and FIN). "auto" stamps every rarity on a triangle frame, as
 * print does (the matte face on a basic's common). The rules keep-out is
 * the notch's top (no rules box reaches it: FULL_ART_BASIC's ends at 78 %).
 * Every key the same piece. Set on the m15fullartlandub entry only.
 */
export const M15FULLARTLANDUB_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (655 / 1500) * 100, topPct: (1905 / 2100) * 100, widthPct: (190 / 1500) * 100, heightPct: (15 / 2100) * 100 };
export const M15FULLARTLANDUB_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // UB_BASIC_NOTCH_BOX in scripts/lib/cc-frames.mjs (a unit test holds them
  // together).
  rect: { leftPct: (655 / 1500) * 100, topPct: (1905 / 2100) * 100, widthPct: (190 / 1500) * 100, heightPct: (100 / 2100) * 100 },
  assetPathTemplate: "/frames/m15fullartlandubholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "c", "m"],
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: M15FULLARTLANDUB_HOLO_STAMP_KEEP_OUT },
};

// …in the Universes Beyond bars (TODO 4.25 / 4.39; owner approval
// 2026-11-30, the easy Card Conjurer batch's item 5): Card Conjurer's
// 'Fullart Basics (Universes Beyond)', the 2022 design's geometry value for
// value (every file's alpha the 2022 pack's), so m15fullartland's slots,
// art window and disc — the pack's discs are the 2022 pack's own — plus the
// triangle stamp under the type bar (M15FULLARTLANDUB_HOLO_STAMP). LTR,
// PIP, ACR, FIN, FIC, REX and SLD print it (87 printings). An ADDITION:
// a stored template no card sits on, basic lands only.
const M15FULLARTLANDUB: FrameProfile = {
  ...M15FULLARTLAND,
  label: "Universes Beyond Full-Art Basic Land",
  // The window runs 60–1440 × 60–1933 px, as m15fullartland's; 1.05 px of
  // overscan each way (m15fullartland's 2.81 % top leaves 0.99, its known
  // art-window failure — the plain bar's slot here too).
  artSlot: { topPct: 2.8, leftPct: 3.94, widthPct: 92.14, heightPct: 89.35 },
  basicSymbol: fullArtBasicSymbol("m15fullartlandub"),
  overlays: [M15FULLARTLANDUB_HOLO_STAMP],
};

// …borderless (re-sourced by 4.39; owner decision 4.35(a): it stays
// borderless, with light bars): the same composite without the pack's Border
// mask, so the art runs to every edge (FRA #382–396 print this layout with
// dark bars — a colour treatment built only when the 1.6 log asks). The
// artist line and the brand mark print on the art (3.23): the footer in
// ON_ART_OUTLINE, the mark on its dark pill.
const FULLARTLAND: FrameProfile = {
  ...FULL_ART_BASIC,
  label: "Borderless Full-Art Basic Land",
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  basicSymbol: fullArtBasicSymbol("fullartland"),
  brandMark: BRAND_MARK_ON_ART,
  footerOnArt: true,
  footer: {
    ...M15.footer!,
    rect: { topPct: 93.2, leftPct: 6.5, widthPct: 87, heightPct: 3 },
    colorHex: INK_LIGHT,
  },
};

// The older black-bordered full-art basic designs (TODO 4.40 / 4.41), Card
// Conjurer packs re-cut onto the prints (scripts/lib/cc-frames.mjs
// ZEN_BASIC_RECUT / SNC_BASIC_RECUT; frames bucket only). The title bar is
// the 2022 design's (the same CC box and size, within 1 px of the prints'
// bars), so each spreads FULL_ART_BASIC and moves only the type line, the set
// symbol and the basic's symbol. Basic lands only (BASIC_ONLY_TEMPLATES).
// Every vertical move below is the masters' own re-cut in % of the card's
// height (px / 2100): the slots ride the bars they sit on.
/** The ZEN pack's bar moved 7 px down (ZEN_BASIC_RECUT); its medallion stays. */
export const ZEN_BASIC_BAR_DY_PCT = (7 / 2100) * 100;
/** The SNC pack's bar moved 13 px up and its medallion 18 px up (SNC_BASIC_RECUT). */
export const SNC_BASIC_BAR_DY_PCT = (-13 / 2100) * 100;
export const SNC_BASIC_MEDALLION_DY_PCT = (-18 / 2100) * 100;
const movedRect = (rect: Rect, dyPct: number): Rect => ({ ...rect, topPct: rect.topPct + dyPct });
/** The medallion's symbol box on the prints: CC's medallion bounds
 *  (240 × 240 px about the medallion's centre, 750 / 1772) draw the symbol
 *  6–13 % larger than BFZ / SNC print it (the drop 119 × 191 px of ink vs
 *  114–115 × 178–179; the flame and the tree wider still) and the drop's
 *  ink 6–15 px low (its centre 1770 vs 1758 on BFZ #255; 1755 vs 1746 on
 *  SNC #274 before the move), so the box is 228 px square, 10 px higher. */
const SPLIT_BAR_SYMBOL_RECT: Rect = {
  topPct: (1648 / 2100) * 100,
  leftPct: (636 / 1500) * 100,
  widthPct: (228 / 1500) * 100,
  heightPct: (228 / 2100) * 100,
};

/** A split-bar basic's slots (4.40): "Basic Land" left of the medallion, the
 *  subtype centred right of it (CC's `type` / `typeright` boxes at y 81.96 %,
 *  set as FULL_ART_BASIC sets its CC box: the text rect 0.29 % under the
 *  box's top, 4.2 % tall), the medallion's mana symbol (the template's copy
 *  of CC's s?.svg, `<template>/symbol/<key>.png`) in CC's medallion bounds,
 *  and the set symbol right-anchored at 92.13 %W, centred on CC's 84.39 %H —
 *  each moved with the bar or the medallion it sits on. */
function splitBarBasic(
  template: "m15fullartlandzen" | "m15fullartlandsnc",
  barDyPct: number,
  medallionDyPct: number,
  rightLeftPct = 58,
): Partial<FrameProfile> {
  const typeTop = 81.96 + 0.29 + barDyPct;
  return {
    type: {
      ...FULL_ART_BASIC.type,
      rect: { topPct: typeTop, leftPct: 8.54, widthPct: 71.59, heightPct: 4.2 },
      split: {
        leftRect: { topPct: typeTop, leftPct: 8.54, widthPct: 33.47, heightPct: 4.2 },
        rightRect: { topPct: typeTop, leftPct: rightLeftPct, widthPct: 28, heightPct: 4.2 },
      },
    },
    symbolRect: { topPct: 84.39 - 2.05 + barDyPct, leftPct: 80.13, widthPct: 12, heightPct: 4.1 },
    basicSymbol: {
      ...BASIC_SYMBOL_ZEN_MEDALLION,
      rect: movedRect(SPLIT_BAR_SYMBOL_RECT, medallionDyPct),
      assetPathTemplate: `/frames/${template}/symbol/{symbol}.png`,
    },
  };
}

// …the Zendikar-style split bar on the stone ring (4.40: BFZ, OGW, AKH,
// HOU, ZNR). The art shows through the window only: the slot is the
// window's box (the pack's α 0 from 117 to 1383 px across, from 237 px down
// to the bar), under the stone and the bars.
const M15FULLARTLANDZEN: FrameProfile = {
  ...FULL_ART_BASIC,
  ...splitBarBasic("m15fullartlandzen", ZEN_BASIC_BAR_DY_PCT, 0),
  label: "Zendikar Full-Art Basic Land",
  artSlot: { topPct: 10.9, leftPct: 7.4, widthPct: 85.2, heightPct: 72.4 },
  // Its window is 72 % of the card's height — not art-first (artFillsCard) —
  // and see-through, so the bare master is a stone ring round nothing: the
  // picker's tile draws the sample art under it, as the other tall-window
  // frames' do (picker-only).
  pickerSampleArt: true,
};

// …the same bars with the art under a white ring, no stone (4.40: SNC). The
// art runs under the whole frame inside the black border (CC artBounds
// 4/2.86/92×90).
const M15FULLARTLANDSNC: FrameProfile = {
  ...FULL_ART_BASIC,
  // The subtype centres 9 px left of CC's box on SNC #272–280 (ink 5–12 px,
  // both edges): the right box starts at 57.4 % (CC 58).
  ...splitBarBasic("m15fullartlandsnc", SNC_BASIC_BAR_DY_PCT, SNC_BASIC_MEDALLION_DY_PCT, 57.4),
  label: "New Capenna Full-Art Basic Land",
  // The window runs 60–1440 × 60–1935 px on the re-cut masters (the clear
  // band under the bar included); 1.05 px of overscan or more each way.
  artSlot: { topPct: 2.8, leftPct: 3.94, widthPct: 92.14, heightPct: 89.5 },
};

// …the plain bar (4.41: THB, 2XM, DMU, SPM, SOS, PLG25): the 2022 design's
// title bar and a "Basic Land — Plains" bar from the left end, no symbol on
// it (`basicSymbol` "none": nothing drawn, no watermark on the art). CC's
// type box is the 2022 pack's row (y 84.81 %) from x 8.54 %; the set symbol
// the 2022 design's (centred on 87.39 %H). The art runs to the black ring
// (CC artBounds 3.94/2.81/92.14 × 89.29, the 2022 design's).
const M15FULLARTLANDTHB: FrameProfile = {
  ...FULL_ART_BASIC,
  label: "Plain-Bar Full-Art Basic Land",
  // The window runs 60–1440 × 60–1933 px; 1.05 px of overscan each way
  // (m15fullartland's 2.81 % top leaves 0.99, a known art-window failure).
  artSlot: { topPct: 2.8, leftPct: 3.94, widthPct: 92.14, heightPct: 89.35 },
  type: {
    ...FULL_ART_BASIC.type,
    rect: { ...FULL_ART_BASIC.type.rect, leftPct: 8.54, widthPct: 75.46 },
  },
  basicSymbol: { rect: BASIC_SYMBOL_CC_2022.rect, style: "none" },
};

// M15 Textless (TODO 4.35 / 4.42, layout EXTENDED_ART_LAYOUT_VERSION) — the
// black-bordered textless promos (Store Championship, MagicFest, MagicCon,
// Secret Lair: SCH #3 / #50, PF24 #1, PF26 #1, FDN #718), from Card
// Conjurer's 'Magic Fest Promos' (frames bucket; the 375 px MSE masters in
// git are retired): the black ring, a dark translucent title bar with the
// name in WHITE, and the art down to the bottom ring inside a rim in the
// card's colour. No type line and no text box, as printed: `textless`
// (TODO 3.24) — the card keeps its text and prints it on any other frame.
// The art slot is CC's artBounds (6.2 / 4.96 × 87.6 %), 1.7 px taller than
// CC's 86.39 % so it covers the window (115–1385 × 237–1918 px) with the
// art-window check's 0.05 % to spare, and the translucent title bar above it. Title,
// cost, P/T plate (M15's, at M15's bounds — the prints' light plate with
// dark digits), footer and brand mark keep the m15 entry's places.
const M15TEXTLESS: FrameProfile = {
  ...M15,
  label: "M15 Textless",
  ...CC_M15_COST,
  artSlot: { topPct: 4.96, leftPct: 6.2, widthPct: 87.6, heightPct: 86.47 },
  title: { ...M15.title, colorHex: "#ffffff" },
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  textless: true,
};

const M15TEXTLESSLAND: FrameProfile = {
  ...M15TEXTLESS,
  label: "M15 Textless Land",
  hideCost: true,
};

/** The borderless textless frame's type bar (TODO 4.37): Card Conjurer's
 *  title bar moved down 1644 px — the pack's own 1612 px plus the prints'
 *  32 (scripts/lib/borderless-textless.mjs BORDERLESS_TEXTLESS_TYPE_DY,
 *  a unit test holds them together) — which is 563 px below the dark
 *  borderless frame's type bar, its title bar moved down 1081 px. */
export const BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX = 1644 - 1081;

// M15 Borderless Textless (TODO 4.37's "Textless", resolving 4.35 (a); owner
// approval 2026-12-01) — the borderless textless printings (TRK #1701–1706
// and #1701D, TLA #359–362, MSH #385, SPM #242, FIN #551f): art to the
// card's top and side edges under a title bar and a type bar, NO text box,
// the art down to a black bottom bar that carries the collector line. Card
// Conjurer's 'Textless Generic Showcase' (packTextlessGenericShowcase.js;
// frames bucket only) moved and toned onto those prints
// (scripts/lib/borderless-textless.mjs): its title bar where the dark
// borderless frame's sits, its type bar 32 px lower than the pack draws it
// (the prints' rims, 11 of 14 within 3 px), the pack's see-through strip
// under the type bar and its fins up the side edges cut away (no print has
// either: the art runs to the black bar), and the bars' translucent faces
// toned onto the prints' dark fill — the colour lives on the rims, as on
// every one of them. So the profile is the dark borderless frame's, slot for
// slot (white ink, the keyline'd set symbol, the cost row, the footer and
// the collector line in the same black bar), with the type line moved down
// with its bar and `textless` + `textlessTypeLine` (TODO 3.24 / 4.48): no
// rules, flavour or box — the card keeps its text and prints it on any
// other frame — but the type line and its set symbol. The P/T plate is the
// dark borderless frame's own (`m15borderlessartifact/pt/<key>`: the
// colour's plate, the silver artifact plate under `c`), at its place, its
// top over the type bar's lower rim as the prints hang it there. The art
// runs to the bottom bar's first row (1948 px; 0.05 % to spare).
const M15BORDERLESSTEXTLESS: FrameProfile = {
  ...M15BORDERLESS,
  label: "M15 Borderless Textless",
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 92.9 },
  type: { ...M15BORDERLESS.type, rect: movedRect(M15BORDERLESS.type.rect, (BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX / 2100) * 100) },
  textless: true,
  textlessTypeLine: true,
  pt: { ...M15BORDERLESS.pt!, plateAssetPathTemplate: "/frames/m15borderlessartifact/pt/{color}.png" },
};

// ---------------------------------------------------------------------------
// The source-material frame (TODO 4.36 part A): name, cost, type line, rules
// and P/T set straight on the art in white with a round black STROKE, no
// title bar, type bar or text box — only a black bottom bar (the collector
// line, the stamp). Every `promo_types: sourcematerial` printing (247: MAR
// #1–100, FCA #1–64, TLE #1–61, PZA #1–20 and two PMEI media inserts;
// Scryfall 2026-12-02), all one design: creatures, spells and nonbasic lands
// alike (no walker, saga, battle, token or two-faced card prints it), no
// colour anywhere in the frame, no set symbol, no crown on a legendary. Its
// masters are PipGlyph's own (scripts/build-source-material-frames.mjs: the
// bar as data, no Card Conjurer file, no scan). Measured on Scryfall's PNGs
// at 1500 × 2100 (MAR #9 / #24 / #27 / #30 / #41, TLE #37 / #53 / #56, PZA
// #20, FCA #1 / #17 / #62): the M15 family's sizes (the name 80 px, the type
// line 68, the rules 68 — RULES_SIZE_PX.reduced — stepping down on a long
// text), the M15 slots' columns, the type line at one fixed place
// (baseline 1259.5 px on every print, short text or long) with the rules
// hanging from it (vAlign "start": first baseline 1373; a whole bake laid
// over the print lands the name within 1 px, the type line within 0 and the
// first rules line within 0 after the 2 px this column takes up), the P/T
// set against x 1386 above the bar (baseline ≈ 1910), the bar from row 1951.
// Print sets a LONG text at the same 68 px with a tighter line pitch (MAR #1
// 59 px, MAR #24 ≈ 54); ours steps the size down as every frame does — an
// owner question (TODO 4.36).
// docs/FRAMES.md "The source-material frame".
// ---------------------------------------------------------------------------

/** The stroke round every text of the frame (lib/cards/text-outline.ts):
 *  11 HD px, the prints' (the dark run from the fill to the art, mode
 *  10–12 px on MAR #9, TLE #53, FCA #1 / #62). */
export const SOURCE_MATERIAL_OUTLINE: TextOutline = { px: 5.5, colorHex: "#000000" };
/** The bar's first row (HD px): MAR / TLE / PZA 1951, FCA 1947 (one
 *  printer's 4 px; the 64 FCA prints keep the majority's). The build's copy
 *  is scripts/lib/source-material.mjs SOURCE_MATERIAL_BAR_TOP_PX (a unit
 *  test holds the two equal). */
export const SOURCE_MATERIAL_BAR_TOP_PX = 1951;
/** The rules box's padding (HD px): M15's column (4 px inside the rect)
 *  plus room for the stroke on every side — the bake strokes the words
 *  inside the box's clip, so the column keeps the outline's 11 px (and a
 *  px) clear of it. */
const SOURCE_MATERIAL_RULES_PAD_PX = { x: 4 + 12, y: 12 } as const;
/** The rules column (HD px): M15's 131.5 → 1368.5 (print's ink starts at
 *  133–134 on every scan and ends by 1366), from just under the type line
 *  (the first baseline on print's, ±1 px) down to 1904 — print's lowest ink
 *  on its longest texts (MAR #1, MAR #24, FCA #17: 1858–1900), 47 px above
 *  the bar; the rect is it grown by the padding. */
const SOURCE_MATERIAL_RULES_COLUMN_PX = { left: 131.5, right: 1368.5, top: 1321, bottom: 1904 } as const;
const SOURCE_MATERIAL: FrameProfile = {
  ...M15BORDERLESS,
  label: "Source Material",
  // M15's symbols with a FLAT cost: the stroke rings every disc and print
  // draws no shadow under it (lib/cards/symbol-style.ts "flat").
  symbolStyle: "flat",
  // The art runs to the card's top and side edges and down under the bar's
  // first row (the art-window check's 0.05 % to spare).
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 93 },
  title: { ...M15BORDERLESS.title, outline: SOURCE_MATERIAL_OUTLINE },
  type: { ...M15BORDERLESS.type, outline: SOURCE_MATERIAL_OUTLINE },
  // No set symbol: the prints set the type line alone (and so no keyline
  // for one).
  noSetSymbol: true,
  setSymbolKeyline: undefined,
  rules: {
    ...M15BORDERLESS.rules,
    rect: {
      leftPct: ((SOURCE_MATERIAL_RULES_COLUMN_PX.left - SOURCE_MATERIAL_RULES_PAD_PX.x) / 1500) * 100,
      topPct: ((SOURCE_MATERIAL_RULES_COLUMN_PX.top - SOURCE_MATERIAL_RULES_PAD_PX.y) / 2100) * 100,
      widthPct:
        ((SOURCE_MATERIAL_RULES_COLUMN_PX.right - SOURCE_MATERIAL_RULES_COLUMN_PX.left + 2 * SOURCE_MATERIAL_RULES_PAD_PX.x) / 1500) * 100,
      heightPct:
        ((SOURCE_MATERIAL_RULES_COLUMN_PX.bottom - SOURCE_MATERIAL_RULES_COLUMN_PX.top + 2 * SOURCE_MATERIAL_RULES_PAD_PX.y) / 2100) * 100,
    },
    sizePct: rulesPxToPct(RULES_SIZE_PX.reduced),
    vAlign: "start",
    padPx: SOURCE_MATERIAL_RULES_PAD_PX,
    outline: SOURCE_MATERIAL_OUTLINE,
  },
  // The P/T with no plate: white digits stroked like the text, set against
  // x 1386 (the prints' right ink edge, MAR #41 1384, TLE #53 1386) on a
  // baseline ≈ 1910, 78 px (TLE #53 "8/8" 77, FCA #49 "7/7" 80). The rect
  // is the rules' keep-out too (statInkRect: a value with no plate keeps
  // the text out of its rect): its left and top edges stand well clear of
  // the digits and their stroke, so no rules line meets the P/T's outline.
  pt: {
    rect: { topPct: (1840 / 2100) * 100, leftPct: (1150 / 1500) * 100, widthPct: ((1386 - 1150) / 1500) * 100, heightPct: (88 / 2100) * 100 },
    sizePct: 78 / 1500,
    colorHex: BORDERLESS_INK,
    weight: 700,
    align: "end",
    endKerned: true,
    outline: SOURCE_MATERIAL_OUTLINE,
  },
};

// ---------------------------------------------------------------------------
// The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B; `tdmclan`): the
// art to the card's top and side edges, fading into a black BODY that
// carries the type line, the set symbol, the rules, the P/T and the collector
// line — no bars, no text box, no colour — and the name and the cost in
// plain white on the art, no stroke (TDM #327–376; lib/cards/tdm-clan.ts
// holds the census). The masters are PipGlyph's own (scripts/build-tdm-clan-
// frames.mjs: the body as data); the fade into the body and the ground
// behind the name are the INK WASH both renderers draw over any picture
// (lib/cards/ink-wash.ts) — print paints that black into each picture.
// Measured on Scryfall's PNGs at 1500 × 2100 (#327, #330, #331, #335, #336,
// #341, #344, #352–354, #357, #374): the name and the cost where the
// source-material frame sets them (the name's baseline 187 on every print),
// the type line on the dark borderless frame's baseline (1260; source
// material 1259) with the set symbol DRAWN at M15's place (ink 1290–1377 ×
// 1204–1276), the rules in M15's column at 76 px CENTRED in a box under it
// (the middle of a short text's first and last baselines 1643–1646), the
// P/T plate-less in the body, centred on x ≈ 1288 with its baseline on 1953,
// set in the rules' face as print sets it, the stamp's oval at the
// source-material frame's place on the body. docs/FRAMES.md "The Tarkir:
// Dragonstorm clan showcase".
// ---------------------------------------------------------------------------

/** The name's shadow: print sets the name plain white, with the soft dark
 *  edge a drop shadow leaves down and right of each letter where it stands
 *  on light art (TDM #357) — ONE blurred layer (both renderers draw it as
 *  CSS: a single layer rasterises alike), in card-width px. */
export const TDM_CLAN_NAME_SHADOW = `${cardPx(1)} ${cardPx(1)} ${cardPx(1.5)} rgba(0,0,0,0.8)`;
/** The rules column (HD px): M15's 131.5 → 1368.5 (print's ink 131–136 →
 *  ≤ 1368) in a box 1329 → 1923 whose middle (1626) puts a short text's
 *  baselines' middle where print does (1643–1646 at 76 px; the bake's
 *  within 1 px on #331, #335, #354, #357, #360), under the type line and
 *  down to the body above the collector line; the P/T and the stamp's arch
 *  are keep-outs. */
const TDM_CLAN_RULES_COLUMN_PX = { left: 131.5, right: 1368.5, top: 1329, bottom: 1923 } as const;
const TDM_CLAN_RULES_PAD_PX = { x: 4, y: 0 } as const;
const TDM_CLAN_SET_SYMBOL_KEYLINES: Readonly<Partial<Record<Rarity, string>>> = {
  uncommon: SET_SYMBOL_KEYLINE_BLACK,
  rare: SET_SYMBOL_KEYLINE_BLACK,
  mythic: SET_SYMBOL_KEYLINE_BLACK,
};
const TDM_CLAN: FrameProfile = {
  ...M15BORDERLESS,
  label: "Tarkir Clan Showcase",
  // The window: the card's top and side edges down to the body's first row
  // (the art-window check's 0.05 % to spare) — a picture fits it whole.
  artSlot: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (TDM_CLAN_BODY_TOP_PX / 2100) * 100 + 0.1 },
  inkWash: TDM_CLAN_INK_WASH,
  // Not art-first by rule (the window stops at the body), but the master is
  // clear above it: a bare tile was a black foot under nothing, so the
  // creator's tile draws the sample art, as the Ghostfire's does.
  pickerSampleArt: true,
  title: { ...M15BORDERLESS.title, shadowCss: TDM_CLAN_NAME_SHADOW },
  // The set symbol on the body's black: print draws no ring round a rare's
  // or a mythic's (a black one, as the Room's dark bar does, keeps its
  // size: the printed box is keyline-inclusive); a common's black glyph,
  // which print never sets here, keeps the white ring of the borderless
  // bars so it can't vanish.
  setSymbolKeyline: SET_SYMBOL_KEYLINE,
  setSymbolKeylineByRarity: TDM_CLAN_SET_SYMBOL_KEYLINES,
  rules: {
    ...M15BORDERLESS.rules,
    rect: {
      leftPct: ((TDM_CLAN_RULES_COLUMN_PX.left - TDM_CLAN_RULES_PAD_PX.x) / 1500) * 100,
      topPct: (TDM_CLAN_RULES_COLUMN_PX.top / 2100) * 100,
      widthPct: ((TDM_CLAN_RULES_COLUMN_PX.right - TDM_CLAN_RULES_COLUMN_PX.left + 2 * TDM_CLAN_RULES_PAD_PX.x) / 1500) * 100,
      heightPct: ((TDM_CLAN_RULES_COLUMN_PX.bottom - TDM_CLAN_RULES_COLUMN_PX.top) / 2100) * 100,
    },
    sizePct: rulesPxToPct(RULES_SIZE_PX.standard),
    vAlign: "center",
    padPx: TDM_CLAN_RULES_PAD_PX,
  },
  // The P/T with no plate, on the body: white, centred on x 1288, its
  // baseline on 1953 (TDM #327 "2/2" ink 1234–1341, #374 "10/10" 1200–1382,
  // capitals from 1896; the bake's 1952, ink 1234–1341 and 1196–1388), in
  // the rules' face at 84 px (print's serif reads a little heavier — no
  // bold face is added). The rect is the rules' keep-out too (statInkRect).
  pt: {
    rect: { topPct: (1886 / 2100) * 100, leftPct: (1178 / 1500) * 100, widthPct: (220 / 1500) * 100, heightPct: (92 / 2100) * 100 },
    sizePct: 84 / 1500,
    colorHex: BORDERLESS_INK,
    font: "body",
    inkSpanPct: { leftPct: (1170 / 1500) * 100, rightPct: (1410 / 1500) * 100 },
  },
};

/**
 * The standard legendary crown (TODO 4.6a; design 2026-09-29 §1.1) — Card
 * Conjurer's M15 crown over its black "Legend Crown Border Cover", built by
 * scripts/import-cc-frames.mjs (`--only m15crown`) as ONE band per key: the
 * top 410 px of the 1500 × 2100 card (the crown's arms run down the frame
 * beside the art to 19.4 %H), stretched over the card's full width. It
 * repaints the frame's top border and draws the crown's scallops, arms and
 * a soft shadow over the top of the art — α ≤ 79 on the art you can see,
 * rows 238–244 px (α ≤ 119 inside the art slot only where the frame's own
 * window edge sits on top of it; the importer refuses a band above 127;
 * measured on all 19 bands after v35) — and nothing moves:
 * the title bar, the art window and every slot keep their place (the band
 * has a hole for the title bar). The prints: FDN #2 / #45 / #72 / #91 / #106
 * (mono), #243 (gold), NEO #266–278 (lands), UMA #241 (colourless land),
 * FDN #677 (colourless artifact) — peak at row 42 ± 2 at HD.
 *
 * Keys (resolveFrameOverlays: the pinline of the master actually drawn):
 * the colour (w u b r g), "m" gold (three or more colours, or a pair drawn
 * gold), "c" the colourless grey (m15's see-through Eldrazi frame, UMA #6),
 * "a" the artifact silver and "l" the land grey (the entries' keyMap maps a
 * colourless card there), and the ten pairs (the first colour's crown on the
 * left, split through the untilted 45→55 %W ramp) — drawn only where the
 * two-colour frame is (FrameProfile.twoColorMasters, 4.6b). Opt-in per card
 * (FrameStyle.crown === true): declaring it changes no stored card.
 *
 * Set only on the PROFILES entries m15, m15artifact and m15land — and, since
 * 4.6f wave 2c, m15snow (c → a) and m15snowland (c → l), whose Card Conjurer
 * masters share the M15 pack's geometry row for row, so the band registers
 * on their title bar as it does on m15's (KHM #224 / #223 / #230, J22 #12,
 * PH19 #5, DMR #244) — never on M15 / M15LAND, which 12 other profiles
 * spread (devoid draws no crown by the owner's call; borderless and
 * extended art draw the floating crown; the showcases and the layouts
 * none yet, 4.6f).
 */
export const M15_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  // Rows 0–409 of the HD card, exactly (410 / 2100).
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (410 / 2100) * 100 },
  assetPathTemplate: "/frames/m15crown/{key}.png",
  // CROWN_BAND_KEYS in scripts/lib/cc-frames.mjs — the importer's list (a
  // unit test holds them together); the pairs in printed order
  // (TWO_COLOR_PAIRS).
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The Nyx dress's legendary crown (TODO 4.7): `m15nyxcrown/<key>.png`, the
 * M15 crown band's recipe with Card Conjurer's Nyx INNER crown as its last
 * layer — the starfield strip a legendary Nyx print carries inside its
 * crown, between the arch and the title bar (16.37 / 2.49 / 67.31 × 2.27 %
 * of the card), where a plain legendary card's crown is its flat colour.
 * One band per key (never two overlays stacked), at M15_CROWN's rect: the
 * crown's own pixels are the m15crown band's. Keys
 * (NYX_CROWN_BAND_KEYS in scripts/lib/cc-frames.mjs; a unit test holds them
 * together): the Nyx masters' letters — w u b r g, m, a (the m15nyx entry
 * maps its colourless key there) — and the ten pairs. Set on the m15nyx
 * entry only; opt-in per card like every crown (FrameStyle.crown).
 */
export const M15_NYX_CROWN: FrameOverlaySlot = {
  ...M15_CROWN,
  assetPathTemplate: "/frames/m15nyxcrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/** The Nyx crown CUT round the ▼ back's right well (TODO 4.5d, part B: the
 *  saga creature's back — FIN #16, #58, #104, #133, #229, #245 print it):
 *  `m15nyxdfccrownright/<key>.png`, the m15nyxcrown band through
 *  m15dfccrownright's cut (scripts/build-saga-creature-back-frames.mjs,
 *  CROWN_KEYS in scripts/lib/saga-creature-back.mjs). No pairs: the body has
 *  none. */
export const M15_NYX_DFC_CROWN_RIGHT: FrameOverlaySlot = {
  ...M15_CROWN,
  assetPathTemplate: "/frames/m15nyxdfccrownright/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a"],
};

/**
 * The saga frame's legendary crown (TODO 4.6f; owner 2026-11-25):
 * `sagacrown/<key>.png`. The crowned 2015-frame sagas — DSK #75 The Tale of
 * Tamiyo (blue) and PH18 #4 The Legend of Arena (gold) — wear the STANDARD
 * crown in the card's colour, the m15crown band, which registers on the
 * saga's title bar as on m15's (Card Conjurer's saga pack draws M15's title
 * bar through m15MaskTitle; the prints' crown edges lie within 0–3 px of the
 * band's). The bands here are that band with ONE cut, the Nyx Constellation
 * crown's (scripts/lib/saga-crown.mjs, scripts/build-saga-crown.mjs): the
 * arms' last rows fade out, because the masters' pinline beside the window
 * and down the rail is the pack's other tone on five keys and the arms'
 * inner face is not the masters' pinline column — the crown would end in a
 * step and a jog; it hands over to the master's pinline instead. Keys
 * (SAGA_CROWN_RECIPE.keys; a unit test holds them together): the masters'
 * letters — w u b r g, m — the land crown `l`, which the entry maps its
 * colourless key to (`saga/c` is the pack's 'Land Frame', as m15land maps
 * its own), and the ten pairs (the pair masters: none printed crowned; a
 * legendary two-colour saga wears its pair's crown, as m15 does). Set on the
 * saga entry only; opt-in per card like every crown (FrameStyle.crown) —
 * declaring it changes no stored card.
 */
export const SAGA_CROWN: FrameOverlaySlot = {
  ...M15_CROWN,
  assetPathTemplate: "/frames/sagacrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  keyMap: { c: "l" },
};

/**
 * The Nyx Constellation frame's legendary crown (template `nyx`; owner
 * 2026-10-13): `nyxcrown/<key>.png`. The eleven Theros Beyond Death
 * constellation showcase prints (THB #258–268, every one legendary) wear
 * the STANDARD 2015 crown in the card's colour with the Nyx starfield strip
 * inside it — the Nyx dress's band (M15_NYX_CROWN), which registers on this
 * frame's title bar as it does on m15's (the MSE masters' bar outline sits
 * 1 px below the M15 pack's, under the band's own outline). The bands here
 * are that band with ONE cut (scripts/lib/nyx-crown.mjs,
 * scripts/build-nyx-crown.mjs): the arms' last rows fade out, because the
 * `nyx` masters' side rim is 3 px narrower than the crown's arm and another
 * tone on four keys — the crown hands over to the master's rim instead of
 * ending in a jog. Keys (NYX_CONSTELLATION_CROWN_RECIPE.keys; a unit test
 * holds them together): the masters' letters — w u b r g, m — and the
 * artifact silver `a`, which the entry maps its colourless key to. No pairs:
 * the frame draws no pair masters, so a two-colour card wears the gold
 * crown on the gold master. Set on the nyx entry only; opt-in per card like
 * every crown (FrameStyle.crown) — declaring it changes no stored card.
 */
export const NYX_CONSTELLATION_CROWN: FrameOverlaySlot = {
  ...M15_CROWN,
  assetPathTemplate: "/frames/nyxcrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a"],
};

/**
 * The adventure frame's legendary crown (TODO 4.6f; owner 2026-11-22):
 * `adventurecrown/<key>.png`. Every crowned adventure printing on the 2015
 * frame wears the STANDARD crown in the card's colour (LCI #231, HOB #34 /
 * #71 / #118, WOE #230, WOE #220 gold, HOB #170 the artifact silver; MKM
 * #212's G|U split over the gold-split pair frame) — the m15crown band, which
 * registers on this frame's title bar as on m15's (Card Conjurer's
 * 'Adventure' pack is the regular M15 pack's geometry: the bar's top outline
 * on M15's rows). The bands here are that band with ONE cut, the Nyx
 * Constellation crown's (scripts/lib/adventure-crown.mjs,
 * scripts/build-adventure-crown.mjs): the arms' last rows fade out, because
 * the masters' pinline beside the art is the regular pack's other tone on
 * six keys and the crown would end in a step — it hands over to the
 * master's pinline instead. Keys (ADVENTURE_CROWN_RECIPE.keys; a unit test
 * holds them together): the masters' letters — w u b r g, m — the artifact
 * silver `a`, which the entry maps its colourless key to (`adventure/c` is
 * the pack's artifact frame), and the ten pairs (the pair masters). Set on
 * the adventure entry only; opt-in per card like every crown
 * (FrameStyle.crown) — declaring it changes no stored card.
 */
export const ADVENTURE_CROWN: FrameOverlaySlot = {
  ...M15_CROWN,
  assetPathTemplate: "/frames/adventurecrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  keyMap: { c: "a" },
};

/**
 * The Universes Beyond crown (TODO 4.25): `m15ubcrown/<key>.png`, Card
 * Conjurer's 'Legend Crowns (Universes Beyond)' of its accurate group — the
 * standard crown's geometry with the UB pack's smooth art, built by
 * M15_CROWN's recipe at the same rects (scripts/lib/cc-frames.mjs
 * UB_CROWN_BAND), so the same slot. Keys: w u b r g, m, a (the artifact
 * silver), l (the land grey) and c (the see-through colourless spell
 * frame's crown, the M15 colourless crown's pixels — TODO 4.25 follow-up),
 * then the ten pairs. Set only on the three Universes Beyond PROFILES
 * entries; the artifact and land entries map their colourless key to "a"
 * and "l".
 */
export const UB_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: M15_CROWN.rect,
  assetPathTemplate: "/frames/m15ubcrown/{key}.png",
  // UB_CROWN_BAND_KEYS in scripts/lib/cc-frames.mjs (a unit test holds them
  // together).
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The M20 full-art token's legendary crown (TODO 4.48): Card Conjurer's
 * FLOATING crown — the borderless frame's — round the name pill, an overlay
 * band `m20tokencrown/<key>.png` (1500 × 260): the outline under the crown at
 * CC's borderless bounds (2.8/1.72/94.4×10.62 % and 3.07/1.91/93.87×10.24 %),
 * 1:1, nothing erased; its hole is the pill's interior, so it repaints only
 * the pill's rims and ends, as every crowned M20+ print (51: TFDN #13, TTDC
 * #18, TCMM #60, TMKM #13 …) carries them. Keys: the colours, gold, CC's grey
 * C crown (the plain templates' charcoal colourless), CC's silver A crown
 * (the artifact templates map c → a: TNEO #16) and the ten pairs (the two
 * crowns across the token's own split, 40→60 %W: TDMU #21). `tokens`: a
 * Legendary TOKEN draws it (qualifiesForCrown) — the only crown that does.
 * Set on the six m20token* PROFILES entries only; opt-in per card like
 * every crown (FrameStyle.crown) — declaring it changes no stored card.
 */
export const M20_TOKEN_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  tokens: true,
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (260 / 2100) * 100 },
  assetPathTemplate: "/frames/m20tokencrown/{key}.png",
  // M20_TOKEN_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test
  // holds them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "a", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The legendary 2014–19 arch token's crown (TODO 4.53b): ONE gold band,
 * `m15tokencrown/m.png` (1500 × 260 over rows 0–259, M20_TOKEN_CROWN's
 * rect) — the full-art token's floating crown round the name pill (the arch's
 * pill is M15's title bar, as the full-art token's is), its gold TONED onto
 * print's deeper gold (scripts/build-token-arch-crown.mjs, the numbers in
 * scripts/lib/token-arch-crown.mjs: TDOM #10, TCM2 #15, TUMA #6, TMH1 #6,
 * TWAR #17, TGK1 #11, GS1 #T1 — every legendary arch printing with Scryfall's
 * `legendary` effect). Print's crown is GOLD whatever the token's colour, so
 * every colour key maps to `m` (keyMap): no band per colour, no pair. A
 * Legendary TOKEN draws it (`tokens`, qualifiesForCrown); set on the six arch
 * PROFILES entries only (never M15TOKEN / M15TOKENTEXT / M15TOKENTALL, which
 * those entries spread). An ADDITION: opt-in per card (FrameStyle.crown), no
 * stored card names the switch on these templates — declaring it changes no
 * stored card.
 */
export const ARCH_TOKEN_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  tokens: true,
  rect: M20_TOKEN_CROWN.rect,
  assetPathTemplate: "/frames/m15tokencrown/{key}.png",
  // ARCH_TOKEN_CROWN_RECIPE.keys in scripts/lib/token-arch-crown.mjs (a unit
  // test holds them together).
  keys: ["m"],
  keyMap: { w: "m", u: "m", b: "m", r: "m", g: "m", c: "m" },
};

/** The full-art token templates' anatomy (TODO 4.48): the crown band and
 *  the split pair masters, whose cards set the P/T on the colourless plate
 *  (the plain templates' `m15/pt/c`, the artifact ones' `m15artifact/pt/c`). */
const M20_TOKEN_ANATOMY = {
  overlays: [M20_TOKEN_CROWN],
  twoColorMasters: ["split"],
  twoColorPlate: "c",
} as const satisfies Partial<FrameProfile>;
const M20_ARTIFACT_TOKEN_ANATOMY = {
  ...M20_TOKEN_ANATOMY,
  overlays: [{ ...M20_TOKEN_CROWN, keyMap: { c: "a" } }],
} as const satisfies Partial<FrameProfile>;

/** The Nyx dress's anatomy (TODO 4.51): the full-art token's crown band —
 *  its hole is the pill's face, so the starfield shows through — and NO
 *  pair masters: no two-colour Nyx token is printed, so a two-colour card
 *  on the dress wears gold (`m`). The masters are
 *  scripts/build-token-nyx.mjs's (keys w u b r g c m). */
const M20_NYX_TOKEN_ANATOMY = {
  overlays: [M20_TOKEN_CROWN],
} as const satisfies Partial<FrameProfile>;
const M20_ARTIFACT_NYX_TOKEN_ANATOMY = {
  overlays: [{ ...M20_TOKEN_CROWN, keyMap: { c: "a" } }],
} as const satisfies Partial<FrameProfile>;

/**
 * The extended-art frame's legendary crown (TODO 4.6f, wave 2b): Card
 * Conjurer's FLOATING crown as an overlay band, `extendedcrown/<key>.png`
 * (1500 × 260): CC's black 'Crown Border Cover' strip (3.94/2.77/92.14×1.77 %,
 * drawn — not erased, as on the borderless frame), the crown
 * (3.07/1.91/93.87×10.24 %) and its outline ON TOP (2.8/1.72/94.4×10.62 %;
 * autoExtendedArtFrame pushes it first and drawFrames draws the list
 * reversed), all 1500-native, 1:1. The prints (FDN #442 / #455 / #463 /
 * #466 / #470) stop the crown under the title bar with art beside and below
 * it. Keys: the seven colour keys and the ten pairs (TODO 4.7 follow-up), the
 * two floating crowns split 40→60 %W over the pair masters (FRC #96, FDN
 * #476 / #479 / #481–483). A colourless card wears CC's grey C crown, the
 * artifact master included (owner Round 67: C is closer on 8 of 11 scanned
 * colourless legendary artifacts; the overlay is keyed by the card's colour).
 *
 * The slot is CC's bounds, from row 0 (TODO 4.7, layout v58): the
 * extendedart masters are Card Conjurer's own extended frames, whose title
 * bar's outline tops out at 4.98 %H as FDN #442 / #455 print it — the peak
 * lands at the print's 2.0 %H. (Over the old MSE masters, whose bar topped
 * out at 5.43 %H, the slot sat 10 px lower.) Set on the extendedart entry
 * only.
 */
export const EXTENDED_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (260 / 2100) * 100 },
  assetPathTemplate: "/frames/extendedcrown/{key}.png",
  // EXTENDED_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The Universes Beyond extended-art crown (TODO 4.25): EXTENDED_CROWN's
 * recipe and slot over the Universes Beyond FLOATING crowns
 * (`extendedartubcrown/<key>.png`, 1500 × 260; scripts/lib/cc-frames.mjs
 * UB_EXTENDED_CROWN_BAND) — closer than the M15 floating crown on all 35
 * crowned prints measured (2026-11-25). Keys: w u b r g, m, a (the artifact
 * silver a colourless legendary ARTIFACT prints — the spell frame, whose
 * colourless master is the artifact frame, maps c → a), l (the land frame
 * maps c → l), c and the ten pairs. Set on the two Universes Beyond
 * extended-art PROFILES entries only.
 */
export const EXTENDED_ART_UB_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: EXTENDED_CROWN.rect,
  assetPathTemplate: "/frames/extendedartubcrown/{key}.png",
  // UB_EXTENDED_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test
  // holds them together) — no `c`: both frames map it (the spell frame
  // c → a, the land frame c → l), so the grey C crown is never drawn.
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The extended-art NYX crown (TODO 4.72): EXTENDED_CROWN's recipe and slot
 * with the Nyx starfield strip between the crown's arch and the title bar
 * (`extendedartnyxcrown/<key>.png`, 1500 × 260; scripts/lib/cc-frames.mjs
 * EXTENDED_NYX_CROWN_BAND — Card Conjurer's older Nyx inner crown, as its
 * autoExtendedArtFrame draws a legendary Nyx card), as every crowned
 * extended Nyx print carries it (MSC #305, ECL #361, NEO #480, MAT #165,
 * CMM #773). One band per key, never two overlays stacked. Keys: w u b r g,
 * m, the ten pairs and c — a colourless card's crown is extended art's grey
 * C crown with no strip (owner Round 67: the crown is keyed by the card's
 * colour, never the artifact starfield it paints; no colourless extended Nyx
 * card is printed). Set on the extendedartnyx entry only.
 */
export const EXTENDED_NYX_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: EXTENDED_CROWN.rect,
  assetPathTemplate: "/frames/extendedartnyxcrown/{key}.png",
  // EXTENDED_NYX_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test
  // holds them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/**
 * The double-faced bodies' legendary crown (TODO 5.1d; the 4.6f note of the
 * 5.0 design): the m15crown band CUT round the icon well or the housing —
 * `m15dfccrown/<key>` for the faces whose well is at the LEFT (the
 * transform front, the transform land front, the 2016–22 transform back),
 * `m15dfccrownright/<key>` for the ▼ transform back (its well at the
 * right), `m15mdfccrown/<key>` for the modal front and back (the housing).
 * Each piece is the m15crown band byte for byte outside the well's columns;
 * inside them the alpha is Card Conjurer's own DFC crown twin's (the well
 * cleared, the crown round it — the prints wrap the crown round the well
 * with the ring on top: MID #246 Tovolar, VOW #21 Katilda, MOM #190
 * Zilortha's ▼ back, KHM #112 Tergrid both faces) and the colour the band's
 * own leg texture, since the band's hole is the plain M15 bar's (scripts/lib/
 * cc-frames.mjs DFC_CROWN_WELLS, cutCrownBand). The same rows as M15_CROWN
 * (0–409 at HD); keys: the colours, gold, the artifact silver (`a`: a DFC
 * body's colourless is the artifact master standing in, `c` → `a`), the
 * land grey (`l`: the land front, `c` → `l`) and the ten pairs (DFC_CROWN_KEYS
 * in the importer; a unit test holds them together) — never `c`. Opt-in per
 * card like M15's: declaring it changes no stored card. The icon rider draws
 * AFTER the crown on a face that has one (the well is cleared, so they never
 * meet; the order keeps the glyph on top).
 */
const DFC_CROWN_KEYS: readonly string[] = ["w", "u", "b", "r", "g", "m", "a", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];
export const DFC_CROWN_LEFT: FrameOverlaySlot = {
  anatomy: "crown",
  rect: M15_CROWN.rect,
  assetPathTemplate: "/frames/m15dfccrown/{key}.png",
  keys: DFC_CROWN_KEYS,
};
export const DFC_CROWN_RIGHT: FrameOverlaySlot = {
  anatomy: "crown",
  rect: M15_CROWN.rect,
  assetPathTemplate: "/frames/m15dfccrownright/{key}.png",
  keys: DFC_CROWN_KEYS,
};
export const MDFC_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: M15_CROWN.rect,
  assetPathTemplate: "/frames/m15mdfccrown/{key}.png",
  keys: DFC_CROWN_KEYS,
};

/**
 * The collector line on the black-bordered M15 family (TODO 4.9b): one slot
 * for every wave-1 template — the tokens, the planeswalker and the emblem
 * print their lines at M15's positions (TDOM #1, DOM #1, TFDN #24), so they
 * take this slot, not M15TOKEN.footer's. Measured at 1500 × 2100 on the
 * thirteen print scans of 2026-09-30 (DMU #107, DOM #1, FDN #1 / #280, KLD
 * #265, MOC #1, ONC #114 / #29, ONE #19, SLD #1207 / #1242, TDOM #1, TFDN
 * #24; scratchpad collector-line/measure2.json):
 *   • both lines start at 96–101 px — Card Conjurer's pen x 0.0647 W
 *     (creator-23.js:147–148) = 97 px;
 *   • line 1's baseline (the flat-bottomed digits and capitals) at
 *     1989–1999 px, mean 1993.5; line 2's at 2027–2038, mean 2032 — 38.5 px
 *     apart on the prints where CC's two bands (y 0.9377 / 0.9548 H, the
 *     baseline 0.7 of the 0.0171 H size below each) sit 35.9 apart;
 *   • capitals 24–26 px tall: the 0.0171 H = 36 px size (0.024 W; the
 *     collector face's 0.700 em cap height prints 25.2 px);
 *   • the brush's ink at 287–290 px, 40 px wide, from 27 px above the
 *     baseline to 3 above it; the artist's first capital 46–48 px after the
 *     brush's left edge, its capitals 27 px tall (CC: the size + 0.001 H =
 *     38 px, Beleren small caps);
 *   • the © line (MPlantin, CC 0.0162 H = 34 px) ends at 1395–1405 px,
 *     mean 1403 = CC's 0.0647 + 0.8707 = 0.9354 W.
 * Set only on the PROFILES entries below — never on M15 / M15LAND /
 * M15TOKEN, which other profiles spread (lib/cards/collector-line.ts
 * COLLECTOR_TEMPLATES; tests/unit/cards/collector-profiles.test.ts).
 */
export const M15_COLLECTOR: CollectorSlot = {
  leftPct: 6.47,
  rightPct: 93.54,
  line1BaselinePct: (1993.5 / 2100) * 100,
  line2BaselinePct: (2032 / 2100) * 100,
  brushLeftPct: (287 / 1500) * 100,
  sizePct: 36 / 1500,
  artistSizePct: 38 / 1500,
  markTextSizePct: 34 / 1500,
};

/**
 * The collector line on the Expeditions (TODO 4.11 wave 1): M15's slot —
 * the pen x, the brush column, the sizes, the © slot's right end (the
 * prints end it at 1394–1399) — on each look's own rows, measured on every
 * printing at 1500 × 2100 (the baseline of the flat-bottomed digits and
 * capitals):
 *   • ZNE 2020 (`expeditionland`, 30 prints): line 1 at 1993–2000 px, 21 of
 *     30 on 1995–1996; line 2 at 2031–2038, 20 of 30 on 2033–2034 — 2 px
 *     below M15's 1993.5 / 2032;
 *   • EXP 2015 (`expeditionlandbfz`, 45 prints): line 1 at 1986–1995, 37 of
 *     45 on 1986–1988; line 2 at 2024–2033, 35 of 45 on 2024–2026 (the
 *     outliers are the 2016 run's cards printed ~5 px low) — 6.5 px above.
 */
/**
 * The collector line on the ROOM (TODO 4.27, Room PR 2; with split / battle
 * 4.9d's): the landscape card is the portrait card turned a quarter turn
 * clockwise, and print sets the collector block down its LEFT border — the
 * portrait card's bottom border, turned (`turn`): line 1 (the rarity and
 * number) and the © line on one column, line 2 (set, language, the brush and
 * the artist) nearer the edge. M15's slot in the unturned card — the pen x,
 * the brush column, the © slot's end, the sizes (the 2023 prints start the
 * lines 98–100 px down, the brush at 288, the © line ends 1396) — on the
 * Room's own rows: measured on the 51 plain printings (2026-12-19), each
 * against its own left border, the baseline of the flat-bottomed capitals
 * and digits sits 43.5 px (line 1) and 82.1 px (line 2) left of the border's
 * edge (154 px on our masters): x 110.5 and 71.9, i.e. 2100 − 110.5 =
 * 1989.5 and 2028.1 px in the unturned card — 4 px above M15's 1993.5 /
 * 2032 (the Room's border is thicker), 38.6 px apart as M15's. The © slot
 * is line 1's, as print's legal line is (no plate on a Room).
 */
export const ROOM_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  turn: 90,
  line1BaselinePct: (1989.5 / 2100) * 100,
  line2BaselinePct: (2028 / 2100) * 100,
};

export const EXPEDITION_ZNR_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: (1995.5 / 2100) * 100,
  line2BaselinePct: (2033.5 / 2100) * 100,
};
export const EXPEDITION_BFZ_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: (1987 / 2100) * 100,
  line2BaselinePct: (2025.5 / 2100) * 100,
};
/**
 * The collector line on the D&D Sourcebook showcase (TODO 4.11 wave 2):
 * M15's slot — the pen x (the prints' first ink at 95–97 px), the brush
 * column, the sizes, the © slot's right end — on the run's own rows,
 * measured on all 127 printings at 1500 × 2100 (the foot of the flat-
 * bottomed digits and capitals): line 1 on 1997 px, line 2 on 2035 (AFR,
 * 51 prints) / 2036 (CLB, 76), where M15's slot bakes 1993 / 2031 — so
 * 4 px below M15's 1993.5 / 2032.
 */
export const DNDSOURCEBOOK_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: (1997.5 / 2100) * 100,
  line2BaselinePct: (2036 / 2100) * 100,
};
/**
 * The collector line on the Enchanting Tales showcase (TODO 4.11 wave 2):
 * M15's slot — the pen x, the brush column, the sizes, the © slot's right
 * end — on the run's own rows in the colour's dark footer, registered on
 * all 63 prints (ours → print, each line's ink): line 1 4 px and line 2 3 px
 * above M15's slot (1993.5 / 2032) — 1990 / 2029.
 */
export const ENCHANTINGTALES_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: (1990 / 2100) * 100,
  line2BaselinePct: (2029 / 2100) * 100,
};

/**
 * The collector line on the Stained Glass showcase (TODO 4.11 wave 2):
 * M15's slot — the pen x (the prints' first ink at 97–101 px), the brush
 * column, the sizes, the © slot's right end — on the run's own rows,
 * measured on its 50 base printings at 1500 × 2100 (the foot of the flat-
 * bottomed digits and capitals): line 1 on 1997 px, line 2 on 2035 (MUL's
 * scans 1–2 px higher), where M15's slot bakes 1993 / 2031 — so 4 px below
 * M15's 1993.5 / 2032.
 */
export const STAINEDGLASS_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: (1997.5 / 2100) * 100,
  line2BaselinePct: (2036 / 2100) * 100,
};

/**
 * The holofoil stamp's notch on the black-bordered M15 family (TODO 4.9c):
 * Card Conjurer's `m15/holoStamps` arch — the text box's bottom pinline
 * lifted over the stamp with its bevel, 192 × 96 px, 1:1 at HD, 2 px below
 * CC's bounds 43.6 / 90.34 / 12.8 × 4.58 % (654–846 × 1899–1995; the prints'
 * arch bottoms out at 1910–1912 px at the centre, CC's rim 5–7 px lower) —
 * built by the importer from ONE piece's geometry (CC's U, the one flat
 * saturated arc) with the rim tinted to OUR master's own bar colour (CC's
 * pieces predate its accurate M15 pack: its W rim is a bluish white against
 * our cream, its R and G more saturated) and the oval region cut clear
 * (scripts/lib/cc-frames.mjs HOLO_STAMP_NOTCHES). Keys: the colour's bar
 * (w u b r g, m gold, c the colourless grey — the snow and devoid frames'
 * bars are the same pixels, so they map onto these), a the artifact silver
 * and l the land taupe (the entries' keyMap), and since the 4.9c follow-up
 * (owner round 26, 2026-10-03) the ten PAIRS in printed order: a card
 * drawn as its pair master (either dress) asks for the pair's notch
 * (resolveFrameOverlays keys an overlay by the master drawn, as the crown
 * is), whose rim is tinted PER COLUMN to the pair master's own bar — the
 * pinline lerped 40→60 %W, which the notch's 654–846 px sit inside — so
 * the arch is that bar lifted and both feet meet it pixel for pixel. One
 * piece per pair serves the m15 split and hybrid, m15artifact and m15land
 * pair masters: their bar under the notch is the same pixels (the hybrid
 * dress's grey L bars are its title and type bars), which the importer
 * checks. Opt-in per card (FrameStyle.stamp): declaring it changes no
 * stored card.
 *
 * Set only on the PROFILES entries m15, m15land, m15artifact, m15snow,
 * m15snowland and m15devoid — never on M15 / M15LAND, which other profiles
 * spread.
 */
export const M15_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // 2 px (0.095 %H) BELOW CC's bounds (y 0.9034): the piece's rim foot is 11
  // rows, cut for CC's older M15 bar, and our accurate-pack bar is 12 (rows
  // 1938–1949 at HD). At CC's bounds the foot stood 1 px proud of the bar's
  // top and the piece's black covered the bar's last two rows — a step at
  // both feet; 2 px lower the foot's bottom edge is the bar's own (the
  // importer builds the cut at the same offset, scripts/lib/cc-frames.mjs
  // HOLO_STAMP_NOTCHES). The arch's rim then bottoms out at 1917 px at the
  // centre against the prints' 1910–1912.
  rect: { leftPct: 43.6, topPct: 90.34 + (2 / 2100) * 100, widthPct: 12.8, heightPct: 4.58 },
  assetPathTemplate: "/frames/m15holostamp/{key}.png",
  // HOLO_STAMP_NOTCHES.m15holostamp.keys in scripts/lib/cc-frames.mjs (a
  // unit test holds them together); the pairs in printed order
  // (TWO_COLOR_PAIRS), as M15_CROWN lists them.
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "oval", oval: M15_HOLO_STAMP_OVAL, keepOut: M15_HOLO_STAMP_KEEP_OUT },
};

/**
 * The Universes Beyond TRIANGLE stamp's notch (TODO 4.25): Card Conjurer's
 * `m15/new/ub/stamp` piece — the text box's bottom pinline stepped up and
 * over the triangle, with its bevel — resampled once from the pack's
 * 2015-wide card to 223 × 102 px at 638, 1891 (1:1 at HD from there), the
 * rim tinted to OUR Universes Beyond master's bar and the triangle (CC's
 * hologram capture) cut clear (scripts/lib/cc-frames.mjs
 * HOLO_STAMP_NOTCHES.m15ubholostamp). The art over the cut is our own
 * triangle (lib/cards/holo-stamp-art.ts: the silver HOLO_STAMP_TRIANGLE_ART
 * on a rare or mythic, the matte HOLO_STAMP_TRIANGLE_MATTE_ART below), on
 * the prints: top edge 1919 px, apex 1991 (61 prints, 40K 2022 → FIN 2025).
 * Keys: w u b r g, m, a (the artifact silver), l (the land taupe) and c
 * (the see-through colourless spell frame's white rim), then the ten pairs,
 * tinted per column as M15_HOLO_STAMP's are. Every "on" value of
 * `frame_style.stamp` draws THIS frame's shape, and "auto" stamps EVERY
 * rarity here, as print does (owner Round 57; holoStampWanted reads the
 * slot's shape — docs/FRAMES.md "The Universes Beyond frames").
 * Set only on the three Universes Beyond PROFILES entries.
 */
export const M15UB_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // UB_NOTCH_BOX in scripts/lib/cc-frames.mjs (a unit test holds them
  // together).
  rect: { leftPct: (638 / 1500) * 100, topPct: (1891 / 2100) * 100, widthPct: (223 / 1500) * 100, heightPct: (102 / 2100) * 100 },
  assetPathTemplate: "/frames/m15ubholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: M15UB_HOLO_STAMP_KEEP_OUT },
};

/**
 * The Universes Beyond EXTENDED-ART triangle stamp's notch (TODO 4.25): the
 * pack's own piece (the older Universes Beyond pack's `m15/ub/regular/stamp`,
 * 224 × 102 at 638, 1891 px, 1:1 at HD) — its foot the extended masters'
 * pinline (rows 1939–1947), where M15UB_HOLO_STAMP's is the accurate pack's
 * (to 1949) — the rim tinted to OUR master's bar, the triangle (the
 * hologram capture) cut clear (scripts/lib/cc-frames.mjs
 * HOLO_STAMP_NOTCHES.extendedartubholostamp). The same hole, triangle art,
 * tones and rules keep-out as M15UB_HOLO_STAMP (the piece's bevel tops out
 * at 1898 px, inside its keep-out from 1897); "auto" stamps every rarity, as
 * on every triangle frame. Keys: w u b r g, m, c (the spell frame's
 * artifact-frame master), l (the land frame maps c → l) and the ten pairs.
 * Set on the two Universes Beyond extended-art PROFILES entries only.
 */
export const EXTENDED_ART_UB_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // UB_EXTENDED_NOTCH_BOX in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  rect: { leftPct: (638 / 1500) * 100, topPct: (1891 / 2100) * 100, widthPct: (224 / 1500) * 100, heightPct: (102 / 2100) * 100 },
  assetPathTemplate: "/frames/extendedartubholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: M15UB_HOLO_STAMP_KEEP_OUT },
};

/**
 * The holofoil stamp's notch on the CLASS and CASE frames (TODO 4.5e PR 2;
 * owner decision 10a: an addition each card opts into, `frame_style.stamp`):
 * print does not arch the pinline here — the black border RISES into the
 * frame's foot over the oval (48 of the 62 plain Classes, 16 of the 24
 * plain Cases: the rares). PipGlyph's own piece (scripts/build-class-stamp
 * .mjs, the arch in scripts/lib/class-stamp.mjs CLASS_STAMP): black, its
 * alpha each pixel's share of the risen border, 140 × 20 px at 680, 1914,
 * 1:1 at HD — ONE piece for every master (the seven, the Class's pairs:
 * the same pixels over every foot — the strip, and at the arch's crown the
 * dark line's two last rows, 1916–1917, which it paints solid black;
 * scripts/lib/class-stamp.mjs), so every key maps onto `k`. The oval is 6 px
 * above M15's (CLASS_HOLO_STAMP_OVAL). The keep-out is inert here
 * (CLASS_HOLO_STAMP_KEEP_OUT: the text column is cardClassCase's, ending at
 * 1758 px). Set on the class and case entries only.
 */
export const CLASS_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // CLASS_STAMP.box in scripts/lib/class-stamp.mjs (a unit test holds them
  // together).
  rect: { leftPct: (680 / 1500) * 100, topPct: (1914 / 2100) * 100, widthPct: (140 / 1500) * 100, heightPct: (20 / 2100) * 100 },
  assetPathTemplate: "/frames/classholostamp/{key}.png",
  keys: ["k"],
  keyMap: Object.fromEntries(
    ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"].map((key) => [key, "k"]),
  ),
  stamp: { shape: "oval", oval: CLASS_HOLO_STAMP_OVAL, keepOut: CLASS_HOLO_STAMP_KEEP_OUT },
};

/**
 * The holofoil stamp's notch on the ROOM (TODO 4.27, Room PR 2: an addition
 * each card opts into, `frame_style.stamp`): 36 of the 51 plain printings —
 * the rares and mythics — stamp the portrait card's bottom border, which the
 * landscape Room turns onto its LEFT border. As on the Class, print does not
 * arch a pinline: the black border RISES into the left body's field strip
 * (154–193 px, between the border and the window's rim) over the upright
 * oval. PipGlyph's own piece (scripts/build-room-pieces.mjs, the arch in
 * scripts/lib/room-2024.mjs ROOM_STAMP): black, its alpha each pixel's share
 * of the risen border, 40 × 184 px at 154, 656, 1:1 at HD — ONE piece over
 * every master (`k`). The oval is M15's turned (ROOM_HOLO_STAMP_OVAL, its
 * art HOLO_STAMP_OVAL_TURNED_ART); the keep-out is inert (the doors' text
 * starts at 222 px). Set on the room entry only.
 */
export const ROOM_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // ROOM_STAMP.box in scripts/lib/room-2024.mjs (a unit test holds them
  // together).
  rect: { leftPct: (154 / 2100) * 100, topPct: (656 / 1500) * 100, widthPct: (40 / 2100) * 100, heightPct: (184 / 1500) * 100 },
  assetPathTemplate: "/frames/roomholostamp/{key}.png",
  keys: ["k"],
  keyMap: Object.fromEntries(["w", "u", "b", "r", "g", "m", "c"].map((key) => [key, "k"])),
  stamp: { shape: "oval", oval: ROOM_HOLO_STAMP_OVAL, keepOut: ROOM_HOLO_STAMP_KEEP_OUT, turned: true },
};

/**
 * The holofoil stamp's notch on the PREPARE frame (TODO 4.27b): print
 * arches the text box's foot — its bottom bevel, the pinline and the black
 * border — over the oval across the creature's box AND the strip under the
 * page (the page's outline ends on the arch; 79 of 119 paper printings, every
 * rare and mythic). M15's piece is cut for one box, so ours is PipGlyph's
 * own derivation (scripts/build-borderless-stamp.mjs, the arch in
 * scripts/lib/prepare-2026.mjs PREPARE_STAMP): each Prepare master's own
 * foot LIFTED along print's arch (35.8 px at the centre, from x 657 to 843 —
 * the same set's M15 arch within 1 px), 192 × 60 px at 654, 1890, 1:1 at
 * HD. Keys: the masters' seven and the twenty pair masters, BOTH dresses
 * (`keyByMaster`: the lifted bevel's top edge is cut against the strip,
 * which the gold-split and the hybrid dress paint differently); every
 * piece serves the extended-art Prepare dress too (its foot is the Prepare
 * master's, checked by the build). The oval is M15's (print's clean
 * renders draw it 7 px higher, as on every 2015 frame). Opt-in per card
 * like every stamp ("auto" = a rare or mythic). Set on the prepare and
 * extendedartprepare entries only.
 */
export const PREPARE_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // PREPARE_STAMP.box in scripts/lib/prepare-2026.mjs (a unit test holds
  // them together).
  rect: { leftPct: (654 / 1500) * 100, topPct: (1890 / 2100) * 100, widthPct: (192 / 1500) * 100, heightPct: (60 / 2100) * 100 },
  assetPathTemplate: "/frames/prepareholostamp/{key}.png",
  keys: [
    "w", "u", "b", "r", "g", "m", "c",
    "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu",
    "wu-h", "wb-h", "ub-h", "ur-h", "br-h", "bg-h", "rg-h", "rw-h", "gw-h", "gu-h",
  ],
  keyByMaster: true,
  // The keep-out FOLLOWS THE ARCH (the borderless rule): 4 px columns from
  // 2 px above the lifted foot (prepareArchKeepOut); `keepOut` is their
  // bounds.
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: PREPARE_HOLO_STAMP_KEEP_OUT,
    keepOutShape: PREPARE_HOLO_STAMP_KEEP_OUT_SHAPE,
  },
};

/**
 * The holofoil stamp's notch on the OMEN frame (TODO 4.27): print arches the
 * box's foot — the page's bottom bevel, rim and outline on the page's side,
 * the creature box's bevel on its right, M15's pinline and the black under
 * both — over the oval; the page's right outline ends on the arch (TDM #51,
 * #90, #136 and their PTDM promos: every rare). PipGlyph's own derivation
 * (scripts/build-borderless-stamp.mjs, OMEN_ARCH): each Omen master's own
 * foot LIFTED along the Prepare arch (M15's printed arch; the Omen prints
 * read the same within 0.5–1 px), from the page's bevel (1915) left of x 750
 * and the creature box's (1927) right of it — 192 × 72 px at 654, 1878, 1:1
 * at HD. Keys: the seven masters (no pair masters) — and, since the page
 * runs down into the arch, each master with each OTHER colour's page drawn
 * on it (`<key>/page-<page>`, `pageKeyed`: a card whose spell's page is in
 * its own colour, OMEN_PAGE; the piece built over the master with that page
 * on it — the page's foot in the page's colour, M15's pinline under it in
 * the creature's). The oval is M15's. Opt-in per card like every stamp
 * ("auto" = a rare or mythic). Set on the omen entry only.
 */
export const OMEN_NOTCH_PAGE_KEYS: readonly string[] = OMEN_PAGE_KEYS.flatMap((key) =>
  OMEN_PAGE_KEYS.filter((page) => page !== key).map((page) => `${key}/page-${page}`),
);
export const OMEN_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // OMEN_STAMP.box in scripts/lib/omen-2025.mjs (a unit test holds them
  // together).
  rect: { leftPct: (654 / 1500) * 100, topPct: (1878 / 2100) * 100, widthPct: (192 / 1500) * 100, heightPct: (72 / 2100) * 100 },
  assetPathTemplate: "/frames/omenholostamp/{key}.png",
  keys: [...OMEN_PAGE_KEYS, ...OMEN_NOTCH_PAGE_KEYS],
  pageKeyed: true,
  // The keep-out FOLLOWS THE ARCH (the Prepare rule, from each side's own
  // foot — omenArchKeepOut); `keepOut` is its bounds. Both boxes reach it:
  // the page's text and the creature's.
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: OMEN_HOLO_STAMP_KEEP_OUT,
    keepOutShape: OMEN_HOLO_STAMP_KEEP_OUT_SHAPE,
  },
};

/**
 * The Lord of the Rings scroll's legendary crown (TODO 4.11):
 * `lotrscrollcrown/<key>.png`, Card Conjurer's scroll 'Legendary Crown' —
 * the rolled top edge of the title scroll a legendary scroll print carries
 * (LTR #470, #526, LTC #422) — at the pack's bounds, 1500 × 100 (rows 0–99;
 * the crown is rows 30–86). Keys: w u b r g, m, a (the artifact's light
 * blue: a colourless ARTIFACT, `artifactKeyMap`) and l (the land's brown: a
 * colourless land, `keyMap`). No pairs. Set on the lotrscroll entry only;
 * opt-in per card like every crown (FrameStyle.crown).
 */
export const LOTRSCROLL_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (100 / 2100) * 100 },
  assetPathTemplate: "/frames/lotrscrollcrown/{key}.png",
  // SCROLL_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "a", "l"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
};

/**
 * The Lord of the Rings scroll's TRIANGLE stamp notch (TODO 4.11): the
 * pack's own per-colour piece — the text box's parchment edge stepped up
 * round a black trapezoid — at its bounds, 266 × 140 at 620, 1877 px
 * (SCROLL_NOTCH_BOX in scripts/lib/cc-frames.mjs), the Universes Beyond
 * stamp's hole cut clear (every LTR / LTC print wears that physical
 * stamp: 705–797 px wide at row 1950, apex 1992–1993) and our triangle art
 * over it, as on the Universes Beyond frames: "auto" stamps every rarity
 * (a triangle frame — the matte face below a rare). The rules keep-out is
 * the raised rim, 644–852 px from its top (1897) down past the box. Keys
 * as the crown's. Set on the lotrscroll entry only.
 */
export const LOTRSCROLL_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (644 / 1500) * 100, topPct: (1897 / 2100) * 100, widthPct: (208 / 1500) * 100, heightPct: (27 / 2100) * 100 };
/**
 * The Lord of the Rings ring's legendary crown (TODO 4.11):
 * `lotrcrown/<key>.png`, Card Conjurer's ring 'Legendary Crown' — the
 * scalloped cream title bar every print of the run carries (all sixty are
 * legendary: LTR #302–331, #794–823), with the frame field round it — at
 * its bounds, a 1500 × 272 band (rows 0–271), its top corners square like
 * the masters'. Keys: w u b r g, m, a (the artifact's blue-grey: a
 * colourless ARTIFACT, `artifactKeyMap`) and l (the land's brown: any
 * other colourless card, `keyMap`). No pairs. Set on the lotr entry only;
 * opt-in per card like every crown (FrameStyle.crown).
 */
export const LOTR_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (272 / 2100) * 100 },
  assetPathTemplate: "/frames/lotrcrown/{key}.png",
  // RING_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "a", "l"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
};

/**
 * The Lord of the Rings ring's TRIANGLE stamp notch (TODO 4.11): the pack's
 * own per-colour piece — the text box's rim stepped up round a black
 * trapezoid — 1:1 at its bounds, a 214 × 106 box at 643, 1892 px
 * (RING_NOTCH_BOX in scripts/lib/cc-frames.mjs: 1 px round the piece and
 * 10 px past its foot, so the hole fits), the Universes Beyond stamp's hole cut clear (every
 * ring print wears that physical stamp) and our triangle art over it, as
 * on the Universes Beyond frames: "auto" stamps every rarity (the matte
 * face below a rare). The rules keep-out is the raised rim, 644–856 px from
 * its top (1893) down past the rules box (1927). Keys as the crown's. Set
 * on the lotr entry only.
 */
export const LOTR_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (644 / 1500) * 100, topPct: (1893 / 2100) * 100, widthPct: (212 / 1500) * 100, heightPct: (35 / 2100) * 100 };
export const LOTR_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (643 / 1500) * 100, topPct: (1892 / 2100) * 100, widthPct: (214 / 1500) * 100, heightPct: (106 / 2100) * 100 },
  assetPathTemplate: "/frames/lotrholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: LOTR_HOLO_STAMP_KEEP_OUT },
};

export const LOTRSCROLL_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (620 / 1500) * 100, topPct: (1877 / 2100) * 100, widthPct: (266 / 1500) * 100, heightPct: (140 / 2100) * 100 },
  assetPathTemplate: "/frames/lotrscrollholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: LOTRSCROLL_HOLO_STAMP_KEEP_OUT },
};

/**
 * The Ravnica City crown (TODO 4.61): `ravnicacitycrown/<key>.png`, Card
 * Conjurer's Ravnica 'Crown' — the domed roofline above the title bar every
 * print of the run carries (all 32 printings are legendary) — at the pack's
 * bounds, 1500 × 87 (rows 0–86: the file's last rows are the title bar's
 * rim, which the master draws). Keys: the masters' w u b r g m c, the
 * artifact's `a` (artifactKeyMap: a colourless artifact's master is `a`) and
 * the ten pairs, split hard down the dome's centre rib as print splits it
 * (a card drawn as its pair master: resolveTwoColor). Set on the
 * `ravnicacity` entry only; opt-in per card like every crown
 * (FrameStyle.crown).
 */
export const RAVNICACITY_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (87 / 2100) * 100 },
  assetPathTemplate: "/frames/ravnicacitycrown/{key}.png",
  // RAVNICA_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "a", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  artifactKeyMap: { c: "a" },
};
/** The Ravnica City stamp oval (scripts/lib/cc-frames.mjs
 *  RAVNICA_STAMP_OVAL_PX: 685–815 × 1922–1989 px) — the PRINTS' hologram,
 *  130 × 67, where the stamped MKM prints set it (all seven within 1 px). */
export const RAVNICACITY_HOLO_STAMP_OVAL: Rect = { leftPct: (685 / 1500) * 100, topPct: (1922 / 2100) * 100, widthPct: (130 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the arch: its top (1893 px at the centre)
 *  down to the box's foot (1933), over the arch's 660–840 px. */
export const RAVNICACITY_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (660 / 1500) * 100, topPct: (1893 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (40 / 2100) * 100 };
/**
 * The Ravnica City OVAL stamp notch (TODO 4.61): the pack's one 'Holo Stamp'
 * — the box's foot arched up round a black well — 1:1, a 189 × 110 box at
 * 655, 1885 px (RAVNICA_NOTCH_BOX in scripts/lib/cc-frames.mjs), the pack's
 * capture blacked out and the prints' oval cut clear for our oval art. The
 * rares and mythics of the run print it (`security_stamp: oval`), the one
 * uncommon (MUL #46 Juri) doesn't: "auto" = a rare or mythic, as on M15.
 * Keys: the masters' and the ten pairs' (one piece under every key: every
 * master is the same box foot under the arch). Set on the `ravnicacity`
 * entry only.
 */
export const RAVNICACITY_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (655 / 1500) * 100, topPct: (1885 / 2100) * 100, widthPct: (189 / 1500) * 100, heightPct: (110 / 2100) * 100 },
  assetPathTemplate: "/frames/ravnicacityholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "oval", oval: RAVNICACITY_HOLO_STAMP_OVAL, keepOut: RAVNICACITY_HOLO_STAMP_KEEP_OUT },
};
/**
 * The collector line on the Ravnica City showcase (TODO 4.61): M15's slot
 * (the pen x, the brush column, the sizes, the © slot's right end) on the
 * run's own rows, measured on its 14 plain printings registered on the pack
 * (each line's baseline: the last row holding ≥ 35 % of the line's widest
 * row of ink): line 1 on 1990–1993 px (MKM's seven on 1990, MUL's on 1992;
 * median 1990.5), line 2 on 2028–2031 (2028.5), where M15's slot sits on
 * 1993.5 / 2032 — so 3 px above M15's on both (our bakes: 1990 / 2028). The
 * pen: print's first ink at 95–97 px, within M15's own 96–101, kept.
 */
export const RAVNICACITY_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: M15_COLLECTOR.line1BaselinePct + (RAVNICACITY_COLL1_DY / 2100) * 100,
  line2BaselinePct: M15_COLLECTOR.line2BaselinePct + (RAVNICACITY_COLL2_DY / 2100) * 100,
};

/**
 * The MKM dossier's legendary crown (TODO 4.11 wave 2):
 * `dossiercrown/<key>.png`, Card Conjurer's dossier 'Legendary Crown' — the
 * torn paper strip in the card's colour above the title band that every
 * legendary dossier print carries — at the pack's bounds, 1500 × 316 (rows
 * 0–315; the crown ends at row 312.7). Keys: the masters' w u b r g m c (c
 * the artifact's slate crown, as the master) and the ten pairs, the first
 * colour's crown left and the second's right across the prints' ramp (a
 * card drawn as its pair master: resolveTwoColor). Set on the dossier entry
 * only; opt-in per card like every crown (FrameStyle.crown).
 */
export const DOSSIER_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (316 / 2100) * 100 },
  assetPathTemplate: "/frames/dossiercrown/{key}.png",
  // DOSSIER_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};
/** The dossier's stamp oval (scripts/lib/cc-frames.mjs DOSSIER_STAMP_OVAL_PX:
 *  685–818 × 1921–1988 px) — the PRINTS' hologram, 133 × 67, where the
 *  stamped MKM prints set it (29 of the 31 without the invisible ink, every
 *  one within 1 px; two with rules ink over the arch were not read). */
export const DOSSIER_HOLO_STAMP_OVAL: Rect = { leftPct: (685 / 1500) * 100, topPct: (1921 / 2100) * 100, widthPct: (133 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the arch: its top (1908 px at the centre)
 *  down to the page's foot (1946), over the arch's 645–855 px. */
export const DOSSIER_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (645 / 1500) * 100, topPct: (1908 / 2100) * 100, widthPct: (210 / 1500) * 100, heightPct: (38 / 2100) * 100 };
/**
 * The MKM dossier's OVAL stamp notch (TODO 4.11 wave 2): the pack's one
 * 'Holo Stamp' — the black border arched up into the page's foot round the
 * hologram — placed and downscaled with the card, a 226 × 106 box at 637,
 * 1893 px (DOSSIER_NOTCH_BOX in scripts/lib/cc-frames.mjs), the pack's
 * capture blacked out and the prints' oval cut clear for our oval art. The
 * rares and mythics of the run print it (`security_stamp: oval`, 45 of 55),
 * the uncommons don't: "auto" = a rare or mythic, as on M15. Keys: the
 * masters' and the ten pairs' (one piece under every key: every master is
 * the same page under the arch). Set on the dossier entry only.
 */
export const DOSSIER_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (637 / 1500) * 100, topPct: (1893 / 2100) * 100, widthPct: (226 / 1500) * 100, heightPct: (106 / 2100) * 100 },
  assetPathTemplate: "/frames/dossierholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "oval", oval: DOSSIER_HOLO_STAMP_OVAL, keepOut: DOSSIER_HOLO_STAMP_KEEP_OUT },
};
/**
 * The collector line on the MKM dossier showcase (TODO 4.11 wave 2): M15's
 * slot (the pen x, the brush column, the sizes, the © slot's right end) on
 * the run's own rows, measured on its 41 prints without the invisible ink
 * at 1500 × 2100 (each line's baseline: the last row holding ≥ 35 % of the
 * line's widest row of ink): line 1 on 1989 px, line 2 on 2028, where M15's
 * slot bakes 1994 / 2032 — so 5 and 4 px above M15's. The pen: print's
 * first ink at 99 px, ours 101 — within M15's own measured 96–101, kept.
 */
export const DOSSIER_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: M15_COLLECTOR.line1BaselinePct + (DOSSIER_COLL1_DY / 2100) * 100,
  line2BaselinePct: M15_COLLECTOR.line2BaselinePct + (DOSSIER_COLL2_DY / 2100) * 100,
};

/** Every key the TARDIS masters and its notch publish: the seven frames and
 *  the ten pairs. */
const TARDIS_KEYS = ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"] as const;
/** The slot's keep-out (HoloStampArt.keepOut, required): the stamp's black
 *  trapezoid, 662–838 × 1909–1929 px. It never meets the text: the rules box
 *  ends at 1902 (TARDIS_RULES_BOTTOM_PX), above the trapezoid's top — print
 *  sets its last line clear of the stamp too — so no line is held short or
 *  stepped down for it. */
export const TARDIS_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (662 / 1500) * 100, topPct: (1909 / 2100) * 100, widthPct: (176 / 1500) * 100, heightPct: (20 / 2100) * 100 };
/**
 * The Doctor Who TARDIS's TRIANGLE stamp notch (TODO 4.11 wave 2): the
 * pack's one piece — a black trapezoid over the box's foot round the stamp
 * — 1:1 at its bounds, a 178 × 90 box at 661, 1908 px (TARDIS_NOTCH_BOX in
 * scripts/lib/cc-frames.mjs: 1 px round the piece and 9 px past its foot,
 * so the hole fits), the Universes Beyond stamp's hole cut clear (every
 * printing of the run wears that physical stamp, `security_stamp:
 * triangle`) and our triangle art over it: "auto" stamps every rarity (a
 * triangle frame — the matte face below a rare, as #538 / #550 / #551
 * print it). Keys: the masters' and the ten pairs' (one piece under every
 * key). Set on the tardis entry only.
 */
export const TARDIS_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (661 / 1500) * 100, topPct: (1908 / 2100) * 100, widthPct: (178 / 1500) * 100, heightPct: (90 / 2100) * 100 },
  assetPathTemplate: "/frames/tardisholostamp/{key}.png",
  keys: TARDIS_KEYS,
  stamp: { shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, keepOut: TARDIS_HOLO_STAMP_KEEP_OUT },
};
/**
 * The collector line on the TARDIS showcase (TODO 4.11 wave 2): M15's slot
 * (the pen x, the brush column, the sizes, the © slot's right end) on the
 * run's own rows, measured on its 30 base printings at 1500 × 2100 (each
 * line's capitals' foot): line 1 on 1987 px, line 2 on 2026, where M15's
 * slot bakes 1993 / 2031 — so 6 and 5 px above M15's. The pen: print's
 * first ink at 96 px, ours 99 — within M15's own measured 96–101, kept.
 */
export const TARDIS_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: M15_COLLECTOR.line1BaselinePct + (TARDIS_COLL1_DY / 2100) * 100,
  line2BaselinePct: M15_COLLECTOR.line2BaselinePct + (TARDIS_COLL2_DY / 2100) * 100,
};

/**
 * The Double Feature legendary crown (TODO 5.9): `doublefeaturecrown/<key>.png`,
 * Card Conjurer's DBL 'Legend Crown' — the whole top of the card (the black
 * border, the crown's arch over the title bar in the card's colour, the
 * bar's frame; the bar itself clear) that every legendary DBL print carries
 * (#1 Adeline, #59 Lier, #223 Florian, #252 The Celestus) — at the pack's
 * bounds, 1500 × 258 (rows 0–257; the crown ends at 254.5), toned onto print
 * (scripts/lib/cc-frames.mjs DBL_CROWN_BAND / DBL_PRINT_TONES.crown). Keys:
 * w u b r g, m (gold — a two-colour legend prints it, #223, #230), a (the
 * artifact's: every ARTIFACT, any colour — #111 Mask of Griselbrand, black,
 * wears it: `artifactKeyMap`; and the colourless key, whose master is the
 * artifact frame: keyMap c → a). Set on the doublefeature entry only; the
 * pack's land crown 404s. Opt-in per card like every crown.
 */
const DBL_ARTIFACT_KEYS = { w: "a", u: "a", b: "a", r: "a", g: "a", m: "a", c: "a" } as const;
/**
 * The collector line on the Double Feature frame (TODO 5.9): M15's slot (the
 * pen x, the brush column, the sizes, the © slot's right end) with its
 * second row 4 px higher — measured on 25 one-faced printings at 1500 × 2100
 * against our bakes of the same cards (each line's baseline: the last row
 * holding ≥ 35 % of the line's peak ink): line 1 on M15's row (0 on all 25),
 * line 2 on 2027 where M15's bakes 2031 (−3 … −5).
 */
export const DOUBLEFEATURE_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line2BaselinePct: M15_COLLECTOR.line2BaselinePct + (-4 / 2100) * 100,
};
export const DOUBLEFEATURE_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (258 / 2100) * 100 },
  assetPathTemplate: "/frames/doublefeaturecrown/{key}.png",
  // DBL_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds them
  // together).
  keys: ["w", "u", "b", "r", "g", "m", "a"],
  keyMap: { c: "a" },
  artifactKeyMap: DBL_ARTIFACT_KEYS,
};
/** The rules box keeps out of the arch: its top (1903 px at the centre) to
 *  the box's foot, over the arch's 655–845 px. */
export const DOUBLEFEATURE_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (655 / 1500) * 100, topPct: (1903 / 2100) * 100, widthPct: (190 / 1500) * 100, heightPct: (22 / 2100) * 100 };
/** The notch's box: DBL_NOTCH_BOX in scripts/lib/cc-frames.mjs (650, 1893,
 *  200 × 103 px — 1 px round the pack's piece and 3 px past its foot). */
const DOUBLEFEATURE_HOLO_STAMP_RECT: Rect = { leftPct: (650 / 1500) * 100, topPct: (1893 / 2100) * 100, widthPct: (200 / 1500) * 100, heightPct: (103 / 2100) * 100 };
/**
 * The Double Feature OVAL stamp notch (TODO 5.9): the pack's 'Holo Stamp' —
 * the box's dark foot arched up round the hologram — placed and downscaled
 * with the card (DBL_NOTCH in scripts/lib/cc-frames.mjs), its soft glow and
 * the pack's capture dropped, the prints' oval (M15's: the physical hologram
 * sits where the bordered frame sets it) cut clear for our oval art. The
 * rares and mythics of the run print it (`security_stamp: oval`, 137 of
 * 437), the commons and uncommons don't: "auto" = a rare or mythic, as on
 * M15. One piece under every key. Set on the doublefeature entry only.
 */
export const DOUBLEFEATURE_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: DOUBLEFEATURE_HOLO_STAMP_RECT,
  assetPathTemplate: "/frames/doublefeatureholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "c"],
  stamp: { shape: "oval", oval: M15_HOLO_STAMP_OVAL, keepOut: DOUBLEFEATURE_HOLO_STAMP_KEEP_OUT },
};
/**
 * The Modern Horizons 2 sketch showcase's legendary crown (TODO 4.67):
 * `mh2sketchcrown/<key>.png`, Card Conjurer's 'Legend Crown' of the pack —
 * the card's black top and the sketched arch over the title bar, the bar
 * itself clear — at its bounds (0 / 0, 1500 × 391: 1:1), the card corner
 * cut (scripts/lib/cc-frames.mjs MH2_CROWN_BAND). Keys: w u b r g, m (gold),
 * a (the artifact's: the colourless key maps c → a) and the ten pairs, the
 * two crowns blended across the card as print's two-colour legends draw
 * them (MH2 #366, #370, #377). Set on the two mh2sketch entries; opt-in per
 * card like every crown.
 */
export const MH2SKETCH_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (391 / 2100) * 100 },
  assetPathTemplate: "/frames/mh2sketchcrown/{key}.png",
  // MH2_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds them
  // together).
  keys: ["w", "u", "b", "r", "g", "m", "a", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  keyMap: { c: "a" },
};

/**
 * The holofoil stamp's notch on the Modern Horizons 2 sketch showcase (TODO
 * 4.67): print arches the text box's foot — its ink line, the colour strip
 * and the black border — over the oval on every rare and mythic of the run
 * (`security_stamp: oval`; the commons and uncommons run the foot straight).
 * Card Conjurer's pack has no stamp piece, so ours is PipGlyph's own
 * derivation (scripts/build-borderless-stamp.mjs, the arch in
 * scripts/lib/borderless-stamp.mjs MH2_SKETCH_ARCH): each master's own foot
 * LIFTED along print's arch (39 px at the centre, from x 660 to 840),
 * 188 × 68 px at 656, 1880, 1:1 at HD. Keys: the spell frame's seven and
 * the ten pairs; the artifact dress's masters and the hybrid pairs hold the
 * same foot (checked by the build). The oval is M15's (print's physical
 * hologram where the bordered frame sets it). Opt-in per card like every
 * stamp ("auto" = a rare or mythic). Set on the two mh2sketch entries.
 */
export const MH2SKETCH_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // MH2_SKETCH_NOTCH_BOX in scripts/lib/borderless-stamp.mjs (a unit test
  // holds them together).
  rect: { leftPct: (656 / 1500) * 100, topPct: (1880 / 2100) * 100, widthPct: (188 / 1500) * 100, heightPct: (68 / 2100) * 100 },
  assetPathTemplate: "/frames/mh2sketchholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  // The keep-out FOLLOWS THE ARCH (the Prepare frame's rule): 4 px columns
  // from 2 px above the lifted foot (mh2SketchArchKeepOut); `keepOut` is
  // their bounds.
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: MH2SKETCH_HOLO_STAMP_KEEP_OUT,
    keepOutShape: MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE,
  },
};

/**
 * …and the land's (TODO 5.9): the pack's 'Land Holo Stamp' per colour — the
 * pinline in the land's colour arched up round the hologram, toned with the
 * pinline (DBL_PRINT_TONES.stamp) — the grey land the spell piece (its
 * pinline is dark), and the ten duals the two colours' pieces lerped across
 * the pinline's ramp, as #266 Rockfall Vale prints the arch from red into
 * green. Set on the doublefeatureland entry only.
 */
export const DOUBLEFEATURELAND_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: DOUBLEFEATURE_HOLO_STAMP_RECT,
  assetPathTemplate: "/frames/doublefeaturelandholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "oval", oval: M15_HOLO_STAMP_OVAL, keepOut: DOUBLEFEATURE_HOLO_STAMP_KEEP_OUT },
};

/**
 * The OTJ Breaking News legendary crown (TODO 4.11 wave 2):
 * `breakingnewscrown/<key>.png`, Card Conjurer's Breaking News 'Legendary
 * Crown' — the coloured rule with its notched V across the page's top edge
 * that the run's legendary print carries (OTP #63 Mindslaver; #61 / #62
 * print the plain top) — at the pack's bounds, 1500 × 60 (rows 0–59; the
 * crown ends at row 55.2). Keys: w u b r g m, a (the artifact's: a
 * colourless ARTIFACT, `artifactKeyMap`), l (the land's: any other
 * colourless card, `keyMap`) and the ten pairs, the first colour's crown
 * left and the second's right across the frame's own ramp (a card drawn as
 * its pair master: resolveTwoColor). Set on the breakingnews entry only;
 * opt-in per card like every crown (FrameStyle.crown).
 */
export const BREAKING_NEWS_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (60 / 2100) * 100 },
  assetPathTemplate: "/frames/breakingnewscrown/{key}.png",
  // BREAKING_NEWS_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test
  // holds them together).
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
};
/** The Breaking News stamp's oval (scripts/lib/cc-frames.mjs
 *  BREAKING_NEWS_STAMP_OVAL_PX: 685–817 × 1921–1988 px) — the PRINTS'
 *  hologram, 132 × 67, where all 45 stamped OTP prints set it. */
export const BREAKING_NEWS_HOLO_STAMP_OVAL: Rect = { leftPct: (685 / 1500) * 100, topPct: (1921 / 2100) * 100, widthPct: (132 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the tab: its top (1908 px at the centre),
 *  over the tab's 640–860 px — the box ends above it (1895), so nothing
 *  moves today; declared for the fit. */
export const BREAKING_NEWS_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (640 / 1500) * 100, topPct: (1906 / 2100) * 100, widthPct: (220 / 1500) * 100, heightPct: (10 / 2100) * 100 };
/**
 * The OTJ Breaking News OVAL stamp notch (TODO 4.11 wave 2): the pack's one
 * 'Holo Stamp' — the charcoal strip raised in a tab into the page's foot
 * round the hologram — placed and downscaled with the card, a 338 × 91 box
 * at 581, 1905 px (BREAKING_NEWS_NOTCH_BOX in scripts/lib/cc-frames.mjs),
 * the pack's capture painted the strip's charcoal and the prints' oval cut
 * clear for our oval art. The rares and mythics of the run print it
 * (`security_stamp: oval`, 45 of 65), the uncommons don't: "auto" = a rare
 * or mythic, as on M15. Keys as the crown's (one piece under every key:
 * every master is the same strip under the tab). Set on the breakingnews
 * entry only.
 */
export const BREAKING_NEWS_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (581 / 1500) * 100, topPct: (1905 / 2100) * 100, widthPct: (338 / 1500) * 100, heightPct: (91 / 2100) * 100 },
  assetPathTemplate: "/frames/breakingnewsholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  keyMap: { c: "l" },
  artifactKeyMap: { c: "a" },
  stamp: { shape: "oval", oval: BREAKING_NEWS_HOLO_STAMP_OVAL, keepOut: BREAKING_NEWS_HOLO_STAMP_KEEP_OUT, ring: "strip" },
};
/**
 * The OTJ Breaking News masthead making room for the cost row (owner
 * decision on #624: FOLLOW PRINT; lib/cards/masthead.ts holds the rule and
 * what print does, scripts/lib/breaking-news-masthead.mjs the pieces —
 * a unit test holds this to that recipe). HD px of the 1500 × 2100 card:
 * the chevron's tip on 1184 (print's three pips start on 1185), the Y's arm
 * on 1062 + 16 px by the row's estimate (the drawn row is 1–4 px WIDER than
 * manaCostWidthPct, so 14–16 px drawn against print's 18; 1082 would move the
 * wordmark at five pips, where print #22 keeps it), the row's furthest slide (print's five pips end
 * on 1461; even px from the costRect's 1411), the box keeping its colour
 * tab (its right border then on 132–138, the tab ending on 126) and its
 * whole self (382 + 2 + 18).
 */
export const BREAKING_NEWS_MASTHEAD: MastheadSpec = {
  chevronClearPx: 1180,
  wordmarkClearPx: 1078,
  slideToPx: 1463,
  maxShiftPx: 244,
  boxClearPx: 402,
  rows: [40, 186],
  wordmark: { x0: 376, x1: 1140, fadeFromPx: 1082, assetPathTemplate: "/frames/breakingnewsmasthead/{key}.png" },
  paper: { x0: 52, x1: 1228, boxRightPx: 384, assetPathTemplate: "/frames/breakingnewsmasthead/paper/{key}.png" },
  keys: ["w", "u", "b", "r", "g", "m", "a", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};
/**
 * The collector line on the OTJ Breaking News showcase (TODO 4.11 wave 2):
 * M15's slot (the pen x — print's first ink on 99 px, the brush column, the
 * sizes, the © slot's right end — print's on 1395) on the run's own rows in
 * the charcoal strip, measured on all 63 single-bodied printings at 1500 ×
 * 2100 (each line's baseline: the last row holding ≥ 35 % of the line's
 * widest row of ink): line 1 on 1988 px, line 2 on 2027 — 1983.6 / 2022.5
 * on the pack's page (print's rows × 0.9978, as every slot of the frame);
 * M15's slot draws a line's foot 1.7 / 1.8 px above its baseline figure by the
 * same reading (our bakes), so the slot says 1985.3 / 2024.3.
 */
export const BREAKING_NEWS_COLLECTOR: CollectorSlot = {
  ...M15_COLLECTOR,
  line1BaselinePct: ((breakingNewsRow(1988) + 1.7) / 2100) * 100,
  line2BaselinePct: ((breakingNewsRow(2027) + 1.8) / 2100) * 100,
};

/**
 * The MUL Tarkir showcase's legendary crown (TODO 4.11):
 * `tarkirdragoncrown/<key>.png`, Card Conjurer's Tarkir 'Legend Crown' — the
 * row of dragon-wing spikes along the title bar's top that all six
 * printings carry (MUL #1, #60 and their twins: two legends) — 1:1 at the
 * pack's bounds (180 / 51, 1145 × 65 px), a 1500 × 120 band. Keys: the
 * masters' w u b r g m c (c the artifact crown, as the master) and the ten
 * pairs, the first colour's crown left and the second's right across the
 * pack's own two-colour ramp (41.7 → 61.3 %W) — MUL #60 Taigam's white-blue
 * crown, its centre bulb the two blended; `pairCrownOnGold`: the template
 * draws its two colours as halves (twoColorSplit), never a pair master.
 * Set on the tarkirdragon entry only; opt-in per card like every crown.
 */
export const TARKIRDRAGON_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (120 / 2100) * 100 },
  assetPathTemplate: "/frames/tarkirdragoncrown/{key}.png",
  // TARKIR_CROWN_BAND.keys in scripts/lib/cc-frames.mjs (a unit test holds
  // them together).
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  pairCrownOnGold: true,
};
/** The stamp's oval (scripts/lib/cc-frames.mjs TARKIR_STAMP_OVAL_PX: 683–817
 *  × 1924–1988 px) — the PRINTS' hologram, 134 × 64 (MUL #1 / #60 / #131 /
 *  #190; M15's is 134 × 67: the print agrees in width, not height), on the
 *  centre of the pack's own well — 6 px higher than the prints set it, as
 *  the whole box bottom is. */
export const TARKIRDRAGON_HOLO_STAMP_OVAL: Rect = { leftPct: (683 / 1500) * 100, topPct: (1924 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch: its rim's top (1888 px at the
 *  centre) down past the box's bottom outline (1926), over the piece's
 *  638–863 px. */
export const TARKIRDRAGON_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (638 / 1500) * 100, topPct: (1888 / 2100) * 100, widthPct: (225 / 1500) * 100, heightPct: (40 / 2100) * 100 };
/**
 * The MUL Tarkir showcase's OVAL stamp notch (TODO 4.11): the pack's one
 * 'Holo Stamp' — the box's bottom rim arched over a black well — 1:1 at its
 * bounds, a 227 × 110 box at 637, 1887 px (TARKIR_NOTCH_BOX in
 * scripts/lib/cc-frames.mjs: 1 px round the piece and 8 px past its foot),
 * its hologram oval cut clear for our oval art. Every printing is rare and
 * stamped (`security_stamp: oval`): "auto" = a rare or mythic, as on M15.
 * Keys: the masters' (one piece; the rim under it is the same on every
 * key). Set on the tarkirdragon entry only.
 */
export const TARKIRDRAGON_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (637 / 1500) * 100, topPct: (1887 / 2100) * 100, widthPct: (227 / 1500) * 100, heightPct: (110 / 2100) * 100 },
  assetPathTemplate: "/frames/tarkirdragonholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: TARKIRDRAGON_HOLO_STAMP_OVAL, keepOut: TARKIRDRAGON_HOLO_STAMP_KEEP_OUT },
};

/** The sourcebook's stamp oval (scripts/lib/cc-frames.mjs
 *  DND_STAMP_OVAL_PX: 683–817 × 1929–1993 px) — the PRINTS' hologram, 134 ×
 *  64 (the 49 stamped AFR / CLB prints), on the centre of the pack's own
 *  well. */
export const DNDSOURCEBOOK_HOLO_STAMP_OVAL: Rect = { leftPct: (683 / 1500) * 100, topPct: (1929 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch: its top (1917 px at the centre)
 *  down to the page's foot (1949), over the piece's 657–843 px. */
export const DNDSOURCEBOOK_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (657 / 1500) * 100, topPct: (1917 / 2100) * 100, widthPct: (186 / 1500) * 100, heightPct: (32 / 2100) * 100 };
/**
 * The sourcebook's OVAL stamp notch (TODO 4.11 wave 2): the pack's one 'Holo
 * Stamp' — the black border arched up into the page's foot round the oval —
 * 1:1 at its bounds, an 188 × 88 box at 656, 1916 px (DND_NOTCH_BOX in
 * scripts/lib/cc-frames.mjs: 1 px round the piece and 8 px past its foot),
 * its hologram oval cut clear for our oval art. The rares and mythics of the
 * run print it (`security_stamp: oval`, 49 of 127), the commons and
 * uncommons don't: "auto" = a rare or mythic, as on M15. Keys: the masters'
 * (one piece; every master is the same page). Set on the dndsourcebook
 * entry only.
 */
export const DNDSOURCEBOOK_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (656 / 1500) * 100, topPct: (1916 / 2100) * 100, widthPct: (188 / 1500) * 100, heightPct: (88 / 2100) * 100 },
  assetPathTemplate: "/frames/dndsourcebookholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: DNDSOURCEBOOK_HOLO_STAMP_OVAL, keepOut: DNDSOURCEBOOK_HOLO_STAMP_KEEP_OUT },
};

/** The Mystical Archive's stamp oval (scripts/lib/cc-frames.mjs
 *  MA_STAMP_OVAL_PX: 683–817 × 1932–1996 px) — the PRINTS' hologram, 134 ×
 *  64 on 750 / 1964 (the 45 stamped STA prints). */
export const MYSTICALARCHIVE_HOLO_STAMP_OVAL: Rect = { leftPct: (683 / 1500) * 100, topPct: (1932 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch: its top (1912 px at the centre)
 *  down to the master's text box foot (1944), over the arch's 656–848 px. */
export const MYSTICALARCHIVE_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (656 / 1500) * 100, topPct: (1912 / 2100) * 100, widthPct: (192 / 1500) * 100, heightPct: (32 / 2100) * 100 };
/**
 * The Mystical Archive's OVAL stamp notch (TODO 4.11 wave 2): PipGlyph's own
 * black arch (the pack draws no stamp; scripts/frame-inputs/mystical-archive-
 * stamp-arch.svg, measured on the prints), 1:1 in its 204 × 94 box at 650,
 * 1908 (MA_NOTCH_BOX in scripts/lib/cc-frames.mjs), the hologram oval cut
 * clear for our oval art. The rares and mythics of the run print it
 * (`security_stamp: oval`, 45 of 63), the uncommons don't: "auto" = a rare
 * or mythic, as on M15. One piece under every key, the ten pairs' too.
 * Set on the mysticalarchive entry only.
 */
export const MYSTICALARCHIVE_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (650 / 1500) * 100, topPct: (1908 / 2100) * 100, widthPct: (204 / 1500) * 100, heightPct: (94 / 2100) * 100 },
  assetPathTemplate: "/frames/mysticalarchiveholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", ...OLD_FRAME_PAIR_KEYS],
  stamp: { shape: "oval", oval: MYSTICALARCHIVE_HOLO_STAMP_OVAL, keepOut: MYSTICALARCHIVE_HOLO_STAMP_KEEP_OUT },
};

/** The Enchanting Tales oval (scripts/lib/cc-frames.mjs
 *  ETALES_STAMP_OVAL_PX: 688–815 × 1923–1987 px) — the PRINTS' hologram,
 *  127 × 64 (the 45 stamped WOT #1–63 prints). */
export const ENCHANTINGTALES_HOLO_STAMP_OVAL: Rect = { leftPct: (688 / 1500) * 100, topPct: (1923 / 2100) * 100, widthPct: (127 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch the piece raises into the box: its
 *  top (1898 px) down to the box's moved foot (1928), over the piece's
 *  666–837 px. */
export const ENCHANTINGTALES_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (666 / 1500) * 100, topPct: (1898 / 2100) * 100, widthPct: (171 / 1500) * 100, heightPct: (30 / 2100) * 100 };
/**
 * The Enchanting Tales OVAL stamp notch (TODO 4.11 wave 2): the pack's
 * 'Holo Stamp' per colour — the text box's bottom rim arched up over a well
 * in the footer's own tone round the oval — resampled once to its HD box
 * and placed on print (ETALES_NOTCH in scripts/lib/cc-frames.mjs: 173 × 101
 * at 665, 1897 — with the master's lower block, 2 px right of CC's), its
 * hologram oval cut clear for our oval art. The rares and mythics of the run
 * print it (`security_stamp: oval`, 45 of 63), the uncommons don't: "auto" =
 * a rare or mythic, as on M15. Keys: the masters' (c the white piece).
 */
export const ENCHANTINGTALES_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (665 / 1500) * 100, topPct: (1897 / 2100) * 100, widthPct: (173 / 1500) * 100, heightPct: (101 / 2100) * 100 },
  assetPathTemplate: "/frames/enchantingtalesholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: ENCHANTINGTALES_HOLO_STAMP_OVAL, keepOut: ENCHANTINGTALES_HOLO_STAMP_KEEP_OUT },
};
/** The stained glass's stamp oval (scripts/lib/cc-frames.mjs SG_NOTCH.oval:
 *  685–815 × 1928–1991 px) — print's hologram, 130 × 63, on the pack's own
 *  well (its centre 750, 1959.5: CC's 'Rare Stamp' centre). */
export const STAINEDGLASS_HOLO_STAMP_OVAL: Rect = { leftPct: (685 / 1500) * 100, topPct: (1928 / 2100) * 100, widthPct: (130 / 1500) * 100, heightPct: (63 / 2100) * 100 };
/** The rules box keeps out of the arch: its rim's top (1895 px at the
 *  centre, the Rules mask's apex) down to the box's straight foot (1922),
 *  over the arch's span 655–845 px. */
export const STAINEDGLASS_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (655 / 1500) * 100, topPct: (1893 / 2100) * 100, widthPct: (190 / 1500) * 100, heightPct: (30 / 2100) * 100 };
/** Every key the stained glass's masters and overlays publish: the six
 *  frames, `c` (the gold one) and the ten pairs. */
const STAINEDGLASS_KEYS = ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"] as const;
/**
 * The stained glass's holofoil stamp notch (TODO 4.11 wave 2): the pack's
 * masters arch the box's foot over a black well on every key, the run only
 * on a rare or mythic (`security_stamp: oval`, 45 of 109), so the importer
 * writes each master with the straight bar and splits the arch off as this
 * piece (`stainedglass/holostamp/<key>`, 220 × 230 px at 640, 1776, 1:1 at
 * HD; SG_NOTCH in scripts/lib/cc-frames.mjs), its oval cut clear for our
 * oval art. Keys: the masters' and the pairs' (a pair master's arch carries
 * its blended box). Opt-in per card like every stamp (FrameStyle.stamp:
 * "auto" = a rare or mythic, as the run prints it). Set only on the
 * `stainedglass` PROFILES entry.
 */
export const STAINEDGLASS_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (640 / 1500) * 100, topPct: (1776 / 2100) * 100, widthPct: (220 / 1500) * 100, heightPct: (230 / 2100) * 100 },
  assetPathTemplate: "/frames/stainedglass/holostamp/{key}.png",
  keys: STAINEDGLASS_KEYS,
  stamp: { shape: "oval", oval: STAINEDGLASS_HOLO_STAMP_OVAL, keepOut: STAINEDGLASS_HOLO_STAMP_KEEP_OUT },
};
/**
 * The stained glass's legendary crown (TODO 4.11 wave 2):
 * `stainedglasscrown/<key>.png`, the pack's 'Legend Crown' — the dome of
 * glass over the title bar and the panes either side, in the card's colour —
 * at its bounds 170 / 29 px, rows 0–119 of the card (scripts/lib/cc-frames.mjs
 * SG_CROWN_BAND). All 109 printings are legendary and print it. Keys: the
 * masters' and the ten pairs (the gold crown, its dome the pair's two
 * colours — DMU #310 Radha R|G). An ADDITION on this frame: opt-in per card
 * (FrameStyle.crown === true — new cards on, imports follow the printing).
 * Set only on the `stainedglass` PROFILES entry.
 */
export const STAINEDGLASS_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (120 / 2100) * 100 },
  assetPathTemplate: "/frames/stainedglasscrown/{key}.png",
  keys: STAINEDGLASS_KEYS,
};

/** The Tarkir draconic showcase's oval (TODO 4.11): the prints' hologram
 *  centred on 750.8 × 1955 px (TDM #292–326, every stamped printing within
 *  1 px), at M15's 134 × 67 size. */
export const TARKIRDRACONIC_HOLO_STAMP_OVAL: Rect = { leftPct: (684 / 1500) * 100, topPct: (1922 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the arch: its rim's top (1895 px at the
 *  centre) down to the box's bottom (1950), over the piece's 631–870 px. */
export const TARKIRDRACONIC_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (631 / 1500) * 100, topPct: (1895 / 2100) * 100, widthPct: (239 / 1500) * 100, heightPct: (55 / 2100) * 100 };
/**
 * The Tarkir draconic showcase's OVAL stamp notch (TODO 4.11): MSE's own
 * stamp as a stamped card draws it — the `card stamp border` (the border
 * black through stamp_border_mask.png: the well) under the `card stamp rim`
 * (stamp/<c>stamp.png: the serpent rim arched over the well) — upscaled
 * like the masters and cropped to its box, 239 × 65 px at 631, 1895
 * (scripts/build-showcase-frames.mjs `stampNotch`; git, beside the masters).
 * The prints arch it on every rare and mythic (`security_stamp: oval`) and
 * on nothing else: "auto" = a rare or mythic, as on M15. Keys: the masters'
 * (each colour's own rim). Set on the tarkirdraconic entry only.
 */
export const TARKIRDRACONIC_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (631 / 1500) * 100, topPct: (1895 / 2100) * 100, widthPct: (239 / 1500) * 100, heightPct: (65 / 2100) * 100 },
  assetPathTemplate: "/frames/tarkirdraconicholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: TARKIRDRACONIC_HOLO_STAMP_OVAL, keepOut: TARKIRDRACONIC_HOLO_STAMP_KEEP_OUT },
};

/**
 * The Bloomburrow woodland's legendary crown (TODO 4.11, layout v69):
 * MSE's `crown` layer (crown/<c>crown.png — the leaves that rise above the
 * title band on every legendary printing, #304, #314, #327–336), upscaled
 * like the masters and cropped to its box, a 1500 × 301 band at the card's
 * top (scripts/build-showcase-frames.mjs `crown`; git, beside the masters).
 * Keys: the masters' (no pairs: a two-colour card draws the gold master).
 * Opt-in per card like every crown; an import of a crowned printing names
 * it (CROWNED_SHOWCASE_SIGNATURES).
 */
export const BLOOMBURROW_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: (301 / 2100) * 100 },
  assetPathTemplate: "/frames/bloomburrowcrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
};
/** The woodland's oval: the prints' hologram centred on 750.5 × 1953.5 px
 *  (BLB #295–336, every printing within 1 px), at M15's 134 × 67. */
export const BLOOMBURROW_HOLO_STAMP_OVAL: Rect = { leftPct: (684 / 1500) * 100, topPct: (1920 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the arch: its top (1882 px) down to the
 *  box's bottom (1952), over the piece's 631–871 px. */
export const BLOOMBURROW_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (631 / 1500) * 100, topPct: (1882 / 2100) * 100, widthPct: (240 / 1500) * 100, heightPct: (70 / 2100) * 100 };
/**
 * The woodland's OVAL stamp notch (TODO 4.11, layout v69): MSE's own stamp
 * — the `card stamp colored border` (the footer's colour through
 * border_stamp_mask.png: the well) under the `card stamp rim`
 * (stamp/<c>stamp.png: the box's rim arched over it) — cut to its box, 240
 * × 82 px at 631, 1882. Every printing is rare or mythic and stamped:
 * "auto" = a rare or mythic, as on M15.
 */
export const BLOOMBURROW_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (631 / 1500) * 100, topPct: (1882 / 2100) * 100, widthPct: (240 / 1500) * 100, heightPct: (82 / 2100) * 100 },
  assetPathTemplate: "/frames/bloomburrowholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: BLOOMBURROW_HOLO_STAMP_OVAL, keepOut: BLOOMBURROW_HOLO_STAMP_KEEP_OUT },
};

/** The anime's crown (TODO 4.11, layout v70): MSE's `crown.png` — the small
 *  flourish above the name box on all 12 creature prints (the 13th, #353
 *  Ral, is a walker) — in
 *  the strokes' flat tone, cropped to its box (646, 16, 209 × 64). */
export const BLOOMANIME_CROWN: FrameOverlaySlot = {
  anatomy: "crown",
  rect: { leftPct: (646 / 1500) * 100, topPct: (16 / 2100) * 100, widthPct: (209 / 1500) * 100, heightPct: (64 / 2100) * 100 },
  assetPathTemplate: "/frames/bloomanimecrown/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
};
/** The anime's oval: the prints' hologram, at M15's 134 × 67. */
export const BLOOMANIME_HOLO_STAMP_OVAL: Rect = { leftPct: (684 / 1500) * 100, topPct: (1920 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (67 / 2100) * 100 };
/** The rules box keeps out of the arch over the oval. */
export const BLOOMANIME_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (631 / 1500) * 100, topPct: (1882 / 2100) * 100, widthPct: (240 / 1500) * 100, heightPct: (70 / 2100) * 100 };
/** The anime's stamp notch: MSE's own (the footer's tone through
 *  border_stamp_mask.png under stamp.png's rim, in the strokes' tone), cut
 *  to its box (494, 1882, 540 × 58, the copper rim on its arch). */
export const BLOOMANIME_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: (494 / 1500) * 100, topPct: (1882 / 2100) * 100, widthPct: (540 / 1500) * 100, heightPct: (58 / 2100) * 100 },
  assetPathTemplate: "/frames/bloomanimeholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: BLOOMANIME_HOLO_STAMP_OVAL, keepOut: BLOOMANIME_HOLO_STAMP_KEEP_OUT },
};

/** The New Capenna Art Deco showcase's oval (TODO 4.11 wave 2): the prints'
 *  hologram — its lit pixels 685–815 × 1925–1988 on the 50 stamped plain
 *  and gilded prints — 134 × 64 at 683, 1924, centred under the arch. */
export const SNCARTDECO_HOLO_STAMP_OVAL: Rect = { leftPct: (683 / 1500) * 100, topPct: (1924 / 2100) * 100, widthPct: (134 / 1500) * 100, heightPct: (64 / 2100) * 100 };
/** The rules box keeps out of the arch: 2 px above its lifted outline
 *  (1898.7 at the centre) down to the gold rim's foot (1950), over the
 *  piece's 656–844 px. */
export const SNCARTDECO_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (656 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (188 / 1500) * 100, heightPct: (54 / 2100) * 100 };
/**
 * The New Capenna Art Deco showcase's OVAL stamp notch (TODO 4.11 wave 2):
 * Card Conjurer's pack has no stamp piece, so ours is PipGlyph's own
 * derivation (scripts/build-borderless-stamp.mjs, the arch in
 * scripts/lib/borderless-stamp.mjs SNC_DECO_ARCH): the master's own black
 * outline, gold rim and black border LIFTED along the printed arch (35.3 px
 * at the centre, rising from x 664 to x 836; the 25 stamped plain prints),
 * the box above keeping its own pixels. 188 × 54 px at 656, 1896, 1:1 at HD.
 * The run's rares and mythics print it (`security_stamp: oval`), its commons
 * and uncommons run the rim straight: "auto" = a rare or mythic, as on M15.
 * Keys: the masters' (one piece; the crowned twins hold the same pixels
 * there). Set on the sncartdeco entry only; opt-in per card.
 */
export const SNCARTDECO_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // SNC_DECO_NOTCH_BOX in scripts/lib/borderless-stamp.mjs (a unit test
  // holds them together).
  rect: { leftPct: (656 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (188 / 1500) * 100, heightPct: (54 / 2100) * 100 },
  assetPathTemplate: "/frames/sncartdecoholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: SNCARTDECO_HOLO_STAMP_OVAL, keepOut: SNCARTDECO_HOLO_STAMP_KEEP_OUT },
};

/**
 * The holofoil stamp's notch on the BORDERLESS frames (TODO 4.9d, owner
 * Round 66, 2026-10-14): every stamped borderless print arches the text
 * box's bottom pinline over the oval, and Card Conjurer's borderless pack has
 * no piece for it. Ours is PipGlyph's own derivation
 * (scripts/build-borderless-stamp.mjs, the arch in
 * scripts/lib/borderless-stamp.mjs): each piece is its master's own pinline
 * LIFTED along the printed arch (32.6 px at the centre, rising from x 666 to
 * x 834; fourteen prints measured 2026-10-15) — the layer that, over the
 * master, shows the bevel, the rim and the black under them moved up, while
 * the translucent box above keeps its own pixels — so both feet are the bar
 * itself and a pair's ramp, a land's tinted bevel and the station's light
 * rim come with their masters. 180 × 52 px at 660, 1896, 1:1 at HD. The
 * oval is M15's (the physical prints put it where the bordered frame's
 * sits), our own art over the black. Keys: the colour's bar (w u b r g, m
 * gold, c the see-through colourless frame), a (the colourless ARTIFACT's
 * silver — the artifact dress's keyMap) and the ten pairs (one piece serves
 * the split and hybrid dresses, the artifact pairs and every crowned twin:
 * the same pixels where the piece reads, checked by the build). Opt-in per
 * card (FrameStyle.stamp): declaring it changes no stored card.
 * Set only on the m15borderless and m15borderlessartifact PROFILES entries.
 */
export const M15BORDERLESS_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // BORDERLESS_NOTCH_BOX in scripts/lib/borderless-stamp.mjs (a unit test
  // holds them together).
  rect: { leftPct: (660 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (52 / 2100) * 100 },
  assetPathTemplate: "/frames/m15borderlessholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "a", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  // The keep-out FOLLOWS THE ARCH (owner Round 70): 4 px columns from 2 px
  // above the lifted bevel (borderlessArchKeepOut); `keepOut` is their
  // bounds. A triangle draws nothing here (no notch cut for it yet).
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: M15BORDERLESS_HOLO_STAMP_KEEP_OUT,
    keepOutShape: M15BORDERLESS_HOLO_STAMP_KEEP_OUT_SHAPE,
    ownShapeOnly: true,
  },
};

/** …the borderless LIGHT box's (TODO 4.37): the same arch lifted from its
 *  own masters — the light box's bevel and the colour's pinline, the black
 *  under them (m15borderlesslightholostamp/<key>; scripts/lib/
 *  borderless-stamp.mjs BORDERLESS_STAMP_FOLDERS), the oval M15's. */
export const M15BORDERLESSLIGHT_HOLO_STAMP: FrameOverlaySlot = {
  ...M15BORDERLESS_HOLO_STAMP,
  assetPathTemplate: "/frames/m15borderlesslightholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
};

/** …the borderless LAND's (TODO 4.9d): the same arch over its own masters
 *  — the land prints its colour on the text box and the bevel, and its
 *  pairs split the box and the pinline across their ramp, so every key is
 *  its own piece (m15borderlessland/<key>). */
export const M15BORDERLESSLAND_HOLO_STAMP: FrameOverlaySlot = {
  ...M15BORDERLESS_HOLO_STAMP,
  assetPathTemplate: "/frames/m15borderlesslandholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/** …and the borderless TEXTLESS frame's (TODO 4.37): the same arch over its
 *  bottom bar, which has no rim — the black bar lifted into the dome every
 *  stamped borderless textless print raises round the oval (TRK #1701–1706,
 *  MSH #385, SPM #242: the bar's top edge 32 px higher at the centre, as the
 *  borderless frames' rim). Every key's master holds the same black bar
 *  under clear art there, so ONE piece serves them all (`c`, the build's
 *  check: m15borderlesstextless/<w u b r g m> within its tolerance where the
 *  piece reads). */
export const M15BORDERLESSTEXTLESS_HOLO_STAMP: FrameOverlaySlot = {
  ...M15BORDERLESS_HOLO_STAMP,
  assetPathTemplate: "/frames/m15borderlesstextlessholostamp/{key}.png",
  keys: ["c"],
  keyMap: { w: "c", u: "c", b: "c", r: "c", g: "c", m: "c" },
};

/** …and the SOURCE-MATERIAL frame's (TODO 4.36): its black bottom bar
 *  lifted into the dome every stamped print raises round the oval (46 px
 *  at the centre, lib/cards/holo-stamp.ts SOURCE_MATERIAL_DOME_LIFT_PX) —
 *  PipGlyph's own piece (scripts/build-source-material-frames.mjs: the
 *  dome as data, black over clear), ONE for every key (the masters are one
 *  bar). Its oval is print's (SOURCE_MATERIAL_HOLO_STAMP_OVAL); the
 *  keep-out follows the dome. The frame's FIRST stamp slot: "auto" is its
 *  rule (a rare or mythic, as MAR / TLE / PZA print); a triangle is the
 *  second slot's (SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP, TODO 4.36a). Opt-in
 *  per card: declaring it changes no stored card. */
export const SOURCE_MATERIAL_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // SOURCE_MATERIAL_NOTCH_BOX in scripts/lib/source-material.mjs (a unit
  // test holds them together).
  rect: { leftPct: (660 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (56 / 2100) * 100 },
  assetPathTemplate: "/frames/sourcematerialholostamp/{key}.png",
  keys: ["c"],
  keyMap: { w: "c", u: "c", b: "c", r: "c", g: "c", m: "c" },
  stamp: {
    shape: "oval",
    oval: SOURCE_MATERIAL_HOLO_STAMP_OVAL,
    keepOut: SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT,
    keepOutShape: SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE,
    ownShapeOnly: true,
  },
};

/** …and its SECOND stamp, FCA's TRIANGLE (TODO 4.36a, owner approval
 *  2026-12-21): Final Fantasy Through the Ages (FCA #1–64) stamps the
 *  Universes Beyond triangle on EVERY rarity — matte grey on an uncommon
 *  (FCA #4), the hologram on a rare or mythic, as on the Universes Beyond
 *  frames (holoStampToneOf) — in a notch of its own: the black bar raised
 *  into a round-cornered trapezoid round it (lib/cards/holo-stamp.ts
 *  SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX; PipGlyph's own piece,
 *  scripts/build-source-material-frames.mjs, ONE for every key). Its face
 *  is the Universes Beyond prints' (m15ub's art at m15ub's box); its
 *  keep-out follows the trapezoid. `namedOnly`: drawn only on a card whose
 *  value says "triangle" (an FCA import, the Triangle chip) — "auto" stays
 *  the first slot's oval. An ADDITION: declaring it changes no stored card
 *  (a stored "triangle" drew nothing here). */
export const SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX in scripts/lib/source-material.mjs
  // (a unit test holds them together).
  rect: { leftPct: (664 / 1500) * 100, topPct: (1900 / 2100) * 100, widthPct: (172 / 1500) * 100, heightPct: (52 / 2100) * 100 },
  assetPathTemplate: "/frames/sourcematerialtriangleholostamp/{key}.png",
  keys: ["c"],
  keyMap: { w: "c", u: "c", b: "c", r: "c", g: "c", m: "c" },
  stamp: {
    shape: "triangle",
    oval: M15UB_HOLO_STAMP_BOX,
    keepOut: SOURCE_MATERIAL_TRIANGLE_KEEP_OUT,
    keepOutShape: SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE,
    ownShapeOnly: true,
    namedOnly: true,
  },
};

/** …and the borderless STATION's (TODO 4.9d; EOC #1 / #2 print it): the
 *  arch over the station box — the light rim lifted, the box's paper left
 *  as it is (m15borderlessstation/<key>, its crowned twins the same pixels
 *  there). Its master has no bevel (the station box replaced it), so the
 *  arch's top is the rim's, 1904.4 px at the centre: M15's keep-out (from
 *  1905), the one the station layout's stamped last band is built round —
 *  the dress lays out every text exactly as m15station. */
export const M15BORDERLESSSTATION_HOLO_STAMP: FrameOverlaySlot = {
  ...M15BORDERLESS_HOLO_STAMP,
  assetPathTemplate: "/frames/m15borderlessstationholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: { shape: "oval", oval: M15_HOLO_STAMP_OVAL, keepOut: M15_HOLO_STAMP_KEEP_OUT, ownShapeOnly: true },
};

/**
 * …and the BORDERLESS WALKERS' (TODO 4.9d, owner Round 70, 2026-10-16:
 * "Build them next"): every stamped borderless walker print arches the
 * ability window's bottom outline and rim over the oval — 24.3 px at the
 * centre, from x 666 to x 834 (thirteen prints, 2026-10-16), the spells'
 * span 8 px lower. Ours is the same lift recipe over the walker masters
 * (scripts/build-borderless-stamp.mjs, WALKER_ARCH in
 * scripts/lib/borderless-stamp.mjs): the 4-row outline, the colour's rim
 * and the black under them moved up, the see-through window above left
 * clear. 180 × 42 px at 660, 1896, 1:1 at HD; one piece per colour key,
 * the tall twin's master the same pixels there (checked by the build). The
 * oval is M15's — the physical prints put it at the bordered frame's place
 * (≈ 1931–1996), not the 7 px higher one m15pw takes from Card Conjurer's
 * walker piece. The keep-out follows the arch (borderlessWalkerArchKeepOut)
 * for the plain box AND the ability rows (layoutLoyaltyRows `stamp`: the
 * last row's text keeps above it). Drawn ABOVE the rows (`aboveRows`): the
 * rows' translucent stripes cover the see-through window, and print ends
 * the window at the arch. A triangle draws nothing here (no notch cut for
 * it), as on the other borderless frames. Opt-in per card: declaring it
 * changes no stored card.
 */
/**
 * The holofoil stamp's notch on the MH2 sketch walker (TODO 4.67 follow-up):
 * MH2 #363 / #367 / #368 are stamped mythics whose ability box's foot
 * arches over the oval as the borderless walkers' does. Ours is PipGlyph's
 * own derivation (scripts/build-borderless-stamp.mjs, the folder
 * MH2_SKETCH_WALKER_STAMP_FOLDERS in scripts/lib/borderless-stamp.mjs): each
 * master's own outline and rim LIFTED along the walkers' measured arch, in
 * the borderless walkers' box — the sketch walker's foot is their structure
 * (the outline at 1922). Keys: the seven and the ten pairs (a pair's foot
 * is its own colours). The keep-out is the borderless walkers' (the same
 * outline and rules box). Opt-in per card like every stamp.
 */
export const MH2SKETCHPW_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // WALKER_NOTCH_BOX in scripts/lib/borderless-stamp.mjs (MH2_SKETCH_WALKER_ARCH = WALKER_ARCH).
  rect: { leftPct: (660 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (42 / 2100) * 100 },
  assetPathTemplate: "/frames/mh2sketchpwholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT,
    keepOutShape: M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT_SHAPE,
    ownShapeOnly: true,
    aboveRows: true,
  },
};

export const M15BORDERLESSPW_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  // WALKER_NOTCH_BOX in scripts/lib/borderless-stamp.mjs (a unit test holds
  // them together).
  rect: { leftPct: (660 / 1500) * 100, topPct: (1896 / 2100) * 100, widthPct: (180 / 1500) * 100, heightPct: (42 / 2100) * 100 },
  assetPathTemplate: "/frames/m15borderlesspwholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  stamp: {
    shape: "oval",
    oval: M15_HOLO_STAMP_OVAL,
    keepOut: M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT,
    keepOutShape: M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT_SHAPE,
    ownShapeOnly: true,
    aboveRows: true,
  },
};

/** The planeswalker's notch (TODO 4.9c): CC's `planeswalker/holo` piece —
 *  a flat rim with a black line above it, no bevel, as the walker's box
 *  prints — 182 × 107 px at 43.94 / 90.15 / 12.14 × 5.1 % (659–841 ×
 *  1893–2000), the same recipe over the walker masters' bars (CC's own
 *  walker rims match them exactly; the colourless walker's grey, which CC
 *  has no piece for, is sampled like the rest). The oval sits 7 px higher
 *  than M15's, where CC's piece holds its hologram. The keep-out is read by
 *  the plain box only; the ability rows keep their shield rule (4.9d). */
export const M15PW_HOLO_STAMP: FrameOverlaySlot = {
  anatomy: "holoStamp",
  rect: { leftPct: 43.94, topPct: 90.15, widthPct: 12.14, heightPct: 5.1 },
  assetPathTemplate: "/frames/m15pwholostamp/{key}.png",
  // HOLO_STAMP_NOTCHES.m15pwholostamp.keys in scripts/lib/cc-frames.mjs: the
  // colour keys and (the walker pairs, 2026-12-09) the ten pairs in printed
  // order — a card drawn as its pair master (either dress) takes the pair's
  // notch, its rim tinted per column across the walker's split.
  keys: ["w", "u", "b", "r", "g", "m", "c", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
  stamp: { shape: "oval", oval: M15PW_HOLO_STAMP_OVAL, keepOut: M15PW_HOLO_STAMP_KEEP_OUT },
};

/** The tall planeswalker's notch (TODO 4.7's tall walker): M15PW_HOLO_STAMP
 *  through its own pieces, the same recipe over the tall masters' bars —
 *  m15pw's bytes on w u b r g m (the pack's bar is m15pw's there), the
 *  colourless walker's cooler silver on c. */
export const M15PWTALL_HOLO_STAMP: FrameOverlaySlot = {
  ...M15PW_HOLO_STAMP,
  assetPathTemplate: "/frames/m15pwtallholostamp/{key}.png",
  // The colour keys alone: the tall box draws no pair masters yet (its
  // pairs are a later step), so no pair notch is published.
  keys: ["w", "u", "b", "r", "g", "m", "c"],
};

/** The extended-art planeswalker's notch (TODO 4.5b b2): M15PW_HOLO_STAMP
 *  through its own pieces, the same recipe over the extended masters' bars
 *  (PUMA #U2 and #U10 print the walker's oval in its notch). The colour
 *  keys alone: the frame draws no pair masters (none printed). */
export const EXTENDEDARTPW_HOLO_STAMP: FrameOverlaySlot = {
  ...M15PW_HOLO_STAMP,
  assetPathTemplate: "/frames/extendedartpwholostamp/{key}.png",
  keys: ["w", "u", "b", "r", "g", "m", "c"],
};

/** The planeswalker's collector slot: M15's, with the © slot ALWAYS on line
 *  2. Every walker master draws the loyalty shield's outline itself (x
 *  1202–1427, y 1847–1984 px on all seven colour keys), so a walker saved
 *  without a loyalty value — which draws no plate — would put the brand mark
 *  (or a clean download's footer text) across that outline on line 1 (its
 *  ink spans y ≈ 1967–2003); the editor's preview, which shows the empty
 *  shield, already puts it on line 2 (DOM #1 prints its © line there). */
export const M15PW_COLLECTOR: CollectorSlot = { ...M15_COLLECTOR, markLine: 2 };

// ---------------------------------------------------------------------------
// The transform bodies (TODO 5.1a; design 2026-10-02, design-next/5/final.md
// §2.2, frames.md §3 / §4.3): Card Conjurer's 'Transform (Front)',
// 'Transform (Back)' (2016–22, the icon well EMPTY at the left) and
// 'Transform (Back) (New)' (the ▼ baked at the right, every transform
// printed since 2022-11) packs — the M15 skeleton (the bands within 1–4 px
// of the prints: MID #169, INR #60, ZNR #12), so each body is the registry's
// m15 entry (the CC cost lift, type baseline and art slot; the family sizes,
// `fit: "measured"`; M15's rules ladder, footer, plate box and collector
// slot) with these deltas, measured on the scans at 1500 × 2100:
//   • the name on a face with the icon at the LEFT starts at 16.7 %W (prints
//     249–252 px on SOI #203, MID #169, INR #60 / #193, XLN #22; CC's pack
//     says 0.16 = 240, the design's D5), right edge M15's 92.2; a face with
//     the ▼ at the right keeps M15's 8.5 % start (prints 131–134) and ends
//     at 82.0 (the well's circle starts at 84.7 %W: 1271 px);
//   • the icon rider (DFC_ICON_RIDER): CC's icon bounds 5.94 / 5.05 /
//     7.34 × 5.24 % (89 / 106, 110 × 110 px) inside the master's well, the
//     glyph white on its black disc, keyed by the family's glyph for the
//     face's role (lib/cards/dfc.ts) — the front's glyph overdraws the
//     master's own ▲; the 2016–22 back's fills its empty well; the ▼ back
//     carries no rider (the ▼ is in its master);
//   • the front's reverse P/T (DFC_REVERSE_PT): CC's 'Reverse PT' box
//     8.6 / 84.2 / 83.8 × 3.62 %, 61 px (0.0407 W → 43 px caps, the prints'
//     43), end-aligned so the digits end at 1386 px (the prints' 1389–1392),
//     in #777 (the prints' neutral grey, luma 107–125; CC's #666 reads
//     darker), no plate — the grey pentagonal tab is the master's;
//   • a back: no cost; WHITE name, type and P/T ink (247–254 on every print),
//     dark rules ink on the greyed box; the pack's dark plates
//     (`m15dfcback/pt/<k>.png`, 285 × 156 at M15's plate box, the digits'
//     room re-measured on them: the lit face from 79.3 to 93.0 %W); the
//     colour-indicator dot on every coloured back (`indicator: "coloured"`,
//     lib/cards/color-indicator.ts: Ø 3.5 %W at 9.3 / 59.0 %, the type line
//     from 13.4 %W while it draws — INR #60's type ink starts at 200–204 px);
//   • the land pair (one master under every key, verified on `c`): no cost,
//     the front keeps its tab (INR #287 prints Ormendahl's 9/7), the back
//     prints no P/T and no indicator and — the one FIN / TLA print, FIN #31
//     Cooking Campsite: light tan bars toned onto it, the name and type in
//     DARK ink — dark band ink.
// Additions (the owner rule): no stored card sits on them, no bump. Set on
// the PROFILES entries only (`dfc` declares the body). The crown and the
// pair masters came with TODO 5.1d (DFC_CROWN_LEFT / DFC_CROWN_RIGHT on the
// PROFILES entries, `twoColorMasters: ["split"]` on the spell faces — the
// prints split a two-colour BACK's rings and box over its gold bars too,
// MOM #43 / MID #218 / MID #246; the land pair draws neither: no printed
// legendary land back on this frame, no two-colour land face in print); no
// holoStamp on a DFC body, ever.
// ---------------------------------------------------------------------------

/** The name band's start on a face whose icon well is at the LEFT (design
 *  D5: the prints' ink starts at 249–252 px, 16.6–16.8 %W, where CC's pack
 *  sets its box at 0.16 = 240). The BAND starts 4 px before the ink: Beleren
 *  Bold's first capital carries ~4 px of side bearing at the family's 80 px
 *  (a bake with the band at 16.7 put the ink at 255), so the band at
 *  246.75 px lands the ink at 250–251 — measured on real bakes at HD and 750
 *  (tests/unit/render/dfc-bodies-bake.test.tsx). */
export const DFC_ICON_FACE_TITLE_LEFT_PCT = 16.45;
/** The name band's right edge on a face whose ▼ well is at the RIGHT, %W
 *  (the well's circle starts at 84.7 %W). */
export const DFC_RIGHT_WELL_TITLE_RIGHT_PCT = 82.0;

/** The icon rider's slot: CC's icon bounds (packM15TransformTypes.js
 *  0.0594 / 0.0505 / 0.0734 × 0.0524), the 12 glyph keys the importer
 *  publishes (scripts/lib/cc-frames.mjs DFC_ICON_FILES; a unit test holds
 *  them together). Keyed by the glyph, never the colour. */
export const DFC_ICON_RIDER: FrameOverlaySlot = {
  anatomy: "dfcIcon",
  rect: { leftPct: 5.94, topPct: 5.05, widthPct: 7.34, heightPct: 5.24 },
  assetPathTemplate: "/frames/dfcicon/{key}.png",
  keys: [
    "default", "downarrow", "sun", "moon", "fullmoon", "emrakul", "compass", "land", "spark", "planeswalker", "fanclosed", "fanopen",
    // The spark family's glyphs re-cut onto print (TODO 5.13b, owner Q7):
    // the spark on a disc toned per colour key, the planeswalker glyph at
    // print's size (lib/cards/dfc-icons.ts DFC_ICON_PRINT_KEYS).
    ...DFC_ICON_PRINT_KEYS,
  ],
  glyphKeys: DFC_ICON_PRINT_GLYPH_KEYS,
  glyphColorKeyMap: { c: "a" },
};

/** The front's reverse P/T: CC's 'Reverse PT' text box (8.6 / 84.2 / 83.8 ×
 *  3.62 %), 61 px at HD — its right edge run 7 px past CC's 1386 to 1393
 *  (92.87 %W), where the builder read the prints' digits ending (1389–1392
 *  on MID #169, INR #60 / #193, SOI #203, MOM #43; a bake with CC's edge
 *  ended at 1384), the tab's paper running on to 1438–1441. End-aligned;
 *  measured on real bakes (tests/unit/render/dfc-bodies-bake.test.tsx).
 *  OPEN (the #460 skeptic, 2026-10-02): measured inside the caps' rows
 *  only (1788–1822, clear of the tab's shaded notch, which the 1389–1392
 *  reading took in), the prints' digits end at 1378–1390 (median 1382 on
 *  13 scans: INR #60 1382, MID #169 1384, INR #287 1380, SOI #203 1384,
 *  LCI #60 1380, MOM #43 1390 …) and ours at 1387–1389 — 3 to 8 px right
 *  of the same digits; CC's own edge (92.4 %W) would land them at ≈ 1384.
 *  A 0.4 %W owner call beside the dot's nudge, left as built. */
export const DFC_REVERSE_PT: StatSlot = {
  rect: { topPct: 84.2, leftPct: 8.6, widthPct: 92.87 - 8.6, heightPct: 3.62 },
  sizePct: 61 / 1500,
  colorHex: "#777777",
  weight: 700,
  align: "end",
};

/** The battle reverse P/T's rect, HD px of the 2100 × 1500 card: its top
 *  row and its right end (BATTLE_REVERSE_PT). */
const BATTLE_REVERSE_PT_TOP_PX = 1214.5;
const BATTLE_REVERSE_PT_RIGHT_PX = 1953.5;
/** The battle front's grey reverse P/T (TODO 5.5): the BACK face's P/T in
 *  the tab the master paints at the text box's right end, just above the
 *  shield — the transform front's ink (DFC_REVERSE_PT: 61 px, #777, no
 *  plate, end-aligned), measured on seventeen MOM battle fronts with a
 *  creature back (Scryfall's PNGs turned and scaled to 2100 × 1500): the
 *  digits' ink ends at 1940–1943 px (median 1941.5) and runs 1223–1269 px
 *  down (the slash's top to the baseline), a 46–47 px block as on the
 *  transform prints (1784–1830), in the same neutral grey (ink core luma
 *  50–55 on both). Card Conjurer's 'Reverse PT' box is 12.24 / 81.27 % ×
 *  79.38 × 2.86 %; ours keeps its left and sets its right end and rows on
 *  the prints. Drawn only while the back prints a P/T — the tab prints
 *  empty otherwise (MOM #64 Invasion of Vryn's artifact back), and a
 *  battle with no back of its own draws nothing (lib/cards/faces.ts). */
export const BATTLE_REVERSE_PT: StatSlot = {
  ...DFC_REVERSE_PT,
  rect: { topPct: BATTLE_REVERSE_PT_TOP_PX / 15, leftPct: 12.24, widthPct: BATTLE_REVERSE_PT_RIGHT_PX / 21 - 12.24, heightPct: 64 / 15 },
  sizePct: 61 / 2100,
};

const DFC_BACK_INK = "#ffffff";
/** M15's plate box and the dark plates' lit face on the digits' rows
 *  (measured on the pack's pt<K>.png: from 55 to 262 of 285 px, drawn at
 *  the box 75.73 → 94.53 %W). */
const DFC_BACK_PT: StatSlot = {
  ...M15.pt!,
  plateAssetPathTemplate: "/frames/m15dfcback/pt/{color}.png",
  inkSpanPct: { leftPct: 79.3, rightPct: 93.0 },
  colorHex: DFC_BACK_INK,
};

/** The transform masters' art window (layout v35's rule, lib/frames/
 *  art-window.ts): CC's 'Transform' packs cut their window at 115–1385 ×
 *  237–1166 px on every colour of every face — ONE px wider than the plain
 *  M15 masters' 116–1384 × 238–1165 on every side — so CC_M15_ART_SLOT
 *  (115.05 / 236.25) misses the 0.05 % the check asks by 0.8 / 0.3 px.
 *  This slot: 114 / 235.2 to 1386.45 / 1167.18 — overscan 1 / 1.45 / 1.8 /
 *  1.18 px (left, right, top, bottom); the wells and the tab are in the
 *  frame's opaque outline, outside it. */
const DFC_ART_SLOT: Rect = { topPct: 11.2, leftPct: 7.6, widthPct: 84.83, heightPct: 44.38 };

/** The CC-framed M15 skeleton every transform body starts from: the
 *  registry's m15 geometry (cost lift, type baseline), its own art window,
 *  no crown, no pairs, no see-through colourless (the `c` stand-in is the
 *  opaque artifact master). */
const DFC_SKELETON: FrameProfile = {
  ...M15,
  ...CC_M15_COST,
  artSlot: DFC_ART_SLOT,
  type: { ...M15.type, dy: CC_M15_TYPE_DY },
  artifactMasterKeys: { c: "a" },
};

const M15DFCFRONT: FrameProfile = {
  ...DFC_SKELETON,
  label: "Transform front",
  dfc: { layout: "transform", role: "front", well: "left" },
  title: { ...M15.title, rect: { ...M15.title.rect, leftPct: DFC_ICON_FACE_TITLE_LEFT_PCT, widthPct: 92.2 - DFC_ICON_FACE_TITLE_LEFT_PCT } },
  overlays: [DFC_ICON_RIDER],
  reversePt: DFC_REVERSE_PT,
};

const M15DFCBACK: FrameProfile = {
  ...DFC_SKELETON,
  label: "Transform back (2022–)",
  dfc: { layout: "transform", role: "back", well: "right" },
  hideCost: true,
  title: {
    ...M15.title,
    rect: { ...M15.title.rect, widthPct: DFC_RIGHT_WELL_TITLE_RIGHT_PCT - M15.title.rect.leftPct },
    colorHex: DFC_BACK_INK,
  },
  type: { ...DFC_SKELETON.type, colorHex: DFC_BACK_INK },
  pt: DFC_BACK_PT,
  indicator: "coloured",
};

const M15DFCBACKLEFT: FrameProfile = {
  ...M15DFCBACK,
  label: "Transform back (2016–2022)",
  dfc: { layout: "transform", role: "back", well: "left" },
  title: { ...M15DFCBACK.title, rect: M15DFCFRONT.title.rect },
  overlays: [DFC_ICON_RIDER],
};

const M15DFCLANDFRONT: FrameProfile = {
  ...M15DFCFRONT,
  label: "Transform land front",
  dfc: { layout: "transform", role: "front", well: "left", land: true },
  hideCost: true,
  // One master under every key: no artifact dress.
  artifactMasterKeys: undefined,
};

/** The land back: the skeleton without M15's P/T slot (a land back prints
 *  none — and no indicator), the ▼ back's name band in M15's DARK ink. */
const { pt: _landBackPt, ...DFC_LAND_BACK_SKELETON } = DFC_SKELETON;
void _landBackPt;
const M15DFCLANDBACK: FrameProfile = {
  ...DFC_LAND_BACK_SKELETON,
  label: "Transform land back",
  dfc: { layout: "transform", role: "back", well: "right", land: true },
  hideCost: true,
  artifactMasterKeys: undefined,
  title: { ...M15.title, rect: M15DFCBACK.title.rect },
};

// ---------------------------------------------------------------------------
// The transform PLANESWALKER bodies (TODO 5.13b; research 2026-12-05,
// design-backup/dfc-walkers; the owner's answers Q1–Q11 as recommended,
// 2026-12-06). A walker face of a transform card: the m15pw frame — its
// slots, rows, stripes, shield, plates and type band whole (M15PW) — with
// the double-faced pieces in PipGlyph's own masters (scripts/build-dfc-
// walker-frames.mjs; Card Conjurer's walker 'Transform (Front)' well, rim
// notch and title mask), measured on the scans at 1500 × 2100:
//   • the FRONT (`m15pwdfcfront`; INR #197 / V17 #9 Garruk, ECL #61 Oko): the
//     icon well at the title bar's left end and the rim notch on the box's
//     right edge — EMPTY on every print (no reverse loyalty), the box's wash
//     run into its point and the art slot past it; the name from
//     the icon face's inset (print's ink 246–254, median 249: the 5.1a
//     band's 16.45 %W); the icon rider DFC_WALKER_ICON_RIDER; the cost, the
//     holofoil stamp's notch and M15PW's collector line;
//   • the BACKS — no cost (a transform back prints none), the colour
//     indicator (the 5.1a module as it is: owner Q8 — print centres it 3–9
//     px right of ours on these backs, and the 2015–21 backs set the type
//     ink 10 px left of the 2022+ ones'; kept), the collector line, no
//     stamp (a back's, as on every double-faced body):
//       `m15pwdfcbackspark` the spark family's (ORI ×5): the LIGHT bars of
//         the colour's walker (owner Q2) with DARK ink, the planeswalker
//         glyph in the left well;
//       `m15pwdfcbackleft` every other left family's (SOI / MID Arlinn, V17
//         Garruk's moon): DARK bars with WHITE name and type ink;
//       `m15pwdfcback` the ▼ family's (MH3, INR, MOM, ECL since 2022): DARK
//         bars, white ink, the ▼ at the right (in the master), the name
//         band M15's 8.5 %W start (print 130–132 px) to the well (82.0 %W).
// The box is the walker's on every face (a dark back darkens its bars only:
// INR #230 / #197's two faces read the same box), so the rows, their ink and
// the shield are M15PW's. Keys w u b r g m (no colourless or artifact
// walker double-faced card was printed) and the ten split PAIRS (TODO
// 5.13g, on the PROFILES entries); the tall twins are 5.13f. Additions (the
// owner rule): no stored card sits on them, no bump; nothing is offered
// until each colour is ticked.
// ---------------------------------------------------------------------------

/** The icon rider on a WALKER body: DFC_ICON_RIDER 27.6 px up — the walker's
 *  title bar sits 26–27 px above M15's, and Card Conjurer's walker well's
 *  disc centres at (143.5, 133.5) where the rider's centre (144.15,
 *  161.07) less 27.6 px lands. */
export const DFC_WALKER_ICON_RIDER: FrameOverlaySlot = {
  ...DFC_ICON_RIDER,
  rect: { ...DFC_ICON_RIDER.rect, topPct: DFC_ICON_RIDER.rect.topPct - 27.6 / 21 },
};

/** The FRONT's holofoil stamp notch: m15pw's piece (the walker frame's foot
 *  is the same pixels) under the body's own colour keys — no `c` (no
 *  colourless walker face) — and m15pw's ten pair notches (TODO 5.13g: a
 *  front pair's bottom rim is the m15pw pair's, split on the walker's own
 *  ramp, so m15pwholostamp/<pair> lies on it as on m15pw; checked by
 *  tests/unit/frames/walker-dfc-pair-masters.test.ts). */
export const DFC_WALKER_HOLO_STAMP: FrameOverlaySlot = {
  ...M15PW_HOLO_STAMP,
  keys: ["w", "u", "b", "r", "g", "m", "wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"],
};

/** The FRONT's own loyalty shield — cut out of its masters as m15pw's: it
 *  carries the rim notch's black beside the shield. A back's cut is m15pw's
 *  to the byte (the build checks it), so a back draws m15pw's. */
function walkerDfcLoyalty(template: string): StatSlot {
  return { ...M15PW.loyalty!, plateAssetPathTemplate: `/frames/${template}/loyalty/{color}.png` };
}

/** The walker's name band from the left icon face's inset (the 5.1a band:
 *  print's ink at 246–254 px, median 249) to M15PW's right edge. */
const DFC_WALKER_LEFT_WELL_TITLE: Rect = {
  ...M15PW.title.rect,
  leftPct: DFC_ICON_FACE_TITLE_LEFT_PCT,
  widthPct: M15PW.title.rect.leftPct + M15PW.title.rect.widthPct - DFC_ICON_FACE_TITLE_LEFT_PCT,
};

/** The front's art slot: M15PW's, run to the right past the rim notch —
 *  Card Conjurer's walker front cuts the box's see-through window into the
 *  notch (to x 1429 with its edge), which the masters fill with the box's
 *  wash over the art (scripts/lib/dfc-walker.mjs NOTCH_WASH), so the art
 *  reaches 1431 px (layout v35's 0.05 % to spare, lib/frames/art-window.ts). */
const M15PWDFCFRONT_ART_SLOT: Rect = { ...M15PW.artSlot, widthPct: 95.4 - M15PW.artSlot.leftPct };

const M15PWDFCFRONT: FrameProfile = {
  ...M15PW,
  label: "Transform planeswalker front",
  dfc: { layout: "transform", role: "front", well: "left", walker: true },
  artSlot: M15PWDFCFRONT_ART_SLOT,
  title: { ...M15PW.title, rect: DFC_WALKER_LEFT_WELL_TITLE },
  loyalty: walkerDfcLoyalty("m15pwdfcfront"),
};

/** The spark family's back: the colour's LIGHT walker bars (owner Q2), so
 *  M15PW's dark name and type ink. */
const M15PWDFCBACKSPARK: FrameProfile = {
  ...M15PW,
  label: "Transform planeswalker back (2015–2018 spark)",
  dfc: { layout: "transform", role: "back", well: "left", walker: true },
  hideCost: true,
  title: { ...M15PW.title, rect: DFC_WALKER_LEFT_WELL_TITLE },
  indicator: "coloured",
};

/** The 2016–22 back: DARK bars, white name and type ink. */
const M15PWDFCBACKLEFT: FrameProfile = {
  ...M15PWDFCBACKSPARK,
  label: "Transform planeswalker back (2016–2022)",
  title: { ...M15PWDFCBACKSPARK.title, colorHex: DFC_BACK_INK },
  type: { ...M15PW.type, colorHex: DFC_BACK_INK },
};

/** The ▼ back (2022–): DARK bars, white ink, the ▼ well at the right — the
 *  name band M15PW's start to the well. */
const M15PWDFCBACK: FrameProfile = {
  ...M15PWDFCBACKLEFT,
  label: "Transform planeswalker back (2022–)",
  dfc: { layout: "transform", role: "back", well: "right", walker: true },
  title: {
    ...M15PWDFCBACKLEFT.title,
    rect: { ...M15PW.title.rect, widthPct: DFC_RIGHT_WELL_TITLE_RIGHT_PCT - M15PW.title.rect.leftPct },
  },
};

// ---------------------------------------------------------------------------
// The Ixalan parchment land back (TODO 5.8, owner 2026-12-05). Ixalan and
// Rivals of Ixalan (2017–18) print every compass-family card's LAND back on
// a parchment map: the land icon at the top left, the name centred in small
// caps, the set symbol centred under it over the art's torn edge, the art
// from border to border, the type line centred on a scroll banner and an
// opaque parchment page for the rules, its rims in the colour of the mana
// the land makes (gold for "any colour", grey for colourless). Masters: Card
// Conjurer's 'Ixalan Maps' (packIxalan.js, 1500 × 2100 native), colour-
// matched onto print by the importer (IXALAN_PRINT_TONES in
// scripts/lib/cc-frames.mjs); the land icon is in the masters, as the ▼ is
// in the ▼ back's. Measured on the prints (Scryfall PNGs at 1500 × 2100,
// 2026-12-05; design-backup/ixalan-land-back/research):
//   • the window: 60–1439 × 230–1180 px (torn edges above and below), the
//     same on all seven masters;
//   • the name: capitals 56 px tall, the small capitals 42 (0.75), baseline
//     175–176 px, centred on the card (747–752); the icon ends at 198 px;
//   • the set symbol: centred under the name over the torn edge (XLN #74's
//     ink 703–792 × 202–289); Card Conjurer's box 180 × 86 about (750, 244);
//   • the type line: Beleren Bold, centred, capitals 49 px, baseline 1262;
//   • the rules: the column 175–1325 px, the box 1340–1907, text centred in
//     it with M15's spacing; the "(Transforms from …)" line is the back's
//     rules text (Oracle's), drawn as every reminder is;
//   • no P/T, no crown, no holofoil stamp, no colour dot; the collector line
//     M15's (rows within 2 px of XLN #74's).
// An ADDITION: a new back body, no stored card changes, no bump.
// ---------------------------------------------------------------------------

/** The parchment back's art slot over its window (60–1439 × 230–1180 px on
 *  every master) with 7.6's overscan: 58.5–1441.5 × 228.5–1182.5. */
const IXALAN_LAND_BACK_ART_SLOT: Rect = {
  topPct: (228.5 / 2100) * 100,
  leftPct: (58.5 / 1500) * 100,
  widthPct: (1383 / 1500) * 100,
  heightPct: (954 / 2100) * 100,
};

/** The name's small capitals, a fraction of the capital size (the prints'
 *  42 ÷ 56 px). */
export const IXALAN_SMALL_CAP_EM = 0.75;
/** The name's tracking, em of the capital size on every run: the prints set
 *  their small caps wider than capitals scaled down (XLN #74's name 925 px
 *  wide, #250's 525, against 841 and 472 untracked). */
const IXALAN_TITLE_TRACKING_EM = 0.058;
/** The name onto the prints' baseline (175–176 px), whole HD px. */
const IXALAN_TITLE_PRINT_DY = -13 / 1500;
/** The type line onto the prints' baseline (1261–1262 px), whole HD px. */
const IXALAN_TYPE_PRINT_DY = 2 / 1500;
// The BLACK keyline a set symbol wears on the parchment (the prints outline
// it in black over the paper and the art's torn edge): SET_SYMBOL_KEYLINE_BLACK.

const IXALANLANDBACK: FrameProfile = {
  ...DFC_LAND_BACK_SKELETON,
  label: "Transform land back (Ixalan)",
  dfc: { layout: "transform", role: "back", well: "left", land: true },
  hideCost: true,
  artifactMasterKeys: undefined,
  artSlot: IXALAN_LAND_BACK_ART_SLOT,
  title: {
    rect: { topPct: 4.8, leftPct: 14, widthPct: 72, heightPct: 6.0 },
    sizePct: TITLE_SIZE_PCT,
    dy: M15_TITLE_DY + IXALAN_TITLE_PRINT_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    align: "center",
    font: "display",
    letterSpacingEm: IXALAN_TITLE_TRACKING_EM,
    smallCaps: IXALAN_SMALL_CAP_EM,
  },
  type: {
    rect: { topPct: 56.5, leftPct: 23, widthPct: 54, heightPct: 5.2 },
    sizePct: TYPE_SIZE_PCT,
    dy: CC_M15_TYPE_DY + IXALAN_TYPE_PRINT_DY,
    fit: "measured",
    colorHex: INK_DARK,
    weight: 600,
    align: "center",
    font: "display",
  },
  setSymbolKeyline: SET_SYMBOL_KEYLINE_BLACK,
  // Card Conjurer's set symbol box (180 × 86 px about 750, 244), the symbol
  // CENTRED in it (symbolAlign) as print sets it.
  symbolRect: { topPct: (201 / 2100) * 100, leftPct: 44, widthPct: 12, heightPct: (86 / 2100) * 100 },
  symbolAlign: "center",
  rules: {
    ...M15.rules,
    rect: { topPct: (1340 / 2100) * 100, leftPct: (175 / 1500) * 100, widthPct: (1150 / 1500) * 100, heightPct: (567 / 2100) * 100 },
  },
};

// ---------------------------------------------------------------------------
// The double-faced saga's FRONT (TODO 5.5 (b); the 5.0 design 2026-10-02):
// Kamigawa: Neon Dynasty's transforming Sagas (NEO #4 … #227 and their
// promos, 32 plain printings, the `fandfc` family; TLA's five Avatar sagas
// print the same body under the Nyx starfield). Card Conjurer's 'Saga
// (Transform)' pack (packSagaDFC.js, 7 masters: w u b r g m and the land
// frame, no artifact one) is the 4.21c saga master pixel for pixel but in
// two places (measured on the masters, every colour): the TITLE BAR — the
// transform front's, its icon well at the left (rows 89–223; the bar and
// the well are the transform front pack's within a few px) — and the
// RIBBON's foot, cut 110 px short (its tip at 1635 px, the regular's at
// 1745) for the grey reverse-P/T tab notched into the left border. The art
// window is the saga's (752–1384 × 237–1758 px on all seven).
// Measured on 23 NEO fronts (Scryfall PNGs scaled to 1500 × 2100):
//   • the name's ink starts at 250–251 px, as on every left-well face
//     (DFC_ICON_FACE_TITLE_LEFT_PCT); the closed fan in the well is the
//     icon rider's (DFC_ICON_RIDER: the well is the transform front's);
//   • the back's P/T is LEFT-aligned at the tab, not end-aligned: the
//     digits' ink starts at 125–133 px (median 128) and runs 1679–1682 →
//     1724–1727 px down (a 46 px block, the transform tab's 61 px digits);
//     CC's 'Reverse PT' box is 8 / 79.29 / 35 × 3.62 %, 61 px;
//   • the CHAPTERS end above the tab: the last chapter's ink never passes
//     ~1655 px (Fable of the Mirror-Breaker #141 1649, Kumano #152 1648,
//     Teachings of the Kirin #212 1653), the ribbon (and the last badge on
//     it) stops at 1635 — so the rail's FOOT is the tab's top
//     (SAGA_DFC_RAIL_FOOT_PX), not the window's bottom: no chapter line
//     shares a row with the digits, which sit left of the chapters' column
//     (from 203 px) under the ribbon's cut.
// An ADDITION (owner rule 2026-09-29): a new template, no stored card, no
// bump. Set on the PROFILES entry only.
// ---------------------------------------------------------------------------

/** The double-faced saga front's rail foot, HD px: the reverse-P/T tab's
 *  top (the rows end above it on every print measured; see above). */
export const SAGA_DFC_RAIL_FOOT_PX = 1664;

/** The double-faced saga front's reverse P/T: CC's 'Reverse PT' box at the
 *  rail's foot (CC: 8 / 79.29 / 35 × 3.62 %), LEFT-aligned — the transform
 *  tab's ink (61 px, #777, no plate). Its left edge and top row put the
 *  digits where the prints' are (ink from 125–133 px, median 128; rows
 *  1679–1682 → 1724–1727): on a real HD bake "2/2" inks 128–213 ×
 *  1679–1727 (tests/unit/render/saga-dfc-front.test.tsx; CC's own 120 px
 *  edge inked from 124). */
export const SAGA_DFC_REVERSE_PT: StatSlot = {
  ...DFC_REVERSE_PT,
  rect: { topPct: 1665.5 / 21, leftPct: 127 / 15, widthPct: 35, heightPct: 3.62 },
  align: "start",
};

const SAGADFCFRONT: FrameProfile = {
  ...SAGA,
  label: "Saga (transform front)",
  dfc: { layout: "transform", role: "front", well: "left", saga: true },
  title: { ...SAGA.title, rect: { ...SAGA.title.rect, leftPct: DFC_ICON_FACE_TITLE_LEFT_PCT, widthPct: 92.2 - DFC_ICON_FACE_TITLE_LEFT_PCT } },
  overlays: [DFC_ICON_RIDER],
  reversePt: SAGA_DFC_REVERSE_PT,
  chapters: {
    ...SAGA.chapters!,
    rect: { ...SAGA.chapters!.rect, heightPct: SAGA_DFC_RAIL_FOOT_PX / 21 - SAGA.chapters!.rect.topPct },
  },
};

// ---------------------------------------------------------------------------
// The double-faced saga's BACK (TODO 5.5 (b), PR 2): the back of a card
// whose BACK face is a Saga — March of the Machine's five praetors (MOM #12
// The Argent Etchings, #65, #125, #169, #213 and their prerelease promos)
// and LCI #189 Roar of the Fifth People (and #296) — every one on today's
// ▼ (no family effect on any of them; no print wears a 2016–22 saga back).
// No Card Conjurer pack draws it: the masters are PipGlyph's own composite
// (scripts/build-saga-back-frames.mjs, scripts/lib/saga-back.mjs) — the
// 4.21c saga master with m15dfcback's dark title bar and ▼ well over its
// title row and m15dfcback's type bar moved down 593 px onto its type row,
// the rail's paper toned to the printed backs' greyed box and both bars
// toned per key onto the prints. So the profile is the SAGA's — its rail,
// badges, dividers, sizes, symbol, art window — with the ▼ back's deltas
// (M15DFCBACK): no cost; WHITE name and type ink (the prints' 247–254); the
// name band ending before the well (DFC_RIGHT_WELL_TITLE_RIGHT_PCT); the
// colour-indicator dot on every coloured back, moved down with its bar
// (indicatorDyPct: the prints centre it ≈ 1832 px, 593 below the ▼ back's
// 1239), the type line indented past it. No P/T: a saga CREATURE back (FIN's
// summons, with the dark back's plate) is TODO 4.5d's body. No crown (no
// legendary Saga back is printed outside FIN's creatures), no pairs, no
// stamp (never on a DFC body). An ADDITION: no stored card sits on it, no
// bump. Set on the PROFILES entry only.
// ---------------------------------------------------------------------------

/** The type bar's move from M15's row onto the saga's, HD px (the saga
 *  pack's type mask IS M15's moved down this far: the builder checks it). */
export const SAGA_TYPE_ROW_DY_PX = 593;

const SAGADFCBACK: FrameProfile = {
  ...SAGA,
  label: "Saga (transform back)",
  dfc: { layout: "transform", role: "back", well: "right" },
  hideCost: true,
  title: {
    ...SAGA.title,
    rect: { ...SAGA.title.rect, widthPct: DFC_RIGHT_WELL_TITLE_RIGHT_PCT - SAGA.title.rect.leftPct },
    colorHex: DFC_BACK_INK,
  },
  type: { ...SAGA.type, colorHex: DFC_BACK_INK },
  indicator: "coloured",
  indicatorDyPct: SAGA_TYPE_ROW_DY_PX / 21,
};

// ---------------------------------------------------------------------------
// The SAGA CREATURE (TODO 4.5d): Final Fantasy's "Summon:" cards (FIN / FIC
// / PFIN 2025) — a saga that is also a creature, on a body no Card Conjurer
// or MSE pack draws. PipGlyph's own masters (scripts/build-saga-creature-
// frames.mjs, scripts/lib/saga-creature.mjs): Card Conjurer's TEXTURED saga
// (the starfield frame field) with its reminder box widened into a BAND
// over the art column, the rail and the window 173 px shorter, the type bar
// RAISED 173 px, and M15's text box and P/T plate under it (m15nyx's rows).
// Against the prints (Scryfall PNGs at 1500 × 2100, 22 black-bordered FIN /
// FIC summons read 2026-10-28):
//   • the band: 237–433 px, the reminder across the card (two lines); the
//     window's top outline at 433–438 (ours 434–437) and the first divider
//     on 438–446 (FIN #36: the rows start on 442);
//   • the type bar's outline at 1587–1722 (the saga's 1759–1895, − 173):
//     the type line, its baseline and the set symbol ride it;
//   • the second box (1723–≈1947, x 99–1402 on print; m15nyx's 98–1409):
//     the creature's own abilities or its flavour, ONE centred line on every
//     print, centred on ≈ 1811 px (the box above the plate's top) —
//     ChapterSlot.creatureBox, its text the lines after the last chapter
//     (lib/cards/saga-creature.ts);
//   • the P/T on M15's plate at M15's spot (m15nyx's plates, as the CC-
//     framed M15 profiles draw them).
// An ADDITION: a new template no stored card sits on. Set on the PROFILES
// entry only.
// ---------------------------------------------------------------------------

/** How far the saga creature raises the type bar, HD px (the prints' type
 *  bar outline 1587–1722 against the saga's 1759–1895). */
export const SAGA_CREATURE_RAISE_PX = 173;
/** The band's foot (the reminder's box ends here; the window's top outline
 *  is under it) and the first row's top (the first divider's centre), HD px. */
const SAGA_CREATURE_BAND_FOOT_PX = 433;
const SAGA_CREATURE_ROWS_TOP_PX = 442;
/** The rail's foot: the type bar's top outline (the saga's 1759, raised). */
const SAGA_CREATURE_RAIL_FOOT_PX = 1759 - SAGA_CREATURE_RAISE_PX;
/** The fold's corner in the band: SAGA_FOLD_CORNER_PX squeezed with the
 *  fold's rows (237–597 → 237–433, scripts/lib/saga-creature.mjs). */
const sagaCreatureFoldRow = (row: number) => 237 + ((row - 237) * (SAGA_CREATURE_BAND_FOOT_PX - 237)) / (597 - 237);

const SAGACREATURE: FrameProfile = {
  ...SAGA,
  label: "Saga creature",
  // The window: 438–1585 px (its top rule 434–437, the bar's outline from
  // 1586), with the saga slot's 2 px above and 2 below.
  artSlot: { ...SAGA.artSlot, topPct: 436 / 21, heightPct: (SAGA_CREATURE_RAIL_FOOT_PX + 2 - 436) / 21 },
  type: { ...SAGA.type, rect: { ...SAGA.type.rect, topPct: SAGA.type.rect.topPct - SAGA_CREATURE_RAISE_PX / 21 } },
  symbolRect: { ...SAGA.symbolRect!, topPct: SAGA.symbolRect!.topPct - SAGA_CREATURE_RAISE_PX / 21 },
  // The second box: m15nyx's paper from the left rim (110 px) to the right
  // inner shadow (1383), from under its top rim and shadow (1742) to the
  // box's foot (1937),
  // the P/T plate a keep-out in its corner. 8 pt, the reduced rung: the
  // prints' "Indestructible" is 391 px wide where 76 px sets 445 (0.88).
  rules: {
    ...M15.rules,
    rect: { topPct: 1742 / 21, leftPct: 110 / 15, widthPct: (1383 - 110) / 15, heightPct: (1937 - 1742) / 21 },
    padPx: { x: 4, y: 0 },
    // …its ONE line centred 20 px above the paper's centre — its capitals on
    // the prints' 1792–1837 (FIN #36's "I").
    singleLinePadPx: { left: 4, right: 4, top: 0, bottom: 40 },
    // The plate in the box's corner: its lines break short of it.
    ptFloat: true,
    sizePct: rulesPxToPct(RULES_SIZE_PX.reduced),
    // ONE line centred, its flavour too (FIN #160 "A name in blood, a pact
    // of flame." as #36 "Indestructible"); longer texts from the left.
    alignSingleLine: "centerAny",
  },
  pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15nyx/pt/{color}.png" },
  chapters: {
    ...SAGA.chapters!,
    rect: {
      ...SAGA.chapters!.rect,
      topPct: SAGA_CREATURE_ROWS_TOP_PX / 21,
      heightPct: (SAGA_CREATURE_RAIL_FOOT_PX - SAGA_CREATURE_ROWS_TOP_PX) / 21,
    },
    intro: {
      ...SAGA.chapters!.intro,
      // The band: from the reminder box's left edge (132 px) to the
      // window's right outline (1384), 237–433 px.
      rect: { topPct: 11.29, leftPct: 8.8, widthPct: (1384 - 132) / 15, heightPct: (SAGA_CREATURE_BAND_FOOT_PX - 237) / 21 },
      keepOuts: SAGA_FOLD_CORNER_PX.map(([right, top, bottom]) => ({
        leftPct: 0,
        widthPct: right / 15,
        topPct: sagaCreatureFoldRow(top) / 21,
        heightPct: (sagaCreatureFoldRow(bottom) - sagaCreatureFoldRow(top)) / 21,
      })),
    },
    rowsTopPct: SAGA_CREATURE_ROWS_TOP_PX / 21,
    creatureBox: true,
  },
};

// ---------------------------------------------------------------------------
// The saga creature's BACK (TODO 4.5d, part B): Final Fantasy's Dominants
// transform into summons whose BACK face is a saga creature — FIN #13 Summon:
// Alexander, #16 Bahamut, Warden of Light, #58 Shiva, Warden of Ice, #104
// Braska's Final Aeon, #133 Ifrit, Warden of Inferno, #185 Summon: Esper
// Maduin, #229 Phoenix, Warden of Fire, #245 Esper Terra and their PFIN
// prerelease twins — every one on today's ▼ (no family effect). No Card
// Conjurer pack draws it: the masters are PipGlyph's own composite
// (scripts/build-saga-creature-back-frames.mjs, scripts/lib/saga-creature-
// back.mjs) — the part A master with m15dfcback's dark title bar and ▼ well
// over its title row and m15dfcback's type bar moved down 420 px onto its
// RAISED type row (the saga back's 593 less the 173 the body raises it), the
// paper (band, chapter column, second box) and both bars toned onto FIN's
// prints. So the profile is the SAGA CREATURE's — the band, the rail, the
// art window, the raised type line and symbol, the second box with its one
// centred line and the plate a float — with the ▼ back's deltas (M15DFCBACK,
// SAGADFCBACK): no cost; WHITE name and type ink; the name band ending
// before the well; the colour-indicator dot on every coloured back, moved
// down with its bar (indicatorDyPct: 420 px under the ▼ back's 1239 — the
// prints centre it ≈ 1657, FIN #16 / #58 / #185), the type line indented
// past it; and the P/T on the dark back's plate in white ink (DFC_BACK_PT:
// the prints' "5/5" on #16, "4/5" on #58). Set on the PROFILES entry only.
// ---------------------------------------------------------------------------

const SAGACREATUREDFCBACK: FrameProfile = {
  ...SAGACREATURE,
  label: "Saga creature (transform back)",
  dfc: { layout: "transform", role: "back", well: "right" },
  hideCost: true,
  title: {
    ...SAGACREATURE.title,
    rect: { ...SAGACREATURE.title.rect, widthPct: DFC_RIGHT_WELL_TITLE_RIGHT_PCT - SAGACREATURE.title.rect.leftPct },
    colorHex: DFC_BACK_INK,
  },
  type: { ...SAGACREATURE.type, colorHex: DFC_BACK_INK },
  // The dark back's plates toned onto FIN's (scripts/lib/saga-creature-
  // back.mjs PLATE_TONES: the bars are, so the ▼ back's own would sit a
  // shade off beside them); their alpha — the ink's geometry — is the ▼
  // back's.
  pt: { ...DFC_BACK_PT, plateAssetPathTemplate: "/frames/sagacreaturedfcback/pt/{color}.png" },
  indicator: "coloured",
  indicatorDyPct: (SAGA_TYPE_ROW_DY_PX - SAGA_CREATURE_RAISE_PX) / 21,
};

// ---------------------------------------------------------------------------
// The modal (MDFC) bodies (TODO 5.1b; design 2026-10-02 §2.2, frames.md
// §1.5 / §3.5 / §4.3): Card Conjurer's 'Modal Regular' pack over the same
// CC-framed M15 skeleton as the transform bodies — the drop housing with its
// ▲ (front) / ▲▼ (back), its ring and the flipside strip are the masters'.
//   • the name starts at the icon face's inset on BOTH faces (the housing
//     is at the left of every modal face; the prints' ink at 247–252 px);
//   • the strip's two texts (MDFC_STRIP_WORD / MDFC_STRIP_LINE) in CC's
//     flipside box 6.8 / 89.2 / 36.4 × 3.91 % (102–648 × 1873–1955 px): the
//     word in Beleren Bold at MDFC_STRIP_WORD_PX from the left edge (the
//     prints' ink from 103–110 px, capitals 35–36 px tall), the line in the
//     rules font with inline pips at MDFC_STRIP_LINE_PX against the right
//     edge (the prints' last ink at 647–650 px) — white on a front's dark
//     strip, dark (INK_DARK) on a back's light one;
//   • a back: a cost prints as on any card (KHM / STX / MSH backs carry one),
//     WHITE name, type and P/T ink on the toned dark bars, the transform
//     pack's dark plates, no indicator (no modal back prints one), no rider;
//   • the land pair: no cost and no P/T on either face (a land face prints
//     none); w u b r g from the five land tints, `c` CC's grey land modal and
//     `m` the gold tint, both stand-ins never offered (no reference) — no
//     artifact dress on a land.
// The crown (MDFC_CROWN, cut round the housing) and the pair masters (the
// split dress on both spell faces — STX #149 Extus and MSH #219 King
// T'Challa print it, and their backs; the hybrid dress on the front — MH3
// #252–261) came with TODO 5.1d, on the PROFILES entries; the land pair
// draws neither (no print). No holoStamp. Additions: no stored card sits on
// them, no bump.
// ---------------------------------------------------------------------------

/** CC's flipside text box (packModalRegular.js flipsideType /
 *  flipSideReminder: x 0.068 y 0.892 w 0.364 h 0.0391), inside the painted
 *  strip (64–690 × 1866–1948 px at HD). */
const MDFC_STRIP_BOX: Rect = { leftPct: 6.8, topPct: 89.2, widthPct: 36.4, heightPct: 3.91 };
const MDFC_STRIP_INK_FRONT = "#ffffff";
/** The other face's type word: Beleren Bold from the box's left edge. */
const MDFC_STRIP_WORD: TextSlot = {
  rect: MDFC_STRIP_BOX,
  sizePct: rulesPxToPct(MDFC_STRIP_WORD_PX),
  colorHex: MDFC_STRIP_INK_FRONT,
  weight: 700,
  font: "display",
  align: "start",
};
/** The other face's cost or mana line: the rules font (its pips the inline
 *  run's) against the box's right edge. */
const MDFC_STRIP_LINE: TextSlot = {
  rect: MDFC_STRIP_BOX,
  sizePct: rulesPxToPct(MDFC_STRIP_LINE_PX),
  colorHex: MDFC_STRIP_INK_FRONT,
  font: "body",
  align: "end",
};
/** The painted strip: CC's Flipside mask spans x 45–701 × y 1866–1955 at
 *  HD (the tab from the border's inner edge to its chevron's tip; the
 *  prints' 64–694 × 1861–1948), with 4 px of air above it for the lines'
 *  descenders. */
const MDFC_STRIP_KEEP_OUT: Rect = { leftPct: 3.0, topPct: 88.67, widthPct: 43.8, heightPct: 4.43 };
export const MDFC_FLIPSIDE_FRONT: FlipsideSlots = { word: MDFC_STRIP_WORD, line: MDFC_STRIP_LINE, keepOut: MDFC_STRIP_KEEP_OUT };
export const MDFC_FLIPSIDE_BACK: FlipsideSlots = {
  word: { ...MDFC_STRIP_WORD, colorHex: INK_DARK },
  line: { ...MDFC_STRIP_LINE, colorHex: INK_DARK },
  keepOut: MDFC_STRIP_KEEP_OUT,
};

/** The flipside strip RIDER (TODO 5.1c): the prints paint the strip in the
 *  colour of the face it DESCRIBES (STX #147's green front carries a blue
 *  strip for its blue back; the pathways' fronts their back's colour; KHM
 *  #114 Valki's front the B/R back's gold), the masters in their own — so
 *  each modal template publishes its masters' tabs as pieces,
 *  `<template>/strip/<key>.png` (scripts/lib/cc-frames.mjs MDFC_STRIP_CUTS:
 *  CC's Flipside mask's interior eroded 1 px and snapped to the HD grid's
 *  2 × 2 px blocks, the tab's own pixels), and
 *  both renderers draw the OTHER face's key's piece over the strip the
 *  master paints, under the strip's texts, when it differs from the
 *  master's own (a mono-colour card's bake is the master's bytes). The slot
 *  is the piece's box at HD, x 44–701 × y 1866–1955 (the mask's bbox grown
 *  to an even origin and size: 1:1 at HD, 2:1 at the 750 bake). Keys: the
 *  template's own colour keys and, on the spell bodies, `l` — the grey land
 *  modal's tab for a two-colour LAND other face (MH3 #252–261's hybrid
 *  fronts print the land grey) and, on a back, a front in the hybrid dress
 *  (MH3's land backs: a warm light grey, never gold); the land bodies map
 *  `l` to their own grey `c`. A two-colour spell other face is gold `m`
 *  (STX #149, KHM #114 / #168 / #179, MSH #18 / #219); a colourless
 *  ARTIFACT one the artifact frame's `a` (STX #154 Pestilent Cauldron's
 *  back), a colourless one with no Artifact word the see-through frame's
 *  own `c` (TODO 5.11a: STX #6 Wandering Archaic's warm grey tab — a card
 *  colourless on both faces draws none); the land bodies map `a` to their
 *  grey `c` as before. */
const MDFC_STRIP_RIDER_RECT: Rect = { leftPct: 44 / 15, topPct: 1866 / 21, widthPct: 658 / 15, heightPct: 90 / 21 };
const MDFC_STRIP_RIDER_SPELL_KEYS = ["w", "u", "b", "r", "g", "m", "a", "l", "c"] as const;
const MDFC_STRIP_RIDER_LAND_KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
export const MDFC_STRIP_RIDER_FRONT: FrameOverlaySlot = {
  anatomy: "mdfcStrip",
  rect: MDFC_STRIP_RIDER_RECT,
  assetPathTemplate: "/frames/m15mdfcfront/strip/{key}.png",
  keys: MDFC_STRIP_RIDER_SPELL_KEYS,
};
export const MDFC_STRIP_RIDER_BACK: FrameOverlaySlot = {
  ...MDFC_STRIP_RIDER_FRONT,
  assetPathTemplate: "/frames/m15mdfcback/strip/{key}.png",
};
export const MDFC_STRIP_RIDER_LAND_FRONT: FrameOverlaySlot = {
  anatomy: "mdfcStrip",
  rect: MDFC_STRIP_RIDER_RECT,
  assetPathTemplate: "/frames/m15mdfclandfront/strip/{key}.png",
  keys: MDFC_STRIP_RIDER_LAND_KEYS,
  keyMap: { l: "c", a: "c" },
};
export const MDFC_STRIP_RIDER_LAND_BACK: FrameOverlaySlot = {
  ...MDFC_STRIP_RIDER_LAND_FRONT,
  assetPathTemplate: "/frames/m15mdfclandback/strip/{key}.png",
};

const M15MDFCFRONT: FrameProfile = {
  ...DFC_SKELETON,
  label: "Modal front",
  dfc: { layout: "modal", role: "front", well: "left" },
  title: M15DFCFRONT.title,
  flipside: MDFC_FLIPSIDE_FRONT,
};

const M15MDFCBACK: FrameProfile = {
  ...M15MDFCFRONT,
  label: "Modal back",
  dfc: { layout: "modal", role: "back", well: "left" },
  title: { ...M15MDFCFRONT.title, colorHex: DFC_BACK_INK },
  type: { ...DFC_SKELETON.type, colorHex: DFC_BACK_INK },
  pt: DFC_BACK_PT,
  flipside: MDFC_FLIPSIDE_BACK,
};

/** The land pair: the two above with no cost and no P/T slot, one of the
 *  five land tints under every colour (no artifact dress). */
const { pt: _mdfcLandFrontPt, ...M15MDFCFRONT_NO_PT } = M15MDFCFRONT;
void _mdfcLandFrontPt;
const M15MDFCLANDFRONT: FrameProfile = {
  ...M15MDFCFRONT_NO_PT,
  label: "Modal land front",
  dfc: { layout: "modal", role: "front", well: "left", land: true },
  hideCost: true,
  artifactMasterKeys: undefined,
};

const { pt: _mdfcLandBackPt, ...M15MDFCBACK_NO_PT } = M15MDFCBACK;
void _mdfcLandBackPt;
const M15MDFCLANDBACK: FrameProfile = {
  ...M15MDFCBACK_NO_PT,
  label: "Modal land back",
  dfc: { layout: "modal", role: "back", well: "left", land: true },
  hideCost: true,
  artifactMasterKeys: undefined,
};

// ---------------------------------------------------------------------------
// The modal walker bodies (TODO 5.13c; research 2026-12-05 in
// design-backup/dfc-walkers, the owner's answers Q1–Q11 all as recommended):
// the planeswalker faces of a modal double-faced card — STX #156 Rowan //
// Will, STX #153 Mila // Lukka, KHM #114 Valki // Tibalt. Print is the 2015
// walker frame (m15pw: its bars, ability window, rows and shield) with the
// modal pieces where the M15 modal frame has them: the drop housing at the
// title bar's left (the M15 modal's moved −27 px onto the walker's bar) and
// the flipside strip in the box's bottom-left corner on the M15 modal's own
// rows; a back's bars dark, its box the front's. Masters: PipGlyph's own
// derivation (scripts/build-mdfc-walker-frames.mjs, every number in
// scripts/lib/mdfc-walker.mjs): the published m15pw masters with the
// published m15mdfcfront / m15mdfcback pieces grafted in. Measured at
// 1500 × 2100:
//   • the name from the housing's inset (prints 247–254 px: the icon face's
//     DFC_ICON_FACE_TITLE_LEFT_PCT), ending where m15pw's does;
//   • the ability ROWS end at the strip's top (owner Q6, rect): on every
//     print the box's window ends at 1866 px over the strip and its last
//     row's badge (~1778–1823) and text (above ~1850) end above it —
//     `loyaltyRows.rowsBottomPct`, which both renderers' row boxes and the
//     creator's crowding note read (lib/cards/loyalty-rows.ts
//     loyaltyRowsRect); the last row's stripe still runs on to the window's
//     bottom right of the strip, as print's does (the renderers' rows foot,
//     loyaltyRowsFootRect), and the stripes start at the window's inner edge
//     (180 px), never over the rim (`loyaltyRows.stripeLeftPct`,
//     loyaltyStripeRect — the text and badges where m15pw puts them);
//   • the strip's two texts as on the plain modal bodies (MDFC_FLIPSIDE_*:
//     white on the front's dark strip, dark on the back's light one) and the
//     strip RIDER in the other face's colour — the plain modal bodies' own
//     pieces (the strip's pixels inside the rider cut are theirs, byte for
//     byte; the builder proves it);
//   • a back: WHITE name and type ink on the dark bars (STX #153 b Lukka),
//     its cost printed (a modal back keeps it), no colour indicator (no
//     modal back prints one), the shield and rows the front's.
// No crown (a walker prints none), no pairs (4.6's walker pairs, then
// 5.13g), no holofoil stamp (m15pw's notch would paint over the strip's
// chevron; no modal body has one yet). Declared bodies (`dfc.walker`); their
// rows in lib/cards/dfc.ts's tables came with the editor's walker faces
// (5.13d). Additions: no stored card sits on them, no bump.
// ---------------------------------------------------------------------------

/** Where the modal walker bodies' ability rows END, %H (owner Q6): the
 *  painted strip's keep-out top — its top outline at 1866 px less 4 px of
 *  air for the lines' descenders (MDFC_STRIP_KEEP_OUT). */
export const MDFC_WALKER_ROWS_BOTTOM_PCT = MDFC_STRIP_KEEP_OUT.topPct;

/** Where the modal walker bodies' STRIPES start, %W: the window's inner edge
 *  (180 px at HD, 90 at 750 — the m15pw masters' outline is 176–179 px on
 *  every key), so the rows tint the art and never the red rim beside it. */
export const MDFC_WALKER_STRIPE_LEFT_PCT = (180 / 1500) * 100;

const M15PWMDFCFRONT: FrameProfile = {
  ...M15PW,
  label: "Modal walker front",
  dfc: { layout: "modal", role: "front", well: "left", walker: true },
  title: {
    ...M15PW.title,
    rect: {
      ...M15PW.title.rect,
      leftPct: DFC_ICON_FACE_TITLE_LEFT_PCT,
      widthPct: M15PW.title.rect.leftPct + M15PW.title.rect.widthPct - DFC_ICON_FACE_TITLE_LEFT_PCT,
    },
  },
  loyaltyRows: { ...M15PW.loyaltyRows!, rowsBottomPct: MDFC_WALKER_ROWS_BOTTOM_PCT, stripeLeftPct: MDFC_WALKER_STRIPE_LEFT_PCT },
  flipside: MDFC_FLIPSIDE_FRONT,
};

const M15PWMDFCBACK: FrameProfile = {
  ...M15PWMDFCFRONT,
  label: "Modal walker back",
  dfc: { layout: "modal", role: "back", well: "left", walker: true },
  title: { ...M15PWMDFCFRONT.title, colorHex: DFC_BACK_INK },
  type: { ...M15PW.type, colorHex: DFC_BACK_INK },
  flipside: MDFC_FLIPSIDE_BACK,
};

// ---------------------------------------------------------------------------
// The borderless double-faced bodies (TODO 5.7): the DARK (`inverted`)
// borderless look — 98 of the 134 plain borderless transform / modal
// printings (Scryfall 2026-10-14: ECL #285–291, FIN #317–399 / #525–544,
// TLA #298–363, MSH #328–399, SLD #1608 / #2655, LMAR #3, PR23 #3 …).
// m15borderless's geometry and ink (art to the edges, white name, type,
// rules and P/T on the dark bars and box, the pack's own plates) with the
// double-faced slots of the bordered bodies, whose pieces sit where they do
// on print (the masters graft Card Conjurer's light borderless DFC packs,
// which share the bordered transform packs' masks: the well at (143.5,
// 160.5), the tab on the box's right edge, the housing and the strip):
//   • the transform front: the icon rider in the left well, the name from
//     the icon face's inset, the back's P/T in the tab (the reverse P/T);
//   • the transform back (▼ right, every set since 2022): no cost, the
//     colour indicator, the name band ending before the well;
//   • the modal pair: the name from the housing's inset, the strip's two
//     texts (white on the front's dark strip, dark on the back's light one).
// The crown is m15borderless's floating crown baked into `<key>-legendary`
// masters (crownMasters) and the two-colour dress its pinline split.
// No land pair and no 2016–22 left-well back (sun / moon: VOW #332–341,
// whose nickname line is a gap anyway) — those faces land on the bordered
// bodies, as today. No holoStamp, no collector line (m15borderless has
// neither). Additions: no stored card sits on them, no bump.
// ---------------------------------------------------------------------------

/** The borderless front's icon rider: print's well sits 6 px right of the
 *  bordered packs' and its disc is drawn at × 0.95 (the white ring 93–206 ×
 *  104–217 px on 38 dark fronts, the bordered 84–203 × 101–220 — the
 *  masters' WELL in scripts/lib/dfc-borderless.mjs), so the glyph's box is
 *  DFC_ICON_RIDER's scaled about its centre by 0.95 and moved 6 px right. */
export const DFC_BORDERLESS_ICON_RIDER: FrameOverlaySlot = {
  ...DFC_ICON_RIDER,
  rect: {
    leftPct: DFC_ICON_RIDER.rect.leftPct + DFC_ICON_RIDER.rect.widthPct / 2 + 6 / 15 - (DFC_ICON_RIDER.rect.widthPct * 0.95) / 2,
    topPct: DFC_ICON_RIDER.rect.topPct + DFC_ICON_RIDER.rect.heightPct / 2 - (DFC_ICON_RIDER.rect.heightPct * 0.95) / 2,
    widthPct: DFC_ICON_RIDER.rect.widthPct * 0.95,
    heightPct: DFC_ICON_RIDER.rect.heightPct * 0.95,
  },
};

/** The borderless front's reverse P/T, read on the dark prints (TODO 5.7;
 *  ECL #285–291, FIN #380 / #383 / #394, LMAR #3 …, 2026-10-15): the
 *  digits a mid grey on the dark box (median 128–133 on the clean scans,
 *  where the bordered tab's paper prints #777), their ink ending at 1375–1380
 *  px (median 1378; ours on the bordered rect 1387–1389) and their caps on
 *  rows 1780–1822, 3 px above the bordered tab's — so the rect's right edge
 *  runs to 92.23 %W and its top moves up 3 px. */
export const DFC_BORDERLESS_REVERSE_PT: StatSlot = {
  ...DFC_REVERSE_PT,
  rect: { ...DFC_REVERSE_PT.rect, topPct: DFC_REVERSE_PT.rect.topPct - 3 / 21, widthPct: 92.23 - DFC_REVERSE_PT.rect.leftPct },
  colorHex: "#828282",
};

/** The borderless modal bodies' flipside strip RIDER (TODO 5.1c's model):
 *  the light pack's tab in each colour, `<template>/strip/<key>.png`
 *  (scripts/build-dfc-borderless-frames.mjs: cut from the published masters
 *  through CC's Flipside mask, eroded 1 px, snapped to 2 × 2 blocks), drawn
 *  in the OTHER face's colour — print's strip follows the face it describes
 *  (MSH #331's blue front: a light-blue strip on its gold back). No `l`: a
 *  borderless modal face is never a land. */
const MDFC_BORDERLESS_STRIP_KEYS = ["w", "u", "b", "r", "g", "m", "a"] as const;
export const MDFC_BORDERLESS_STRIP_RIDER_FRONT: FrameOverlaySlot = {
  anatomy: "mdfcStrip",
  rect: MDFC_STRIP_RIDER_RECT,
  assetPathTemplate: "/frames/m15borderlessmdfcfront/strip/{key}.png",
  keys: MDFC_BORDERLESS_STRIP_KEYS,
  keyMap: { c: "a" },
};
export const MDFC_BORDERLESS_STRIP_RIDER_BACK: FrameOverlaySlot = {
  ...MDFC_BORDERLESS_STRIP_RIDER_FRONT,
  assetPathTemplate: "/frames/m15borderlessmdfcback/strip/{key}.png",
};

const M15BORDERLESSDFC_SKELETON: FrameProfile = {
  ...M15BORDERLESS,
  artifactMasterKeys: { c: "a" },
};

const M15BORDERLESSDFCFRONT: FrameProfile = {
  ...M15BORDERLESSDFC_SKELETON,
  label: "Borderless transform front",
  dfc: { layout: "transform", role: "front", well: "left", look: "borderless" },
  title: { ...M15BORDERLESS.title, rect: M15DFCFRONT.title.rect },
  overlays: [DFC_BORDERLESS_ICON_RIDER],
  reversePt: DFC_BORDERLESS_REVERSE_PT,
};

const M15BORDERLESSDFCBACK: FrameProfile = {
  ...M15BORDERLESSDFC_SKELETON,
  label: "Borderless transform back",
  dfc: { layout: "transform", role: "back", well: "right", look: "borderless" },
  hideCost: true,
  title: { ...M15BORDERLESS.title, rect: M15DFCBACK.title.rect },
  indicator: "coloured",
};

const M15BORDERLESSMDFCFRONT: FrameProfile = {
  ...M15BORDERLESSDFC_SKELETON,
  label: "Borderless modal front",
  dfc: { layout: "modal", role: "front", well: "left", look: "borderless" },
  title: { ...M15BORDERLESS.title, rect: M15DFCFRONT.title.rect },
  flipside: MDFC_FLIPSIDE_FRONT,
};

const M15BORDERLESSMDFCBACK: FrameProfile = {
  ...M15BORDERLESSMDFCFRONT,
  label: "Borderless modal back",
  dfc: { layout: "modal", role: "back", well: "left", look: "borderless" },
  flipside: MDFC_FLIPSIDE_BACK,
};

/** The nickname plate (TODO 6.3, lib/cards/nickname.ts) on the M15-skeleton
 *  entries below — every one whose art window opens at 238 px under the
 *  same 223–231 px pinline (the plate was measured there); a land frame's
 *  colourless master is the land grey. Not on devoid (its patterned bars
 *  carry no pinline there), the station frames (one picture under the
 *  whole frame), the tokens (another title pill) or the borderless family
 *  (the same plate hung from another bar: NICKNAME_BORDERLESS_SLOT below,
 *  TODO 6.3a). */
const NICKNAME_SLOT: NicknameSlot = {};
const NICKNAME_LAND_SLOT: NicknameSlot = { keyMap: { c: "l" } };
/** The BORDERLESS plate (TODO 6.3a, lib/cards/nickname.ts): 6.3's shape
 *  hung from the floating title pill, in the pill's colours (the artifact
 *  frame's colourless master is its silver `a`, the land's its grey `l`,
 *  whose pairs ramp over 585 → 915 px), opt-in per card
 *  (`frame_style.nicknamePlate`). On the three borderless entries, and
 *  since TODO 6.3c on the walkers (their pill 26 px higher,
 *  WALKER_NICKNAME_PILL; the colourless walker's rim is the silver `a`)
 *  and the double-faced FRONTS (6.3a's pill and plate under the icon well;
 *  their colourless masters are the silver `a`) — and since TODO 6.3b the
 *  double-faced BACKS, the back face's own nickname (their pill on 6.3a's
 *  rows too: the transform back's well on the RIGHT, the plate's right side
 *  under it as print's LMAR #3 back; the modal back's pill the modal
 *  front's pixels) — and the textless and station dresses print no
 *  flavour name. */
const NICKNAME_BORDERLESS_SLOT: NicknameSlot = { floating: {} };
const NICKNAME_BORDERLESS_ARTIFACT_SLOT: NicknameSlot = { keyMap: { c: "a" }, floating: {} };
const NICKNAME_BORDERLESS_LAND_SLOT: NicknameSlot = { keyMap: { c: "l" }, floating: { ramp: [585, 915] } };
const NICKNAME_BORDERLESS_WALKER_SLOT: NicknameSlot = { keyMap: { c: "a" }, floating: { pill: WALKER_NICKNAME_PILL } };
const NICKNAME_BORDERLESS_DFC_FRONT_SLOT: NicknameSlot = { keyMap: { c: "a" }, floating: {} };
/** …the double-faced BACKS' (TODO 6.3b): the fronts' slot — the same pill
 *  rows, the same silver `a` for the colourless master. */
const NICKNAME_BORDERLESS_DFC_BACK_SLOT: NicknameSlot = { keyMap: { c: "a" }, floating: {} };
/** The SOURCE-MATERIAL line (TODO 4.36b, lib/cards/nickname.ts): no plate —
 *  the card's own name straight on the art under the name band, LEFT on the
 *  band's edge (x 128; the prints' ink 125–132), baseline 275 (the prints'
 *  274–277) at 52 px, the frame's stroke round it; the room is the name
 *  band's whole width (to x 1382). Every flavour-named source-material print
 *  sets it (FCA, TLE, MAR, PZA: 98 of 247), so it is drawn whenever the card
 *  has a nickname — no switch. */
const NICKNAME_SOURCE_MATERIAL_SLOT: NicknameSlot = {
  onArt: { box: { x: 128, y: 240, w: 1254, h: 42 }, px: 52, floorPx: 40, outline: SOURCE_MATERIAL_OUTLINE },
};

const PROFILES: Record<FrameTemplate, FrameProfile> = {
  // Colourless M15 is CC's see-through "Eldrazi" frame: art under the frame
  // for "c" only (4.17). Set here, not on M15, so the many profiles that
  // spread M15 don't inherit it.
  // The CC cost lift, type-line baseline and art slot (CC_M15_COST_DY /
  // CC_M15_TYPE_DY / CC_M15_ART_SLOT) are set here too, for the same reason.
  // The legendary crown (TODO 4.6a) is set here too, and on the m15land
  // and m15artifact entries below — never on a base another profile spreads.
  // The two-colour pair masters (TODO 4.6b; `twoColorMasters`, opt-in per
  // card — FrameStyle.twoColor): declared on these three PROFILES entries
  // only, never on the M15 / M15LAND / M15ARTIFACT bases other profiles
  // spread (M15 by 11, M15LAND by m15snowland). m15 draws print's gold-split
  // (<pair>.png) and hybrid (<pair>-h.png) dresses; m15artifact and m15land
  // the split only (a hybrid artifact has no hybrid plate yet, so it falls
  // back to the gold-split master — lib/cards/anatomy.ts resolveTwoColor).
  // The masters are Card Conjurer recipes over the verified masters' own
  // files (scripts/lib/cc-frames.mjs pairMasterLayers), so a pair rides its
  // template's "m" tick (owner decision 2026-09-29, V-A). A card drawn as a
  // pair master wears the matching split crown band (m15crown/<pair>).
  m15: {
    ...M15,
    ...CC_M15_COST,
    artSlot: CC_M15_ART_SLOT,
    type: { ...M15.type, dy: CC_M15_TYPE_DY },
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"] },
    overlays: [M15_CROWN, M15_HOLO_STAMP],
    twoColorMasters: ["split", "hybrid"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
    // The silver border (TODO 4.78): Unstable / Unsanctioned.
    silverBorder: M15_SILVER_BORDER,
  },
  // A land's crown is its colour (NEO #266–278); a colourless land's the
  // land grey "l" (UMA #241 Dark Depths).
  m15land: {
    ...M15LAND,
    overlays: [{ ...M15_CROWN, keyMap: { c: "l" } }, { ...M15_HOLO_STAMP, keyMap: { c: "l" } }],
    twoColorMasters: ["split"],
    // Its pairs are a land's (the only frame a two-colour LAND draws them
    // on — owner round 17, 2026-09-30).
    twoColorForLands: true,
    collector: M15_COLLECTOR,
    nickname: NICKNAME_LAND_SLOT,
    silverBorder: M15_SILVER_BORDER,
  },
  // The collector line (TODO 4.9b, M15_COLLECTOR) is set on each wave-1
  // entry here, like the crown — never on the M15 / M15LAND / M15TOKEN /
  // M15TOKENTEXT bases, which other profiles spread.
  // The snow land (TODO 4.6f, wave 2c; owner round 20, 2026-10-01): the
  // standard crown band over the snow bars, as the land entry has it (the
  // colourless crown is the land grey "l": DMR #244 Dark Depths, the one
  // crowned snow-frame land), and the land's split pairs over the snow land
  // files (m15snowland/<pair>: KHM's ten snow duals, #248–274). Declared on
  // the entry, never on M15SNOWLAND / M15LAND. The snow frames' bars are
  // M15's pixels (a colourless snow land's the land taupe), so the stamp's
  // notch (TODO 4.9c) is M15's, keyed the same.
  m15snowland: {
    ...M15SNOWLAND,
    overlays: [{ ...M15_CROWN, keyMap: { c: "l" } }, { ...M15_HOLO_STAMP, keyMap: { c: "l" } }],
    twoColorMasters: ["split"],
    twoColorForLands: true,
    collector: M15_COLLECTOR,
    nickname: NICKNAME_LAND_SLOT,
  },
  // TODO 4.53b: every arch entry draws the legendary arch token's gold crown
  // (ARCH_TOKEN_CROWN — an ADDITION, opt-in per card), declared here on the
  // six entries, never on the bases they spread.
  // Colourless creature tokens print a see-through frame (BFZ, MH1, WAR).
  // Its window is 4 px wider each side than the opaque masters' (TODO 4.53
  // (e)): the master's own window slot (TOKEN_WIDE_ART_SLOT).
  m15token: {
    ...M15TOKEN,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: TOKEN_WIDE_ART_SLOT },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  // The artifact token's plate is M15's artifact set (TODO 4.49 (a)): CC's
  // silver m15PTa for colourless (TKLD #2, TMH1 #18), the colour's plate on
  // a coloured one (TC18 #7), as on m15artifact. The coloured artifact
  // dresses' window is the wide one (TODO 4.53 (e)); the colourless dress's,
  // the opaque masters' 4 px inside it, is covered by the same slot.
  m15tokenartifact: {
    ...M15TOKEN,
    artSlot: TOKEN_WIDE_ART_SLOT,
    label: "M15 Artifact Token",
    pt: { ...M15TOKEN.pt!, plateAssetPathTemplate: "/frames/m15artifact/pt/{color}.png" },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  // TODO 4.49 (b): the text-box token; its colourless master is see-through
  // like m15token's (BFZ #2 / OGW #1 Eldrazi Scion), the artifact dress's
  // silver (TXLN #7 Treasure) and its plates M15's artifact set.
  m15tokentext: {
    ...M15TOKENTEXT,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: TOKEN_TEXT_WIDE_ART_SLOT },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  m15tokenartifacttext: {
    ...M15TOKENTEXT,
    artSlot: TOKEN_TEXT_WIDE_ART_SLOT,
    label: "M15 Artifact Token, text box",
    pt: { ...M15TOKENTEXT.pt!, plateAssetPathTemplate: "/frames/m15artifact/pt/{color}.png" },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  // TODO 4.55: the tall box, its see-through `c` and its artifact dress as
  // the regular box's.
  m15tokentall: {
    ...M15TOKENTALL,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: TOKEN_TALL_WIDE_ART_SLOT },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  m15tokenartifacttall: {
    ...M15TOKENTALL,
    artSlot: TOKEN_TALL_WIDE_ART_SLOT,
    label: "M15 Artifact Token, tall text box",
    pt: { ...M15TOKENTALL.pt!, plateAssetPathTemplate: "/frames/m15artifact/pt/{color}.png" },
    overlays: [ARCH_TOKEN_CROWN],
    collector: M15_COLLECTOR,
  },
  // TODO 4.52: the emblem (M20 design); its collector line (E, the © slot
  // on line 1: no stat plate) through M15's slot (4.9b).
  emblem: { ...EMBLEM, collector: M15_COLLECTOR },
  // TODO 4.48 / 4.50: the full-art tokens, labelled plain "Token" now that
  // they are verified (4.48a). Their masters are clear almost everywhere,
  // so the creator's tile draws its sample art (4.45).
  // TODO 4.48's last pieces, both ADDITIONS (opt-in per card, no bump): the
  // floating crown round the name pill (M20_TOKEN_CROWN; the artifact
  // templates' colourless wears CC's silver A crown) and the two-colour
  // central split (`<pair>.png`, the P/T on the grey colourless plate).
  m20token: { ...M20TOKEN, ...M20_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokentext: { ...M20TOKENTEXT, ...M20_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokentall: { ...M20TOKENTALL, ...M20_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifact: { ...m20ArtifactToken(M20TOKEN, "Artifact Token"), ...M20_ARTIFACT_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifacttext: { ...m20ArtifactToken(M20TOKENTEXT, "Artifact Token, text box"), ...M20_ARTIFACT_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifacttall: { ...m20ArtifactToken(M20TOKENTALL, "Artifact Token, tall text box"), ...M20_ARTIFACT_TOKEN_ANATOMY, pickerSampleArt: true },
  // TODO 4.51: the Nyx dress — the same templates with a starfield in the
  // name pill (scripts/build-token-nyx.mjs: PipGlyph's composite over the
  // published masters), for an Enchantment token. Every slot, plate and the
  // crown are the full-art token's; no pair masters (M20_NYX_TOKEN_ANATOMY).
  // An ADDITION: new templates, no stored card on them.
  m20tokennyx: { ...M20TOKEN, label: "Nyx Token", ...M20_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokennyxtext: { ...M20TOKENTEXT, label: "Nyx Token, text box", ...M20_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokennyxtall: { ...M20TOKENTALL, label: "Nyx Token, tall text box", ...M20_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifactnyx: { ...m20ArtifactToken(M20TOKEN, "Nyx Artifact Token"), ...M20_ARTIFACT_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifactnyxtext: { ...m20ArtifactToken(M20TOKENTEXT, "Nyx Artifact Token, text box"), ...M20_ARTIFACT_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  m20tokenartifactnyxtall: { ...m20ArtifactToken(M20TOKENTALL, "Nyx Artifact Token, tall text box"), ...M20_ARTIFACT_NYX_TOKEN_ANATOMY, pickerSampleArt: true },
  // A coloured artifact's crown is its colour (NEO #74, M20 #131); a
  // colourless artifact's the artifact silver "a" (FDN #677).
  m15artifact: {
    ...M15ARTIFACT,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
    silverBorder: M15_SILVER_BORDER,
  },
  // The station frame (TODO 4.27a; owner rounds 2026-10-13 and 54): Edge of
  // Eternities' Spacecraft and Planets. PipGlyph's own masters — the
  // published m15artifact / m15land masters with the frame field cut clear
  // and the text box at 0.68 (scripts/build-station-frames.mjs) — so the
  // parents' slots, crown, stamp notch and collector line; the picture runs
  // under the whole frame as ONE picture (30 of 30 prints: the art window's
  // rail has the same picture on both sides). The text box is banded into
  // charge tiers (`tiers`; lib/cards/station.ts) and the P/T sits on a
  // drawn plate on one of them: no `pt` slot here. ADDITIONS: new templates
  // no stored card sits on — no bump, no sweep.
  m15station: {
    ...withoutPt(M15ARTIFACT),
    label: "M15 Station (Spacecraft)",
    // The picture runs under the whole frame: an empty tile is bars over
    // nothing (the independent check of #543).
    pickerSampleArt: true,
    underFrameArt: { rect: STATION_ART_RECT, artSlot: STATION_ART_RECT },
    rulesAlignSwitch: false,
    tiers: STATION_INKS,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
  },
  m15stationland: {
    ...withoutPt(M15LAND),
    label: "M15 Station (Planet)",
    pickerSampleArt: true,
    underFrameArt: { rect: STATION_ART_RECT, artSlot: STATION_ART_RECT },
    rulesAlignSwitch: false,
    tiers: STATION_INKS,
    overlays: [{ ...M15_CROWN, keyMap: { c: "l" } }, { ...M15_HOLO_STAMP, keyMap: { c: "l" } }],
    collector: M15_COLLECTOR,
  },
  // The Spacecraft's extended-art dress (TODO 4.27a step 2; EOE #321–355,
  // EOC #27 / #34, TRK #481): the extended-art pack's bars — the art to the
  // side edges between the title bar and the BLACK type bar, white type
  // ink — over the station box. The masters are the published extendedart
  // ones with the station's two cuts (scripts/build-station-frames.mjs:
  // the pack is M15's pixels from row 1320 down, so the box, bands, badges,
  // plate, stamp notch and collector line sit exactly where m15station's
  // do); a colourless Spacecraft's `c` IS the pack's silver artifact frame,
  // so no artifact master key here. ONE picture under the whole frame, from
  // the border's inner edge to the card's sides. The crown is the extended-
  // art band (a colourless legend's the grey C, as on extendedart). An
  // ADDITION: a Variations pick for a Spacecraft, never a default.
  extendedartstation: {
    ...withoutPt(EXTENDEDART),
    label: "Extended Art Station (Spacecraft)",
    pickerSampleArt: true,
    artifactMasterKeys: undefined,
    underFrameArt: { rect: EXTENDED_UNDER_FRAME_RECT, artSlot: EXTENDED_UNDER_FRAME_RECT },
    rulesAlignSwitch: false,
    tiers: STATION_INKS,
    overlays: [EXTENDED_CROWN, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
  },
  // …and its borderless dress (EOC #1 / #2, the Edge of Eternities
  // commanders): the borderless artifact frame — bars with thick rims
  // floating on the art, the black bottom bar and fins, white title and
  // type ink, the floating crown baked into `<key>-legendary` twins — with
  // the station box in place of its dark one (black text, the bands,
  // badges and plate drawn as on every station frame). Its rules slot is
  // M15's, the box being M15's. The stamp's notch and the collector line
  // since TODO 4.9d (the borderless family's, below).
  m15borderlessstation: {
    ...withoutPt(M15BORDERLESSARTIFACT),
    label: "Borderless Station (Spacecraft)",
    rules: M15ARTIFACT.rules,
    crownMasters: true,
    rulesAlignSwitch: false,
    tiers: STATION_INKS,
    // TODO 4.9d: the stamp's arch over the station box and the collector
    // line in the black bottom bar, where EOC #1 / #2 print them.
    overlays: [M15BORDERLESSSTATION_HOLO_STAMP],
    collector: M15_COLLECTOR,
  },
  // The Vehicle frame (TODO 4.5c; owner 2026-09-29: a stored template of
  // its own, for Vehicles only): Card Conjurer's bronze 'Vehicle Frame'
  // where m15artifact has the silver one, under the same bars, box and
  // pinline — so m15artifact's slots, crown (a colourless Vehicle's is the
  // artifact silver "a": DMU #230, NEC #159; a coloured one's its colour,
  // KHM #169), stamp notch and collector line. Its ONE plate is the brown
  // `m15PTV` under every colour key, at M15's plate box, and the digits are
  // WHITE on it (67 of 68 prints read, KLD 2016 → 2026: ink 241–255 on a
  // 75–148 luma face). An ADDITION: a new template no stored card sits on —
  // a Vehicle stored on m15 / m15artifact keeps its frame until its owner
  // picks this one. Its two-colour dress is m15artifact's split — gold
  // bars, the box and the pinline in the two colours — over the bronze
  // frame (owner 2026-10-12; DFT #188–220, NEO #231, MKM #215): ten pair
  // masters, the card's own switch, no hybrid dress. The plate is toned
  // onto the prints' brown (scripts/lib/cc-frames.mjs VEHICLE_PLATE_TONE).
  m15vehicle: {
    ...M15ARTIFACT,
    label: "M15 Vehicle",
    twoColorMasters: ["split"],
    pt: { ...M15ARTIFACT.pt!, plateAssetPathTemplate: "/frames/m15vehicle/pt/{color}.png", colorHex: VEHICLE_PT_INK },
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // The Nyx dress (TODO 4.7; owner decisions A3 / A4, 2026-09-29): the
  // printed ENCHANTMENT frame — Card Conjurer's 'Nyx (Theros)' masters,
  // which are the M15 masters with the frame field redrawn as a starfield
  // (title bar, type bar, text box, pinline and border are M15's own
  // pixels) — so m15's slots, sizes, two-colour dresses (gold-split and
  // hybrid), stamp notch and collector line. Its crown is the Nyx crown
  // band (M15_NYX_CROWN: the regular crown with the starfield strip inside
  // it). The colourless key is the pack's artifact silver starfield (no
  // see-through master: no art under the frame); the plates are m15's.
  // An ADDITION: a new template no stored card sits on — an enchantment
  // stored on m15 keeps its frame until its owner picks this one
  // (lib/creator/card-kinds.ts ENCHANTMENT_DRESSES).
  // The LEVELER frame (TODO 4.5e; owner decisions 2026-12-04): Rise of the
  // Eldrazi's level-up creatures in their 2015 design (DDP 2015 → LCC 2023,
  // 14 black-bordered printings). The masters are the published M15 masters
  // with Card Conjurer's 'Levelers' box drawn over them through its own
  // masks — three bands, two LEVEL arrows, three P/T plates (scripts/lib/
  // cc-frames.mjs, the CC importer) — so M15's title bar, art window, type
  // bar, crown, stamp notch and collector line. The colourless key is the
  // artifact frame (CC's 'a'), so the crown and the notch read `a` there.
  // The text box is `levels` (lib/cards/leveler-layout.ts): three FIXED
  // bands, each band's text laid out on its own rect. No text alignment
  // choice, no nickname plate, no two-colour dress (none printed). A NEW
  // template no stored card sits on: an addition, no bump, no sweep.
  m15leveler: {
    ...M15,
    label: "M15 Leveler",
    ...CC_M15_COST,
    artSlot: CC_M15_ART_SLOT,
    type: { ...M15.type, dy: CC_M15_TYPE_DY },
    rules: {
      ...M15.rules,
      rect: {
        leftPct: (LEVELER.textRects[0].x0 / 1500) * 100,
        topPct: (LEVELER.textRects[0].y0 / 2100) * 100,
        widthPct: ((LEVELER.textRects[0].x1 - LEVELER.textRects[0].x0) / 1500) * 100,
        heightPct: ((LEVELER.textRects[0].y1 - LEVELER.textRects[0].y0) / 2100) * 100,
      },
      sizePct: rulesPxToPct(LEVELER.ceilingPx),
    },
    pt: LEVELER_PT,
    levels: LEVELER_INKS,
    rulesAlignSwitch: false,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
  },
  // The MUTATE frame (TODO 4.7's mutate; owner 2026-12-04, 13 answers):
  // Ikoria's 2020 design (IKO, C20, the Ikoria promos, PL22, DMC, MOC — 60
  // paper printings). PipGlyph's own masters, the published M15 masters with
  // a see-through type bar, a see-through band at the top of the text box
  // and the box's top edge again under it (scripts/build-mutate-frames.mjs),
  // so M15's title bar, art window, type bar, plates, crown, stamp notch,
  // collector line and gold-split pairs (IKO's two-colour uncommons print
  // M15's dress). The picture is ONE picture under the window and the
  // see-through bars (MUTATE_UNDER_ART_RECT). The text box is `mutate` (lib/cards/
  // mutate-layout.ts): the first line — the Mutate line — in the band, the
  // rest in the box, at ONE size capped at print's usual 62 px (owner answer
  // 6). The colourless key is the artifact frame (answer 8), so the crown and
  // the notch read `a` there. No text alignment choice. A creature's dress
  // of m15 (KIND_SKIN_VARIANTS.creature, lib/creator/card-kinds.ts; the
  // follow, lib/creator/mutate-follow.ts); a NEW template no stored card
  // sits on: an addition, no bump, no sweep.
  m15mutate: {
    ...M15,
    label: "M15 Mutate",
    ...CC_M15_COST,
    artSlot: CC_M15_ART_SLOT,
    underFrameArt: { rect: MUTATE_UNDER_ART_RECT, artSlot: MUTATE_UNDER_ART_RECT },
    type: { ...M15.type, dy: CC_M15_TYPE_DY },
    rules: {
      ...M15.rules,
      rect: {
        leftPct: (MUTATE.textRects[1].x0 / 1500) * 100,
        topPct: (MUTATE.textRects[1].y0 / 2100) * 100,
        widthPct: ((MUTATE.textRects[1].x1 - MUTATE.textRects[1].x0) / 1500) * 100,
        heightPct: ((MUTATE.textRects[1].y1 - MUTATE.textRects[1].y0) / 2100) * 100,
      },
      sizePct: rulesPxToPct(MUTATE.ceilingPx),
    },
    mutate: { textColorHex: INK_DARK },
    rulesAlignSwitch: false,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // The PROTOTYPE frame (TODO 4.7, the roadmap's block 20; owner decisions
  // 2026-12-04): The Brothers' War's prototype creatures (BRO 2022, MH3
  // 2024). The masters are the published m15artifact/c with Card Conjurer's
  // prototype band and plate over it, toned onto print (scripts/build-
  // prototype-frames.mjs) — so M15 artifact's title bar, art window, type
  // bar, cost row, main plate (the artifact's silver one under every band:
  // PROTOTYPE_PT), crown, stamp notch and collector line; the crown and the
  // notch are the artifact's (`a`) under every band, as the frame is. The
  // keys are the BAND's colour (the card's colour: the prototype cost's —
  // owner decision 3); `c` is the artifact frame with no band (never
  // offered). The band is `prototype` (lib/cards/prototype-layout.ts); the
  // box under it is the plain rules box, print's 62 px its ceiling (owner
  // decision 13). No text alignment choice, no nickname plate, no
  // two-colour dress (owner decision 9; none printed). A NEW template no
  // stored card sits on: an addition, no bump, no sweep.
  prototype: {
    ...M15ARTIFACT,
    label: "Prototype",
    rules: {
      ...M15.rules,
      rect: {
        leftPct: (PROTOTYPE.box.x0 / 1500) * 100,
        topPct: (PROTOTYPE.box.y0 / 2100) * 100,
        widthPct: ((PROTOTYPE.box.x1 - PROTOTYPE.box.x0) / 1500) * 100,
        heightPct: ((PROTOTYPE.box.y1 - PROTOTYPE.box.y0) / 2100) * 100,
      },
      sizePct: rulesPxToPct(RULES_SIZE_PX.prototype),
    },
    pt: PROTOTYPE_PT,
    prototype: PROTOTYPE_INKS,
    rulesAlignSwitch: false,
    overlays: [
      { ...M15_CROWN, keyMap: { w: "a", u: "a", b: "a", r: "a", g: "a", m: "a", c: "a" } },
      { ...M15_HOLO_STAMP, keyMap: { w: "a", u: "a", b: "a", r: "a", g: "a", m: "a", c: "a" } },
    ],
    collector: M15_COLLECTOR,
  },
  m15nyx: {
    ...M15,
    label: "M15 Nyx",
    ...CC_M15_COST,
    artSlot: CC_M15_ART_SLOT,
    type: { ...M15.type, dy: CC_M15_TYPE_DY },
    pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15nyx/pt/{color}.png" },
    overlays: [{ ...M15_NYX_CROWN, keyMap: { c: "a" } }, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split", "hybrid"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // The Universes Beyond frames (TODO 4.25; owner 2026-10-13, roadmap Q5:
  // three frames of their own, reached by a pick or an import only): Card
  // Conjurer's accurate 'Universes Beyond' pack, which is the accurate M15
  // pack's geometry, masks and text layout with smooth streaked art — so
  // each entry is its M15 twin's profile (slots, sizes, art window, pair
  // dresses, collector line) with the UB masters, the pack's own smooth
  // plates, the UB crown band and the TRIANGLE stamp's notch
  // (M15UB_HOLO_STAMP). ADDITIONS: new templates no stored card sits on.
  // The colourless SPELL master is print's SEE-THROUGH frame (owner Round
  // 57, decision 3; ACR #1, FIN #2, WHO #9): the accurate pack's
  // see-through colourless frame with the Universes Beyond paper
  // (scripts/lib/cc-frames.mjs UB_SEE_THROUGH_LAYERS) — m15/c's alpha value
  // for value, so the art is drawn under the frame for `c` exactly as m15
  // draws it (underFrameArt on UNDER_FRAME_RECT), crowned in the colourless
  // crown and notched in its own white rim. The artifact and land frames
  // keep their opaque colourless masters.
  m15ub: {
    ...M15,
    label: "M15 Universes Beyond",
    ...CC_M15_COST,
    artSlot: CC_M15_ART_SLOT,
    type: { ...M15.type, dy: CC_M15_TYPE_DY },
    pt: { ...M15.pt!, plateAssetPathTemplate: "/frames/m15ub/pt/{color}.png" },
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"] },
    overlays: [UB_CROWN, M15UB_HOLO_STAMP],
    twoColorMasters: ["split", "hybrid"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  m15ubartifact: {
    ...M15ARTIFACT,
    label: "M15 Universes Beyond Artifact",
    pt: { ...M15ARTIFACT.pt!, plateAssetPathTemplate: "/frames/m15ubartifact/pt/{color}.png" },
    overlays: [{ ...UB_CROWN, keyMap: { c: "a" } }, { ...M15UB_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // The Universes Beyond Vehicle (TODO 4.25 follow-up, owner approval
  // 2026-12-07): the pack's bronze 'Vehicle Frame' where m15ubartifact has
  // its silver one, under the same bars, box and pinline — so
  // m15ubartifact's slots, crown (a colourless Vehicle's the artifact
  // silver "a", as m15vehicle's), triangle notch and collector line — and
  // the pack's ONE brown plate (`m15/ub/pt/v.png`) under every colour key
  // with WHITE digits, as m15vehicle draws m15PTV: 44 plain printings, 40K
  // 2022 → FIN 2025. Its two-colour dress is m15ubartifact's split over the
  // bronze frame (ACR #58 Jackdaw), no hybrid. An ADDITION: a new template
  // no stored card sits on.
  m15ubvehicle: {
    ...M15ARTIFACT,
    label: "M15 Universes Beyond Vehicle",
    pt: { ...M15ARTIFACT.pt!, plateAssetPathTemplate: "/frames/m15ubvehicle/pt/{color}.png", colorHex: VEHICLE_PT_INK },
    overlays: [{ ...UB_CROWN, keyMap: { c: "a" } }, { ...M15UB_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // A land creature (Dryad Arbor's kind) draws the spell frame's plates.
  m15ubland: {
    ...M15LAND,
    label: "M15 Universes Beyond Land",
    pt: { ...M15LAND.pt!, plateAssetPathTemplate: "/frames/m15ub/pt/{color}.png" },
    overlays: [{ ...UB_CROWN, keyMap: { c: "l" } }, { ...M15UB_HOLO_STAMP, keyMap: { c: "l" } }],
    twoColorMasters: ["split"],
    twoColorForLands: true,
    collector: M15_COLLECTOR,
    nickname: NICKNAME_LAND_SLOT,
  },
  // The borderless frame's crown (TODO 4.6f, wave 2a) is CC's FLOATING crown
  // baked into `<key>-legendary` masters (crownMasters — an overlay can't
  // erase the title-bar ring CC erases under it), and its two-colour dress
  // the pinline-only split (`<pair>.png`: the gold M frame, the pinline
  // lerped between the pair's frames — FRA #376 / #377, HOB #213, TLA #306,
  // BLC #86, MH2 #321, FRA #461). Declared on the two entries only, never on
  // M15BORDERLESS, which the land dress spreads (its pairs are its own:
  // 4.56, below) — opt-in per card, so no stored card changes. A hybrid
  // cost prints the same split pinline over GREY bars (2X2 #374 / #385, SPG
  // #142 / #144, ECL #292–296: Card Conjurer's 'Land Frame' bars for a
  // hybrid pair), so m15borderless draws print's hybrid dress too
  // (`<pair>-h.png`, the grey plate `pt/c` = the pack's colourless plate).
  //
  // The holofoil stamp and the collector line (TODO 4.9d, owner Round 66):
  // every borderless print has both — the arch over the oval
  // (M15BORDERLESS_HOLO_STAMP, our own lifted pinline) and the two lines in
  // the black bottom bar exactly where the bordered frame prints them
  // (M15_COLLECTOR, white on the black). Additions, opt-in per card.
  //
  // The nickname plate (TODO 6.3a): print's borderless plate under the
  // floating pill, opt-in per card (NICKNAME_BORDERLESS_SLOT) — on the
  // three entries here, never on M15BORDERLESS, which the dresses spread.
  m15borderless: {
    ...M15BORDERLESS,
    crownMasters: true,
    twoColorMasters: ["split", "hybrid"],
    overlays: [M15BORDERLESS_HOLO_STAMP],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_BORDERLESS_SLOT,
  },
  // The artifact dress: the same crowned twins and split pairs (its
  // colourless twin wears CC's artifact crown on the artifact frame); a
  // hybrid artifact falls back to the split, like m15artifact. Its `m`
  // tick's references print this pinline split (frame-references.json).
  m15borderlessartifact: {
    ...M15BORDERLESSARTIFACT,
    crownMasters: true,
    twoColorMasters: ["split"],
    overlays: [{ ...M15BORDERLESS_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_BORDERLESS_ARTIFACT_SLOT,
  },
  // The light box (TODO 4.37): the oval stamp's notch lifted from its own
  // masters (M15BORDERLESSLIGHT_HOLO_STAMP: the light bevel and the
  // colour's pinline arched over the oval, as SLD #722 / #1156 / #1157
  // print it) and the collector line in the black bottom bar. No crown and
  // no two-colour dress: no light-box print wears either (the crowned and
  // two-colour light fronts — none on Scryfall, 2026-11-30). Additions,
  // opt-in per card.
  m15borderlesslight: {
    ...M15BORDERLESSLIGHT,
    overlays: [M15BORDERLESSLIGHT_HOLO_STAMP],
    collector: M15_COLLECTOR,
  },
  // The borderless land's two-colour dress (TODO 4.56): ten pair masters
  // `<pair>.png` — the grey 'Land Frame' bars with the pinline AND the text
  // box split between the two colours across one ramp (39→61 %W), as MID
  // #281, OTJ #304, the RVR shocks and the MKM surveil lands print
  // (scripts/lib/cc-frames.mjs borderlessLandLayers with a letter pair).
  // Its pairs are a land's (twoColorForLands, like m15land), and the kind
  // gate keeps every other kind off the frame. Opt-in per card: a stored
  // two-colour land on this frame keeps the gold `m` master until its owner
  // switches the two-colour frame on. No crown (the frame has no crowned
  // twins: the crowned and nicknamed two-colour prints stay `nearest`). The
  // stamp's notch over its own masters and the collector line since TODO
  // 4.9d.
  m15borderlessland: {
    ...M15BORDERLESSLAND,
    twoColorMasters: ["split"],
    twoColorForLands: true,
    overlays: [M15BORDERLESSLAND_HOLO_STAMP],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_BORDERLESS_LAND_SLOT,
  },
  // The borderless walkers' stamp and collector line (TODO 4.9d, owner
  // Round 70: "Build them next"): the window's arch over the oval
  // (M15BORDERLESSPW_HOLO_STAMP, our own lift of each master's outline and
  // rim — the tall twin's masters hold the same pixels there) and the two
  // lines in the black bottom bar where the bordered walker prints them,
  // the © slot always on line 2 beside the loyalty shield the master draws
  // (M15PW_COLLECTOR). Additions, opt-in per card.
  //
  // The nickname plate (TODO 6.3c): 6.3a's plate under the walkers' higher
  // pill (NICKNAME_BORDERLESS_WALKER_SLOT), opt-in per card.
  m15borderlesspw: { ...M15BORDERLESSPW, overlays: [M15BORDERLESSPW_HOLO_STAMP], collector: M15PW_COLLECTOR, nickname: NICKNAME_BORDERLESS_WALKER_SLOT },
  m15borderlesspwtall: { ...M15BORDERLESSPWTALL, overlays: [M15BORDERLESSPW_HOLO_STAMP], collector: M15PW_COLLECTOR, nickname: NICKNAME_BORDERLESS_WALKER_SLOT },
  // The transform bodies (TODO 5.1a): each declares its `dfc` on its own
  // profile; the collector line (4.9b) on the entries here, like every
  // other — both faces print the card's one line (D8). The legendary crown
  // and the two-colour pairs (TODO 5.1d) on the entries here too, opt-in
  // per card as on m15: the crown cut round the well (the icon rider drawn
  // after it), its colourless key the artifact stand-in's silver (`c` →
  // `a`) or, on the land front, the land grey (`c` → `l`); the split pair
  // masters on every spell face — the prints split a BACK's rings and box
  // over its gold bars as the front's (MOM #43 G|W, MID #218 W|U, MID #246
  // R|G) — never on the land pair (no two-colour land face in print), and
  // no crown on the ▼ land back (no legendary land back was printed on this
  // frame: LCI's and XLN's are the parchment back, SLX #9's the 2016–22
  // one). No holoStamp here.
  m15dfcfront: { ...M15DFCFRONT, collector: M15_COLLECTOR, overlays: [{ ...DFC_CROWN_LEFT, keyMap: { c: "a" } }, DFC_ICON_RIDER], twoColorMasters: ["split"] },
  m15dfcback: { ...M15DFCBACK, collector: M15_COLLECTOR, overlays: [{ ...DFC_CROWN_RIGHT, keyMap: { c: "a" } }], twoColorMasters: ["split"] },
  m15dfcbackleft: { ...M15DFCBACKLEFT, collector: M15_COLLECTOR, overlays: [{ ...DFC_CROWN_LEFT, keyMap: { c: "a" } }, DFC_ICON_RIDER], twoColorMasters: ["split"] },
  m15dfclandfront: { ...M15DFCLANDFRONT, collector: M15_COLLECTOR, overlays: [{ ...DFC_CROWN_LEFT, keyMap: { c: "l" } }, DFC_ICON_RIDER] },
  m15dfclandback: { ...M15DFCLANDBACK, collector: M15_COLLECTOR },
  // The transform planeswalker bodies (TODO 5.13b): M15PW's collector line
  // (opt-in) on every face, the holofoil stamp's notch on the FRONT (INR
  // #197 and ECL #61 print it; a back never does), the icon rider in the
  // left well (none on the ▼ back: the ▼ is the master's). No crown (the
  // walker frame has none yet). They spread M15PW, never the m15pw entry —
  // and declare their OWN pairs (TODO 5.13g, 2026-12-10): the split dress
  // alone (`<template>/<pair>`: the body's gold master with its rim split,
  // the first colour round the left well, the second round the notch and
  // the ▼ well — every two-colour walker DFC face prints gold: SOI / MID /
  // V17 / INR Arlinn, INR / V17 Garruk, MH3's five, MOM Teferi; a back has
  // no cost, so never the hybrid dress, and no hybrid walker front was
  // printed), each pair's own shield (`pairPlates`: the front's
  // m15pwdfcfront/loyalty/<pair>, a back's m15pw/loyalty/<pair> — its cut to
  // the byte) and the front's pair notches (DFC_WALKER_HOLO_STAMP). Opt-in
  // per card (FrameStyle.twoColor); a pair rides the body's `m` tick.
  m15pwdfcfront: { ...M15PWDFCFRONT, overlays: [DFC_WALKER_ICON_RIDER, DFC_WALKER_HOLO_STAMP], collector: M15PW_COLLECTOR, twoColorMasters: ["split"], pairPlates: true },
  m15pwdfcbackspark: { ...M15PWDFCBACKSPARK, overlays: [DFC_WALKER_ICON_RIDER], collector: M15PW_COLLECTOR, twoColorMasters: ["split"], pairPlates: true },
  m15pwdfcbackleft: { ...M15PWDFCBACKLEFT, overlays: [DFC_WALKER_ICON_RIDER], collector: M15PW_COLLECTOR, twoColorMasters: ["split"], pairPlates: true },
  m15pwdfcback: { ...M15PWDFCBACK, collector: M15PW_COLLECTOR, twoColorMasters: ["split"], pairPlates: true },
  // The Ixalan parchment land back (TODO 5.8): M15's collector line; no crown
  // (no legendary parchment back prints one), no pairs (a two-colour card's
  // land taps for any colour and prints gold), no stamp (never on a back).
  ixalanlandback: { ...IXALANLANDBACK, collector: M15_COLLECTOR },
  // The modal bodies (TODO 5.1b): the collector line as every M15 face; the
  // crown cut round the housing and the pairs (5.1d) on the spell faces —
  // the front draws both dresses (STX #149 / MSH #219 the split, MH3's ten
  // hybrid fronts the hybrid), the back the split (STX #149's back, MSH's
  // crowned pair backs); the land pair draws neither (no print). Their `c`
  // is the SEE-THROUGH colourless frame (TODO 5.11a, STX #6 Wandering
  // Archaic: m15/c's field, bars and box with the modal housing and strip —
  // PipGlyph's composite, scripts/build-mdfc-colourless-frames.mjs), so the
  // art is drawn under the frame for `c` as m15 draws it; a colourless
  // ARTIFACT face still wears the opaque artifact master `a`
  // (artifactMasterKeys), which draws no under-frame layer. The crown keeps
  // its `c` → `a` band (no legendary colourless non-artifact modal face was
  // printed).
  m15mdfcfront: {
    ...M15MDFCFRONT,
    collector: M15_COLLECTOR,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"] },
    overlays: [{ ...MDFC_CROWN, keyMap: { c: "a" } }, MDFC_STRIP_RIDER_FRONT],
    twoColorMasters: ["split", "hybrid"],
  },
  m15mdfcback: {
    ...M15MDFCBACK,
    collector: M15_COLLECTOR,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"] },
    overlays: [{ ...MDFC_CROWN, keyMap: { c: "a" } }, MDFC_STRIP_RIDER_BACK],
    twoColorMasters: ["split"],
  },
  m15mdfclandfront: { ...M15MDFCLANDFRONT, collector: M15_COLLECTOR, overlays: [MDFC_STRIP_RIDER_LAND_FRONT] },
  m15mdfclandback: { ...M15MDFCLANDBACK, collector: M15_COLLECTOR, overlays: [MDFC_STRIP_RIDER_LAND_BACK] },
  // The modal walker bodies (TODO 5.13c): m15pw's entry — the see-through
  // colourless walker as ONE picture under the frame, its collector line
  // with the © slot on line 2 — with the plain modal bodies' strip riders
  // (the strip's pixels inside the rider cut are theirs: the published
  // pieces lie on these masters 1:1). No stamp, no crown. The split PAIRS
  // (TODO 5.13g): the m15pw gold-split pair with the modal pair master's
  // gold housing (its rim band the first colour, as KHM #114 Tibalt prints
  // it) and gold strip — so the strip rider's own key on a pair is `m`
  // (mdfcStripOwnKey) and the other face's colour draws over it — each
  // pair's shield m15pw's (`pairPlates`). No hybrid dress (none printed).
  m15pwmdfcfront: {
    ...M15PWMDFCFRONT,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: UNDER_FRAME_RECT },
    overlays: [MDFC_STRIP_RIDER_FRONT],
    collector: M15PW_COLLECTOR,
    twoColorMasters: ["split"],
    pairPlates: true,
  },
  m15pwmdfcback: {
    ...M15PWMDFCBACK,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: UNDER_FRAME_RECT },
    overlays: [MDFC_STRIP_RIDER_BACK],
    collector: M15PW_COLLECTOR,
    twoColorMasters: ["split"],
    pairPlates: true,
  },
  // The borderless double-faced bodies (TODO 5.7): m15borderless's crowned
  // twins and split pairs, grafted (scripts/lib/dfc-borderless.mjs).
  // The nickname plate (TODO 6.3c) on the two FRONTS: 6.3a's plate and
  // crown cut under their pill (NICKNAME_BORDERLESS_DFC_FRONT_SLOT), opt-in
  // per card — and since TODO 6.3b on the two BACKS, which print the back
  // face's OWN nickname (`back_face.nickname`) under the card's one switch
  // (NICKNAME_BORDERLESS_DFC_BACK_SLOT).
  m15borderlessdfcfront: { ...M15BORDERLESSDFCFRONT, crownMasters: true, twoColorMasters: ["split"], nickname: NICKNAME_BORDERLESS_DFC_FRONT_SLOT },
  m15borderlessdfcback: {
    ...M15BORDERLESSDFCBACK,
    crownMasters: true,
    twoColorMasters: ["split"],
    nickname: NICKNAME_BORDERLESS_DFC_BACK_SLOT,
  },
  m15borderlessmdfcfront: {
    ...M15BORDERLESSMDFCFRONT,
    crownMasters: true,
    twoColorMasters: ["split"],
    overlays: [MDFC_BORDERLESS_STRIP_RIDER_FRONT],
    nickname: NICKNAME_BORDERLESS_DFC_FRONT_SLOT,
  },
  m15borderlessmdfcback: {
    ...M15BORDERLESSMDFCBACK,
    crownMasters: true,
    twoColorMasters: ["split"],
    overlays: [MDFC_BORDERLESS_STRIP_RIDER_BACK],
    nickname: NICKNAME_BORDERLESS_DFC_BACK_SLOT,
  },
  // The snow frame (TODO 4.6f, wave 2c; owner round 20, 2026-10-01, option
  // A): the STANDARD crown band over the snow bars — KHM #224 / #223 / #230,
  // J22 #12, PH19 #5 print the standard crown's shape and registration
  // (the snow pack's title bar sits where the M15 pack's does, row for row)
  // with a speckled texture; a colourless snow card's master is CC's snow
  // ARTIFACT frame, so its crown is the artifact silver "a" — and the
  // white-bar split pairs (m15snow/<pair>: the gold snow body and plate,
  // white bars, the split pinline and box; no hybrid snow print exists).
  // Declared on the entry, never on M15SNOW / M15. Its bars are M15's
  // pixels (the colourless one's the grey 223,224,224 of m15/c's bar), so
  // the stamp's notch (TODO 4.9c) is M15's, keyed the same.
  m15snow: {
    ...M15SNOW,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, M15_HOLO_STAMP],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SLOT,
  },
  // Devoid draws neither (owner round 20, 2026-10-01, option (i): no crown —
  // the one crowned devoid printing, M3C #4, is the see-through Eldrazi
  // frame with gold bars, not this patterned frame; and no pairs — every
  // two-colour devoid printing, BFZ #199–207, OGW #148–150, MH3 #177 / #204
  // / #206 / #208 and their reprints, prints the UNIFORM gold devoid frame,
  // the `m` master this entry already draws: measured 2026-10-02 on eight of
  // them, the title ring reads gold (R − B 65–119) at every x; the registry
  // imports them exact, lib/scryfall/frame-signatures.ts GOLD_PAIR_TEMPLATES).
  // Every devoid master's bar is the colourless grey (223,224,225), so its
  // stamp notch (TODO 4.9c) is the grey one whatever the card's colour.
  m15devoid: {
    ...M15DEVOID,
    overlays: [{ ...M15_HOLO_STAMP, keyMap: { w: "c", u: "c", b: "c", r: "c", g: "c", m: "c" } }],
    collector: M15_COLLECTOR,
  },
  // CC's colourless planeswalker is see-through like m15/c (body α ≈ 180,
  // a translucent type bar; DOM #1 Karn, M21 #1 Ugin show the art through
  // it): the art runs under the whole frame for "c" (TODO 4.17b, layout v35)
  // as ONE picture — the window drawn in the under-frame rect too. Its body
  // is translucent from the border to the window and has no outline down
  // the ability box, so M15PW's slot (5 px into the silver) and a second,
  // separately cropped layer met in a seam the frame showed all round
  // (x ≈ 100 / 1397, y ≈ 207; the art-window check's seam rule). The window
  // shows ~14 % more of the picture's zoom than on the coloured walkers
  // (a 1959 px cover height, not 1716).
  // …and its collector line through M15's slot (4.9b: DOM #1 prints the
  // lines at M15's positions; the loyalty shield counts as a stat plate —
  // and is part of the master, so the © slot is always on line 2:
  // M15PW_COLLECTOR).
  // …and the stamp's notch through its own piece (M15PW_HOLO_STAMP, 4.9c).
  // …and the two-colour pair masters (the walker pairs, the prerequisite of
  // TODO 5.13g; 2026-12-09), both of print's dresses on the 316 two-colour
  // 2015-frame walker printings: gold-split `<pair>` — the gold master with
  // its RIM (the band round the bars, down the window and the ability box)
  // in the pair's two colours, the first on the left — and hybrid
  // `<pair>-h` (WAR #227–236: every coloured pip hybrid) — the frame field
  // split too and GREY bars. The rim splits steeper than M15's pinline
  // (PAIR_RAMPS.walkerRim, 44.5 → 56.25 %W). Each pair paints its OWN
  // shield (`pairPlates`: loyalty/<pair>.png, cut out of the pair master —
  // its edge holds the second colour's rim), and a rare's stamp notch rides
  // the split (m15pwholostamp/<pair>). Opt-in per card (FrameStyle.twoColor):
  // declaring it changes no stored card; a pair rides the `m` tick.
  m15pw: {
    ...M15PW,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: UNDER_FRAME_RECT },
    overlays: [M15PW_HOLO_STAMP],
    collector: M15PW_COLLECTOR,
    twoColorMasters: ["split", "hybrid"],
    pairPlates: true,
  },
  // Its tall twin (TODO 4.7's tall walker): the same see-through colourless
  // master (the pack's artifact frame, α ≈ 166) under one picture, the
  // collector line on m15pw's rows, and its own stamp notch — the bar under
  // it is m15pw's on every colour but the colourless walker's cooler silver
  // (M15PWTALL_HOLO_STAMP). Additions, opt-in per card.
  m15pwtall: {
    ...M15PWTALL,
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: UNDER_FRAME_RECT },
    overlays: [M15PWTALL_HOLO_STAMP],
    collector: M15PW_COLLECTOR,
  },
  // The extended-art walker (TODO 4.5b b2): its own stamp notch and m15pw's
  // collector line — PUMA #U2 / #U10 print both (the oval in the notch,
  // "U02/040 S" over "UMA★EN" on the 2015 line). Additions, opt-in per card.
  // Its colourless key is the pack's OPAQUE 'Colorless Frame' (owner
  // 2026-09-29), so no art runs under the frame; no crown, no pairs (none
  // printed), no nickname plate (m15pw has none).
  extendedartpw: {
    ...EXTENDEDARTPW,
    overlays: [EXTENDEDARTPW_HOLO_STAMP],
    collector: M15PW_COLLECTOR,
  },
  // The white border (TODO 4.30b; `whiteBorder`, opt-in per card —
  // FrameStyle.border): Unlimited's, on these two PROFILES entries only
  // (never the AGCLASSIC base ALPHALAND spreads). Its line is outside the
  // frame and the frame moves 6 px down on a white card (ALPHA_WHITE_BORDER);
  // the © slot is on the border, so it takes the dark ink there
  // (ALPHA_COPYRIGHT.whiteBorderInkHex).
  agclassic: { ...AGCLASSIC, whiteBorder: ALPHA_WHITE_BORDER },
  alphaland: { ...ALPHALAND, whiteBorder: ALPHA_WHITE_BORDER },
  // CC's colourless battle frame is see-through (layout v43, TODO 4.21b;
  // owner decision 2026-09-29; MOM #1 Invasion of Ravnica): its name pill,
  // type bar and text box are translucent (α 190–250) from the border down
  // to the bottom border at 1432 px. The art runs under the whole frame for
  // "c" in the LANDSCAPE rect — never the portrait UNDER_FRAME_RECT — and
  // the window draws in the same rect: ONE picture (the full-art window
  // has no outline to hide a second crop's seam on, and the profile's art
  // slot is that rect on every colour already). The art-window check holds
  // the rect to every see-through pixel of the master.
  // The battle's back (TODO 5.5): a battle is the FRONT of a transform card
  // whose back — optional, `dfc.battle` — is the portrait ▼ back; the front
  // prints the back's P/T in the master's tab (BATTLE_REVERSE_PT).
  battle: {
    ...BATTLE,
    underFrameArt: { rect: BATTLE_ART_RECT, colors: ["c"], artSlot: BATTLE_ART_RECT },
    dfc: { layout: "transform", role: "front", well: "left", battle: true },
    reversePt: BATTLE_REVERSE_PT,
  },
  // TODO 4.6f (owner 2026-11-25): the legendary crown (SAGA_CROWN: the
  // m15crown band with its arms faded onto the masters' pinline — DSK #75,
  // PH18 #4) and the two-colour pair masters, gold-split only (the gold
  // frame and bars, the pinline and the text box's paper split, the ribbon
  // in its two colours with the pack's dark pinstripe on the seam — KHM
  // #201–234, WOE #200; no hybrid saga was printed) — each opt-in per card,
  // so no stored card changes by them.
  saga: { ...SAGA, twoColorMasters: ["split"], overlays: [SAGA_CROWN] },
  // The TEXTURED saga (TODO 4.5d): the saga's profile on Card Conjurer's
  // 'Nyx Frames' saga masters (the same geometry, the frame field a
  // starfield) — the gold-split pairs as printed (EOC #52, MSH #203, TRC
  // #83 …; opt-in per card), and NO crown: no legendary textured saga is
  // printed (Scryfall 2026-11-30).
  saganyx: { ...SAGA, label: "Saga (textured)", twoColorMasters: ["split"] },
  // The double-faced saga's front (TODO 5.5 (b)): see SAGADFCFRONT.
  sagadfcfront: SAGADFCFRONT,
  // …and its back (TODO 5.5 (b), PR 2): see SAGADFCBACK.
  sagadfcback: SAGADFCBACK,
  // The saga creature (TODO 4.5d): see SAGACREATURE. FIN's summons are
  // Universes Beyond: the TRIANGLE stamp on every rarity (51 of 51
  // printings, Scryfall's security_stamp; the notch pieces fit the body's
  // bar, which is m15nyx's — M15's — pixel for pixel at their feet), `c`
  // on the artifact silver's piece as m15nyx's; and the collector line on
  // M15's rows (the body's foot is M15's). Opt-in per card like every
  // frame's pieces.
  sagacreature: {
    ...SAGACREATURE,
    overlays: [{ ...M15UB_HOLO_STAMP, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
  },
  // …and its double-faced BACK (TODO 4.5d, part B): see SAGACREATUREDFCBACK.
  // The legendary crown — the Nyx crown cut round the ▼ well, as six of the
  // eight printed backs wear it (M15_NYX_DFC_CROWN_RIGHT; `c` on the silver
  // `a`) — and the collector line on M15's rows, as every printed back sets
  // it (FIN #16's "R 0016 FFXVI / FIN • EN"); both opt-in per card. No stamp
  // (never on a back face), no pairs.
  sagacreaturedfcback: {
    ...SAGACREATUREDFCBACK,
    overlays: [{ ...M15_NYX_DFC_CROWN_RIGHT, keyMap: { c: "a" } }],
    collector: M15_COLLECTOR,
  },
  // TODO 4.26: the spell's page in its own colour (ADVENTURE_PAGE), opt-in
  // per card (frame_style.partColor).
  // TODO 4.6f (owner 2026-11-22): the legendary crown (ADVENTURE_CROWN: the
  // m15crown band with its arms faded onto the masters' pinline) and the
  // two-colour pair masters in both dresses — the gold-split `<pair>` (the
  // gold frame and bars, each storybook page and the pinline split: MKM
  // #212, MH3 #196) and the hybrid `<pair>-h` (the two frames split, grey
  // bars, the spell's page grey, the right page and pinline split, the grey
  // plate: ELD #212, HOB #166) — each opt-in per card, so no stored card
  // changes by them. A pair master paints its own pair's pages, so a spell
  // of the creature's pair draws no page over it (resolveFrameOverlays).
  adventure: { ...ADVENTURE, twoColorMasters: ["split", "hybrid"], overlays: [ADVENTURE_CROWN, ADVENTURE_PAGE] },
  // The Prepare frame (TODO 4.27): M15's crown over its M15 title bar
  // (SOS #170 Abigale, #198 Kirol … print it), opt-in per card like m15's;
  // the colourless key is the artifact frame, so its crown is the
  // artifact's.
  // TODO 4.26: the two-colour Prepare (M15's pair masters with the page,
  // both dresses) and the spell's page in its own colour (PREPARE_PAGE).
  // TODO 4.27b: the holofoil stamp's notch (PREPARE_HOLO_STAMP) and the
  // collector line — SOS / FRA / SOC set both lines on M15's rows, as the
  // set's plain M15 cards (line 1's ink 1965–1989, line 2's 1999–2028, from
  // x 98, the © line ending at 1396–1397 on all 22 measured) — each opt-in
  // per card, so no stored card changes by them.
  prepare: {
    ...PREPARE,
    twoColorMasters: ["split", "hybrid"],
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, PREPARE_PAGE, PREPARE_HOLO_STAMP],
    collector: M15_COLLECTOR,
  },
  // The Omen frame (TODO 4.27): the spell's page in its own colour
  // (OMEN_PAGE: TDM #178 and the other Stormbroods print it), the holofoil
  // stamp's notch (OMEN_HOLO_STAMP: every rare) and the collector line (TDM
  // sets both lines on M15's rows — TDM #21 / #136 against #3 / #150) — each
  // opt-in per card, so no stored card changes by them. M15's crown too
  // (opt-in; no Omen is legendary in print — the Prepare frame's choice), the
  // colourless key the artifact frame, its crown the artifact's. No pair
  // masters: no two-colour Omen creature is printed (a gold creature wears
  // `m`).
  omen: {
    ...OMEN,
    overlays: [{ ...M15_CROWN, keyMap: { c: "a" } }, OMEN_PAGE, OMEN_HOLO_STAMP],
    collector: M15_COLLECTOR,
  },
  // …and its extended-art dress (TODO 4.27b): the extended-art crown, the
  // Prepare frame's page overlays and notch (its lower half is the Prepare
  // master's pixels), the collector line on the same rows (SOS #309, #318,
  // SOC #63, FRA #425 measured with the plain ones). A Variations pick of
  // the Prepare kind, never a default.
  extendedartprepare: {
    ...EXTENDEDARTPREPARE,
    twoColorMasters: ["split", "hybrid"],
    overlays: [EXTENDED_CROWN, PREPARE_PAGE, PREPARE_HOLO_STAMP],
    collector: M15_COLLECTOR,
  },
  // CC's colourless flip frame is see-through (layout v38, TODO 4.21a; owner
  // decision 2026-09-29): bars at α 191–248, the body between the border and
  // the pinline clear, a 15 px opaque pinline round the window — the art
  // runs under the frame for "c" from the border's inner edge (4.17a's
  // rect), the window's own crop meeting it on that pinline.
  flip: { ...FLIP, underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"] } },
  // TODO 4.26: each half in its own colour (SPLIT_PART_SEAM,
  // AFTERMATH_PART_SEAM).
  split: { ...SPLIT, partColorSeam: SPLIT_PART_SEAM },
  // The split frame's fuse dress (TODO 4.7's fuse): split's seam, and the
  // fuse bar fading across it (FUSE_BAR_FADE_SLOTS). No crown, stamp or
  // collector line, as split declares none.
  fuse: { ...FUSE, partColorSeam: SPLIT_PART_SEAM, overlays: FUSE_BAR_FADE_SLOTS },
  aftermath: { ...AFTERMATH, partColorSeam: AFTERMATH_PART_SEAM },
  // The Room (TODO 4.27): its own derivation of the split masters, each
  // door in its own colour past the gutter's seam, the rims fading from one
  // door's colour into the other's across it (ROOM_RIM_FADE_SLOTS, layout
  // v83). Room PR 2's additions (opt-in per card): the holofoil stamp's
  // notch on the left border (ROOM_HOLO_STAMP) and the collector line down
  // it (ROOM_COLLECTOR: M15's, turned).
  room: { ...ROOM, partColorSeam: ROOM_PART_SEAM, collector: ROOM_COLLECTOR, overlays: [...ROOM_RIM_FADE_SLOTS, ROOM_HOLO_STAMP] },
  // …and its borderless dress (TODO 4.27, Room PR 2b): the same seam, rim
  // ramp, stamp and collector line — its masters keep the Room's rims and
  // left border to the byte where those pieces draw.
  m15borderlessroom: {
    ...M15BORDERLESSROOM,
    partColorSeam: ROOM_PART_SEAM,
    collector: ROOM_COLLECTOR,
    overlays: [...ROOM_RIM_FADE_SLOTS, ROOM_HOLO_STAMP],
  },
  dungeon: DUNGEON_PROFILE,
  // The Class and Case frames (TODO 4.5e): the collector line on M15's rows
  // (every BLB / BLC / MKM / TMT print sets it there: line 1 ink 1965–1988,
  // line 2 1999–2027, from x 97–99), opt-in per card. No crown (no legendary
  // Class or Case is printed). PR 2 (owner decision 10a — additions each
  // card opts into): the holofoil stamp's notch (CLASS_HOLO_STAMP, both) and,
  // on the Class alone, the gold-split pair masters (`frame_style.twoColor`:
  // AFR #217 / #222 / #228 / #230 / #233, BLC #36 — no two-colour Case and
  // no paper hybrid Class was printed).
  // PR 3 (owner decisions 11a and 12a): the Case's colourless `c` is the
  // SEE-THROUGH frame MKM #1 prints (scripts/build-case-see-through.mjs) —
  // ONE picture under the whole frame (`artSlot` = the rect: the column
  // shows the picture's left part, the translucent text column and bars the
  // rest, as print does); and the TEXTURED (starfield) look of both, every
  // Class and Case printed in 2026 (TMT, SOC, MBC #62): stored templates of
  // their own (`classnyx`, `casenyx`; scripts/build-class-nyx-frames.mjs —
  // the plain masters with the frame field the printed starfield), the same
  // body, collector line and stamp notch, no pair masters (no two-colour
  // textured Class is printed) and no crown.
  class: { ...CLASS, collector: M15_COLLECTOR, twoColorMasters: ["split"], overlays: [CLASS_HOLO_STAMP] },
  // (The art-window check looks for the window in the column: the
  // see-through `c`'s one picture centres on the divider between the column
  // and the text, which is opaque.)
  case: {
    ...CASE,
    collector: M15_COLLECTOR,
    overlays: [CLASS_HOLO_STAMP],
    underFrameArt: { rect: UNDER_FRAME_RECT, colors: ["c"], artSlot: UNDER_FRAME_RECT },
    artWindowSeed: { leftPct: (431 / 1500) * 100, topPct: (997 / 2100) * 100 },
  },
  classnyx: { ...CLASS, label: "Class (textured)", collector: M15_COLLECTOR, overlays: [CLASS_HOLO_STAMP] },
  casenyx: { ...CASE, label: "Case (textured)", collector: M15_COLLECTOR, overlays: [CLASS_HOLO_STAMP] },
  // The Avatar and the woodland (TODO 4.11, layout v69): the collector line
  // on their footers (both runs set it on M15's rows: 1988 / 2027, the ©
  // line ending at 1396 — their sets' regular printings the same), the
  // woodland's crown band and oval stamp notch — each opt-in per card, so no
  // stored card changes by them.
  avatar: { ...AVATAR, collector: M15_COLLECTOR },
  bloomburrow: { ...BLOOMBURROW, overlays: [BLOOMBURROW_CROWN, BLOOMBURROW_HOLO_STAMP], collector: M15_COLLECTOR },
  // The New Capenna Art Deco showcase (TODO 4.11 wave 2): its crown baked
  // into `-legendary` twins (the pack's 'Legendary Frame': the arch reshapes
  // the translucent title bar under it, which no overlay can draw), the oval
  // stamp notch (our lifted rim) and the collector line on M15's rows (the
  // run's within 2 px, as the Tarkir draconic's) — each opt-in per card.
  sncartdeco: { ...SNCARTDECO, crownMasters: true, overlays: [SNCARTDECO_HOLO_STAMP], collector: M15_COLLECTOR },
  // The six near-black picker tiles that are not art-first get the tile's
  // sample art (pickerSampleArt, 4.45) on their entries here, not on their
  // bases: M15TEXTLESS spreads FULLART and M15TEXTLESSLAND spreads
  // M15TEXTLESS, so a flag on a base would reach whatever spreads it next.
  bloomanime: { ...BLOOMANIME, overlays: [BLOOMANIME_CROWN, BLOOMANIME_HOLO_STAMP], collector: M15_COLLECTOR },
  // The ring's crown, its triangle stamp notch (TODO 4.11) and the
  // collector line as the prints set it (M15's two lines) — each opt-in per
  // card, so no stored card changes by them.
  lotr: { ...LOTR, overlays: [LOTR_CROWN, LOTR_HOLO_STAMP], collector: M15_COLLECTOR },
  // The scroll's crown, its triangle stamp notch (TODO 4.11) and the
  // collector line as the prints set it (M15's two lines) — each opt-in per
  // card, so no stored card changes by them.
  lotrscroll: { ...LOTRSCROLL, overlays: [LOTRSCROLL_CROWN, LOTRSCROLL_HOLO_STAMP], collector: M15_COLLECTOR },
  // The MKM dossier showcase (TODO 4.11 wave 2): the crown, the oval stamp
  // and the collector line, opt-in per card, and the two-colour "split"
  // dress (the ten pair masters: print's accents ramp from the first colour
  // to the second).
  dossier: { ...DOSSIER, overlays: [DOSSIER_CROWN, DOSSIER_HOLO_STAMP], collector: DOSSIER_COLLECTOR, twoColorMasters: ["split"] },
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2): the triangle stamp
  // and the collector line, opt-in per card, and the two-colour "split"
  // dress (the ten pair masters: print gives a pair's left stripe and brace
  // its first colour, the right ones its second). No crown: the brace the
  // pack calls its crown is on every print of the run, so the masters draw
  // it.
  tardis: { ...TARDIS, overlays: [TARDIS_HOLO_STAMP], collector: TARDIS_COLLECTOR, twoColorMasters: ["split"] },
  // The Ravnica City showcase (TODO 4.61): the crown, the oval stamp and the
  // collector line, opt-in per card, and the two-colour "split" dress (the
  // ten pair masters: print draws a pair's rims, roofs and crests in its
  // first colour on the left and its second on the right).
  ravnicacity: { ...RAVNICACITY, overlays: [RAVNICACITY_CROWN, RAVNICACITY_HOLO_STAMP], collector: RAVNICACITY_COLLECTOR, twoColorMasters: ["split"] },
  // The Enchanting Tales showcase (TODO 4.11 wave 2): the stamp and the
  // collector line, opt-in per card; no crown (none prints, the pack has
  // none).
  enchantingtales: { ...ENCHANTINGTALES, overlays: [ENCHANTINGTALES_HOLO_STAMP], collector: ENCHANTINGTALES_COLLECTOR },
  // The OTJ Breaking News showcase (TODO 4.11 wave 2): the crown, the oval
  // stamp and the collector line, opt-in per card, and the two-colour
  // "split" dress (the ten pair masters: print splits a two-colour page
  // from its first colour to its second). The page is ONE frame for spells
  // and lands (the pack's land frame is the colourless land's alone, OTP
  // #65; a coloured land wears its colour's page), so a two-colour land
  // wears its two colours' split page as well (twoColorForLands; no print
  // has one).
  breakingnews: {
    ...BREAKING_NEWS,
    overlays: [BREAKING_NEWS_CROWN, BREAKING_NEWS_HOLO_STAMP],
    collector: BREAKING_NEWS_COLLECTOR,
    twoColorMasters: ["split"],
    twoColorForLands: true,
    masthead: BREAKING_NEWS_MASTHEAD,
  },
  // The Innistrad: Double Feature frame (TODO 5.9, one-faced): the crown,
  // the oval stamp and the collector line, opt-in per card. No two-colour
  // dress: every two-colour DBL card prints the gold frame. Every artifact
  // wears the artifact frame (artifactMasterKeys) and its crown.
  doublefeature: { ...DOUBLEFEATURE, overlays: [DOUBLEFEATURE_CROWN, DOUBLEFEATURE_HOLO_STAMP], collector: DOUBLEFEATURE_COLLECTOR },
  // …and its land dress: the stamp and the collector line, opt-in per card,
  // and the ten duals (the pinline split, as every dual of the run prints
  // it). No crown (the pack's land crown 404s; no legendary land printed).
  doublefeatureland: { ...DOUBLEFEATURELAND, overlays: [DOUBLEFEATURELAND_HOLO_STAMP], collector: DOUBLEFEATURE_COLLECTOR, twoColorMasters: ["split"], twoColorForLands: true },
  // The Modern Horizons 2 sketch showcase (TODO 4.67): the crown, the oval
  // stamp and the collector line, opt-in per card, and both two-colour
  // dresses (the gold-split pairs, MH2 #361 … #377, and the hybrid one,
  // #375); its artifact dress the same, but the hybrid (no print).
  mh2sketch: { ...MH2SKETCH, overlays: [MH2SKETCH_CROWN, MH2SKETCH_HOLO_STAMP], collector: M15_COLLECTOR, twoColorMasters: ["split", "hybrid"] },
  mh2sketchartifact: { ...MH2SKETCHARTIFACT, overlays: [MH2SKETCH_CROWN, MH2SKETCH_HOLO_STAMP], collector: M15_COLLECTOR, twoColorMasters: ["split"] },
  // …and its drawing on two LAYOUTS (TODO 4.67's follow-ups): PipGlyph's own
  // re-cut of the sketch masters onto the aftermath and saga masters'
  // geometry (scripts/build-mh2-sketch-layout-frames.mjs), so each is its
  // layout's profile on its own masters — the same windows, bars and slots
  // (the art-window check holds them). The aftermath keeps its part colour
  // (MH2 #376 Road // Ruin prints green over red: the second half's master
  // past the same seam, in the masters' black band). No crown, stamp or
  // collector line, as neither layout frame declares one; no two-colour
  // pairs (no two-colour sketch saga is printed — a pair draws gold).
  mh2sketchaftermath: { ...MH2SKETCHAFTERMATH, partColorSeam: AFTERMATH_PART_SEAM },
  mh2sketchsaga: MH2SKETCHSAGA,
  // The sketch walker (TODO 4.67 follow-up): the oval stamp's notch (its
  // foot lifted along the walkers' arch: all three prints are stamped
  // mythics), M15's collector line and the two-colour dress (its pairs the
  // pack's hybrid drawing, as #368 prints), opt-in per card; no crown, none
  // prints.
  mh2sketchpw: { ...MH2SKETCHPW, overlays: [MH2SKETCHPW_HOLO_STAMP], collector: M15PW_COLLECTOR, twoColorMasters: ["split"] },
  tarkirdragon: { ...TARKIRDRAGON, overlays: [TARKIRDRAGON_CROWN, TARKIRDRAGON_HOLO_STAMP], collector: EXPEDITION_ZNR_COLLECTOR },
  // The D&D Sourcebook showcase (TODO 4.11 wave 2): the stamp and the
  // collector line, opt-in per card; no crown (none prints).
  dndsourcebook: { ...DNDSOURCEBOOK, overlays: [DNDSOURCEBOOK_HOLO_STAMP], collector: DNDSOURCEBOOK_COLLECTOR },
  // The Strixhaven Mystical Archive (TODO 4.11 wave 2): the two-colour
  // dress (its pair masters split the colour lines, as the five two-colour
  // prints do), the stamp and the collector line, opt-in per card; no crown
  // (no print wears one).
  // (A land on the frame — none printed — wears the same dress: the pair
  // masters are the gold frame with the two colours' lines, whatever the
  // kind.)
  mysticalarchive: { ...MYSTICALARCHIVE, overlays: [MYSTICALARCHIVE_HOLO_STAMP], collector: M15_COLLECTOR, twoColorMasters: ["split"], twoColorForLands: true },
  // The Dominaria United Stained Glass showcase (TODO 4.11 wave 2): the
  // crown, the stamp and the collector line, opt-in per card; the ten
  // two-colour pair masters (the gold frame, the box split), opt-in too.
  stainedglass: { ...STAINEDGLASS, overlays: [STAINEDGLASS_CROWN, STAINEDGLASS_HOLO_STAMP], collector: STAINEDGLASS_COLLECTOR, twoColorMasters: ["split"] },
  // The Tarkir: Dragonstorm showcases (TODO 4.11, layout v68): the
  // draconic's oval stamp notch and both frames' collector line on the black
  // footer the masters now paint (the prints set it on M15's rows: line 1 at
  // 1990–1991 px, line 2 at 2029, the © line ending at 1395 — TDM #1–12, the
  // regular printings, the same) — each opt-in per card, so no stored card
  // changes by them. The ghostfire's stamp sits in its ribbon's own dip
  // (no notch piece yet: TODO 4.11).
  tarkirdraconic: { ...TARKIRDRACONIC, overlays: [TARKIRDRACONIC_HOLO_STAMP], collector: M15_COLLECTOR },
  tarkirghostfire: { ...TARKIRGHOSTFIRE, pickerSampleArt: true, collector: M15_COLLECTOR },
  // The ghostfire walker bodies (TODO 4.5b b3): print's © on line 2, as
  // every walker's (M15PW_COLLECTOR); no crown, no stamp.
  tarkirghostfirepw: { ...TARKIRGHOSTFIREPW, pickerSampleArt: true, collector: M15PW_COLLECTOR },
  tarkirghostfirepwtall: { ...TARKIRGHOSTFIREPWTALL, pickerSampleArt: true, collector: M15PW_COLLECTOR },
  // The extended-art frame draws the floating crown as an overlay band
  // (TODO 4.6f, wave 2b; EXTENDED_CROWN) — opt-in per card, so no stored
  // card changes (and production holds none on this frame). The two-colour
  // pair masters (TODO 4.7 follow-up, owner Round 63; `twoColorMasters`,
  // opt-in per card — FrameStyle.twoColor): print's gold-split dress (gold
  // bars, the box and pinline split: FDN #476–483, OTJ #348 / #366 / #367,
  // SOS #353–359) and its hybrid dress (the two frames split over grey bars:
  // STX #334 / #341, IKO #360, ECL #372 / #374), recipes over the extended
  // pack's own files (scripts/lib/cc-frames.mjs extendedPairLayers); a card
  // drawn as its pair master wears the pair's split crown.
  extendedart: { ...EXTENDEDART, overlays: [EXTENDED_CROWN], twoColorMasters: ["split", "hybrid"] },
  // A legendary land's crown is its colour's (NEO #503 Otawara, MH2 #480
  // Yavimaya); a colourless legend wears CC's grey C crown, as on
  // extendedart (keyed by the card's colour). Its pairs are a LAND's (the
  // grey land frame with the box and pinline in the two land tints: SOC
  // #101–108, FRC #102, STX #360 / #365, EOC #43 — twoColorForLands, like
  // m15land), opt-in per card.
  extendedartland: { ...EXTENDEDARTLAND, overlays: [EXTENDED_CROWN], twoColorMasters: ["split"], twoColorForLands: true },
  // The Universes Beyond extended-art frames (TODO 4.25): their extended
  // twin's anatomy in the Universes Beyond dress — the floating crown band
  // (EXTENDED_ART_UB_CROWN), the triangle stamp's notch
  // (EXTENDED_ART_UB_HOLO_STAMP: "auto" stamps every rarity, as print does)
  // and the pair masters (print's gold-split dress: ACR #166, PIP #1007; the
  // hybrid: PIP #1003; the land pairs: PIP #1049–1056, WHO #1118–1125).
  // ADDITIONS: new templates no stored card sits on.
  extendedartub: {
    ...EXTENDEDARTUB,
    overlays: [{ ...EXTENDED_ART_UB_CROWN, keyMap: { c: "a" } }, EXTENDED_ART_UB_HOLO_STAMP],
    twoColorMasters: ["split", "hybrid"],
  },
  // Extended art in the Nyx and snow dresses (TODO 4.72): extendedart's
  // anatomy in each dress. The Nyx dress: its own crown band with the
  // starfield strip (EXTENDED_NYX_CROWN; a colourless card the grey C crown,
  // no strip, as extended art's — owner Round 67) and the gold-split pairs (FDN #477, TRC #335, MSC #408 /
  // #397 / #391, ECL #377, MAT #165 — no hybrid extended Nyx card is
  // printed). The snow dress: extendedart's floating crown band (no crowned
  // extended snow card is printed; the plain snow dress wears the standard
  // band, owner round 20) and no pairs (none printed). ADDITIONS: new
  // templates no stored card sits on.
  extendedartnyx: {
    ...EXTENDEDARTNYX,
    overlays: [EXTENDED_NYX_CROWN],
    twoColorMasters: ["split"],
  },
  extendedartsnow: { ...EXTENDEDARTSNOW, overlays: [EXTENDED_CROWN] },
  extendedartubland: {
    ...EXTENDEDARTUBLAND,
    overlays: [{ ...EXTENDED_ART_UB_CROWN, keyMap: { c: "l" } }, { ...EXTENDED_ART_UB_HOLO_STAMP, keyMap: { c: "l" } }],
    twoColorMasters: ["split"],
    twoColorForLands: true,
  },
  // The extended-art Universes Beyond VEHICLE (the 4.25 follow-up's
  // extended-art leftover, 2026-12-10): the pack's bronze 'Vehicle Frame'
  // where extendedartub has its silver artifact frame, under the same bars,
  // box and pinline — so extendedartub's slots, its floating crown (a
  // colourless Vehicle's the artifact silver "a") and triangle notch — and
  // m15ubvehicle's ONE toned brown plate under every colour key (the pack
  // draws the same `m15/ub/pt/v.png`) with WHITE digits: 14 printings, WHO /
  // PIP 2023–24, ACR #167, FIC #116. No colorlessPlateKey: a colourless
  // Vehicle paints the brown plate as every other. Its two-colour dress is
  // the split over the bronze frame (ACR #167 Jackdaw), no hybrid. An
  // ADDITION: a new template no stored card sits on.
  extendedartubvehicle: {
    ...EXTENDEDARTUB,
    label: "Extended Art Universes Beyond Vehicle",
    pt: { ...EXTENDEDARTUB.pt!, plateAssetPathTemplate: "/frames/m15ubvehicle/pt/{color}.png", colorHex: VEHICLE_PT_INK },
    colorlessPlateKey: undefined,
    overlays: [{ ...EXTENDED_ART_UB_CROWN, keyMap: { c: "a" } }, EXTENDED_ART_UB_HOLO_STAMP],
    twoColorMasters: ["split"],
  },
  // The extended-art VEHICLE in the regular dress (TODO 4.5f, 2026-12-10):
  // the extended pack's bronze 'Vehicle Frame' where extendedart's
  // colourless artifact has its silver one, under the same bars, box and
  // pinline — so extendedart's slots and floating crown (a colourless
  // legend's the grey C, owner Round 67: MSC #433 The Fantasticar) — and
  // m15vehicle's ONE toned brown plate under every colour key with WHITE
  // digits (all 35 printings: NEC / NEO 2022 → HOB 2026). The colourless
  // key IS the artifact frame's bars over bronze (no see-through `c`, no
  // artifact master key, no art under the frame). Its bottom border is
  // m15vehicle's pixel for pixel from row 1941 at HD (the box's foot: three
  // pixels of the w|u and u|r pairs one level off at row 1940, the blue
  // box's within 9 levels above it), so m15vehicle's stamp notch (c → a)
  // and M15's collector line, both printed there (every one is a rare or
  // mythic with the oval; the 2022 sets — NEC, NEO, NCC, SNC, CLB — set the
  // 2015 line, MOC 2023 on the 2023 one). Its two-colour dress is the split
  // over the bronze frame (NEC #76, LCI #384, MKM #417), no hybrid. No
  // nickname plate (extendedart draws none). An ADDITION: a new template no
  // stored card sits on.
  extendedartvehicle: {
    ...EXTENDEDART,
    label: "Extended Art Vehicle",
    underFrameArt: undefined,
    artifactMasterKeys: undefined,
    pt: { ...EXTENDEDART.pt!, plateAssetPathTemplate: "/frames/m15vehicle/pt/{color}.png", colorHex: VEHICLE_PT_INK },
    overlays: [EXTENDED_CROWN, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }],
    twoColorMasters: ["split"],
    collector: M15_COLLECTOR,
  },
  // The Zendikar Rising hedron showcase (TODO 4.11, layout v63): its own
  // crown band and stamp notch (both split off Card Conjurer's pack), and
  // the 2015-style collector line where M15 prints it (ZNR #293 / #313: the
  // two lines at 1994 / 2033 px from x 95). Additions, opt-in per card.
  fullart: { ...FULLART, pickerSampleArt: true, overlays: [ZNR_CROWN, ZNR_HOLO_STAMP], collector: M15_COLLECTOR },
  m15fullartland: M15FULLARTLAND,
  fullartland: FULLARTLAND,
  // The legendary textless promos print the STANDARD crown (TODO 4.35
  // follow-up, owner Round 63: PSPL #8, SCH #20 / #38, SCH #6 / #12 gold,
  // PF26 #15 / #16 and PL22 #2 pairs): the m15crown band over the promo
  // masters, whose title bar and side rim sit on M15's rows — opt-in per
  // card, so no stored card changes. A pair's crown is split over the GOLD
  // rim (pairCrownOnGold: the template draws no pair masters); the
  // colourless rim is the artifact silver on the spell, the land's on the
  // land (keyMap).
  m15textless: { ...M15TEXTLESS, pickerSampleArt: true, overlays: [{ ...M15_CROWN, keyMap: { c: "a" }, pairCrownOnGold: true }] },
  m15textlessland: { ...M15TEXTLESSLAND, pickerSampleArt: true, overlays: [{ ...M15_CROWN, keyMap: { c: "l" }, pairCrownOnGold: true }] },
  // The borderless textless frame (TODO 4.37): the stamp's dome over the
  // oval (M15BORDERLESSTEXTLESS_HOLO_STAMP) and the collector line in the
  // black bottom bar where every borderless frame prints it — the prints
  // carry both (TRK #1701–1706, MSH #385, SPM #242, TLA #359–362).
  // Additions, opt-in per card. No crown and no two-colour dress: a
  // legendary print's title ornament is its own family's (the Star Trek
  // headliners', the Infinity Stones'), and a multicoloured one wears one
  // rim (TLA #360 BRW: red; the Stones: gold) — gold `m` here.
  m15borderlesstextless: { ...M15BORDERLESSTEXTLESS, overlays: [M15BORDERLESSTEXTLESS_HOLO_STAMP], collector: M15_COLLECTOR },
  // TODO 4.36 part A: the source-material frame (PipGlyph's own masters):
  // every stamped print's oval in its dome (SOURCE_MATERIAL_HOLO_STAMP)
  // and the collector line in the black bar, as print sets them — no crown
  // (no legendary print wears one), no pair masters (no colour in the
  // frame). TODO 4.36a: FCA's triangle in its own notch, a SECOND stamp
  // slot drawn only on a card whose value says "triangle"
  // (SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP). TODO 4.36b: the flavour-named
  // prints' own name line under the name — on the art, no plate
  // (NICKNAME_SOURCE_MATERIAL_SLOT).
  sourcematerial: {
    ...SOURCE_MATERIAL,
    overlays: [SOURCE_MATERIAL_HOLO_STAMP, SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP],
    collector: M15_COLLECTOR,
    nickname: NICKNAME_SOURCE_MATERIAL_SLOT,
  },
  // TODO 4.36 part B: the Tarkir: Dragonstorm clan showcase (PipGlyph's own
  // masters): its oval on the body at the source-material frame's place —
  // that frame's notch piece by reference, black on this black body — and
  // the collector line in the body, as print sets them. No crown (none of
  // the 16 legendary prints wears one), no pair masters (no colour in the
  // frame), no nickname plate (no flavour-name print).
  tdmclan: { ...TDM_CLAN, overlays: [SOURCE_MATERIAL_HOLO_STAMP], collector: M15_COLLECTOR },
  m15fullartlandzen: M15FULLARTLANDZEN,
  m15fullartlandsnc: M15FULLARTLANDSNC,
  m15fullartlandthb: M15FULLARTLANDTHB,
  m15fullartlandub: M15FULLARTLANDUB,
  // The Expeditions (TODO 4.11 wave 1) print the collector line in the
  // black border under the stone (4.9b): ZNE 2 px below M15's rows, EXP
  // 6.5 px above. Opt-in per card like every collector line.
  expeditionland: { ...EXPEDITIONLAND, collector: EXPEDITION_ZNR_COLLECTOR, plainLandStandIn: true },
  expeditionlandbfz: { ...EXPEDITIONLANDBFZ, collector: EXPEDITION_BFZ_COLLECTOR, plainLandStandIn: true },
  // The constellation showcase prints its legendary crown (THB #258–268):
  // the Nyx crown band with its arms faded into this frame's own rim
  // (NYX_CONSTELLATION_CROWN). On this entry only — never on the NYX base.
  nyx: { ...NYX, pickerSampleArt: true, overlays: [{ ...NYX_CONSTELLATION_CROWN, keyMap: { c: "a" } }] },
  // The white border (TODO 4.30; `whiteBorder`, opt-in per card —
  // FrameStyle.border): declared on these four PROFILES entries only, never
  // on the RETRO / MODERN bases. `insetPx` is each template's own masters'
  // black border (the white covers exactly it); `keylinePx` the prints'.
  // The gold border (TODO 4.69; `goldBorder`) beside it on the same four:
  // the World Championship decks' (no keyline).
  retro: { ...RETRO, whiteBorder: RETRO_WHITE_BORDER, goldBorder: RETRO_GOLD_BORDER, silverBorder: RETRO_SILVER_BORDER },
  // Two colours on the old frames (TODO 4.6h; `twoColorMasters`, opt-in per
  // card — FrameStyle.twoColor, as on m15): declared on these three PROFILES
  // entries only, never on the RETRO / MODERN bases. The pair masters are
  // built from each template's own finished masters (scripts/lib/cc-frames.mjs
  // oldFramePairLayers), so a pair rides its template's "m" tick:
  //   • `modern` — the two-colour gold card of Ravnica 2005 on: the gold
  //     frame, bars and plate with the pinline and the text box in the two
  //     colours; its ink is the gold master's (dark), and so is the mark's;
  //   • `modernland` — the two-colour lands of Eighth Edition 2003 on: the
  //     plain land's body and grey bars, the pinline and the box split; a
  //     land's pairs (twoColorForLands), the land's white footer;
  //   • `retroland` — the two-colour lands of Sixth Edition 1999 on: the
  //     plain land with its box and the box's ring split; the plain land's
  //     ink.
  // `retro` declares none: the 1997 frame printed ONE gold card, whatever
  // its colours. No hybrid dress on any of them (a 2003 hybrid card splits
  // the frame body itself: not built).
  retroland: { ...withPairInk(RETROLAND, "c"), twoColorMasters: ["split"], twoColorForLands: true, whiteBorder: RETRO_WHITE_BORDER, goldBorder: RETRO_GOLD_BORDER, silverBorder: RETRO_SILVER_BORDER },
  // The 1997 frame's reprint look (TODO 4.10e): the land frame's two-colour
  // pairs as retroland's (Ravnica Remastered's twenty duals), no white
  // border (no reprint prints one).
  retroreprint: RETROREPRINT,
  retrolandreprint: { ...withPairInk(RETROLANDREPRINT, "c"), twoColorMasters: ["split"], twoColorForLands: true },
  modern: { ...withPairInk(MODERN, "m"), twoColorMasters: ["split"], whiteBorder: MODERN_WHITE_BORDER, goldBorder: MODERN_GOLD_BORDER, silverBorder: MODERN_SILVER_BORDER },
  modernland: { ...withPairInk(MODERNLAND, "c"), twoColorMasters: ["split"], twoColorForLands: true, whiteBorder: MODERN_WHITE_BORDER, goldBorder: MODERN_GOLD_BORDER, silverBorder: MODERN_SILVER_BORDER },
  future: FUTURE,
  futureland: { ...FUTURELAND, twoColorMasters: ["split"], twoColorForLands: true },
  futuretextless: FUTURETEXTLESS,
  futurereprint: FUTUREREPRINT,
  futurelandreprint: FUTURELANDREPRINT,
};

/** The List's stamp (TODO 4.76; lib/cards/list-stamp.ts), as print draws it
 *  — measured on Scryfall's PNGs at 1500 × 2100 (the mean of each look's
 *  printings). The 2015 frame's stamp: the symbol alone, in the M15 family's white ink
 *  (INK_LIGHT, the collector line's beside it). Fitted on the mean of 67
 *  printings dated 2020-09-01 → 2026-10-19: scale 1.99 (1.989 fitted with a
 *  free scale), ink 53.5–89.0 × 1966.7–2030.4 px. */
export const M15_LIST_STAMP: ListStampSlot = {
  glyph: { leftPx: 39.4, topPx: 1966.7, scale: 1.99 },
  fillHex: INK_LIGHT,
};

/** The 2003 frame's (and the Future Sight frame's, whose List printings put
 *  it on the same pixels): the tab and the symbol in the frame's footer
 *  white (MODERN_FOOTER_WHITE). 33 + 5 printings: the tab's right edge
 *  115.25, its top 1957, radius 38 (rms 0.21 px on 72 rows); the symbol at
 *  scale 2.48, ink 56.2–100.4 × 1967.4–2046.8 px. */
export const MODERN_LIST_STAMP: ListStampSlot = {
  glyph: { leftPx: 38.6, topPx: 1967.4, scale: 2.48 },
  fillHex: MODERN_FOOTER_WHITE,
  tab: { rightPx: 115.25, topPx: 1957, radiusPx: 38 },
};

/** The 1997 frame's: the tab and the symbol in the frame's white
 *  (RETRO_WHITE). 19 printings: the tab's right edge 118.5, its top 1943,
 *  radius 42.5 (rms 0.56 px on 74 rows); the symbol at scale 2.48 (2.474
 *  fitted), ink 59.3–103.5 × 1955.4–2034.8 px. */
export const RETRO_LIST_STAMP: ListStampSlot = {
  glyph: { leftPx: 41.7, topPx: 1955.4, scale: 2.48 },
  fillHex: RETRO_WHITE,
  tab: { rightPx: 118.5, topPx: 1943, radiusPx: 42.5 },
};

/**
 * The List's stamp (TODO 4.76), declared on the PROFILES entries its lists
 * name (lib/cards/list-stamp.ts): M15_LIST_STAMP on every portrait front of
 * the black-bordered 2015 frame, the 1997 / 2003 / Future Sight looks on
 * their own entries — never on a base another profile spreads. An
 * addition: no stored card names the switch, so the declaration draws
 * nothing on any of them until a card switches it on. Set once, here, as
 * the module loads (nothing reads PROFILES before this).
 */
for (const template of LIST_STAMP_M15_TEMPLATES) PROFILES[template] = { ...PROFILES[template], listStamp: M15_LIST_STAMP };
for (const [template, look] of Object.entries(LIST_STAMP_TAB_TEMPLATES) as [FrameTemplate, "1997" | "2003"][]) {
  PROFILES[template] = { ...PROFILES[template], listStamp: look === "1997" ? RETRO_LIST_STAMP : MODERN_LIST_STAMP };
}

/** Resolve a frame profile, defaulting to M15 for unknown/legacy templates
 *  (e.g. the retired "regular" placeholder on older saved cards). */
/**
 * Whether a frame offers the card's text alignment choice (TODO 4.21e,
 * FrameStyle.rulesAlign): every frame whose text is set in plain rules
 * boxes — the main box, an adventure page, a second face's box, a
 * double-faced body — unless it opts out (`rulesAlignSwitch: false`). Never
 * a textless frame, the saga (chapter rows) or a frame with walker ability
 * rows: there the text sits beside its badges, and the prints never centre
 * it. The ONE test the creator's control, the save (normalizeAnatomy) and
 * both renderers' layouts (lib/cards/rules-box.ts rulesAlignOf) read.
 */
export function profileOffersRulesAlign(
  profile: Pick<FrameProfile, "rulesAlignSwitch" | "textless" | "chapters" | "loyaltyRows">,
): boolean {
  return profile.rulesAlignSwitch !== false && !profile.textless && !profile.chapters && !profile.loyaltyRows;
}

export function getFrameProfile(
  template: FrameTemplate | string | undefined,
): FrameProfile {
  // The registry's m15 entry, not the bare M15 base: legacy templates draw
  // the m15 frame, so they need its CC cost lift and see-through colourless.
  // A RETIRED template (types/card.ts RETIRED_FRAME_TEMPLATES, TODO 4.54)
  // is its replacement's bare frame, never m15: a reader handed the stored
  // value as it is (the anatomy rules, the kind gate) must not judge a
  // retired token frame as the creature frame.
  if (!template) return PROFILES.m15;
  return (
    PROFILES[template as FrameTemplate] ??
    PROFILES[RETIRED_FRAME_TEMPLATES.get(template)?.bare ?? "m15"]
  );
}

/** The under-frame art rect for a profile + frame colour key, or null. */
export function underFrameArtRect(profile: FrameProfile, colorKey: string): Rect | null {
  const u = profile.underFrameArt;
  if (!u) return null;
  // A crowned twin (`c-legendary`, 4.6f) is as see-through as its master.
  if (u.colors && !u.colors.includes(baseMasterKey(colorKey))) return null;
  return u.rect;
}

/** A see-through master's own window slot (UnderFrameArt.artSlot) for a
 *  profile + frame colour key, or null (the profile's artSlot paints it). */
export function underFrameArtSlot(profile: FrameProfile, colorKey: string): Rect | null {
  if (!underFrameArtRect(profile, colorKey)) return null;
  return profile.underFrameArt?.artSlot ?? null;
}
