import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import importPrintings from "../scryfall/fixtures/import-printings.json";
import signaturePrintings from "../scryfall/fixtures/signature-printings.json";
import textlessPrintings from "../scryfall/fixtures/textless-printings.json";

// ---------------------------------------------------------------------------
// TODO 1.24 — the guard on the registry's `textless` FAMILY, the day its
// frames stop drawing text.
//
// Since layout v58 (TODO 4.35 / 4.42: CC 'Magic Fest Promos') the two ARE
// `textless` profiles, so the mock below changes nothing any more: it stays
// so this file keeps pinning the family whatever the profile says. Before
// v58 they drew their type line and rules on the art, so a remix that lands on one
// (textless/2015/land, textless/2015/one-off, textless/2015/headliner,
// textless/future, borderless/textless statically; textless/2015 and its
// grey-rim gap once the frame is verified, TODO 4.42a; textless/old-frame
// once the frame is verified, owner decision A9 — borderless/basic/textless
// left the family on 2026-11-30) saves a text that IS drawn, and the guard
// leaves it alone (remix-textless-guard.test.ts). The printed cards carry
// no text at all, and the profile flag exists for exactly that (TODO 3.24;
// 4.37 / 4.42 build the real textless frames). This file gives the two
// profiles the flag — the ONLY thing mocked — and pins that the guard then
// covers every one of those rules with no other change: the remix keeps the
// stand-in the import uses while the frame is unverified, and a remix that
// saves with no text keeps the textless frame.
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/template-layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/cards/template-layout")>();
  return {
    ...real,
    getFrameProfile: (...args: Parameters<typeof real.getFrameProfile>) => {
      const profile = real.getFrameProfile(...args);
      return args[0] === "m15textless" || args[0] === "m15textlessland" ? { ...profile, textless: true } : profile;
    },
  };
});

import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { remixCreditsOf, scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { autoTokenTextBoxFrame, frameHidesRulesBoxText, remixSavedFrame } from "@/lib/creator/frame-resolve";
import { FRAME_COLOR_KEYS } from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameGateError } from "@/lib/cards/frame-availability";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameTemplate } from "@/types/card";

const every = (templates: readonly string[]) =>
  templates.flatMap((t) => FRAME_COLOR_KEYS.map((c) => frameComboKey(t as FrameTemplate, c)));
const ALL = new Set(every(FRAME_TEMPLATE_VALUES));
// (…and the futureshifted textless body the `textless/future` rule names
// once verified, TODO 4.15c: a `textless` profile of its own.)
const FAMILY = ["m15textless", "m15textlessland", "futuretextless"];
const UNTICKED = new Set([...ALL].filter((key) => !FAMILY.some((t) => key.startsWith(`${t}/`))));

function productionVerifiedKeys(): Set<string> {
  const sql = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "");
  if (!block) throw new Error("frame_reviews block missing from seed.sql");
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const keys = new Set<string>(every([...everyColour.matchAll(/'([^']+)'/g)].map((m) => m[1])));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) {
    keys.add(frameComboKey(template as FrameTemplate, colour));
  }
  return keys;
}
const PROD = productionVerifiedKeys();

/** One real printing per rule of the family (trimmed fixtures carry no
 *  oracle text: the card's real line is put back, as Scryfall sends it). */
const RULES = [
  { signature: "textless/2015", raw: signaturePrintings["sch-3"], oracle: "At the beginning of your upkeep, reveal the top card of your library and put that card into your hand. You lose life equal to its mana value.", landing: "m15textless", standIn: "m15" },
  { signature: "textless/2015", raw: signaturePrintings["pf19-1"], oracle: "Lightning Bolt deals 3 damage to any target.", landing: "m15textless", standIn: "m15" },
  // (Urza's Saga SCH #29, the promos' one land, never remixes onto the
  // textless land frame: its chapters are rules, and its stand-in is the
  // saga — tests/unit/scryfall/textless-imports.test.ts.)
  // A colourless non-artifact promo: the grey-rim gap, on the frame all the same.
  { signature: "textless/2015+grey-rim", raw: textlessPrintings["sch-32"], oracle: "Your opponents can't cast spells with even mana values. (Zero is even.)\nYour opponents can't block with creatures with even mana values.", landing: "m15textless", standIn: "m15" },
  // The other designs, nearest the textless frames (2026-11-30).
  { signature: "textless/2015/land", raw: importPrintings["sld-2794"], oracle: null, landing: "m15textlessland", standIn: "m15land" },
  { signature: "textless/2015/one-off", raw: textlessPrintings["sld-758"], oracle: null, landing: "m15textlessland", standIn: "m15land" },
  { signature: "textless/old-frame", raw: signaturePrintings["p07-1"], oracle: "Destroy all creatures. They can't be regenerated.", landing: "m15textless", standIn: "modern" },
  { signature: "textless/old-frame", raw: signaturePrintings["p10-1"], oracle: "Lightning Bolt deals 3 damage to any target.", landing: "m15textless", standIn: "modern" },
  // (…its textless body since TODO 4.15c, the frame the rule names once verified.)
  { signature: "textless/future", raw: signaturePrintings["fut-19"], oracle: "Rampage 1", landing: "futuretextless", standIn: "m15" },
  { signature: "borderless/textless", raw: signaturePrintings["msh-385"], oracle: "{T}: Add {C}.", landing: "m15textless", standIn: "m15artifact" },
  // (borderless/basic/textless left the family on 2026-11-30: the borderless
  // textless basics land on the land frame, as the borderless basics do.)
] as const;

function remixOf(rule: (typeof RULES)[number], verifiedKeys: ReadonlySet<string>) {
  const raw = structuredClone(rule.raw) as Record<string, unknown>;
  if (rule.oracle) raw.oracle_text = rule.oracle;
  const patch = mapScryfallToFormPatch(scryfallCardSchema.parse(raw));
  expect(patch.frame_match?.signature).toBe(rule.signature);
  const resolved = scryfallRemixMechanics(patch, "Entry", verifiedKeys);
  if (!resolved.ok) throw new Error(resolved.error);
  const m = resolved.mechanics;
  const save = (flavorText: string | null, rulesText: string | null | undefined = m.rules_text) => {
    const card = {
      template: m.frame_template,
      cardType: m.card_type,
      supertype: m.supertype,
      subtypes: m.subtypes,
      rulesText,
      flavorText,
      power: m.power,
      toughness: m.toughness,
      colorIdentity: m.color_identity ?? (["colorless"] as ColorIdentity[]),
      verifiedKeys,
    };
    return { before: autoTokenTextBoxFrame(card), after: remixSavedFrame({ ...card, standIn: m.text_stand_in }), card };
  };
  return { m, save };
}

describe("the `textless` family once its frames are flagged textless", () => {
  for (const rule of RULES) {
    const name = `${rule.signature} — ${(rule.raw as { name: string }).name} ${(rule.raw as { set: string }).set.toUpperCase()}`;

    it(`${name}: the frame verified → a remix with text keeps the stand-in (${rule.standIn}), one with none keeps the textless frame`, () => {
      const { m, save } = remixOf(rule, ALL);
      // The import's verified landing, as since #529 — and its stand-in:
      // where the same printing lands while the frame is unticked.
      expect(m.frame_template).toBe(rule.landing);
      expect(m.text_stand_in).toBe(rule.standIn);
      expect(remixOf(rule, UNTICKED).m.frame_template).toBe(rule.standIn);

      const withFlavour = save("New flavour.");
      expect(frameHidesRulesBoxText(withFlavour.before, withFlavour.card)).toBe(true);
      expect(withFlavour.after).toBe(rule.standIn);
      expect(frameGateError(withFlavour.after, withFlavour.card.colorIdentity, ALL)).toBeNull();

      // Copied rules alone are text too.
      if (m.rules_text?.trim()) expect(save(null).after).toBe(rule.standIn);
      // No rules, no flavour (the identity's flavour is nullable): nothing
      // is hidden, the textless landing stands.
      expect(save(null, null).after).toBe(rule.landing);

      // One face, one credit, either way.
      expect(m.back_face).toBeUndefined();
      expect(remixCreditsOf({ frame_template: withFlavour.after })).toBe(remixCreditsOf(m));
    });

    it(`${name}: the frame unverified → unchanged (no stand-in needed, the landing draws the text)`, () => {
      for (const verified of [UNTICKED, PROD]) {
        const { m, save } = remixOf(rule, verified);
        expect(FAMILY).not.toContain(m.frame_template);
        expect(m.text_stand_in).toBeUndefined();
        for (const flavour of ["New flavour.", null]) {
          const { before, after } = save(flavour);
          expect(after).toBe(before);
          expect(after).toBe(m.frame_template);
        }
      }
    });
  }
});
