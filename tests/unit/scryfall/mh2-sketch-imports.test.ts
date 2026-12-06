import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/mh2-sketch-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameColorsFromScryfall, frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { FRAME_SIGNATURE_KEYS } from "@/lib/scryfall/frame-signatures";
import { importedAnatomy, normalizeAnatomy, resolveTwoColor } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { borrowedTypeWord, colorlessFrameFits, colorlessFrameReason, templateRefusesKind } from "@/lib/creator/card-kinds";
import { cardFieldsFace, frameKindGateError, frameKindUpdateGateError } from "@/lib/cards/frame-kind-gate";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.67: the Modern Horizons 2 sketch showcase's imports. The run's 54
// printings (`set:mh2 frame:showcase`, MH2 #327–380; fixtures/
// mh2-sketch-printings.json, captured from Scryfall on 2026-12-01 and trimmed
// to what the import reads): its 48 creatures, instants, sorceries,
// enchantments and artifacts take a signature of their OWN —
// `showcase/mh2/sketch` (the spell frame) or `showcase/mh2/sketch/artifact`
// (its artifact dress: the artifacts and the Artifact Creatures) — and name
// the frame once it is verified in the card's colour, exact there, nearest
// on the frame they always landed on until then. The three walkers, the
// aftermath card, the saga and the Vehicle are other sketch designs, each on
// a rule of its own: the walkers, the aftermath card and the saga on their
// sketch layouts (TODO 4.67's follow-ups), the Vehicle — no sketch Vehicle
// frame is built — NEAREST on the Vehicle frame once that is verified
// (owner 2026-12-05, the #864 answers).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const card = (key: string) => scryfallCardSchema.parse(printings[key]);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const every = (template: FrameTemplate) => new Set(KEYS.map((k) => frameComboKey(template, k)));
const SPELL = "showcase/mh2/sketch";
const ARTIFACT = "showcase/mh2/sketch/artifact";
const VEHICLE = "showcase/mh2/sketch/vehicle";
const REASON = "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet";
const STANDARDS = new Set([...every("m15"), ...every("m15artifact"), ...every("m15land")]);

const rows = Object.keys(printings).map((key) => {
  const c = card(key);
  return { key, c, match: frameMatchFromScryfall(c), colour: pickFrameColorKey(frameColorsFromScryfall(c)) };
});
const OTHER_DESIGNS = ["mh2-363", "mh2-367", "mh2-368", "mh2-376", "mh2-378", "mh2-380"];
const onFrame = rows.filter((r) => !OTHER_DESIGNS.includes(r.key));
const isArtifact = (r: { c: { type_line?: string | null } }) => /\bArtifact\b/.test(r.c.type_line ?? "");

describe("the Modern Horizons 2 sketch showcase imports", () => {
  it("covers the run: 54 printings, 48 on the frame (6 of them artifacts), every one black-bordered on the 2015 frame", () => {
    expect(rows).toHaveLength(54);
    expect(onFrame).toHaveLength(48);
    expect(onFrame.filter(isArtifact).map((r) => r.key).sort()).toEqual(["mh2-328", "mh2-341", "mh2-360", "mh2-362", "mh2-364", "mh2-379"].sort());
    for (const r of rows) expect([r.c.set, r.c.border_color, r.c.frame], r.key).toEqual(["mh2", "black", "2015"]);
  });

  it("puts both rules before the generic showcase rule — the Vehicle's before the artifact dress's", () => {
    const at = (key: string) => FRAME_SIGNATURE_KEYS.indexOf(key);
    expect(at(ARTIFACT)).toBeGreaterThan(-1);
    expect(at(SPELL)).toBe(at(ARTIFACT) + 1);
    expect(at(SPELL)).toBeLessThan(at("showcase"));
    expect(at(VEHICLE)).toBe(at(ARTIFACT) - 1);
  });

  it("names the frame once verified for every card it dresses — nearest on today's landing until then", () => {
    for (const r of onFrame) {
      const artifact = isArtifact(r);
      expect(r.match, r.key).toMatchObject({
        signature: artifact ? ARTIFACT : SPELL,
        status: "nearest",
        onceVerified: artifact ? "mh2sketchartifact" : "mh2sketch",
        onceVerifiedMatch: { status: "exact", reason: null },
        reason: REASON,
        blockedBy: "4.67",
        exactLabel: artifact ? "Modern Horizons 2 sketch showcase (artifact)" : "Modern Horizons 2 sketch showcase",
      });
      // Today's landing: the kind's M15 frame, as before.
      expect(["m15", "m15artifact"], r.key).toContain(r.match.template);
    }
  });

  it("lands the Vehicle (#378 Dermotaxi) on a rule of its own: nearest on the artifact frame as before, then NEAREST on the Vehicle frame once that is verified in its colour (c) — the ask still logged, the remix there too (owner 2026-12-05, the #864 answers)", () => {
    const DERMOTAXI = "mh2-378";
    const match = frameMatchFromScryfall(card(DERMOTAXI));
    expect(
      { signature: match.signature, status: match.status, template: match.template, onceVerified: match.onceVerified, reason: match.reason, blockedBy: match.blockedBy, exactLabel: match.exactLabel },
    ).toEqual({
      signature: VEHICLE,
      status: "nearest",
      template: "m15artifact",
      onceVerified: "m15vehicle",
      reason: "PipGlyph doesn't have the Modern Horizons 2 sketch Vehicle frame",
      blockedBy: "4.67",
      exactLabel: "Modern Horizons 2 sketch showcase (Vehicle)",
    });
    // Never exact: the Vehicle frame is a stand-in for a sketch Vehicle frame
    // that isn't built.
    expect(match.onceVerifiedMatch).toBeUndefined();
    const at = (verified: ReadonlySet<string>) => {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card(DERMOTAXI)), verified);
      const remix = remixFrameFor(mapScryfallToFormPatch(card(DERMOTAXI)), verified);
      return {
        signature: patch.frame_match?.signature,
        status: patch.frame_match?.status,
        template: patch.frame_template ?? null,
        remix: remix.ok ? remix.template : null,
        ask: frameRequestFromImport(patch, { artImported: true, source: "import", verifiedKeys: verified })?.template ?? null,
      };
    };
    const EVERYTHING = new Set([...STANDARDS, ...every("m15pw"), ...every("aftermath"), ...every("saga"), ...every("m15vehicle"), ...every("mh2sketch"), ...every("mh2sketchartifact"), ...every("mh2sketchaftermath"), ...every("mh2sketchsaga"), ...every("mh2sketchpw")]);
    // Short of the Vehicle frame's tick in colourless: where it always landed.
    const before = { signature: VEHICLE, status: "nearest", template: "m15artifact", remix: "m15artifact", ask: "m15artifact" };
    expect(at(STANDARDS)).toEqual(before);
    expect(at(new Set([...STANDARDS, frameComboKey("m15vehicle", "w")]))).toEqual(before);
    // With it: the Vehicle frame, still nearest — and still asked for.
    const after = { signature: VEHICLE, status: "nearest", template: "m15vehicle", remix: "m15vehicle", ask: "m15vehicle" };
    expect(at(new Set([...STANDARDS, frameComboKey("m15vehicle", "c")]))).toEqual(after);
    expect(at(EVERYTHING)).toEqual(after);
    // The server's kind gate lets the import's fields onto the Vehicle frame.
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card(DERMOTAXI)), EVERYTHING);
    const face = cardFieldsFace({ card_type: patch.card_type, supertype: patch.supertype, subtypes: patch.subtypes_text ? patch.subtypes_text.split(", ") : [], title: patch.title, rules_text: patch.rules_text, color_identity: patch.color_identity });
    expect(frameKindGateError("m15vehicle", face)).toBeNull();
  });

  it("is nearest until the card's colour is verified, exact once it is — and logs the ask until then", () => {
    const cases: [string, FrameTemplate, FrameTemplate][] = [
      ["mh2-330", "m15", "mh2sketch"], // Lens Flare, white
      ["mh2-337", "m15", "mh2sketch"], // Murktide Regent, blue
      ["mh2-365", "m15", "mh2sketch"], // Garth One-Eye, five colours: gold
      ["mh2-373", "m15", "mh2sketch"], // Prophetic Titan, U/R: gold
      ["mh2-328", "m15artifact", "mh2sketchartifact"], // Esper Sentinel, white Artifact Creature
      ["mh2-362", "m15artifact", "mh2sketchartifact"], // Combine Chrysalis, G/U artifact
      ["mh2-379", "m15artifact", "mh2sketchartifact"], // Kaldra Compleat, colourless
    ];
    for (const [key, landing, frame] of cases) {
      const raw = mapScryfallToFormPatch(card(key));
      const colour = pickFrameColorKey(raw.color_identity ?? []);
      const none = finalizeImportMatch(raw, STANDARDS);
      expect([none.frame_template, none.frame_match?.status], key).toEqual([landing, "nearest"]);
      expect(frameRequestFromImport(none, { artImported: true, source: "import", verifiedKeys: STANDARDS }), key).toMatchObject({ status: "nearest", template: landing });
      // Another colour ticked is not this one.
      const other = finalizeImportMatch(raw, new Set([...STANDARDS, frameComboKey(frame, colour === "w" ? "u" : "w")]));
      expect(other.frame_template, key).toBe(landing);
      const ticked = new Set([...STANDARDS, frameComboKey(frame, colour)]);
      const exact = finalizeImportMatch(raw, ticked);
      expect([exact.frame_template, exact.frame_match?.status], key).toEqual([frame, "exact"]);
      expect(frameRequestFromImport(exact, { artImported: true, source: "import", verifiedKeys: ticked }), key).toBeNull();
    }
  });

  it("keeps the printing's look: a legend's crown on, a rare's oval stamp, a two-colour card's dress (#375 the hybrid one)", () => {
    let pairs = 0;
    for (const r of onFrame) {
      const template: FrameTemplate = isArtifact(r) ? "mh2sketchartifact" : "mh2sketch";
      const patch = mapScryfallToFormPatch(r.c);
      const { style } = importedAnatomy(patch, template);
      const saved = normalizeAnatomy({ ...style, template }, template, patch.card_type ?? "creature");
      expect(saved.crown === true, r.key).toBe((r.c.frame_effects ?? []).includes("legendary"));
      expect(saved.stamp === "oval" || saved.stamp === "auto", r.key).toBe(r.c.security_stamp === "oval");
      const two = (r.c.colors ?? []).length === 2;
      if (two) pairs += 1;
      expect(saved.twoColor === true, r.key).toBe(two);
    }
    // #360–362, #364, #366, #369–375, #377.
    expect(pairs).toBe(13);
    // The hybrid printing draws the hybrid pair master; a gold-split one its pair master.
    // (The card's own colours and cost, as a saved card holds them: the
    // import's colour identity is its frame colour, `multicolor`.)
    const LETTER: Record<string, ColorIdentity> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
    const dress = (key: string, template: FrameTemplate) => {
      const c = card(key);
      const patch = mapScryfallToFormPatch(c);
      const { style } = importedAnatomy(patch, template);
      const colors = (c.colors ?? []).map((l) => LETTER[l]!);
      return resolveTwoColor(getFrameProfile(template), style, { colors, cost: c.mana_cost ?? null, cardType: patch.card_type ?? null })?.masterKey ?? null;
    };
    expect(dress("mh2-375", "mh2sketch")).toBe("bg-h");
    expect(dress("mh2-373", "mh2sketch")).toBe("ur");
    expect(dress("mh2-364", "mh2sketchartifact")).toBe("wu");
  });

  it("the frames dress the kinds the rules keep to: the spell frame no artifact, the artifact dress an Artifact Creature as an artifact", () => {
    for (const kind of ["creature", "instant", "sorcery", "enchantment"] as const) expect(templateRefusesKind("mh2sketch", kind), kind).toBe(false);
    for (const kind of ["artifact", "land", "planeswalker", "battle", "token", "saga"] as const) expect(templateRefusesKind("mh2sketch", kind), kind).toBe(true);
    for (const kind of ["artifact", "creature"] as const) expect(templateRefusesKind("mh2sketchartifact", kind), kind).toBe(false);
    for (const kind of ["instant", "sorcery", "enchantment", "land", "planeswalker"] as const) expect(templateRefusesKind("mh2sketchartifact", kind), kind).toBe(true);
    expect(borrowedTypeWord("creature", "mh2sketchartifact")).toBe("Artifact");
    expect(borrowedTypeWord("artifact", "mh2sketchartifact")).toBeNull();
  });

  it("the AI's random pool reaches the frame only once it is verified in the card's colour", () => {
    const pool = (verified: ReadonlySet<string>) => {
      const picks = new Set<string | null>();
      for (let i = 0; i < 400; i += 1) {
        picks.add(resolveGeneratedFrame({ cardType: "creature", requested: "random", colorIdentity: ["blue"], verifiedKeys: verified, random: () => i / 400 }));
      }
      return picks;
    };
    const m15 = every("m15");
    expect(pool(m15).has("mh2sketch")).toBe(false);
    expect(pool(new Set([...m15, frameComboKey("mh2sketch", "w")])).has("mh2sketch")).toBe(false);
    expect(pool(new Set([...m15, frameComboKey("mh2sketch", "u")])).has("mh2sketch")).toBe(true);
    const offered = (verified: ReadonlySet<string>) => frameChoicesForType("creature", verified).find((f) => f.template === "mh2sketch");
    expect(offered(m15)?.availableColorKeys ?? []).toEqual([]);
    expect(offered(every("mh2sketch"))?.availableColorKeys).toEqual(expect.arrayContaining(["w", "u", "b", "r", "g", "m"]));
  });

  it("the remix of a printing lands where its import does", () => {
    const esper = mapScryfallToFormPatch(card("mh2-328"));
    expect(remixFrameFor(esper, STANDARDS)).toMatchObject({ ok: true, template: "m15artifact" });
    expect(remixFrameFor(esper, new Set([...STANDARDS, frameComboKey("mh2sketchartifact", "w")]))).toMatchObject({ ok: true, template: "mh2sketchartifact" });
    const titan = mapScryfallToFormPatch(card("mh2-373"));
    expect(remixFrameFor(titan, new Set([...STANDARDS, frameComboKey("mh2sketch", "m")]))).toMatchObject({ ok: true, template: "mh2sketch" });
  });
});

// The spell frame's colourless `c` is the pack's ARTIFACT frame (the pack
// draws no colourless frame; the run's one colourless printing, #379 Kaldra
// Compleat, is an artifact): a colourless card wears it only when its words
// say Artifact — 4.25's rule (COLORLESS_ARTIFACT_FRAMES), held here with the
// `c` combo VERIFIED, so it never rests on nobody ticking it.
describe("a colourless card wears the sketch spell frame only as an artifact", () => {
  const WITH_C = new Set([...every("m15"), ...every("m15artifact"), ...every("mh2sketch")]);
  const face = (over: Record<string, unknown>) => cardFieldsFace({ card_type: "creature", supertype: null, subtypes: ["Eldrazi"], title: "Thought-Knot Seer", rules_text: "", ...over });

  it("the rule: refused for a colourless creature, instant, sorcery or enchantment; a colourless Artifact Creature and every coloured card pass", () => {
    for (const cardType of ["creature", "instant", "sorcery", "enchantment"]) {
      expect(colorlessFrameFits("mh2sketch", "c", { cardType }), cardType).toBe(false);
      expect(colorlessFrameFits("mh2sketch", "c", { cardType, supertype: "Legendary" }), cardType).toBe(false);
    }
    expect(colorlessFrameFits("mh2sketch", "c", { cardType: "creature", supertype: "Artifact" })).toBe(true);
    expect(colorlessFrameFits("mh2sketch", "c", { cardType: "creature", supertype: "Legendary Artifact" })).toBe(true);
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(colorlessFrameFits("mh2sketch", key, { cardType: "creature" }), key).toBe(true);
    // The artifact dress dresses artifacts already: its `c` takes any card it dresses.
    expect(colorlessFrameFits("mh2sketchartifact", "c", { cardType: "artifact" })).toBe(true);
    expect(colorlessFrameReason("mh2sketch")).toMatch(/only as an artifact/);
    expect(colorlessFrameReason("mh2sketchartifact")).toBeNull();
  });

  it("the server's kind gate refuses a colourless Eldrazi there (create and update) and lets a colourless Artifact Creature through", () => {
    expect(frameKindGateError("mh2sketch", face({ color_identity: [] }))).toMatch(/only as an artifact/);
    expect(frameKindGateError("mh2sketch", face({ color_identity: ["colorless"] }))).toMatch(/only as an artifact/);
    expect(frameKindGateError("mh2sketch", face({ card_type: "instant", subtypes: [], color_identity: [] }))).toMatch(/only as an artifact/);
    expect(frameKindGateError("mh2sketch", face({ color_identity: [], supertype: "Artifact" }))).toBeNull();
    expect(frameKindGateError("mh2sketch", face({ color_identity: ["blue"] }))).toBeNull();
    const artifact = face({ color_identity: [], supertype: "Artifact" });
    expect(frameKindUpdateGateError({ existingTemplate: "mh2sketch", nextTemplate: undefined, existing: artifact, next: face({ color_identity: [] }) })).toMatch(/only as an artifact/);
    expect(frameKindUpdateGateError({ existingTemplate: "mh2sketch", nextTemplate: undefined, existing: artifact, next: artifact })).toBeNull();
  });

  it("is never handed to a colourless non-artifact — by name, at random or by an own-card remix — with its `c` verified", () => {
    const pick = (cardType: "creature" | "instant", supertype: string | null, colorIdentity: string[], requested: "mh2sketch" | "random", i = 0) =>
      resolveGeneratedFrame({
        cardType,
        requested,
        colorIdentity: colorIdentity as never,
        verifiedKeys: WITH_C,
        face: { cardType, supertype, subtypes: [], title: "X", rulesText: "" },
        random: () => i / 40,
        fallback: "none",
      });
    expect(pick("creature", null, [], "mh2sketch")).toBeNull();
    expect(pick("instant", null, [], "mh2sketch")).toBeNull();
    expect(pick("creature", "Artifact", [], "mh2sketch")).toBe("mh2sketch");
    expect(pick("creature", null, ["blue"], "mh2sketch")).toBe("mh2sketch");
    for (let i = 0; i < 40; i += 1) expect(pick("creature", null, [], "random", i), String(i)).not.toBe("mh2sketch");
    const source = (over: Record<string, unknown>) =>
      ({ frame_style: { template: "mh2sketch" }, color_identity: [], card_type: "creature", supertype: "Artifact", subtypes: ["Construct"], title: "Thought Monitor", rules_text: "", ...over }) as never;
    expect(ownCardRemixFrame(source({}), WITH_C).frame_template).toBe("mh2sketch");
    expect(ownCardRemixFrame(source({ supertype: null }), WITH_C).frame_template).toBeUndefined();
  });
});
