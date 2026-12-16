import { describe, expect, it } from "vitest";
import {
  DUNGEON_ENTRY_VALUES,
  KIND_PICKER_KINDS,
  firstAvailableFrame,
  frameColorKeyForKind,
  framesForKind,
  isExclusiveKind,
  kindFromCard,
  kindHasAvailableFrame,
  kindHidesRarity,
  templateRefusesKind,
  CARD_KIND_VALUES,
} from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { frameMasterKey } from "@/components/cards/frame-layer";
import { frameGateColors } from "@/lib/cards/part-color";
import { applyFrameAnatomyPatch, normalizeAnatomy, storedAnatomyOf } from "@/lib/cards/anatomy";
import { cardPageName, cardTypeHasRarity, withEmblemShape, withEmblemUpdateShape } from "@/lib/cards/emblem";
import { buildTypeLine, showsPowerToughness } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { frameGateError } from "@/lib/cards/frame-availability";

/** The save's frame gate as the card actions call it (frameGateError over
 *  frameGateColors). */
const cardGateError = (template: string, style: { dungeonTone?: "stone" | "slate" | "moss" | "amethyst" }, verified: ReadonlySet<string>) =>
  frameGateError(template, frameGateColors(template, style, ["colorless"]), verified, { cardType: "dungeon" });

// ---------------------------------------------------------------------------
// TODO 4.86 PR 1 — the dungeon as a kind, a template and a stored card:
//   • its own chip (owner Q1), exclusive both ways, rarity hidden, entered
//     colourless with no cost / supertype / stats;
//   • the tone (Q5): frame data, `frame_style.dungeonTone`, painted and
//     gated in its key (stone c, slate u, moss g, amethyst b), the card
//     colourless; kept only on the dungeon frame, "stone" never stored;
//   • the emblem's fixed fields on every save, no rarity on its page, its
//     page named after itself, "Dungeon" as its (unprinted) type line.
// ---------------------------------------------------------------------------

const ALL_TONES = ["c", "u", "g", "b"].map((k) => frameComboKey("dungeon", k));

describe("the dungeon kind (owner decision Q1)", () => {
  it("is a chip of its own in the kind picker, and its card type maps to it", () => {
    expect(KIND_PICKER_KINDS).toContain("dungeon");
    expect(CARD_KIND_VALUES).toContain("dungeon");
    expect(kindFromCard("dungeon", "dungeon")).toBe("dungeon");
    expect(kindFromCard("dungeon", null)).toBe("dungeon");
  });
  it("wears the dungeon frame alone, and the frame dresses nothing else", () => {
    expect(isExclusiveKind("dungeon")).toBe(true);
    expect(framesForKind("dungeon", new Set(ALL_TONES)).map((f) => f.template)).toEqual(["dungeon"]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      expect(templateRefusesKind(t, "dungeon"), t).toBe(t !== "dungeon");
    }
    for (const kind of CARD_KIND_VALUES) {
      expect(templateRefusesKind("dungeon", kind), kind).toBe(kind !== "dungeon");
    }
  });
  it("lights its chip once a tone is verified; its tones are its available keys", () => {
    expect(kindHasAvailableFrame("dungeon", new Set())).toBe(false);
    expect(kindHasAvailableFrame("dungeon", new Set([frameComboKey("dungeon", "g")]))).toBe(true);
    expect(firstAvailableFrame("dungeon", new Set(ALL_TONES))?.availableColorKeys).toEqual(["u", "b", "g", "c"]);
  });
  it("hides the rarity chips and enters colourless, common, with no cost, supertype, subtype or stats", () => {
    expect(kindHidesRarity("dungeon")).toBe(true);
    expect(DUNGEON_ENTRY_VALUES).toEqual({
      color_identity: ["colorless"],
      cost: "",
      supertype: "",
      subtypes_text: "",
      power: "",
      toughness: "",
      loyalty: "",
      defense: "",
      rarity: "common",
      deck_id: "",
    });
    expect(frameColorKeyForKind("dungeon", "r")).toBe("c");
  });
});

describe("the tone (owner decision Q5)", () => {
  const profile = getFrameProfile("dungeon");
  it("picks the master the frame paints — never the card's colour", () => {
    expect(frameMasterKey(profile, ["colorless"], { cardType: "dungeon" }, {})).toBe("c");
    expect(frameMasterKey(profile, ["colorless"], { cardType: "dungeon" }, { dungeonTone: "slate" })).toBe("u");
    expect(frameMasterKey(profile, ["red"], { cardType: "dungeon" }, { dungeonTone: "moss" })).toBe("g");
    expect(frameMasterKey(profile, ["colorless"], { cardType: "dungeon" }, { dungeonTone: "amethyst" })).toBe("b");
    // Any other frame ignores the key.
    expect(frameMasterKey(getFrameProfile("m15"), ["red"], { cardType: "creature" }, { dungeonTone: "moss" })).toBe("r");
  });
  it("is the colour the frame is gated in", () => {
    expect(frameGateColors("dungeon", {}, ["colorless"])).toEqual(["colorless"]);
    expect(frameGateColors("dungeon", { dungeonTone: "slate" }, ["colorless"])).toEqual(["blue"]);
    expect(frameGateColors("dungeon", { dungeonTone: "moss" }, ["colorless"])).toEqual(["green"]);
    expect(frameGateColors("dungeon", { dungeonTone: "amethyst" }, ["colorless"])).toEqual(["black"]);
    expect(frameGateColors("m15", { dungeonTone: "moss" }, ["red"])).toEqual(["red"]);
  });
  it("the save's gate refuses a tone not yet verified", () => {
    expect(cardGateError("dungeon", { dungeonTone: "moss" }, new Set([frameComboKey("dungeon", "c")]))).not.toBeNull();
    expect(cardGateError("dungeon", { dungeonTone: "moss" }, new Set([frameComboKey("dungeon", "g")]))).toBeNull();
  });
  it("is stored only on the dungeon frame, and only as a tone other than stone", () => {
    expect(normalizeAnatomy({ dungeonTone: "moss" }, "dungeon", "dungeon")).toEqual({ dungeonTone: "moss" });
    expect(normalizeAnatomy({ dungeonTone: "stone" }, "dungeon", "dungeon")).toEqual({});
    expect(normalizeAnatomy({ dungeonTone: "moss" }, "m15", "creature")).toEqual({});
    expect(storedAnatomyOf({ dungeonTone: "amethyst" })).toEqual({ dungeonTone: "amethyst" });
    expect(storedAnatomyOf({ dungeonTone: "stone" })).toEqual({});
  });
  it("an edit sets it or takes it off through frame_anatomy", () => {
    const on = applyFrameAnatomyPatch({ frameStyle: { template: "dungeon" }, colorIdentity: ["colorless"], cardType: "dungeon" }, { dungeonTone: "slate" });
    expect(on).toMatchObject({ ok: true, frameStyle: { template: "dungeon", dungeonTone: "slate" } });
    const off = applyFrameAnatomyPatch({ frameStyle: { template: "dungeon", dungeonTone: "slate" }, colorIdentity: ["colorless"], cardType: "dungeon" }, { dungeonTone: "stone" });
    expect(off).toMatchObject({ ok: true, frameStyle: { template: "dungeon" } });
    expect((off as { frameStyle: Record<string, unknown> }).frameStyle.dungeonTone).toBeUndefined();
  });
  it("the shared schemas take the four tones and nothing else", () => {
    expect(frameStyleSchema.safeParse({ template: "dungeon", dungeonTone: "amethyst" }).success).toBe(true);
    expect(frameStyleSchema.safeParse({ template: "dungeon", dungeonTone: "lava" }).success).toBe(false);
    expect(frameAnatomyPatchSchema.safeParse({ dungeonTone: "stone" }).success).toBe(true);
    expect(frameAnatomyPatchSchema.safeParse({ dungeonTone: "gold" }).success).toBe(false);
  });
});

describe("a dungeon as it is saved and named", () => {
  it("is saved with the emblem's fixed fields: colourless, no cost, supertype, printed types or stats", () => {
    const shaped = withEmblemShape({ card_type: "dungeon" as const, cost: "{2}", color_identity: ["red" as const], supertype: "Legendary", printed_types: "Dungeon", power: "1", toughness: "1", loyalty: "3", defense: "4" });
    expect(shaped).toMatchObject({ cost: undefined, color_identity: ["colorless"], supertype: undefined, printed_types: undefined, power: undefined, toughness: undefined, loyalty: undefined, defense: undefined });
    const update = withEmblemUpdateShape({ cost: "{1}", rules_text: "A — Scry 1." }, "dungeon");
    expect(update).toMatchObject({ cost: null, rules_text: "A — Scry 1." });
    // A card turned INTO a dungeon clears every fixed field.
    expect(withEmblemUpdateShape({ card_type: "dungeon" as const }, "creature")).toMatchObject({ cost: null, power: null, color_identity: ["colorless"] });
  });
  it("names no rarity, goes by its own name, says \"Dungeon\" as its type line — and prints none", () => {
    expect(cardTypeHasRarity("dungeon")).toBe(false);
    expect(cardPageName("Lost Mine of Phandelver", "dungeon")).toBe("Lost Mine of Phandelver");
    expect(cardPageName("  ", "dungeon")).toBe("Dungeon");
    expect(buildTypeLine({ cardType: "dungeon", supertype: "Legendary", subtypes: [] })).toBe("Dungeon");
    expect(buildTypeLine({ cardType: "dungeon", subtypes: ["Undercity"] })).toBe("Dungeon — Undercity");
    expect(showsPowerToughness("dungeon", [], "Creature")).toBe(false);
    expect(getFrameProfile("dungeon").dungeon).toBeDefined();
  });
});

describe("an edit's tone travels on frame_anatomy (lib/creator/revise.ts)", () => {
  it("sends a changed tone, \"stone\" to take one off, and nothing when it is unchanged", async () => {
    const { frameAnatomyPatchFor } = await import("@/lib/creator/revise");
    const stored = (style: Record<string, unknown>) => ({ frame_style: { template: "dungeon", ...style }, color_identity: ["colorless" as const] });
    const values = (style: Record<string, unknown>) => ({ frame_style: { template: "dungeon", ...style }, color_identity: ["colorless"] }) as never;
    expect(frameAnatomyPatchFor(stored({}), values({ dungeonTone: "moss" }))).toEqual({ dungeonTone: "moss" });
    expect(frameAnatomyPatchFor(stored({ dungeonTone: "moss" }), values({ dungeonTone: "stone" }))).toEqual({ dungeonTone: "stone" });
    expect(frameAnatomyPatchFor(stored({ dungeonTone: "moss" }), values({ dungeonTone: "moss" }))).toBeUndefined();
    expect(frameAnatomyPatchFor(stored({}), values({}))).toBeUndefined();
  });
});

describe("the compare tool's pin check on a dungeon row (its stone, never a colour)", () => {
  it("takes any dungeon printing on any tone's row, and refuses anything else", async () => {
    const { validateReferenceForCombo } = await import("@/lib/cards/frame-reference-validation");
    const { scryfallCardSchema } = await import("@/lib/scryfall/client");
    const printing = (over: Record<string, unknown>) =>
      scryfallCardSchema.parse({ id: "00000000-0000-4000-8000-000000000001", name: "Probe", layout: "token", set: "tafr", frame: "2015", border_color: "black", colors: [], color_identity: [], ...over });
    const dungeon = printing({ name: "Tomb of Annihilation", type_line: "Dungeon" });
    for (const key of ["c", "u", "g", "b"]) expect(validateReferenceForCombo(dungeon, "dungeon", key).errors, key).toEqual([]);
    const bear = printing({ name: "Grizzly Bears", layout: "normal", type_line: "Creature — Bear", colors: ["G"], color_identity: ["G"] });
    expect(validateReferenceForCombo(bear, "dungeon", "g").errors).toEqual(["Grizzly Bears isn't a dungeon; the Dungeon frame verifies against a dungeon printing only."]);
  });
});

// The independent check's finding 5: a layout template names its kind
// whatever the card type (kindFromCard), so the plain rule never saw a
// dungeon on the saga, adventure or split frame. A dungeon is the dungeon
// kind on EVERY template — the emblem's rule (frameKindGateError).
describe("the server's kind gate: a dungeon on any other frame", () => {
  it("is refused, layout frames included; on its own frame it passes", async () => {
    const { frameKindGateError } = await import("@/lib/cards/frame-kind-gate");
    for (const template of ["saga", "adventure", "split", "m15", "room", "class", "prepare"]) {
      expect(frameKindGateError(template, { cardType: "dungeon", title: "The Vault" }), template).toMatch(/doesn't dress Dungeon cards/);
    }
    expect(frameKindGateError("dungeon", { cardType: "dungeon", title: "The Vault" })).toBeNull();
  });
});
