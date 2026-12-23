import { describe, expect, it } from "vitest";
import printingsData from "../scryfall/fixtures/tdm-clan-printings.json";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { inkWashPieces } from "@/lib/cards/ink-wash";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { TDM_CLAN_BODY_TOP_PX, TDM_CLAN_INK_WASH } from "@/lib/cards/tdm-clan";
import {
  SET_SYMBOL_KEYLINE,
  SET_SYMBOL_KEYLINE_BLACK,
  SOURCE_MATERIAL_HOLO_STAMP,
  TDM_CLAN_NAME_SHADOW,
  artReachesCardEdge,
  getFrameProfile,
  profileOffersRulesAlign,
  setSymbolKeylineOf,
} from "@/lib/cards/template-layout";
import { RULES_SIZE_PX, rulesPxToPct } from "@/lib/cards/typography";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { framesForKind, templateRefusesKind } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { importFramePlan, importSubstitutionMessage } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printingTreatmentOffer } from "@/lib/scryfall/import-mapper";
import { H as BUILD_H, W as BUILD_W, buildTdmClanMaster } from "@/scripts/lib/tdm-clan.mjs";
import { FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.36 part B — the Tarkir: Dragonstorm clan showcase (owner
// 2026-12-22: "start the Tarkir clan showcase"): the template, its kinds,
// its profile (the art to the top and side edges fading into a black body,
// plain white text with no stroke, the ink wash both renderers draw), and
// the import of all 50 printings (tests/unit/scryfall/fixtures/
// tdm-clan-printings.json, real printings captured from Scryfall 2026-12-22)
// before and after the frame is verified — the match names it, the import
// lands by kind until it is verified in the card's colour and ON it after,
// exact. An addition: no layout bump, no sweep, no badge. (The masters:
// tests/unit/frames/tdm-clan.test.ts; the wash: tests/unit/cards/ink-wash
// .test.ts; the bake: the visual and parity cases.)
// ---------------------------------------------------------------------------

const T: FrameTemplate = "tdmclan";
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
type PrintingKey = keyof typeof printingsData;
const printing = (key: PrintingKey): ScryfallCard => scryfallCardSchema.parse(printingsData[key]);
const KEYS_OF = Object.keys(printingsData) as PrintingKey[];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const WITHOUT = new Set([...ALL].filter((k) => !k.startsWith(`${T}/`)));
const NONE = new Set<string>();
const every = (template: string) => KEYS.map((k) => frameComboKey(template, k));

describe("the template", () => {
  it("is a new template in the Tarkir: Dragonstorm set after the ghostfire walker, in the M15 family, with the collector line", () => {
    expect(FRAME_TEMPLATE_VALUES).toContain(T);
    expect(FRAME_TEMPLATE_LABELS[T]).toBe("Clan Showcase");
    expect(FRAME_TEMPLATE_SET[T]).toBe("tarkir");
    expect(FRAME_TEMPLATE_VALUES.indexOf(T)).toBe(FRAME_TEMPLATE_VALUES.indexOf("tarkirghostfirepwtall") + 1);
    expect(M15_FAMILY_TEMPLATES).toContain(T);
    expect(COLLECTOR_TEMPLATES).toContain(T);
  });

  it("dresses what its prints are — creatures, instants, sorceries, enchantments and artifacts — never a land, walker, saga, battle, token or emblem", () => {
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact"] as const) expect(templateRefusesKind(T, kind), kind).toBe(false);
    for (const kind of ["land", "token", "planeswalker", "battle", "saga", "emblem"] as const) expect(templateRefusesKind(T, kind), kind).toBe(true);
  });

  it("is a Variations pick under the showcase treatments, never a kind's standard — offered in a colour once it is verified there", () => {
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact"] as const) {
      const choice = framesForKind(kind, ALL).find((c) => c.template === T);
      expect(choice?.group, kind).toBe("showcase");
      expect(choice?.availableColorKeys, kind).toEqual(expect.arrayContaining(KEYS));
      expect(framesForKind(kind, WITHOUT).find((c) => c.template === T)?.availableColorKeys ?? [], kind).toEqual([]);
    }
    expect(framesForKind("land", ALL).map((c) => c.template)).not.toContain(T);
  });

  it("is NOT edge to edge — its window is wider than tall (the Avatar elemental's rule): its art to the top and sides, the body from row 1176", () => {
    expect(artReachesCardEdge(getFrameProfile(T))).toBe(false);
    expect(EDGE_CONTRACTS[T]).toEqual({
      top: { kind: "art" },
      right: { kind: "art", except: [[56, 100]] },
      bottom: { kind: "bar", depthPct: 44 },
      left: { kind: "art", except: [[56, 100]] },
    });
    // The contract's depth is the body's: 2100 − 1176 = 924 px = 44 %H.
    expect(((2100 - TDM_CLAN_BODY_TOP_PX) / 2100) * 100).toBeCloseTo(44, 6);
  });
});

describe("the profile", () => {
  const p = getFrameProfile(T);
  const dark = getFrameProfile("m15borderless");

  it("runs the art from the card's top edge to the body's first row — the build's row — with the art-window check's 0.05 %", () => {
    expect([BUILD_W, BUILD_H]).toEqual([1500, 2100]);
    const master = buildTdmClanMaster();
    const alphaAt = (y: number) => master[(y * BUILD_W + 750) * 4 + 3];
    expect([alphaAt(TDM_CLAN_BODY_TOP_PX - 1), alphaAt(TDM_CLAN_BODY_TOP_PX)]).toEqual([0, 255]);
    expect(p.artSlot.topPct).toBe(0);
    expect(p.artSlot.leftPct).toBe(0);
    expect(p.artSlot.widthPct).toBe(100);
    expect(p.artSlot.heightPct).toBeGreaterThanOrEqual((TDM_CLAN_BODY_TOP_PX / 2100) * 100 + 0.05);
    expect((p.artSlot.heightPct / 100) * 2100).toBeLessThan(TDM_CLAN_BODY_TOP_PX + 4);
  });

  it("draws the ink wash: the art faded into the body over the 256 px above it, the ground behind the name", () => {
    expect(p.inkWash).toBe(TDM_CLAN_INK_WASH);
    expect(TDM_CLAN_INK_WASH.bottom.toPx).toBe(TDM_CLAN_BODY_TOP_PX);
    const pieces = inkWashPieces(p.inkWash);
    expect(pieces.map((piece) => piece.kind)).toEqual(["top", "bottom"]);
    const px = (piece: (typeof pieces)[number]) => [
      (piece.rect.leftPct / 100) * 1500,
      (piece.rect.topPct / 100) * 2100,
      (piece.rect.widthPct / 100) * 1500,
      (piece.rect.heightPct / 100) * 2100,
    ];
    expect(px(pieces[0]!).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 0, 1500, 420]);
    expect(px(pieces[1]!).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 920, 1500, 260]);
    // No other frame draws one.
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).inkWash)).toEqual([T]);
  });

  it("keeps the dark borderless frame's name, cost and type slots — the M15 family's sizes — the name plain white with one soft drop shadow, no stroke", () => {
    const { shadowCss, ...title } = p.title;
    const { shadowCss: _darkShadow, ...darkTitle } = dark.title;
    void _darkShadow;
    expect(title).toEqual(darkTitle);
    expect(shadowCss).toBe(TDM_CLAN_NAME_SHADOW);
    // ONE blurred layer (both renderers draw it as CSS), in card-width px.
    expect(TDM_CLAN_NAME_SHADOW.split(",")).toHaveLength(4);
    expect(TDM_CLAN_NAME_SHADOW).toMatch(/cqw/);
    expect(p.type).toEqual(dark.type);
    expect([p.costSizePct, p.costDy, p.costDx]).toEqual([dark.costSizePct, dark.costDy, dark.costDx]);
    for (const slot of [p.title, p.type, p.rules, p.pt!]) expect(slot.outline).toBeUndefined();
    expect([p.title.colorHex, p.type.colorHex, p.rules.colorHex, p.pt?.colorHex]).toEqual(["#ffffff", "#ffffff", "#ffffff", "#ffffff"]);
  });

  it("rings a rare's and a mythic's set symbol in black on the body (print draws no ring), a common's in white", () => {
    expect(setSymbolKeylineOf(p, "common")).toBe(SET_SYMBOL_KEYLINE);
    expect(setSymbolKeylineOf(p, null)).toBe(SET_SYMBOL_KEYLINE);
    for (const rarity of ["uncommon", "rare", "mythic"] as const) expect(setSymbolKeylineOf(p, rarity), rarity).toBe(SET_SYMBOL_KEYLINE_BLACK);
  });

  it("sets the rules at 76 px, centred, in M15's column on the body — 1329 → 1923 — with M15's margins, and offers the centred alignment", () => {
    const hd = (pct: number, side: number) => Math.round((pct / 100) * side * 1000) / 1000;
    expect([hd(p.rules.rect.leftPct, 1500), hd(p.rules.rect.topPct, 2100), hd(p.rules.rect.leftPct + p.rules.rect.widthPct, 1500), hd(p.rules.rect.topPct + p.rules.rect.heightPct, 2100)]).toEqual([127.5, 1329, 1372.5, 1923]);
    expect(p.rules.padPx).toEqual({ x: 4, y: 0 });
    expect(p.rules.sizePct).toBe(rulesPxToPct(RULES_SIZE_PX.standard));
    expect(p.rules.vAlign).toBe("center");
    expect(profileOffersRulesAlign(p)).toBe(true);
    // Under the type line, above the collector line.
    expect(hd(p.rules.rect.topPct, 2100)).toBeGreaterThan(TDM_CLAN_BODY_TOP_PX + 100);
  });

  it("sets the P/T with no plate on the body, white, in the rules' face at 84 px — print's place (baseline 1953, centred on x 1288)", () => {
    const pt = p.pt!;
    expect(pt.plateAssetPathTemplate).toBeUndefined();
    expect(pt.font).toBe("body");
    expect(pt.sizePct).toBe(84 / 1500);
    const left = (pt.rect.leftPct / 100) * 1500;
    const width = (pt.rect.widthPct / 100) * 1500;
    expect(left + width / 2).toBeCloseTo(1288, 6);
    expect((pt.rect.topPct / 100) * 2100).toBeCloseTo(1886, 6);
    expect(((pt.rect.topPct + pt.rect.heightPct) / 100) * 2100).toBeCloseTo(1978, 6);
  });

  it("no crown, no pairs, no nickname plate; the source-material frame's stamp notch (by reference) and the collector line opt-in", () => {
    expect(p.crownMasters).toBeFalsy();
    expect(p.twoColorMasters).toBeUndefined();
    expect(p.nickname).toBeUndefined();
    expect(p.overlays).toEqual([SOURCE_MATERIAL_HOLO_STAMP]);
    expect(p.collector).toBeDefined();
    expect(frameAnatomyOf(T)).toMatchObject({ crown: false, twoColor: [], collector: true, stamp: true });
  });
});

describe("the import of the clan printings", () => {
  const imported = (key: PrintingKey, verified: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(printing(key)), verified);
  const isArtifact = (key: PrintingKey) => /^Artifact\b/.test(printing(key).type_line ?? "");

  it("holds all fifty printings: borderless, the 2015 frame, the oval stamp, no land, no two-colour card", () => {
    expect(KEYS_OF).toHaveLength(50);
    expect(KEYS_OF[0]).toBe("tdm-327");
    expect(KEYS_OF[49]).toBe("tdm-376");
    for (const key of KEYS_OF) {
      const card = printing(key);
      expect([card.border_color, card.frame, card.security_stamp], key).toEqual(["borderless", "2015", "oval"]);
      expect(card.type_line, key).not.toMatch(/\bLand\b/);
      expect([1, 3], key).toContain((card.colors ?? []).length);
    }
    // The two artifacts: #343 Cori-Steel Cutter and #347 Herd Heirloom (both on M15's
    // artifact landing until the frame is verified).
    expect(KEYS_OF.filter(isArtifact)).toEqual(["tdm-343", "tdm-347"]);
  });

  it("names the frame once verified — nearest on the borderless frame until then, landing by kind", () => {
    for (const key of KEYS_OF) {
      const artifact = isArtifact(key);
      expect(frameMatchFromScryfall(printing(key)), key).toMatchObject({
        signature: "showcase/tdm/clan",
        status: "nearest",
        template: artifact ? "m15borderlessartifact" : "m15borderless",
        landOn: artifact ? "m15artifact" : "m15",
        onceVerified: T,
        blockedBy: "4.36",
      });
    }
  });

  it("lands by kind where it isn't verified — main's landing — and ON the frame, exact, once it is", () => {
    for (const key of KEYS_OF) {
      const landing = isArtifact(key) ? "m15artifact" : "m15";
      for (const verified of [NONE, WITHOUT]) {
        const patch = imported(key, verified);
        expect(patch.frame_template, key).toBe(landing);
        expect(patch.frame_match?.status, key).toBe("nearest");
      }
      const patch = imported(key, ALL);
      expect(patch.frame_template, key).toBe(T);
      expect(patch.frame_match, key).toMatchObject({ status: "exact", template: T });
      expect(patch.frame_match?.landOn, key).toBeUndefined();
      expect(patch.frame_match?.onceVerified, key).toBeUndefined();
    }
  });

  it("in the card's own colour only: a gold printing waits for the gold key, a mono one for its own", () => {
    const only = (key: string) => new Set([...WITHOUT, frameComboKey(T, key)]);
    // TDM #327 Anafenza (white), #352 (three colours: the gold key).
    expect(imported("tdm-327", only("w")).frame_template).toBe(T);
    expect(imported("tdm-327", only("u")).frame_template).toBe("m15");
    expect(imported("tdm-352", only("m")).frame_template).toBe(T);
    expect(imported("tdm-352", only("w")).frame_template).toBe("m15");
  });

  it("opens no chooser and says nothing once exact; until then main's chooser, toast and Borderless offer", () => {
    for (const key of ["tdm-327", "tdm-330", "tdm-343", "tdm-374"] as const) {
      const after = imported(key, ALL);
      expect(importFramePlan(after, ALL, after.frame_template ?? undefined).mode, key).toBe("none");
      expect(importSubstitutionMessage(after.frame_match, T, () => true, "w"), key).toBeNull();
      const before = imported(key, WITHOUT);
      const plan = importFramePlan(before, WITHOUT, before.frame_template ?? undefined);
      expect(plan.mode, key).toBe("choose");
      if (plan.mode === "choose") expect(plan.options.map((o) => o.template), key).not.toContain(T);
      expect(importSubstitutionMessage(before.frame_match, before.frame_template!, () => true, "w"), key).toBeTruthy();
      expect(printingTreatmentOffer(before, WITHOUT)?.template, key).toBe(isArtifact(key) ? "m15borderlessartifact" : "m15borderless");
    }
  });

  it("the AI deck remix lands where the import lands", () => {
    for (const key of ["tdm-327", "tdm-343", "tdm-354"] as const) {
      const card = printing(key);
      const remix = (verified: ReadonlySet<string>) => {
        const out = scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified);
        if (!out.ok) throw new Error(`${key}: ${out.error}`);
        return out.mechanics.frame_template;
      };
      expect(remix(ALL), key).toBe(T);
      expect(remix(WITHOUT), key).toBe(isArtifact(key) ? "m15artifact" : "m15");
    }
  });

  it("leaves its neighbours alone: the draconic run (#292–326) and the ghostfire run keep their own rules", () => {
    const neighbour = (cn: string, extra: Record<string, unknown> = {}) =>
      frameMatchFromScryfall(scryfallCardSchema.parse({ ...printingsData["tdm-328"], id: `n-${cn}`, collector_number: cn, ...extra })).signature;
    expect(neighbour("326")).not.toBe("showcase/tdm/clan");
    expect(neighbour("377")).not.toBe("showcase/tdm/clan");
    expect(neighbour("327")).toBe("showcase/tdm/clan");
    expect(neighbour("376")).toBe("showcase/tdm/clan");
    // A black-bordered printing of the same number is no clan showcase.
    expect(neighbour("330", { border_color: "black" })).not.toBe("showcase/tdm/clan");
  });
});

describe("the AI's frames", () => {
  it("the random pool reaches the frame only once it is verified in the card's colour; never a land", () => {
    const pool = (verified: ReadonlySet<string>, cardType: "creature" | "land" = "creature") => {
      const picks = new Set<string | null>();
      for (let i = 0; i < 400; i += 1) {
        picks.add(resolveGeneratedFrame({ cardType, requested: "random", colorIdentity: ["red"], verifiedKeys: verified, random: () => i / 400 }));
      }
      return picks;
    };
    const m15 = new Set([...every("m15"), ...every("m15land")]);
    expect(pool(m15).has(T)).toBe(false);
    expect(pool(new Set([...m15, frameComboKey(T, "w")])).has(T)).toBe(false);
    expect(pool(new Set([...m15, frameComboKey(T, "r")])).has(T)).toBe(true);
    expect(pool(new Set([...m15, ...every(T)]), "land").has(T)).toBe(false);
    const offered = (verified: ReadonlySet<string>) => frameChoicesForType("creature", verified).find((f) => f.template === T);
    expect(offered(m15)?.availableColorKeys ?? []).toEqual([]);
    expect(offered(new Set(every(T)))?.availableColorKeys).toEqual(expect.arrayContaining(KEYS));
  });
});
