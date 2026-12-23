import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  ADVENTURE_PAGE_PAD_PX,
  SECOND_FACE_PAD_PX,
  adventureRulesLayout,
  drawnStatInk,
  fromTopWhenOverflowing,
  mainRulesLayout,
  rulesDraw,
  rulesWordText,
  secondFaceRulesLayout,
  walkerSizePct,
  type RulesDraw,
} from "@/lib/cards/rules-box";
import {
  RULES_TARGETS,
  fitRulesLayout,
  inkEntersRect,
  rulesTargetFor,
  layoutRulesAt,
  linePositions,
  rectPx,
  statInkRect,
  type RulesLayout,
  type RulesLayoutInput,
  type RulesPlacement,
  type RulesTarget,
} from "@/lib/cards/rules-layout";
import { SPLIT_TEXTBOX_BORDER_PX, getFrameProfile, type FrameProfile, type Rect } from "@/lib/cards/template-layout";
import { plateInkRect } from "@/lib/cards/plate-ink";
import { RULES_BOX_PAD_PX, RULES_SIZE_PX } from "@/lib/cards/typography";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { EOE_30, TLA_112, plainText } from "@/tests/unit/cards/fixtures/rules-texts";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// lib/cards/rules-box.ts — what each rules consumer hands the ONE rules layout
// (layout v33, TODO 3.29): its box, padding, alignment and the keep-outs of
// the stat badges the card draws; and the geometry both renderers draw a
// fitted layout with (RulesBox / RulesBoxBake).
// ---------------------------------------------------------------------------

const PORTRAIT = 7 / 5;
const aspectOf = (p: FrameProfile) => (p.orientation === "landscape" ? 5 / 7 : 7 / 5);

/** Whether any line of `layout` puts ink in `keepOut` at `target` — glyph
 *  by glyph, as the fit judges it. */
function hits(layout: RulesLayout, keepOut: Rect, target: RulesTarget = "hd"): boolean {
  return inkEntersRect(layout, keepOut, target);
}

/** The first text of growing length whose layout, fitted WITHOUT keep-outs,
 *  runs a line into `keepOut`. */
function textReaching(input: (text: string) => RulesLayoutInput, keepOut: Rect): string {
  for (let chars = 60; chars < 1400; chars += 10) {
    const text = plainText(chars);
    const bare = fitRulesLayout({ ...input(text), keepOuts: [] });
    if (!bare.clipped && RULES_TARGETS.some((t) => hits(bare, keepOut, t))) return text;
  }
  throw new Error("no text reaches the keep-out");
}

describe("the main box on every template", () => {
  it("gives M15 and its skins the prints' margins (4 / 0 HD px), split and battle their Card Conjurer boxes', the text-box tokens theirs, every other box its default", () => {
    const TOKEN_TEXT = [
      "m15tokentext", "m15tokenartifacttext",
      // …and their tall box (TODO 4.55).
      "m15tokentall", "m15tokenartifacttall",
      // …and 4.52's emblem: TFDN #24 / TBLB #30 start their lines at x
      // 131–133 in its 129 px box, the same 2 px.
      "emblem",
      // TODO 4.48: the full-art tokens' box, CC's 8.6 / 82.8 %W with the same
      // 2 px (the textless height never draws it).
      "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      // …and their Nyx dress (TODO 4.51).
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
    ];
    // The landscape pair (TODO 4.21b, layout v43): Card Conjurer's rules
    // rects lie INSIDE the paper, where the prints start their lines.
    // (…and the Room, TODO 4.27: split's boxes, moved onto its own prints.)
    // (…and the split frame's fuse dress, TODO 4.7's fuse: split's boxes, shorter.)
    // (…and the Room's borderless dress, Room PR 2b: the Room's boxes.)
    const LANDSCAPE = ["split", "fuse", "battle", "room", "m15borderlessroom"];
    // The source-material frame (TODO 4.36): its rect is the prints' text
    // column grown by the outline's room (16 / 12 HD px) — the stroke round
    // the first and last letters stays inside the box.
    const ON_ART = ["sourcematerial"];
    const withPrintMargins = FRAME_TEMPLATE_VALUES.filter(
      (t) => !LANDSCAPE.includes(t) && !TOKEN_TEXT.includes(t) && !ON_ART.includes(t) && getFrameProfile(t).rules.padPx,
    );
    // Split: each half's rect is the text column itself (the prints' lines
    // start 17.7–18.3 px inside the paper, the rect 17) — no border inside
    // it to pad past (the MSE rects spanned the window's width and held
    // 33 / 38 px of textbox border: 57 / 54 px of padding).
    expect(getFrameProfile("split").rules.padPx).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(getFrameProfile("split").secondFace!.rules.padPx).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    // The Room's doors (TODO 4.27): the column itself, as split's (its lines
    // from 222 px, 16 px inside the paper).
    expect(getFrameProfile("room").rules.padPx).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(getFrameProfile("room").secondFace!.rules.padPx).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    // …and its borderless dress's (Room PR 2b: DSK #334–343 start their
    // lines on the Room's column, 223–226 px).
    // (Only the ink differs: white on the dark boxes.)
    expect({ ...getFrameProfile("m15borderlessroom").rules, colorHex: null }).toEqual({ ...getFrameProfile("room").rules, colorHex: null });
    expect({ ...getFrameProfile("m15borderlessroom").secondFace!.rules, colorHex: null }).toEqual({ ...getFrameProfile("room").secondFace!.rules, colorHex: null });
    // Battle: CC's box from 272 px, the prints' lines from 272–275: 1 px.
    expect(getFrameProfile("battle").rules.padPx).toEqual({ x: 1, y: 0 });
    // TODO 4.49 (b): the 2014–19 text-box token prints set their rules from
    // x 130 to 1372 in CC's 129–1371 px box: 2 px either side, none above.
    for (const t of TOKEN_TEXT) expect(getFrameProfile(t).rules.padPx, t).toEqual({ x: 2, y: 0 });
    expect(getFrameProfile("sourcematerial").rules.padPx).toEqual({ x: 16, y: 12 });
    expect([...withPrintMargins].sort()).toEqual(
      [
        "m15", "m15artifact", "m15devoid", "m15land", "m15snow", "m15snowland", "nyx",
        // The Vehicle frame (TODO 4.5c): m15artifact's box.
        "m15vehicle",
        // The Nyx dress (TODO 4.7): m15's box.
        "m15nyx",
        // The station frame (TODO 4.27a): m15artifact's and m15land's box —
        // and its dresses' (step 2), the same box.
        "m15station", "m15stationland", "extendedartstation", "m15borderlessstation",
        // The Universes Beyond frames (TODO 4.25): their M15 twins' boxes —
        // and the extended-art pair's, their extended twins' (M15's) box.
        "m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "extendedartub", "extendedartubland", "extendedartubvehicle",
        // …and the extended-art Vehicle (TODO 4.5f): extendedart's (M15's) box.
        "extendedartvehicle",
        // …and extended art's Nyx and snow dresses (TODO 4.72): M15's box.
        "extendedartnyx", "extendedartsnow",
        // The Zendikar Rising hedron showcase (TODO 4.11, layout v63): the
        // CC-framed M15 box.
        "fullart",
        // The transform bodies (TODO 5.1a): M15's box and margins on both faces.
        "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback",
        // The Ixalan parchment land back (TODO 5.8): M15's margins in its
        // page's column (XLN / RIX print their rules 174–1320 px).
        "ixalanlandback",
        // …and the modal bodies (5.1b), the same skeleton.
        "m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback",
        // The extended-art frame (layout v58, TODO 4.7): the pack's box is
        // M15's; the textless promo pair spreads M15 and draws no box.
        "extendedart", "extendedartland", "m15textless", "m15textlessland",
        // The Prepare frame (TODO 4.27): the creature's half of M15's box,
        // the prints' margins (ink from x 127, M15's 4 px inside the rect) —
        // and its extended-art dress's (TODO 4.27b), the same box.
        "prepare", "extendedartprepare",
        // The Omen frame (TODO 4.27): the creature's half of M15's box on
        // the right, the same margins.
        "omen",
        // The leveler frame (TODO 4.5e): M15's margins on its top band's
        // column (the prints' lines from x 131–134).
        "m15leveler",
        // The mutate frame (TODO 4.7's mutate): M15's margins in its band and
        // its box (the prints' lines from x 128–134).
        "m15mutate",
        // The Prototype frame (TODO 4.7): M15's margins on the box under its
        // band (the prints' lines from x 131–133).
        "prototype",
        // The saga creature (TODO 4.5d): M15's box under the raised bar —
        // and its double-faced back's (part B), the same box.
        "sagacreature", "sagacreaturedfcback",
        // The Lord of the Rings scroll (layout v62, TODO 4.11): the pack's
        // text layout is M15's, its box and margins.
        "lotrscroll",
        // The Expeditions (TODO 4.11 wave 1): M15's margins in their panel
        // (ZNE #29 Valakut's lines from x 145 in the 141 px box, EXP #38
        // Eye of Ugin's from 135 in 131).
        "expeditionland", "expeditionlandbfz",
        // …and the ring (layout v65): M15's box and margins too.
        "lotr",
        // …and the MUL Tarkir dragon wings (layout v67): M15's margins, its
        // box ending on the pack's shorter one.
        "tarkirdragon",
        // …and the Tarkir draconic (layout v68): M15's box and margins on its
        // MSE parchment (TDM #292–326 start their lines at 133 px, ours 133).
        "tarkirdraconic",
        // …and the Avatar elemental and Bloomburrow woodland showcases
        // (layout v69): M15's box and margins on their MSE text boxes.
        "avatar", "bloomburrow",
        // …and the Dominaria United Stained Glass (TODO 4.11 wave 2): M15's
        // margins on the glass box (the run's lines from x 130–133), the box
        // 8.5 px shorter at each end on M15's centre.
        "stainedglass",
        // …and the Strixhaven Mystical Archive (TODO 4.11 wave 2): M15's box
        // and margins, the block 3 px up and 2 px left onto print's.
        "mysticalarchive",
        // …and the Bloomburrow anime (layout v70): M15's margins in print's
        // own rect (lines from x 128.5, the rect's 125 + 4).
        "bloomanime",
        // …and the New Capenna Art Deco (TODO 4.11 wave 2): M15's box and
        // margins in its translucent box (SNC #296–340 start their lines at
        // 133 px, ours 132).
        "sncartdeco",
        // …and the D&D Sourcebook (TODO 4.11 wave 2): M15's margins on the
        // page (the run's lines from x 130, its right ink to 1368 at p90),
        // the box ending above the page's rounded foot.
        "dndsourcebook",
        // …and the MKM dossier (TODO 4.11 wave 2): M15's box and margins on
        // the folder's page (the run's lines from x 133, its short texts
        // centred on M15's middle).
        "dossier",
        // …and the Enchanting Tales (TODO 4.11 wave 2): M15's margins in
        // Card Conjurer's rect (the run's lines from x 132–133, the rect's
        // 129 + 4).
        "enchantingtales",
        // …and the Doctor Who TARDIS (TODO 4.11 wave 2): M15's margins on the
        // police box's panels (the run's lines from x 129–132, its right ink
        // to 1365), the box on print's rows.
        "tardis",
        // …and the Ravnica City (TODO 4.61): M15's box and margins (the
        // pack's rules box is the accurate M15 pack's).
        "ravnicacity",
        // …and the OTJ Breaking News (TODO 4.11 wave 2): M15's margins on the
        // page's box between its rules (the run's lines from x 132).
        "breakingnews",
        // …and the Innistrad: Double Feature pair (TODO 5.9): M15's box.
        "doublefeature",
        "doublefeatureland",
        // …and the Modern Horizons 2 sketch pair (TODO 4.67): M15's box.
        "mh2sketch",
        "mh2sketchartifact",
        // …and the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B):
        // M15's margins in print's own column on the black body (TDM
        // #327–376 start their lines at 135.5 px, the rect's 131.5 + 4).
        "tdmclan",
      ].sort(),
    );
    for (const t of withPrintMargins) expect(getFrameProfile(t).rules.padPx, t).toEqual({ x: 4, y: 0 });
    // Borderless spreads M15's rules slot but keeps 9 / 18.
    for (const t of ["m15borderless", "m15borderlessartifact"] as const) {
      expect(getFrameProfile(t).rules.padPx, t).toBeUndefined();
      const layout = mainRulesLayout({ layout: getFrameProfile(t), rulesText: "Flying", aspect: PORTRAIT, show: {} });
      expect(layout.input.padPx).toEqual(RULES_BOX_PAD_PX);
    }
  });

  it("hands the layout the slot's box, ceiling, alignment and flavor bar", () => {
    for (const t of FRAME_TEMPLATE_VALUES) {
      const p = getFrameProfile(t);
      const layout = mainRulesLayout({ layout: p, rulesText: "Flying", flavorText: "Up.", aspect: aspectOf(p), show: {} });
      expect(layout.input.rect, t).toBe(p.rules.rect);
      // (A walker drawn in the plain box takes walkerSizePct — below.)
      expect(layout.input.sizePct, t).toBe(p.rules.sizePct);
      expect(layout.input.vAlign, t).toBe(p.rules.vAlign ?? "start");
      expect(layout.input.divider, t).toBe(p.flavorDivider !== false);
      expect(layout.orientation, t).toBe(p.orientation === "landscape" ? "landscape" : "portrait");
    }
  });

  it("fits the round-9 print references on the real M15 box, the plate drawn", () => {
    const m15 = getFrameProfile("m15");
    const fit = (text: string) => mainRulesLayout({ layout: m15, rulesText: text, aspect: PORTRAIT, show: { pt: true } });
    // The prints: 59.85 and 60.6 px. With the M15 box's print margins
    // (4 / 0 — the line box's own air above the ascenders is the prints'
    // top margin) EOE #30 takes the 60 px step the first cut's 6 px padding
    // missed by 3 px.
    const eoe = fit(EOE_30);
    expect(eoe.sizePx).toBe(60);
    expect(eoe.blocks.map((b) => b.lines.length)).toEqual([2, 3, 4]);
    expect(fit(TLA_112).sizePx).toBe(62);
    // A short text prints at the 9 pt ceiling.
    expect(fit("Flying, vigilance").sizePx).toBe(RULES_SIZE_PX.standard);
  });

  it("keeps the lines out of the P/T plate's ink — only on a card that draws the plate", () => {
    const m15 = getFrameProfile("m15");
    const plate = statInkRect(m15.pt!);
    const input = (text: string): RulesLayoutInput =>
      mainRulesLayout({ layout: m15, rulesText: text, aspect: PORTRAIT, show: { pt: true } }).input;
    const text = textReaching(input, plate);
    const kept = mainRulesLayout({ layout: m15, rulesText: text, aspect: PORTRAIT, show: { pt: true } });
    const bare = mainRulesLayout({ layout: m15, rulesText: text, aspect: PORTRAIT, show: { pt: false } });
    expect(bare.input.keepOuts).toEqual([]);
    expect(kept.input.keepOuts).toEqual([plate]);
    expect(kept.sizePx).toBeLessThan(bare.sizePx);
    for (const t of RULES_TARGETS) expect(hits(kept, plate, t), t).toBe(false);
    expect(RULES_TARGETS.some((t) => hits(bare, plate, t))).toBe(true);
  });

  it("keeps a plain-box walker's text out of its loyalty shield (the 0.78 / 0.88 fit rect is gone)", () => {
    // A planeswalker with no abilities (flavor only) draws the plain box,
    // top-aligned, over the shield's corner of the rules rect.
    const pw = getFrameProfile("m15pw");
    const shield = statInkRect(pw.loyalty!);
    const input = (flavor: string): RulesLayoutInput =>
      mainRulesLayout({ layout: pw, rulesText: null, flavorText: flavor, aspect: PORTRAIT, show: { loyalty: true } }).input;
    const flavor = textReaching(input, shield);
    const kept = mainRulesLayout({ layout: pw, rulesText: null, flavorText: flavor, aspect: PORTRAIT, show: { loyalty: true } });
    expect(kept.input.keepOuts).toEqual([shield]);
    expect(kept.clipped).toBe(false);
    for (const t of RULES_TARGETS) expect(hits(kept, shield, t), t).toBe(false);
    // The fit uses the whole rect (no narrowed fit box): a text that stays
    // clear of the shield prints at the walker ceiling.
    const short = mainRulesLayout({ layout: pw, rulesText: null, flavorText: "Short.", aspect: PORTRAIT, show: { loyalty: true } });
    expect(short.sizePx).toBe(RULES_SIZE_PX.compact);
    expect(linePositions(short, "hd").interior.width).toBe(
      rectPx(pw.rules.rect, "portrait", PORTRAIT, "hd").width - 2 * RULES_BOX_PAD_PX.x,
    );
  });

  it("caps a walker's text at the walker ceiling; any other card on the planeswalker frame keeps 68 px (never below v32's 67)", () => {
    const pw = getFrameProfile("m15pw");
    expect(walkerSizePct(pw)).toBe(RULES_SIZE_PX.compact / 1500);
    expect(pw.rules.sizePct).toBe(RULES_SIZE_PX.reduced / 1500);
    const walker = mainRulesLayout({ layout: pw, rulesText: "Flying", aspect: PORTRAIT, show: { loyalty: true } });
    const other = mainRulesLayout({ layout: pw, rulesText: "Flying", aspect: PORTRAIT, show: { pt: true } });
    expect(walker.sizePx).toBe(RULES_SIZE_PX.compact);
    expect(other.sizePx).toBe(RULES_SIZE_PX.reduced);
    // An override that lowers the rules size lowers the walkers with it; one
    // that raises it never lifts them past the cap.
    expect(walkerSizePct({ ...pw, rules: { ...pw.rules, sizePct: 0.03 } })).toBe(0.03);
    expect(walkerSizePct({ ...pw, rules: { ...pw.rules, sizePct: 0.06 } })).toBe(RULES_SIZE_PX.compact / 1500);
    // A frame without ability rows: the rules slot's size.
    expect(walkerSizePct(getFrameProfile("m15"))).toBe(getFrameProfile("m15").rules.sizePct);
  });

  it("sets a text too long for its box even at the floor from the box's top: the clip takes the tail, never the first line", () => {
    const token = getFrameProfile("m15token");
    expect(token.rules.vAlign).toBe("center");
    const long = `This land enters tapped. ${plainText(900)}`;
    const clipped = mainRulesLayout({ layout: token, rulesText: long, aspect: PORTRAIT, show: {} });
    expect(clipped.clipped).toBe(true);
    expect(clipped.sizePx).toBe(RULES_SIZE_PX.floor);
    expect(clipped.input.vAlign).toBe("start");
    for (const t of RULES_TARGETS) {
      const placed = linePositions(clipped, t);
      // The first line sits at the top of the interior, whole, inside the box.
      expect(placed.lines[0].top, t).toBe(placed.interior.top + placed.insetTop);
      expect(placed.lines[0].inkTop, t).toBeGreaterThanOrEqual(placed.box.top);
      expect(rulesDraw(clipped, t).vAlign).toBe("start");
    }
    // A text that fits keeps the slot's alignment; so does a layout clipped
    // only by a keep-out (it fits the box).
    const short = mainRulesLayout({ layout: token, rulesText: "This land enters tapped.", aspect: PORTRAIT, show: {} });
    expect(short.input.vAlign).toBe("center");
    const unfitted = fitRulesLayout({ ...clipped.input, vAlign: "center" });
    expect(fromTopWhenOverflowing(unfitted).input.vAlign).toBe("start");
    expect(fromTopWhenOverflowing({ ...unfitted, checks: { hd: { ...unfitted.checks.hd, overflowPx: 0 }, default: { ...unfitted.checks.default, overflowPx: 0 } } }).input.vAlign).toBe("center");
  });

  it("judges a keep-out glyph by glyph: a word with no descender just above the plate clears it", () => {
    const m15 = getFrameProfile("m15");
    const plate = statInkRect(m15.pt!);
    let found = false;
    // A last line ending in "tokens." — no descender — whose line band (0.20
    // em below the baseline for every letter) dips into the plate while its
    // glyphs (0.02 em) stay above it.
    for (let chars = 100; chars < 900 && !found; chars += 4) {
      const text = `${plainText(chars)} tokens.`;
      for (const s of [76, 74, 72, 70, 68, 66, 64, 62, 60]) {
        const at = layoutRulesAt({ ...mainRulesLayout({ layout: m15, rulesText: text, aspect: PORTRAIT, show: { pt: true } }).input }, s);
        if (at.checks.hd.overflowPx > 0 || at.checks.default.overflowPx > 0) continue;
        const placed = linePositions(at, "hd");
        const k = rectPx(plate, "portrait", PORTRAIT, "hd");
        const last = placed.lines[placed.lines.length - 1];
        const bandHits = placed.lines.some((l) => l.inkRight > k.left && l.inkLeft < k.right && l.inkBottom > k.top && l.inkTop < k.bottom);
        if (bandHits && !inkEntersRect(at, plate, "hd") && !inkEntersRect(at, plate, "default") && last.inkBottom > k.top) {
          // The band alone would have stepped the text down; the glyphs don't.
          expect(at.checks.hd.keepOutHit).toBe(false);
          expect(at.checks.default.keepOutHit).toBe(false);
          found = true;
          break;
        }
      }
    }
    expect(found).toBe(true);
  });

  it("keeps a battle's text out of the shield its master paints — on EVERY battle, a defense or none", () => {
    // TODO 4.21b: the defense shield is part of Card Conjurer's master, so
    // it is on the card whether or not a value is drawn in it (the MSE
    // profile drew a disc, and kept the text out only when it drew one).
    const battle = getFrameProfile("battle");
    const aspect = aspectOf(battle);
    const shield = statInkRect(battle.defense!);
    expect(shield).toBe(battle.defense!.paintedRect);
    // The shield reaches into the rules box from its bottom-right corner.
    const box = battle.rules.rect;
    expect(shield.leftPct).toBeLessThan(box.leftPct + box.widthPct);
    expect(shield.topPct).toBeLessThan(box.topPct + box.heightPct);
    expect(shield.topPct).toBeGreaterThan(box.topPct);
    const text = textReaching((rulesText) => mainRulesLayout({ layout: battle, rulesText, aspect, show: {} }).input, shield);
    for (const show of [{ defense: true }, { defense: false }, {}]) {
      const layout = mainRulesLayout({ layout: battle, rulesText: text, aspect, show });
      expect(layout.input.keepOuts, JSON.stringify(show)).toEqual([shield]);
      expect(layout.clipped, JSON.stringify(show)).toBe(false);
      for (const t of RULES_TARGETS) expect(hits(layout, shield, t), `${JSON.stringify(show)} ${t}`).toBe(false);
    }
    // Without the keep-out the same text runs a line under the shield.
    const bare = fitRulesLayout({ ...mainRulesLayout({ layout: battle, rulesText: text, aspect, show: {} }).input, keepOuts: [] });
    expect(RULES_TARGETS.some((t) => hits(bare, shield, t))).toBe(true);
  });

  it("draws the landscape box on the 2100 px HD card", () => {
    const battle = getFrameProfile("battle");
    const layout = mainRulesLayout({ layout: battle, rulesText: "Flying", aspect: 5 / 7, show: {} });
    expect(layout.orientation).toBe("landscape");
    // The battle and both split halves print at the 9 pt ladder top (TODO
    // 4.21b: MOM #21 sets 76 px, TSR #161 / #186 too) — the same 76 HD px a
    // portrait card's full box takes, on the 2100 px card.
    expect(layout.sizePx).toBe(RULES_SIZE_PX.standard);
    const split = getFrameProfile("split");
    expect(mainRulesLayout({ layout: split, rulesText: "Flying", aspect: 5 / 7, show: {} }).sizePx).toBe(RULES_SIZE_PX.standard);
    expect(secondFaceRulesLayout({ layout: split, rulesText: "Flying", aspect: 5 / 7, show: {} })!.sizePx).toBe(RULES_SIZE_PX.standard);
    expect(rulesTargetFor(2100, "landscape")).toBe("hd");
    expect(rulesTargetFor(1050, "landscape")).toBe("default");
    expect(rulesTargetFor(1500, "portrait")).toBe("hd");
    expect(rulesTargetFor(750, "portrait")).toBe("default");
  });
});

describe("the adventure page and the second faces", () => {
  it("fits the adventure page with its own padding, alignment and the plate as a keep-out", () => {
    const adv = getFrameProfile("adventure");
    const layout = adventureRulesLayout({ layout: adv, rulesText: "Draw a card.", aspect: PORTRAIT, show: { pt: true } })!;
    expect(layout.input.rect).toBe(adv.adventure!.rules.rect);
    expect(layout.input.padPx).toEqual(ADVENTURE_PAGE_PAD_PX);
    // Centred on its page, as the prints set it (layout v38, TODO 4.21a).
    expect(layout.input.vAlign).toBe("center");
    expect(layout.sizePx).toBe(RULES_SIZE_PX.compact);
    expect(adventureRulesLayout({ layout: getFrameProfile("m15"), rulesText: "x", aspect: PORTRAIT, show: {} })).toBeNull();
    // The creature's own page (the main box) reaches the P/T plate.
    expect(adv.rules.rect.leftPct + adv.rules.rect.widthPct).toBeGreaterThan(statInkRect(adv.pt!).leftPct);
  });

  it("lays a second face out in its own unturned frame, at its padding and alignment", () => {
    for (const t of ["flip", "split", "aftermath"] as const) {
      const p = getFrameProfile(t);
      const layout = secondFaceRulesLayout({ layout: p, rulesText: "Draw a card.", aspect: aspectOf(p), show: {} })!;
      expect(layout.input.rect, t).toBe(p.secondFace!.rules.rect);
      // Split's halves take their own padding — none: their rects are the
      // text columns (the next test); flip and aftermath take a second
      // face's default.
      expect(layout.input.padPx, t).toEqual(t === "split" ? p.rules.padPx : SECOND_FACE_PAD_PX);
      expect(layout.input.vAlign, t).toBe(p.secondFace!.rules.vAlign ?? "start");
    }
    // Both split halves centre their block in the box, as the prints do
    // (TODO 4.21b: the ink of MH2 #123 / #60 and TSR #161 / #186's texts is
    // centred on 1178.5 px ± 2) — the right half exactly like the left.
    const split = getFrameProfile("split");
    expect(split.rules.vAlign).toBe("center");
    expect(split.secondFace!.rules.vAlign).toBe("center");
    const left = mainRulesLayout({ layout: split, rulesText: "Draw a card.", aspect: 5 / 7, show: {} });
    const right = secondFaceRulesLayout({ layout: split, rulesText: "Draw a card.", aspect: 5 / 7, show: {} })!;
    for (const target of RULES_TARGETS) {
      const [l, r] = [linePositions(left, target), linePositions(right, target)];
      // The same rows on both halves, one half apart.
      expect(r.top).toBe(l.top);
      expect(r.interior.top).toBe(l.interior.top);
      expect(r.lines.map((line) => [line.top, line.height, line.inkTop, line.inkBottom])).toEqual(
        l.lines.map((line) => [line.top, line.height, line.inkTop, line.inkBottom]),
      );
      // …the right half's lines one half (966 HD px) over.
      const dx = ((split.secondFace!.rules.rect.leftPct - split.rules.rect.leftPct) / 100) * (target === "hd" ? 2100 : 1050);
      expect(dx).toBeCloseTo(target === "hd" ? 966 : 483, 6);
      r.lines.forEach((line, i) => expect(line.left - l.lines[i].left, `line ${i}`).toBeCloseTo(dx, 0));
      // A short text sits well inside the box, the air split evenly.
      expect(r.top).toBeGreaterThan(r.interior.top + 100 * (target === "hd" ? 1 : 0.5));
    }
  });

  const SPLIT_KEYS = ["w", "u", "b", "r", "g", "c", "m"];
  const splitMasters = SPLIT_KEYS.map((k) => `split/${k}.png`);
  // The paper each half's rules rect lies in, on the Card Conjurer masters
  // (the frames bucket: FRAMES_BUILD_DIR, else .frames-build; CI fetches
  // them): HD px left of / right of the rect before the box's own outline.
  it.skipIf(!haveBucketMasters(splitMasters))(
    "sets both split halves' rules rects INSIDE the paper of every colour master: no textbox border to pad past (set FRAMES_BUILD_DIR if skipped)",
    async () => {
      const split = getFrameProfile("split");
      const halves = [
        { name: "left", rect: split.rules.rect },
        { name: "right", rect: split.secondFace!.rules.rect },
      ];
      const widest = { left: 0, right: 0 };
      const margin = { left: Infinity, right: Infinity };
      for (const color of SPLIT_KEYS) {
        const { data, info } = await sharp(bucketMaster(`split/${color}.png`)!).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        expect([info.width, info.height], color).toEqual([2100, 1500]);
        const px = (x: number, y: number) => [0, 1, 2].map((c) => data[(y * info.width + x) * 3 + c]);
        for (const { rect } of halves) {
          const box = rectPx(rect, "landscape", 5 / 7, "hd");
          const mid = Math.round(box.left + box.width / 2);
          for (let y = Math.ceil(box.top); y < box.bottom; y += 4) {
            const ref = Array.from({ length: 100 }, (_, i) => px(mid - 200 + 4 * i, y)).sort(
              (a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]),
            )[50];
            // Paper: within 40 of the row's own median on every channel (the
            // Card Conjurer paper is mottled; its outline is a saturated
            // colour or a dark grey, 100+ away).
            const paper = (x: number) => px(x, y).every((v, c) => Math.abs(v - ref[c]) <= 40);
            // No border INSIDE the rect: its first and last px are paper.
            let l = Math.ceil(box.left);
            while (!paper(l)) l += 1;
            let r = Math.floor(box.right) - 1;
            while (!paper(r)) r -= 1;
            widest.left = Math.max(widest.left, l - Math.ceil(box.left));
            widest.right = Math.max(widest.right, Math.floor(box.right) - 1 - r);
            // …and the paper runs on past it: how far, before the outline.
            let out = Math.ceil(box.left);
            while (paper(out - 1)) out -= 1;
            margin.left = Math.min(margin.left, Math.ceil(box.left) - out);
            let outR = Math.floor(box.right) - 1;
            while (paper(outR + 1)) outR += 1;
            margin.right = Math.min(margin.right, outR - (Math.floor(box.right) - 1));
          }
        }
      }
      expect(widest).toEqual(SPLIT_TEXTBOX_BORDER_PX);
      expect(SPLIT_TEXTBOX_BORDER_PX).toEqual({ left: 0, right: 0 });
      // The paper is 211–1025 px round the pack's 228–1008 rect (and the
      // same on the right half): 17 px either side, on every colour.
      expect(margin.left).toBeGreaterThanOrEqual(14);
      expect(margin.left).toBeLessThanOrEqual(18);
      expect(margin.right).toBeGreaterThanOrEqual(14);
      expect(margin.right).toBeLessThanOrEqual(18);
    },
  );

  it("keeps every line's ink of both split halves inside its rules rect's paper margin, at both targets and every ladder size", () => {
    const split = getFrameProfile("split");
    // Every line's ink — an italic "f" leading a reminder, an overhanging
    // last glyph — may leave the rect (the column has no padding) but never
    // by more than a few px: the paper runs 17 px past it on both sides
    // (the test above), on both halves, at both targets, at every size the
    // ladder reaches.
    const texts = [
      "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nEach opponent loses X life. You gain life equal to the life lost this way.",
      "(from your graveyard) (fff jjj of) " + plainText(60),
      plainText(900),
    ];
    const layouts = [
      ...texts.map((t) => mainRulesLayout({ layout: split, rulesText: t, aspect: 5 / 7, show: {} })),
      ...texts.map((t) => secondFaceRulesLayout({ layout: split, rulesText: t, aspect: 5 / 7, show: {} })!),
      ...[64, 52, 42].flatMap((s) => [
        layoutRulesAt(mainRulesLayout({ layout: split, rulesText: texts[1], aspect: 5 / 7, show: {} }).input, s),
        layoutRulesAt(secondFaceRulesLayout({ layout: split, rulesText: texts[1], aspect: 5 / 7, show: {} })!.input, s),
      ]),
    ];
    for (const layout of layouts) {
      for (const target of RULES_TARGETS) {
        const placed = linePositions(layout, target);
        const scale = target === "hd" ? 1 : 0.5;
        // The column is the rect (no border inside it, no padding)…
        expect(placed.interior.left, target).toBeGreaterThanOrEqual(placed.box.left);
        expect(placed.interior.left - placed.box.left, target).toBeLessThanOrEqual(12 * scale);
        expect(placed.interior.left + placed.interior.width, target).toBeLessThanOrEqual(placed.box.left + placed.box.width + 0.5);
        // …and no glyph's ink leaves the paper's 14 px margin round it.
        const paper = { left: placed.box.left - 14 * scale, right: placed.box.left + placed.box.width + 14 * scale };
        for (const line of placed.lines) {
          expect(line.inkLeft, `${layout.sizePx} ${target} line ${line.block}.${line.line}`).toBeGreaterThanOrEqual(paper.left);
          expect(line.inkRight, `${layout.sizePx} ${target} line ${line.block}.${line.line}`).toBeLessThanOrEqual(paper.right);
        }
      }
    }
  });

  it("turns the flip face's P/T into its own frame", () => {
    const flip = getFrameProfile("flip");
    const face = flip.secondFace!;
    // Drawn, the upside-down P/T's keep-out is its PLATE's measured ink
    // (layout v38, TODO 4.21a: the bottom plate drawn unturned at its box —
    // the value turns about its own centre by 180° inside it).
    const [pt] = drawnStatInk(flip, { secondFacePt: true }, PORTRAIT);
    const plateInk = plateInkRect(face.pt!.plateAssetPathTemplate!, face.pt!.plateRect!)!;
    expect(pt.leftPct).toBeCloseTo(plateInk.leftPct, 9);
    expect(pt.topPct).toBeCloseTo(plateInk.topPct, 9);
    expect(pt.widthPct).toBeCloseTo(plateInk.widthPct, 9);
    expect(pt.heightPct).toBeCloseTo(plateInk.heightPct, 9);
    // The ink lies on the plate's box, under the value's rect.
    expect(plateInk.leftPct).toBeGreaterThanOrEqual(face.pt!.plateRect!.leftPct);
    expect(plateInk.topPct + plateInk.heightPct).toBeLessThanOrEqual(face.pt!.plateRect!.topPct + face.pt!.plateRect!.heightPct);
    expect(drawnStatInk(flip, { secondFacePt: false }, PORTRAIT)).toEqual([]);
    // In the face's unturned frame it is mirrored through the box's centre.
    const layout = secondFaceRulesLayout({ layout: flip, rulesText: "x", aspect: PORTRAIT, show: { secondFacePt: true } })!;
    const [k] = layout.input.keepOuts!;
    const box = face.rules.rect;
    const centre = { x: box.leftPct + box.widthPct / 2, y: box.topPct + box.heightPct / 2 };
    expect(k.leftPct + k.widthPct / 2).toBeCloseTo(2 * centre.x - (pt.leftPct + pt.widthPct / 2), 9);
    expect(k.topPct + k.heightPct / 2).toBeCloseTo(2 * centre.y - (pt.topPct + pt.heightPct / 2), 9);
  });
});

/** Every line top, flowed from a draw's box, padding, headroom and margins
 *  the way the renderers' flex boxes stack them. */
function flowedTops(d: RulesDraw, placed: RulesPlacement): number[] {
  const { box } = placed;
  const interiorHeight = box.height - d.pad.top - d.pad.bottom;
  let total = d.insetTop + d.insetBottom;
  for (const b of d.blocks) {
    total += b.kind === "blank" ? b.marginTop + b.height : (b.bar ? b.bar.above + b.bar.thickness + b.bar.below : b.marginTop) + b.lines.length * d.linePx;
  }
  const offset = d.vAlign === "center" ? (interiorHeight - total) / 2 : d.vAlign === "end" ? interiorHeight - total : 0;
  let y = box.top + d.pad.top + offset + d.insetTop;
  const tops: number[] = [];
  for (const b of d.blocks) {
    if (b.kind === "blank") {
      y += b.marginTop + b.height;
      continue;
    }
    y += b.bar ? b.bar.above + b.bar.thickness + b.bar.below : b.marginTop;
    for (let i = 0; i < b.lines.length; i += 1) {
      tops.push(y);
      y += d.linePx;
    }
  }
  return tops;
}

describe("rulesDraw — the geometry both renderers draw", () => {
  const texts: [string, string | null, string | null][] = [
    ["paragraphs", "Flying\nWhen this creature enters, draw a card.\n{T}: Add {G}.", null],
    ["blank lines", "Flying\n\nScry 2.\n\n\nDraw a card.", null],
    ["flavor with bar", EOE_30, "\"The line holds.\"\n—Captain"],
    ["flavor only", null, "Once upon a time."],
  ];
  for (const template of ["m15", "retro", "m15pw", "battle"] as const) {
    it(`flows every line to its placement on ${template}, at both targets`, () => {
      const p = getFrameProfile(template);
      for (const [name, rules, flavor] of texts) {
        const layout = mainRulesLayout({ layout: p, rulesText: rules, flavorText: flavor, aspect: aspectOf(p), show: { pt: true } });
        for (const t of RULES_TARGETS) {
          const placed = linePositions(layout, t);
          const d = rulesDraw(layout, t);
          const tops = flowedTops(d, placed);
          expect(tops.length, `${name} ${t}`).toBe(placed.lines.length);
          tops.forEach((y, i) => expect(y, `${name} ${t} line ${i}`).toBeCloseTo(placed.lines[i].top, 9));
          // The padding is the interior's inset (side headroom included).
          expect(placed.box.left + d.pad.left).toBe(placed.interior.left);
          expect(placed.box.top + d.pad.top).toBe(placed.interior.top);
          // A line's px, the runs' line height exactly its box.
          expect(d.fontPx * d.lineHeight).toBeCloseTo(d.linePx, 9);
          expect(d.fontPx).toBe(layout.sizePx * (t === "hd" ? 1 : 0.5));
        }
      }
    });
  }

  it("splits the flavor gap around the bar (4 px at HD, 2 at 750, on the v33 hairline's centre), or keeps the no-bar gap", () => {
    const withBar = mainRulesLayout({ layout: getFrameProfile("m15"), rulesText: "Flying", flavorText: "Up.", aspect: PORTRAIT, show: {} });
    const [, flavor] = rulesDraw(withBar, "hd").blocks;
    // 96 % of the column, centred (TODO 3.19): M15's 1245 px box less its
    // 4 / 0 px print margins and side headroom.
    const column = linePositions(withBar, "hd").interior.width;
    const width = Math.round(column * 0.96);
    expect(flavor).toMatchObject({
      kind: "flavor",
      marginTop: 0,
      bar: { above: 29, below: 28, thickness: 4, width, inset: Math.floor((column - width) / 2) },
    });
    const [, small] = rulesDraw(withBar, "default").blocks;
    expect(small).toMatchObject({ bar: { above: 15, below: 14, thickness: 2 } });
    const noBar = mainRulesLayout({ layout: getFrameProfile("retro"), rulesText: "Flying", flavorText: "Up.", aspect: PORTRAIT, show: {} });
    expect(rulesDraw(noBar, "hd").blocks[1]).toMatchObject({ kind: "flavor", marginTop: 42, bar: null });
    // Paragraphs: the fixed 24 px (12 at 750).
    const paras = mainRulesLayout({ layout: getFrameProfile("m15"), rulesText: "Flying\nTrample", aspect: PORTRAIT, show: {} });
    expect(rulesDraw(paras, "hd").blocks[1]).toMatchObject({ kind: "rules", marginTop: 24 });
    expect(rulesDraw(paras, "default").blocks[1]).toMatchObject({ kind: "rules", marginTop: 12 });
  });

  it("draws U+2212 as the hyphen-minus MPlantin has, in both renderers", () => {
    expect(rulesWordText("−2/−2")).toBe("-2/-2");
    expect(rulesWordText("Draw")).toBe("Draw");
  });
});

describe("side ink — a glyph past its advance never meets the clip", () => {
  const m15 = getFrameProfile("m15");
  const at = (rulesText: string, flavorText: string | null, sizePx: number) =>
    layoutRulesAt({ ...mainRulesLayout({ layout: m15, rulesText, flavorText, aspect: PORTRAIT, show: {} }).input }, sizePx);

  it("moves the column in past a line-starting italic f / j / p (0.13 / 0.13 / 0.07 em left of it)", () => {
    // Flavor lines that start with "faith" and "justice".
    const layout = at("Flying", "Born with wings of light and a sword of faith, she is the embodiment of divine justice.", 76);
    const starts = layout.blocks[1].lines.map((l) => (l.runs[0][0] as { v: string }).v.charAt(0));
    expect(starts.some((c) => "fjp".includes(c))).toBe(true);
    for (const t of RULES_TARGETS) {
      const placed = linePositions(layout, t);
      for (const l of placed.lines) expect(l.inkLeft, t).toBeGreaterThanOrEqual(placed.box.left);
    }
    expect(layout.sideInsets.hd.left).toBeGreaterThan(0);
  });

  it("keeps a roman f that ends a line (0.10 em right of its advance) inside the box", () => {
    for (let words = 6; words < 40; words += 1) {
      const text = `${plainText(600).split(" ").slice(0, words).join(" ")} of`;
      const layout = at(text, null, 76);
      for (const t of RULES_TARGETS) {
        const placed = linePositions(layout, t);
        for (const l of placed.lines) expect(l.inkRight, `${words} ${t}`).toBeLessThanOrEqual(placed.box.left + placed.box.width);
      }
    }
  });

  it("needs none with the default padding at a typical size", () => {
    const layout = mainRulesLayout({ layout: getFrameProfile("retro"), rulesText: plainText(200), aspect: PORTRAIT, show: {} });
    expect(layout.sideInsets).toEqual({ hd: { left: 0, right: 0 }, default: { left: 0, right: 0 } });
  });
});
