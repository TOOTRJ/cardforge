import { describe, expect, it } from "vitest";
import printingsData from "../cards/fixtures/reference-printings.json";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { CROWN_REFERENCES } from "@/lib/cards/crown";
import { frameKindGateError, frameKindUpdateGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import referencesData from "@/lib/cards/frame-references.json";
import { LIST_STAMP_M15_TEMPLATES } from "@/lib/cards/list-stamp";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { frontDrawsPowerToughness } from "@/lib/cards/pt-drawn";
import { EXTENDED_ART_UB_CROWN, EXTENDED_ART_UB_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import {
  CARD_KIND_VALUES,
  colorlessFrameFits,
  framesForKind,
  isPickOnlyDress,
  isSubtypeDress,
  subtypeDressOf,
  subtypeFrameFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitsImport } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS } from "@/types/card";
import { CC_TEMPLATES, UB_EXTENDED_MASK, UB_EXTENDED_VEHICLE_FRAME_FILE } from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// The 4.25 follow-up's extended-art leftover (2026-12-10) — the extended-art
// Universes Beyond Vehicle (`extendedartubvehicle`): the Universes Beyond
// Vehicle's bronze frame and brown plate in the extended dress, a stored
// template of its own for the cards whose subtype says Vehicle — a PICK
// (never a new card's frame, as no Universes Beyond frame is), an import's
// landing once verified (tests/unit/scryfall/ub-extended-vehicle-imports
// .test.ts).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const keys = (...pairs: Array<[string, string]>) => new Set(pairs.map(([t, c]) => frameComboKey(t as never, c)));
const byId = (id: string) => scryfallCardSchema.parse(printings[id]);

describe("the profile", () => {
  const ubxv = getFrameProfile("extendedartubvehicle");
  const ubx = getFrameProfile("extendedartub");

  it("is the Universes Beyond extended-art frame's slots with the Universes Beyond Vehicle's toned brown plate and white digits", () => {
    const { pt, label, colorlessPlateKey, overlays, twoColorMasters, ...rest } = ubxv;
    const { pt: ubxPt, label: _label, colorlessPlateKey: ubxPlateKey, overlays: _overlays, twoColorMasters: _pairs, ...restUbx } = ubx;
    void _label;
    void _overlays;
    void _pairs;
    expect(rest).toEqual(restUbx);
    expect(label).toBe("Extended Art Universes Beyond Vehicle");
    expect(pt).toEqual({ ...ubxPt, plateAssetPathTemplate: "/frames/m15ubvehicle/pt/{color}.png", colorHex: "#ffffff" });
    // A colourless Vehicle paints the brown plate as every other — never
    // the artifact plate the spell frame's colourless card paints.
    expect(ubxPlateKey).toBe("a");
    expect(colorlessPlateKey).toBeUndefined();
    expect(overlays).toEqual([{ ...EXTENDED_ART_UB_CROWN, keyMap: { c: "a" } }, EXTENDED_ART_UB_HOLO_STAMP]);
    // The split over the bronze frame (ACR #167 Jackdaw); no hybrid.
    expect(twoColorMasters).toEqual(["split"]);
  });

  it("draws what extendedartub draws, with the Universes Beyond Vehicle's plate (its measured keep-out) and a P/T", () => {
    // …the split dress only: no hybrid extended-art Universes Beyond Vehicle is printed.
    expect(frameAnatomyOf("extendedartubvehicle")).toEqual({ ...frameAnatomyOf("extendedartub"), twoColor: ["split"] });
    expect(PLATE_INK["/frames/m15ubvehicle/pt/{color}.png"]).toBeDefined();
    expect(frontDrawsPowerToughness("extendedartubvehicle")).toBe(true);
    // The family's sizes, the extended edges, The List's stamp — as extendedartub.
    expect(M15_FAMILY_TEMPLATES).toContain("extendedartubvehicle");
    expect(EDGE_CONTRACTS.extendedartubvehicle).toBe(EDGE_CONTRACTS.extendedartub);
    expect(LIST_STAMP_M15_TEMPLATES).toContain("extendedartubvehicle");
  });
});

describe("a pick, never followed", () => {
  it("is the Vehicle dress of the Universes Beyond extended-art frame, an extended-art treatment (no skin of the artifact standard)", () => {
    expect(FRAME_TEMPLATE_SET.extendedartubvehicle).toBe("extended");
    for (const variants of Object.values(TEMPLATE_SKIN_VARIANTS)) expect(variants ?? []).not.toContain("extendedartubvehicle");
    expect(isSubtypeDress("extendedartubvehicle")).toBe(true);
    expect(isPickOnlyDress("extendedartubvehicle")).toBe(true);
    expect(subtypeDressOf("extendedartubvehicle")).toBe("Vehicle");
    expect(CARD_KIND_VALUES.filter((kind) => !templateRefusesKind("extendedartubvehicle", kind))).toEqual(["artifact"]);
    expect(framesForKind("artifact", EVERY).map((f) => f.template)).toContain("extendedartubvehicle");
    expect(framesForKind("creature", EVERY).map((f) => f.template)).not.toContain("extendedartubvehicle");
  });

  it("no card follows its subtype onto it; a card on it whose subtypes stop saying Vehicle goes back to the Universes Beyond extended-art frame", () => {
    for (const t of FRAME_TEMPLATE_VALUES) {
      if (t === "extendedartubvehicle") continue;
      expect(subtypeFrameFor(t, ["Vehicle"], () => true), t).not.toBe("extendedartubvehicle");
    }
    expect(subtypeFrameFor("extendedartub", ["Vehicle"])).toBe("extendedartub");
    expect(subtypeFrameFor("extendedartubvehicle", ["Vehicle"])).toBe("extendedartubvehicle");
    expect(subtypeFrameFor("extendedartubvehicle", [])).toBe("extendedartub");
    expect(subtypeFrameFor("extendedartubvehicle", ["Equipment"])).toBe("extendedartub");
  });

  it("its colourless key is the artifact frame: a Vehicle (an artifact) wears it", () => {
    expect(colorlessFrameFits("extendedartubvehicle", "c", { cardType: "artifact", supertype: null })).toBe(true);
  });
});

describe("the server's gate", () => {
  const vehicle = { cardType: "artifact", subtypes: ["Vehicle"], title: "Cybership" };
  const ring = { cardType: "artifact", subtypes: [], title: "Sol Ring" };

  it("takes a Vehicle and refuses anything else, on a save or an edit", () => {
    expect(frameKindGateError("extendedartubvehicle", vehicle)).toBeNull();
    expect(frameKindGateError("extendedartubvehicle", ring)).toMatch(/is for Vehicles — pick another frame\.$/);
    expect(frameKindGateError("extendedartubvehicle", { cardType: "creature", subtypes: ["Vehicle"], title: "x" })).toMatch(/doesn't dress Creature cards/);
    expect(frameKindUpdateGateError({ existingTemplate: "extendedartubvehicle", nextTemplate: undefined, existing: vehicle, next: ring })).toMatch(/is for Vehicles/);
    expect(frameKindUpdateGateError({ existingTemplate: "extendedartub", nextTemplate: "extendedartubvehicle", existing: vehicle, next: vehicle })).toBeNull();
  });
});

describe("AI and random frames (resolveGeneratedFrame)", () => {
  const face = { cardType: "artifact", subtypes: ["Vehicle"], title: "Cybership", power: "8", toughness: "8" };

  it("never draws it at random, but takes it when asked for by name", () => {
    const all = keys(["m15artifact", "c"], ["m15vehicle", "c"], ["extendedartub", "c"], ["extendedartubvehicle", "c"]);
    for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      expect(
        resolveGeneratedFrame({ cardType: "artifact", requested: "random", colorIdentity: [], verifiedKeys: all, face, random: () => roll }),
      ).not.toBe("extendedartubvehicle");
    }
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "extendedartub", colorIdentity: [], verifiedKeys: all, face })).toBe("extendedartub");
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "extendedartubvehicle", colorIdentity: [], verifiedKeys: all, face })).toBe("extendedartubvehicle");
    // Asked for on a card that is no Vehicle: its base.
    expect(
      resolveGeneratedFrame({ cardType: "artifact", requested: "extendedartubvehicle", colorIdentity: [], verifiedKeys: all, face: { cardType: "artifact", subtypes: [], title: "Sol Ring" } }),
    ).toBe("extendedartub");
  });
});

describe("imports and references", () => {
  it("the import chooser offers it to a Vehicle only", () => {
    const patch = { card_type: "artifact" as const, supertype: "", subtypes_text: "Vehicle", title: "x", rules_text: "", color_identity: ["colorless" as const] };
    const input = { kind: "artifact" as const, verifiedKeys: EVERY };
    expect(frameFitsImport("extendedartubvehicle", { ...input, patch })).toBe(true);
    expect(frameFitsImport("extendedartubvehicle", { ...input, patch: { ...patch, subtypes_text: "Equipment" } })).toBe(false);
  });

  it("references an extended-art Universes Beyond Vehicle in every colour printed (no blue, no green), each valid for its row", () => {
    const entry = (referencesData as unknown as Record<string, { colors: Record<string, { scryfallId: string }[] | null> }>).extendedartubvehicle;
    expect(entry).toBeDefined();
    expect(Object.keys(entry!.colors).filter((k) => entry!.colors[k] === null)).toEqual(["u", "g"]);
    for (const [colour, refs] of Object.entries(entry!.colors)) {
      for (const ref of refs ?? []) {
        expect(printings[ref.scryfallId], `${colour} ${ref.scryfallId}`).toBeDefined();
        expect(validateReferenceForCombo(byId(ref.scryfallId), "extendedartubvehicle", colour).errors, `${colour} ${ref.scryfallId}`).toEqual([]);
      }
    }
    // The crowned prints: a crown per colour printed, the u|r split crown.
    expect(Object.keys(CROWN_REFERENCES.extendedartubvehicle ?? {})).toEqual(["w", "b", "r", "c", "ur"]);
  });
});

describe("the importer's recipe", () => {
  type Layer = { src: string; mask?: string; right?: string; replace?: boolean };
  const def = (CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates?: unknown; plateTone?: unknown; masterPass?: unknown }>).extendedartubvehicle!;
  const EXT = "img/frames/m15/ub/extended";
  const INTERIOR = [UB_EXTENDED_MASK.rules, UB_EXTENDED_MASK.title, UB_EXTENDED_MASK.type, UB_EXTENDED_MASK.pinline];

  it("is the pack's bronze 'Vehicle Frame' WHOLE, the colour's interior REPLACING it through the pack's masks (the extended files' shade kept, the see-through type bar never doubled)", () => {
    expect(UB_EXTENDED_VEHICLE_FRAME_FILE).toBe(`${EXT}/v.png`);
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      const interior = `${EXT}/${key === "c" ? "a" : key}.png`;
      expect(def.colors[key], key).toEqual([{ src: `${EXT}/v.png` }, ...INTERIOR.map((mask) => ({ src: interior, mask, replace: true }))]);
    }
    // extendedartub's seams sealed; no plates of its own (m15ubvehicle's).
    expect(typeof def.masterPass).toBe("function");
    expect(def.plates).toBeUndefined();
    expect(def.plateTone).toBeUndefined();
  });

  it("builds the ten split pairs over the bronze frame, gold bars — never a hybrid dress", () => {
    const pairs = Object.keys(def.colors).filter((k) => k.length === 2);
    expect(pairs).toEqual(["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]);
    expect(Object.keys(def.colors).filter((k) => k.endsWith("-h"))).toEqual([]);
    for (const pair of pairs) {
      const [frame, rules, title, type, pinline] = def.colors[pair]!;
      expect(def.colors[pair], pair).toHaveLength(5);
      expect(frame, pair).toEqual({ src: `${EXT}/v.png` });
      expect(title, pair).toEqual({ src: `${EXT}/m.png`, mask: UB_EXTENDED_MASK.title, replace: true });
      expect(type, pair).toEqual({ src: `${EXT}/m.png`, mask: UB_EXTENDED_MASK.type, replace: true });
      expect(rules!.src).toBe(`${EXT}/${pair[0]}.png`);
      expect(rules!.right).toBe(`${EXT}/${pair[1]}.png`);
      expect(rules!.replace).toBe(true);
      expect(pinline!.right).toBe(`${EXT}/${pair[1]}.png`);
      expect(pinline!.replace).toBe(true);
      for (const layer of def.colors[pair]!) expect(layer.src, pair).not.toBe(`${EXT}/a.png`);
    }
  });
});
