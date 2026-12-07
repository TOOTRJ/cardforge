import { describe, expect, it } from "vitest";
import fixture from "./fixtures/mutate-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { publicFrameLabel } from "@/lib/frames/requested-frames";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — every mutate printing on Scryfall (`keyword:mutate`,
// 146, captured 2026-12-04: fixtures/mutate-printings.json) through the
// import:
//   • the 2020 bordered design (black border, 2015 frame, no showcase /
//     inverted dress: IKO, C20 + its oversized #12, the Ikoria promos, PL22,
//     DMC, MOC, The List — and Magic Online's promos of it) is `mutate/2015`:
//     NEAREST on M15 until the mutate frame is verified in the card's colour,
//     then EXACT on it — the crown and the gold-split pair drawn there;
//   • every other printing (the IKO showcase, borderless Ikoria / Godzilla,
//     Pip-Boy, Magic Online's `inverted` promos) keeps main's match (owner
//     answer 7) — held to main by mutate-fallback-main.test.ts.
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as unknown as { printings: Record<string, ScryfallCard> }).printings;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const MUTATE_TICKS = new Set(KEYS.map((k) => frameComboKey("m15mutate", k)));
const M15_TICKS = new Set(KEYS.flatMap((k) => [frameComboKey("m15", k)]));

/** The 2020 bordered design: black border, the 2015 frame, no showcase or
 *  inverted dress. */
const isDesignA = (card: ScryfallCard) =>
  card.frame === "2015" &&
  card.border_color === "black" &&
  !(card.frame_effects ?? []).some((effect) => ["showcase", "inverted"].includes(effect));

describe("mutate printings (TODO 4.7's mutate)", () => {
  it("146 printings: 86 of the 2020 bordered design (60 paper, 26 Magic Online), every one a creature", () => {
    const all = Object.values(PRINTINGS);
    expect(all).toHaveLength(146);
    const designA = all.filter(isDesignA);
    expect(designA).toHaveLength(86);
    expect(designA.filter((card) => ((card as { games?: string[] }).games ?? []).includes("paper") && !(card as { digital?: boolean }).digital)).toHaveLength(60);
    for (const card of all) expect(kindFromScryfall(card), `${card.set} #${card.collector_number}`).toBe("creature");
  });

  it("the 2020 bordered design: mutate/2015, nearest on M15, the mutate frame once verified", () => {
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const match = frameMatchFromScryfall(card);
      if (!isDesignA(card)) {
        expect(match.signature, key).not.toMatch(/^mutate\//);
        continue;
      }
      // (A crowned legend or a two-colour card names that piece too before
      // the tick — M15's rule of the gap; the mutate frame draws both, so
      // it is exact there once verified: below.)
      expect(match, key).toMatchObject({ status: "nearest", template: "m15", onceVerified: "m15mutate" });
      expect(match.signature, key).toMatch(/^mutate\/2015(\+crown|\+two-colour)?$/);
      expect(match.reason, key).toMatch(/^PipGlyph's mutate frame isn't verified yet/);
      // …and main's record of it for every remix: the layout gap on M15.
      const patch = mapScryfallToFormPatch(card);
      expect(patch.printed_mutate_main?.frame_match, key).toMatchObject({ signature: "era/2015+layout", template: "m15" });
      expect(patch.printed_mutate_main?.frame_template, key).toBe("m15");
    }
  });

  it("verified, the import is EXACT on the mutate frame — the crowned gold legends and the two-colour pairs too", () => {
    const verified = new Set([...M15_TICKS, ...MUTATE_TICKS]);
    const exact = (key: string) => finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS[key]!), verified);
    for (const key of ["iko-155", "iko-7", "iko-41", "iko-84", "iko-114", "moc-275", "iko-190", "iko-179", "iko-194", "iko-178", "c20-12", "pl22-3"]) {
      const patch = exact(key);
      expect(patch.frame_template, key).toBe("m15mutate");
      expect(patch.frame_match, key).toMatchObject({ status: "exact", template: "m15mutate" });
    }
    // Short of the tick: M15, as main landed it.
    const unverified = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["iko-155"]!), M15_TICKS);
    expect(unverified.frame_template).toBe("m15");
    expect(unverified.frame_match).toMatchObject({ status: "nearest" });
  });

  it("the showcase and borderless printings, Pip-Boy and the inverted promos keep their match", () => {
    expect(frameMatchFromScryfall(PRINTINGS["iko-280"]!).signature).not.toMatch(/^mutate\//);
    expect(frameMatchFromScryfall(PRINTINGS["iko-378"]!).signature).not.toMatch(/^mutate\//);
    expect(frameMatchFromScryfall(PRINTINGS["pip-351"]!).signature).not.toMatch(/^mutate\//);
    expect(frameMatchFromScryfall(PRINTINGS["prm-80961"]!).signature).toBe("era/2015+layout");
    expect(mapScryfallToFormPatch(PRINTINGS["iko-280"]!).printed_mutate_main).toBeUndefined();
  });

  it("the request list names the frame", () => {
    expect(publicFrameLabel("mutate/2015")).toEqual({ label: "Mutate frame (2020)", detail: null });
  });
});
