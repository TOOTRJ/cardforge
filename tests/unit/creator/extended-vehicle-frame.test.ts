import { describe, expect, it } from "vitest";
import printingsData from "../cards/fixtures/reference-printings.json";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { CROWN_REFERENCES } from "@/lib/cards/crown";
import { frameKindGateError, frameKindUpdateGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import referencesData from "@/lib/cards/frame-references.json";
import { LIST_STAMP_M15_TEMPLATES } from "@/lib/cards/list-stamp";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { frontDrawsPowerToughness } from "@/lib/cards/pt-drawn";
import { EXTENDED_CROWN, M15_COLLECTOR, M15_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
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
import {
  CC_TEMPLATES,
  EXTENDED_MASK,
  EXTENDED_VEHICLE,
  EXTENDED_VEHICLE_FRAME_FILE,
  UB_EXTENDED_MASK,
  UB_EXTENDED_VEHICLE_FRAME_FILE,
  extendedFrameFile,
  extendedVehicleRecipe,
  ubExtendedFrameFile,
} from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 4.5f's first bullet (2026-12-10) — the extended-art Vehicle in the
// regular dress (`extendedartvehicle`): the extended pack's bronze 'Vehicle
// Frame' under extendedart's bars and box with m15vehicle's brown plate, a
// stored template of its own for the cards whose subtype says Vehicle — a
// PICK (never a new card's frame), an import's landing once verified
// (tests/unit/scryfall/extended-vehicle-imports.test.ts). The Universes
// Beyond extended-art Vehicle (#906) shares its recipe.
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const keys = (...pairs: Array<[string, string]>) => new Set(pairs.map(([t, c]) => frameComboKey(t as never, c)));
const byId = (id: string) => scryfallCardSchema.parse(printings[id]);

describe("the profile", () => {
  const xv = getFrameProfile("extendedartvehicle");
  const x = getFrameProfile("extendedart");

  it("is the extended-art frame's slots with m15vehicle's toned brown plate and white digits, no see-through or artifact master", () => {
    const { pt, label, underFrameArt, artifactMasterKeys, overlays, twoColorMasters, collector, ...rest } = xv;
    const { pt: xPt, label: _label, underFrameArt: xUnder, artifactMasterKeys: xArtifact, overlays: _overlays, twoColorMasters: _pairs, collector: xCollector, ...restX } = x;
    void _label;
    void _overlays;
    void _pairs;
    expect(rest).toEqual(restX);
    expect(label).toBe("Extended Art Vehicle");
    expect(pt).toEqual({ ...xPt, plateAssetPathTemplate: "/frames/m15vehicle/pt/{color}.png", colorHex: "#ffffff" });
    // The colourless key IS the artifact frame's bars over bronze: no
    // see-through `c` with art under it, no artifact master to swap to.
    expect(xUnder).toBeDefined();
    expect(xArtifact).toEqual({ c: "a" });
    expect(underFrameArt).toBeUndefined();
    expect(artifactMasterKeys).toBeUndefined();
    // extended art's floating crown (a colourless legend's the grey C, owner
    // Round 67), m15vehicle's notch (c → a) and M15's collector line.
    expect(overlays).toEqual([EXTENDED_CROWN, { ...M15_HOLO_STAMP, keyMap: { c: "a" } }]);
    expect(xCollector).toBeUndefined();
    expect(collector).toBe(M15_COLLECTOR);
    // The split over the bronze frame (MKM #417, LCI #384, NEC #76); no hybrid.
    expect(twoColorMasters).toEqual(["split"]);
  });

  it("draws extended art's crown, the split, the oval notch and the collector line, a P/T on m15vehicle's measured plate", () => {
    const anatomy = frameAnatomyOf("extendedartvehicle");
    expect(anatomy.crown).toBe(true);
    expect(anatomy.twoColor).toEqual(["split"]);
    expect(anatomy).toMatchObject({ collector: true, stamp: true, rulesAlign: true });
    // …what extendedart draws, plus the notch and the collector line.
    expect({ ...anatomy, collector: false, stamp: false, twoColor: [] }).toEqual({ ...frameAnatomyOf("extendedart"), collector: false, stamp: false, twoColor: [] });
    expect(PLATE_INK["/frames/m15vehicle/pt/{color}.png"]).toBeDefined();
    expect(frontDrawsPowerToughness("extendedartvehicle")).toBe(true);
    // The family's sizes, the extended edges, The List's stamp, the
    // collector line's templates.
    expect(M15_FAMILY_TEMPLATES).toContain("extendedartvehicle");
    expect(EDGE_CONTRACTS.extendedartvehicle).toBe(EDGE_CONTRACTS.extendedart);
    expect(LIST_STAMP_M15_TEMPLATES).toContain("extendedartvehicle");
    expect(COLLECTOR_TEMPLATES).toContain("extendedartvehicle");
  });
});

describe("a pick, never followed", () => {
  it("is the Vehicle dress of the extended-art frame, an extended-art treatment (no skin of the artifact standard)", () => {
    expect(FRAME_TEMPLATE_SET.extendedartvehicle).toBe("extended");
    for (const variants of Object.values(TEMPLATE_SKIN_VARIANTS)) expect(variants ?? []).not.toContain("extendedartvehicle");
    expect(isSubtypeDress("extendedartvehicle")).toBe(true);
    expect(isPickOnlyDress("extendedartvehicle")).toBe(true);
    expect(subtypeDressOf("extendedartvehicle")).toBe("Vehicle");
    expect(CARD_KIND_VALUES.filter((kind) => !templateRefusesKind("extendedartvehicle", kind))).toEqual(["artifact"]);
    expect(framesForKind("artifact", EVERY).map((f) => f.template)).toContain("extendedartvehicle");
    expect(framesForKind("creature", EVERY).map((f) => f.template)).not.toContain("extendedartvehicle");
  });

  it("no card follows its subtype onto it; a card on it whose subtypes stop saying Vehicle goes back to the extended-art frame", () => {
    for (const t of FRAME_TEMPLATE_VALUES) {
      if (t === "extendedartvehicle") continue;
      expect(subtypeFrameFor(t, ["Vehicle"], () => true), t).not.toBe("extendedartvehicle");
    }
    expect(subtypeFrameFor("extendedart", ["Vehicle"])).toBe("extendedart");
    expect(subtypeFrameFor("extendedartvehicle", ["Vehicle"])).toBe("extendedartvehicle");
    expect(subtypeFrameFor("extendedartvehicle", [])).toBe("extendedart");
    expect(subtypeFrameFor("extendedartvehicle", ["Equipment"])).toBe("extendedart");
    // The extended-art frame's other dress, the Spacecraft's, is untouched.
    expect(subtypeFrameFor("extendedartstation", ["Spacecraft"])).toBe("extendedartstation");
    expect(subtypeFrameFor("extendedart", ["Spacecraft"])).toBe("extendedart");
  });

  it("its colourless key is the artifact frame: a Vehicle (an artifact) wears it", () => {
    expect(colorlessFrameFits("extendedartvehicle", "c", { cardType: "artifact", supertype: null })).toBe(true);
  });
});

describe("the server's gate", () => {
  const vehicle = { cardType: "artifact", subtypes: ["Vehicle"], title: "Reckoner Bankbuster" };
  const ring = { cardType: "artifact", subtypes: [], title: "Sol Ring" };

  it("takes a Vehicle and refuses anything else, on a save or an edit", () => {
    expect(frameKindGateError("extendedartvehicle", vehicle)).toBeNull();
    expect(frameKindGateError("extendedartvehicle", ring)).toMatch(/is for Vehicles — pick another frame\.$/);
    expect(frameKindGateError("extendedartvehicle", { cardType: "creature", subtypes: ["Vehicle"], title: "x" })).toMatch(/doesn't dress Creature cards/);
    expect(frameKindUpdateGateError({ existingTemplate: "extendedartvehicle", nextTemplate: undefined, existing: vehicle, next: ring })).toMatch(/is for Vehicles/);
    expect(frameKindUpdateGateError({ existingTemplate: "extendedart", nextTemplate: "extendedartvehicle", existing: vehicle, next: vehicle })).toBeNull();
  });
});

describe("AI and random frames (resolveGeneratedFrame)", () => {
  it("asks the AI for extended art's wide composition, as the extended-art frame does", () => {
    expect(frameArtBrief("extendedartvehicle")).toBe(frameArtBrief("extendedart"));
    expect(frameArtBrief("extendedartvehicle")).not.toBe(frameArtBrief("m15vehicle"));
  });

  const face = { cardType: "artifact", subtypes: ["Vehicle"], title: "Reckoner Bankbuster", power: "4", toughness: "4" };

  it("never draws it at random, but takes it when asked for by name", () => {
    const all = keys(["m15artifact", "c"], ["m15vehicle", "c"], ["extendedart", "c"], ["extendedartvehicle", "c"]);
    for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      expect(
        resolveGeneratedFrame({ cardType: "artifact", requested: "random", colorIdentity: [], verifiedKeys: all, face, random: () => roll }),
      ).not.toBe("extendedartvehicle");
    }
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "extendedart", colorIdentity: [], verifiedKeys: all, face })).toBe("extendedart");
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "extendedartvehicle", colorIdentity: [], verifiedKeys: all, face })).toBe("extendedartvehicle");
    // Asked for on a card that is no Vehicle: its base.
    expect(
      resolveGeneratedFrame({ cardType: "artifact", requested: "extendedartvehicle", colorIdentity: [], verifiedKeys: all, face: { cardType: "artifact", subtypes: [], title: "Sol Ring" } }),
    ).toBe("extendedart");
  });
});

describe("imports and references", () => {
  it("the import chooser offers it to a Vehicle only", () => {
    const patch = { card_type: "artifact" as const, supertype: "", subtypes_text: "Vehicle", title: "x", rules_text: "", color_identity: ["colorless" as const] };
    const input = { kind: "artifact" as const, verifiedKeys: EVERY };
    expect(frameFitsImport("extendedartvehicle", { ...input, patch })).toBe(true);
    expect(frameFitsImport("extendedartvehicle", { ...input, patch: { ...patch, subtypes_text: "Equipment" } })).toBe(false);
  });

  it("references an extended-art Vehicle in every colour (the pairs on `m`), each valid for its row", () => {
    const entry = (referencesData as unknown as Record<string, { colors: Record<string, { scryfallId: string }[] | null> }>).extendedartvehicle;
    expect(entry).toBeDefined();
    expect(Object.keys(entry!.colors)).toEqual(["w", "u", "b", "r", "g", "c", "m"]);
    for (const [colour, refs] of Object.entries(entry!.colors)) {
      expect(refs?.length ?? 0, colour).toBeGreaterThan(0);
      for (const ref of refs ?? []) {
        expect(printings[ref.scryfallId], `${colour} ${ref.scryfallId}`).toBeDefined();
        expect(validateReferenceForCombo(byId(ref.scryfallId), "extendedartvehicle", colour).errors, `${colour} ${ref.scryfallId}`).toEqual([]);
        // Never a short-box printing (NEC #49, NEO #458, SNC #438) nor a
        // triangle-stamped one.
        const card = byId(ref.scryfallId);
        expect(["nec-49", "neo-458", "snc-438"]).not.toContain(`${card.set}-${card.collector_number}`);
        expect(card.security_stamp).toBe("oval");
      }
    }
    // The crowned prints: blue, black, colourless and the two split crowns.
    expect(Object.keys(CROWN_REFERENCES.extendedartvehicle ?? {})).toEqual(["u", "b", "c", "wu", "ur"]);
  });
});

describe("the importer's recipe", () => {
  type Layer = { src: string; mask?: string; right?: string; replace?: boolean };
  const defs = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates?: unknown; plateTone?: unknown; masterPass?: unknown }>;
  const def = defs.extendedartvehicle!;
  const EXT = "img/frames/m15/new/extended";
  const INTERIOR = [EXTENDED_MASK.rules, EXTENDED_MASK.title, EXTENDED_MASK.type, EXTENDED_MASK.pinline];

  it("is the regular extended pack's bronze 'Vehicle Frame' WHOLE, the colour's interior REPLACING it through the pack's masks", () => {
    expect(EXTENDED_VEHICLE_FRAME_FILE).toBe(`${EXT}/v.png`);
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      const interior = `${EXT}/${key === "c" ? "a" : key}.png`;
      expect(def.colors[key], key).toEqual([{ src: `${EXT}/v.png` }, ...INTERIOR.map((mask) => ({ src: interior, mask, replace: true }))]);
    }
    // No seams to seal (the regular pack is opaque outside its window), no
    // plates of its own (m15vehicle's).
    expect(def.masterPass).toBeUndefined();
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
      expect(title, pair).toEqual({ src: `${EXT}/m.png`, mask: EXTENDED_MASK.title, replace: true });
      expect(type, pair).toEqual({ src: `${EXT}/m.png`, mask: EXTENDED_MASK.type, replace: true });
      expect(rules!.src).toBe(`${EXT}/${pair[0]}.png`);
      expect(rules!.right).toBe(`${EXT}/${pair[1]}.png`);
      expect(rules!.replace).toBe(true);
      expect(pinline!.mask).toBe(EXTENDED_MASK.pinline);
      expect(pinline!.right).toBe(`${EXT}/${pair[1]}.png`);
      expect(pinline!.replace).toBe(true);
      for (const layer of def.colors[pair]!) expect(layer.src, pair).not.toBe(`${EXT}/a.png`);
    }
  });

  it("is ONE recipe with the Universes Beyond extended-art Vehicle's, over each pack's files and masks", () => {
    const ub = extendedVehicleRecipe(UB_EXTENDED_VEHICLE_FRAME_FILE, ubExtendedFrameFile, UB_EXTENDED_MASK);
    for (const key of ["w", "c", "m"]) {
      expect(defs.extendedartubvehicle!.colors[key], key).toEqual(ub.layers(ubExtendedFrameFile(key === "c" ? "a" : key)));
      expect(def.colors[key], key).toEqual(EXTENDED_VEHICLE.layers(extendedFrameFile(key === "c" ? "a" : key)));
    }
    for (const pair of ["wu", "ur", "gw"]) {
      expect(defs.extendedartubvehicle!.colors[pair], pair).toEqual(ub.pairLayers(pair, "split", "artifact"));
      expect(def.colors[pair], pair).toEqual(EXTENDED_VEHICLE.pairLayers(pair, "split", "artifact"));
    }
  });
});
