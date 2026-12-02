import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/borderless-light-printings.json";
import { anatomyDefaults, frameAnatomyOf } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { M15BORDERLESSLIGHT_HOLO_STAMP, M15BORDERLESS_HOLO_STAMP, artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { CARD_KIND_VALUES, templateRefusesKind, templateSupportsKind } from "@/lib/creator/card-kinds";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import { finalizeImportMatch, withVerification } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import {
  BORDERLESS_LIGHT_BOX_PINS,
  BORDERLESS_ONE_OFF_PINS,
  BORDERLESS_TEXTLESS_UNFLAGGED_PINS,
  FRAME_SIGNATURE_KEYS,
  OTHER_DESIGN_SIGNATURES,
  UNFLAGGED_DARK_BOX_PINS,
  borderedLandingOf,
} from "@/lib/scryfall/frame-signatures";
import { publicFrameLabel } from "@/lib/frames/requested-frames";
import { isForGoodSignature } from "@/lib/frames/frame-requests";
import { frameSubstitutionFor, frameSubstitutionLabel, importFramePlan, importSubstitutionMessage } from "@/lib/creator/import-frame-choice";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printingTreatmentOffer } from "@/lib/scryfall/import-mapper";
import { frameAssetPathsFor } from "@/lib/render/card-image";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { ERA_TYPE_FRAME, FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.37 — the borderless LIGHT box (`m15borderlesslight`; owner approval
// 2026-11-30): Card Conjurer's 'Borderless' pack on the dark frame's
// geometry, light bars and box, dark ink, the colour on the pinline. An
// addition: no new card starts on it, no stored card moves, an import names
// it only for the six one-faced light-box printings, nearest, once it is
// verified in their colour. (The recipe and the published masters:
// tests/unit/frames/borderless-light.test.ts.)
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const printing = (key: string) => {
  if (!printings[key]) throw new Error(`no captured printing ${key}`);
  return scryfallCardSchema.parse(printings[key]);
};
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const NO_LIGHT = new Set([...EVERY].filter((key) => !key.startsWith("m15borderlesslight/")));

describe("a template of its own", () => {
  it("is a skin of the M15 standard in the Borderless set — never an era standard, never a default", () => {
    expect(FRAME_TEMPLATE_VALUES).toContain("m15borderlesslight");
    expect(FRAME_TEMPLATE_LABELS.m15borderlesslight).toBe("Borderless Light Box");
    expect(FRAME_TEMPLATE_SET.m15borderlesslight).toBe("borderless");
    expect(eraForTemplate("m15borderlesslight")).toBe("m15");
    expect(M15_FAMILY_TEMPLATES).toContain("m15borderlesslight");
    expect(COLLECTOR_TEMPLATES).toContain("m15borderlesslight");
    // Beside the dark frame in the M15 standard's Variations.
    const skins = TEMPLATE_SKIN_VARIANTS.m15 ?? [];
    expect(skins.indexOf("m15borderlesslight")).toBe(skins.indexOf("m15borderless") + 1);
    for (const era of Object.values(ERA_TYPE_FRAME)) expect(Object.values(era as Record<string, string>)).not.toContain("m15borderlesslight");
  });

  it("dresses what the dark frame dresses", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("m15borderlesslight", kind), kind).toBe(templateSupportsKind("m15borderless", kind));
      expect(templateRefusesKind("m15borderlesslight", kind), kind).toBe(templateRefusesKind("m15borderless", kind));
    }
  });
});

describe("the profile", () => {
  it("is the dark frame's, slot for slot, with M15's inks and plate and no set-symbol keyline", () => {
    const light = getFrameProfile("m15borderlesslight");
    const dark = getFrameProfile("m15borderless");
    const m15 = getFrameProfile("m15");
    const { label, title, type, rules, pt, setSymbolKeyline, overlays, crownMasters, twoColorMasters, nickname, ...rest } = light;
    const {
      label: darkLabel,
      title: darkTitle,
      type: darkType,
      rules: darkRules,
      pt: darkPt,
      setSymbolKeyline: darkKeyline,
      overlays: darkOverlays,
      crownMasters: darkCrown,
      twoColorMasters: darkPairs,
      nickname: darkNickname,
      ...darkRest
    } = dark;
    expect(rest).toEqual(darkRest);
    expect(label).not.toBe(darkLabel);
    // Every slot where the dark frame's is; only the ink is M15's.
    expect({ ...title, colorHex: darkTitle.colorHex }).toEqual(darkTitle);
    expect({ ...type, colorHex: darkType.colorHex }).toEqual(darkType);
    expect({ ...rules, colorHex: darkRules.colorHex }).toEqual(darkRules);
    expect(title.colorHex).toBe(m15.title.colorHex);
    expect(type.colorHex).toBe(m15.type.colorHex);
    expect(rules.colorHex).toBe(m15.rules.colorHex);
    expect(title.colorHex).not.toBe(darkTitle.colorHex);
    // M15's plate slot (the prints' light plate at M15's place), its own
    // plate set — CC's silver artifact plate under every key, M15's ink.
    expect(pt).toEqual({ ...m15.pt, plateAssetPathTemplate: "/frames/m15borderlesslight/pt/{color}.png" });
    expect(darkPt?.plateRect).not.toEqual(pt?.plateRect);
    expect(PLATE_INK["/frames/m15borderlesslight/pt/{color}.png"]).toEqual(PLATE_INK["/frames/m15artifact/pt/{color}.png"]);
    // A light bar: no keyline (the dark frame keeps its white one).
    expect(setSymbolKeyline).toBeUndefined();
    expect(darkKeyline).toBeDefined();
    // The stamp's own notch and the collector line; no crown, no pairs.
    expect(overlays).toEqual([M15BORDERLESSLIGHT_HOLO_STAMP]);
    expect(darkOverlays).toEqual([M15BORDERLESS_HOLO_STAMP]);
    expect(crownMasters).toBeUndefined();
    expect(twoColorMasters).toBeUndefined();
    expect(darkCrown).toBe(true);
    expect(darkPairs).toEqual(["split", "hybrid"]);
    // The borderless nickname plate (6.3a) hangs from the dark frame's pill
    // only: no light-box printing has a flavour name (none of the six in
    // Scryfall's `is:flavorname border:borderless`, 2026-12-02).
    expect(nickname).toBeUndefined();
    expect(darkNickname).toEqual({ floating: {} });
    expect(light.collector).toEqual(dark.collector);
    expect(artReachesCardEdge(light)).toBe(true);
    expect(EDGE_CONTRACTS.m15borderlesslight).toEqual(EDGE_CONTRACTS.m15borderless);
  });

  it("its anatomy: the stamp and the collector line as switches, no crown, no two-colour dress", () => {
    expect(frameAnatomyOf("m15borderlesslight")).toMatchObject({ crown: false, twoColor: [], stamp: true });
    expect(anatomyDefaults("m15borderlesslight")).not.toMatchObject({ crown: true });
  });

  it("the notch is the dark frame's slot, keep-out and oval over its own pieces", () => {
    const { assetPathTemplate, keys, ...slot } = M15BORDERLESSLIGHT_HOLO_STAMP;
    const { assetPathTemplate: darkPath, keys: darkKeys, ...darkSlot } = M15BORDERLESS_HOLO_STAMP;
    expect(slot).toEqual(darkSlot);
    expect(assetPathTemplate).toBe("/frames/m15borderlesslightholostamp/{key}.png");
    expect(darkPath).not.toBe(assetPathTemplate);
    expect(keys).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    expect(darkKeys).toContain("a");
  });

  it("a card warms its plate and its notch (the master is preloaded on its own)", () => {
    const card = {
      title: "Spell Pierce",
      cardType: "creature",
      colorIdentity: ["blue"],
      power: "1",
      toughness: "1",
      rarity: "rare",
      frameStyle: { template: "m15borderlesslight", finish: "regular", stamp: "auto" },
    } as unknown as CardPreviewData;
    const paths = frameAssetPathsFor(card);
    expect(paths, JSON.stringify(paths)).toEqual(expect.arrayContaining(["/frames/m15borderlesslight/pt/u.png", "/frames/m15borderlesslightholostamp/u.png"]));
  });
});

describe("imports (the registry's borderless/light-box rule)", () => {
  it("knows the rule, before the borderless frame's light-box gap", () => {
    expect(FRAME_SIGNATURE_KEYS).toContain("borderless/light-box");
    expect(FRAME_SIGNATURE_KEYS.indexOf("borderless/light-box")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("borderless/standard+light-box"));
    expect(BORDERLESS_LIGHT_BOX_PINS).toEqual({ sld: ["2387", "2388", "2389", "2390", "2391", "7080"] });
    expect(borderedLandingOf("m15borderlesslight")).toBe("m15");
  });

  it.each([
    ["sld-2387", "w"],
    ["sld-2388", "u"],
    ["sld-2389", "b"],
    ["sld-2390", "r"],
    ["sld-2391", "g"],
    ["sld-7080", "r"],
  ] as const)("%s: nearest on the borderless frame until the light box is verified in its colour, then nearest on it — landing on the bordered frame either way", (key, colour) => {
    const match = frameMatchFromScryfall(printing(key));
    expect(match).toMatchObject({ signature: "borderless/light-box", status: "nearest", template: "m15borderless", landOn: "m15", onceVerified: "m15borderlesslight", blockedBy: "4.37" });
    expect(match.onceVerifiedMatch).toBeUndefined();
    expect(withVerification(match, colour, NO_LIGHT)).toMatchObject({ status: "nearest", template: "m15borderless", landOn: "m15" });
    expect(withVerification(match, colour, EVERY)).toMatchObject({ status: "nearest", template: "m15borderlesslight", landOn: "m15", reason: match.reason });
    // Verified in ANOTHER colour only: nothing moves.
    const other = colour === "u" ? "r" : "u";
    expect(withVerification(match, colour, new Set([...NO_LIGHT, frameComboKey("m15borderlesslight", other)]))).toMatchObject({ template: "m15borderless" });
    // The patch lands on the bordered frame either way; every field the same.
    const patch = mapScryfallToFormPatch(printing(key));
    const before = finalizeImportMatch(patch, NO_LIGHT);
    const after = finalizeImportMatch(patch, EVERY);
    expect(before.frame_template).toBe("m15");
    expect(after.frame_template).toBe("m15");
    expect({ ...after, frame_match: null }).toEqual({ ...before, frame_match: null });
    // The creator offers the light box once it is verified, the dark frame before.
    expect(printingTreatmentOffer(before, NO_LIGHT)).toMatchObject({ template: "m15borderless", actionLabel: "Use Borderless" });
    expect(printingTreatmentOffer(after, EVERY)).toMatchObject({ template: "m15borderlesslight", actionLabel: "Use Borderless Light Box" });
  });

  it("every other borderless printing is untouched: the dark box keeps its rule, a light front its double-faced bodies", () => {
    for (const [key, signature] of [
      ["inr-301", "borderless/standard"],
      ["sld-722", "borderless/dfc/light"],
    ] as const) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match.signature, key).toBe(signature);
      expect(match.onceVerified, key).toBeUndefined();
      const patch = mapScryfallToFormPatch(printing(key));
      expect(finalizeImportMatch(patch, EVERY), key).toEqual(finalizeImportMatch(patch, NO_LIGHT));
      expect(printingTreatmentOffer(finalizeImportMatch(patch, EVERY), EVERY)?.template ?? null, key).not.toBe("m15borderlesslight");
    }
  });
});

describe("the light-box gap names light-box printings only (owner decision 2026-12-01, #845)", () => {
  it("the one-off designs are their own rule: 75 pins, before the borderless frame's rules, a family PipGlyph won't build — off the public request list", () => {
    expect(FRAME_SIGNATURE_KEYS).toContain("borderless/one-off");
    expect(FRAME_SIGNATURE_KEYS.indexOf("borderless/one-off")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("borderless/land"));
    expect(FRAME_SIGNATURE_KEYS.indexOf("borderless/one-off")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("borderless/standard"));
    expect(Object.values(BORDERLESS_ONE_OFF_PINS).flat()).toHaveLength(75);
    expect(Object.keys(BORDERLESS_ONE_OFF_PINS).sort()).toEqual(["ltr", "msh", "slc", "sld"]);
    // No pin is a light-box printing, the unflagged dark box or a textless card.
    for (const pins of [BORDERLESS_LIGHT_BOX_PINS, UNFLAGGED_DARK_BOX_PINS, BORDERLESS_TEXTLESS_UNFLAGGED_PINS]) {
      for (const [set, ids] of Object.entries(pins)) {
        for (const id of ids) expect(BORDERLESS_ONE_OFF_PINS[set] ?? [], `${set} ${id}`).not.toContain(id);
      }
    }
    expect(UNFLAGGED_DARK_BOX_PINS).toEqual({ frc: ["2"] });
    expect(BORDERLESS_TEXTLESS_UNFLAGGED_PINS).toEqual({ sld: ["379★", "380★"] });
    expect(isForGoodSignature("borderless/one-off")).toBe(true);
    expect(publicFrameLabel("borderless/one-off")).toBeNull();
  });

  it("its words never promise a frame: the chooser's heading, the toast and the Card step's chip", () => {
    const patch = finalizeImportMatch(mapScryfallToFormPatch(printing("sld-2663")), EVERY);
    const match = patch.frame_match!;
    expect(match).toMatchObject({ exactLabel: "One-off borderless design", forGood: true, status: "nearest" });
    // The chooser (published or not, the same words).
    for (const keys of [EVERY, NO_LIGHT, new Set<string>()]) {
      const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(printing("sld-2663")), keys), keys);
      expect(plan.mode).toBe("choose");
      if (plan.mode === "choose") {
        expect(plan.heading).toBe("This printing is a one-off design PipGlyph doesn't have — pick one of these");
        expect(plan.heading).not.toMatch(/\byet\b/);
      }
    }
    // The toast, whether the borderless frame is published or not.
    for (const available of [() => true, () => false]) {
      const toast = importSubstitutionMessage(match, "m15", available, "w");
      expect(toast).toBe("This printing is a one-off design PipGlyph doesn't have — using M15 (2015) Standard.");
      expect(toast).not.toMatch(/\byet\b/);
    }
    // The chip.
    expect(frameSubstitutionLabel(frameSubstitutionFor(match, "m15")!)).toBe("Frame substituted (imported One-off borderless design)");
  });

  it.each([
    // A Garfield card, a TMNT club card with a flavour name, the treefolk
    // drop, a Stardew Valley land, a comic-book cover, the serialized ring
    // and a Garfield Sol Ring (the artifact dress).
    ["sld-2663", "m15borderless", "m15"],
    ["sld-2370", "m15borderless", "m15"],
    ["sld-2765", "m15borderless", "m15"],
    ["sld-2801", "m15borderlessland", "m15land"],
    ["msh-389", "m15borderless", "m15"],
    ["ltr-0", "m15borderlessartifact", "m15artifact"],
    ["sld-2672", "m15borderlessartifact", "m15artifact"],
  ] as const)("%s: a one-off design, nearest on %s and landing on %s — where it always landed, whatever is ticked", (key, template, landOn) => {
    const match = frameMatchFromScryfall(printing(key));
    expect(match).toMatchObject({ signature: "borderless/one-off", status: "nearest", template, landOn, reason: "this printing is a one-off design PipGlyph doesn't have" });
    expect(match.gaps).toBeUndefined();
    expect(match.blockedBy).toBeUndefined();
    expect(match.onceVerified).toBeUndefined();
    const patch = mapScryfallToFormPatch(printing(key));
    expect(finalizeImportMatch(patch, EVERY).frame_template, key).toBe(landOn);
    expect(finalizeImportMatch(patch, NO_LIGHT).frame_template, key).toBe(landOn);
  });

  it("the Zndrsplt / Okaun thick cards are textless: the textless frame named, the borderless textless frame once verified, the landing they always had kept in both states", () => {
    expect(FRAME_SIGNATURE_KEYS.indexOf("borderless/textless/unflagged")).toBe(FRAME_SIGNATURE_KEYS.indexOf("borderless/textless") + 1);
    expect(OTHER_DESIGN_SIGNATURES.has("borderless/textless/unflagged")).toBe(true);
    const NO_BORDERLESS_TEXTLESS = new Set([...EVERY].filter((combo) => !combo.startsWith("m15borderlesstextless/")));
    for (const key of ["sld-379★", "sld-380★"]) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match, key).toMatchObject({
        signature: "borderless/textless/unflagged",
        exactLabel: "Borderless textless showcase frame",
        status: "nearest",
        template: "m15textless",
        landOn: "m15",
        onceVerified: "m15borderlesstextless",
        reason: "this printing is borderless with only its title bar and P/T plate over the art, and PipGlyph's textless frame is the black-bordered promos' (a black border and a coloured rim)",
        blockedBy: "4.37",
      });
      // Once the borderless textless frame is verified: named, nearest (no
      // type bar on these), their own design and 4.11 — landing still M15.
      const thick = "this printing's borderless textless design is its own (a thick card: its title bar and P/T plate over the art, no type bar), which PipGlyph doesn't have";
      expect(match.onceVerifiedMatch, key).toEqual({ status: "nearest", reason: thick, blockedBy: "4.11" });
      const colorKey = key === "sld-379★" ? "u" : "r";
      const after = withVerification(match, colorKey, EVERY);
      expect(after, key).toMatchObject({ template: "m15borderlesstextless", status: "nearest", landOn: "m15", reason: thick, blockedBy: "4.11" });
      const before = withVerification(match, colorKey, NO_BORDERLESS_TEXTLESS);
      expect(before, key).toMatchObject({ template: "m15textless", landOn: "m15", blockedBy: "4.37" });
      expect(finalizeImportMatch(mapScryfallToFormPatch(printing(key)), NO_BORDERLESS_TEXTLESS).frame_template, key).toBe("m15");
      const patch = mapScryfallToFormPatch(printing(key));
      expect(finalizeImportMatch(patch, EVERY).frame_template, key).toBe("m15");
      expect(finalizeImportMatch(patch, NO_LIGHT).frame_template, key).toBe("m15");
      expect(finalizeImportMatch(patch, new Set()).frame_template, key).toBe("m15");
    }
  });

  it("FRC #2, a dark box Scryfall doesn't flag inverted, is the borderless frame's own — exact, landing where it always did", () => {
    const match = frameMatchFromScryfall(printing("frc-2"));
    expect(match).toMatchObject({ signature: "borderless/standard", status: "exact", template: "m15borderless", landOn: "m15", reason: null });
    expect(match.gaps).toBeUndefined();
    const patch = mapScryfallToFormPatch(printing("frc-2"));
    expect(finalizeImportMatch(patch, EVERY).frame_template).toBe("m15");
    expect(finalizeImportMatch(patch, new Set()).frame_template).toBe("m15");
  });
});
