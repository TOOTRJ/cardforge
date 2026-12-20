import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/reference-printings.json";
import fuseFixture from "../scryfall/fixtures/fuse-printings.json";
import references from "@/lib/cards/frame-references.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// A DIGITAL printing as a reference (the #873 check, L5): Magic Online /
// Arena renders — PIO's fuse cards are the only black and green fuse
// "printings" on the 2015 frame — were never printed on paper. The frame
// review SAYS so on every row it is pinned to (a warning, as #872's rule
// for a nearest printing: never a refusal — a frame with no paper printing
// in a colour may have nothing else), and only for a printing Scryfall
// marks `digital`. The curated references were checked against Scryfall
// when this landed: none is digital.
// ---------------------------------------------------------------------------

const FUSE = (fuseFixture as unknown as { printings: Record<string, unknown> }).printings;
const fuseCard = (key: string) => scryfallCardSchema.parse(FUSE[key]);
const printings = printingsData as Record<string, unknown>;
const refCard = (id: string) => scryfallCardSchema.parse(printings[id]);
const DIGITAL = /is a digital printing — a render from a digital game, never printed on paper/;
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];

describe("a digital printing pinned as a reference", () => {
  it("keeps Scryfall's `digital` through the parse (the review reads the parsed card)", () => {
    expect(fuseCard("pio-387").digital).toBe(true);
    expect(fuseCard("cmr-456").digital).toBe(false);
  });

  it("warns, never refuses: PIO #387 Down // Dirty on the fuse dress's black row, PIO #384 Alive // Well on its green row", () => {
    const down = validateReferenceForCombo(fuseCard("pio-387"), "fuse", "b");
    expect(down.errors).toEqual([]);
    expect(down.warnings.join(" ")).toMatch(DIGITAL);
    expect(down.warnings.join(" ")).toMatch(/Down \/\/ Dirty \(PIO #387\)/);
    const alive = validateReferenceForCombo(fuseCard("pio-384"), "fuse", "g");
    expect(alive.errors).toEqual([]);
    expect(alive.warnings.join(" ")).toMatch(DIGITAL);
  });

  it("says it on EVERY row a digital printing reaches — accepted or refused, every frame, every colour", () => {
    const pio = Object.keys(FUSE).filter((key) => fuseCard(key).digital === true);
    expect(pio.length).toBeGreaterThanOrEqual(10);
    for (const key of pio) {
      const card = fuseCard(key);
      for (const template of FRAME_TEMPLATE_VALUES) {
        for (const colorKey of KEYS) {
          const { warnings } = validateReferenceForCombo(card, template, colorKey);
          expect(warnings.filter((w) => DIGITAL.test(w)), `${key} ${template}/${colorKey}`).toHaveLength(1);
        }
      }
    }
    // Every printing × every template × every colour: about 1 s on a laptop,
    // 2–5 s on a loaded CI shard (it timed out at 5 s twice on #927's) — a
    // limit with room, never fewer rows.
  }, 30_000);

  it("says it on a back body's row too (the early return for a DFC back)", () => {
    const delver = refCard("6904ea20-e504-47da-95a0-08739fdde260"); // Delver of Secrets, m15dfcback/u
    expect(validateReferenceForCombo(delver, "m15dfcback", "u").warnings.join(" ")).not.toMatch(DIGITAL);
    const digitalDelver = { ...delver, digital: true } as ScryfallCard;
    const back = validateReferenceForCombo(digitalDelver, "m15dfcback", "u");
    expect(back.errors).toEqual(validateReferenceForCombo(delver, "m15dfcback", "u").errors);
    expect(back.warnings.join(" ")).toMatch(DIGITAL);
  });

  it("never on a paper printing, and the warning changes no row's errors", () => {
    for (const key of Object.keys(FUSE)) {
      const card = fuseCard(key);
      const paper = { ...card, digital: false } as ScryfallCard;
      for (const template of ["split", "fuse"] as FrameTemplate[]) {
        for (const colorKey of KEYS) {
          const asPaper = validateReferenceForCombo(paper, template, colorKey);
          expect(asPaper.warnings.join(" "), `${key} ${template}/${colorKey}`).not.toMatch(DIGITAL);
          expect(validateReferenceForCombo(card, template, colorKey).errors, `${key} ${template}/${colorKey}`).toEqual(asPaper.errors);
        }
      }
    }
  });

  it("refuses none of the curated references (none is digital: each stays accepted with or without the flag)", () => {
    let checked = 0;
    for (const [template, entry] of Object.entries(references as Record<string, { colors?: Record<string, { scryfallId: string }[] | null> }>)) {
      if (!(FRAME_TEMPLATE_VALUES as readonly string[]).includes(template)) continue;
      for (const [colorKey, refs] of Object.entries(entry.colors ?? {})) {
        for (const ref of refs ?? []) {
          const card = refCard(ref.scryfallId);
          const before = validateReferenceForCombo(card, template as FrameTemplate, colorKey).errors;
          const asDigital = validateReferenceForCombo({ ...card, digital: true } as ScryfallCard, template as FrameTemplate, colorKey);
          expect(asDigital.errors, `${template}/${colorKey} ${ref.scryfallId}`).toEqual(before);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
