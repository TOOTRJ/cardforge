import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { faceOf } from "@/lib/cards/type-faces";

// ---------------------------------------------------------------------------
// Preview ⇄ bake parity guards (CLAUDE.md: the browser preview and the Satori
// bake must stay pixel-identical). These pin the places the 2026-09-22 audit
// found drifting, plus the pure helpers the OG/oEmbed routes use to size a
// landscape (Battle) render.
// ---------------------------------------------------------------------------

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const BAKE = read("lib/render/card-image.tsx");
const PREVIEW = read("components/cards/card-preview.tsx");
const SET_SYMBOL = read("components/cards/set-symbol.tsx");

describe("the transform front's reverse P/T (TODO 5.1a; a rules float since 5.1d)", () => {
  it("both renderers build DrawnStats.reversePt from the ONE helper, only while the digits are drawn", () => {
    expect(BAKE).toMatch(
      /reversePt:\s*layout\.reversePt && card\.dfc\?\.otherFace\.printsPt\s*\? endAlignedStatKeepOut\(layout\.reversePt, ptValue\(card\.dfc\.otherFace\.power, card\.dfc\.otherFace\.toughness\), orientationFromAspect\(aspect\)\)\s*: null,/,
    );
    expect(PREVIEW).toContain("const reversePtValue = layout.reversePt && dfc?.otherFace.printsPt ? ptValue(dfc.otherFace.power, dfc.otherFace.toughness) : null;");
    expect(PREVIEW).toContain("endAlignedStatKeepOut(layout.reversePt, reversePtValue, orientationFromAspect(aspect))");
    expect(PREVIEW).toContain("reversePt: reversePtKeepOut,");
  });
});

describe("set symbol", () => {
  it("uses ONE rarity ink table in the bake and the preview, with no preview-only gradient", () => {
    expect(BAKE).toContain("const RARITY_SET_SYMBOL_COLOR: Record<Rarity, string> = RARITY_INK;");
    expect(BAKE).not.toMatch(/uncommon: "#9a9aa8"/);
    expect(SET_SYMBOL).toContain("RARITY_INK");
    expect(SET_SYMBOL).not.toContain("ss-grad");
  });

  it("hands the profile's keyline to every set symbol in both renderers; the bake draws it as copies", () => {
    // Both call sites (inline in the type band, and symbolRect's box), each
    // through setSymbolKeylineOf — the rarity's own keyline where the profile
    // names one (the Room's dark keyline on an uncommon, a rare and a mythic,
    // layout v85), else the profile's.
    expect(PREVIEW.match(/keyline=\{setSymbolKeylineOf\(layout, rarity\)\}/g)).toHaveLength(2);
    expect(BAKE.match(/keyline=\{setSymbolKeylineOf\(layout, card\.rarity as Rarity \| null\)\}/g)).toHaveLength(2);
    expect(PREVIEW).not.toContain("keyline={layout.setSymbolKeyline}");
    expect(BAKE).not.toContain("keyline={layout.setSymbolKeyline}");
    expect(SET_SYMBOL).toContain("textShadow: keyline");
    // A multi-layer keyline never reaches Satori as a text-shadow (librsvg
    // keeps one layer): offset copies under the glyph.
    expect(BAKE).toContain("const copies = textShadowCopies(keyline, fontSize);");
  });

  it("sizes every set symbol from lib/cards/set-symbol-size.ts in both renderers (layout v32)", () => {
    // One size + drawn width per card, from the same helper and inputs.
    expect(PREVIEW).toContain("setSymbolSize(layout, setSymbolSource(setIconUrl, setIconCode))");
    expect(BAKE).toContain("setSymbolSize(layout, setSymbolSource(card.setIconUrl, card.setIconCode))");
    // Both call sites draw at it — the preview in cqw, the bake in whole px —
    // and the preview lays a glyph out at the table's advance, the width the
    // bake reserves for a centred type line (setSymbolDrawnPx; the bake-only
    // fontkit measure is gone).
    expect(PREVIEW.match(/size=\{cqw\(setSymbol\.sizePct\)\}/g)).toHaveLength(2);
    expect(PREVIEW.match(/width=\{cqw\(setSymbol\.drawnWidthPct\)\}/g)).toHaveLength(2);
    expect(BAKE.match(/fontSize=\{fpx\(setSymbol\.sizePct, width\)\}/g)).toHaveLength(2);
    expect(BAKE).toContain("setSymbolDrawnPx(setSymbol, width)");
    expect(BAKE).not.toContain("keyruneAdvancePx");
    // The type line's fit reserves the symbol as drawn — the same width and
    // ink start in both (fitTypeLineBand; its old path's box × 1.3 reads the
    // same box), and both pull a measured band's inline symbol by the same
    // amount (inlineSymbolPullPct) and never shrink it.
    // (A frame that prints no set symbol — FrameProfile.noSetSymbol, the
    // source-material frame, TODO 4.36 — reserves none, in both.)
    for (const src of [PREVIEW, BAKE]) {
      expect(src).toContain("symbolWidthPct: layout.noSetSymbol ? null : setSymbol.drawnWidthPct,");
      expect(src).toContain("symbolInkLeftPct: layout.noSetSymbol ? 0 : setSymbol.inkLeftPct,");
      expect(src).toContain("const symbolPull = inlineSymbolPullPct(layout, layout.noSetSymbol ? null : setSymbol);");
    }
    expect(PREVIEW).toContain('? { flexShrink: 0, ...(symbolPull ? { marginLeft: `-${cqw(symbolPull)}` } : {}) }');
    expect(BAKE).toContain("? { flexShrink: 0, ...(symbolPull ? { marginLeft: -Math.round(symbolPull * width) } : {}) }");
    expect(PREVIEW).toContain("style={inlineSymbolStyle}");
    expect(BAKE).toContain("wrap={inlineSymbolWrap}");
    expect(read("lib/cards/render-tiers.ts")).toContain("setSymbolBoxPct(layout) * 1.3");
    // No renderer re-derives the size on its own.
    for (const src of [PREVIEW, BAKE]) expect(src).not.toMatch(/symbolSizePct \?\?/);
  });
});

describe("watermark", () => {
  it("caps the image width at 86% of the rules box in both renderers", () => {
    expect(PREVIEW).toContain('maxWidth: "86%"');
    expect(BAKE).toContain("maxWidth: Math.round((layout.rules.rect.widthPct / 100) * width * 0.86)");
  });
});

describe("Satori layout traps", () => {
  it("never wraps bake layers in a Fragment", () => {
    // Satori lays a Fragment out as a zero-width flex item, so %-positioned
    // children collapse to x = 0 — the etched finish drew an 18 px gold strip
    // down the card's left edge that way (owner review 2026-09-25). (Satori
    // also ignores `inset`: the foil sheen still uses it and has never baked
    // — TODO 6.5.)
    const code = BAKE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/<>|<\/>|<(React\.)?Fragment\b/);
  });
});

describe("title band", () => {
  it("keeps the same name/cost gap and never truncates the title in the bake only", () => {
    // The band gap (2 % of the card's width), or a title slot's own
    // (TextSlot.bandGapPct: the Room's doors, layout v85) — the gap the fit's
    // room is measured with (titleBandGapPct), in both renderers.
    expect(PREVIEW).toContain('gap: slot.bandGapPct === undefined ? "2cqw" : cqw(titleBandGapPct(slot)),');
    expect(BAKE).toContain("gap: fpx(titleBandGapPct(slot), cardWidth),");
    expect(BAKE).not.toContain(".slice(0, 80)");
  });
});

describe("text dy (TextSlot.dy, TODO 4.20)", () => {
  it("moves the front-face name and type line text — and nothing else — in both renderers", () => {
    // The preview translates by dy in cqw, the bake by the whole px: the
    // same mechanism as costDy (tests/unit/render/text-dy-bake.test.tsx
    // measures it on a real bake, the preview's twin in
    // tests/unit/components/text-dy-preview.test.tsx).
    // Both from slotTextDy (a shrunk measured line also keeps its baseline),
    // at the size each draws: the preview's fit, the bake's whole px.
    expect(PREVIEW).toContain("const dy = slotTextDy(slot, drawnSizePct);");
    expect(PREVIEW).toContain("return dy ? { transform: `translateY(${cqw(dy)})` } : {};");
    expect(BAKE).toContain("const dyPct = slotTextDy(slot, drawnSizePct);");
    expect(BAKE).toContain("const dy = dyPct ? fpx(dyPct, cardWidth) : 0;");
    expect(BAKE).toContain("return dy ? { transform: `translate(0px, ${dy}px)` } : {};");
    // The name, the type line and each half of a split type line.
    expect(PREVIEW).toContain("...textDy(layout.title, titleSizePct)");
    expect(PREVIEW.match(/\.\.\.textDy\(layout\.title\)/g)).toHaveLength(1);
    expect(PREVIEW).toContain("...textDy(layout.type, typeSizePct)");
    expect(PREVIEW.match(/\.\.\.textDy\(slot\)/g)).toHaveLength(2);
    expect(BAKE).toContain("...textDyBake(layout.title, width, titleSlot.sizePct)");
    expect(BAKE).toContain("...textDyBake(layout.type, width, typeSlot.sizePct)");
    expect(BAKE.match(/\.\.\.textDyBake\(slot, cardWidth\)/g)).toHaveLength(1);
    // …and the two bands of an UNTURNED measured second face (split's right
    // half, TODO 4.21b), which is drawn as the front draws its own.
    expect(PREVIEW).toContain("...textDy(slot.title, faceTitleSizePct)");
    expect(PREVIEW).toContain("...textDy(slot.type, faceTypeSizePct)");
    expect(BAKE).toContain("...textDyBake(slot.title, cardWidth, faceTitleSlot.sizePct)");
    expect(BAKE).toContain("...textDyBake(slot.type, cardWidth, faceTypeSlot.sizePct)");
    // Nowhere else: a turned second face (flip, aftermath) and the adventure
    // panel keep centring their text in the rect.
    expect(PREVIEW.match(/textDy\(/g)).toHaveLength(8);
    expect(BAKE.match(/textDyBake\(/g)).toHaveLength(6);
  });
});

describe("display-font lines", () => {
  it("hand every title, type line and display footer to displayLine in both renderers", () => {
    // Satori places a word after a space at unkerned advances (TODO 4.31):
    // a single-line Beleren text must reach either renderer as one run.
    for (const src of [BAKE, PREVIEW]) {
      expect(src).not.toMatch(/>\s*\{(title|safeTitle|name|typeLine)\}\s*<\/span>/);
    }
    // The footer's artist line is ONE helper's string in both renderers
    // (footerArtistLine: the profile's prefix — "Art: " unless it says
    // otherwise, TODO 4.8.0 — and the credit), set through slotLine in the
    // footer's own face (footerFace).
    // The line is null on a footer that omits a card's missing credit
    // (TextSlot.noArtist, TODO 4.10c): then neither renderer draws a footer.
    expect(PREVIEW).toContain("const footerArtist = footerArtistLine(layout.footer, layout.dungeon && !face.artUrl ? null : face.artistCredit);");
    expect(PREVIEW).toContain("{!collector && layout.footer && footerInkResolved && footerArtist !== null ? (");
    // (…the artist line a riding brush leaves room for cut ONCE for both
    // renderers first — inlineBrushFooterLine, the futureshifted footer;
    // every other footer's line as given.)
    expect(PREVIEW).toContain("{slotLine(footerFace(layout.footer).id, inlineBrushFooterLine(layout, footerArtist))}");
    expect(BAKE).toContain("artist: inlineBrushFooterLine(layout, footerArtist),");
    expect(PREVIEW).toContain("{slotLine(footerFace(layout.footer).id, footerWatermark)}");
    // The bake's footer (FooterBake, which also draws the outline copies)
    // takes the same artist line and custom mark through slotLine.
    expect(BAKE).toContain("const footerArtist = footerArtistLine(layout.footer, layout.dungeon && !card.artUrl ? null : card.artistCredit);");
    expect(BAKE).toContain(": layout.footer && footerInkResolved && footerArtist !== null");
    expect(BAKE).toContain("const face = footerFace(slot);");
    expect(BAKE).toContain("const line = slotLine(face.id, artist);");
    expect(BAKE).toContain("const mark = watermarkText && !aligned ? slotLine(face.id, watermarkText) : null;");
    // No renderer spells the prefix itself.
    for (const src of [BAKE, PREVIEW]) expect(src).not.toMatch(/["'`]Art: /);
    // The name: whole, or as fitted (fitTitleBand: before a detached cost,
    // and anywhere on a measured slot, TODO 4.20) — through the band-line
    // helper, which hands a line with no italic words (layout v81) to
    // displayLine exactly as before, and a styled one to its runs
    // (lib/cards/styled-line.ts).
    expect(BAKE).toContain(": bandLineBake(titleSlot, titleSegments, titleFit ? titleFit.text : title, fpx(titleSlot.sizePct, width));");
    expect(PREVIEW).toContain(
      ": bandLinePreview(layout.title, titleSegments, titleFit ? titleFit.text : safeTitle, titleFit ? titleSizePct : layout.title.sizePct)}",
    );
    expect(BAKE).toMatch(/function bandLineBake\([^)]*\): React\.ReactNode \{\n\s*if \(!segments\) return displayLine\(text\);/);
    expect(PREVIEW).toMatch(/function bandLinePreview\([^)]*\): ReactNode \{\n\s*if \(!segments\) return displayLine\(text\);/);
    // …and a small-caps name (TODO 4.53) draws the same line in its runs.
    expect(BAKE).toContain(
      "? smallCapsRunsBake(titleSlot, displayLine(titleFit ? titleFit.text : title), fpx(titleSlot.sizePct, width), titleSegments)",
    );
    expect(PREVIEW).toContain(
      "? smallCapsRunsPreview(layout.title, titleFit ? titleSizePct : layout.title.sizePct, displayLine(titleFit ? titleFit.text : safeTitle), titleSegments)",
    );
    // The type line as fitted (cut with a "…" only past the floor, the same
    // string in both): the front's, the adventure panel's, a second face's.
    expect(BAKE).toContain("const typeSpanText = bandLineBake(typeSlot, typeSegments, typeText, fpx(typeSlot.sizePct, width));");
    expect(BAKE).toContain("const typeText = typeFit ? typeFit.text : typeLine;");
    expect(PREVIEW).toContain("{bandLinePreview(layout.type, typeSegments, typeFit.text, typeSizePct)}");
    expect(BAKE.match(/bandLineBake\(typeSlot, typeSegments, typeFit \? typeFit\.text : typeLine, /g)).toHaveLength(1);
    expect(PREVIEW.match(/bandLinePreview\(slot\.type, typeSegments, typeFit \? typeFit\.text : typeLine, /g)).toHaveLength(1);
    for (const src of [PREVIEW, BAKE]) {
      expect(src.match(/bandLine(Bake|Preview)\(slot\.type, typeSegments, lineSizes\.typeText, /g)).toHaveLength(1);
      // The second face's name, and the adventure panel's (as fitted).
      expect(src.match(/bandLine(Bake|Preview)\(slot\.title, nameSegments, lineSizes\.titleText, /g)).toHaveLength(1);
      expect(src.match(/bandLine(Bake|Preview)\((titleSlot|slot\.title), nameSegments, titleFit \? titleFit\.text : name, /g)).toHaveLength(1);
      expect(src).not.toMatch(/\{displayLine\((typeLine|name)\)\}/);
    }
  });

  it("centre the bake's token title and type line on their kerned width, with no filler span", () => {
    // Satori sizes a text node unkerned and draws it kerned: a centred band
    // must hand its line to alignedText (display-line-bake.test.ts measures
    // it), and must not add the empty span + gap the preview never renders.
    // The band's per-colour ink (bandTextStyle, TODO 4.31) is spread after
    // it: colour + shadow only, so the kerned-width margin stands.
    // The title, the type line and each half of a split type line (TODO
    // 3.24; its right half centres).
    // The text's dy (TextSlot.dy, TODO 4.20) is spread last: a transform,
    // which leaves the margin alone.
    // (The front's type line builds its style once, typeSpanStyle — its
    // outline copies, TODO 3.25, lay out from the same object.)
    // (A line with italic words, layout v81, is runs of explicit boxes —
    // no kerned-width margin: ELLIPSIS.)
    expect(BAKE.match(/style=\{\{\s*\.\.\.\(segments \? ELLIPSIS : alignedText\(/g)).toHaveLength(1);
    expect(BAKE.match(/const typeSpanStyle: React\.CSSProperties = \{\s*\.\.\.\(typeSegments \? ELLIPSIS : alignedText\(/g)).toHaveLength(1);
    expect(BAKE).toMatch(
      /\.\.\.\(segments \? ELLIPSIS : alignedText\(band, line, fpx\(slot\.sizePct, cardWidth\), bandWidth\(band, cardWidth\)\)\),\n\s*\.\.\.ink,\n\s*\.\.\.textDyBake\(slot, cardWidth\),\n/,
    );
    // The name centres as it is drawn: fitted text at the fitted size — a
    // small-caps name (TODO 4.53) on its runs' explicit boxes, the same in
    // both renderers (smallCapsRowBake), any other through alignedText.
    expect(BAKE).toMatch(
      /\? smallCapsRowBake\(titleSlot, fpx\(titleSlot\.sizePct, width\)\)\n\s*: titleSegments\n\s*\? ELLIPSIS\n\s*: alignedText\(titleSlot, displayLine\(titleFit \? titleFit\.text : title\), fpx\(titleSlot\.sizePct, width\), titleRoom\)\),\n\s*\.\.\.titleInk,\n/,
    );
    expect(BAKE).toMatch(/\.\.\.\(typeSegments \? ELLIPSIS : alignedText\(typeSlot, displayLine\(typeText\),[^\n]*\n\s*\.\.\.typeInk,\n/);
    // A measured title band with no inline cost draws no filler either
    // (layout v32): the preview has none, and the name's room is the band.
    expect(BAKE).toContain('isAligned(layout.title) || layout.title.fit === "measured" ? null : (');
    expect(BAKE).toContain("isAligned(typeSlot) ? null : (");
  });
});

describe("planeswalker ability rows", () => {
  /** A renderer's rows component, up to its closing brace. */
  const fn = (src: string, name: string) => {
    const start = src.indexOf(`function ${name}(`);
    return src.slice(start, src.indexOf("\n}\n", start));
  };
  const BAKE_ROWS = fn(BAKE, "LoyaltyRowsBake");
  const PREVIEW_ROWS = fn(PREVIEW, "LoyaltyRows");

  it("draw one row layout, one badge box and the layout's lines from lib/cards/loyalty-rows in both renderers", () => {
    // Content-sized rows (TODO 3.13): the shared layout, never equal flex rows,
    // from the one profile call (rules box, size, leading, loyalty shield).
    for (const src of [BAKE, PREVIEW]) expect(src).toContain("layoutProfileLoyaltyRows(layout, ");
    // Every row value in whole px of the renderer's target (layout v33): the
    // bake's own, the preview the HD bake's (in cqw).
    expect(BAKE_ROWS).toContain("loyaltyRowsDrawing(rowsLayout, target)");
    expect(PREVIEW_ROWS).toContain('loyaltyRowsDrawing(rowsLayout, "hd")');
    expect(PREVIEW_ROWS).toContain("height: `${rowFractions[i] * 100}%`");
    // One set of badges (TODO 3.3: the preview's was 1.6 em, the bake's 1.5;
    // layout v75: where print draws them), from loyaltyBadgesDrawing — the
    // bake's target, the preview the HD bake's — never a literal here.
    // …the body's badge set's numeral rows passed by both (TODO 4.5b b3).
    expect(BAKE_ROWS).toContain("loyaltyBadgesDrawing(rowsLayout, abilities, target, rows.badgeNumeralDyPx)");
    expect(PREVIEW_ROWS).toContain('loyaltyBadgesDrawing(rowsLayout, abilities, "hd", rows.badgeNumeralDyPx)');
    for (const rows of [BAKE_ROWS, PREVIEW_ROWS]) {
      expect(rows).not.toMatch(/\* (1\.6|1\.5|2\.3|0\.22|0\.4)\b/);
      expect(rows).not.toContain("LOYALTY_ROW.");
      expect(rows).not.toContain("LOYALTY_BADGE_PRINT");
      // Each badge's art, numeral and colon at the drawing's boxes.
      for (const box of ["b.art.left", "b.art.top", "b.art.width", "b.art.height", "b.numeral.left", "b.numeral.top", "b.numeral.width", "b.numeral.fontPx", "dot.left", "dot.top", "dot.size", "b.label"]) {
        expect(rows).toContain(box);
      }
      // The text starts where the row's rail ends (a static ability's
      // shorter, v75); each ability's column is the width its lines were
      // broken for — the last one short of the loyalty shield when it would
      // reach it (TODO 4.19) — and they are the layout's own lines, never
      // wrapped by the renderer.
      expect(rows).toMatch(/width: (hdCqw\()?draw\.rails\[i\] - a\.padX/);
      expect(rows).toMatch(/width: (hdCqw\()?draw\.text\[i\]\.column/);
      expect(rows).toMatch(/<RulesLines(Bake)? blocks=\{rowsLayout\.text\[i\]\.blocks\} metrics=\{draw\.text\[i\]\.metrics\}/);
      expect(rows).not.toContain("RulesBody");
    }
  });
});

describe("saga chapter rail (TODO 4.21c: the printed rail)", () => {
  const fn = (src: string, name: string) => {
    const start = src.indexOf(`function ${name}(`);
    return src.slice(start, src.indexOf("\n}\n", start));
  };
  const BAKE_RAIL = fn(BAKE, "ChapterBake");
  const PREVIEW_RAIL = fn(PREVIEW, "ChapterRail");
  const PREVIEW_PIECES = fn(PREVIEW, "SagaRailPieces");

  it("lays the rail out ONCE in lib/cards/saga-rail.ts and draws its px in both renderers — the bake's target, the preview the HD bake's", () => {
    // One layout call each (the same resolution of face_content / rules),
    // then the drawing at the renderer's target.
    expect(BAKE).toContain("const sagaRailLayout = profileSagaRail(layout, sagaContent, aspect);");
    expect(BAKE).toContain("sagaRailDrawing(sagaRailLayout, rulesTarget)");
    // (A saga creature's rail reads the chapters its text splits off the
    // creature box — TODO 4.5d, lib/cards/saga-creature.ts — in both.)
    expect(PREVIEW).toContain("profileSagaRail(layout, sagaCreature ?? resolveSagaChapters(face.faceContent, face.rulesText), aspect)");
    expect(BAKE).toContain("(sagaCreature ?? resolveSagaChapters(card.faceContent, card.rulesText))");
    expect(PREVIEW).toContain('sagaRailDrawing(rail, "hd")');
    // Neither renderer computes a row, a badge or a divider itself.
    for (const rail of [BAKE_RAIL, PREVIEW_RAIL]) {
      expect(rail).not.toMatch(/flex: 1\b/);
      expect(rail).not.toMatch(/rowFractions|pitch|badgeLift|SAGA_RAIL\./);
      expect(rail).not.toMatch(/\* (0\.9|1\.7|1\.12|0\.17|0\.32|0\.6|0\.82|1\.22|1\.2)\b/);
    }
  });

  it("draws the reminder and every chapter as rules layouts through the ONE rules box, never raw text", () => {
    // Real pips, reminder italics, U+2212 (DOM #122 once baked "Add {R}{R}."
    // as literal braces) — the layout's lines, in the layout's boxes.
    expect(BAKE_RAIL).toContain("RulesBoxBake({ layout: rail.intro, target: rail.target, colorHex: slot.textColorHex");
    expect(BAKE_RAIL).toMatch(/<RulesBoxBake\s+key=\{`text-\$\{i\}`\}\s+layout=\{row\.text\}\s+target=\{rail\.target\}/);
    expect(PREVIEW_RAIL).toContain("<RulesBox layout={rail.intro} colorHex={slot.textColorHex} overrides={pipOverrides} />");
    expect(PREVIEW_RAIL).toContain("<RulesBox key={`text-${i}`} layout={row.text} colorHex={slot.textColorHex} overrides={pipOverrides} />");
    for (const rail of [BAKE_RAIL, PREVIEW_RAIL]) {
      expect(rail).not.toMatch(/\{(ch\.text|row\.marker|intro|bakeText\(intro\))\}/);
      expect(rail).not.toMatch(/<RulesLines(Bake)?\b/);
    }
  });

  it("draws each numeral in the layout's line box: the badge's width, one em tall, from labelTop, in the body face", () => {
    expect(BAKE_RAIL).toMatch(/left: badge\.left,\s+top: badge\.labelTop,\s+width: badge\.width,\s+height: badge\.fontPx,/);
    expect(BAKE_RAIL).toContain("fontSize: badge.fontPx,");
    expect(BAKE_RAIL).toContain('fontFamily: faceOf({ chapters: slot }, "numeral").bakeFamily,');
    expect(PREVIEW_RAIL).toMatch(/left: hdX\(badge\.left\),\s+top: hdY\(badge\.labelTop\),\s+width: hdX\(badge\.width\),\s+height: hdCqw\(badge\.fontPx\),/);
    expect(PREVIEW_RAIL).toContain("fontSize: hdCqw(badge.fontPx),");
    expect(PREVIEW_RAIL).toContain('fontFamily: faceOf({ chapters: slot }, "numeral").previewFamily,');
    // …which is the body face on every profile (the prints' MPlantin).
    expect(faceOf(getFrameProfile("saga"), "numeral").id).toBe("body");
    for (const rail of [BAKE_RAIL, PREVIEW_RAIL]) {
      expect(rail).toContain("lineHeight: 1,");
      expect(rail).toContain('justifyContent: "center",');
      expect(rail).toContain("color: slot.badge.numeralColorHex,");
      expect(rail).toContain("{badge.label}");
    }
  });

  it("draws the badges and dividers as frame pieces — right after the frame, under both finishes, masked into them", () => {
    // The one list (sagaRailPieces) in both; drawn at the frame's z, before
    // the sheens in the bake's document order.
    expect(BAKE).toContain("sagaRailPieces(sagaDrawing, layout.chapters).map((piece) => ({ ...piece, href: getFrameOverlayDataUrl(piece.path) }))");
    expect(PREVIEW).toContain("sagaRailPieces(sagaRail, layout.chapters)");
    expect(BAKE.indexOf("{railPieces.map((piece, i) =>")).toBeGreaterThan(BAKE.indexOf("{overlays.map((overlay) =>"));
    expect(BAKE.indexOf("{railPieces.map((piece, i) =>")).toBeLessThan(BAKE.indexOf("{isEtched ? ("));
    expect(BAKE.indexOf("{isEtched ? (")).toBeLessThan(BAKE.indexOf("{isFoil ? ("));
    expect(PREVIEW.indexOf("<SagaRailPieces pieces={railPieces} />")).toBeGreaterThan(PREVIEW.indexOf("<FrameOverlayLayer overlays={overlays} zIndex={5} />"));
    expect(PREVIEW.indexOf("<SagaRailPieces pieces={railPieces} />")).toBeLessThan(PREVIEW.indexOf("{isEtched ? ("));
    expect(PREVIEW_PIECES).toContain("style={{ zIndex: 5 }}");
    expect(PREVIEW_PIECES).toContain("...rectStyle(piece.rect),");
    // Both finishes mask with the frame's overlays AND the rail's pieces.
    // (…and, since TODO 4.30, with the white border's image after them.)
    // (…and, since TODO 4.27a, with the station frame's drawn pieces.)
    // (…and, since TODO 6.3, with the nickname plate.)
    // (…and, since #624, a masthead's pieces first, each clipped to its window.)
    // (…and, since TODO 6.3a, the crown's feet beside a borderless nickname
    // plate before them: the crowned master through its windows.)
    // (…and, since TODO 4.36 part B, the frame's ink wash after the
    // masthead's: the same data URLs as the drawn pieces.)
    expect(PREVIEW.match(/overlays=\{\[\n\s+\.\.\.crownFeetMaskOverlays,\n\s+\.\.\.mastheadMaskOverlays,\n\s+\.\.\.inkWash\.map\(\(piece\) => \(\{ href: piece\.href, rect: piece\.rect \}\)\),\n/g)).toHaveLength(2);
    expect(BAKE.match(/overlays=\{\[\.\.\.crownFeetPieces, \.\.\.mastheadMaskOverlays, \.\.\.inkWash, \.\.\.drawnOverlays\(\[\.\.\.overlays, \.\.\.railPieces, \.\.\.stationPieces, \.\.\.nicknamePieces\]\), \.\.\.borderMaskOverlays\]\}/g)).toHaveLength(2);
    // The ink wash is drawn right after the masthead's pieces and before the
    // frame's overlays in both renderers (zIndex 5, under the finishes).
    expect(BAKE.indexOf("{inkWash.map((piece) =>")).toBeGreaterThan(BAKE.indexOf("{mastheadPieces.map((piece) =>"));
    expect(BAKE.indexOf("{inkWash.map((piece) =>")).toBeLessThan(BAKE.indexOf("{overlays.map((overlay) =>"));
    expect(PREVIEW.indexOf("<InkWash pieces={inkWash} />")).toBeGreaterThan(PREVIEW.indexOf("<MastheadPieceLayer pieces={masthead?.pieces} zIndex={5} />"));
    expect(PREVIEW.indexOf("<InkWash pieces={inkWash} />")).toBeLessThan(PREVIEW.indexOf("<FrameOverlayLayer overlays={overlays} zIndex={5} />"));
    expect(PREVIEW.match(/\.\.\.stationPieces\.map\(\(piece\) => \(\{ href: piece\.href, rect: piece\.rect \}\)\),/g)).toHaveLength(2);
    expect(PREVIEW.match(/\.\.\.nicknamePieces\.map\(\(piece\) => \(\{ href: piece\.href, rect: piece\.rect \}\)\),/g)).toHaveLength(2);
    // The station pieces: ONE layout call in each renderer, the pieces after
    // the rail's and before the sheens.
    expect(BAKE).toContain("cardStation(layout, card, masterKey, holoStamp?.keepOut ?? null)");
    expect(PREVIEW).toContain("cardStationLayout(layout, face, stationStamp)");
    expect(PREVIEW).toContain("stationDrawing(stationLaid, layout, masterKey)");
    expect(BAKE.indexOf("{stationPieces.map((piece, i) => (")).toBeGreaterThan(BAKE.indexOf("{railPieces.map((piece, i) =>"));
    expect(BAKE.indexOf("{stationPieces.map((piece, i) => (")).toBeLessThan(BAKE.indexOf("{isEtched ? ("));
    expect(PREVIEW.indexOf("<StationPieces pieces={stationPieces} />")).toBeGreaterThan(PREVIEW.indexOf("<SagaRailPieces pieces={railPieces} />"));
    expect(PREVIEW.indexOf("<StationPieces pieces={stationPieces} />")).toBeLessThan(PREVIEW.indexOf("{isEtched ? ("));
    expect(PREVIEW.match(/\.\.\.\[\.\.\.overlays, \.\.\.railPieces\]\.map\(/g)).toHaveLength(2);
    expect(PREVIEW.match(/\.\.\.borderMaskOverlays,/g)).toHaveLength(2);
    // The bake preloads exactly what the rail draws.
    expect(BAKE).toContain("paths.push(...sagaRailAssetPaths(profileSagaRail(layout, resolveSagaChapters(card.faceContent, card.rulesText))));");
  });
});

describe("the name's fit", () => {
  it("takes its text, size and width from fitTitleBand in both renderers, with the cost the band draws", () => {
    // fitTitleBand keeps fitDetachedCostTitle for every slot without the
    // measured flag (tests/unit/cards/title-band.test.ts).
    // (…the cost the band HOLDS: none where a frame sets its pips on the
    // art window's arc — the futureshifted frame, TODO 4.15.)
    expect(PREVIEW).toContain("const costInTitle = showCost && !layout.costArc;");
    expect(BAKE).toContain("const costInTitle = showCost && !layout.costArc;");
    // (…and the name's italic words, layout v81: the lean counted.)
    expect(PREVIEW).toContain("fitTitleBand(layout, safeTitle, costInTitle ? face.cost : null, orientationFromAspect(aspect), titleSegments)");
    expect(BAKE).toContain("fitTitleBand(layout, title, costInTitle ? card.cost : null, orientation, titleSegments)");
    expect(BAKE).toContain('const orientation: CardOrientation = layout.orientation === "landscape" ? "landscape" : "portrait";');
    expect(PREVIEW).not.toContain("fitDetachedCostTitle(");
    expect(BAKE).not.toContain("fitDetachedCostTitle(");
    // ...joined for one kerned run like every display line (displayLine —
    // the band-line helper's answer for a line with no italic words).
    expect(PREVIEW).toContain(": bandLinePreview(layout.title, titleSegments, titleFit ? titleFit.text : safeTitle, ");
    expect(BAKE).toContain(": bandLineBake(titleSlot, titleSegments, titleFit ? titleFit.text : title, ");
    // A measured name the fit shrank shows at the stored HD bake's whole
    // px; the old path (modern) at its fitted size.
    expect(PREVIEW).toContain("slot={titleFit ? { ...layout.title, sizePct: titleSizePct } : layout.title}");
    expect(PREVIEW).toMatch(
      /layout\.title\.fit === "measured"\s*\? measuredLinePreviewPct\(titleFit\.sizePct, layout\.title\.sizePct, orientationFromAspect\(aspect\)\)\s*: titleFit\.sizePct;/,
    );
    expect(PREVIEW).toContain("maxWidth: cqw(titleFit.widthPct)");
    expect(BAKE).toContain("maxWidth: Math.round(titleFit.widthPct * width)");
    // The bake sets a shrunk name at the whole pixel below its fitted size.
    expect(BAKE).toContain("Math.floor(titleFit.sizePct * width) / width");
  });
});

describe("the measured fits (TODO 4.20, layout v32)", () => {
  /** A renderer's component, up to its closing brace. */
  const fn = (src: string, name: string) => {
    const start = src.indexOf(`function ${name}(`);
    return src.slice(start, src.indexOf("\n}\n", start));
  };

  it("size, cut and cap the type line from fitTypeLineBand, with the drawn set symbol, in both renderers", () => {
    for (const src of [PREVIEW, BAKE]) {
      expect(src).not.toContain("fitSingleLineSizePct(");
      expect(src).not.toContain("fitTypeLine(");
      // The type band, the adventure panel, a measured second face.
      expect(src.match(/fitTypeLineBand\(\{/g)).toHaveLength(3);
    }
    // (The comment lines between are the frame with no set symbol's, TODO 4.36.)
    expect(PREVIEW).toMatch(
      /fitTypeLineBand\(\{\s*layout,\s*text: typeLine,\s*(?:\/\/[^\n]*\n\s*)*symbolWidthPct: layout\.noSetSymbol \? null : setSymbol\.drawnWidthPct,\s*symbolInkLeftPct: layout\.noSetSymbol \? 0 : setSymbol\.inkLeftPct,\s*orientation: orientationFromAspect\(aspect\),/,
    );
    expect(BAKE).toMatch(
      /fitTypeLineBand\(\{\s*layout,\s*text: typeLine,\s*(?:\/\/[^\n]*\n\s*)*symbolWidthPct: layout\.noSetSymbol \? null : setSymbol\.drawnWidthPct,\s*symbolInkLeftPct: layout\.noSetSymbol \? 0 : setSymbol\.inkLeftPct,\s*orientation,/,
    );
    // The span's max-width is the fit's room in both.
    expect(PREVIEW).toContain("...(typeFit.widthPct !== null ? { maxWidth: cqw(typeFit.widthPct) } : {}),");
    expect(BAKE).toContain("...(typeFit?.widthPct != null ? { maxWidth: Math.round(typeFit.widthPct * width) } : {}),");
    // A measured line that shrank is set at measuredLinePx: the whole pixel
    // below its fit, never below the floor's.
    expect(BAKE).toContain(
      "typeMeasured && typeFitPct < layout.type.sizePct\n        ? measuredLinePx(typeFitPct, layout.type.sizePct, width, orientation) / width",
    );
    expect(BAKE).toContain('? measuredLinePx(titleFit.sizePct, layout.title.sizePct, width, orientation) / width');
  });

  it("fit the adventure panel's name before its cost and its type line to its bar, in both renderers", () => {
    const panel = fn(PREVIEW, "AdventurePanel");
    const bake = fn(BAKE, "AdventureBake");
    for (const src of [panel, bake]) {
      expect(src).toMatch(
        /fitTitleBand\(\s*\{ title: slot\.title, costSizePct: slot\.costSizePct, symbolStyle: symbols\.id \},\s*name,\s*showCost \? \w+\.cost : null,\s*undefined,\s*nameSegments,\s*\)/,
      );
      expect(src).toContain('slot.type.fit === "measured"');
      expect(src).toContain("fitTypeLineBand({ layout: { type: slot.type }, text: typeLine, symbolWidthPct: null, segments: typeSegments })");
      // The pips keep the panel's disc whatever the name does.
      expect(src).toMatch(/\(slot\.costSizePct \?\? slot\.title\.sizePct/);
    }
    expect(panel).toContain("maxWidth: cqw(titleFit.widthPct)");
    expect(bake).toContain("maxWidth: Math.round(titleFit.widthPct * cardWidth)");
    expect(bake).toContain("measuredLinePx(fitted, base, cardWidth) / cardWidth");
    expect(panel).toContain("maxWidth: cqw(typeFit.widthPct)");
    expect(bake).toContain("maxWidth: Math.round(typeFit.widthPct * cardWidth)");
  });

  it("floor a second face at the card's own orientation, and gap its name and cost only when it prints one", () => {
    const panel = fn(PREVIEW, "SecondFacePanel");
    const bake = fn(BAKE, "SecondFaceBake");
    expect(panel).toContain("orientation: orientationFromAspect(aspect),");
    expect(bake).toContain("const orientation = orientationFromAspect(aspect);");
    // A `fitLines` face's shrunk lines at measuredLinePx in the bake.
    expect(bake).toContain("slot.fitLines ? measuredLinePx(fitted, base, cardWidth, orientation) : fpx(fitted, cardWidth)");
    expect(bake).toContain("fontSize: linePx(lineSizes.titleSizePct, slot.title.sizePct),");
    expect(bake).toContain("fontSize: linePx(lineSizes.typeSizePct, slot.type.sizePct),");
    // The preview draws the name alone when there is no cost; the bake's
    // filler span must not take a gap from it.
    expect(bake).toContain("...(slot.fitLines && showCost ? { gap: fpx(NAME_COST_GAP_PCT, cardWidth) } : {}),");
  });

  it("draw an unturned measured second face (split's right half, TODO 4.21b) as the front draws its own bands, in both renderers", () => {
    const panel = fn(PREVIEW, "SecondFacePanel");
    const bake = fn(BAKE, "SecondFaceBake");
    for (const src of [panel, bake]) {
      // One switch: the face isn't turned and its name slot is measured.
      expect(src).toContain('const measured = slot.rotation === 0 && slot.title.fit === "measured";');
      // The name before its cost, from the front's own fit, at the card's
      // orientation (a landscape card's 5 pt floor)…
      expect(src).toMatch(
        /fitTitleBand\(\{ title: slot\.title, costSizePct: slot\.costSizePct, symbolStyle: symbols\.id \}, name, showCost \? \w+\.cost : null, orientation, nameSegments\)/,
      );
      // …and the type line to its own bar, with no set symbol (TODO 3.9).
      expect(src).toContain(
        'measured && slot.type.fit === "measured"\n      ? fitTypeLineBand({ layout: { type: slot.type }, text: typeLine, symbolWidthPct: null, orientation, segments: typeSegments })',
      );
      // The fit's text and room, cut with the one "…".
      expect(src).toMatch(/\{bandLine(Bake|Preview)\((faceTitleSlot|slot\.title), nameSegments, faceTitleFit\.text, /);
      expect(src).toMatch(/\{bandLine(Bake|Preview)\((faceTypeSlot|slot\.type), typeSegments, faceTypeFit\.text, /);
      // The pips at their own disc, whatever the name's fit.
      expect(src).toMatch(/\(slot\.costSizePct \?\? slot\.title\.sizePct/);
    }
    // The front's band component in each renderer, a shrunk line at the
    // stored HD bake's whole px (measuredLinePx / measuredLinePreviewPct).
    expect(panel).toContain("<BandSlot slot={{ ...slot.title, sizePct: faceTitleSizePct }}>");
    expect(panel).toContain("<BandSlot slot={{ ...slot.type, sizePct: faceTypeSizePct }}>");
    expect(panel).toContain("measuredLinePreviewPct(faceTitleFit.sizePct, slot.title.sizePct, orientation)");
    expect(panel).toContain("measuredLinePreviewPct(faceTypeFit.sizePct, slot.type.sizePct, orientation)");
    expect(panel).toContain("maxWidth: cqw(faceTitleFit.widthPct)");
    expect(bake).toContain("<Band slot={faceTitleSlot} cardWidth={cardWidth}>");
    expect(bake).toContain("<Band slot={faceTypeSlot} cardWidth={cardWidth}>");
    expect(bake).toContain("measuredLinePx(faceTitleFit.sizePct, slot.title.sizePct, cardWidth, orientation) / cardWidth");
    expect(bake).toContain("measuredLinePx(faceTypeFit.sizePct, slot.type.sizePct, cardWidth, orientation) / cardWidth");
    expect(bake).toContain("maxWidth: Math.round(faceTitleFit.widthPct * cardWidth)");
  });
});

describe("a turned footer (FrameProfile.footerTurn, TODO 4.21b)", () => {
  it("is ONE box in both renderers: the band's unturned rect, turned about its centre", () => {
    // The profile's rect is the BAND the turned line covers (what the
    // compare page scores); both renderers lay the line out in the same
    // unturned box (unturnedRect: the band's sides swapped through the
    // card's aspect, about its centre) and turn it by the same angle.
    expect(PREVIEW).toContain(
      "...rectStyle(layout.footerTurn ? unturnedRect(layout.footer.rect, layout.footerTurn, aspect) : layout.footer.rect),",
    );
    expect(PREVIEW).toContain('...(layout.footerTurn ? { transform: `rotate(${layout.footerTurn}deg)`, transformOrigin: "center" } : {}),');
    expect(BAKE).toContain("turn: layout.footerTurn ?? 0,");
    expect(BAKE).toContain("const rect = turn ? unturnedRect(slot.rect, turn, aspect) : slot.rect;");
    expect(BAKE).toContain("...slotBox(rect),");
    expect(BAKE).toMatch(/turn \? \{ transform: `rotate\(\$\{turn\}deg\)`, transformOrigin: "50% 50%" \} : \{\}/);
    // No renderer turns a footer any other way.
    for (const src of [PREVIEW, BAKE]) expect(src.match(/unturnedRect\(/g)).toHaveLength(1);
  });
});

describe("landscape renders", () => {
  it("report the rotated display size and draw the composite card 7:5", async () => {
    // card-image.tsx pulls fonts/frames lazily, but its module graph is
    // pure at import time apart from server-only, which vitest stubs.
    const { naturalRenderSize, RENDER_PRESETS } = await import("@/lib/render/card-image");
    const portrait = naturalRenderSize(false);
    const landscape = naturalRenderSize(true);
    expect(portrait).toEqual({ width: RENDER_PRESETS.default.width, height: RENDER_PRESETS.default.height });
    expect(landscape).toEqual({ width: portrait.height, height: portrait.width });
    expect(landscape.width).toBeGreaterThan(landscape.height);

    const social = read("lib/og/card-social.tsx");
    expect(social).toContain("export function socialCardBox(landscape: boolean)");
    expect(social).toContain("width={box.width}");
    expect(read("app/api/cards/[id]/og/route.ts")).toContain("landscape: isLandscapeRender(previewData)");
    expect(read("app/api/oembed/route.ts")).toContain("naturalRenderSize(isLandscapeTemplate(card.frame_style))");
  });
});

describe("a centred footer's © slot (TODO 4.10a)", () => {
  it("is laid out by ONE shared function in both renderers, and takes the border mark's place", () => {
    // The same call but for each renderer's name of the footer text.
    // …and the border each draws (TODO 4.30b: a slot on the border takes
    // its white ink on a white one).
    expect(BAKE).toContain('copyrightSlotLayout(layout, masterKey, brandMark ? { kind: "display" } : { kind: "download", footerText: watermarkText }, cardBorder)');
    expect(PREVIEW).toContain('copyrightSlotLayout(layout, masterKey, brandMark ? { kind: "display" } : { kind: "download", footerText: footerWatermark }, cardBorder)');
    for (const src of [BAKE, PREVIEW]) {
      // Never beside a collector line; the border mark only without a slot.
      expect(src).toMatch(/const copyright = collector\s+\? null\s+: copyrightSlotLayout\(/);
      expect(src).toContain('brandMark && collector?.mark.kind !== "brand" && !copyright');
      expect(src).toContain('copyright?.kind === "brand"');
      expect(src).toContain('copyright?.kind === "text"');
      // The mark's two inks come from the shared module, not a literal.
      expect(src).toContain("BRAND_MARK_LIGHT_SHADOW");
      expect(src).toContain('ink.kind === "flat" ? ink.colorHex : BRAND_MARK_LIGHT_INK');
    }
  });
});

describe("edge-to-edge and full-art pieces (TODO 3.23 / 3.24)", () => {
  it("resolve from the same shared helpers in both renderers", () => {
    // The basic-land symbol slot, the footer on the art and the split type
    // line all come from lib/ — the renderers only draw them.
    expect(BAKE).toContain("basicSymbolFor(layout, basicLandFace, card.watermark)");
    expect(PREVIEW).toContain("basicSymbolFor(layout, basicLandFace, face.watermark)");
    expect(BAKE).toContain("footerInk(layout.footer, masterKey, layout)");
    expect(PREVIEW).toContain("footerInk(layout.footer, masterKey, layout)");
    for (const src of [BAKE, PREVIEW]) {
      expect(src).toContain("layout.type.split ? splitTypeLine(typeLine) : null");
      expect(src).toContain("fitSplitTypeSizePct({");
      expect(src).toContain("basicSymbolBox(plan.slot.rect");
      expect(src).toContain("BRAND_MARK_PILL.padXPct * scale");
      // A slot or a textless frame suppresses the rules-box watermark; a
      // textless frame skips the rules layout and every rules layer.
      expect(src).toMatch(/effectiveWatermark &&\s*!textless &&\s*!basicSymbolPlan &&/);
      expect(src).toMatch(/const drawsRulesBox =\s*!textless &&/);
      // …and its type line too, unless it keeps it (textlessTypeLine: the
      // full-art token's textless height, TODO 4.48).
      // (…and a dungeon prints none at all, TODO 4.86.)
      expect(src).toContain("const hidesTypeLine = (textless && !layout.textlessTypeLine) || Boolean(layout.dungeon);");
      expect(src).toMatch(/\{hidesTypeLine \? null : layout\.type\.split && typeSplit \?/);
    }
  });

  it("paint the disc under the frame and the symbol above it (the bake paints in DOM order)", () => {
    const disc = BAKE.indexOf("BasicSymbolDiscBake({ plan: basicSymbolPlan");
    const frame = BAKE.indexOf("src={frameDataUrl}");
    const symbol = BAKE.indexOf("BasicSymbolBake({\n            plan: basicSymbolPlan");
    expect(disc).toBeGreaterThan(0);
    expect(disc).toBeLessThan(frame);
    expect(symbol).toBeGreaterThan(frame);
    // The preview's z-order: art 0 < disc 1 < frame 5 < symbol 10.
    expect(PREVIEW).toMatch(/data-testid="basic-symbol-disc"[\s\S]{0,200}zIndex: 1,/);
    expect(PREVIEW).toMatch(/data-testid="basic-symbol"\n[\s\S]{0,200}zIndex: 10,/);
  });
});

describe("art guard", () => {
  it("is shared by the save-time bake and the admin sweep", () => {
    expect(read("lib/cards/bake-render.ts")).toContain("export async function resolveBakeArt(");
    // The sweep batch moved out of the route (shared with the compare page's
    // "Re-bake now", TODO 0.20) — the guard must stay in it.
    expect(read("lib/cards/rebake-batch.ts")).toContain("await resolveBakeArt(row.art_url)");
    expect(read("app/api/admin/rebake/route.ts")).toContain("runRebakeBatch(");
    expect(read("app/api/admin/rebake-marked/route.ts")).toContain("runRebakeBatch(");
  });

  it("refuses a missing, refused or unfetchable art and passes a resolved data URL through", async () => {
    // Our card-art bucket (the legacy project host is always ours), so the
    // media guard (0127) lets each through to the fetch.
    const art = (name: string) =>
      `https://zkwkisxoqdhdchqyjwdc.supabase.co/storage/v1/object/public/card-art/11111111-1111-4111-8111-111111111111/${name}.png`;
    const fetched: string[] = [];
    vi.doMock("@/lib/render/art-source", () => ({
      TRANSPARENT_PIXEL_DATA_URL: "data:image/gif;base64,TRANSPARENT",
      resolveRenderableImage: async (url: string) => {
        fetched.push(url);
        return url === art("ok")
          ? "data:image/png;base64,REAL"
          : url === art("refused")
            ? "data:image/gif;base64,TRANSPARENT"
            : url === art("down")
              ? url
              : null;
      },
    }));
    const { resolveBakeArt } = await import("@/lib/cards/bake-render");
    expect(await resolveBakeArt(null)).toEqual({ ok: true, artUrl: null });
    expect(await resolveBakeArt(art("ok"))).toEqual({
      ok: true,
      artUrl: "data:image/png;base64,REAL",
    });
    for (const url of [art("refused"), art("down"), art("gone")]) {
      expect((await resolveBakeArt(url)).ok, url).toBe(false);
    }
    // Art the live preview won't draw (migration 0127: an outside host,
    // Scryfall, another bucket) is refused before any fetch — never baked
    // art-less, never fetched.
    fetched.length = 0;
    for (const url of [
      "https://ok.example/art.png",
      "https://cards.scryfall.io/art_crop/front/1/2/x.jpg",
      "https://zkwkisxoqdhdchqyjwdc.supabase.co/storage/v1/object/public/profile-media/11111111-1111-4111-8111-111111111111/a.png",
    ]) {
      expect(await resolveBakeArt(url), url).toMatchObject({ ok: false });
    }
    expect(fetched).toEqual([]);
    vi.doUnmock("@/lib/render/art-source");
  });
});

describe("rules text (layout v33, TODO 3.29)", () => {
  /** A renderer's component, up to its closing brace. */
  const fn = (src: string, name: string) => {
    const start = src.indexOf(`function ${name}(`);
    return src.slice(start, src.indexOf("\n}\n", start));
  };

  it("lay every rules box out through lib/cards/rules-box.ts, clear of the same drawn badges", () => {
    for (const src of [BAKE, PREVIEW]) {
      // The main box, the adventure page and a second face: one layout each.
      expect(src).toMatch(/mainRulesLayout\(\{/);
      expect(src).toMatch(/adventureRulesLayout\(\{/);
      expect(src).toMatch(/secondFaceRulesLayout\(\{/);
      // Every drawn stat badge, gated as the renderer draws it.
      expect(src).toMatch(/pt: showPT,\s*loyalty: showLoyalty,\s*defense: showDefense,\s*secondFacePt: Boolean\(layout\.secondFace\?\.pt/);
      // The old estimate, its walker fit rect and the wrapping flavor block
      // are gone.
      expect(src).not.toContain("fitRulesSizePct");
      expect(src).not.toContain("fitRect");
      expect(src).not.toMatch(/function Flavor(Block|Bake)\(/);
    }
  });

  it("draw the layout's lines — never wrap them — in both renderers", () => {
    // (RulesBoxBake draws its box through RulesBoxDrawBake — once, or with
    // the on-art stroke's copies under it, TODO 4.36.)
    const bake = fn(BAKE, "RulesBoxBake") + fn(BAKE, "RulesBoxDrawBake") + fn(BAKE, "RulesBoxLineBake");
    const preview = fn(PREVIEW, "RulesBox") + fn(PREVIEW, "RulesBoxLine");
    // The bake at its own target (the 750 px or the HD bake), the preview at
    // the HD bake's px in cqw.
    expect(bake).toContain("rulesDraw(layout, target)");
    expect(BAKE).toContain("rulesTargetFor(width, orientation)");
    expect(preview).toContain('rulesDraw(layout, "hd")');
    expect(preview).toContain("cqw(px / RULES_HD_WIDTH[layout.orientation])");
    for (const src of [bake, preview]) {
      expect(src).toContain('flexWrap: "nowrap"');
      expect(src).toContain('whiteSpace: "nowrap"');
      expect(src).toContain("flexShrink: 0");
      expect(src).toContain("rulesWordText(item.v)");
      // Word gaps are margins after the first run, never a container gap.
      expect(src).toMatch(/ri > 0 \? \{ marginLeft: /);
      expect(src).not.toMatch(/\bgap:/);
      expect(src).not.toContain('flexWrap: "wrap"');
    }
    // Each word's line height is its line box.
    expect(bake).toContain("lineHeight: d.lineHeight");
    expect(preview).toContain("lineHeight: hd(d.linePx)");
  });
});

describe("rules-box backdrop", () => {
  it("is drawn by ONE rule in both renderers (drawsRulesBackdrop — 4.33's empty walker window)", () => {
    for (const src of [BAKE, PREVIEW]) {
      expect(src).toContain('import { drawsRulesBackdrop } from "@/lib/cards/rules-backdrop";');
      expect(src.match(/drawsRulesBackdrop\(layout\.rules, \{/g)).toHaveLength(1);
      // The old inline condition (text only) is gone from both.
      expect(src).not.toMatch(/layout\.rules\.backdropHex &&\s*hasRulesContent &&/);
    }
    // Neither draws it under ability rows; the preview's hint rows count as rows.
    expect(BAKE).toContain("rowsDrawn: Boolean(layout.loyaltyRows) && loyaltyAbilities.length > 0,");
    expect(PREVIEW).toContain(
      "rowsDrawn: Boolean(layout.loyaltyRows) && (loyaltyAbilities.length > 0 || hintRowsLayout !== null),",
    );
  });
});
