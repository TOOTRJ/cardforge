import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/fullart-basics-ub-snow-printings.json";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, verifiedFrameMatchFromScryfall } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile, M15FULLARTLANDUB_HOLO_STAMP } from "@/lib/cards/template-layout";
import { holoStampToneOf, holoStampWanted, M15UB_HOLO_STAMP_BOX, UB_STAMP_HOLE } from "@/lib/cards/holo-stamp";
import { resolveHoloStamp } from "@/lib/cards/anatomy";
import { CARD_KIND_VALUES, FRAME_COLOR_KEYS, templateIsBasicOnly, templateRefusesKind } from "@/lib/creator/card-kinds";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { FRAME_TEMPLATE_SET, type FrameTemplate } from "@/types/card";
import {
  CC_TEMPLATES,
  HOLO_STAMP_NOTCHES,
  pieceNotchFindings,
  UB_BASIC_NOTCH,
  UB_BASIC_NOTCH_BOX,
  UB_BASIC_PRINT_TONES,
  UB_BASIC_SOURCE_TONES,
  UB_PRINT_TONES,
  sourceTonesOf,
  ubBasicsFrame,
} from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// The Universes Beyond full-art basic (TODO 4.25 / 4.39) — a NEW stored
// template, Card Conjurer's 'Fullart Basics (Universes Beyond)': the 2022
// design's geometry in the Universes Beyond bars with the triangle stamp
// under the type bar — and the snow full-art basics: MH1's are the stone
// ring's own (exact on m15fullartlandzen once verified), the 2022 design's
// snow-covered bars have no pack (nearest, a gap). Additions: no stored card
// changes, and every import lands where it always did until the new frame
// is verified in the card's colour.
// ---------------------------------------------------------------------------

type Key = keyof typeof printingsData;
const printing = (key: Key) => scryfallCardSchema.parse(printingsData[key]);

const UB: FrameTemplate = "m15fullartlandub";
const everyColour = (templates: readonly FrameTemplate[]) =>
  new Set(templates.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
/** What production has ticked of the full-art basics today (seed.sql). */
const TODAY = everyColour(["m15fullartland", "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb"]);
const VERIFIED = everyColour(["m15fullartland", "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb", UB]);

describe("the template", () => {
  it("is a basic-only land in the Full Art set and the M15 family, as the 2022 design", () => {
    expect(FRAME_TEMPLATE_SET[UB]).toBe("fullartset");
    expect(templateIsBasicOnly(UB)).toBe(true);
    expect(M15_FAMILY_TEMPLATES).toContain(UB);
    for (const kind of CARD_KIND_VALUES) expect(templateRefusesKind(UB, kind), kind).toBe(kind !== "land");
  });

  it("is the 2022 design's profile — its slots, sizes and disc box — with its own discs, a covered window and the triangle stamp", () => {
    const ub = getFrameProfile(UB);
    const base = getFrameProfile("m15fullartland");
    expect(ub.title).toEqual(base.title);
    expect(ub.type).toEqual(base.type);
    expect(ub.symbolRect).toEqual(base.symbolRect);
    expect(ub.basicSymbol).toEqual({ ...base.basicSymbol, assetPathTemplate: "/frames/m15fullartlandub/symbol/{symbol}.png" });
    // The window (60–1440 × 60–1933 px) with 1.05 px of overscan or more.
    expect((ub.artSlot.topPct / 100) * 2100).toBeLessThanOrEqual(60 - 1.05);
    expect(((ub.artSlot.topPct + ub.artSlot.heightPct) / 100) * 2100).toBeGreaterThanOrEqual(1933 + 1.05);
    expect(ub.overlays).toEqual([M15FULLARTLANDUB_HOLO_STAMP]);
  });

  it("stamps the triangle on every rarity, matte on a basic's common, under the type bar at the notch's box", () => {
    const slot = M15FULLARTLANDUB_HOLO_STAMP;
    if (slot.anatomy !== "holoStamp") throw new Error("not a stamp slot");
    expect(slot.stamp.shape).toBe("triangle");
    expect(slot.stamp.oval).toEqual(M15UB_HOLO_STAMP_BOX);
    // The importer's box (UB_BASIC_NOTCH_BOX) is the slot's rect, px for px.
    expect((slot.rect.leftPct / 100) * 1500).toBeCloseTo(UB_BASIC_NOTCH_BOX.x, 9);
    expect((slot.rect.topPct / 100) * 2100).toBeCloseTo(UB_BASIC_NOTCH_BOX.y, 9);
    expect((slot.rect.widthPct / 100) * 1500).toBeCloseTo(UB_BASIC_NOTCH_BOX.width, 9);
    expect((slot.rect.heightPct / 100) * 2100).toBeCloseTo(UB_BASIC_NOTCH_BOX.height, 9);
    expect([...slot.keys]).toEqual([...UB_BASIC_NOTCH.keys]);
    expect(holoStampWanted("auto", { cardType: "land", rarity: "common", shape: "triangle" })).toBe(true);
    expect(holoStampToneOf("triangle", "common")).toBe("matte");
    const stamp = resolveHoloStamp(getFrameProfile(UB), { stamp: "auto" }, {
      colors: ["white"],
      cardType: "land",
      supertype: "Basic",
      rarity: "common",
      colorKey: "w",
    });
    expect(stamp?.notch.path).toBe("/frames/m15fullartlandubholostamp/w.png");
    expect(stamp?.tone).toBe("matte");
    // The Wastes' key is its own (every key the same piece).
    const wastes = resolveHoloStamp(getFrameProfile(UB), { stamp: "triangle" }, { colors: [], cardType: "land", supertype: "Basic", rarity: "common", colorKey: "c" });
    expect(wastes?.notch.path).toBe("/frames/m15fullartlandubholostamp/c.png");
  });
});

describe("the importer's recipe", () => {
  it("draws each colour's pack file (Wastes the land grey l.png), the 2022 discs, and one notch piece for every key", () => {
    const def = CC_TEMPLATES.m15fullartlandub;
    expect(Object.keys(def.colors).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    expect(def.colors.c).toEqual([{ src: ubBasicsFrame("c") }]);
    expect(ubBasicsFrame("c")).toBe("img/frames/textless/2022/ub/l.png");
    expect(def.symbols).toEqual(CC_TEMPLATES.m15fullartland.symbols);
    const notch = HOLO_STAMP_NOTCHES.m15fullartlandubholostamp;
    expect(new Set(Object.values(notch.pieces))).toEqual(new Set(["img/frames/textless/2022/ub/grayStamp.png"]));
    expect(notch.stampShape).toBe("img/frames/textless/2022/ub/grayStamp.png");
  });

  it("tones the pack FILES onto the prints — the title bars' paint the bordered family's, every type bar darkened", () => {
    expect(Object.keys(UB_BASIC_SOURCE_TONES).sort()).toEqual(
      ["b", "g", "l", "r", "u", "w"].map((k) => `img/frames/textless/2022/ub/${k}.png`).sort(),
    );
    for (const [file, tone] of Object.entries(UB_BASIC_SOURCE_TONES)) expect(sourceTonesOf(file), file).toBe(tone);
    // The gold frame (never offered) is as Card Conjurer drew it.
    expect(sourceTonesOf("img/frames/textless/2022/ub/m.png")).toBeNull();
    // The title bars carry the accurate Universes Beyond pack's paint.
    expect(UB_BASIC_PRINT_TONES.g.title.from).toEqual(UB_PRINT_TONES.g.title.from);
    expect(UB_BASIC_PRINT_TONES.l.title).toBe(UB_PRINT_TONES.l.title);
    // Every colour's type bar is toned; all but red's darker (red's gains
    // blue: the prints' 155 against the file's 136).
    const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    for (const [k, t] of Object.entries(UB_BASIC_PRINT_TONES)) {
      expect(t.type.to, k).not.toEqual(t.type.from);
      if (k !== "r") expect(luma(t.type.to), k).toBeLessThan(luma(t.type.from));
    }
  });
});

describe("the imports (frame-signatures)", () => {
  const ubRows: Key[] = ["ltr-272", "pip-319", "acr-105", "fin-309", "fic-482", "sld-795s", "sld-1939", "rex-21"];

  it.each(ubRows)("%s: the Universes Beyond full-art basic — on the 2022 design until it is verified, then exact on it", (key) => {
    const card = printing(key);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({ signature: "fullart/basic/ub", status: "nearest", template: "m15fullartland", onceVerified: UB });
    const today = verifiedFrameMatchFromScryfall(card, TODAY);
    expect({ template: today.template, status: today.status }).toEqual({ template: "m15fullartland", status: "nearest" });
    expect(today.reason).toMatch(/^not yet verified in /);
    const later = verifiedFrameMatchFromScryfall(card, VERIFIED);
    expect({ template: later.template, status: later.status }).toEqual({ template: UB, status: "exact" });
  });

  it.each(["sld-448", "sld-704"] as Key[])("%s: the Universes Beyond bars with no disc stay nearest on the 2022 design", (key) => {
    const card = printing(key);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({ signature: "fullart/basic/ub/no-disc", status: "nearest", template: "m15fullartland", blockedBy: "4.25" });
    expect(match.onceVerified).toBeUndefined();
    expect(verifiedFrameMatchFromScryfall(card, VERIFIED).template).toBe("m15fullartland");
  });

  it.each(["mh1-250", "mh1-252"] as Key[])("%s: MH1's snow basics are the stone ring's own — exact on it once verified", (key) => {
    const card = printing(key);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({
      signature: "fullart/basic/split-bar/snow",
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandzen",
    });
    // Production has ticked the stone ring in every colour: exact today.
    const today = verifiedFrameMatchFromScryfall(card, TODAY);
    expect({ template: today.template, status: today.status }).toEqual({ template: "m15fullartlandzen", status: "exact" });
    const before = verifiedFrameMatchFromScryfall(card, everyColour(["m15fullartland"]));
    expect({ template: before.template, status: before.status }).toEqual({ template: "m15fullartland", status: "nearest" });
    expect(before.reason).toMatch(/^not yet verified in /);
  });

  it.each(["sld-1473", "sld-1473s", "mh3-309"] as Key[])("%s: the 2022 design's snow-covered bars — no pack draws them, nearest on the 2022 design", (key) => {
    const card = printing(key);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({ signature: "fullart/basic/2022/snow", status: "nearest", template: "m15fullartland", blockedBy: "4.39" });
    expect(match.onceVerified).toBeUndefined();
  });

  it.each(["fdn-282", "tla-287"] as Key[])("%s: the plain 2022 design (Universes Beyond after Spider-Man too) is untouched", (key) => {
    const card = printing(key);
    const match = verifiedFrameMatchFromScryfall(card, VERIFIED);
    expect({ signature: match.signature, template: match.template, status: match.status }).toEqual({
      signature: "fullart/basic/2022",
      template: "m15fullartland",
      status: "exact",
    });
  });
});

// The published objects, when they are on disk at the manifest's sha256
// (FRAMES_BUILD_DIR, else .frames-build; CI fetches them).
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const objects = KEYS.flatMap((k) => [`m15fullartlandub/${k}.png`, `m15fullartlandubholostamp/${k}.png`]);
const SYMBOLS = ["w", "u", "b", "r", "g", "c"].map((k) => `m15fullartlandub/symbol/${k}.png`);

describe("the manifest", () => {
  it("lists every master, notch and disc, PNG and WebP, at its size — and nothing for a multicolour disc", () => {
    for (const rel of [...objects, ...SYMBOLS]) {
      for (const ext of ["png", "webp"]) {
        const entry = MANIFEST[rel.replace(/\.png$/, `.${ext}`)];
        expect(entry, rel).toBeDefined();
        const want = rel.includes("holostamp") ? [UB_BASIC_NOTCH_BOX.width, UB_BASIC_NOTCH_BOX.height] : rel.includes("/symbol/") ? [168, 168] : [1500, 2100];
        expect([entry!.width, entry!.height], rel).toEqual(want);
      }
    }
    expect(MANIFEST["m15fullartlandub/symbol/m.png"]).toBeUndefined();
    // The discs are the 2022 pack's own files, byte for byte m15fullartland's.
    for (const rel of SYMBOLS) expect(MANIFEST[rel]!.sha256, rel).toBe(MANIFEST[rel.replace("m15fullartlandub/", "m15fullartland/")]!.sha256);
  });
});

const available = objects.every((rel) => published(rel) !== null);
describe.skipIf(!available)("the published objects (set FRAMES_BUILD_DIR if skipped)", () => {
  it.each(KEYS)("m15fullartlandub/%s: the 2022 design's alpha — the window clear, the bars and border opaque — its bars toned", async (key) => {
    const { data, info } = await sharp(published(`m15fullartlandub/${key}.png`)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([1500, 2100]);
    const base = await sharp(published(`m15fullartland/${key}.png`) ?? published(`m15fullartlandub/${key}.png`)!).ensureAlpha().raw().toBuffer();
    let differ = 0;
    for (let p = 3; p < data.length; p += 4) if (data[p] !== base[p]) differ += 1;
    expect(differ, "alpha against m15fullartland's").toBe(0);
    const alpha = (x: number, y: number) => data[(y * 1500 + x) * 4 + 3];
    expect(alpha(750, 1000)).toBe(0);
    expect(alpha(750, 150)).toBe(255);
    expect(alpha(750, 2050)).toBe(255);
  });

  it.each(KEYS)("m15fullartlandubholostamp/%s: clear inside the hole, black round it — the same piece for every key", async (key) => {
    const bytes = published(`m15fullartlandubholostamp/${key}.png`)!;
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([UB_BASIC_NOTCH_BOX.width, UB_BASIC_NOTCH_BOX.height]);
    expect(pieceNotchFindings(data, UB_BASIC_NOTCH.shape, UB_STAMP_HOLE, 2, 2).failures).toEqual([]);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(MANIFEST["m15fullartlandubholostamp/w.png"]!.sha256);
  });
});
