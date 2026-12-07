import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/arch-token-crown-printings.json";
import { importedAnatomy, newCardFrameStyle } from "@/lib/cards/anatomy";
import { crownKeyFor } from "@/lib/cards/crown";
import { backPreviewData } from "@/lib/cards/faces";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { signatureDrawnOn } from "@/lib/scryfall/frame-signatures";
import { frameRequestAnswered, signatureBlockedBy } from "@/lib/frames/frame-requests";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.53b — imports of the legendary 2014–19 arch tokens, now that the
// arch draws its gold crown (ARCH_TOKEN_CROWN). The printings are captured
// (fixtures/arch-token-crown-printings.json, Scryfall 2026-12-06): every
// 2015-frame token with the `legendary` frame effect released before Core Set
// 2020, and every legendary token landing on the arch printed without one.
// Production's ticks are supabase/seed.sql's (every arch template verified in
// every colour). No network.
// ---------------------------------------------------------------------------

const printings = Object.fromEntries(
  Object.entries(printingsData as Record<string, unknown>)
    .filter(([key]) => key !== "_note")
    .map(([key, card]) => [key, scryfallCardSchema.parse(card) as ScryfallCard]),
);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const PROD = productionKeys();

type Patch = Record<string, unknown> & {
  frame_template?: FrameTemplate;
  card_type?: string;
  supertype?: string;
  color_identity?: ColorIdentity[];
  printed_crown?: boolean;
  frame_match?: { status?: string; signature?: string; blockedBy?: unknown };
  back_face?: Record<string, unknown>;
};
const imported = (key: string) => finalizeImportMatch(mapScryfallToFormPatch(printings[key], { artPreviewUrl: null }) as never, PROD) as Patch;

/** The crown key the saved card draws (null: none) — the import's anatomy
 *  through the save's default stamp, on the frame it lands on. */
function savedCrown(patch: Patch): { saved: boolean | undefined; key: string | null } {
  const template = patch.frame_template!;
  const anatomy = importedAnatomy(patch as never, template);
  const style = newCardFrameStyle({ template, ...anatomy.style } as never, patch.card_type ?? null, patch.color_identity ?? null) as { crown?: boolean };
  const key = crownKeyFor(
    { colorIdentity: anatomy.colorIdentity ?? patch.color_identity ?? [], cardType: patch.card_type ?? null, supertype: patch.supertype ?? null, frameStyle: style },
    getFrameProfile(template),
  );
  return { saved: style.crown, key };
}

describe("legendary arch token imports (TODO 4.53b)", () => {
  it("the seven crowned printings land on the arch with the crown on and drawn — gold, whatever the colour", () => {
    const rows: [string, FrameTemplate, string, string][] = [
      // key, landing, status, signature
      ["tdom-10", "m15tokentext", "exact", "era/2015"],
      ["tuma-6", "m15tokentext", "exact", "era/2015"],
      ["tmh1-6", "m15tokentext", "exact", "era/2015"],
      ["tcm2-15", "m15tokenartifacttext", "exact", "era/2015"],
      ["gs1-T1", "m15token", "exact", "era/2015"],
      // G|W: print splits the arch's frame green | white; the arch draws
      // gold — the two-colour gap (4.6f) holds them nearest, the crown is
      // no gap any more.
      ["twar-17", "m15token", "nearest", "era/2015+two-colour"],
      ["tgk1-11", "m15token", "nearest", "era/2015+two-colour"],
    ];
    for (const [key, template, status, signature] of rows) {
      const patch = imported(key);
      expect(patch.frame_template, key).toBe(template);
      expect(patch.frame_match, key).toMatchObject({ status, signature });
      expect(patch.printed_crown, key).toBe(true);
      expect(patch.supertype, key).toMatch(/^Legendary /);
      expect(savedCrown(patch), key).toEqual({ saved: true, key: "m" });
    }
    // TCM2 #15's line says no "Legendary": the import writes the word (owner
    // Round 69) and prints the line as the card does.
    expect(imported("tcm2-15")).toMatchObject({ supertype: "Legendary Artifact Creature", printed_types: "Artifact Creature" });
  });

  it("a legendary token printed WITHOUT the crown imports with it off — never the new-card default", () => {
    for (const key of ["taer-2", "tori-7", "plst-TORI-7", "v16-16", "pcsp-1", "ta25-14"]) {
      const patch = imported(key);
      expect(patch.frame_template, key).toMatch(/^m15token/);
      expect(patch.supertype, key).toMatch(/Legendary/);
      expect(patch.printed_crown, key).toBe(false);
      expect(savedCrown(patch), key).toEqual({ saved: false, key: null });
    }
  });

  it("a double-sided token's legendary back wears the crown too; a plain back doesn't", () => {
    // GS1 #T1 Mowu // Mowu: both faces legendary, both crowned on print.
    const mowu = imported("gs1-T1");
    expect((mowu.back_face as { frame_style?: { template?: string } } | undefined)?.frame_style?.template).toBe("m15token");
    const style = { template: "m15token", crown: true } as const;
    const back = backPreviewData({
      title: "Mowu",
      colorIdentity: ["green"],
      cardType: "token",
      supertype: "Legendary Creature",
      frameStyle: style,
      backFace: mowu.back_face as never,
    } as never);
    expect(back).not.toBeNull();
    expect(crownKeyFor({ colorIdentity: back!.colorIdentity ?? [], cardType: back!.cardType ?? null, supertype: back!.supertype ?? null, frameStyle: back!.frameStyle as never }, getFrameProfile("m15token"))).toBe("m");
    // TGK1 #11 Voja // Saproling: the Saproling is no legend.
    const voja = imported("tgk1-11");
    const saproling = backPreviewData({
      title: "Voja",
      colorIdentity: ["multicolor"],
      cardType: "token",
      supertype: "Legendary Creature",
      frameStyle: style,
      backFace: voja.back_face as never,
    } as never);
    expect(saproling).not.toBeNull();
    expect(crownKeyFor({ colorIdentity: saproling!.colorIdentity ?? [], cardType: saproling!.cardType ?? null, supertype: saproling!.supertype ?? null, frameStyle: saproling!.frameStyle as never }, getFrameProfile("m15token"))).toBeNull();
  });

  it("the request log's crown rows on the arch (GS1 #T1, TGK1 #11) read as answered", () => {
    // (The era rule's own arch frames; the tall pair is the `token/tall-box`
    // rule's, and no legendary tall-box token was printed.)
    for (const template of ["m15token", "m15tokentext", "m15tokenartifact", "m15tokenartifacttext"]) {
      expect(signatureDrawnOn("era/2015+crown", template), template).toBe(true);
      // (The item that drew it.)
      expect(signatureBlockedBy("era/2015+crown", template), template).toBe("4.53b");
    }
    // The two logged rows themselves, as the admin page reads them.
    expect(frameRequestAnswered({ signature: "era/2015+crown", template: "m15token", setCode: "gs1" }, PROD)).toBe(true);
    expect(frameRequestAnswered({ signature: "era/2015+crown", template: "m15token", setCode: "tgk1" }, PROD)).toBe(true);
    // Every other frame's crown row keeps its answer.
    expect(signatureDrawnOn("era/2015+crown", "m15devoid")).toBe(false);
  });
});
