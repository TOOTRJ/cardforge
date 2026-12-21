import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenance from "@/lib/cards/frame-sources.json";
import { LOYALTY_BADGE_ART, LOYALTY_BADGE_PRINT, layoutProfileLoyaltyRows, loyaltyBadgesDrawing } from "@/lib/cards/loyalty-rows";
import { getFrameProfile, loyaltyBadgeAssetFor } from "@/lib/cards/template-layout";
import { WALKER_ROW_TWINS } from "@/lib/cards/walker-row-twins";
import {
  TREATMENT_KIND_BODIES,
  planKindChange,
  templateRefusesKind,
  treatmentFrameForKindChange,
  walkerRowsFrameFor,
} from "@/lib/creator/card-kinds";
import {
  ART_SEED,
  BADGES,
  BADGE_NUMERAL_DY_PX,
  H,
  KEYS,
  M15_BADGE_GEOMETRY,
  SHIELD,
  STYLE,
  TALL_MOVE_MSE_PX,
  TEMPLATES,
  UNDERLAY_ALPHA,
  W,
  badgeArtTarget,
  faceFit,
  placeInto,
  shieldTarget,
} from "../../../scripts/lib/ghostfire-walker.mjs";

// ---------------------------------------------------------------------------
// TODO 4.5b b3 — the Tarkir: Dragonstorm GHOSTFIRE walker bodies
// (`tarkirghostfirepw`, `tarkirghostfirepwtall`): MSE's
// magic-m15-showcase-tarkir-ghostfire-walker style built as the base
// ghostfire is (scripts/build-ghostfire-walker-frames.mjs), its own shield
// and badges through the badge-set mechanism, the badges' digits where print
// sets them (loyaltyRows.badgeNumeralDyPx). The pure helpers and the profile
// are held here; where the published masters are on disk at the manifest's
// sha256 (FRAMES_BUILD_DIR — the unit job's .frames-cache — or .frames-build)
// they are held to the recipe's shapes.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}

const PW = "tarkirghostfirepw" as const;
const TALL = "tarkirghostfirepwtall" as const;

describe("the ghostfire walker's recipe numbers", () => {
  it("is MSE's walker style on the 1500 × 2100 card, one drawing under every key, the boxes at the style's 60 %", () => {
    expect([W, H]).toEqual([1500, 2100]);
    expect(STYLE).toBe("magic-m15-showcase-tarkir-ghostfire-walker.mse-style");
    expect([...KEYS]).toEqual(["w", "u", "b", "r", "g", "c", "m"]);
    expect(UNDERLAY_ALPHA).toBe(0.6);
    expect([...ART_SEED]).toEqual([0.5, 0.28]);
    expect(Object.keys(TEMPLATES)).toEqual([PW, TALL]);
    expect(TEMPLATES[PW].card).toBe("card.png");
    expect(TEMPLATES[TALL].card).toBe("card_tall.png");
    expect([...TEMPLATES[TALL].underlays]).toEqual(["namebox.png", "typebox_tall.png", "textbox_tall.png"]);
    // MSE's move (37 of 1039 px) is 74.8 HD px; print's type line sits 73
    // px higher on the tall walker (TDM #399 / #401 against #400 / #403).
    expect((TALL_MOVE_MSE_PX * H) / 1039).toBeCloseTo(74.8, 1);
  });

  it("holds the M15 badge geometry it draws onto to lib/cards/loyalty-rows.ts", () => {
    expect(M15_BADGE_GEOMETRY.art.width).toBe(LOYALTY_BADGE_ART.width);
    expect(M15_BADGE_GEOMETRY.art.height).toBe(LOYALTY_BADGE_ART.height);
    for (const shape of ["up", "down", "zero"] as const) {
      expect(M15_BADGE_GEOMETRY.art.face[shape], shape).toEqual(LOYALTY_BADGE_ART.shapes[shape].face);
      expect(M15_BADGE_GEOMETRY.print.shapes[shape].faceHeightPx, shape).toBe(LOYALTY_BADGE_PRINT.shapes[shape].faceHeightPx);
      expect(M15_BADGE_GEOMETRY.print.shapes[shape].faceDyPx, shape).toBe(LOYALTY_BADGE_PRINT.shapes[shape].faceDyPx);
    }
    expect(M15_BADGE_GEOMETRY.print.faceLeftPx).toBe(LOYALTY_BADGE_PRINT.faceLeftPx);
    expect(M15_BADGE_GEOMETRY.print.faceWidthPx).toBe(LOYALTY_BADGE_PRINT.faceWidthPx);
  });

  it("fits a face onto its target: the scale apart on each axis, the offset so the face's edges land", () => {
    const fit = faceFit({ left: 10, top: 20, right: 30, bottom: 30 }, { left: 100, top: 50, right: 140, bottom: 80 });
    expect(fit).toEqual({ scaleX: 2, scaleY: 3, left: 80, top: -10 });
  });

  it("puts the shield's face on print's (1227–1401 × 1866–1970) inside m15pw's plate box", () => {
    expect(SHIELD.plate).toEqual({ left: 1194, top: 1841, width: 240, height: 154 });
    // The plate box is ccWalkerShield's plateRect (87.667 / 79.6, 16 × 7.333 %).
    const plate = getFrameProfile(PW).loyalty?.plateRect;
    expect(plate).toBeDefined();
    expect(Math.round((plate!.leftPct / 100) * W)).toBe(1194);
    expect(Math.round((plate!.topPct / 100) * H)).toBe(1841);
    expect(Math.round((plate!.widthPct / 100) * W)).toBe(240);
    expect(Math.round((plate!.heightPct / 100) * H)).toBe(154);
    expect(shieldTarget()).toEqual({ left: 33, top: 25, right: 208, bottom: 130 });
  });

  it("places each ghostfire badge's face in the M15 art so the renderers' M15 mapping lands it on print's", () => {
    for (const shape of ["up", "down", "zero"] as const) {
      const target = badgeArtTarget(shape);
      const art = M15_BADGE_GEOMETRY.art.face[shape];
      const m15 = M15_BADGE_GEOMETRY.print;
      const s = m15.shapes[shape];
      const sx = m15.faceWidthPx / (art.right - art.left);
      const sy = s.faceHeightPx / (art.bottom - art.top);
      // Back through the renderer's mapping: x from the card's edge, y from
      // the row's centre.
      const toCardX = (x: number) => m15.faceLeftPx + (x - art.left) * sx;
      const toRowY = (y: number) => s.faceDyPx - s.faceHeightPx / 2 + (y - art.top) * sy;
      const p = BADGES[shape].print;
      expect(toCardX(target.left), shape).toBeCloseTo(p.left, 6);
      expect(toCardX(target.right), shape).toBeCloseTo(p.right, 6);
      expect(toRowY(target.top), shape).toBeCloseTo(p.dy - p.height / 2, 6);
      expect(toRowY(target.bottom), shape).toBeCloseTo(p.dy + p.height / 2, 6);
      // Inside the art's canvas.
      expect(target.left, shape).toBeGreaterThan(0);
      expect(target.top, shape).toBeGreaterThan(0);
      expect(target.right, shape).toBeLessThan(M15_BADGE_GEOMETRY.art.width);
      expect(target.bottom, shape).toBeLessThan(M15_BADGE_GEOMETRY.art.height);
    }
    // Print's faces: x 97–212 on every shape (narrower than M15's 89–217),
    // 70 / 70 / 65 px tall, centred 4 / 3 / 1.5 px above the colon.
    expect(Object.values(BADGES).map((b) => [b.name, b.print.left, b.print.right, b.print.height, b.print.dy])).toEqual([
      ["loyaltyup", 97, 213, 70, -4],
      ["loyaltydown", 97, 213, 70, -3],
      ["loyaltynaught", 97, 213, 65, -1.5],
    ]);
  });

  it("places a piece into its canvas, and refuses one that falls outside it", () => {
    const src = Buffer.from([1, 2, 3, 255, 0, 0, 0, 0]);
    const out = placeInto(src, 2, 1, 1, 1, 3, 2);
    expect([...out.subarray((1 * 3 + 1) * 4, (1 * 3 + 1) * 4 + 4)]).toEqual([1, 2, 3, 255]);
    expect([...out].filter((v) => v !== 0)).toEqual([1, 2, 3, 255]);
    // A clear pixel may fall outside; an inked one may not.
    expect(() => placeInto(src, 2, 1, 2, 1, 3, 2)).not.toThrow();
    expect(() => placeInto(src, 2, 1, 3, 1, 3, 2)).toThrow(/outside/);
  });
});

describe("the ghostfire walker's profiles", () => {
  it("names its own shield, badges and numeral rows; no stripes and no backdrop (the style's alpha is 0)", () => {
    for (const t of [PW, TALL]) {
      const p = getFrameProfile(t);
      expect(p.loyalty?.plateAssetPathTemplate, t).toBe("/frames/tarkirghostfirepw/loyalty/{color}.png");
      expect(p.loyaltyRows?.badgeSet, t).toEqual({
        up: "/frames/tarkirghostfirepw/loyaltyup.png",
        down: "/frames/tarkirghostfirepw/loyaltydown.png",
        zero: "/frames/tarkirghostfirepw/loyaltynaught.png",
      });
      expect(p.loyaltyRows?.badgeNumeralDyPx, t).toEqual({ ...BADGE_NUMERAL_DY_PX });
      expect(loyaltyBadgeAssetFor("+2", p.loyaltyRows?.badgeSet), t).toBe("/frames/tarkirghostfirepw/loyaltyup.png");
      expect(p.loyaltyRows?.stripeAHex, t).toBe("rgba(0,0,0,0)");
      expect(p.loyaltyRows?.stripeBHex, t).toBe("rgba(0,0,0,0)");
      expect(p.rules.backdropHex, t).toBeUndefined();
      expect(p.loyaltyRows?.badgeTextHex, t).toBe("#ffffff");
      expect(p.loyalty?.colorHex, t).toBe("#ffffff");
      // The ghostfire's own art window, name and type ink.
      expect(p.artSlot, t).toEqual(getFrameProfile("tarkirghostfire").artSlot);
      expect(p.title, t).toEqual(getFrameProfile("tarkirghostfire").title);
      expect(p.type.colorHex, t).toBe("#ffffff");
      // No pt slot: a walker draws no P/T.
      expect(p.pt, t).toBeUndefined();
    }
  });

  it("raises the tall body's type bar and box top by print's 73 px; the regular body keeps the ghostfire's bar", () => {
    const base = getFrameProfile("tarkirghostfire");
    const pw = getFrameProfile(PW);
    const tall = getFrameProfile(TALL);
    expect(pw.type.rect).toEqual(base.type.rect);
    expect(((pw.type.rect.topPct - tall.type.rect.topPct) / 100) * H).toBeCloseTo(73, 6);
    expect(((pw.rules.rect.topPct - tall.rules.rect.topPct) / 100) * H).toBeCloseTo(73, 6);
    // The box's bottom stays.
    expect(tall.rules.rect.topPct + tall.rules.rect.heightPct).toBeCloseTo(pw.rules.rect.topPct + pw.rules.rect.heightPct, 9);
  });

  it("sets the badges' digits ~3 px above the colon on every shape, as print does; every other walker as before", () => {
    const abilities = [
      { cost: "+2", text: "Draw a card." },
      { cost: "0", text: "Scry 2." },
      { cost: "-11", text: "Exile target permanent." },
    ];
    const tall = getFrameProfile(TALL);
    const rows = layoutProfileLoyaltyRows(tall, abilities, 5 / 7);
    const ghost = loyaltyBadgesDrawing(rows, abilities, "hd", tall.loyaltyRows?.badgeNumeralDyPx);
    const m15 = loyaltyBadgesDrawing(rows, abilities, "hd");
    expect(ghost).toHaveLength(3);
    ghost.forEach((b, i) => {
      const m = m15[i];
      const shape = b.shape;
      // The same art, rim, colon and numeral size; the numeral moved by
      // print's row less M15's (faceDyPx + numeralDyPx): +8 on a "+", −2 on
      // a "0", −8 on a "−" (within the whole-px rounding).
      expect(b.art, shape).toEqual(m.art);
      expect(b.rim, shape).toEqual(m.rim);
      expect(b.colon, shape).toEqual(m.colon);
      expect(b.numeral.fontPx, shape).toBe(m.numeral.fontPx);
      expect([b.numeral.left, b.numeral.width], shape).toEqual([m.numeral.left, m.numeral.width]);
      const m15Dy = LOYALTY_BADGE_PRINT.shapes[shape].faceDyPx + LOYALTY_BADGE_PRINT.numeralDyPx;
      expect(Math.abs(b.numeral.top - m.numeral.top - (BADGE_NUMERAL_DY_PX[shape] - m15Dy)), shape).toBeLessThanOrEqual(1);
    });
    expect(ghost.map((b) => b.shape)).toEqual(["up", "zero", "down"]);
    // M15's own rows: −11 / −1 / +5 below the centre (up, zero, down).
    expect(["up", "zero", "down"].map((s) => LOYALTY_BADGE_PRINT.shapes[s as "up"].faceDyPx + LOYALTY_BADGE_PRINT.numeralDyPx)).toEqual([-11, -1, 5]);
  });
});

describe("the ghostfire walker's row twins and kind", () => {
  it("is the planeswalker kind's alone; its two heights are row twins", () => {
    expect(WALKER_ROW_TWINS[PW]).toBe(TALL);
    expect(walkerRowsFrameFor("planeswalker", PW, 4)).toBe(TALL);
    expect(walkerRowsFrameFor("planeswalker", TALL, 3)).toBe(PW);
    for (const t of [PW, TALL]) {
      expect(templateRefusesKind(t, "planeswalker"), t).toBe(false);
      for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact", "land", "token", "battle", "saga"] as const) {
        expect(templateRefusesKind(t, kind), `${t} ${kind}`).toBe(true);
      }
    }
    // The base still refuses a walker (the kind gate's rule 1: a body of its
    // own, never the anatomy added to the base).
    expect(templateRefusesKind("tarkirghostfire", "planeswalker")).toBe(true);
  });

  it("keeps the treatment on a kind change: the ghostfire ↔ its walker, either height", () => {
    expect(TREATMENT_KIND_BODIES).toEqual({ tarkirghostfire: { planeswalker: PW } });
    expect(treatmentFrameForKindChange("tarkirghostfire", "planeswalker")).toBe(PW);
    expect(treatmentFrameForKindChange(PW, "creature")).toBe("tarkirghostfire");
    expect(treatmentFrameForKindChange(TALL, "instant")).toBe("tarkirghostfire");
    // Between two kinds the base dresses: planned as before.
    expect(treatmentFrameForKindChange("tarkirghostfire", "instant")).toBeNull();
    // A kind the treatment has nothing for: planned as before.
    expect(treatmentFrameForKindChange(PW, "battle")).toBeNull();
    // A land or a token from the walker: planned as from the base itself
    // (the M15 question) — never the full ghostfire frame on a kind no
    // print wears it on (#934's check, F2).
    expect(treatmentFrameForKindChange(PW, "land")).toBeNull();
    expect(treatmentFrameForKindChange(TALL, "token")).toBeNull();
    for (const kind of ["creature", "instant", "sorcery", "artifact", "enchantment"] as const) {
      expect(treatmentFrameForKindChange(PW, kind), kind).toBe("tarkirghostfire");
    }
    // Any other frame: nothing.
    expect(treatmentFrameForKindChange("m15", "planeswalker")).toBeNull();
    expect(treatmentFrameForKindChange("m15pw", "creature")).toBeNull();

    expect(planKindChange("planeswalker", { cardType: "creature", template: "tarkirghostfire" })).toEqual({
      action: "apply",
      patch: { card_type: "planeswalker", template: PW },
      treatment: true,
    });
    expect(planKindChange("creature", { cardType: "planeswalker", template: TALL })).toEqual({
      action: "apply",
      patch: { card_type: "creature", template: "tarkirghostfire" },
      treatment: true,
    });
    // Without the treatment (the creator's second ask where its frame isn't
    // published in the colour, #934's check F1): main's plan, the M15
    // question.
    const kept = planKindChange("planeswalker", { cardType: "creature", template: "tarkirghostfire" }, { keepTreatment: false });
    expect(kept.action).toBe("confirm");
    expect(kept.patch.template).toBe("m15pw");
    expect(planKindChange("land", { cardType: "planeswalker", template: PW }).action).toBe("confirm");
    // The base's other kind changes ask, as on main (showcase → M15).
    expect(planKindChange("instant", { cardType: "creature", template: "tarkirghostfire" }).action).toBe("confirm");
    // A walker made a battle from the ghostfire walker: main's era rule.
    expect(planKindChange("battle", { cardType: "planeswalker", template: PW }).patch.template).toBe("battle");
  });
});

describe("the ghostfire walker's provenance", () => {
  it("names MSE's style files and the build script", () => {
    const record = provenance as unknown as Record<string, { source: string; converter: string; style: string; sourceFiles: string[]; colors: Record<string, string[]> }>;
    for (const t of [PW, TALL]) {
      expect(record[t]?.source, t).toBe("pipglyph");
      expect(record[t]?.converter, t).toBe("scripts/build-ghostfire-walker-frames.mjs");
      expect(record[t]?.style, t).toBe(STYLE);
      for (const key of KEYS) {
        const files = [TEMPLATES[t].card, ...TEMPLATES[t].underlays];
        expect(record[t]?.colors[key], `${t}/${key}`).toEqual(files.map((f) => expect.stringMatching(new RegExp(`^${STYLE.replace(/\./g, "\\.")}/${f.replace(/\./g, "\\.")}@[0-9a-f]{12}$`))));
      }
    }
    expect(record[PW]?.sourceFiles).toEqual(expect.arrayContaining([`${STYLE}/${SHIELD.file}`, ...Object.values(BADGES).map((b) => `${STYLE}/${b.file}`)]));
  });

  it("is in the bucket, never in git", () => {
    for (const t of [PW, TALL]) {
      for (const key of KEYS) {
        expect(REAL[`${t}/${key}.png`], `${t}/${key}.png`).toBeDefined();
        expect(REAL[`${t}/${key}.webp`], `${t}/${key}.webp`).toBeDefined();
        expect(fs.existsSync(path.join("public/frames", t, `${key}.png`)), `${t}/${key}`).toBe(false);
      }
    }
    for (const key of KEYS) expect(REAL[`${PW}/loyalty/${key}.png`], key).toBeDefined();
    for (const b of Object.values(BADGES)) {
      expect(REAL[`${PW}/${b.name}.png`], b.name).toBeDefined();
      expect(REAL[`${PW}/${b.name}.webp`], b.name).toBeDefined();
    }
  });
});

const READY = [PW, TALL].every((t) => KEYS.every((k) => published(`${t}/${k}.png`))) && KEYS.every((k) => published(`${PW}/loyalty/${k}.png`)) && Object.values(BADGES).every((b) => published(`${PW}/${b.name}.png`));

describe.skipIf(!READY)("the published ghostfire walker masters", () => {
  const raw = async (bytes: Buffer) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  it("are one drawing under every key, the ring opaque, the art window see-through", async () => {
    for (const t of [PW, TALL]) {
      const first = published(`${t}/w.png`)!;
      for (const k of KEYS) expect(published(`${t}/${k}.png`)!.equals(first), `${t}/${k}`).toBe(true);
      const { data, info } = await raw(first);
      expect([info.width, info.height]).toEqual([W, H]);
      const alpha = (x: number, y: number) => data[(y * W + x) * 4 + 3];
      // The ring and footer (scripts/lib/mse-showcase-borders.mjs).
      expect(alpha(40, 1000)).toBe(255);
      expect(alpha(1460, 1000)).toBe(255);
      expect(alpha(750, 2050)).toBe(255);
      // The art window's middle.
      expect(alpha(750, 600)).toBe(0);
    }
  });

  it("draws the shield and the badges in their canvases, their faces black", async () => {
    const shield = await raw(published(`${PW}/loyalty/w.png`)!);
    expect([shield.info.width, shield.info.height]).toEqual([240, 154]);
    const t = shieldTarget();
    const cx = Math.round((t.left + t.right) / 2);
    const cy = Math.round((t.top + t.bottom) / 2);
    const o = (cy * 240 + cx) * 4;
    expect(shield.data[o + 3]).toBe(255);
    expect(Math.max(shield.data[o], shield.data[o + 1], shield.data[o + 2])).toBeLessThan(40);
    for (const [shape, b] of Object.entries(BADGES) as [keyof typeof BADGES, (typeof BADGES)[keyof typeof BADGES]][]) {
      const art = await raw(published(`${PW}/${b.name}.png`)!);
      expect([art.info.width, art.info.height], b.name).toEqual([265, 210]);
      const f = badgeArtTarget(shape);
      const x = Math.round((f.left + f.right) / 2);
      const y = Math.round((f.top + f.bottom) / 2);
      const i = (y * 265 + x) * 4;
      expect(art.data[i + 3], b.name).toBe(255);
      expect(Math.max(art.data[i], art.data[i + 1], art.data[i + 2]), b.name).toBeLessThan(40);
    }
  });
});
