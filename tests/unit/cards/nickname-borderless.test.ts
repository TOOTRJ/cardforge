import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BORDERLESS_NICKNAME_CROWN_RIM,
  BORDERLESS_NICKNAME_RIM,
  FLOATING_NICKNAME_PLATE_BOX,
  FLOATING_NICKNAME_PLATE_RECT,
  NICKNAME_CROWN_CUT_PCT,
  NICKNAME_CROWN_CUT_PX,
  NICKNAME_LINE_RECT,
  NICKNAME_PLATE_RECT,
  floatingNicknameDrawn,
  floatingNicknamePlateArt,
  floatingNicknameRimOf,
  frameDrawsNickname,
  frameOffersNickname,
  nicknamePageLine,
  nicknamePlateArt,
  plateCurveXAt,
  resolveNickname,
} from "@/lib/cards/nickname";
import { selfNameOf } from "@/lib/cards/self-name";
import { cardFrameSplit, frameColorKeysFor, nicknameCrownSplitFor } from "@/components/cards/frame-layer";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 6.3a — the BORDERLESS nickname plate (lib/cards/nickname.ts). The
// same plate as 6.3's, hung from the floating title pill, in the pill's
// colours, OPT-IN per card (`frame_style.nicknamePlate === true`): a card
// without the switch draws exactly what it drew before.
// ---------------------------------------------------------------------------

/** The frames that declare the borderless plate. A new one is a decision. */
const FLOATING = ["m15borderless", "m15borderlessartifact", "m15borderlessland"] as const;
const ON = { nicknamePlate: true } as const;

describe("which frames offer the borderless plate", () => {
  it("is the three borderless entries, and they draw it only with the switch on", () => {
    const floating = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).nickname?.floating).sort();
    expect(floating).toEqual([...FLOATING].sort());
    for (const template of FLOATING) {
      const layout = getFrameProfile(template);
      expect(frameOffersNickname(layout), template).toBe(true);
      expect(frameDrawsNickname(layout), template).toBe(false);
      expect(frameDrawsNickname(layout, { nicknamePlate: false }), template).toBe(false);
      expect(frameDrawsNickname(layout, ON), template).toBe(true);
      // …and the anatomy reads it as a switch the frame draws.
      expect(frameAnatomyOf(template).nicknamePlate, template).toBe(true);
    }
    // The bordered frames' plate (6.3) needs no switch; the borderless
    // walkers and double-faced bodies offer none (6.3c).
    expect(frameDrawsNickname(getFrameProfile("m15"))).toBe(true);
    for (const template of ["m15borderlesspw", "m15borderlesspwtall", "m15borderlessdfcfront", "m15borderlessmdfcfront", "m15borderlesstextless", "m15borderlessstation"] as const) {
      expect(frameOffersNickname(getFrameProfile(template)), template).toBe(false);
      expect(frameAnatomyOf(template).nicknamePlate, template).toBeUndefined();
    }
  });

  it("the switch is the ONE gate: the page's line and `~` follow it", () => {
    const layout = getFrameProfile("m15borderless");
    expect(nicknamePageLine("Hadoken", layout)?.label).toBe("Also known as");
    expect(nicknamePageLine("Hadoken", layout, ON)?.label).toBe("Printed as");
    expect(selfNameOf({ title: "Lightning Bolt", nickname: "Hadoken" }, layout)).toBe("Lightning Bolt");
    expect(selfNameOf({ title: "Lightning Bolt", nickname: "Hadoken" }, layout, ON)).toBe("Hadoken");
    expect(floatingNicknameDrawn(layout, "Hadoken", ON)).toBe(true);
    expect(floatingNicknameDrawn(layout, "  ", ON)).toBe(false);
    expect(floatingNicknameDrawn(layout, "Hadoken", null)).toBe(false);
    expect(floatingNicknameDrawn(getFrameProfile("m15"), "Hadoken", ON)).toBe(false);
  });
});

describe("what a card draws", () => {
  it("nothing without the switch — a stored borderless card keeps its look", () => {
    for (const template of FLOATING) {
      const layout = getFrameProfile(template);
      expect(resolveNickname(layout, "Hadoken", "Lightning Bolt", "r"), template).toBeNull();
      expect(resolveNickname(layout, "Hadoken", "Lightning Bolt", "r", { nicknamePlate: false }), template).toBeNull();
      expect(resolveNickname(layout, null, "Lightning Bolt", "r", ON), template).toBeNull();
    }
  });

  it("with it: the nickname in the pill, the name on the floating plate", () => {
    const drawn = resolveNickname(getFrameProfile("m15borderless"), "Hadoken", "Lightning Bolt", "r", ON);
    expect(drawn?.titleText).toBe("Hadoken");
    expect(drawn?.line.text).toBe("Lightning Bolt");
    // The name line is 6.3's (the prints set it where 6.3's prints do).
    expect(drawn?.line.rect).toEqual(NICKNAME_LINE_RECT);
    expect(drawn?.plate.rect).toEqual(FLOATING_NICKNAME_PLATE_RECT);
    expect(drawn?.plate.href).toBe(floatingNicknamePlateArt("r", getFrameProfile("m15borderless").nickname!));
    // …never 6.3's plate art.
    expect(drawn?.plate.href).not.toBe(nicknamePlateArt("r"));
    // 6.3's bordered plate is untouched by the switch.
    expect(resolveNickname(getFrameProfile("m15"), "Hadoken", "Lightning Bolt", "r")?.plate.rect).toEqual(NICKNAME_PLATE_RECT);
  });
});

describe("the plate's art", () => {
  const decoded = (url: string) => decodeURIComponent(url);

  it("a mono pill: the pill's own rim, solid, the wash at α 0.67, no feet", () => {
    const svg = decoded(floatingNicknamePlateArt("r", {}));
    expect(svg).toContain('stroke="rgb(239,56,39)"');
    expect(svg).toContain('fill-opacity="0.67"');
    expect(svg).not.toContain("linearGradient");
    expect(svg).not.toContain('clip-path="url(#inside)"');
  });

  it("a pair: the ramp over 600 → 900 (the land's 585 → 915)", () => {
    const spell = decoded(floatingNicknamePlateArt("rg", {}));
    expect(spell).toContain('x1="600"');
    expect(spell).toContain('x2="900"');
    const land = decoded(floatingNicknamePlateArt("rg", getFrameProfile("m15borderlessland").nickname!));
    expect(land).toContain('x1="585"');
    expect(land).toContain('x2="915"');
    // The hybrid dress's master is the same pill.
    expect(floatingNicknamePlateArt("rg-h", {})).toBe(floatingNicknamePlateArt("rg", {}));
  });

  it("a crowned master: the crown's tone, the cut's keyline and the two feet", () => {
    const svg = decoded(floatingNicknamePlateArt("r-legendary", {}));
    expect(svg).toContain(`stroke="rgb(${BORDERLESS_NICKNAME_CROWN_RIM.r.join(",")})"`);
    expect(svg).toContain('clip-path="url(#inside)"');
    // Two feet, mirrored about x 750.
    const feet = [...svg.matchAll(/<path d="(M[^"]+Z)" fill="rgb\(228,82,54\)"\/>/g)].map((m) => m[1]!);
    expect(feet).toHaveLength(2);
    const xs = (d: string) => [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs(feet[0]!)) + Math.max(...xs(feet[1]!))).toBeCloseTo(1500, 0);
  });

  it("reads the colourless masters through the slot: the artifact's silver, the land's grey", () => {
    expect(floatingNicknameRimOf("c", getFrameProfile("m15borderlessartifact").nickname!.keyMap)).toEqual([BORDERLESS_NICKNAME_RIM.a, BORDERLESS_NICKNAME_RIM.a]);
    expect(floatingNicknameRimOf("c-legendary", getFrameProfile("m15borderlessartifact").nickname!.keyMap)).toEqual([
      BORDERLESS_NICKNAME_CROWN_RIM.a,
      BORDERLESS_NICKNAME_CROWN_RIM.a,
    ]);
    expect(floatingNicknameRimOf("c", getFrameProfile("m15borderlessland").nickname!.keyMap)).toEqual([BORDERLESS_NICKNAME_RIM.l, BORDERLESS_NICKNAME_RIM.l]);
    expect(floatingNicknameRimOf("c")).toEqual([BORDERLESS_NICKNAME_RIM.c, BORDERLESS_NICKNAME_RIM.c]);
    expect(floatingNicknameRimOf("wu-legendary")).toEqual([BORDERLESS_NICKNAME_CROWN_RIM.w, BORDERLESS_NICKNAME_CROWN_RIM.u]);
  });

  it("its box and the cut are even HD px, and its curve is 6.3's", () => {
    for (const v of Object.values(FLOATING_NICKNAME_PLATE_BOX)) expect(v % 2).toBe(0);
    expect(NICKNAME_CROWN_CUT_PX % 2).toBe(0);
    // 6.3's centre line, measured on the borderless prints too (±2 px):
    // 169.5 @ 240, 184 @ 250, 193.5 @ 260, 200.5 @ 270, 205.5 @ 280, 209.5 @ 290.
    for (const [y, x] of [
      [240, 169.5],
      [250, 184],
      [260, 193.5],
      [270, 200.5],
      [280, 205.5],
      [290, 209.5],
    ] as const) {
      expect(Math.abs(plateCurveXAt(y) - x), `y ${y}`).toBeLessThanOrEqual(3);
    }
  });

  // The palettes read back off the masters (the frames cache the visual and
  // parity suites fill, or FRAMES_BUILD_DIR): the pill's rim rows 224–230 at
  // x 280–320 / 1180–1220; a crowned twin's band at x 150–330 / 1170–1350.
  const cache = [process.env.FRAMES_BUILD_DIR, path.join(process.cwd(), "tmp/visual/frames")].find((dir) => dir && existsSync(dir));
  it.skipIf(!cache)("matches every declared master's own rim (±3 levels; a crown's textured band ±8)", async () => {
    let read = 0;
    for (const template of FLOATING) {
      const dir = path.join(cache!, template);
      if (!existsSync(dir)) continue;
      const keyMap = getFrameProfile(template as FrameTemplate).nickname?.keyMap;
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".png"))) {
        const key = file.split(".")[0]!;
        const { data, info } = await sharp(path.join(dir, file)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        if (info.width !== 1500 || info.height !== 2100) continue;
        const crowned = key.endsWith("-legendary");
        const mean = (x0: number, x1: number) => {
          const sum = [0, 0, 0];
          let n = 0;
          for (let y = 224; y <= 230; y += 1) {
            for (let x = x0; x <= x1; x += 1) {
              const i = (y * info.width + x) * 3;
              for (let c = 0; c < 3; c += 1) sum[c] += data[i + c]!;
              n += 1;
            }
          }
          return sum.map((v) => v / n);
        };
        const [left, right] = floatingNicknameRimOf(key, keyMap);
        const measured = crowned ? [mean(150, 330), mean(1170, 1350)] : [mean(280, 320), mean(1180, 1220)];
        [left, right].forEach((want, side) =>
          want.forEach((v, c) => expect(Math.abs(measured[side]![c]! - v), `${template}/${key} side ${side}`).toBeLessThanOrEqual(crowned ? 8 : 3)),
        );
        read += 1;
      }
    }
    expect(read).toBeGreaterThan(80);
  }, 120_000);
});

describe("the crowned master's cut (the frame-split machinery's horizontal seam)", () => {
  const legendary = { cardType: "creature", supertype: "Legendary" };
  const style = { template: "m15borderless", crown: true, nicknamePlate: true } as const;

  it("a crowned card drawing the plate: its crowned master above the plate's top, its plain master below", () => {
    const layout = getFrameProfile("m15borderless");
    expect(nicknameCrownSplitFor(layout, ["red"], legendary, style, "Eivor")).toEqual({
      leftKey: "r-legendary",
      rightKey: "r",
      atPct: NICKNAME_CROWN_CUT_PCT,
      axis: "y",
    });
    // A pair's crowned twin, and the hybrid dress's.
    expect(nicknameCrownSplitFor(layout, ["red", "green"], { ...legendary, cost: "{R}{G}" }, { ...style, twoColor: true }, "Godzilla")?.leftKey).toBe("rg-legendary");
    expect(nicknameCrownSplitFor(layout, ["red", "green"], { ...legendary, cost: "{R/G}" }, { ...style, twoColor: true }, "Godzilla")).toMatchObject({
      leftKey: "rg-h-legendary",
      rightKey: "rg-h",
    });
    // The bake preloads both masters.
    expect(frameColorKeysFor(layout, ["red"], legendary, style, null, "Eivor")).toEqual(["r-legendary", "r"]);
    expect(cardFrameSplit(layout, ["red"], legendary, style, null, "Eivor")?.axis).toBe("y");
  });

  it("no cut anywhere else: no crown, no nickname, the switch off, a bordered frame", () => {
    const layout = getFrameProfile("m15borderless");
    expect(nicknameCrownSplitFor(layout, ["red"], { cardType: "creature", supertype: null }, style, "Hadoken")).toBeNull();
    expect(nicknameCrownSplitFor(layout, ["red"], legendary, style, null)).toBeNull();
    expect(nicknameCrownSplitFor(layout, ["red"], legendary, { ...style, nicknamePlate: undefined }, "Eivor")).toBeNull();
    expect(nicknameCrownSplitFor(layout, ["red"], legendary, { ...style, crown: false }, "Eivor")).toBeNull();
    expect(nicknameCrownSplitFor(getFrameProfile("m15"), ["red"], legendary, style, "Eivor")).toBeNull();
    // …and the split every other card draws is what it was.
    expect(frameColorKeysFor(layout, ["red"], legendary, { crown: true }, null, "Eivor")).toEqual(["r-legendary"]);
  });
});
