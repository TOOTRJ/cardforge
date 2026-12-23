import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INK_WASH_SEAM_PX, INK_WASH_STOPS, inkWashPieces, type InkWashSpec } from "@/lib/cards/ink-wash";
import { TDM_CLAN_BODY_TOP_PX, TDM_CLAN_INK_WASH } from "@/lib/cards/tdm-clan";

// ---------------------------------------------------------------------------
// The ink wash (TODO 4.36 part B, lib/cards/ink-wash.ts): the black a frame
// lays over its own art — the Tarkir: Dragonstorm clan showcase's fade into
// its body and the ground behind its name. Inline SVG data URLs, the SAME
// string in the preview, the bake and both finish masks; every box on even
// HD px; an eased ramp; nothing fetched. (The frame: tests/unit/creator/
// tdm-clan-frame.test.ts; both renderers drawing it: the visual and parity
// cases.)
// ---------------------------------------------------------------------------

const svgOf = (href: string) => {
  expect(href.startsWith("data:image/svg+xml;utf8,")).toBe(true);
  return decodeURIComponent(href.slice("data:image/svg+xml;utf8,".length));
};
const hd = (pct: number, side: number) => Math.round((pct / 100) * side * 1e6) / 1e6;
const opacities = (svg: string) => [...svg.matchAll(/stop-opacity="([\d.]+)"/g)].map((m) => Number(m[1]));
const offsets = (svg: string) => [...svg.matchAll(/offset="([\d.]+)"/g)].map((m) => Number(m[1]));

describe("inkWashPieces", () => {
  it("draws nothing for a frame without one", () => {
    expect(inkWashPieces(undefined)).toEqual([]);
    expect(inkWashPieces({})).toEqual([]);
  });

  it("is the same pieces — the same strings — every call (one URL for the preview, the bake and the masks)", () => {
    const a = inkWashPieces(TDM_CLAN_INK_WASH);
    const b = inkWashPieces({ ...TDM_CLAN_INK_WASH });
    expect(b).toBe(a);
    expect(a.map((p) => p.kind)).toEqual(["top", "bottom"]);
  });

  it("the bottom wash: clear at its top, solid black at the body's first row, solid on for the seam", () => {
    const bottom = inkWashPieces({ bottom: { fromPx: 920, toPx: TDM_CLAN_BODY_TOP_PX } })[0]!;
    expect(bottom.kind).toBe("bottom");
    expect([hd(bottom.rect.leftPct, 1500), hd(bottom.rect.topPct, 2100), hd(bottom.rect.widthPct, 1500), hd(bottom.rect.heightPct, 2100)]).toEqual([
      0,
      920,
      1500,
      TDM_CLAN_BODY_TOP_PX - 920 + INK_WASH_SEAM_PX,
    ]);
    const svg = svgOf(bottom.href);
    const alpha = opacities(svg);
    expect(alpha[0]).toBe(0);
    expect(alpha.at(-1)).toBe(1);
    // Eased, rising, never falling back.
    expect(alpha).toHaveLength(INK_WASH_STOPS + 1);
    for (let i = 1; i < alpha.length; i += 1) expect(alpha[i]).toBeGreaterThanOrEqual(alpha[i - 1]!);
    expect(alpha[1]).toBeLessThan(1 / (INK_WASH_STOPS - 1)); // a smoothstep starts slower than a line
    // Opaque by the body's row: the ramp's last stop sits at (1176 − 920) / 260.
    const at = offsets(svg);
    expect(at[INK_WASH_STOPS - 1]).toBeCloseTo((TDM_CLAN_BODY_TOP_PX - 920) / (TDM_CLAN_BODY_TOP_PX - 920 + INK_WASH_SEAM_PX), 4);
    expect(svg).toContain('preserveAspectRatio="none"');
  });

  it("the top wash: black at its alpha from the card's top down to the hold, gone at its foot", () => {
    const top = inkWashPieces({ top: { alpha: 0.7, holdPx: 200, toPx: 420 } })[0]!;
    expect([hd(top.rect.topPct, 2100), hd(top.rect.heightPct, 2100), hd(top.rect.widthPct, 1500)]).toEqual([0, 420, 1500]);
    const svg = svgOf(top.href);
    const alpha = opacities(svg);
    expect(alpha[0]).toBe(0.7);
    expect(alpha.at(-1)).toBe(0);
    for (let i = 1; i < alpha.length; i += 1) expect(alpha[i]).toBeLessThanOrEqual(alpha[i - 1]!);
    // Held to row 200: the ramp starts at 200 / 420.
    expect(offsets(svg)[1]).toBeCloseTo(200 / 420, 4);
  });

  it("the round wash (the sign-off sheet's alternative): a radial gradient on its own box", () => {
    const round = inkWashPieces({ round: { alpha: 0.75, cx: 640, cy: 160, rx: 600, ry: 150 } })[0]!;
    expect([hd(round.rect.leftPct, 1500), hd(round.rect.topPct, 2100), hd(round.rect.widthPct, 1500), hd(round.rect.heightPct, 2100)]).toEqual([40, 10, 1200, 300]);
    expect(svgOf(round.href)).toContain("<radialGradient");
    expect(() => inkWashPieces({ round: { alpha: 0.5, cx: 100, cy: 100, rx: 200, ry: 50 } })).toThrow(/off the card/);
  });

  it("refuses a box off the even HD px (whole px at the 750 px bake too)", () => {
    const bad: InkWashSpec[] = [{ bottom: { fromPx: 921, toPx: 1176 } }, { bottom: { fromPx: 920, toPx: 1175 } }, { top: { alpha: 0.5, holdPx: 100, toPx: 419 } }, { round: { alpha: 0.5, cx: 641, cy: 160, rx: 600, ry: 150 } }];
    for (const spec of bad) expect(() => inkWashPieces(spec), JSON.stringify(spec)).toThrow(/even HD px/);
  });

  it("is black alone, fills and gradients only — what a browser and resvg draw alike — and the module imports nothing", () => {
    for (const piece of inkWashPieces({ ...TDM_CLAN_INK_WASH, round: { alpha: 0.75, cx: 640, cy: 160, rx: 600, ry: 150 } })) {
      const svg = svgOf(piece.href);
      expect([...svg.matchAll(/stop-color="([^"]+)"/g)].every((m) => m[1] === "#000"), piece.kind).toBe(true);
      expect(svg, piece.kind).not.toMatch(/filter|mask|(?<!stop-)opacity=|mix-blend|<image|href=/);
    }
    const source = fs.readFileSync(path.join(process.cwd(), "lib/cards/ink-wash.ts"), "utf8");
    expect(source).not.toMatch(/^import /m);
  });
});
