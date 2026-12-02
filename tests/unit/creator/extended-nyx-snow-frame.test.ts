import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/extended-nyx-snow-printings.json";
import ubPrintingsData from "./fixtures/ub-extended-art-printings.json";
import referencePrintings from "../cards/fixtures/reference-printings.json";
import { anatomyDefaults, frameAnatomyOf } from "@/lib/cards/anatomy";
import { crownOverlayFor, crownReferenceFor } from "@/lib/cards/crown";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { cardFieldsFace, frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { EXTENDED_CROWN, EXTENDED_NYX_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import {
  CARD_KIND_VALUES,
  baseFrameFor,
  borrowedTypeWord,
  enchantmentFrameFits,
  enchantmentFrameFor,
  isBorrowedVariation,
  isEnchantmentDress,
  skinVariantsFor,
  templateRefusesKind,
  templateSupportsKind,
} from "@/lib/creator/card-kinds";
import { eraForTemplate, isM15Treatment } from "@/lib/creator/frame-picker";
import { resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { finalizeImportMatch, withVerification } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { FRAME_SIGNATURE_KEYS } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { ERA_TYPE_FRAME, FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type CardType, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.72 — extended art in the Nyx and snow dresses (`extendedartnyx`,
// `extendedartsnow`; owner approval 2026-12-01): the starfield in the
// extended frame's field (116 plain printings, THB 2020 → TRC 2026) and
// Kaldheim's frosted snow dress around its black type bar (KHM #340–362).
// Additions: no stored card moves, an import names them only once they are
// verified in the card's colour. The Nyx dress FOLLOWS the type words as
// m15nyx does — a new card on extended art whose words say Enchantment
// takes it where it is verified, and leaves it when they stop saying it
// (ENCHANTMENT_DRESSES, the creator's effect and resolveGeneratedFrame); a
// creature or an artifact borrows it (the word written). The snow dress
// follows the Snow word as m15snow does since the snow follow (owner
// 2026-12-01: tests/unit/creator/snow-follow.test.ts); the AI deck still
// asks for the M15 standards alone. (The recipe and the published masters: tests/unit/
// frames/extended-nyx-snow.test.ts.)
// ---------------------------------------------------------------------------

const NEW = ["extendedartnyx", "extendedartsnow"] as const satisfies readonly FrameTemplate[];
// (…and the Universes Beyond extended-art capture, for its layout printing.)
const printings = { ...(ubPrintingsData as Record<string, unknown>), ...(printingsData as Record<string, unknown>) };
const printing = (key: string) => {
  if (!printings[key]) throw new Error(`no captured printing ${key}`);
  return scryfallCardSchema.parse(printings[key]);
};
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const NO_NEW = new Set([...EVERY].filter((key) => !NEW.some((t) => key.startsWith(`${t}/`))));

describe("two templates of their own", () => {
  it("are M15-era extended-art treatments — never an era standard or a skin of one", () => {
    for (const t of NEW) {
      expect(FRAME_TEMPLATE_SET[t]).toBe("extended");
      expect(eraForTemplate(t)).toBe("m15");
      expect(isM15Treatment(t)).toBe(true);
      expect(M15_FAMILY_TEMPLATES).toContain(t);
      for (const era of Object.values(ERA_TYPE_FRAME)) expect(Object.values(era as Record<string, string>)).not.toContain(t);
      for (const skins of Object.values(TEMPLATE_SKIN_VARIANTS)) expect(skins ?? []).not.toContain(t);
      expect(EDGE_CONTRACTS[t]).toEqual(EDGE_CONTRACTS.extendedart);
    }
    expect(FRAME_TEMPLATE_LABELS.extendedartnyx).toBe("Extended Art Nyx");
    expect(FRAME_TEMPLATE_LABELS.extendedartsnow).toBe("Extended Art Snow");
  });

  it("dress the kinds their bordered twins dress: Nyx an enchantment's three (no land, no token); snow m15snow's (no artifact, land or token)", () => {
    const NYX_KINDS = ["creature", "enchantment", "artifact"];
    const SNOW_KINDS = ["creature", "instant", "sorcery", "enchantment"];
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("extendedartnyx", kind), kind).toBe(NYX_KINDS.includes(kind));
      expect(templateSupportsKind("extendedartsnow", kind), kind).toBe(SNOW_KINDS.includes(kind));
      for (const t of NEW) expect(templateRefusesKind(t, kind), `${t}/${kind}`).toBe(!templateSupportsKind(t, kind));
    }
    // Offered in Variations beside extended art, under the kind's M15 standard.
    expect(skinVariantsFor("enchantment", "m15")).toEqual(expect.arrayContaining(["extendedart", "extendedartnyx", "extendedartsnow"]));
    expect(skinVariantsFor("artifact", "m15artifact")).toContain("extendedartnyx");
    expect(skinVariantsFor("artifact", "m15artifact")).not.toContain("extendedartsnow");
    expect(skinVariantsFor("instant", "m15")).not.toContain("extendedartnyx");
    expect(skinVariantsFor("instant", "m15")).toContain("extendedartsnow");
    // …once each (the borrowed treatment is never also a base's skin).
    for (const kind of ["creature", "artifact", "enchantment"] as const) {
      const base = kind === "artifact" ? "m15artifact" : "m15";
      expect(skinVariantsFor(kind, base).filter((t) => t === "extendedartnyx"), kind).toHaveLength(1);
    }
    expect(baseFrameFor("creature", "extendedartnyx")).toBe("m15");
    expect(baseFrameFor("artifact", "extendedartnyx")).toBe("m15artifact");
    expect(baseFrameFor("instant", "extendedartsnow")).toBe("m15");
  });

  it("the admin compare page's Legendary toggle has a crowned Nyx print where print has one", () => {
    for (const key of ["w", "b", "g", "m", "gw"]) expect(crownReferenceFor("extendedartnyx", key), key).not.toBeNull();
    expect(crownReferenceFor("extendedartnyx", "w")).toMatchObject({ set: "msc", collectorNumber: "305" });
    expect(crownReferenceFor("extendedartnyx", "u")).toBeNull();
    expect(crownReferenceFor("extendedartsnow", "u")).toBeNull();
  });

  it("a colourless legend wears extended art's grey C crown on every extended frame — no starfield strip, never the artifact crown (owner Round 67)", () => {
    const legend = { colorIdentity: ["colorless" as const], cost: "{4}", cardType: "artifact", supertype: "Legendary Enchantment", frameStyle: { crown: true } };
    expect(crownOverlayFor(legend, getFrameProfile("extendedartnyx"))?.path).toBe("/frames/extendedartnyxcrown/c.png");
    expect(crownOverlayFor(legend, getFrameProfile("extendedartsnow"))?.path).toBe("/frames/extendedcrown/c.png");
    expect(crownOverlayFor(legend, getFrameProfile("extendedart"))?.path).toBe("/frames/extendedcrown/c.png");
    // …and the Nyx band's `c` IS extended art's C crown, byte for byte.
    const files = (manifestJson as { files: Record<string, { sha256: string }> }).files;
    for (const ext of ["png", "webp"]) expect(files[`extendedartnyxcrown/c.${ext}`]?.sha256, ext).toBe(files[`extendedcrown/c.${ext}`]?.sha256);
    // A coloured legend keeps the starfield band of its colour.
    expect(crownOverlayFor({ ...legend, colorIdentity: ["white"], cost: "{2}{W}" }, getFrameProfile("extendedartnyx"))?.path).toBe("/frames/extendedartnyxcrown/w.png");
  });
});

describe("the profiles", () => {
  it("are extendedart's slots, sizes and text with the dress's crown, pairs and plates", () => {
    for (const t of NEW) {
      const { label, pt, overlays, underFrameArt, artifactMasterKeys, twoColorMasters, ...rest } = getFrameProfile(t);
      const { label: twinLabel, pt: twinPt, overlays: twinOverlays, underFrameArt: twinUnder, artifactMasterKeys: twinArtifact, twoColorMasters: twinPairs, ...twinRest } =
        getFrameProfile("extendedart");
      expect(rest, t).toEqual(twinRest);
      expect(label).not.toBe(twinLabel);
      // The colourless key is the dress's artifact frame: no see-through
      // master, no art under the frame, no type-dressed master.
      expect(twinUnder).toBeDefined();
      expect(twinArtifact).toEqual({ c: "a" });
      expect(underFrameArt, t).toBeUndefined();
      expect(artifactMasterKeys, t).toBeUndefined();
      expect(twinPairs).toEqual(["split", "hybrid"]);
      expect(twinOverlays).toEqual([EXTENDED_CROWN]);
      // The plates: M15's for the Nyx dress (as m15nyx's — the same bytes),
      // m15snow's for the snow dress (its colourless one the artifact plate).
      expect(pt, t).toEqual(t === "extendedartnyx" ? twinPt : { ...twinPt, plateAssetPathTemplate: "/frames/m15snow/pt/{color}.png" });
      // One crown slot each, no stamp notch; the Nyx dress the gold-split alone.
      expect(overlays?.map((o) => o.anatomy), t).toEqual(["crown"]);
      expect(twoColorMasters, t).toEqual(t === "extendedartnyx" ? ["split"] : undefined);
      expect(getFrameProfile(t).collector, t).toBeUndefined();
      expect(getFrameProfile(t).nickname, t).toBeUndefined();
    }
    expect(getFrameProfile("extendedartnyx").overlays).toEqual([EXTENDED_NYX_CROWN]);
    expect(getFrameProfile("extendedartnyx").twoColorMasters).toEqual(["split"]);
    expect(getFrameProfile("extendedartsnow").overlays).toEqual([EXTENDED_CROWN]);
    expect(getFrameProfile("extendedartsnow").twoColorMasters).toBeUndefined();
    expect(frameAnatomyOf("extendedartnyx")).toMatchObject({ crown: true, twoColor: ["split"], stamp: false });
    expect(frameAnatomyOf("extendedartsnow")).toMatchObject({ crown: true, twoColor: [], stamp: false });
    expect(anatomyDefaults("extendedartnyx")).toMatchObject({ crown: true, twoColor: true });
  });
});

describe("the Nyx dress follows the type words, as m15nyx does", () => {
  const words = (cardType: string, supertype: string | null, subtypes: string[] = []) => ({ cardType, supertype, subtypes });

  it("is an enchantment dress: for a card whose words say Enchantment — a creature or an artifact borrows it", () => {
    expect(isEnchantmentDress("extendedartnyx")).toBe(true);
    expect(isEnchantmentDress("extendedartsnow")).toBe(false);
    expect(enchantmentFrameFits("extendedartnyx", words("enchantment", null))).toBe(true);
    expect(enchantmentFrameFits("extendedartnyx", words("creature", "Enchantment"))).toBe(true);
    expect(enchantmentFrameFits("extendedartnyx", words("creature", null))).toBe(false);
    expect(borrowedTypeWord("creature", "extendedartnyx")).toBe("Enchantment");
    expect(borrowedTypeWord("artifact", "extendedartnyx")).toBe("Enchantment");
    expect(borrowedTypeWord("enchantment", "extendedartnyx")).toBeNull();
    expect(isBorrowedVariation("instant", "extendedartnyx")).toBe(false);
    // The server's kind gate.
    const face = (over: Record<string, unknown>) => cardFieldsFace({ card_type: "creature", supertype: null, subtypes: ["Spirit"], title: "X", rules_text: "", ...over });
    expect(frameKindGateError("extendedartnyx", face({}))).toMatch(/is for enchantments/);
    expect(frameKindGateError("extendedartnyx", face({ supertype: "Enchantment" }))).toBeNull();
    expect(frameKindGateError("extendedartnyx", face({ card_type: "enchantment", subtypes: ["Aura"] }))).toBeNull();
    expect(frameKindGateError("extendedartsnow", face({}))).toBeNull();
    expect(frameKindGateError("extendedartsnow", face({ card_type: "artifact" }))).toMatch(/doesn't dress/);
  });

  it("a new card on extended art whose words say Enchantment takes it, and goes back when they stop — never a Saga, Class, Case or Room", () => {
    for (const kind of ["creature", "enchantment", "artifact"] as const) {
      const said = words(kind, kind === "enchantment" ? null : "Enchantment");
      expect(enchantmentFrameFor(kind, "extendedart", said), kind).toBe("extendedartnyx");
      expect(enchantmentFrameFor(kind, "extendedartnyx", words(kind === "enchantment" ? "creature" : kind, null)), kind).toBe("extendedart");
    }
    expect(enchantmentFrameFor("enchantment", "extendedart", words("enchantment", null, ["Saga"]))).toBe("extendedart");
    expect(enchantmentFrameFor("enchantment", "extendedart", words("enchantment", null, ["Room"]))).toBe("extendedart");
    // A token or a land on extended art is never moved (no base for them).
    expect(enchantmentFrameFor("token", "extendedart", words("token", "Enchantment Creature"), "w")).toBe("extendedart");
    // The bordered follow is untouched.
    expect(enchantmentFrameFor("creature", "m15", words("creature", "Enchantment"))).toBe("m15nyx");
    expect(enchantmentFrameFor("artifact", "m15artifact", words("artifact", "Enchantment"))).toBe("m15nyx");
    // The snow dress is never followed onto by type words.
    expect(enchantmentFrameFor("creature", "extendedart", words("creature", "Snow"))).toBe("extendedart");
  });

  it("an AI card asked onto extended art lands on the Nyx dress where it is verified — never a non-enchantment, at random or by name", () => {
    const pick = (cardType: CardType, supertype: string | null, verified: ReadonlySet<string>, requested: FrameTemplate | "random", subtypes: string[] = []) =>
      resolveGeneratedFrame({
        cardType,
        requested,
        colorIdentity: ["white"],
        verifiedKeys: verified,
        face: { cardType, supertype, subtypes, title: "X", rulesText: "" },
        random: () => 0,
        fallback: "none",
      });
    expect(pick("creature", "Enchantment", EVERY, "extendedart")).toBe("extendedartnyx");
    expect(pick("enchantment", null, EVERY, "extendedart")).toBe("extendedartnyx");
    expect(pick("enchantment", null, NO_NEW, "extendedart")).toBe("extendedart");
    expect(pick("creature", null, EVERY, "extendedart")).toBe("extendedart");
    // Asked onto the Nyx dress by name, a card that says no Enchantment
    // lands on its base, as on m15nyx.
    expect(pick("creature", null, EVERY, "extendedartnyx")).toBe("extendedart");
    expect(pick("enchantment", null, EVERY, "extendedart", ["Saga"])).toBe("extendedart");
    // Snow: followed by the Snow word since the snow follow (owner
    // 2026-12-01, snowFrameFor — tests/unit/creator/snow-follow.test.ts)
    // where verified, and a pick by name stays whatever the words.
    expect(pick("creature", "Snow", EVERY, "extendedart")).toBe("extendedartsnow");
    expect(pick("creature", "Snow", NO_NEW, "extendedart")).toBe("extendedart");
    expect(pick("creature", "Snow", EVERY, "extendedartsnow")).toBe("extendedartsnow");
    expect(pick("creature", null, EVERY, "extendedartsnow")).toBe("extendedartsnow");
    for (let i = 0; i < 40; i += 1) {
      const at = resolveGeneratedFrame({
        cardType: "creature",
        requested: "random",
        colorIdentity: ["green"],
        verifiedKeys: EVERY,
        face: { cardType: "creature", supertype: null, subtypes: [], title: "X", rulesText: "" },
        random: () => i / 40,
      });
      expect(at, String(i)).not.toBe("extendedartnyx");
    }
  });

  it("the AI deck's snow follow is the M15 standards' alone — no deck card lands on extended art", () => {
    const deck = (cardType: CardType, supertype: string | null) =>
      resolveDeckCardFrame({ cardType, colorIdentity: ["blue"], verifiedKeys: EVERY, face: { cardType, supertype, subtypes: [], title: "X", rulesText: "" } });
    expect(deck("creature", "Snow")).toBe("m15snow");
    expect(deck("enchantment", null)).toBe("m15nyx");
  });
});

describe("imports follow the printing (the registry's nyx/extendedart and snow/extendedart rules)", () => {
  it("knows the rules, before the extended-art rule", () => {
    for (const key of ["nyx/extendedart", "snow/extendedart"]) {
      expect(FRAME_SIGNATURE_KEYS).toContain(key);
      expect(FRAME_SIGNATURE_KEYS.indexOf(key), key).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("extendedart"));
    }
  });

  it.each([
    ["dsk-368", "extendedartnyx", "w"],
    ["fdn-449", "extendedartnyx", "w"],
    ["dft-382", "extendedartnyx", "u"],
    ["dsk-377", "extendedartnyx", "b"],
    ["fdn-467", "extendedartnyx", "r"],
    ["cmm-772", "extendedartnyx", "g"],
    ["msc-424", "extendedartnyx", "m"],
    ["spm-247", "extendedartnyx", "w"],
    ["khm-340", "extendedartsnow", "w"],
    ["khm-345", "extendedartsnow", "u"],
    ["khm-351", "extendedartsnow", "b"],
    ["khm-361", "extendedartsnow", "r"],
    ["khm-362", "extendedartsnow", "g"],
  ] as const)("%s: nearest on extended art until %s is verified in its colour, then exact on it", (key, later, colour) => {
    const match = frameMatchFromScryfall(printing(key));
    const dress = later === "extendedartnyx" ? "Nyx" : "snow";
    expect(match).toMatchObject({
      signature: later === "extendedartnyx" ? "nyx/extendedart" : "snow/extendedart",
      status: "nearest",
      template: "extendedart",
      reason: `PipGlyph's extended-art ${dress} frame isn't verified yet`,
      blockedBy: "4.72",
      onceVerified: later,
      onceVerifiedMatch: { status: "exact", reason: null },
    });
    expect(withVerification(match, colour, NO_NEW)).toMatchObject({ status: "nearest", template: "extendedart", unverified: true });
    expect(withVerification(match, colour, EVERY)).toMatchObject({ status: "exact", template: later });
    const other = colour === "u" ? "r" : "u";
    expect(withVerification(match, colour, new Set([...NO_NEW, frameComboKey(later, other)]))).toMatchObject({ template: "extendedart" });
    // The patch: the frame follows the finalized match, every other field stays.
    const patch = mapScryfallToFormPatch(printing(key));
    const before = finalizeImportMatch(patch, NO_NEW);
    const after = finalizeImportMatch(patch, EVERY);
    expect(before.frame_template).toBe("extendedart");
    expect(after.frame_template).toBe(later);
    expect({ ...after, frame_template: "extendedart", frame_match: null }).toEqual({ ...before, frame_match: null });
  });

  it("a crowned, a gold-split and a short-box Nyx printing are exact too: the frame draws the crown and the pair", () => {
    for (const key of ["msc-305", "ecl-361", "neo-480", "cmm-773", "mat-165", "fdn-477", "trc-335", "msc-408", "msc-391", "msc-397", "ecl-377", "thb-299", "mh2-462", "neo-483"]) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match.signature, key).toBe("nyx/extendedart");
      expect(match.onceVerified, key).toBe("extendedartnyx");
      expect(match.onceVerifiedMatch, key).toEqual({ status: "exact", reason: null });
    }
    expect(mapScryfallToFormPatch(printing("msc-305")).printed_crown).toBe(true);
    expect(mapScryfallToFormPatch(printing("fdn-477")).printed_two_color).toBe(true);
  });

  it("the printings the dresses don't draw keep their rule and landing, whatever is ticked", () => {
    // FIC's Universes Beyond Nyx (the streaked dress), the double-faced and
    // adventure printings, the snow land and the masterpiece Dark Depths.
    for (const key of ["fic-109", "fic-115", "neo-475", "fin-453", "hob-289", "pw26-14", "khm-371", "puma-U35"]) {
      const match = frameMatchFromScryfall(printing(key));
      expect(match.signature, key).not.toMatch(/^(nyx|snow)\/extendedart/);
      expect(match.onceVerified === "extendedartnyx" || match.onceVerified === "extendedartsnow", key).toBe(false);
      const patch = mapScryfallToFormPatch(printing(key));
      expect(finalizeImportMatch(patch, EVERY), key).toEqual(finalizeImportMatch(patch, NO_NEW));
    }
    expect(frameMatchFromScryfall(printing("fic-109")).signature).toBe("extendedart+universes-beyond");
  });

  it("an extended-art printing in neither dress is untouched", () => {
    // WOE #328 A Tale for the Ages, extendedart's white reference.
    const woe = scryfallCardSchema.parse((referencePrintings as Record<string, unknown>)["4fc7d7d8-0965-4097-98ee-e89cfa05fd05"]);
    const match = frameMatchFromScryfall(woe);
    expect(match.signature).toMatch(/^extendedart/);
    expect(match.template).toBe("extendedart");
    expect(match.onceVerified).toBeUndefined();
  });

  it("the import chooser's first row offers a word's dress only to a printing whose words say it — never the snow dress to every extended-art printing", () => {
    const firstRow = (key: string) => {
      const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(printing(key)), EVERY), EVERY);
      return plan.mode === "choose" ? plan.options.map((option) => option.template) : [];
    };
    // FIN #501 Omega (a two-colour Universes Beyond artifact creature): the
    // extended-art family, no snow or Nyx dress.
    const omega = firstRow("fin-501");
    expect(omega).toContain("extendedart");
    expect(omega).not.toContain("extendedartsnow");
    expect(omega).not.toContain("extendedartnyx");
    // A layout printing (FIC #173, an adventure): its own layout frame only.
    expect(firstRow("fic-173")).toEqual(["adventure"]);
    // FIC #109 Summoner's Sending (a Universes Beyond enchantment with the
    // starfield): the Nyx dress — its words say Enchantment — never snow.
    const sending = firstRow("fic-109");
    expect(sending).toContain("extendedartnyx");
    expect(sending).not.toContain("extendedartsnow");
  });
});

describe("the AI deck remix lands where the import lands", () => {
  const remix = (key: string, verified: ReadonlySet<string>) => {
    const result = scryfallRemixMechanics(mapScryfallToFormPatch(printing(key)), "Entry", verified);
    if (!result.ok) throw new Error(`${key}: ${result.error}`);
    return result.mechanics;
  };

  it.each([
    ["dsk-368", "extendedartnyx"],
    ["fdn-449", "extendedartnyx"],
    ["khm-345", "extendedartsnow"],
  ] as const)("%s: on extended art until the dress is ticked, then on %s — nothing else changes", (key, later) => {
    const before = remix(key, NO_NEW);
    const after = remix(key, EVERY);
    expect(before.frame_template).toBe("extendedart");
    expect(after.frame_template).toBe(later);
    expect({ ...after, frame_template: "extendedart" }).toEqual(before);
  });
});
