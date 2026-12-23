import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BORDERLESS_NICKNAME_CROWN_RIM,
  BORDERLESS_NICKNAME_RIM,
  FLOATING_NICKNAME_PILL,
  FLOATING_NICKNAME_PLATE_BOX,
  FLOATING_NICKNAME_PLATE_RECT,
  NICKNAME_CROWN_CUT_PCT,
  NICKNAME_CROWN_CUT_PX,
  NICKNAME_CROWN_FOOT_WINDOWS,
  NICKNAME_CROWN_FOOT_WINDOWS_PX,
  NICKNAME_LINE_BOX,
  NICKNAME_LINE_RECT,
  NICKNAME_PLATE_RECT,
  WALKER_NICKNAME_PILL,
  floatingNicknameBoxesOf,
  floatingNicknameDrawn,
  floatingNicknamePillOf,
  floatingNicknamePlateArt,
  floatingNicknameRimOf,
  frameDrawsNickname,
  frameAlwaysDrawsNickname,
  nicknamePageLine,
  nicknamePlateArt,
  plateCurveXAt,
  resolveNickname,
} from "@/lib/cards/nickname";
import { selfNameOf } from "@/lib/cards/self-name";
import { cardFrameSplit, frameColorKeysFor, nicknameCrownSplitFor } from "@/components/cards/frame-layer";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { frameObjectKey } from "@/lib/frames/frame-url";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 6.3a — the BORDERLESS nickname plate (lib/cards/nickname.ts). The
// same plate as 6.3's, hung from the floating title pill, in the pill's
// colours, OPT-IN per card (`frame_style.nicknamePlate === true`): a card
// without the switch draws exactly what it drew before. TODO 6.3c brought it
// to the borderless walkers (their pill higher: the plate rises with it) and
// the borderless double-faced FRONTS (6.3a's pill, to the px); TODO 6.3b to
// their BACKS, for the back face's own nickname (the same pill: the masters
// differ only round the well / the housing glyph).
// ---------------------------------------------------------------------------

/** The frames that declare the borderless plate. A new one is a decision. */
const SPELLS = ["m15borderless", "m15borderlessartifact", "m15borderlessland"] as const;
const WALKERS = ["m15borderlesspw", "m15borderlesspwtall"] as const;
const DFC_FRONTS = ["m15borderlessdfcfront", "m15borderlessmdfcfront"] as const;
const DFC_BACKS = ["m15borderlessdfcback", "m15borderlessmdfcback"] as const;
const FLOATING = [...SPELLS, ...WALKERS, ...DFC_FRONTS, ...DFC_BACKS] as const;
const ON = { nicknamePlate: true } as const;

describe("which frames offer the borderless plate", () => {
  it("is the three borderless entries, the two walkers and the two double-faced fronts and backs, and they draw it only with the switch on", () => {
    const floating = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).nickname?.floating).sort();
    expect(floating).toEqual([...FLOATING].sort());
    for (const template of FLOATING) {
      const layout = getFrameProfile(template);
      expect(frameAlwaysDrawsNickname(layout), template).toBe(false);
      expect(frameDrawsNickname(layout), template).toBe(false);
      expect(frameDrawsNickname(layout, { nicknamePlate: false }), template).toBe(false);
      expect(frameDrawsNickname(layout, ON), template).toBe(true);
      // …and the anatomy reads it as a switch the frame draws.
      expect(frameAnatomyOf(template).nicknamePlate, template).toBe(true);
    }
    // The bordered frames' plate (6.3) needs no switch; the textless and
    // station dresses offer none.
    expect(frameDrawsNickname(getFrameProfile("m15"))).toBe(true);
    // …which is what an import's short-form `~` reads (S1): only a plate no
    // switch can take away.
    expect(frameAlwaysDrawsNickname(getFrameProfile("m15"))).toBe(true);
    expect(frameAlwaysDrawsNickname(getFrameProfile("m15land"))).toBe(true);
    expect(frameAlwaysDrawsNickname(getFrameProfile("modern"))).toBe(false);
    for (const template of ["m15borderlesstextless", "m15borderlessstation"] as const) {
      expect(getFrameProfile(template).nickname, template).toBeUndefined();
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
    expect(drawn?.plate!.rect).toEqual(FLOATING_NICKNAME_PLATE_RECT);
    expect(drawn?.plate!.href).toBe(floatingNicknamePlateArt("r", getFrameProfile("m15borderless").nickname!));
    // …never 6.3's plate art.
    expect(drawn?.plate!.href).not.toBe(nicknamePlateArt("r"));
    // 6.3's bordered plate is untouched by the switch.
    expect(resolveNickname(getFrameProfile("m15"), "Hadoken", "Lightning Bolt", "r")?.plate!.rect).toEqual(NICKNAME_PLATE_RECT);
  });
});

describe("the walkers' pill and the double-faced fronts' (TODO 6.3c)", () => {
  it("a walker's plate rises 26 px with its pill and its name line 24 (owner 2026-12-19: clear of the pill's keyline); a front's are 6.3a's, the same objects", () => {
    expect(WALKER_NICKNAME_PILL.rise % 2).toBe(0);
    expect(WALKER_NICKNAME_PILL.lineRise! % 2).toBe(0);
    expect([WALKER_NICKNAME_PILL.rise, WALKER_NICKNAME_PILL.lineRise]).toEqual([26, 24]);
    expect(FLOATING_NICKNAME_PILL.lineRise).toBeUndefined();
    for (const template of WALKERS) {
      const slot = getFrameProfile(template).nickname!;
      expect(floatingNicknamePillOf(slot)).toBe(WALKER_NICKNAME_PILL);
      expect(floatingNicknameBoxesOf(slot)).toEqual({
        plate: { ...FLOATING_NICKNAME_PLATE_BOX, y: 190 },
        line: { ...NICKNAME_LINE_BOX, y: 214 },
      });
      const drawn = resolveNickname(getFrameProfile(template), "MEIKO, Explosive Entertainer", "Chandra, Flamecaller", "r", ON)!;
      expect(drawn.plate!.rect).toEqual({ ...FLOATING_NICKNAME_PLATE_RECT, topPct: (190 / 2100) * 100 });
      expect(drawn.line.rect).toEqual({ ...NICKNAME_LINE_RECT, topPct: (214 / 2100) * 100 });
      expect(drawn.crownFeet).toEqual([]);
    }
    for (const template of [...SPELLS, ...DFC_FRONTS]) {
      const slot = getFrameProfile(template).nickname!;
      expect(floatingNicknamePillOf(slot), template).toBe(FLOATING_NICKNAME_PILL);
      const drawn = resolveNickname(getFrameProfile(template), "NOT A WOLF", "Tovolar, Dire Overlord", "r", ON)!;
      expect(drawn.plate!.rect, template).toBe(FLOATING_NICKNAME_PLATE_RECT);
      expect(drawn.line.rect, template).toBe(NICKNAME_LINE_RECT);
    }
  });

  it("a walker's clips sit on its pill's rows (rim from 196, keyline from 208, wash from 212 — 6.3a's drawing rows + 26)", () => {
    const svg = decodeURIComponent(floatingNicknamePlateArt("g", getFrameProfile("m15borderlesspw").nickname!));
    expect(svg).toContain('<clipPath id="pinline"><rect x="80" y="222"');
    expect(svg).toContain('<clipPath id="keyline"><rect x="80" y="234"');
    expect(svg).toContain('<clipPath id="wash"><rect x="80" y="238"');
    expect(svg).toContain('stroke="rgb(0,123,67)"');
    // The colourless walker reads the artifact's silver (keyMap c → a).
    const slot = getFrameProfile("m15borderlesspw").nickname!;
    expect(floatingNicknamePlateArt("c", slot)).toBe(floatingNicknamePlateArt("a", slot));
    expect(decodeURIComponent(floatingNicknamePlateArt("c", slot))).toContain('stroke="rgb(197,203,217)"');
  });

  it("a front's art is the spells' byte for byte (its pill's rows, palette and ramp are m15borderless's)", () => {
    for (const template of DFC_FRONTS) {
      const slot = getFrameProfile(template).nickname!;
      for (const key of ["r", "wu", "r-legendary", "wu-legendary", "gw-h"]) {
        expect(floatingNicknamePlateArt(key, slot), `${template}/${key}`).toBe(floatingNicknamePlateArt(key, getFrameProfile("m15borderless").nickname!));
      }
      expect(floatingNicknamePlateArt("c", slot)).toBe(floatingNicknamePlateArt("a", {}));
    }
  });

  it("the plate stays above every box the walkers' rows and the fronts' rules lay out in", () => {
    for (const template of [...WALKERS, ...DFC_FRONTS]) {
      const layout = getFrameProfile(template);
      const drawn = resolveNickname(layout, "Nickname", "Name", "r", ON)!;
      const bottom = drawn.plate!.rect.topPct + drawn.plate!.rect.heightPct;
      expect(bottom, template).toBeLessThan(layout.rules.rect.topPct);
      expect(bottom, template).toBeLessThan(layout.type.rect.topPct);
      expect(bottom, template).toBeLessThan(layout.artSlot.topPct + layout.artSlot.heightPct);
    }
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

  it("a crowned master: the crown's tone and the cut's keyline — never a foot of ours (the master's own feet are windows)", () => {
    const svg = decoded(floatingNicknamePlateArt("r-legendary", {}));
    expect(svg).toContain(`stroke="rgb(${BORDERLESS_NICKNAME_CROWN_RIM.r.join(",")})"`);
    expect(svg).toContain('clip-path="url(#inside)"');
    // Nothing filled in the crown's colour: the feet are the master's.
    expect(svg).not.toContain(`fill="rgb(${BORDERLESS_NICKNAME_CROWN_RIM.r.join(",")})"`);
    expect(resolveNickname(getFrameProfile("m15borderless"), "Eivor", "Najeela", "r-legendary", ON)?.crownFeet).toEqual(NICKNAME_CROWN_FOOT_WINDOWS);
    expect(resolveNickname(getFrameProfile("m15borderless"), "Hadoken", "Lightning Bolt", "r", ON)?.crownFeet).toEqual([]);
  });

  it("the feet's windows: whole HD px tiling rows 236–259 once, mirrored, each step's edge under the rim's stroke on every row of it", () => {
    const half = NICKNAME_CROWN_FOOT_WINDOWS_PX.length / 2;
    expect(half).toBe(7);
    for (const box of NICKNAME_CROWN_FOOT_WINDOWS_PX) for (const v of Object.values(box)) expect(Number.isInteger(v)).toBe(true);
    // One side tiles its rows once: no row twice (a doubled anti-aliased
    // outline darkens), none left out.
    let next = NICKNAME_CROWN_CUT_PX;
    for (const box of NICKNAME_CROWN_FOOT_WINDOWS_PX.slice(0, half)) {
      expect(box.y).toBe(next);
      next = box.y + box.h;
    }
    // The seam row starts inside the crown's outline (it is drawn once
    // already, by the split's top half).
    expect(NICKNAME_CROWN_FOOT_WINDOWS_PX[0]).toMatchObject({ x: 90, y: NICKNAME_CROWN_CUT_PX, h: 1 });
    NICKNAME_CROWN_FOOT_WINDOWS_PX.slice(0, half).forEach((box, i) => {
      const mirror = NICKNAME_CROWN_FOOT_WINDOWS_PX[half + i]!;
      expect(mirror.x + mirror.w).toBe(1500 - box.x);
      expect(mirror.y).toBe(box.y);
      const edge = box.x + box.w;
      for (let y = box.y; y < box.y + box.h; y += 1) {
        // Under the 16 px black stroke (±8 of the centre line): never short
        // of its outer edge, never past its inner one.
        expect(edge, `row ${y}`).toBeGreaterThanOrEqual(plateCurveXAt(y + 1) - 8);
        expect(edge, `row ${y}`).toBeLessThanOrEqual(plateCurveXAt(y) + 8);
      }
    });
    expect(next).toBeGreaterThanOrEqual(258);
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
  // x 280–320 / 1180–1220 (a walker's 198–205, its pill higher — 6.3c); a
  // crowned twin's band at x 150–330 / 1170–1350 (the modal back's from 248).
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
        const rimTop = floatingNicknamePillOf(getFrameProfile(template as FrameTemplate).nickname!) === WALKER_NICKNAME_PILL ? 198 : 224;
        const mean = (x0: number, x1: number) => {
          const sum = [0, 0, 0];
          let n = 0;
          for (let y = rimTop; y <= rimTop + 6; y += 1) {
            for (let x = x0; x <= x1; x += 1) {
              const i = (y * info.width + x) * 3;
              for (let c = 0; c < 3; c += 1) sum[c] += data[i + c]!;
              n += 1;
            }
          }
          return sum.map((v) => v / n);
        };
        const [left, right] = floatingNicknameRimOf(key, keyMap);
        // (The modal BACK's crowned SILVER masters — `a` and `c` — hold the
        // housing ring's flat fill at x 99–244 on these rows, where every
        // other crowned master holds the textured crown band (TODO 6.3b's
        // check): those two keys alone are read past it. The plate's rim is
        // the same there; every other key keeps the wider window.)
        const silverHousing = template === "m15borderlessmdfcback" && (key === "a-legendary" || key === "c-legendary");
        const crownLeft = silverHousing ? 248 : 150;
        const measured = crowned ? [mean(crownLeft, 330), mean(1170, 1350)] : [mean(280, 320), mean(1180, 1220)];
        [left, right].forEach((want, side) =>
          want.forEach((v, c) => expect(Math.abs(measured[side]![c]! - v), `${template}/${key} side ${side}`).toBeLessThanOrEqual(crowned ? 8 : 3)),
        );
        read += 1;
      }
    }
    expect(read).toBeGreaterThan(150);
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

type ManifestEntry = { hash: string; sha256: string };
const MANIFEST = (manifestJson as { files: Record<string, ManifestEntry> }).files;

/** A published object's local copy at the manifest's sha256, or null. A
 *  frames cache names it by its MANIFEST key (`m15borderless/b-legendary.png`:
 *  .frames-cache, an importer build) or by the bucket's content-addressed
 *  OBJECT key (`m15borderless/b-legendary.73094e5458ba.png`, frameObjectKey:
 *  the visual suite's tmp/visual/frames) — either is read. */
function localCopy(dirs: readonly string[], rel: string): Buffer | null {
  const entry = MANIFEST[rel];
  if (!entry) return null;
  for (const dir of dirs) {
    for (const name of [rel, frameObjectKey(rel, entry.hash)]) {
      const file = path.join(dir, name);
      if (!existsSync(file)) continue;
      const bytes = readFileSync(file);
      if (createHash("sha256").update(bytes).digest("hex") === entry.sha256) return bytes;
    }
  }
  return null;
}

// The crown's feet, on every crowned borderless master — each one and its
// plain twin found by manifest key in the frames caches (FRAMES_BUILD_DIR,
// else tmp/visual/frames): the crowned master above the cut, the plain
// master below, the crowned master through the feet's windows and the plate
// — outside the plate (its path, ± the stroke's 9 px) exactly the crowned
// master. No seam at row 236, no foot of ours. On the double-faced fronts
// (TODO 6.3c) the crowned twins keep the icon well's anti-aliased tail on
// the cut row (x 138–148, the plain master's own pixels, the skirt see-
// through under them): drawn twice there — once per half — it comes out a
// touch darker, never lighter; those few pixels are the one exception.
describe("the crown's feet beside the plate", () => {
  const caches = [process.env.FRAMES_BUILD_DIR, path.join(process.cwd(), "tmp/visual/frames")]
    .filter((dir): dir is string => !!dir && existsSync(dir))
    .map((dir) => path.resolve(dir));
  const TEMPLATES = ["m15borderless", "m15borderlessartifact", ...DFC_FRONTS] as const;
  const masters = TEMPLATES.flatMap((template) =>
    Object.keys(MANIFEST)
      .filter((rel) => rel.startsWith(`${template}/`) && /^[^/]+-legendary\.png$/.test(rel.slice(template.length + 1)))
      .sort()
      .map((rel) => {
        const plainRel = rel.replace(/-legendary\.png$/, ".png");
        return { template, rel, plainRel, crowned: localCopy(caches, rel), plain: localCopy(caches, plainRel) };
      }),
  );
  it.skipIf(!masters.some((m) => m.crowned))("a plated crowned card is its crowned master everywhere but the plate (every crowned master)", async () => {
    const PLATE_PATH = "M148 227 C177 251 192 240 212 297.5 L1288 297.5 C1308 240 1323 251 1352 227";
    const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100"><path d="${PLATE_PATH} Z" fill="white" stroke="white" stroke-width="18" stroke-linejoin="round"/></svg>`;
    const mask = (await sharp(Buffer.from(maskSvg)).greyscale().raw().toBuffer()) as Buffer;
    const grey = { r: 120, g: 140, b: 160, alpha: 1 };
    const flatten = (layers: sharp.OverlayOptions[]) => sharp({ create: { width: 1500, height: 2100, channels: 4, background: grey } }).composite(layers).raw().toBuffer();
    // A cache holding some of them holds them all: name what it lacks.
    expect(masters.flatMap((m) => [...(m.crowned ? [] : [m.rel]), ...(m.plain ? [] : [m.plainRel])]), "no local copy at the manifest's sha256").toEqual([]);
    let read = 0;
    for (const { template, rel, crowned, plain } of masters) {
      if (!crowned || !plain) continue;
      const slot = getFrameProfile(template).nickname!;
      const key = path.posix.basename(rel, ".png");
      // The split's top half runs a px past its seam (FRAME_SPLIT_OVERLAP_PX),
      // the plain half over it from the seam: what both renderers draw.
      const top = await sharp(crowned).extract({ left: 0, top: 0, width: 1500, height: NICKNAME_CROWN_CUT_PX + 1 }).png().toBuffer();
      const bottom = await sharp(plain).extract({ left: 0, top: NICKNAME_CROWN_CUT_PX, width: 1500, height: 2100 - NICKNAME_CROWN_CUT_PX }).png().toBuffer();
      const feet = await Promise.all(
        NICKNAME_CROWN_FOOT_WINDOWS_PX.map(async (w) => ({ input: await sharp(crowned).extract({ left: w.x, top: w.y, width: w.w, height: w.h }).png().toBuffer(), left: w.x, top: w.y })),
      );
      const plate = await sharp(Buffer.from(decodeURIComponent(floatingNicknamePlateArt(key, slot).split(",")[1]!))).png().toBuffer();
      const drawn = await flatten([{ input: top, left: 0, top: 0 }, { input: bottom, left: 0, top: NICKNAME_CROWN_CUT_PX }, ...feet, { input: plate, left: FLOATING_NICKNAME_PLATE_BOX.x, top: FLOATING_NICKNAME_PLATE_BOX.y }]);
      const master = await flatten([{ input: crowned, left: 0, top: 0 }]);
      let differ = 0;
      let tail = 0;
      const wellTail = (DFC_FRONTS as readonly string[]).includes(template);
      for (let y = 150; y < 340; y += 1) {
        for (let x = 0; x < 1500; x += 1) {
          if (mask[y * 1500 + x]! > 0) continue;
          const i = (y * 1500 + x) * 4;
          if (Math.max(Math.abs(drawn[i]! - master[i]!), Math.abs(drawn[i + 1]! - master[i + 1]!), Math.abs(drawn[i + 2]! - master[i + 2]!)) <= 2) continue;
          const darker = drawn[i]! <= master[i]! && drawn[i + 1]! <= master[i + 1]! && drawn[i + 2]! <= master[i + 2]!;
          if (wellTail && y === NICKNAME_CROWN_CUT_PX && x >= 134 && x <= 148 && darker) tail += 1;
          else differ += 1;
        }
      }
      expect(differ, `${template}/${key}`).toBe(0);
      expect(tail, `${template}/${key}: the well's tail`).toBeLessThanOrEqual(9);
      read += 1;
    }
    // 44 crowned spell and artifact masters (6.3a) + 18 on each front (6.3c).
    expect(read).toBe(80);
  }, 300_000);
});
