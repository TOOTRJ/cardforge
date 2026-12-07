import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error -- opentype.js (a dev dependency) ships no type declarations.
import opentype from "opentype.js";
import { describe, expect, it } from "vitest";
import {
  RULES_TARGETS,
  blockHeightPx,
  breakRulesText,
  fitRulesLayout,
  keepOutInBoxFrame,
  layoutRulesAt,
  linePositions,
  metricsFor,
  rectPx,
  rulesLadderPx,
  runWidthPx,
  statKeepOuts,
  type RulesBlock,
  type RulesLayoutInput,
  type RulesTarget,
} from "@/lib/cards/rules-layout";
import { layoutProfileLoyaltyRows, loyaltyRowLines } from "@/lib/cards/loyalty-rows";
import type { RulesItem } from "@/lib/cards/rules-text";
import { getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { RULES_BOX_PAD_PX, RULES_SIZE_PX, RULES_TEXT, ptToPct, rulesPxToPct } from "@/lib/cards/typography";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { VOW_63 } from "@/tests/unit/cards/fixtures/rules-texts";

// ---------------------------------------------------------------------------
// lib/cards/rules-layout.ts — the ONE rules layout of layout v33 (TODO 3.29):
// the size, every line break and every vertical position, checked against
// both bake targets. The widths below are recomputed from MPlantin's own
// advances (the committed TTFs, as tests/unit/cards/rules-metrics.test.ts
// reads them), never from the module's tables.
// ---------------------------------------------------------------------------

type Font = { unitsPerEm: number; charToGlyph(ch: string): { advanceWidth: number } };
const parse = (file: string): Font => {
  const buf = readFileSync(join(process.cwd(), "public/fonts", file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const REGULAR = parse("mplantin.ttf");
const ITALIC = parse("mplantin-italic.ttf");
/** A word's width in the font's own advances, ceiled to the px as Satori's
 *  text measure reports it. */
const wordPx = (word: string, fontPx: number, italic = false) => {
  const font = italic ? ITALIC : REGULAR;
  let units = 0;
  for (const ch of word) units += font.charToGlyph(ch === "−" ? "-" : ch).advanceWidth;
  return Math.ceil((units / font.unitsPerEm) * fontPx - 1e-6);
};

const M15 = getFrameProfile("m15");
const PORTRAIT = 7 / 5;
/** The M15 box with the prints' margins (the profile's: 4 / 0 HD px — a
 *  by-eye item on the round-9 sheet) and the P/T plate's measured ink
 *  (1157.6, 1864.8 HD px on m15 / artifact / snow / devoid) as its keep-out. */
const PRINT_PAD = M15.rules.padPx!;
const PLATE_INK: Rect = {
  leftPct: (1157.6 / 1500) * 100,
  topPct: (1864.8 / 2100) * 100,
  widthPct: 100 - (1157.6 / 1500) * 100,
  heightPct: 100 - (1864.8 / 2100) * 100,
};
const m15 = (rulesText: string, over: Partial<RulesLayoutInput> = {}): RulesLayoutInput => ({
  rulesText,
  rect: M15.rules.rect,
  aspect: PORTRAIT,
  sizePct: M15.rules.sizePct,
  vAlign: M15.rules.vAlign,
  ...over,
});
const lineCounts = (blocks: readonly RulesBlock[]) => blocks.map((b) => b.lines.length).join("+");
const EVEN_LADDER = Array.from({ length: (76 - 42) / 2 + 1 }, (_, i) => 76 - 2 * i);

// Two of the round-9 print references (EOE #30, TLA #112): the design's
// harness put them at 58 and 62 px with the prints' margins and the plate
// keep-out (print: 59.85 and 60.6 px).
const EOE_30 =
  "When this creature enters, put a +1/+1 counter on target creature you control.\nWhenever a nontoken creature you control with a +1/+1 counter on it dies, create a 1/1 white Human Soldier creature token.\nWarp {1}{W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)";
const TLA_112 =
  "When this enchantment enters and at the beginning of your upkeep, you lose 1 life and create a Clue token. (It’s an artifact with “{2}, Sacrifice this token: Draw a card.”)\nWhenever you attack, put X +1/+1 counters on target attacking creature, where X is the number of permanents you’ve sacrificed this turn. If X is three or greater, that creature gains lifelink until end of turn.";

describe("metricsFor — whole px per target", () => {
  it("draws the 76 px standard at the prints' spacing: HD, and exactly half the font at 750", () => {
    expect(metricsFor(76, RULES_TEXT.lineHeight, "hd")).toMatchObject({
      fontPx: 76,
      linePx: 74, // 0.98 em
      wordGapPx: 20,
      pipPx: 60, // 0.785 em (layout v36, TODO 3.31; 65 at 0.86)
      pipTopPx: 3, // centre 25 px above the baseline (it sat at 21)
      pipGapPx: 8,
      paragraphGapPx: 24,
      bulletGapPx: 12,
      // The v33 hairline's 30 + 1 + 30, the v74 bar (TODO 3.19) on its
      // centre line: the flavor text keeps its place.
      flavorBarAbovePx: 29,
      barPx: 4,
      flavorBarBelowPx: 28,
      flavorGapNoBarPx: 42,
      blankLinePx: 46,
      baselinePx: { regular: 58, italic: 58 },
    });
    expect(metricsFor(76, RULES_TEXT.lineHeight, "default")).toMatchObject({
      fontPx: 38,
      linePx: 37,
      wordGapPx: 10,
      pipPx: 30,
      pipTopPx: 1,
      pipGapPx: 4,
      paragraphGapPx: 12,
      bulletGapPx: 6,
      flavorBarAbovePx: 15,
      barPx: 2,
      flavorBarBelowPx: 14,
      flavorGapNoBarPx: 21,
      blankLinePx: 23,
    });
  });

  it("centres an inline pip on the capitals at the prints' size — every ladder size, both targets (3.31)", () => {
    // 37 inline discs on 14 prints (DOM #168, AER #106, FIN #188, BFZ #223,
    // MH1 #230, ELD #196, SOI #258, M20 #178, TDM #126, EOE #170, TFDN #22 /
    // #23, TLCI #17, TMKM #14): the disc's centre 0.323–0.348 em above its
    // line's baseline (mean 0.334), its diameter 0.754–0.812 em (mean
    // 0.785). Centred in the line box at 0.86 em it sat 0.276 em up at
    // 76 px (21 px, the prints' 25) and 65 px tall (the prints' 60).
    for (const s of EVEN_LADDER) {
      for (const target of ["hd", "default"] as const) {
        const m = metricsFor(s, RULES_TEXT.lineHeight, target);
        const centreAbove = m.baselinePx.regular - (m.pipTopPx + m.pipPx / 2);
        expect(centreAbove / m.fontPx, `${s} ${target} centre`).toBeGreaterThan(0.3);
        expect(Math.abs(centreAbove - 0.334 * m.fontPx), `${s} ${target} centre`).toBeLessThanOrEqual(1);
        expect(Math.abs(m.pipPx - 0.785 * m.fontPx), `${s} ${target} disc`).toBeLessThanOrEqual(0.5);
        // The disc stays inside its line box but for a px at the 750 bake's
        // smallest sizes (the ink model counts it either way).
        expect(m.pipTopPx, `${s} ${target} top`).toBeGreaterThanOrEqual(target === "hd" ? 0 : -1);
        expect(m.pipTopPx + m.pipPx, `${s} ${target} bottom`).toBeLessThanOrEqual(m.linePx);
      }
    }
    expect(RULES_TEXT.pipDiscEm).toBe(0.785);
    expect(RULES_TEXT.pipCentreEm).toBe(0.334);
  });

  it("gives every ladder size a whole-px font at both targets, each rounding its own vertical metrics", () => {
    for (const s of EVEN_LADDER) {
      const hd = metricsFor(s, RULES_TEXT.lineHeight, "hd");
      const half = metricsFor(s, RULES_TEXT.lineHeight, "default");
      expect(half.fontPx * 2, `${s}`).toBe(hd.fontPx);
      expect(Number.isInteger(half.fontPx), `${s}`).toBe(true);
      expect(hd.linePx).toBe(Math.round(0.98 * s));
      expect(half.linePx).toBe(Math.round(0.49 * s));
      // Baseline: the half-leading plus the hhea ascender, to the px.
      expect(hd.baselinePx.regular).toBe(Math.round((hd.linePx - 0.999 * s) / 2 + 0.774 * s));
    }
    // The 750 bake's word gap, doubled, is a px wider than the HD one at
    // 50 / 58 / 66 / 74 — why lines are checked at both targets.
    for (const s of [50, 58, 66, 74]) {
      expect(2 * metricsFor(s, 0.98, "default").wordGapPx, `${s}`).toBe(metricsFor(s, 0.98, "hd").wordGapPx + 1);
    }
  });

  it("takes a slot's line height (a profile override) for the line pitch", () => {
    expect(metricsFor(76, 1.2, "hd").linePx).toBe(91);
    expect(metricsFor(76, 1.2, "default").linePx).toBe(46);
  });
});

describe("the even HD-px ladder", () => {
  it("names the prints' sizes at 63 mm rounded UP to an even px — none below the v32 size it replaces", () => {
    const printPx = (pt: number) => ((pt / 72) * 25.4 * 1500) / 63; // a 63 mm card, 1500 px wide
    for (const [px, pt] of [
      [RULES_SIZE_PX.standard, 9],
      [RULES_SIZE_PX.reduced, 8],
      [RULES_SIZE_PX.compact, 7.5],
    ] as const) {
      expect(px % 2, `${pt} pt`).toBe(0);
      expect(px, `${pt} pt`).toBe(Math.ceil(printPx(pt) / 2) * 2);
      expect(px, `${pt} pt`).toBeGreaterThanOrEqual(ptToPct(pt) * 1500);
    }
    expect(RULES_SIZE_PX.floor).toBe(Math.round(ptToPct(RULES_TEXT.hardFloorPt) * 1500)); // 5 pt, as the bake drew it
    expect(RULES_SIZE_PX.stepPx).toBe(2);
  });

  it("steps 2 px from the slot's ceiling down to the 42 px floor", () => {
    expect(rulesLadderPx(rulesPxToPct(RULES_SIZE_PX.standard))).toEqual(EVEN_LADDER);
    expect(rulesLadderPx(rulesPxToPct(RULES_SIZE_PX.reduced))[0]).toBe(68);
    expect(rulesLadderPx(rulesPxToPct(RULES_SIZE_PX.compact))[0]).toBe(64);
    expect(rulesLadderPx(rulesPxToPct(RULES_SIZE_PX.reduced, "landscape"), "landscape")).toEqual(
      EVEN_LADDER.filter((s) => s <= 68),
    );
    for (const ladder of [EVEN_LADDER, rulesLadderPx(0.04321)]) {
      expect(ladder.at(-1)).toBe(RULES_SIZE_PX.floor);
      expect(ladder.every((s) => s % 2 === 0)).toBe(true);
    }
  });

  it("snaps an off-grid size DOWN to the grid (an override never grows); a size under the floor is its own step", () => {
    expect(rulesLadderPx(ptToPct(9))[0]).toBe(74); // 75 px, the old 9 pt
    expect(rulesLadderPx(ptToPct(8))[0]).toBe(66); // 66.67 px
    expect(rulesLadderPx(0.0507)[0]).toBe(76); // 76.05 px
    expect(rulesLadderPx(40 / 1500)).toEqual([40]);
  });

  it("gives every profile's rules box a named ceiling", () => {
    const named = new Set(
      // (…and the Room's doors, TODO 4.27: 8.5 pt; and the mutate frame's
      // band and box, TODO 4.7's mutate: 62 px.)
      // (…and the Prototype frame's band and box, TODO 4.7: about 7.4 pt.)
      [RULES_SIZE_PX.standard, RULES_SIZE_PX.door, RULES_SIZE_PX.reduced, RULES_SIZE_PX.prototype, RULES_SIZE_PX.compact, RULES_SIZE_PX.mutate].flatMap((px) => [
        rulesPxToPct(px),
        rulesPxToPct(px, "landscape"),
      ]),
    );
    for (const t of FRAME_TEMPLATE_VALUES) {
      const p = getFrameProfile(t);
      for (const slot of [p.rules, p.secondFace?.rules, p.adventure?.rules]) {
        if (slot) expect(named.has(slot.sizePct), `${t} ${slot.sizePct}`).toBe(true);
      }
    }
    expect(getFrameProfile("m15").rules.sizePct).toBe(rulesPxToPct(76));
    expect(getFrameProfile("m15token").rules.sizePct).toBe(rulesPxToPct(76)); // the prints set tokens at 9 pt
    // Walkers print at most 7.5 pt (rules-box.ts walkerSizePct caps them at
    // the rows' maxSizePct); any other card on the frame gets v32's 8 pt.
    expect(getFrameProfile("m15pw").rules.sizePct).toBe(rulesPxToPct(68));
    expect(getFrameProfile("m15pw").loyaltyRows!.maxSizePct).toBe(rulesPxToPct(64));
    // The battle and both split halves print 9 pt (TODO 4.21b: MOM #21 and
    // TSR #161 / #186 set their short texts at 76 px) — the ladder top, on
    // the landscape card's 2100 px.
    expect(getFrameProfile("battle").rules.sizePct).toBe(rulesPxToPct(76, "landscape"));
    expect(getFrameProfile("split").rules.sizePct).toBe(rulesPxToPct(76, "landscape"));
    expect(getFrameProfile("split").secondFace!.rules.sizePct).toBe(rulesPxToPct(76, "landscape"));
    // The saga's chapter rail prints 7.5 pt (TODO 4.21c: 64 px on DOM's
    // prints; v32–v41 kept 0.029 W = 44 px), its reminder block 62 px (our
    // italic sets the prints' four lines there).
    expect(getFrameProfile("saga").chapters!.sizePct).toBe(rulesPxToPct(64));
    expect(getFrameProfile("saga").chapters!.intro.sizePct).toBe(rulesPxToPct(62));
  });
});

describe("breakRulesText — explicit lines at MPlantin's advances", () => {
  it("measures each line as the bake draws it: ceiled words, whole-px pips and gaps", () => {
    const s = 76;
    const [block] = breakRulesText("{T}: Add {G}{G}. (Tap it.)", null, s, { hd: 5000, default: 2500 });
    expect(block.kind).toBe("rules");
    expect(block.lines).toHaveLength(1);
    const line = block.lines[0];
    expect(line.runs.map((r) => r.map((it) => (it.t === "m" ? `{${it.suffix}}` : it.v)).join(""))).toEqual([
      "{tap}:", "Add", "{g}{g}.", "(Tap", "it.)",
    ]);
    for (const target of RULES_TARGETS) {
      const m = metricsFor(s, 0.98, target);
      const expected =
        m.pipPx + wordPx(":", m.fontPx) + m.wordGapPx +
        wordPx("Add", m.fontPx) + m.wordGapPx +
        m.pipPx + m.pipGapPx + m.pipPx + wordPx(".", m.fontPx) + m.wordGapPx +
        wordPx("(Tap", m.fontPx, true) + m.wordGapPx +
        wordPx("it.)", m.fontPx, true);
      expect(line.widthPx[target], target).toBe(expected);
    }
  });

  it("fills each line greedily at BOTH targets: every line fits, and the next run would not", () => {
    const text = EOE_30;
    const columns = { hd: 1237, default: 618 };
    for (const s of [76, 62, 58, 50, 42]) {
      const blocks = breakRulesText(text, null, s, columns);
      const m = { hd: metricsFor(s, 0.98, "hd"), default: metricsFor(s, 0.98, "default") };
      for (const block of blocks) {
        block.lines.forEach((line, i) => {
          for (const t of RULES_TARGETS) expect(line.widthPx[t], `${s} ${t}`).toBeLessThanOrEqual(columns[t]);
          const next = block.lines[i + 1];
          if (!next) return;
          const joined = RULES_TARGETS.some(
            (t) => line.widthPx[t] + m[t].wordGapPx + runWidthPx(next.runs[0], m[t]) > columns[t],
          );
          expect(joined, `${s}: line ${i} could have taken "${JSON.stringify(next.runs[0])}"`).toBe(true);
        });
      }
    }
  });

  it("breaks where the 750 bake's own gaps overflow, even when the HD line would fit", () => {
    // At 74 px a word gap is 19 HD px but 10 px at 750 — 20 HD px. A column
    // the HD line of n words fills exactly, halved for 750, holds fewer.
    const s = 74;
    const hd = metricsFor(s, 0.98, "hd");
    const word = wordPx("a", hd.fontPx) + hd.wordGapPx; // per word, gap included
    const n = 12;
    const column = n * word - hd.wordGapPx;
    const text = Array(2 * n).fill("a").join(" ");
    const hdOnly = breakRulesText(text, null, s, { hd: column, default: 10_000 });
    expect(hdOnly[0].lines[0].runs).toHaveLength(n);
    const both = breakRulesText(text, null, s, { hd: column, default: Math.floor(column / 2) });
    expect(both[0].lines[0].runs.length).toBeLessThan(n);
    for (const line of both[0].lines) expect(line.widthPx.default).toBeLessThanOrEqual(Math.floor(column / 2));
  });

  it("never splits a run, and breaks a word after a pip from the pip (the v33 tokenizer)", () => {
    const blocks = breakRulesText("Pay an amount of {B} equal to its power.", null, 76, { hd: 700, default: 350 });
    const runs = blocks[0].lines.flatMap((l) => l.runs.map((r) => r.map((it) => (it.t === "m" ? `{${it.suffix}}` : it.v)).join("")));
    expect(runs).toContain("{b}");
    expect(runs).toContain("equal");
  });

  it("keeps paragraphs, blank lines and the flavor's source lines — flavor italic, broken at spaces only", () => {
    const blocks = breakRulesText("  Flying\n\nHaste  ", "“Swift as the wind.”\n\n—Old well-known saying ", 76, {
      hd: 1237,
      default: 618,
    });
    expect(blocks.map((b) => b.kind)).toEqual(["rules", "blank", "rules", "flavor"]);
    const flavor = blocks[3].lines;
    expect(flavor).toHaveLength(2); // the blank flavor line is dropped
    const items = flavor.flatMap((l) => l.runs.flat()) as Extract<RulesItem, { t: "w" }>[];
    expect(items.every((it) => it.t === "w" && it.em === "flavor")).toBe(true);
    expect(items.map((it) => it.v)).toContain("well-known"); // no break at a hyphen
    expect(breakRulesText(" \n ", "  ", 76, { hd: 1237, default: 618 })).toEqual([]);
  });

  it("never starts a line with the em dash after a word: the vow-63 print's 'choose up to' / 'one —'", () => {
    const text = (runs: readonly RulesItem[][]) =>
      runs.map((r) => r.map((it) => (it.t === "m" ? `{${it.suffix}}` : it.v)).join("")).join(" ");
    const fit = fitRulesLayout(m15(VOW_63, { padPx: PRINT_PAD, keepOuts: [PLATE_INK] }));
    expect(fit.clipped).toBe(false);
    // Before: "Whenever you cast a spell, choose up to one" / "—".
    expect(fit.blocks[2].lines.map((l) => text(l.runs))).toEqual(["Whenever you cast a spell, choose up to", "one —"]);
    // At every step of the ladder and a spread of columns: the dash is never
    // a line's first run after the paragraph's first line, and the word
    // before it keeps its word gap (a run of its own).
    for (const s of EVEN_LADDER) {
      for (const hd of [700, 900, 1100, 1237]) {
        const columns = { hd, default: Math.floor(hd / 2) };
        for (const block of breakRulesText(`${VOW_63}\nLandfall — Scry 1.\nChoose one —`, null, s, columns)) {
          block.lines.forEach((line, i) => {
            if (i > 0) expect(text(line.runs).startsWith("—"), `${s} @ ${hd}: ${text(line.runs)}`).toBe(false);
            for (const t of RULES_TARGETS) expect(line.widthPx[t], `${s} @ ${hd} ${t}`).toBeLessThanOrEqual(columns[t]);
          });
        }
      }
    }
    // A column "choose up to one" fills exactly at each target: "one" is
    // carried down with its dash, a word gap between them.
    const exact = (t: RulesTarget) => {
      const m = metricsFor(76, 0.98, t);
      return ["choose", "up", "to", "one"].reduce((w, word, i) => w + (i > 0 ? m.wordGapPx : 0) + wordPx(word, m.fontPx), 0);
    };
    const [glued] = breakRulesText("choose up to one —", null, 76, { hd: exact("hd"), default: exact("default") });
    expect(glued.lines.map((l) => text(l.runs))).toEqual(["choose up to", "one —"]);
    for (const t of RULES_TARGETS) {
      const m = metricsFor(76, 0.98, t);
      expect(glued.lines[1].widthPx[t], t).toBe(wordPx("one", m.fontPx) + m.wordGapPx + wordPx("—", m.fontPx));
      expect(glued.lines[0].widthPx[t], t).toBe(exact(t) - m.wordGapPx - wordPx("one", m.fontPx));
    }
    // A pair wider than the column breaks as before (915 + 20 + 76 > 1000);
    // a dash after a pip is not glued.
    const [narrow] = breakRulesText("a Pneumonoultramicroscopic —", null, 76, { hd: 1000, default: 500 });
    expect(narrow.lines.map((l) => text(l.runs))).toEqual(["a Pneumonoultramicroscopic", "—"]);
    const [pip] = breakRulesText("Pay {G} —", null, 76, { hd: 240, default: 120 });
    expect(pip.lines.map((l) => text(l.runs))).toEqual(["Pay {g}", "—"]);
  });

  it("gives a run wider than the column a line of its own", () => {
    const [block] = breakRulesText("A Pneumonoultramicroscopicsilicovolcanoconiosis b", null, 76, { hd: 900, default: 450 });
    expect(block.lines.map((l) => l.runs.length)).toEqual([1, 1, 1]);
    expect(block.lines[1].widthPx.hd).toBeGreaterThan(900);
  });
});

describe("layoutRulesAt — block height and positions", () => {
  const box = (target: RulesTarget) => rectPx(M15.rules.rect, "portrait", PORTRAIT, target);

  it("lays M15's box out on Yoga's whole-px edges", () => {
    expect(box("hd")).toEqual({ left: 128, top: 1336, right: 1373, bottom: 1924, width: 1245, height: 588 });
    expect(box("default")).toEqual({ left: 64, top: 668, right: 686, bottom: 962, width: 622, height: 294 });
  });

  it("stacks lines at the pitch, a fixed 24 px between abilities, 29 + 4 + 28 around the flavor bar (42 without)", () => {
    const rules = "Flying\nVigilance\n\nLifelink";
    const flavor = "Wings of light.";
    for (const target of RULES_TARGETS) {
      const m = metricsFor(76, 0.98, target);
      const bar = layoutRulesAt(m15(rules, { flavorText: flavor, padPx: PRINT_PAD }), 76);
      const noBar = layoutRulesAt(m15(rules, { flavorText: flavor, padPx: PRINT_PAD, divider: false }), 76);
      const lines = 4 * m.linePx;
      const gaps = 3 * m.paragraphGapPx + m.blankLinePx; // Flying | Vigilance | blank | Lifelink
      expect(blockHeightPx(bar, target), target).toBe(lines + gaps + m.flavorBarAbovePx + m.barPx + m.flavorBarBelowPx);
      // The sum is the v33 hairline's (2 × 30 + 1 HD px): no flavor text moved.
      expect(m.flavorBarAbovePx + m.barPx + m.flavorBarBelowPx, target).toBe(target === "hd" ? 61 : 31);
      expect(blockHeightPx(noBar, target), target).toBe(lines + gaps + m.flavorGapNoBarPx);
      const placed = linePositions(bar, target);
      const [flying, vigilance, lifelink, flavorLine] = placed.lines;
      expect(vigilance.top - flying.top).toBe(m.linePx + m.paragraphGapPx);
      expect(lifelink.top - vigilance.top).toBe(m.linePx + 2 * m.paragraphGapPx + m.blankLinePx);
      expect(placed.bar!.top - (lifelink.top + m.linePx)).toBe(m.flavorBarAbovePx);
      expect(flavorLine.top - (placed.bar!.top + m.barPx)).toBe(m.flavorBarBelowPx);
      // 96 % of the column, centred, whole px (TODO 3.19).
      expect(placed.bar!.height).toBe(m.barPx);
      expect(placed.bar!.width).toBe(Math.round(placed.interior.width * 0.96));
      expect(placed.bar!.left - placed.interior.left).toBe(Math.floor((placed.interior.width - placed.bar!.width) / 2));
      expect(placed.blanks).toHaveLength(1);
      expect(linePositions(noBar, target).bar).toBeNull();
    }
    // Flavor alone: no gap, no bar.
    const alone = layoutRulesAt(m15("", { flavorText: flavor }), 76);
    expect(blockHeightPx(alone, "hd")).toBe(74);
    expect(linePositions(alone, "hd").bar).toBeNull();
  });

  it("places the block by the slot's vAlign inside the padded box", () => {
    const at = (vAlign: "start" | "center" | "end") => linePositions(layoutRulesAt(m15("Flying", { vAlign }), 76), "hd");
    const interiorTop = 1336 + RULES_BOX_PAD_PX.y;
    const interiorH = 588 - 2 * RULES_BOX_PAD_PX.y;
    expect(at("start").lines[0].top).toBe(interiorTop);
    expect(at("center").lines[0].top).toBe(interiorTop + (interiorH - 74) / 2);
    expect(at("end").lines[0].top).toBe(interiorTop + interiorH - 74);
    expect(at("start").lines[0].left).toBe(128 + RULES_BOX_PAD_PX.x);
  });

  it("reserves headroom for a first line's accented capital, so the box's clip keeps its accent", () => {
    const input = (text: string) => m15(text, { vAlign: "start", padPx: PRINT_PAD });
    for (const target of RULES_TARGETS) {
      const accent = linePositions(layoutRulesAt(input("Élan Vital"), 76), target);
      const plain = linePositions(layoutRulesAt(input("Elan Vital"), 76), target);
      const pips = linePositions(layoutRulesAt(input("{T}: Add {G}."), 76), target);
      // É reaches 0.901 em above the baseline — past the line box's top,
      // where the M15 box keeps no margin of its own (the prints' 4 / 0) — so
      // the block moves down by the difference, and its ink stays inside
      // the box.
      expect(accent.insetTop, target).toBeGreaterThan(0);
      expect(accent.lines[0].inkTop, target).toBeGreaterThanOrEqual(accent.box.top);
      expect(plain.insetTop, target).toBe(0);
      expect(pips.insetTop, target).toBe(0);
      expect(accent.lines[0].top - plain.lines[0].top).toBe(accent.insetTop);
    }
    expect(linePositions(layoutRulesAt(input("Élan Vital"), 76), "hd").insetTop).toBe(11);
    expect(linePositions(layoutRulesAt(input("Élan Vital"), 76), "default").insetTop).toBe(6);
    // Today's 18 px margin absorbs it.
    expect(linePositions(layoutRulesAt(m15("Élan Vital", { vAlign: "start" }), 76), "hd").insetTop).toBe(0);
    // A deep last line takes room below too, when the margin can't.
    const deep = linePositions(layoutRulesAt(m15("snake_case_", { vAlign: "end", padPx: { x: 4, y: 0 } }), 76), "hd");
    expect(deep.insetBottom).toBeGreaterThan(0);
    expect(deep.lines[0].inkBottom).toBeLessThanOrEqual(deep.box.top + deep.box.height);
  });
});

describe("fitRulesLayout — the largest step that fits both targets, no safety margin", () => {
  it("keeps short text at the ceiling", () => {
    const fit = fitRulesLayout(m15("Flying"));
    expect(fit.sizePx).toBe(76);
    expect(fit.clipped).toBe(false);
    expect(fit.sizePct).toBe(rulesPxToPct(76));
    const empty = fitRulesLayout(m15(""));
    expect(empty.sizePx).toBe(76);
    expect(empty.blocks).toEqual([]);
    expect(empty.clipped).toBe(false);
  });

  it("returns a size that fits at both targets, one step below a size that doesn't", () => {
    const texts = [
      "Flying, vigilance",
      "Flying\nWhenever this creature attacks, each other creature you control gets +1/+1 until end of turn.",
      EOE_30,
      TLA_112,
      `${EOE_30}\n${TLA_112}`,
    ];
    for (const text of texts) {
      for (const pad of [RULES_BOX_PAD_PX, PRINT_PAD]) {
        const input = m15(text, { padPx: pad, keepOuts: [PLATE_INK], flavorText: "“Hold the line.”" });
        const fit = fitRulesLayout(input);
        if (!fit.clipped) {
          for (const t of RULES_TARGETS) expect(fit.checks[t].fits, `${text.slice(0, 20)} ${t}`).toBe(true);
        }
        if (fit.sizePx < 76) expect(layoutRulesAt(input, fit.sizePx + 2).clipped, text.slice(0, 20)).toBe(true);
      }
    }
  });

  it("fits a block that fills the interior exactly — overflow 0 is a fit", () => {
    // Padding that leaves the M15 box one 76 px line box of interior: 74 px.
    const exact = layoutRulesAt(m15("Flying", { padPx: { x: 4, y: (588 - 74) / 2 } }), 76);
    expect(exact.checks.hd.overflowPx).toBe(0);
    expect(exact.checks.hd.fits).toBe(true);
    // (Its 750 twin rounds that padding up and loses a px: that target
    // overflows, and the fit would step down for it.)
    expect(exact.checks.default.overflowPx).toBe(1);
  });

  it("reproduces the print references: EOE #30 at 60 px (2+3+4 lines; print 59.85), TLA #112 at 62 px", () => {
    const eoe = fitRulesLayout(m15(EOE_30, { padPx: PRINT_PAD, keepOuts: [PLATE_INK] }));
    expect(eoe.sizePx).toBe(60);
    expect(lineCounts(eoe.blocks)).toBe("2+3+4");
    expect(blockHeightPx(eoe, "hd")).toBe(579); // 9 × 59 + 2 × 24, in the 588 px box
    // (The first cut's 6 px top and bottom padding left a 576 px interior:
    // 3 px short, and EOE #30 one step small at 58.)
    expect(layoutRulesAt(m15(EOE_30, { padPx: { x: 4, y: 6 }, keepOuts: [PLATE_INK] }), 60).checks.hd.overflowPx).toBe(3);
    const tla = fitRulesLayout(m15(TLA_112, { padPx: PRINT_PAD, keepOuts: [PLATE_INK] }));
    expect(tla.sizePx).toBe(62);
    expect(lineCounts(tla.blocks)).toBe("4+5");
    // With today's 9 / 18 px margins both sit a step or two lower.
    expect(fitRulesLayout(m15(EOE_30, { keepOuts: [PLATE_INK] })).sizePx).toBe(56);
    expect(fitRulesLayout(m15(TLA_112, { keepOuts: [PLATE_INK] })).sizePx).toBe(58);
  });

  it("steps down until no line's ink enters a keep-out, at either target", () => {
    const text =
      "Whenever this creature attacks, each other creature you control gets +1/+1 until end of turn, and you gain 1 life for each creature you control with power 4 or greater.";
    const input = m15(text, { padPx: PRINT_PAD, vAlign: "end" });
    const free = fitRulesLayout(input);
    const kept = fitRulesLayout({ ...input, keepOuts: [PLATE_INK] });
    expect(free.sizePx).toBe(76);
    expect(layoutRulesAt({ ...input, keepOuts: [PLATE_INK] }, 76).checks.hd.keepOutHit).toBe(true);
    expect(kept.sizePx).toBe(74);
    expect(kept.clipped).toBe(false);
    for (const target of RULES_TARGETS) {
      const plate = rectPx(PLATE_INK, "portrait", PORTRAIT, target);
      for (const line of linePositions(kept, target).lines) {
        const overlaps =
          line.left + line.width > plate.left && line.left < plate.right && line.inkBottom > plate.top && line.inkTop < plate.bottom;
        expect(overlaps, target).toBe(false);
      }
    }
  });

  it("steps down past a run wider than the column", () => {
    // 23 m's and a period: ≈ 20.2 em of MPlantin, one unbreakable run — wider
    // than M15's column (1237 px at HD, 618 at 750) at the ceiling.
    const run = `${"m".repeat(23)}.`;
    const input = m15(`Draw ${run}`, { padPx: PRINT_PAD });
    expect(layoutRulesAt(input, 76).checks.hd.overwideRun).toBe(true);
    const fits = (s: number) => wordPx(run, s) <= 1237 && wordPx(run, s / 2) <= 618;
    const expected = EVEN_LADDER.find(fits)!;
    expect(expected).toBeLessThan(76);
    const fit = fitRulesLayout(input);
    expect(fit.sizePx).toBe(expected);
    expect(fit.clipped).toBe(false);
    expect(layoutRulesAt(input, expected + 2).clipped).toBe(true);
  });

  it("steps down past a bullet mode's HUNG lone run — judged where it ends (its hang and width), at both targets", () => {
    // v74 review: "• Draw mmm…" put the m's on a hung line of their own; the
    // check compared the run's width with the column and forgot the hang,
    // so the line ended up to 41 HD px past the column, unclipped.
    let caught = 0;
    for (let n = 19; n <= 28; n += 1) {
      const input = m15(`Choose one —\n• Draw ${"m".repeat(n)}`, { padPx: PRINT_PAD });
      const fit = fitRulesLayout(input);
      expect(fit.clipped, `${n} m's`).toBe(false);
      for (const t of RULES_TARGETS) {
        const placed = linePositions(fit, t);
        const right = placed.interior.left + placed.interior.width;
        for (const l of placed.lines) expect(l.left + l.width, `${n} m's · ${t}`).toBeLessThanOrEqual(right);
        // The run did hang: its line starts the hang in.
        expect(placed.lines[placed.lines.length - 1].indent, `${n} m's · ${t}`).toBeGreaterThan(0);
      }
      // One size up the hung run ends past the column at a target, where the
      // same run unhung ("plain", the pre-v74 layout) fits — the hang alone
      // made it overwide.
      const above = layoutRulesAt(input, fit.sizePx + 2);
      if (fit.sizePx < 76 && RULES_TARGETS.some((t) => above.checks[t].overwideRun)) {
        const plain = layoutRulesAt({ ...input, bulletModes: "plain" }, fit.sizePx + 2);
        if (RULES_TARGETS.every((t) => !plain.checks[t].overwideRun)) caught += 1;
      }
    }
    expect(caught).toBeGreaterThan(0);
  });

  it("a walker row (a narrow column): no hung line ends past its row's column", () => {
    const pw = getFrameProfile("m15pw");
    let hung = 0;
    for (let n = 6; n <= 22; n += 1) {
      const rows = layoutProfileLoyaltyRows(pw, [{ cost: "+1", text: `Choose one —\n• Draw ${"m".repeat(n)}` }, { cost: "−2", text: "Draw a card." }], PORTRAIT);
      expect(rows.clipped, `${n} m's`).toBe(false);
      for (const t of RULES_TARGETS) {
        const placed = loyaltyRowLines(rows, 0, t);
        const right = placed.interior.left + placed.interior.width;
        for (const l of placed.lines) expect(l.left + l.width, `${n} m's · ${t}`).toBeLessThanOrEqual(right);
        if (placed.lines.some((l) => l.indent > 0)) hung += 1;
      }
    }
    expect(hung).toBeGreaterThan(0);
  });

  it("clips at the floor only when nothing fits — the box keeps overflow hidden", () => {
    const token = getFrameProfile("m15token");
    const long =
      "Whenever a creature you control deals combat damage to a player, create a 1/1 green Saproling creature token. ".repeat(11);
    const fit = fitRulesLayout({ rulesText: long, rect: token.rules.rect, aspect: PORTRAIT, sizePct: token.rules.sizePct, vAlign: "center" });
    expect(fit.sizePx).toBe(RULES_SIZE_PX.floor);
    expect(fit.clipped).toBe(true);
    expect(fit.checks.hd.overflowPx).toBeGreaterThan(0);
  });

  it("takes the slot's line height: a looser pitch fits a smaller size", () => {
    const tight = fitRulesLayout(m15(TLA_112, { padPx: PRINT_PAD }));
    const loose = fitRulesLayout(m15(TLA_112, { padPx: PRINT_PAD, lineHeight: 1.15 }));
    expect(loose.sizePx).toBeLessThan(tight.sizePx);
    expect(loose.lineHeight).toBe(1.15);
  });

  it("draws the same lines at every target: one set of breaks, the 750 font exactly half", () => {
    const fit = fitRulesLayout(m15(TLA_112, { padPx: PRINT_PAD, flavorText: "“Clues everywhere.”\n—An investigator" }));
    const hd = linePositions(fit, "hd");
    const half = linePositions(fit, "default");
    expect(half.lines.map((l) => [l.block, l.line])).toEqual(hd.lines.map((l) => [l.block, l.line]));
    expect(half.metrics.fontPx * 2).toBe(hd.metrics.fontPx);
    for (const l of half.lines) expect(l.width).toBeLessThanOrEqual(half.interior.width);
    for (const l of hd.lines) expect(l.width).toBeLessThanOrEqual(hd.interior.width);
  });

  it("measures a box's padding as a function of the size when its column depends on it", () => {
    const pad = (s: number) => ({ left: 3.4 * s, right: 20, top: 10, bottom: 10 });
    const fit = fitRulesLayout(m15(TLA_112, { padPx: pad }));
    const placed = linePositions(fit, "hd");
    expect(placed.interior.left).toBe(128 + Math.round(3.4 * fit.sizePx));
    expect(placed.interior.width).toBe(1245 - Math.round(3.4 * fit.sizePx) - 20);
    expect(fit.sizePx).toBeLessThan(fitRulesLayout(m15(TLA_112)).sizePx);
  });
});

describe("keep-outs", () => {
  it("lists only the stat badges the card draws, where each puts ink", () => {
    const m15pw = getFrameProfile("m15pw");
    const battle = getFrameProfile("battle");
    const hd = (r: Rect) => rectPx(r, "portrait", PORTRAIT, "hd");
    // The M15 plate's measured ink (lib/cards/plate-ink.ts): 1156.9 / 1864.8
    // px — the design's 1157.6 / 1864.8 within a px — inside the plate's box.
    const [pt] = statKeepOuts(M15, { pt: true });
    expect(pt.leftPct * 15).toBeCloseTo(1156.9, 0);
    expect(pt.topPct * 21).toBeCloseTo(1864.8, 0);
    const plate = M15.pt!.plateRect!;
    expect(hd(pt).right).toBeLessThanOrEqual(hd(plate).right);
    expect(hd(pt).bottom).toBeLessThanOrEqual(hd(plate).bottom);
    expect(statKeepOuts(M15, { pt: false })).toEqual([]);
    // The loyalty shield's body, inside its plate box.
    const [shield] = statKeepOuts(m15pw, { loyalty: true });
    expect(shield.leftPct).toBeGreaterThan(m15pw.loyalty!.plateRect!.leftPct);
    expect(shield.topPct).toBeGreaterThan(m15pw.loyalty!.plateRect!.topPct);
    // A value with no plate and no painted badge (a P/T printed straight on
    // the art or the frame): its own rect, only while the card draws it.
    // (The renderers' own drawn badge is gone with TODO 4.21b: the battle's
    // disc was its one user, and no override could ever declare one.)
    const d: Rect = { topPct: 87.3, leftPct: 89.9, widthPct: 8, heightPct: 11 };
    const bare = { defense: { rect: d, sizePct: 0.034, colorHex: "#ffffff" } };
    expect(statKeepOuts(bare, { defense: true })).toEqual([d]);
    expect(statKeepOuts(bare, { defense: false })).toEqual([]);
    // The battle's defense shield is painted by its MASTER (paintedRect,
    // TODO 4.21b): the keep-out is the shield's own box — the pack's Defense
    // mask set 12 px right (TODO 4.21d), 164 × 166 px from 1893 / 1304 at HD
    // — and it is there on EVERY
    // battle, whatever the show flags say: the shield is on the card whether
    // or not a value is drawn in it.
    const painted = battle.defense!.paintedRect!;
    expect(painted.leftPct * 21).toBeCloseTo(1893, 9);
    expect(painted.topPct * 15).toBeCloseTo(1304, 9);
    expect(painted.widthPct * 21).toBeCloseTo(164, 9);
    expect(painted.heightPct * 15).toBeCloseTo(166, 9);
    expect(statKeepOuts(battle, { defense: true })).toEqual([painted]);
    expect(statKeepOuts(battle, { defense: false })).toEqual([painted]);
    expect(statKeepOuts(battle, {})).toEqual([painted]);
    // The value's own rect lies inside the shield.
    const value = battle.defense!.rect;
    expect(value.leftPct).toBeGreaterThan(painted.leftPct);
    expect(value.leftPct + value.widthPct).toBeLessThan(painted.leftPct + painted.widthPct);
    expect(value.topPct).toBeGreaterThan(painted.topPct);
    expect(value.topPct + value.heightPct).toBeLessThan(painted.topPct + painted.heightPct);
    // A value printed straight on the art (no plate, no badge): its rect.
    // (retro: the 1997 frame prints its P/T on the frame; the Bloomburrow
    // anime, this test's first example, draws MSE's outline since v70.)
    const retro = getFrameProfile("retro");
    expect(statKeepOuts(retro, { pt: true })).toEqual([retro.pt!.rect]);
    // The battle frame has neither a P/T nor a loyalty: only its shield.
    expect(statKeepOuts(battle, { pt: true, loyalty: true })).toEqual([painted]);
  });

  it("turns a keep-out into a rotated box's own frame", () => {
    const box: Rect = { leftPct: 10, topPct: 40, widthPct: 80, heightPct: 20 };
    const k: Rect = { leftPct: 80, topPct: 55, widthPct: 10, heightPct: 5 };
    expect(keepOutInBoxFrame(k, box, 0, PORTRAIT)).toEqual(k);
    // Half a turn mirrors it through the box's centre: bottom-right → top-left.
    const half = keepOutInBoxFrame(k, box, 180, PORTRAIT);
    expect(half.leftPct).toBeCloseTo(10, 9);
    expect(half.topPct).toBeCloseTo(40, 9);
    expect(half.widthPct).toBeCloseTo(10, 9);
    expect(half.heightPct).toBeCloseTo(5, 9);
    // A quarter turn clockwise carries the box's top-middle to its right —
    // so a keep-out on the card right of the centre sits at the unturned
    // box's top, its width and height swapped in physical units.
    const c = { x: 50, y: 50 * PORTRAIT }; // the box centre, card-width units
    // 4 × 4 card-width units, centred 12 right of the box's centre.
    const right: Rect = { leftPct: 60, topPct: (c.y - 2) / PORTRAIT, widthPct: 4, heightPct: 4 / PORTRAIT };
    const quarter = keepOutInBoxFrame(right, box, 90, PORTRAIT);
    expect(quarter.leftPct + quarter.widthPct / 2).toBeCloseTo(c.x, 9);
    expect(((quarter.topPct + quarter.heightPct / 2) / 100) * 100 * PORTRAIT).toBeCloseTo(c.y - 12, 9);
    // Turning back undoes it.
    const back = keepOutInBoxFrame(quarter, box, -90, PORTRAIT);
    expect(back.leftPct).toBeCloseTo(right.leftPct, 9);
    expect(back.topPct).toBeCloseTo(right.topPct, 9);
  });
});
