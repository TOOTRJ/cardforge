import { describe, expect, it } from "vitest";
import printingsData from "../scryfall/fixtures/textless-printings.json";
import { resolveHoloStamp } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import {
  BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX,
  M15BORDERLESS_HOLO_STAMP,
  artReachesCardEdge,
  getFrameProfile,
  profileOffersRulesAlign,
} from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { templateRefusesKind } from "@/lib/creator/card-kinds";
import { finalizeImportMatch, frameHidesRulesBoxText } from "@/lib/creator/frame-resolve";
import { importFramePlan, importSubstitutionMessage } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { borderedLandingOf } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printingTreatmentOffer } from "@/lib/scryfall/import-mapper";
import { FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.37 — the BORDERLESS textless frame (owner approval 2026-12-01):
// the template, its kinds, its profile (the dark borderless frame's slots
// with `textless` + `textlessTypeLine`, the type line moved down with its
// bar), the stamp's one piece, and the import of the borderless textless
// printings (tests/unit/scryfall/fixtures/textless-printings.json, real
// printings captured from Scryfall 2026-11-30) before and after the frame is
// verified — the match names it, the import keeps landing on the textless
// promo frame (1.18), the creator offers it. (The recipe and the masters:
// tests/unit/frames/borderless-textless.test.ts.)
// ---------------------------------------------------------------------------

const T: FrameTemplate = "m15borderlesstextless";
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
type PrintingKey = keyof typeof printingsData;
const printing = (key: PrintingKey) => scryfallCardSchema.parse(printingsData[key]);
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const WITHOUT = new Set([...ALL].filter((k) => !k.startsWith(`${T}/`)));
const NONE = new Set<string>();

describe("the template", () => {
  it("is a new template in the Full Art set beside the textless promo frame", () => {
    expect(FRAME_TEMPLATE_VALUES).toContain(T);
    expect(FRAME_TEMPLATE_VALUES.indexOf(T)).toBe(FRAME_TEMPLATE_VALUES.indexOf("m15textlessland") + 1);
    expect(FRAME_TEMPLATE_LABELS[T]).toBe("Borderless Textless");
    expect(FRAME_TEMPLATE_SET[T]).toBe("fullartset");
    expect(M15_FAMILY_TEMPLATES).toContain(T);
    expect(COLLECTOR_TEMPLATES).toContain(T);
  });

  it("dresses the spells its prints are — never a land, a token, a walker or a battle", () => {
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact"] as const) expect(templateRefusesKind(T, kind), kind).toBe(false);
    for (const kind of ["land", "token", "planeswalker", "battle", "saga", "emblem"] as const) expect(templateRefusesKind(T, kind), kind).toBe(true);
  });

  it("is edge to edge — art top and sides, the black bar at the bottom — and lands an import on the textless promo frame", () => {
    expect(artReachesCardEdge(getFrameProfile(T))).toBe(true);
    expect(EDGE_CONTRACTS[T]).toEqual({
      top: { kind: "art" },
      right: { kind: "art", except: [[92.7, 100]] },
      bottom: { kind: "bar", depthPct: 7.2 },
      left: { kind: "art", except: [[92.7, 100]] },
    });
    expect(borderedLandingOf(T)).toBe("m15textless");
  });
});

describe("the profile", () => {
  const p = getFrameProfile(T);
  const dark = getFrameProfile("m15borderless");

  it("is textless but keeps its type line: no rules box, no alignment switch — the remix guard reads it", () => {
    expect(p.textless).toBe(true);
    expect(p.textlessTypeLine).toBe(true);
    expect(profileOffersRulesAlign(p)).toBe(false);
    expect(frameHidesRulesBoxText(T, { rulesText: "Flying" })).toBe(true);
    expect(frameHidesRulesBoxText(T, { rulesText: null, flavorText: null })).toBe(false);
  });

  it("is the dark borderless frame's, slot for slot, with the type line moved down with its bar", () => {
    expect(p.title).toEqual(dark.title);
    expect([p.costSizePct, p.costDy, p.costDx]).toEqual([dark.costSizePct, dark.costDy, dark.costDx]);
    expect(p.footer).toEqual(dark.footer);
    expect(p.setSymbolKeyline).toBe(dark.setSymbolKeyline);
    expect(p.symbolRect).toBeUndefined();
    const { rect, ...typeRest } = p.type;
    const { rect: darkRect, ...darkTypeRest } = dark.type;
    expect(typeRest).toEqual(darkTypeRest);
    expect(rect.topPct - darkRect.topPct).toBeCloseTo((563 / 2100) * 100, 9);
    expect(BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX).toBe(563);
    expect({ ...rect, topPct: 0 }).toEqual({ ...darkRect, topPct: 0 });
    // The art to the black bar's first row (1948) with 0.05 % to spare.
    expect(p.artSlot).toEqual({ topPct: 0, leftPct: 0, widthPct: 100, heightPct: 92.9 });
    expect(p.artSlot.heightPct).toBeGreaterThanOrEqual((1948 / 2100) * 100 + 0.05);
  });

  it("draws the dark borderless frame's plates at its box: the colour's, the silver artifact plate under c", () => {
    expect(p.pt).toEqual({ ...dark.pt, plateAssetPathTemplate: "/frames/m15borderlessartifact/pt/{color}.png" });
  });

  it("no crown and no two-colour dress; the stamp and the collector line opt-in", () => {
    expect(p.crownMasters).toBeFalsy();
    expect(p.twoColorMasters).toBeUndefined();
    expect(p.overlays?.map((o) => o.anatomy)).toEqual(["holoStamp"]);
    expect(p.collector).toBeDefined();
  });

  it("every key's stamp is the one piece, on the borderless frames' slot and oval", () => {
    const [slot] = p.overlays!;
    // The borderless frames' slot whole (rect, oval, keep-out), but its own
    // piece and keys.
    const own = { assetPathTemplate: undefined, keys: undefined, keyMap: undefined };
    expect({ ...slot, ...own }).toEqual({ ...M15BORDERLESS_HOLO_STAMP, ...own });
    for (const colorKey of KEYS) {
      const facts = { colors: [colorKey === "c" ? "colorless" : "blue"] as const, cost: "{2}{U}", cardType: "creature", supertype: null, rarity: "rare", colorKey };
      expect(resolveHoloStamp(p, { stamp: "oval" }, facts as never)?.notch.path, colorKey).toBe("/frames/m15borderlesstextlessholostamp/c.png");
    }
  });
});

describe("the import of the borderless textless printings", () => {
  const imported = (key: PrintingKey, verified: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(printing(key)), verified);

  const BEFORE = "this printing is borderless with a type bar, and PipGlyph's textless frame is the black-bordered promos' (a black border and a coloured rim, no type bar)";
  const AFTER = "this printing's borderless textless design is its own (a headliner or showcase run), which PipGlyph doesn't have";

  it("names the frame once verified, nearest either way — main's difference (4.37) on the promo frame, its own design (4.11) on the new one", () => {
    for (const key of ["trk-1701", "msh-385", "tla-361"] as const) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match, key).toMatchObject({
        signature: "borderless/textless",
        status: "nearest",
        template: "m15textless",
        onceVerified: T,
        blockedBy: "4.37",
        reason: BEFORE,
        onceVerifiedMatch: { status: "nearest", reason: AFTER, blockedBy: "4.11" },
      });
      expect(match.landOn, key).toBeUndefined();
    }
  });

  it("says main's difference while the promo frame stands in, and the printing's own design once the new frame is named", () => {
    for (const verified of [NONE, WITHOUT]) {
      expect(imported("trk-1701", verified).frame_match, "unverified").toMatchObject({ template: "m15textless", reason: BEFORE, blockedBy: "4.37" });
    }
    const after = imported("trk-1701", ALL).frame_match!;
    expect(after).toMatchObject({ status: "nearest", template: T, landOn: "m15textless", reason: AFTER, blockedBy: "4.11" });
    expect(after.onceVerified).toBeUndefined();
    expect(after.onceVerifiedMatch).toBeUndefined();
  });

  it("lands on the textless promo frame before and after the tick — the match naming the borderless frame after", () => {
    for (const [key, colour] of [["trk-1701", "r"], ["msh-385", "w"], ["tla-361", "m"]] as const) {
      for (const verified of [NONE, WITHOUT]) {
        const patch = imported(key, verified);
        expect(patch.frame_template, `${key} unverified`).toBe("m15textless");
        expect(patch.frame_match?.template, `${key} unverified`).toBe("m15textless");
      }
      const patch = imported(key, ALL);
      expect(patch.frame_template, key).toBe("m15textless");
      expect(patch.frame_match, key).toMatchObject({ status: "nearest", template: T, landOn: "m15textless" });
      // …in the card's colour only.
      const other = new Set([...ALL].filter((k) => k !== frameComboKey(T, colour)));
      expect(imported(key, other).frame_match?.template, `${key} other colour`).toBe("m15textless");
    }
  });

  it("offers the frame once it is published in the card's colour — the borderless one's offer before, as on main", () => {
    const patch = imported("trk-1701", ALL);
    expect(printingTreatmentOffer(patch, ALL)).toEqual({ template: T, frameLabel: "Borderless Textless", actionLabel: "Use Borderless Textless" });
    const before = imported("trk-1701", WITHOUT);
    expect(printingTreatmentOffer(before, WITHOUT)).toEqual({ template: "m15borderless", frameLabel: "Borderless", actionLabel: "Use Borderless" });
    // An artifact (the Mind Stone) too.
    expect(printingTreatmentOffer(imported("msh-385", ALL), ALL)?.template).toBe(T);
  });

  it("the chooser offers it beside the textless promo frame, which it preselects — and never says the art is cropped", () => {
    const plan = importFramePlan(imported("msh-385", ALL), ALL, "m15");
    if (plan.mode !== "choose") throw new Error(`no chooser: ${plan.mode}`);
    expect(plan.options.map((o) => o.template)).toEqual(["m15textless", T, "m15artifact"]);
    expect(plan.preselected).toEqual({ template: "m15textless" });
    // MSH #385 crops TALL: the note the toast never gives (its own design,
    // OTHER_DESIGN_SIGNATURES) isn't given here either.
    expect(plan.windowCroppedNote).toBeNull();
    // …nor on a borderless textless basic (the same rule).
    for (const verified of [NONE, ALL]) {
      const basic = importFramePlan(imported("unf-235", verified), verified, "m15");
      if (basic.mode === "choose") expect(basic.windowCroppedNote, "unf-235").toBeNull();
    }
  });

  it("a BLACK-bordered textless printing is never offered it among its first frames — main's chooser, the new frame only under Show all", () => {
    const blackBordered = (Object.keys(printingsData) as PrintingKey[]).filter((key) => printing(key).border_color === "black");
    expect(blackBordered.length).toBeGreaterThan(10);
    for (const key of blackBordered) {
      const withIt = importFramePlan(imported(key, ALL), ALL, "m15");
      const withoutIt = importFramePlan(imported(key, WITHOUT), WITHOUT, "m15");
      if (withIt.mode !== "choose") {
        expect(withIt.mode, key).toBe(withoutIt.mode);
        continue;
      }
      if (withoutIt.mode !== "choose") throw new Error(`${key}: a chooser only with the new frame verified`);
      expect(withIt.options.map((o) => o.template), key).not.toContain(T);
      expect(withIt.options, key).toEqual(withoutIt.options);
    }
  });

  it("says the printing's own design is missing — never that the art is cropped", () => {
    const patch = imported("trk-1701", ALL);
    const message = importSubstitutionMessage(patch.frame_match, "m15textless", () => true, "r");
    expect(message).not.toMatch(/cropped/);
    expect(message).toBe("PipGlyph doesn't have the Borderless textless showcase frame yet — using M15 (2015) Textless.");
  });

  it("a borderless textless LAND keeps the textless land frame; a borderless textless basic the full-art basics' answer", () => {
    for (const verified of [NONE, ALL]) {
      const land = imported("sld-806", verified);
      expect(land.frame_template).toBe("m15textlessland");
      // (Its own design from the start — no frame of 4.37 takes it over: 4.11.)
      expect(land.frame_match).toMatchObject({ signature: "borderless/textless", template: "m15textlessland", blockedBy: "4.11" });
      expect(land.frame_match?.onceVerified).toBeUndefined();
      expect(imported("unf-235", verified).frame_template).toBe("m15land");
    }
  });
});
