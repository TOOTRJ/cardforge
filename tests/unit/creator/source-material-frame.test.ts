import { describe, expect, it } from "vitest";
import printingsData from "../scryfall/fixtures/source-material-printings.json";
import { resolveFrameOverlays, resolveHoloStamp, stampForTemplate } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import {
  SOURCE_MATERIAL_DOME_LIFT_PX,
  SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE,
  SOURCE_MATERIAL_HOLO_STAMP_OVAL,
  M15UB_HOLO_STAMP_BOX,
  SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE,
  SOURCE_MATERIAL_TRIANGLE_TOP_PX,
  sourceMaterialDomeLiftAt,
  sourceMaterialTriangleHalfWidthAt,
  sourceMaterialTriangleTopAt,
} from "@/lib/cards/holo-stamp";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { symbolStyleOf } from "@/lib/cards/symbol-style";
import {
  SOURCE_MATERIAL_BAR_TOP_PX,
  SOURCE_MATERIAL_HOLO_STAMP,
  SOURCE_MATERIAL_OUTLINE,
  SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP,
  artReachesCardEdge,
  getFrameProfile,
  profileOffersRulesAlign,
} from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { templateRefusesKind } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { borderedLandingOf } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printingTreatmentOffer } from "@/lib/scryfall/import-mapper";
import {
  SOURCE_MATERIAL_BAR_TOP_PX as BUILD_BAR_TOP_PX,
  SOURCE_MATERIAL_NOTCH_BOX,
  SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX,
  buildSourceMaterialTriangleNotch,
  domeTopAt,
} from "@/scripts/lib/source-material.mjs";
import { FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { REFERENCE_FACE_FIELDS, REFERENCE_PRINTING_FIELDS, trimReferencePrinting, withReferencePrintings } from "@/scripts/lib/reference-printings.mjs";

// ---------------------------------------------------------------------------
// TODO 4.36 part A — the source-material frame (owner approval 2026-12-02,
// the frames order's step 6): the template, its kinds, its profile (every
// text on the art in the black stroke, no set symbol, the rules hanging from
// a fixed type line, the plate-less P/T), the stamp's dome, and the import
// of the source-material printings (tests/unit/scryfall/fixtures/
// source-material-printings.json, real printings captured from Scryfall
// 2026-12-02) before and after the frame is verified — the match names it,
// the import keeps landing where the borderless frame's would (1.18), the
// creator offers it. (The bake: tests/unit/render/source-material-bake.test
// .tsx; the masters: tests/unit/frames/source-material.test.ts.)
// ---------------------------------------------------------------------------

const T: FrameTemplate = "sourcematerial";
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
type PrintingKey = keyof typeof printingsData;
const printing = (key: PrintingKey) => scryfallCardSchema.parse(printingsData[key]);
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const WITHOUT = new Set([...ALL].filter((k) => !k.startsWith(`${T}/`)));
const NONE = new Set<string>();

describe("the template", () => {
  it("is a new template in the Full Art set beside the borderless textless frame, in the M15 family, with the collector line", () => {
    expect(FRAME_TEMPLATE_VALUES).toContain(T);
    expect(FRAME_TEMPLATE_LABELS[T]).toBe("Source Material");
    expect(FRAME_TEMPLATE_SET[T]).toBe("fullartset");
    expect(FRAME_TEMPLATE_VALUES.indexOf(T)).toBe(FRAME_TEMPLATE_VALUES.indexOf("m15borderlesstextless") + 1);
    expect(M15_FAMILY_TEMPLATES).toContain(T);
    expect(COLLECTOR_TEMPLATES).toContain(T);
  });

  it("dresses what its prints are — spells, artifacts and nonbasic lands — never a walker, saga, battle, token or emblem", () => {
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact", "land"] as const) expect(templateRefusesKind(T, kind), kind).toBe(false);
    for (const kind of ["token", "planeswalker", "battle", "saga", "emblem"] as const) expect(templateRefusesKind(T, kind), kind).toBe(true);
  });

  it("is edge to edge — art top and sides, the black bar from row 1951 — and its bordered landing is M15's", () => {
    expect(artReachesCardEdge(getFrameProfile(T))).toBe(true);
    expect(EDGE_CONTRACTS[T]).toEqual({
      top: { kind: "art" },
      right: { kind: "art", except: [[92.9, 100]] },
      bottom: { kind: "bar", depthPct: 7.09 },
      left: { kind: "art", except: [[92.9, 100]] },
    });
    expect(borderedLandingOf(T)).toBe("m15");
  });
});

describe("the profile", () => {
  const p = getFrameProfile(T);
  const dark = getFrameProfile("m15borderless");

  it("sets the name, the type line, the rules and the P/T in the one on-art stroke", () => {
    expect(SOURCE_MATERIAL_OUTLINE).toEqual({ px: 5.5, colorHex: "#000000" });
    expect(p.title.outline).toBe(SOURCE_MATERIAL_OUTLINE);
    expect(p.type.outline).toBe(SOURCE_MATERIAL_OUTLINE);
    expect(p.rules.outline).toBe(SOURCE_MATERIAL_OUTLINE);
    expect(p.pt?.outline).toBe(SOURCE_MATERIAL_OUTLINE);
    // White ink everywhere; no other frame strokes its text.
    expect([p.title.colorHex, p.type.colorHex, p.rules.colorHex, p.pt?.colorHex]).toEqual(["#ffffff", "#ffffff", "#ffffff", "#ffffff"]);
    const others = FRAME_TEMPLATE_VALUES.filter((t) => t !== T).map((t) => getFrameProfile(t));
    expect(others.filter((o) => o.title.outline || o.type.outline || o.rules.outline || o.pt?.outline)).toEqual([]);
  });

  it("keeps the dark borderless frame's name and type slots — the M15 family's sizes — with no set symbol", () => {
    const { outline: _t, ...title } = p.title;
    const { outline: _y, ...type } = p.type;
    void _t;
    void _y;
    expect(title).toEqual(dark.title);
    expect(type).toEqual(dark.type);
    expect([p.costSizePct, p.costDy, p.costDx]).toEqual([dark.costSizePct, dark.costDy, dark.costDx]);
    expect(p.noSetSymbol).toBe(true);
    // A flat cost: the stroke rings the discs, print draws no shadow.
    expect(symbolStyleOf(p).discShadow).toBeNull();
    expect(symbolStyleOf(p).tapSuffix).toBe("tap");
  });

  it("hangs the rules from the fixed type line at 68 px in M15's column, with room in the box for the stroke", () => {
    expect(p.rules.vAlign).toBe("start");
    expect(p.rules.sizePct * 1500).toBeCloseTo(68, 9);
    expect(p.rules.padPx).toEqual({ x: 16, y: 12 });
    const left = (p.rules.rect.leftPct / 100) * 1500 + 16;
    const right = ((p.rules.rect.leftPct + p.rules.rect.widthPct) / 100) * 1500 - 16;
    expect(left).toBeCloseTo(131.5, 6);
    expect(right).toBeCloseTo(1368.5, 6);
    // The stroke (11 HD px) fits in the padding: the bake strokes inside the box.
    expect(16 - 4).toBeGreaterThanOrEqual(SOURCE_MATERIAL_OUTLINE.px * 2);
    expect(12).toBeGreaterThanOrEqual(SOURCE_MATERIAL_OUTLINE.px * 2);
    expect(profileOffersRulesAlign(p)).toBe(true);
  });

  it("sets the P/T with no plate, against x 1386 above the bar", () => {
    expect(p.pt?.plateAssetPathTemplate).toBeUndefined();
    expect(p.pt?.align).toBe("end");
    expect(((p.pt!.rect.leftPct + p.pt!.rect.widthPct) / 100) * 1500).toBeCloseTo(1386, 6);
    expect(((p.pt!.rect.topPct + p.pt!.rect.heightPct) / 100) * 2100).toBeLessThan(SOURCE_MATERIAL_BAR_TOP_PX);
  });

  it("runs the art under the bar's first row, with the art-window check's 0.05 %", () => {
    expect(SOURCE_MATERIAL_BAR_TOP_PX).toBe(BUILD_BAR_TOP_PX);
    expect(p.artSlot).toEqual({ topPct: 0, leftPct: 0, widthPct: 100, heightPct: 93 });
    expect(p.artSlot.heightPct).toBeGreaterThanOrEqual((SOURCE_MATERIAL_BAR_TOP_PX / 2100) * 100 + 0.05);
  });

  it("no crown, no pairs, no plate; the stamp's dome, FCA's triangle and the collector line opt-in; the name line on the art", () => {
    expect(p.crownMasters).toBeFalsy();
    expect(p.twoColorMasters).toBeUndefined();
    expect(p.overlays?.map((o) => o.anatomy)).toEqual(["holoStamp", "holoStamp"]);
    expect(p.overlays).toEqual([SOURCE_MATERIAL_HOLO_STAMP, SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP]);
    expect(p.collector).toBeDefined();
    // TODO 4.36b: the flavour name's own line — no plate, no switch.
    expect(p.nickname?.onArt).toBeDefined();
    expect(p.nickname?.floating).toBeUndefined();
    expect(p.nickname?.onArt?.outline).toBe(SOURCE_MATERIAL_OUTLINE);
  });
});

describe("the stamp's dome", () => {
  it("is one piece for every key, on the build's box, print's oval in it", () => {
    const slot = SOURCE_MATERIAL_HOLO_STAMP;
    const box = SOURCE_MATERIAL_NOTCH_BOX;
    expect(slot.rect.leftPct).toBeCloseTo((box.x / 1500) * 100, 9);
    expect(slot.rect.topPct).toBeCloseTo((box.y / 2100) * 100, 9);
    expect(slot.rect.widthPct).toBeCloseTo((box.width / 1500) * 100, 9);
    expect(slot.rect.heightPct).toBeCloseTo((box.height / 2100) * 100, 9);
    const p = getFrameProfile(T);
    for (const colorKey of KEYS) {
      const facts = { colors: [colorKey === "c" ? "colorless" : "red"], cost: "{R}", cardType: "instant", supertype: null, rarity: "mythic", colorKey };
      const stamp = resolveHoloStamp(p, { stamp: "auto" }, facts as never);
      expect(stamp?.notch.path, colorKey).toBe("/frames/sourcematerialholostamp/c.png");
      expect(stamp?.oval).toEqual(SOURCE_MATERIAL_HOLO_STAMP_OVAL);
    }
    // The oval named, on any rarity: the dome; "auto" on an uncommon: none.
    const facts = { colors: ["red"], cost: "{R}", cardType: "instant", supertype: null, rarity: "uncommon", colorKey: "r" };
    expect(resolveHoloStamp(p, { stamp: "oval" }, facts as never)?.notch.path).toBe("/frames/sourcematerialholostamp/c.png");
    expect(resolveHoloStamp(p, { stamp: "auto" }, facts as never)).toBeNull();
  });

  it("rises 46 px at the centre and meets the bar at x 666 / 834; the oval sits inside it", () => {
    expect(sourceMaterialDomeLiftAt(749.5)).toBeCloseTo(46.1, 6);
    expect(sourceMaterialDomeLiftAt(666)).toBeLessThan(1);
    expect(sourceMaterialDomeLiftAt(833)).toBeLessThan(1);
    expect(sourceMaterialDomeLiftAt(600)).toBe(0);
    // Monotone from the centre out.
    for (let i = 1; i < SOURCE_MATERIAL_DOME_LIFT_PX.length; i++) expect(SOURCE_MATERIAL_DOME_LIFT_PX[i]).toBeLessThanOrEqual(SOURCE_MATERIAL_DOME_LIFT_PX[i - 1]!);
    // The build reads the same numbers (one copy).
    expect(domeTopAt(750)).toBeCloseTo(SOURCE_MATERIAL_BAR_TOP_PX - sourceMaterialDomeLiftAt(749.5), 9);
    // The oval's top is under the dome's at its centre column.
    const ovalTop = (SOURCE_MATERIAL_HOLO_STAMP_OVAL.topPct / 100) * 2100;
    expect(ovalTop).toBeGreaterThan(domeTopAt(750) + 10);
  });

  it("keeps the rules out of the dome column by column, with air", () => {
    for (const r of SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE) {
      const x = (r.leftPct / 100) * 1500;
      const top = (r.topPct / 100) * 2100;
      expect(top, `x ${x}`).toBeLessThanOrEqual(domeTopAt(x + 2) - 3.9);
    }
    expect(SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE.length).toBeGreaterThan(20);
  });
});

describe("FCA's triangle (TODO 4.36a)", () => {
  const facts = (rarity: string, colorKey: string) => ({
    colors: [colorKey === "c" ? "colorless" : "red"],
    cost: "{R}",
    cardType: "instant",
    supertype: null,
    rarity,
    colorKey,
  });

  it("is one piece for every key, on the build's box, the Universes Beyond triangle in it", () => {
    const slot = SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP;
    const box = SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX;
    expect(slot.rect.leftPct).toBeCloseTo((box.x / 1500) * 100, 9);
    expect(slot.rect.topPct).toBeCloseTo((box.y / 2100) * 100, 9);
    expect(slot.rect.widthPct).toBeCloseTo((box.width / 1500) * 100, 9);
    expect(slot.rect.heightPct).toBeCloseTo((box.height / 2100) * 100, 9);
    expect(slot.anatomy === "holoStamp" ? slot.stamp : null).toMatchObject({ shape: "triangle", oval: M15UB_HOLO_STAMP_BOX, ownShapeOnly: true, namedOnly: true });
    const p = getFrameProfile(T);
    for (const colorKey of KEYS) {
      const stamp = resolveHoloStamp(p, { stamp: "triangle" }, facts("mythic", colorKey) as never);
      expect(stamp?.notch.path, colorKey).toBe("/frames/sourcematerialtriangleholostamp/c.png");
      expect(stamp?.shape).toBe("triangle");
      expect(stamp?.oval).toEqual(M15UB_HOLO_STAMP_BOX);
      expect(stamp?.keepOutShape).toBe(SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE);
    }
  });

  it("is drawn only when the card says triangle — on every rarity, matte grey below a rare, as FCA prints — and never under auto", () => {
    const p = getFrameProfile(T);
    expect(resolveHoloStamp(p, { stamp: "triangle" }, facts("uncommon", "r") as never)).toMatchObject({ shape: "triangle", tone: "matte" });
    expect(resolveHoloStamp(p, { stamp: "triangle" }, facts("common", "r") as never)).toMatchObject({ shape: "triangle", tone: "matte" });
    expect(resolveHoloStamp(p, { stamp: "triangle" }, facts("rare", "r") as never)).toMatchObject({ shape: "triangle", tone: "holo" });
    // "auto" is the oval's rule (MAR / TLE / PZA: rares and mythics).
    expect(resolveHoloStamp(p, { stamp: "auto" }, facts("mythic", "r") as never)?.shape).toBe("oval");
    expect(resolveHoloStamp(p, { stamp: "auto" }, facts("uncommon", "r") as never)).toBeNull();
    expect(resolveHoloStamp(p, { stamp: "none" }, facts("mythic", "r") as never)).toBeNull();
    // One notch at a time.
    for (const stamp of ["auto", "oval", "triangle"] as const) {
      expect(resolveFrameOverlays(p, { stamp }, facts("mythic", "r") as never).filter((o) => o.anatomy === "holoStamp").length, stamp).toBe(1);
    }
    // A stored "triangle" stays on the frame (it drew nothing here before
    // 4.36a; stampForTemplate made it "none" on the offer's switch).
    expect(stampForTemplate("triangle", T)).toBe("triangle");
    expect(stampForTemplate("oval", T)).toBe("oval");
    expect(stampForTemplate("triangle", "m15borderless")).toBe("none");
  });

  it("is the measured trapezoid: its top at 1901.2, 83.6 px either side at its widest, its sides closing to the bar", () => {
    expect(sourceMaterialTriangleHalfWidthAt(1901)).toBe(0);
    expect(sourceMaterialTriangleHalfWidthAt(1915)).toBeCloseTo(83.6, 6);
    expect(sourceMaterialTriangleHalfWidthAt(1945)).toBeCloseTo(64.5, 6);
    expect(sourceMaterialTriangleHalfWidthAt(1960)).toBeCloseTo(59.3, 6);
    // Under the bar's first row the notch is the bar (the piece's rows).
    const notch = buildSourceMaterialTriangleNotch();
    const box = SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX;
    const alpha = (x: number, y: number) => notch[((y - box.y) * box.width + (x - box.x)) * 4 + 3];
    expect(alpha(750, 1900)).toBe(0);
    expect(alpha(750, 1902)).toBe(255);
    expect(alpha(box.x, 1910)).toBe(0);
    expect(alpha(box.x, BUILD_BAR_TOP_PX)).toBe(255);
    expect(alpha(750 - 83, 1915)).toBe(255);
    expect(alpha(750 + 84, 1915)).toBe(0);
  });

  it("holds the triangle's black margin inside the notch above the bar, so no art shows round it", () => {
    // The art bitmap's black: the hole + its margin (holo-stamp-art) —
    // its three corners, with the art's margin out from each.
    const margin = 3;
    for (const [x, y] of [
      [687.1, 1924.6],
      [812.1, 1924.6],
      [749.6, 1992.5],
    ] as const) {
      if (y >= BUILD_BAR_TOP_PX) continue;
      const hw = sourceMaterialTriangleHalfWidthAt(y);
      expect(Math.abs(x - 750) + 6.7 + margin, `${x},${y}`).toBeLessThan(hw);
      expect(y - 6.7 - margin).toBeGreaterThan(SOURCE_MATERIAL_TRIANGLE_TOP_PX);
    }
  });

  it("keeps the rules out of the trapezoid column by column, with air", () => {
    for (const r of SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE) {
      const x = (r.leftPct / 100) * 1500;
      const top = (r.topPct / 100) * 2100;
      for (let dx = 0; dx < 4; dx++) expect(top, `x ${x + dx}`).toBeLessThanOrEqual(sourceMaterialTriangleTopAt(x + dx + 0.5) - 3.9);
    }
    expect(SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE.length).toBeGreaterThan(30);
  });
});

describe("the import of the source-material printings", () => {
  const imported = (key: PrintingKey, verified: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(printing(key)), verified);

  it("names the frame once verified — exact on a booster printing — nearest on the borderless frame until then", () => {
    const match = frameMatchFromScryfall(printing("mar-30"));
    expect(match).toMatchObject({
      signature: "borderless/sourcematerial",
      status: "nearest",
      template: "m15borderless",
      landOn: "m15",
      onceVerified: T,
      blockedBy: "4.36",
    });
    const after = imported("mar-30", ALL).frame_match!;
    expect(after).toMatchObject({ status: "exact", template: T, landOn: "m15" });
  });

  it("lands where the borderless frame's would, before and after the tick — by kind", () => {
    for (const [key, landing] of [
      ["mar-30", "m15"],
      ["tle-37", "m15"],
      ["mar-85", "m15"],
      ["mar-99", "m15artifact"],
      ["tle-57", "m15land"],
      ["pza-20", "m15land"],
    ] as const) {
      for (const verified of [NONE, WITHOUT, ALL]) expect(imported(key, verified).frame_template, key).toBe(landing);
      expect(imported(key, ALL).frame_match?.template, key).toBe(T);
    }
  });

  it("is exact on a flavour-named printing (4.36b) and on FCA's triangle (4.36a) once verified; a media insert's bottom-up text is still a gap", () => {
    const name = imported("mar-24", ALL).frame_match!;
    expect(name).toMatchObject({ status: "exact", template: T });
    // FCA: a flavour name AND the triangle — exact only with both parts.
    const fca = imported("fca-62", ALL);
    expect(fca.frame_match).toMatchObject({ status: "exact", template: T });
    expect(fca.nickname).toBeTruthy();
    expect(fca.printed_stamp).toBe("triangle");
    // Before the tick: the borderless frame, nearest, as on main.
    expect(imported("fca-62", WITHOUT).frame_match).toMatchObject({ status: "nearest", template: "m15borderlessartifact" });
    const insert = imported("pmei-2026-6", ALL).frame_match!;
    expect(insert).toMatchObject({ status: "nearest", template: T, blockedBy: "4.36" });
    expect(insert.reason).toMatch(/media-insert/);
  });

  it("offers the frame once it is published in the card's colour — the borderless one's offer before, as on main", () => {
    expect(printingTreatmentOffer(imported("mar-30", ALL), ALL)).toEqual({ template: T, frameLabel: "Source Material", actionLabel: "Use Source Material" });
    expect(printingTreatmentOffer(imported("mar-30", WITHOUT), WITHOUT)).toEqual({ template: "m15borderless", frameLabel: "Borderless", actionLabel: "Use Borderless" });
    expect(printingTreatmentOffer(imported("pza-20", ALL), ALL)?.template).toBe(T);
    expect(printingTreatmentOffer(imported("mar-99", ALL), ALL)?.template).toBe(T);
    // …in the card's colour only.
    const other = new Set([...ALL].filter((k) => k !== frameComboKey(T, "r")));
    expect(printingTreatmentOffer(imported("mar-30", other), other)?.template).toBe("m15borderless");
  });

  it("the chooser lists it among a source-material printing's first frames, and no other borderless printing's", () => {
    const plan = importFramePlan(imported("mar-30", ALL), ALL, "m15");
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.options.map((o) => o.template)).toContain(T);
    // The same printing WITHOUT the source-material flag is a plain
    // borderless spell: its first frames never name this frame (only "Show
    // all frames" lists every frame the kind wears).
    const plain = scryfallCardSchema.parse({
      ...printingsData["mar-30"],
      promo_types: (printingsData["mar-30"].promo_types ?? []).filter((p: string) => p !== "sourcematerial"),
    });
    const plainPlan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(plain), ALL), ALL, "m15");
    expect(plainPlan.mode).toBe("choose");
    if (plainPlan.mode !== "choose") return;
    expect(plainPlan.options.map((o) => o.template)).not.toContain(T);
    expect(plainPlan.options.map((o) => o.template)).toContain("m15borderless");
  });

  it("references only booster printings with no flavour name: their trimmed records keep the field where a printing has one", async () => {
    const refs = (await import("@/lib/cards/frame-references.json")).default as unknown as Record<string, { colors: Record<string, { scryfallId: string; name: string }[]> }>;
    const records = (await import("../cards/fixtures/reference-printings.json")).default as unknown as Record<string, { flavor_name?: string; promo_types?: string[] }>;
    const rows = Object.values(refs[T].colors).flat();
    expect(rows).toHaveLength(14);
    for (const row of rows) {
      const record = records[row.scryfallId];
      expect(record, row.name).toBeDefined();
      expect(record.promo_types ?? [], row.name).toContain("sourcematerial");
      expect(record, row.name).not.toHaveProperty("flavor_name");
      // The record is the trimmer's own shape: a field it drops (as an
      // older trimmer dropped flavor_name) would show here.
      expect(trimReferencePrinting(record as Record<string, unknown> & { id: string }), row.name).toEqual(record);
    }
  });

  // The check above holds only while the TRIMMER keeps the field: one that
  // dropped it again would let a flavour-name printing pass as a plain one.
  it("the fixture's trimmer keeps flavor_name — the card's and a face's — and drops what nothing reads", () => {
    expect(REFERENCE_PRINTING_FIELDS).toContain("flavor_name");
    expect(REFERENCE_FACE_FIELDS).toContain("flavor_name");
    // A real flavour-name printing (MAR #24, "Spider-Gwen, Web-Warrior").
    const najeela = printingsData["mar-24"] as unknown as Record<string, unknown> & { id: string; flavor_name: string };
    expect(najeela.flavor_name).toBe("Spider-Gwen, Web-Warrior");
    const trimmed = trimReferencePrinting({ ...najeela, image_uris: { png: "https://cards.scryfall.io/x.png" }, prices: { usd: "1" }, edhrec_rank: 1 });
    expect(trimmed.flavor_name).toBe("Spider-Gwen, Web-Warrior");
    expect(trimmed).toEqual(Object.fromEntries(REFERENCE_PRINTING_FIELDS.filter((f) => f in najeela).map((f) => [f, najeela[f]])));
    expect(trimmed).not.toHaveProperty("image_uris");
    expect(trimmed).not.toHaveProperty("prices");
    // …a face's on a multi-face record, and none where there is none.
    const faces = trimReferencePrinting({
      id: "x",
      name: "A // B",
      card_faces: [
        { name: "A", flavor_name: "Flavour A", mana_cost: "{1}", type_line: "Creature", image_uris: {} },
        { name: "B", mana_cost: "", type_line: "Sorcery" },
      ],
    });
    expect(faces.card_faces).toEqual([
      { name: "A", flavor_name: "Flavour A", mana_cost: "{1}", type_line: "Creature" },
      { name: "B", mana_cost: "", type_line: "Sorcery" },
    ]);
    expect(trimReferencePrinting({ id: "y", name: "Plain" })).toEqual({ id: "y", name: "Plain" });
    // Written into the fixture's text, the field is on the record's line.
    const text = withReferencePrintings('{\n  "a": {"id":"a","name":"Old"}\n}\n', [najeela]);
    expect(JSON.parse(text)[najeela.id].flavor_name).toBe("Spider-Gwen, Web-Warrior");
    expect(text.split("\n")[1]).toBe('  "a": {"id":"a","name":"Old"},');
  });
});
