import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SLANT_CORRECTION_EM,
  SLANT_DEG,
  SLANT_STYLE,
  SLANT_TAN,
  bandSegments,
  segmentsOfCut,
  styledExtraEm,
  styledLine,
  withMarkupMeasure,
} from "@/lib/cards/styled-line";
import { displayTextWidthEm } from "@/lib/cards/display-metrics";
import { TYPE_FACES } from "@/lib/cards/type-faces";
import { fitTitleBand, titleBandRoomPct } from "@/lib/cards/title-band";
import { bandMarkupOptions, fitTypeLineBand, secondFaceLineSizes } from "@/lib/cards/render-tiers";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { fitNicknameLine, resolveNickname } from "@/lib/cards/nickname";
import { smallCapsStyledExtraEm, smallCapsStyledRuns, smallCapsWidthEm } from "@/lib/cards/small-caps";
import { computeDisplayKerning, renderDisplayKerningModule } from "@/scripts/lib/font-metrics.mjs";

// ---------------------------------------------------------------------------
// The display face's slant and the band runs (lib/cards/styled-line.ts):
// one constant both renderers set, runs of explicit kerned widths, the lean
// counted wherever a fit measures a line — so a styled name never meets the
// cost and a styled type line never meets the set symbol.
// ---------------------------------------------------------------------------

const DISPLAY = { face: TYPE_FACES.display };

describe("the slant constant", () => {
  it("is a tangent of two decimals (Satori writes a matrix to two), about 12°", () => {
    expect(SLANT_TAN).toBe(0.21);
    expect(Number(Math.tan((SLANT_DEG * Math.PI) / 180).toFixed(2))).toBe(SLANT_TAN);
    expect(Math.abs(Math.tan((SLANT_DEG * Math.PI) / 180) - SLANT_TAN)).toBeLessThan(1e-12);
    expect(SLANT_DEG).toBeGreaterThan(11.8);
    expect(SLANT_DEG).toBeLessThan(12);
  });

  it("leans about the baseline: the display face's ascent share of its line box", () => {
    expect(SLANT_STYLE.transform).toBe(`skewX(-${SLANT_DEG}deg)`);
    const face = TYPE_FACES.display;
    expect(SLANT_STYLE.transformOrigin).toBe(`50% ${((face.ascentEm / (face.ascentEm + face.descentEm)) * 100).toFixed(3)}%`);
  });
});

describe("styledLine — the runs", () => {
  it("one run per piece of one style, inner spaces kept (no-break), the boundary space a gap", () => {
    const line = styledLine(bandSegments("Fire of *Kala desh*")!, DISPLAY);
    expect(line.runs.map((r) => [r.text, r.styled])).toEqual([
      ["Fire of", false],
      ["Kala desh", true],
    ]);
    expect(line.runs[1].gapBeforeEm).toBeCloseTo(displayTextWidthEm(" "), 6);
    // Ends slanted: its lean is the row's right margin.
    expect(line.endEm).toBeCloseTo(SLANT_TAN * TYPE_FACES.display.ascentEm, 9);
  });

  it("a slanted piece touching an upright letter keeps the correction; before a comma none", () => {
    const word = styledLine(bandSegments("*Un*believable")!, DISPLAY);
    expect(word.runs[1].gapBeforeEm).toBeCloseTo(SLANT_CORRECTION_EM, 9);
    const comma = styledLine(bandSegments("*Sisay*, Captain")!, DISPLAY);
    expect(comma.runs[1].gapBeforeEm).toBe(0);
    expect(comma.endEm).toBe(0);
  });

  it("a run's box is its KERNED advance (the face's every pair): tighter than the bare advances", () => {
    const line = styledLine(bandSegments("*AVATAR*")!, DISPLAY);
    expect(line.runs[0].widthEm).toBeLessThan(displayTextWidthEm("AVATAR"));
  });

  it("the body face sets a styled run in the other of roman and italic", () => {
    const body = { face: TYPE_FACES.body };
    expect(styledLine(bandSegments("*Legendary* Creature")!, body).runs.map((r) => r.italic)).toEqual([true, false]);
    expect(styledLine(bandSegments("*Sisay*, Captain")!, { ...body, italic: true }).runs.map((r) => r.italic)).toEqual([false, true]);
    // No slant reach on a real italic.
    expect(styledLine(bandSegments("Captain *Sisay*")!, body).endEm).toBe(0);
  });
});

describe("segmentsOfCut — a fit's \"…\" keeps each character's style", () => {
  it("maps a cut back onto the line's styles; the \"…\" takes the style before it", () => {
    const segments = bandSegments("Sisay, Captain of the *Endless Weatherlight*")!;
    expect(segmentsOfCut(segments, "Sisay, Captain of the End…")).toEqual([
      { text: "Sisay, Captain of the ", styled: false },
      { text: "End…", styled: true },
    ]);
    expect(segmentsOfCut(segments, "Sisay, Captain…")).toEqual([{ text: "Sisay, Captain…", styled: false }]);
    expect(segmentsOfCut(segments, "Sisay, Captain of the Endless Weatherlight")).toEqual(segments);
  });

  it("a line with no span has no segments (its band draws the plain string)", () => {
    expect(bandSegments("Grizzly Bears")).toBe(null);
    expect(bandSegments("*/*")).toBe(null);
    expect(bandSegments(null)).toBe(null);
  });
});

describe("the fits count the lean", () => {
  const m15 = getFrameProfile("m15");
  const COST = "{X}{X}{2}{G}{G}{G}{G}";

  it("withMarkupMeasure adds exactly what the markup adds, and nothing without one", () => {
    const plain = (s: string) => displayTextWidthEm(s);
    expect(withMarkupMeasure(plain, null, DISPLAY)).toBe(plain);
    const segments = bandSegments("Sisay *Captain*")!;
    expect(withMarkupMeasure(plain, segments, DISPLAY)("Sisay Captain")).toBeCloseTo(plain("Sisay Captain") + styledExtraEm(segments, DISPLAY), 9);
    expect(styledExtraEm(segments, DISPLAY)).toBeGreaterThanOrEqual(SLANT_TAN * TYPE_FACES.display.ascentEm - 1e-9);
  });

  it("a slanted name never meets the cost: its drawn row fits the room its band leaves", () => {
    for (const title of ["Sisay, Captain", "Sisay, Captain of the Endless Weatherlight Skies", "Wwwwwwwwwwwwwwwwwwwwwwww"]) {
      const markup = `${title.split(" ")[0]} *${title.split(" ").slice(1).join(" ") || title}*`;
      const segments = bandSegments(markup.includes("**") ? `*${title}*` : markup)!;
      const fit = fitTitleBand(m15, title, COST, "portrait", segments)!;
      const drawnEm = styledLine(segmentsOfCut(segments, fit.text), bandMarkupOptions(m15.title)).widthEm;
      expect(drawnEm * fit.sizePct, title).toBeLessThanOrEqual(titleBandRoomPct(m15, COST) + 1e-9);
    }
  });

  it("a slanted name shrinks (or cuts) where the same plain name just fits", () => {
    // A name that keeps its size when plain, so close to its room that the
    // lean no longer fits — found among "A" + a's, e's and o's (their widths
    // differ by hundredths of an em)…
    const base = m15.title.sizePct;
    const keeps = (t: string) => fitTitleBand(m15, t, COST)!.sizePct === base;
    let title = "";
    for (let a = 0; a < 40 && !title; a += 1) {
      for (let e = 0; e < 6 && !title; e += 1) {
        for (let o = 0; o < 6 && !title; o += 1) {
          const t = `A${"a".repeat(a)}${"e".repeat(e)}${"o".repeat(o)}`;
          if (keeps(t) && fitTitleBand(m15, t, COST, "portrait", bandSegments(`*${t}*`))!.sizePct < base) title = t;
        }
      }
    }
    expect(title).not.toBe("");
    const plain = fitTitleBand(m15, title, COST)!;
    expect(plain.sizePct).toBe(m15.title.sizePct);
    // …slanted at its end it needs the lean: it shrinks.
    const styled = fitTitleBand(m15, title, COST, "portrait", bandSegments(`*${title}*`))!;
    expect(styled.sizePct).toBeLessThan(plain.sizePct);
  });

  /** A name (or line) `stem` + a's, e's and o's whose PLAIN fit keeps the
   *  base size and whose STYLED one — the whole text in a span — does not:
   *  the lean (or the roman face) alone takes it past its room. */
  const NARROW = ["i", "l", "t", "r", "f", "e", "o"];
  const TAILS = ["", ...NARROW, ...NARROW.flatMap((x) => NARROW.map((y) => x + y)), ...NARROW.flatMap((x) => NARROW.flatMap((y) => NARROW.map((z) => x + y + z)))];
  const justFitting = (stem: string, plain: (t: string) => number, styled: (t: string) => number) => {
    const base = plain(stem);
    for (let a = 0; a < 90; a += 1) {
      for (const tail of TAILS) {
        const t = `${stem}${"a".repeat(a)}${tail}`;
        if (plain(t) === base && styled(t) < base) return { t, base };
      }
    }
    throw new Error(`no text from "${stem}" just fits`);
  };

  it("the type line before the set symbol counts the lean (fitTypeLineBand)", () => {
    const plain = (t: string) => fitTypeLineBand({ layout: m15, text: t, symbolWidthPct: 0.06 }).sizePct;
    const styled = (t: string) => fitTypeLineBand({ layout: m15, text: t, symbolWidthPct: 0.06, segments: bandSegments(`*${t}*`) }).sizePct;
    const { t, base } = justFitting("Legendary Creature — Human A", plain, styled);
    expect(plain(t)).toBe(base);
    expect(styled(t)).toBeLessThan(base);
  });

  it("a second face's bars count it (secondFaceLineSizes)", () => {
    const aftermath = getFrameProfile("aftermath").secondFace!;
    const sizes = (t: string, styledName: boolean) =>
      secondFaceLineSizes({ slot: aftermath, name: t, typeLine: "Sorcery", cost: "{1}{R}", nameSegments: styledName ? bandSegments(`*${t}*`) : null }).titleSizePct;
    const { t, base } = justFitting("Stomp A", (x) => sizes(x, false), (x) => sizes(x, true));
    expect(sizes(t, true)).toBeLessThan(base);
  });

  it("the nickname plate's italic name counts its roman span (fitNicknameLine, resolveNickname)", () => {
    const plain = (t: string) => fitNicknameLine(t).sizePct;
    const styled = (t: string) => fitNicknameLine(t, bandSegments(`*${t}*`)).sizePct;
    const { t, base } = justFitting("Sisay, Captain of the Endless Weatherlight A", plain, styled);
    expect(styled(t)).toBeLessThan(base);
    // resolveNickname fits the plate's line with the name's markup.
    const at = (segments: ReturnType<typeof bandSegments>) =>
      resolveNickname(m15, "The Verdant Sovereign", t, "g", null, segments)?.line.sizePct;
    expect(at(null)).toBe(base);
    expect(at(bandSegments(`*${t}*`))).toBeLessThan(base);
  });

  it("a small-caps name's runs: styled letters marked, the lean counted", () => {
    const caps = { smallCapEm: 0.78 };
    const runs = smallCapsStyledRuns(bandSegments("*Trea*sure")!, caps);
    expect(runs.map((r) => [r.text, Boolean(r.styled)])).toEqual([
      ["T", true],
      ["REA", true],
      ["SURE", false],
    ]);
    // Ending slanted, the line is wider by its lean at least.
    expect(smallCapsStyledExtraEm(bandSegments("Trea*sure*")!, caps)).toBeGreaterThanOrEqual(SLANT_TAN * TYPE_FACES.display.ascentEm * 0.78 - 1e-9);
    expect(smallCapsStyledExtraEm([{ text: "Treasure", styled: false }], caps)).toBe(0);
    expect(smallCapsWidthEm("Treasure", caps)).toBeGreaterThan(0);
  });
});

describe("lib/cards/display-kern-metrics.ts is generated from the display face", () => {
  it("is what the generator writes (node scripts/generate-font-metrics.mjs)", () => {
    const source = renderDisplayKerningModule(computeDisplayKerning(process.cwd()));
    expect(readFileSync(path.join(process.cwd(), "lib/cards/display-kern-metrics.ts"), "utf8")).toBe(source);
  });
});
