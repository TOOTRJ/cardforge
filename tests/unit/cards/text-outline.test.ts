import { describe, expect, it } from "vitest";
import {
  OUTLINE_SEGMENT_COPIES,
  OUTLINE_OCTAGON_APOTHEM,
  OUTLINE_STROKE_FRACTIONS,
  outlineFilter,
  outlineOctagon,
  outlineRadiusPx,
  outlineStrokeCopies,
  outlineStrokeWidthsPx,
} from "@/lib/cards/text-outline";

// ---------------------------------------------------------------------------
// TODO 4.36 — the on-art stroke's numbers (lib/cards/text-outline.ts): the
// bake's strokes and the preview's SVG filter describe the SAME disc round
// the ink — the filter's regular octagon within 4.2 % of its radius (± 0.46 HD
// px at the source-material frame's 11 px) — and both scale with the card
// (card px; the filter's fractions of its box).
// ---------------------------------------------------------------------------

const OUTLINE = { px: 5.5, colorHex: "#000000" };

describe("the bake's strokes", () => {
  it("are the outline's width at each render size, widest first, unmoved", () => {
    expect(outlineRadiusPx(OUTLINE, 1500)).toBe(11);
    expect(outlineRadiusPx(OUTLINE, 750)).toBe(5.5);
    expect(outlineStrokeWidthsPx(OUTLINE, 1500)).toEqual([22, 14.96, 9.02, 3.96]);
    expect(outlineStrokeWidthsPx(OUTLINE, 750)).toEqual([11, 7.48, 4.51, 1.98]);
    expect(OUTLINE_STROKE_FRACTIONS[0]).toBe(1);
    expect(outlineStrokeCopies(OUTLINE, 1500)).toEqual([22, 14.96, 9.02, 3.96].map((w) => ({ dx: 0, dy: 0, color: "#000000", strokePx: w })));
  });

  it("fill every ring a stroke leaves round a dot down to 1.5 HD px (an i's dot at the floor is 2.3)", () => {
    // A stroke of half width h round a dot of radius R fills [|R − h|, R + h]
    // (past the dot) — the narrower strokes must cover [R, R + 11] between them.
    const halves = OUTLINE_STROKE_FRACTIONS.map((f) => 11 * f);
    for (let R = 1.5; R <= 11; R += 0.25) {
      for (let d = R; d <= R + 11 - 0.5; d += 0.25) {
        const covered = halves.some((h) => d >= Math.abs(R - h) - 0.6 && d <= R + h);
        expect(covered, `dot ${R}, distance ${d}`).toBe(true);
      }
    }
  });
});

describe("the preview's octagon", () => {
  it("is a REGULAR octagon within 4.2 % of the disc: a square dilated by a diamond whose edges are the square's", () => {
    const { square, diamond, apothem } = outlineOctagon(11);
    // The diamond's edge (√2 × its half diagonal) is the square's side.
    expect(Math.SQRT2 * diamond).toBeCloseTo(2 * square, 9);
    // Its apothem on both axes and both diagonals.
    expect(square + diamond).toBeCloseTo(apothem, 9);
    expect(Math.SQRT2 * square + diamond / Math.SQRT2).toBeCloseTo(apothem, 9);
    // Between the inscribed and the circumscribed octagon: the corners
    // (apothem ÷ cos π/8) and the edges' middles (the apothem) within 0.46
    // HD px of the bake's 11 px disc.
    expect(apothem).toBeCloseTo(11 * OUTLINE_OCTAGON_APOTHEM, 9);
    expect(Math.abs(apothem - 11)).toBeLessThan(0.46);
    expect(Math.abs(apothem / Math.cos(Math.PI / 8) - 11)).toBeLessThan(0.46);
  });

  it("copies each segment in steps no hairline shows through (1.25 HD px apart)", () => {
    const { square, diamond } = outlineOctagon(11);
    expect(OUTLINE_SEGMENT_COPIES).toBe(8);
    expect((2 * square) / (OUTLINE_SEGMENT_COPIES - 1)).toBeLessThan(1.3);
    expect((Math.SQRT2 * diamond) / (OUTLINE_SEGMENT_COPIES - 1)).toBeLessThan(1.3);
  });

  it("is an SVG filter in fractions of its box: each segment centred and doubled three times — x, y, then the diagonals", () => {
    // The source-material P/T's rect: 236 × 88 HD px on a 1500 × 2100 card.
    const box = { widthPct: (236 / 1500) * 100, heightPct: (88 / 2100) * 100 };
    const f = outlineFilter(OUTLINE, box, 5 / 7);
    const { square, diamond } = outlineOctagon(11);
    expect(f.offsets.map((o) => o.merge)).toEqual(Array.from({ length: 4 }, () => [false, true, true, true]).flat());
    // In the box's own px: a fraction of 236 wide, of 88 tall (HD).
    const px = f.offsets.map((o) => [o.dx * 236, o.dy * 88]);
    // The square's x segment, then its y segment.
    expect(px[0][0]).toBeCloseTo(-square, 3);
    expect(px[0][1]).toBeCloseTo(0, 6);
    for (const [i, k] of [[1, 1], [2, 2], [3, 4]]) expect(px[i][0]).toBeCloseTo(((2 * square) / 7) * k, 3);
    expect(px[4][1]).toBeCloseTo(-square, 3);
    expect(px[4][0]).toBeCloseTo(0, 6);
    // The diagonals: half the diamond's half diagonal in x and y.
    const step = diamond / 7;
    expect(px[8][0]).toBeCloseTo(-diamond / 2, 3);
    expect(px[8][1]).toBeCloseTo(-diamond / 2, 3);
    for (const [i, k] of [[9, 1], [10, 2], [11, 4]]) {
      expect(px[i][0]).toBeCloseTo(step * k, 3);
      expect(px[i][1]).toBeCloseTo(step * k, 3);
    }
    // The second diagonal runs the other way in y.
    expect(px[12][1]).toBeCloseTo(diamond / 2, 3);
    expect(px[13][1]).toBeCloseTo(-step, 3);
    // Room round the box for the outline, and the outline's colour.
    expect(-f.region.x * 236).toBeCloseTo(22, 3);
    expect(-f.region.y * 88).toBeCloseTo(22, 3);
    expect(f.colorHex).toBe("#000000");
  });

  it("scales with the card: the same box at any size gives the same fractions; a landscape card reads its height", () => {
    const box = { widthPct: 50, heightPct: 10 };
    const portrait = outlineFilter(OUTLINE, box, 5 / 7);
    const landscape = outlineFilter(OUTLINE, box, 7 / 5);
    expect(landscape.offsets[0].dx).toBe(portrait.offsets[0].dx);
    expect(landscape.offsets[4].dy / portrait.offsets[4].dy).toBeCloseTo(49 / 25, 4);
  });
});
