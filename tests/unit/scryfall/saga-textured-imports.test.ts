import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { signatureBlockedBy } from "@/lib/frames/frame-requests";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import printingsData from "./fixtures/saga-textured-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.5d — the TEXTURED (Nyx) saga, `saganyx`: every black-bordered
// one-faced saga printed from Tarkir: Dragonstorm (2025-04) on prints it
// (Scryfall's `enchantment` frame effect on `layout:saga` — 72 printings on
// 2026-11-30, fixtures/saga-textured-printings.json). The registry's
// `saga/nyx/2015` names it once it is verified in the card's colour (exact
// there); until then the import lands on the saga frame, where it always
// landed, nearest — the onceVerified pattern. Every other saga printing
// (the borderless and showcase ones, the creature summons, a reprint on the
// regular frame, the sagas before TDM) imports exactly as before, ticked or
// not.
// ---------------------------------------------------------------------------

const printings = Object.fromEntries(
  Object.entries(printingsData as Record<string, unknown>)
    .filter(([key]) => !key.startsWith("_"))
    .map(([key, card]) => [key, scryfallCardSchema.parse(card) as ScryfallCard]),
);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const BODY = "saganyx";

/** Production's verified combos (supabase/seed.sql's frame_reviews block),
 *  less any tick of the new frame. */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  for (const key of [...out]) if (key.startsWith(`${BODY}/`)) out.delete(key);
  return out;
}
const PROD = productionKeys();
const TICKED = new Set([...PROD, ...KEYS.map((k) => frameComboKey(BODY as never, k))]);

const face = (card: ScryfallCard) => (card.card_faces?.[0] ?? card) as { type_line?: string; colors?: string[] };
const isTextured = (card: ScryfallCard) =>
  card.layout === "saga" &&
  (card.frame_effects ?? []).includes("enchantment") &&
  card.border_color === "black" &&
  !/Creature/.test(face(card).type_line ?? "");
const colourKeyOf = (card: ScryfallCard) =>
  pickFrameColorKey(
    ((card.colors ?? face(card).colors ?? []) as string[]).map(
      (c) => ({ W: "white", U: "blue", B: "black", R: "red", G: "green" })[c] as "white",
    ),
  );

function landingOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card, { artPreviewUrl: null }) as never, verified) as Record<string, unknown>;
  const { frame_match: match, ...patch } = finalized;
  const remix = remixFrameFor(mapScryfallToFormPatch(card, { artPreviewUrl: null }) as never, verified);
  return {
    patch: JSON.parse(JSON.stringify(patch)) as Record<string, unknown>,
    match: match as { status: string; template: string; landOn?: string; signature: string; reason: string | null; blockedBy?: string; gaps?: string[] },
    remix: remix.ok ? remix.template : remix.error,
  };
}

const TEXTURED = Object.entries(printings).filter(([, card]) => isTextured(card));
const OTHERS = Object.entries(printings).filter(([, card]) => !isTextured(card));

describe("the textured saga's printings (TODO 4.5d)", () => {
  it("holds the 72 black-bordered textured printings — 42 one-colour, 15 two-colour, 15 three-colour gold, no legend, no colourless", () => {
    expect(TEXTURED).toHaveLength(72);
    const colours = TEXTURED.map(([, card]) => (card.colors ?? []).length);
    expect(colours.filter((n) => n === 1)).toHaveLength(42);
    expect(colours.filter((n) => n === 2)).toHaveLength(15);
    expect(colours.filter((n) => n === 3)).toHaveLength(15);
    expect(TEXTURED.filter(([, card]) => /Legendary/.test(card.type_line ?? ""))).toHaveLength(0);
    // Nothing before Tarkir: Dragonstorm carries the effect on a plain saga.
    for (const [key, card] of TEXTURED) expect(card.released_at! >= "2025-04-11", key).toBe(true);
  });

  it("before the tick: nearest on the saga frame, where the import always landed — the textured frame not yet verified in the colour", () => {
    for (const [key, card] of TEXTURED) {
      const { patch, match, remix } = landingOf(card, PROD);
      expect([match.signature, match.status, match.template, match.landOn], key).toEqual(["saga/nyx/2015", "nearest", "saga", undefined]);
      // The request log files it on this item.
      expect(signatureBlockedBy(match.signature, match.template), key).toBe("4.5d");
      // (withVerification's words for a frame named once verified.)
      expect(match.reason, key).toMatch(/^not yet verified in (white|blue|black|red|green|multicolor)$/);
      expect(patch.kind, key).toBe("saga");
      expect(remix, key).toBe("saga");
    }
  });

  it("once ticked in the card's colour: exact on the textured saga, the remix there too; a tick in another colour moves nothing", () => {
    for (const [key, card] of TEXTURED) {
      const colourKey = colourKeyOf(card);
      const { match, remix } = landingOf(card, new Set([...PROD, frameComboKey(BODY as never, colourKey)]));
      expect([match.signature, match.status, match.template, match.landOn, match.gaps], key).toEqual(["saga/nyx/2015", "exact", BODY, undefined, undefined]);
      expect(remix, key).toBe(BODY);
      const other = KEYS.find((k) => k !== colourKey)!;
      expect(landingOf(card, new Set([...PROD, frameComboKey(BODY as never, other)])), key).toEqual(landingOf(card, PROD));
    }
  });

  it("every other saga printing imports exactly as before, ticked or not — the borderless and showcase ones, the summons, a reprint, the sagas before TDM", () => {
    expect(OTHERS.length).toBeGreaterThan(60);
    for (const [key, card] of OTHERS) {
      const before = landingOf(card, PROD);
      expect(before.match.signature, key).not.toMatch(/^saga\/nyx/);
      expect(landingOf(card, TICKED), key).toEqual(before);
    }
    // The KHM reprint in The List keeps KHM's regular frame.
    expect(landingOf(printings["plst-KHM-205"], TICKED).match.signature).toBe("layout/2015");
  });
});
