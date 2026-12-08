import { describe, expect, it } from "vitest";
import printingsData from "../cards/fixtures/reference-printings.json";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { CROWN_REFERENCES } from "@/lib/cards/crown";
import { frameKindGateError, frameKindUpdateGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import referencesData from "@/lib/cards/frame-references.json";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { frontDrawsPowerToughness } from "@/lib/cards/pt-drawn";
import { M15UB_HOLO_STAMP, UB_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import {
  CARD_KIND_VALUES,
  framesForKind,
  isPickOnlyDress,
  isSubtypeDress,
  subtypeDressOf,
  subtypeDressReason,
  subtypeFrameFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitsImport } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS } from "@/types/card";
import { CC_TEMPLATES, UB_VEHICLE_FRAME_FILE, UB_VEHICLE_PLATE_TONE, UB_VEHICLE_PT_FILE, tonePlateRgba8 } from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 4.25 follow-up (owner approval 2026-12-07) — the Universes Beyond
// Vehicle (`m15ubvehicle`): the Vehicle frame in the Universes Beyond dress,
// a stored template of its own for the cards whose subtype says Vehicle — a
// PICK (never a new card's frame, as no Universes Beyond frame is), an
// import's landing once verified (tests/unit/scryfall/ub-vehicle-imports
// .test.ts).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const keys = (...pairs: Array<[string, string]>) => new Set(pairs.map(([t, c]) => frameComboKey(t as never, c)));
const byId = (id: string) => scryfallCardSchema.parse(printings[id]);

describe("the profile", () => {
  const ubv = getFrameProfile("m15ubvehicle");
  const uba = getFrameProfile("m15ubartifact");

  it("is the Universes Beyond artifact frame's slots with the Vehicle's one brown plate and white digits", () => {
    const { pt: ubvPt, label, ...rest } = ubv;
    const { pt: ubaPt, label: _ubaLabel, ...restUba } = uba;
    void _ubaLabel;
    expect(rest).toEqual(restUba);
    expect(label).toBe("M15 Universes Beyond Vehicle");
    expect(ubvPt).toEqual({ ...ubaPt, plateAssetPathTemplate: "/frames/m15ubvehicle/pt/{color}.png", colorHex: "#ffffff" });
    // …the Vehicle frame's plate box and ink (M15's box, white digits).
    expect(ubvPt).toEqual({ ...getFrameProfile("m15vehicle").pt, plateAssetPathTemplate: "/frames/m15ubvehicle/pt/{color}.png" });
  });

  it("draws the Universes Beyond crown, the triangle notch, the collector line and the split pairs — a colourless Vehicle's crown and notch the artifact silver", () => {
    expect(ubv.overlays).toEqual([
      { ...UB_CROWN, keyMap: { c: "a" } },
      { ...M15UB_HOLO_STAMP, keyMap: { c: "a" } },
    ]);
    expect(frameAnatomyOf("m15ubvehicle")).toEqual(frameAnatomyOf("m15ubartifact"));
    expect(ubv.twoColorMasters).toEqual(["split"]);
  });

  it("has a measured keep-out for its plate, and the frame draws a P/T", () => {
    expect(PLATE_INK["/frames/m15ubvehicle/pt/{color}.png"]).toBeDefined();
    expect(frontDrawsPowerToughness("m15ubvehicle")).toBe(true);
  });
});

describe("a pick, never followed", () => {
  it("is the Vehicle dress of the Universes Beyond artifact frame, the last variation of the artifact standard", () => {
    expect(FRAME_TEMPLATE_SET.m15ubvehicle).toBe("m15");
    expect(TEMPLATE_SKIN_VARIANTS.m15artifact?.at(-1)).toBe("m15ubvehicle");
    expect(isSubtypeDress("m15ubvehicle")).toBe(true);
    expect(isPickOnlyDress("m15ubvehicle")).toBe(true);
    expect(subtypeDressOf("m15ubvehicle")).toBe("Vehicle");
    expect(subtypeDressReason("m15ubvehicle")).toBe("The Universes Beyond Vehicle frame is for Vehicles");
    expect(CARD_KIND_VALUES.filter((kind) => !templateRefusesKind("m15ubvehicle", kind))).toEqual(["artifact"]);
    expect(framesForKind("artifact", EVERY).map((f) => f.template)).toContain("m15ubvehicle");
    expect(framesForKind("creature", EVERY).map((f) => f.template)).not.toContain("m15ubvehicle");
  });

  it("no card follows its subtype onto it; a card on it whose subtypes stop saying Vehicle goes back to the Universes Beyond artifact frame", () => {
    for (const t of FRAME_TEMPLATE_VALUES) {
      if (t === "m15ubvehicle") continue;
      expect(subtypeFrameFor(t, ["Vehicle"], () => true), t).not.toBe("m15ubvehicle");
    }
    // The two frames a new Vehicle could be on keep their answers.
    expect(subtypeFrameFor("m15artifact", ["Vehicle"])).toBe("m15vehicle");
    expect(subtypeFrameFor("m15ubartifact", ["Vehicle"])).toBe("m15ubartifact");
    expect(subtypeFrameFor("m15ubvehicle", ["Vehicle"])).toBe("m15ubvehicle");
    expect(subtypeFrameFor("m15ubvehicle", [])).toBe("m15ubartifact");
    expect(subtypeFrameFor("m15ubvehicle", ["Equipment"])).toBe("m15ubartifact");
  });
});

describe("the server's gate", () => {
  const vehicle = { cardType: "artifact", subtypes: ["Vehicle"], title: "The Lunar Whale" };
  const ring = { cardType: "artifact", subtypes: [], title: "Sol Ring" };

  it("takes a Vehicle and refuses anything else, on a save or an edit", () => {
    expect(frameKindGateError("m15ubvehicle", vehicle)).toBeNull();
    expect(frameKindGateError("m15ubvehicle", ring)).toBe("The Universes Beyond Vehicle frame is for Vehicles — pick another frame.");
    expect(frameKindGateError("m15ubvehicle", { cardType: "creature", subtypes: ["Vehicle"], title: "x" })).toMatch(/doesn't dress Creature cards/);
    expect(frameKindUpdateGateError({ existingTemplate: "m15ubvehicle", nextTemplate: undefined, existing: vehicle, next: ring })).toBe(
      "The Universes Beyond Vehicle frame is for Vehicles — pick another frame.",
    );
    expect(frameKindUpdateGateError({ existingTemplate: "m15ubartifact", nextTemplate: "m15ubvehicle", existing: vehicle, next: vehicle })).toBeNull();
  });
});

describe("AI and random frames (resolveGeneratedFrame)", () => {
  const face = { cardType: "artifact", subtypes: ["Vehicle"], title: "Cargo Ship", power: "2", toughness: "3" };

  it("never draws it at random — a new Vehicle lands on the Vehicle frame — but takes it when asked for by name", () => {
    const all = keys(["m15artifact", "c"], ["m15vehicle", "c"], ["m15ubartifact", "c"], ["m15ubvehicle", "c"]);
    for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      expect(
        resolveGeneratedFrame({ cardType: "artifact", requested: "random", colorIdentity: [], verifiedKeys: all, face, random: () => roll }),
      ).not.toBe("m15ubvehicle");
    }
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "m15artifact", colorIdentity: [], verifiedKeys: all, face })).toBe("m15vehicle");
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "m15ubartifact", colorIdentity: [], verifiedKeys: all, face })).toBe("m15ubartifact");
    expect(resolveGeneratedFrame({ cardType: "artifact", requested: "m15ubvehicle", colorIdentity: [], verifiedKeys: all, face })).toBe("m15ubvehicle");
    // Asked for on a card that is no Vehicle: its base.
    expect(
      resolveGeneratedFrame({ cardType: "artifact", requested: "m15ubvehicle", colorIdentity: [], verifiedKeys: all, face: { cardType: "artifact", subtypes: [], title: "Sol Ring" } }),
    ).toBe("m15ubartifact");
  });
});

describe("imports and references", () => {
  it("the import chooser offers it to a Vehicle only", () => {
    const patch = { card_type: "artifact" as const, supertype: "", subtypes_text: "Vehicle", title: "x", rules_text: "", color_identity: ["colorless" as const] };
    const input = { kind: "artifact" as const, verifiedKeys: EVERY };
    expect(frameFitsImport("m15ubvehicle", { ...input, patch })).toBe(true);
    expect(frameFitsImport("m15ubvehicle", { ...input, patch: { ...patch, subtypes_text: "Equipment" } })).toBe(false);
  });

  it("references a plain Universes Beyond Vehicle in every colour but green (none printed), each valid for its row", () => {
    const entry = (referencesData as unknown as Record<string, { colors: Record<string, { scryfallId: string }[] | null> }>).m15ubvehicle;
    expect(entry).toBeDefined();
    expect(Object.keys(entry!.colors).filter((k) => entry!.colors[k] === null)).toEqual(["g"]);
    for (const [colour, refs] of Object.entries(entry!.colors)) {
      for (const ref of refs ?? []) {
        expect(printings[ref.scryfallId], `${colour} ${ref.scryfallId}`).toBeDefined();
        expect(validateReferenceForCombo(byId(ref.scryfallId), "m15ubvehicle", colour).errors, `${colour} ${ref.scryfallId}`).toEqual([]);
      }
    }
    // The crowned prints: a crown per colour printed, the u|r split crown.
    expect(Object.keys(CROWN_REFERENCES.m15ubvehicle ?? {})).toEqual(["w", "u", "b", "r", "c", "ur"]);
  });
});

describe("the importer's recipe", () => {
  type Layer = { src: string; mask?: string; right?: string };
  const def = (CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates: Record<string, string>; plateTone?: unknown }>).m15ubvehicle!;
  const NEW = "img/frames/m15/new";
  const UB = `${NEW}/ub`;

  it("is m15vehicle's recipe over the Universes Beyond files: the pack's bronze frame through the Border and Frame masks, the colour's interior on top", () => {
    expect(UB_VEHICLE_FRAME_FILE).toBe(`${UB}/v.png`);
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      const interior = `${UB}/${key === "c" ? "a" : key}.png`;
      expect(def.colors[key], key).toEqual([
        { src: `${UB}/v.png`, mask: `${NEW}/border.png` },
        { src: `${UB}/v.png`, mask: `${NEW}/frame.png` },
        { src: interior, mask: `${NEW}/rules.png` },
        { src: interior, mask: `${NEW}/title.png` },
        { src: interior, mask: `${NEW}/type.png` },
        { src: interior, mask: `${NEW}/pinline.png` },
      ]);
    }
  });

  it("builds the ten split pairs over the bronze frame, gold bars — never a hybrid dress", () => {
    const pairs = Object.keys(def.colors).filter((k) => k.length === 2);
    expect(pairs).toEqual(["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]);
    expect(Object.keys(def.colors).filter((k) => k.endsWith("-h"))).toEqual([]);
    for (const pair of pairs) {
      const [border, frame, rules, title, type, pinline] = def.colors[pair]!;
      expect(border, pair).toEqual({ src: `${UB}/v.png`, mask: `${NEW}/border.png` });
      expect(frame, pair).toEqual({ src: `${UB}/v.png`, mask: `${NEW}/frame.png` });
      expect(title!.src).toBe(`${UB}/m.png`);
      expect(type!.src).toBe(`${UB}/m.png`);
      expect(rules!.src).toBe(`${UB}/${pair[0]}.png`);
      expect(rules!.right).toBe(`${UB}/${pair[1]}.png`);
      expect(pinline!.right).toBe(`${UB}/${pair[1]}.png`);
      for (const layer of def.colors[pair]!) expect(layer.src, pair).not.toBe(`${UB}/a.png`);
    }
  });

  it("writes the pack's ONE brown plate under every colour key, toned onto the prints with its hue kept", () => {
    expect(UB_VEHICLE_PT_FILE).toBe("img/frames/m15/ub/pt/v.png");
    expect(new Set(Object.values(def.plates))).toEqual(new Set([UB_VEHICLE_PT_FILE]));
    expect(Object.keys(def.plates).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    expect(def.plateTone).toBe(UB_VEHICLE_PLATE_TONE);
    // Card Conjurer's face (73 / 43 / 21) lands within 3 of the prints'
    // median (92 / 58 / 37, 27 digital printings); hue kept, alpha untouched.
    const px = Buffer.from([73, 43, 21, 255, 73, 43, 21, 128]);
    tonePlateRgba8(px, UB_VEHICLE_PLATE_TONE);
    for (const [i, want] of [92, 58, 37].entries()) expect(Math.abs(px[i]! - want), `channel ${i}`).toBeLessThanOrEqual(3);
    expect(px[0]).toBeGreaterThan(px[1]!);
    expect(px[1]).toBeGreaterThan(px[2]!);
    expect([px[3], px[7]]).toEqual([255, 128]);
  });
});
