import { describe, expect, it } from "vitest";
import {
  OUTLINE_RING_SPACING,
  OUTLINE_RING_STEP,
  OUTLINE_STROKE_FRACTIONS,
  outlineRadiusPx,
  outlineRingCss,
  outlineShadowRings,
  outlineStrokeCopies,
  outlineStrokeWidthsPx,
  outlineTextShadowCss,
} from "@/lib/cards/text-outline";

// ---------------------------------------------------------------------------
// TODO 4.36 — the on-art stroke's numbers (lib/cards/text-outline.ts): the
// bake's strokes and the preview's rings of text-shadows describe the SAME
// disc round the ink — the rings fill it to within 0.1 HD px of its edge at
// the source-material frame's 11 px, no point of it further than 1.2 HD px
// from a copy — and both scale with the card (card px; cqw).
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

describe("the preview's rings", () => {
  const points = outlineShadowRings(OUTLINE);

  it("lie inside the disc, out to its edge: the outermost ring IS the radius", () => {
    const radii = points.map((p) => Math.hypot(p.dx, p.dy));
    for (const r of radii) expect(r).toBeLessThanOrEqual(5.5 + 1e-3);
    expect(Math.max(...radii)).toBeCloseTo(5.5, 3);
  });

  it("fill the disc: every point of it within 0.6 card px (1.2 HD px) of a copy (the ink at the centre)", () => {
    // A point of the disc the copies leave further than the spacing's half
    // from every copy (and the centre) would show a hairline's gap.
    const copies = [{ dx: 0, dy: 0 }, ...points];
    let worst = 0;
    for (let x = -5.5; x <= 5.5; x += 0.1) {
      for (let y = -5.5; y <= 5.5; y += 0.1) {
        if (Math.hypot(x, y) > 5.5) continue;
        const d = Math.min(...copies.map((c) => Math.hypot(x - c.dx, y - c.dy)));
        worst = Math.max(worst, d);
      }
    }
    expect(worst).toBeLessThanOrEqual(0.6);
  });

  it("leave the disc's edge within 0.1 HD px: neighbours on the outer ring no further apart than the spacing", () => {
    const rings = Math.ceil(5.5 / OUTLINE_RING_STEP);
    const outer = points.filter((p) => Math.abs(Math.hypot(p.dx, p.dy) - 5.5) < 1e-3);
    const chord = 2 * 5.5 * Math.sin(Math.PI / outer.length);
    expect(chord).toBeLessThanOrEqual(OUTLINE_RING_SPACING);
    // The scallop between two neighbours on a straight edge: r − r·cos(π/n).
    expect(2 * 5.5 * (1 - Math.cos(Math.PI / outer.length))).toBeLessThan(0.1);
    expect(rings).toBe(7);
    expect(points.length).toBe(141);
  });

  it("are zero-blur text-shadows in card-width units, in the outline's colour, and the pips' ring is the radius", () => {
    const css = outlineTextShadowCss(OUTLINE);
    const shadows = css.split(", ");
    expect(shadows).toHaveLength(points.length);
    for (const sh of shadows) expect(sh).toMatch(/^-?[\d.]+cqw -?[\d.]+cqw 0 #000000$/);
    expect(css).not.toMatch(/\dpx/);
    expect(outlineRingCss(OUTLINE)).toBe(`${Number(((5.5 * 100) / 750).toFixed(4))}cqw`);
  });
});
