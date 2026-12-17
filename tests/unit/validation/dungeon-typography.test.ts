import { describe, expect, it } from "vitest";
import { dungeonEntryOf, dungeonTextError, isDungeonEntryShaped } from "@/lib/cards/dungeon";
import {
  commitDungeonEntry,
  commitDungeonRoom,
  composeDungeonText,
  dungeonDocOf,
  dungeonTextTypeset,
  renameDungeonRoom,
  setDungeonEntry,
  setDungeonRoomEffect,
  tidyDungeonRoom,
} from "@/lib/creator/dungeon-rooms";
import { dungeonEntryTypography, withPrintTypography, withPrintTypographyUpdate } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 2 (#920, the review's 4th finding) — a dungeon room's NAME
// in print's typography: ONE rule on both sides — the room editor's blur,
// the plain text box's blur and the server's pass (withPrintTypography /
// withPrintTypographyUpdate, what both card actions run). A name is set as
// a NAME (never a list bullet; two hyphens an unspaced dash — a spaced one
// would part the name from its effect), its effect as rules text, and a
// name's typography never leaves a "(Leads to: …)" pointing at nothing:
// every link that named the room follows it in the same pass.
// ---------------------------------------------------------------------------

const STORED = ["Gate — Scry 1. (Leads to: Vault)", "Vault — Draw a card. (Leads to: End)", "End — Win."].join("\n");
const stored = { card_type: "dungeon", frame_style: { template: "dungeon", finish: "regular" }, rules_text: STORED };
const edit = (rules_text: string) => (withPrintTypographyUpdate({ rules_text } as never, stored as never) as unknown as { rules_text: string }).rules_text;
const create = (rules_text: string) =>
  (withPrintTypography({ rules_text, card_type: "dungeon", frame_style: { template: "dungeon", finish: "regular" } } as never) as unknown as {
    rules_text: string;
  }).rules_text;

/** The room editor: a room renamed in its box, then left (its blur). */
function renamedInEditor(from: string, to: string): string {
  const doc = dungeonDocOf(STORED);
  const key = doc.rooms.find((room) => room.name === from)!.key;
  return composeDungeonText(tidyDungeonRoom(renameDungeonRoom(doc, key, to), key, STORED));
}

describe("a room name's typography, the same on both sides", () => {
  it("“* Vault”: a name, never a list item — the editor, the edit's save and a new card's agree, and the map still reads", () => {
    const sent = renamedInEditor("Vault", "* Vault");
    expect(sent).toBe(["Gate — Scry 1. (Leads to: * Vault)", "* Vault — Draw a card. (Leads to: End)", "End — Win."].join("\n"));
    expect(dungeonTextError(sent)).toBeNull();
    expect(edit(sent)).toBe(sent);
    expect(create(sent)).toBe(sent);
  });

  it("“* Gate”, the start (no link names it): kept as typed — never a bullet, silently", () => {
    const sent = renamedInEditor("Gate", "* Gate");
    expect(sent.split("\n")[0]).toBe("* Gate — Scry 1. (Leads to: Vault)");
    expect(edit(sent)).toBe(sent);
    expect(create(sent)).toBe(sent);
    expect(dungeonTextError(edit(sent))).toBeNull();
  });

  it("“Mind--Flayer Den” typed in the text: an unspaced dash, one name — and the links that name it follow", () => {
    const typed = ["Gate — Scry 1. (Leads to: Mind--Flayer Den)", "Mind--Flayer Den — Draw a card. (Leads to: End)", "End — Win."].join("\n");
    const set = ["Gate — Scry 1. (Leads to: Mind—Flayer Den)", "Mind—Flayer Den — Draw a card. (Leads to: End)", "End — Win."].join("\n");
    // The plain text box's blur (an edit: Gate's words are the card's own).
    expect(dungeonTextTypeset(typed, STORED)).toBe(set);
    // …and a new card's.
    expect(dungeonTextTypeset(typed, null)).toBe(set);
    // The server: the same, whichever it is handed.
    expect(edit(typed)).toBe(set);
    expect(create(typed)).toBe(set);
    expect(edit(set)).toBe(set);
    for (const text of [set, edit(typed), create(typed)]) expect(dungeonTextError(text)).toBeNull();
  });

  it("renamed in the editor: the blur sets the dash, and every link follows; the server leaves it", () => {
    const sent = renamedInEditor("Vault", "Mind--Flayer Den");
    expect(sent).toBe(["Gate — Scry 1. (Leads to: Mind—Flayer Den)", "Mind—Flayer Den — Draw a card. (Leads to: End)", "End — Win."].join("\n"));
    expect(edit(sent)).toBe(sent);
    expect(dungeonTextError(sent)).toBeNull();
  });

  it("an edited room's effect is rules text; the rooms the save did not change keep their characters", () => {
    const typed = ["Gate — Scry 1. (Leads to: Vault)", "Vault — Draw a card -- then \"win\". (Leads to: End)", "End — Win."].join("\n");
    expect(edit(typed)).toBe(["Gate — Scry 1. (Leads to: Vault)", "Vault — Draw a card — then “win”. (Leads to: End)", "End — Win."].join("\n"));
    const kept = "Gate — Scry 1. (Leads to: Vault)\nVault — Draw a card. (Leads to: End)\nEnd — Win. It's over.";
    expect(edit(kept)).toBe("Gate — Scry 1. (Leads to: Vault)\nVault — Draw a card. (Leads to: End)\nEnd — Win. It’s over.");
  });
});

// ---------------------------------------------------------------------------
// #920 round 2 (3): on an EDIT the unit is the BOX — a room's name is set
// only when its name changed against the stored card, its effect only when
// its effect did, and the links follow a name only when it was set: an
// edit never changes a box its maker did not touch (CLAUDE.md). The client
// (the room editor's blur, the text box's) and the server alike. A new
// card's every box is set, as before.
// ---------------------------------------------------------------------------

describe("an edit sets the boxes it changed, never the others", () => {
  const BOXED = [
    "Gate — Scry 1. (Leads to: Hall--Way, Maker's Den)",
    "Hall--Way — Draw a card -- it's yours. (Leads to: End)",
    "Maker's Den — Scry 2. (Leads to: End)",
    "End — Win.",
  ].join("\n");
  const boxedCard = { card_type: "dungeon", frame_style: { template: "dungeon", finish: "regular" }, rules_text: BOXED };
  const serverEdit = (rules_text: string) =>
    (withPrintTypographyUpdate({ rules_text } as never, boxedCard as never) as unknown as { rules_text: string }).rules_text;
  const at = (i: number, line: string) => BOXED.split("\n").map((l, j) => (j === i ? line : l)).join("\n");
  /** The room editor: a room's effect typed, then left. */
  const effectInEditor = (room: string, effect: string) => {
    const doc = dungeonDocOf(BOXED);
    const key = doc.rooms.find((r) => r.name === room)!.key;
    return composeDungeonText(commitDungeonRoom(setDungeonRoomEffect(doc, key, effect), key, BOXED));
  };
  const nameInEditor = (room: string, name: string) => {
    const doc = dungeonDocOf(BOXED);
    const key = doc.rooms.find((r) => r.name === room)!.key;
    return composeDungeonText(commitDungeonRoom(renameDungeonRoom(doc, key, name), key, BOXED));
  };

  it("Hall--Way's effect edited: its name keeps its two hyphens and Gate's line is untouched", () => {
    const typed = at(1, "Hall--Way — Draw two cards -- it's yours. (Leads to: End)");
    const want = at(1, "Hall--Way — Draw two cards — it’s yours. (Leads to: End)");
    expect(effectInEditor("Hall--Way", "Draw two cards -- it's yours.")).toBe(want);
    expect(dungeonTextTypeset(typed, BOXED)).toBe(want);
    expect(serverEdit(typed)).toBe(want);
    expect(serverEdit(want)).toBe(want);
  });

  it("Maker's Den's effect edited: its name keeps its straight apostrophe", () => {
    const typed = at(2, 'Maker\'s Den — Scry 3 -- "deep". (Leads to: End)');
    const want = at(2, "Maker's Den — Scry 3 — “deep”. (Leads to: End)");
    expect(effectInEditor("Maker's Den", 'Scry 3 -- "deep".')).toBe(want);
    expect(dungeonTextTypeset(typed, BOXED)).toBe(want);
    expect(serverEdit(typed)).toBe(want);
  });

  it("a name edited: the name is set and its links follow — the room's effect is left as stored", () => {
    const typed = [
      "Gate — Scry 1. (Leads to: Hall--Ways, Maker's Den)",
      "Hall--Ways — Draw a card -- it's yours. (Leads to: End)",
      "Maker's Den — Scry 2. (Leads to: End)",
      "End — Win.",
    ].join("\n");
    const want = [
      "Gate — Scry 1. (Leads to: Hall—Ways, Maker's Den)",
      "Hall—Ways — Draw a card -- it's yours. (Leads to: End)",
      "Maker's Den — Scry 2. (Leads to: End)",
      "End — Win.",
    ].join("\n");
    expect(nameInEditor("Hall--Way", "Hall--Ways")).toBe(want);
    expect(dungeonTextTypeset(typed, BOXED)).toBe(want);
    expect(serverEdit(typed)).toBe(want);
    expect(dungeonTextError(want)).toBeNull();
  });

  it("an untouched edit: byte for byte, both sides", () => {
    expect(dungeonTextTypeset(BOXED, BOXED)).toBe(BOXED);
    expect(serverEdit(BOXED)).toBe(BOXED);
    const doc = dungeonDocOf(BOXED);
    for (const room of doc.rooms) expect(composeDungeonText(commitDungeonRoom(doc, room.key, BOXED))).toBe(BOXED);
  });

  it("a new card: every box set, as before", () => {
    const set = create(BOXED);
    expect(set.split("\n")[1]).toBe("Hall—Way — Draw a card — it’s yours. (Leads to: End)");
    expect(set.split("\n")[0]).toBe("Gate — Scry 1. (Leads to: Hall—Way, Maker’s Den)");
    expect(dungeonTextTypeset(BOXED, null)).toBe(set);
  });
});

describe("the entry line's typography (PR 4): a box of its own, rules text, the same on both sides", () => {
  const ENTERED = [`You can't enter unless you "venture."`, "Gate — Scry 1. (Leads to: End)", "End — Win."].join("\n");
  const enteredCard = { card_type: "dungeon", frame_style: { template: "dungeon", finish: "regular" }, rules_text: ENTERED };
  const serverEdit = (rules_text: string) =>
    (withPrintTypographyUpdate({ rules_text } as never, enteredCard as never) as unknown as { rules_text: string }).rules_text;
  const SET = `You can’t enter unless you “venture.”`;

  it("a new card: the entry line set as rules text (curly quotes), the rooms as before — editor, plain box and server agree", () => {
    const want = [SET, "Gate — Scry 1. (Leads to: End)", "End — Win."].join("\n");
    expect(create(ENTERED)).toBe(want);
    expect(dungeonTextTypeset(ENTERED, null)).toBe(want);
    expect(composeDungeonText(commitDungeonEntry(dungeonDocOf(ENTERED), null))).toBe(want);
  });

  it("an untouched edit: the stored entry line byte for byte, both sides (the editor's blur too)", () => {
    expect(serverEdit(ENTERED)).toBe(ENTERED);
    expect(dungeonTextTypeset(ENTERED, ENTERED)).toBe(ENTERED);
    expect(composeDungeonText(commitDungeonEntry(dungeonDocOf(ENTERED), ENTERED))).toBe(ENTERED);
  });

  it("an edit of a room leaves the entry line it did not touch; an edit of the entry line sets it and leaves the rooms", () => {
    const roomEdited = ENTERED.replace("Scry 1.", "Scry 2 -- now.");
    expect(serverEdit(roomEdited)).toBe(ENTERED.replace("Scry 1.", "Scry 2 — now."));
    const doc = dungeonDocOf(ENTERED);
    const typed = setDungeonEntry(doc, `Only "brave" souls.`);
    expect(composeDungeonText(commitDungeonEntry(typed, ENTERED))).toBe(ENTERED.replace(`You can't enter unless you "venture."`, "Only “brave” souls."));
    expect(serverEdit(composeDungeonText(typed))).toBe(ENTERED.replace(`You can't enter unless you "venture."`, "Only “brave” souls."));
  });
});

describe("the entry line's two hyphens (#922 review 1): an UNSPACED em dash — never a spaced one, which would make the line a room", () => {
  const ROOMS = ["Gate — Scry 1. (Leads to: End)", "End — Win."];
  // Typed → as print sets it, the line still the entry line.
  const VARIANTS: [string, string][] = [
    ["Beware--the dead walk here", "Beware—the dead walk here"],
    ["Beware--", "Beware—"],
    ["--beware", "—beware"],
  ];
  for (const [typed, set] of VARIANTS) {
    it(`“${typed}” → “${set}” on the server (new card and edit) and on the editor's blur — still the entry line, still saveable`, () => {
      const text = [typed, ...ROOMS].join("\n");
      const want = [set, ...ROOMS].join("\n");
      // The server's pass (both card actions): a new card, and an edit that typed it.
      expect(create(text)).toBe(want);
      expect(edit(text)).toBe(want);
      // The plain text box's blur and the Entry line box's blur.
      expect(dungeonTextTypeset(text, null)).toBe(want);
      expect(composeDungeonText(commitDungeonEntry(setDungeonEntry(dungeonDocOf(ROOMS.join("\n")), typed), ROOMS.join("\n")))).toBe(want);
      // Read back: the entry line, and a dungeon the save takes.
      expect(dungeonEntryOf(want)?.text).toBe(set);
      expect(dungeonTextError(want)).toBeNull();
    });
  }
  it("no entry-shaped line comes out of the entry's typography as anything else (and a second pass changes nothing)", () => {
    const parts = ["Beware", "--", "-", "'", '"', "the dead", " ", "* ", "{T}", "\t", "x--y", "---", "1--2", "—"];
    let seen = 0;
    for (const a of parts) {
      for (const b of parts) {
        for (const c of parts) {
          const line = `${a}${b}${c}`;
          if (!isDungeonEntryShaped(line)) continue;
          seen += 1;
          const set = dungeonEntryTypography(line);
          expect(isDungeonEntryShaped(set), JSON.stringify(line)).toBe(true);
          expect(dungeonEntryTypography(set), JSON.stringify(line)).toBe(set);
        }
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
});
