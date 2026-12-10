import { describe, expect, it } from "vitest";
import { MUTATE_REMINDER, mergeMutateFill, saysMutateKeyword } from "@/lib/cards/mutate";
import { mutatePartsTypeset, stepMutateFollow, type MutateFollowState } from "@/lib/creator/mutate-follow";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { templateRefusesKind } from "@/lib/creator/card-kinds";
import { withPrintTypographyUpdate } from "@/lib/validation/print-typography";
import { aiFrameOptions } from "@/lib/ai/frame-choices";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — the creator's and the server's halves of the frame:
//   • the follow (owner answer 2): a NEW creature whose text opens with a
//     Mutate line takes the frame where it is verified, and leaves it when
//     the line goes; other kinds and frames never move;
//   • the AI (its own PR, owner Q8 (a)): a generated creature with its
//     Mutate line follows onto it as the creator's new card does, a frame
//     named stays; a fill writes the box under the card's own Mutate line;
//   • print typography by PART (an edit never changes a part its maker
//     didn't touch): the Mutate line and the box, client and server.
// ---------------------------------------------------------------------------

const GEMRAZER = `Mutate {1}{G}{G} ${MUTATE_REMINDER}\nReach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.`;

describe("the follow", () => {
  const step = (over: Partial<MutateFollowState>) =>
    stepMutateFollow({ kind: "creature", template: "m15", rulesText: GEMRAZER, followed: false, ended: false, available: () => true, ...over });

  it("a creature on M15 takes the mutate frame when its text opens with the Mutate keyword — where available", () => {
    expect(saysMutateKeyword(GEMRAZER)).toBe(true);
    expect(step({})).toEqual({ template: "m15mutate", followed: true });
    expect(step({ available: () => false })).toEqual({ template: "m15", followed: false });
    expect(step({ rulesText: "Flying" })).toEqual({ template: "m15", followed: false });
  });

  it("…and goes back to M15 when the keyword goes — only off the frame the FOLLOW chose", () => {
    expect(step({ template: "m15mutate", rulesText: "Flying", followed: true })).toEqual({ template: "m15", followed: false });
    // A mutate frame picked by hand (or brought by an import) is never taken off.
    expect(step({ template: "m15mutate", rulesText: "Flying", followed: false })).toEqual({ template: "m15mutate", followed: false });
    expect(step({ template: "m15mutate", followed: true })).toEqual({ template: "m15mutate", followed: true });
  });

  it("a hand pick ends the follow: nothing moves either way", () => {
    expect(step({ ended: true })).toEqual({ template: "m15", followed: false });
    expect(step({ template: "m15mutate", rulesText: "Flying", followed: true, ended: true })).toEqual({ template: "m15mutate", followed: false });
  });

  it("nothing else moves: other frames, other kinds", () => {
    expect(step({ template: "m15nyx" }).template).toBe("m15nyx");
    expect(step({ template: "m15borderless" }).template).toBe("m15borderless");
    expect(step({ kind: "instant" }).template).toBe("m15");
    expect(step({ kind: undefined }).template).toBe("m15");
  });

  it("reads the KEYWORD: a cost or a reminder half typed is still a Mutate line to the follow (no flicker)", () => {
    for (const typing of ["Mutate", "Mutate {", "Mutate {}{G}", "mutate {2}{G} (If you ca", `Mutate {2}{G} ${MUTATE_REMINDER}`, "  Mutate {X}\nReach"]) {
      expect(saysMutateKeyword(typing), typing).toBe(true);
    }
    for (const other of ["Mutated creatures you control get +1/+1.", "Flying\nMutate {2}", "", null]) {
      expect(saysMutateKeyword(other), String(other)).toBe(false);
    }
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

describe("the AI follows as the creator does (the frame's AI PR, owner Q8 (a) — PR 1 kept it off)", () => {
  const verified = new Set(["w", "u", "b", "r", "g", "c", "m"].flatMap((k) => [frameComboKey("m15", k), frameComboKey("m15mutate", k)]));

  it("a random design with its Mutate line follows onto the frame where it is verified; a frame named stays", () => {
    const resolve = (requested: string, rulesText: string, keys: ReadonlySet<string> = verified) =>
      resolveGeneratedFrame({
        cardType: "creature",
        requested: requested as never,
        colorIdentity: ["green"],
        verifiedKeys: keys,
        face: { cardType: "creature", subtypes: ["Beast"], rulesText },
        random: () => 0,
        fallback: "none",
      });
    // (Only M15 and the frame verified: the random draw is the frame, M15 gave way.)
    expect(resolve("random", GEMRAZER)).toBe("m15mutate");
    expect(resolve("m15mutate", GEMRAZER)).toBe("m15mutate");
    // M15 picked = M15 (owner Q8 (a)).
    expect(resolve("m15", GEMRAZER)).toBe("m15");
    // No Mutate line: never the frame — a request for it means M15.
    expect(resolve("random", "Flying")).toBe("m15");
    expect(resolve("m15mutate", "Flying")).toBe("m15");
    // The frame not verified in the colour: M15.
    expect(resolve("random", GEMRAZER, new Set([frameComboKey("m15", "g")]))).toBe("m15");
  });

  it("…and is offered by the AI dialog for the Creature kind alone", () => {
    expect(aiFrameOptions("creature", verified, null).map((o) => o.template)).toEqual(expect.arrayContaining(["m15", "m15mutate"]));
    expect(aiFrameOptions("instant", verified, null).map((o) => o.template)).not.toContain("m15mutate");
  });

  it("a fill of the rules text keeps the card's own Mutate line and writes the box (the server's merge)", () => {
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

  it("reads a stored part as the server does: a trailing space or a Windows line end the form can't send back is no edit", () => {
    // Opened with a trailing space after the box (a seed, an old import):
    // only the cost changed — the box keeps its straight quote and its "--".
    const opened = `Mutate {2}{G}\nIt's "x" -- y `;
    const value = `Mutate {3}{G}\nIt's "x" -- y`;
    expect(mutatePartsTypeset(value, opened)).toBe(value);
    const row = { card_type: "creature", rules_text: opened, frame_style: { template: "m15mutate" } };
    expect(withPrintTypographyUpdate({ rules_text: value }, row).rules_text).toBe(value);
    // …and a CRLF the form hands back as LF.
    const crlf = `Mutate {2}{G}\r\nIt's "x" -- y`;
    expect(mutatePartsTypeset(value, crlf)).toBe(value);
    expect(withPrintTypographyUpdate({ rules_text: value }, { ...row, rules_text: crlf }).rules_text).toBe(value);
  });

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
