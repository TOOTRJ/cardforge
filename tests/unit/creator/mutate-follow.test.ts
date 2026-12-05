import { describe, expect, it } from "vitest";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";
import { mergeMutateFill, mutateFrameFor, mutatePartsTypeset, opensWithMutateLine } from "@/lib/creator/mutate-follow";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { templateRefusesKind } from "@/lib/creator/card-kinds";
import { withPrintTypographyUpdate } from "@/lib/validation/print-typography";
import { aiFrameOptions } from "@/lib/ai/frame-choices";
import { withoutMutateFrame } from "@/lib/cards/mutate-frame";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — the creator's and the server's halves of the frame:
//   • the follow (owner answer 2): a NEW creature whose text opens with a
//     Mutate line takes the frame where it is verified, and leaves it when
//     the line goes; other kinds and frames never move;
//   • the AI kept off it (PR 1): never drawn or landed on by a generated
//     card; a fill writes the box under the card's own Mutate line;
//   • print typography by PART (an edit never changes a part its maker
//     didn't touch): the Mutate line and the box, client and server.
// ---------------------------------------------------------------------------

const GEMRAZER = `Mutate {1}{G}{G} ${MUTATE_REMINDER}\nReach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.`;

describe("the follow", () => {
  it("a creature on M15 takes the mutate frame when its text opens with a Mutate line — where available", () => {
    expect(opensWithMutateLine(GEMRAZER)).toBe(true);
    expect(mutateFrameFor("creature", "m15", GEMRAZER)).toBe("m15mutate");
    expect(mutateFrameFor("creature", "m15", GEMRAZER, () => false)).toBe("m15");
    expect(mutateFrameFor("creature", "m15", "Flying")).toBe("m15");
  });

  it("…and goes back to M15 when the line goes; nothing else moves", () => {
    expect(mutateFrameFor("creature", "m15mutate", "Flying")).toBe("m15");
    expect(mutateFrameFor("creature", "m15mutate", GEMRAZER)).toBe("m15mutate");
    expect(mutateFrameFor("creature", "m15nyx", GEMRAZER)).toBe("m15nyx");
    expect(mutateFrameFor("creature", "m15borderless", GEMRAZER)).toBe("m15borderless");
    expect(mutateFrameFor("instant", "m15", GEMRAZER)).toBe("m15");
    expect(mutateFrameFor(undefined, "m15", GEMRAZER)).toBe("m15");
  });

  it("the frame dresses creatures only, and is a mutate frame by its profile", () => {
    expect(isMutateFrame("m15mutate")).toBe(true);
    expect(isMutateFrame("m15")).toBe(false);
    expect(templateRefusesKind("m15mutate", "creature")).toBe(false);
    for (const kind of ["instant", "sorcery", "enchantment", "artifact", "land", "planeswalker", "token"] as const) {
      expect(templateRefusesKind("m15mutate", kind), kind).toBe(true);
    }
  });
});

describe("the AI is kept off the frame (PR 1)", () => {
  const verified = new Set(["w", "u", "b", "r", "g", "c", "m"].flatMap((k) => [frameComboKey("m15", k), frameComboKey("m15mutate", k)]));

  it("never lands a generated creature on it — at random or asked for by name", () => {
    for (let i = 0; i < 40; i++) {
      const random = resolveGeneratedFrame({
        cardType: "creature",
        requested: "random",
        colorIdentity: ["green"],
        verifiedKeys: verified,
        face: { cardType: "creature", rulesText: GEMRAZER },
        random: () => i / 40,
      });
      expect(random).not.toBe("m15mutate");
    }
    const named = resolveGeneratedFrame({
      cardType: "creature",
      requested: "m15mutate" as never,
      colorIdentity: ["green"],
      verifiedKeys: verified,
      face: { cardType: "creature", rulesText: GEMRAZER },
      fallback: "none",
    });
    expect(named).not.toBe("m15mutate");
  });

  it("…and is never offered by the AI dialog, and the verified combos the AI reads leave it out (the Class / Case pattern)", () => {
    const options = aiFrameOptions("creature", verified, null).map((o) => o.template);
    expect(options).toContain("m15");
    expect(options).not.toContain("m15mutate");
    const kept = withoutMutateFrame(verified);
    expect([...kept].some((key) => key.startsWith("m15mutate/"))).toBe(false);
    expect(kept.has(frameComboKey("m15", "g"))).toBe(true);
    // A list without the frame comes back as it is.
    const plain = new Set([frameComboKey("m15", "g")]);
    expect(withoutMutateFrame(plain)).toBe(plain);
  });

  it("a fill of the rules text keeps the card's own Mutate line and writes the box", () => {
    expect(mergeMutateFill(GEMRAZER, "Flying\nWhenever this creature attacks, draw a card.")).toBe(
      `Mutate {1}{G}{G} ${MUTATE_REMINDER}\nFlying\nWhenever this creature attacks, draw a card.`,
    );
    // A Mutate line of the fill's own is dropped; the card's stays.
    expect(mergeMutateFill(GEMRAZER, `Mutate {5} ${MUTATE_REMINDER}\nFlying`)).toBe(`Mutate {1}{G}{G} ${MUTATE_REMINDER}\nFlying`);
    // A card with no Mutate line takes the fill as it comes.
    expect(mergeMutateFill("Trample", "Flying")).toBe("Flying");
  });
});

describe("print typography by part (an edit never changes a part its maker didn't touch)", () => {
  // A stored card whose BOX holds straight quotes (an older save) and whose
  // Mutate line holds a reminder of the maker's own with straight quotes.
  const stored = `Mutate {2}{G} (Bob's "own" words.)\nWhenever this creature mutates, create a "Feather" token.`;

  it("the creator converts only the part the maker changed against the text the card opened with", () => {
    // The cost changed: the line is converted, the box is kept as stored.
    const costEdited = stored.replace("{2}{G}", "{3}{G}");
    expect(mutatePartsTypeset(costEdited, stored)).toBe(
      `Mutate {3}{G} (Bob’s “own” words.)\nWhenever this creature mutates, create a "Feather" token.`,
    );
    // The box changed: the line is kept as stored.
    const boxEdited = stored.replace("create a", "create one");
    expect(mutatePartsTypeset(boxEdited, stored)).toBe(
      `Mutate {2}{G} (Bob's "own" words.)\nWhenever this creature mutates, create one “Feather” token.`,
    );
    expect(mutatePartsTypeset(stored, stored)).toBe(stored);
  });

  it("the server does the same on an edit of a card on the mutate frame — and converts a whole text elsewhere", () => {
    const row = { card_type: "creature", rules_text: stored, frame_style: { template: "m15mutate" } };
    const boxEdited = stored.replace("create a", "create one");
    expect(withPrintTypographyUpdate({ rules_text: boxEdited }, row).rules_text).toBe(
      `Mutate {2}{G} (Bob's "own" words.)\nWhenever this creature mutates, create one “Feather” token.`,
    );
    // An untouched text is sent back as it is stored.
    expect(withPrintTypographyUpdate({ rules_text: stored }, row).rules_text).toBe(stored);
    // On M15 (no mutate frame) a changed text is converted whole, as before.
    const m15 = { ...row, frame_style: { template: "m15" } };
    expect(withPrintTypographyUpdate({ rules_text: boxEdited }, m15).rules_text).toBe(
      `Mutate {2}{G} (Bob’s “own” words.)\nWhenever this creature mutates, create one “Feather” token.`,
    );
  });
});
