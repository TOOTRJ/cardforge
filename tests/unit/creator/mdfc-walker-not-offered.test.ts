import { describe, expect, it } from "vitest";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";
import {
  CARD_KIND_VALUES,
  FRAME_COLOR_KEYS,
  dfcFrontBodyFor,
  framesForKind,
  skinVariantsFor,
  templateSupportsKind,
} from "@/lib/creator/card-kinds";
import { DFC_ICON_FAMILY_VALUES, bodyFor, type DfcLook } from "@/lib/cards/dfc";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { dfcFrontTypeError } from "@/lib/cards/dfc-gate";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { finalizeImportMatch, importFrameCandidates, remixFrameFor } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { allFixturePrintings } from "../scryfall/fixture-printings";

// ---------------------------------------------------------------------------
// TODO 5.13c: the modal walker bodies are DECLARED and drawn. Since the
// editor's walker faces (5.13d) they are offered by the EDITOR alone — the
// body tables' `modal/*/walker` rows: a modal card's planeswalker face, its
// Front face row and its back's type, through the save's gate — and by
// nothing else, ticked or not: no kind's gallery or skin (they are no
// layout templates), no AI frame (owner Q10), no import or chooser (5.13e),
// no remix. The frame-picker recording (frame-picker-groups.test.ts) leaves
// every new template out of its comparison, so this file asks each offer
// path directly, with EVERY combo verified (the bodies' own included).
// ---------------------------------------------------------------------------

const WALKERS: readonly FrameTemplate[] = ["m15pwmdfcfront", "m15pwmdfcback"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const names = (value: unknown) => /m15pwmdfc(front|back)/.test(JSON.stringify(value) ?? "");
const DFC_LOOK_VALUES: readonly DfcLook[] = ["bordered", "borderless"];
const IDENTITIES: ColorIdentity[][] = [[], ["white"], ["blue"], ["black"], ["red"], ["green"], ["white", "blue"], ["black", "red", "green"]];

describe("the modal walker bodies are offered by the editor's walker faces alone (5.13d)", () => {
  it("are real templates (the guard below is not vacuous)", () => {
    for (const t of WALKERS) expect(FRAME_TEMPLATE_VALUES).toContain(t);
    expect(names({ template: "m15pwmdfcfront" })).toBe(true);
  });

  it("no kind's gallery, skin or gate takes them; the body tables name them for a modal card's planeswalker face alone", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(names(framesForKind(kind, EVERY)), kind).toBe(false);
      for (const base of FRAME_TEMPLATE_VALUES) expect(skinVariantsFor(kind, base).filter((t) => WALKERS.includes(t)), `${kind}/${base}`).toEqual([]);
      for (const t of WALKERS) expect(templateSupportsKind(t, kind), `${t}/${kind}`).toBe(false);
      for (const type of [...CARD_TYPE_VALUES, null] as (CardType | null)[])
        for (const look of DFC_LOOK_VALUES) {
          // (The Front face row's Planeswalker chip on a bordered modal card.)
          if (kind === "mdfc" && type === "planeswalker" && look === "bordered") expect(dfcFrontBodyFor(kind, type, look)).toBe("m15pwmdfcfront");
          else expect(WALKERS, `${kind}/${type}/${look}`).not.toContain(dfcFrontBodyFor(kind, type, look));
        }
    }
    for (const layout of ["transform", "modal"] as const)
      for (const role of ["front", "back"] as const)
        for (const type of [...CARD_TYPE_VALUES, null])
          for (const family of DFC_ICON_FAMILY_VALUES)
            for (const look of DFC_LOOK_VALUES) {
              const body = bodyFor(layout, role, type, family, look);
              const editor = layout === "modal" && type === "planeswalker" && look === "bordered";
              if (editor) expect(body, `${role}/${family}`).toBe(role === "front" ? "m15pwmdfcfront" : "m15pwmdfcback");
              else expect(WALKERS, `${layout}/${role}/${type}/${family}/${look}`).not.toContain(body);
            }
    // The save's double-faced gate takes a planeswalker on the walker FRONT
    // and nothing else.
    for (const type of [...CARD_TYPE_VALUES, null]) expect(dfcFrontTypeError("m15pwmdfcfront", type) === null, String(type)).toBe(type === "planeswalker");
    expect(frameKindGateError("m15pwmdfcfront", { cardType: "planeswalker", supertype: "Legendary", subtypes: ["Rowan"], title: "Rowan", rulesText: "+1: A." })).toBeNull();
  });

  it("no card type's frame choices, no random or requested AI frame, no AI dialog frame", () => {
    for (const cardType of CARD_TYPE_VALUES) {
      for (const supertype of ["", "Legendary"]) expect(names(frameChoicesForType(cardType, EVERY, supertype)), `${cardType}/${supertype}`).toBe(false);
      for (const colorIdentity of IDENTITIES) {
        for (let seed = 0; seed < 24; seed += 1) {
          const random = () => ((seed * 7919 + 17) % 100) / 100;
          const picked = resolveGeneratedFrame({ cardType, requested: "random", colorIdentity, verifiedKeys: EVERY, random });
          expect(WALKERS, `${cardType}/${colorIdentity.join("")}/${seed}`).not.toContain(picked);
        }
        // Asked for BY NAME, the generator still lands elsewhere (none).
        for (const t of WALKERS) {
          const asked = resolveGeneratedFrame({ cardType, requested: t, colorIdentity, verifiedKeys: EVERY, fallback: "none" });
          expect(WALKERS, `${cardType}/${colorIdentity.join("")} asked ${t}`).not.toContain(asked);
        }
      }
    }
    for (const kind of AI_DIALOG_KINDS) for (const colorKey of [...FRAME_COLOR_KEYS, null]) expect(names(aiFrameOptions(kind, EVERY, colorKey)), `${kind}/${colorKey}`).toBe(false);
  });

  it("no import lands on them, no chooser lists them, no remix takes them — every fixture printing", () => {
    let checked = 0;
    for (const [key, card] of allFixturePrintings()) {
      const parsed = scryfallCardSchema.safeParse(card);
      if (!parsed.success) continue;
      const patch = finalizeImportMatch(mapScryfallToFormPatch(parsed.data), EVERY);
      expect(names({ frame_template: patch.frame_template, match: patch.frame_match, back: patch.back_face?.frame_style }), key).toBe(false);
      const plan = importFramePlan(patch, EVERY, "m15");
      expect(names(plan), key).toBe(false);
      const remix = remixFrameFor(patch, EVERY);
      expect(names(remix), key).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(4000);
    // The import's candidate frames for a walker of every colour.
    for (const cardType of ["planeswalker", "creature"] as const) {
      expect(names(importFrameCandidates({ wanted: "m15pw", cardType, supertype: "Legendary", rulesText: "+1: A." } as never)), cardType).toBe(false);
    }
  }, 600_000);

  it("an own card stored on a walker body remixes onto another frame (the default landing), never back onto it", () => {
    for (const t of WALKERS) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        const identity = IDENTITIES[Math.max(0, ["c", "w", "u", "b", "r", "g", "m"].indexOf(colorKey))] ?? [];
        const remix = ownCardRemixFrame(
          {
            card_type: "planeswalker",
            supertype: "Legendary",
            subtypes: ["Rowan"],
            title: "Rowan, Scholar of Sparks",
            rules_text: "+1: A.",
            frame_style: { template: t },
            color_identity: identity,
            back_face: null,
          },
          EVERY,
        );
        expect(WALKERS, `${t}/${colorKey}`).not.toContain(remix.frame_template);
      }
    }
  });
});
