import { describe, expect, it } from "vitest";
import {
  OUTLINE_DIRECTIONS,
  OUTLINE_STEPS,
  OUTLINE_STROKE_FRACTIONS,
  outlineLayerStyle,
  outlinePolygonRadius,
  outlinePolygonSteps,
  outlineRadiusPx,
  outlineStrokeCopies,
  outlineStrokeWidthsPx,
} from "@/lib/cards/text-outline";

// ---------------------------------------------------------------------------
// TODO 4.36 — the on-art stroke's numbers (lib/cards/text-outline.ts): the
// bake's strokes and the preview's drop-shadow polygon describe the SAME
// disc round the ink — the polygon's corners on it, its edges within 0.2 HD
// px of it for the source-material frame's 11 px — and both scale with the
// card (card px, cqw).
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

describe("the preview's polygon", () => {
  it("is a 2n-gon of unit circumradius, its edges within 2 % of the circle", () => {
    expect(outlinePolygonRadius()).toBeCloseTo(1, 9);
    expect(Math.cos(Math.PI / (2 * OUTLINE_DIRECTIONS))).toBeGreaterThan(0.98);
    // Within 0.25 HD px of the bake's disc at the frame's 11 px.
    expect(11 * (1 - Math.cos(Math.PI / (2 * OUTLINE_DIRECTIONS)))).toBeLessThan(0.25);
  });

  it("steps small enough that a 2 px hairline leaves no gap", () => {
    const { steps } = outlinePolygonSteps();
    expect(steps).toHaveLength(OUTLINE_DIRECTIONS * OUTLINE_STEPS);
    for (const s of steps) expect(Math.hypot(s.dx, s.dy) * 11).toBeLessThan(1.5);
  });

  it("is a CSS filter in card-width units, its ink black first, and moved back to centre the polygon", () => {
    const style = outlineLayerStyle(OUTLINE);
    expect(style.filter.startsWith("brightness(0) drop-shadow(")).toBe(true);
    expect(style.filter.match(/drop-shadow\(/g)).toHaveLength(OUTLINE_DIRECTIONS * OUTLINE_STEPS);
    expect(style.filter).not.toMatch(/\dpx/);
    expect(style.filter).toMatch(/cqw 0 #000000\)/);
    const [dx, dy] = style.translate.split(" ").map((v) => Number(v.replace("cqw", "")));
    const { centre } = outlinePolygonSteps();
    expect(dx).toBeCloseTo((-centre.dx * 5.5 * 100) / 750, 4);
    expect(dy).toBeCloseTo((-centre.dy * 5.5 * 100) / 750, 4);
  });
});
