import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Room PR 2c (TODO 4.27) — the AI designs Rooms. The design ENGINE with the
// model mocked (no generation is ever run): the shape the designer and the
// judge are told, what the model is asked to write for the right door (its
// name, cost and rules text alone — its type is the left door's), the lint,
// the autofix, the plan's fit (every gate the save runs) and the per-field
// fill of a door's rules text. Print: DSK #227 Bottomless Pool // Locker
// Room, #230, #235 — "Enchantment — Room" once, two doors, the unlock
// reminder printed once by the frame's band.
// ---------------------------------------------------------------------------

type Call = { system: string; prompt: string; model: string; schema?: { safeParse: (value: unknown) => { success: boolean } } };
const s = vi.hoisted(() => ({
  calls: [] as Call[],
  answers: [] as (unknown[] | null)[],
}));

vi.mock("ai", () => ({
  generateObject: async (args: Call) => {
    s.calls.push(args);
    const cards = s.answers.shift();
    if (cards === null) throw new Error("model unavailable");
    return { object: { cards: cards ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", () => ({ designModel: () => "test/design", judgeModel: () => "test/judge" }));

import { designCards, designedCardsSchema } from "@/lib/ai/card-design";
import { designCardFill } from "@/lib/ai/card-fill";
import { fillPromptNote } from "@/lib/ai/card-fill-shared";
import {
  AI_LAYOUT_SKINS,
  LAYOUT_TEMPLATE,
  autofixLayoutFront,
  autofixLayoutParts,
  fillSecondPartOf,
  layoutFitOf,
  layoutFrameBrief,
  layoutFrameFitOf,
  layoutShapeRules,
  layoutSkinOf,
  lintLayoutDesign,
  normalizeLayoutDesign,
  secondHalfSharesPicture,
  secondPartDesignSchema,
  secondPartSchemaFor,
  type LayoutDesignCard,
} from "@/lib/ai/layout-design";
import {
  ROOM_DOOR_FILL_NOTE,
  ROOM_JUDGE_RULE,
  roomDesignForJudge,
  roomReminderProblem,
  withoutRoomReminder,
} from "@/lib/ai/room-design";
import { aiFrameOptions } from "@/lib/ai/frame-choices";
import { ROOM_REMINDER_TEXT } from "@/lib/cards/room";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { ROOM, SPLIT } from "./fixtures/layout-designs";

const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => COLOURS.map((k) => frameComboKey(t as FrameTemplate, k))));
const room = (over: Partial<LayoutDesignCard> = {}) =>
  normalizeLayoutDesign({ ...(structuredClone(ROOM) as unknown as LayoutDesignCard), ...over }, "room");
const judgeCalls = () => s.calls.filter((call) => call.model === "test/judge");
const designRoom = (card: Record<string, unknown>, answers: (unknown[] | null)[] = []) => {
  s.answers = [[card], ...answers];
  return designCards({ slots: [{ cardType: "enchantment", layout: "room", note: layoutFrameBrief("room") }] });
};

beforeEach(() => {
  s.calls = [];
  s.answers = [];
});

describe("the Room's one frame, and its borderless dress a pick", () => {
  it("is designed on the bordered Room frame; the borderless Room is never offered, taught or landed on", () => {
    expect(LAYOUT_TEMPLATE.room).toBe("room");
    expect(AI_LAYOUT_SKINS).not.toHaveProperty("room");
    expect(aiFrameOptions("room", EVERY, null).map((option) => option.template)).toEqual(["room"]);
    // …but a card already on it keeps it (as the extended-art Prepare).
    expect(layoutSkinOf("room", "m15borderlessroom")).toBe("m15borderlessroom");
    expect(layoutSkinOf("room", "room")).toBeNull();
  });

  it("one picture: the right door has no window of its own", () => {
    expect(secondHalfSharesPicture("room")).toBe(false);
  });
});

describe("what the model writes for the right door", () => {
  it("a Room's door is its name, cost and rules text alone; every other kind's second part is the schema it was", () => {
    expect(secondPartSchemaFor("split")).toBe(secondPartDesignSchema);
    expect(secondPartSchemaFor("flip")).toBe(secondPartDesignSchema);
    const door = secondPartSchemaFor("room");
    expect(door.safeParse({ title: "Hall of Portraits", cost: "{3}{U}", rules_text: "Draw two cards." }).success).toBe(true);
    expect(door.safeParse({ title: "Hall of Portraits", cost: "{3}{U}", rules_text: "Draw two cards.", card_type: "enchantment" }).success).toBe(false);
  });

  it("the design call asks for the door's shape (and a split's for its half's)", () => {
    const shaped = designedCardsSchema(false, "room");
    const card = structuredClone(ROOM);
    expect(shaped.safeParse({ cards: [card] }).success).toBe(true);
    expect(designedCardsSchema(false, "split").safeParse({ cards: [card] }).success).toBe(false);
  });

  it("normalize gives the door the left door's type (as the save derives it) and drops the reminder's own line from each door", () => {
    const card = room({
      rules_text: `${ROOM.rules_text}\n${ROOM_REMINDER_TEXT}`,
      second_part: { title: "Hall of Portraits", cost: "{3}{U}", rules_text: `When you unlock this door, draw two cards.\n${ROOM_REMINDER_TEXT}` } as never,
    });
    expect(card.rules_text).toBe(ROOM.rules_text);
    expect(card.second_part).toEqual({
      title: "Hall of Portraits",
      cost: "{3}{U}",
      rules_text: "When you unlock this door, draw two cards.",
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      power: null,
      toughness: null,
    });
  });
});

describe("the designer and the judge are told print's shape — for a Room only", () => {
  it("the slot's note carries the shape; the judge keeps both doors and reads the door as the model wrote it", async () => {
    const loose = { ...structuredClone(ROOM), subtypes: [] };
    await designRoom(loose, [[structuredClone(ROOM)]]);
    expect(s.calls[0]!.prompt).toContain(layoutShapeRules("room"));
    expect(s.calls[0]!.prompt).toContain("color_identity covers BOTH parts' mana symbols");
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(ROOM_JUDGE_RULE);
    expect(judgeCalls()[0]!.system).not.toContain("a card with `second_part` keeps it complete");
    // The door as the model wrote it: no type the left door gave it.
    expect(judgeCalls()[0]!.prompt).toContain('"second_part":{"title":"Hall of Portraits","cost":"{3}{U}","rules_text":"When you unlock this door, draw two cards."}');
    expect(roomDesignForJudge({ second_part: null })).toEqual({ second_part: null });
  });

  it("a split's judge is told what it always was", async () => {
    s.answers = [[{ ...structuredClone(SPLIT), second_part: { ...SPLIT.second_part!, card_type: "creature" } }], [structuredClone(SPLIT)]];
    await designCards({ slots: [{ cardType: "instant", layout: "split", note: layoutFrameBrief("split") }] });
    expect(judgeCalls()[0]!.system).toContain("a card with `second_part` keeps it complete");
    expect(judgeCalls()[0]!.system).not.toContain(ROOM_JUDGE_RULE);
    expect(s.calls[0]!.prompt).not.toContain("ROOM");
  });

  it("a well-formed Room passes untouched — no judge call", async () => {
    const { cards } = await designRoom(structuredClone(ROOM));
    expect(judgeCalls()).toHaveLength(0);
    expect(cards[0]).toMatchObject({ card_type: "enchantment", subtypes: ["Room"], second_part: { card_type: "enchantment", subtypes: ["Room"] } });
  });

  it("the reminder written into a door in brackets: the lint names it, the judge is asked; its answer still wrong, the autofix takes it out", async () => {
    const wrong = structuredClone(ROOM);
    wrong.second_part = { ...wrong.second_part!, rules_text: "When you unlock this door, draw two cards. (You may cast either half.)" };
    const { cards } = await designRoom(wrong, [[structuredClone(wrong)]]);
    expect(judgeCalls()[0]!.prompt).toContain("printed ONCE by the Room frame");
    expect(cards[0]!.second_part!.rules_text).toBe("When you unlock this door, draw two cards.");
  });
});

describe("the lint and the autofix", () => {
  it("a clean Room lints clean", () => {
    expect(lintLayoutDesign(room(), "room")).toEqual({ errors: [], warnings: [] });
  });

  it('names a Room without its "Room" subtype, with stats or a Creature word, with no left-door cost, and the reminder in either door', () => {
    const fields = (card: LayoutDesignCard) => lintLayoutDesign(card, "room").errors.map((error) => error.field);
    expect(fields(room({ subtypes: [] }))).toEqual(["supertype"]);
    expect(fields(room({ power: "2", toughness: "2" }))).toEqual(["power"]);
    expect(fields(room({ supertype: "Creature" }))).toEqual(["power"]);
    expect(fields(room({ cost: "" }))).toEqual(["cost"]);
    expect(fields(room({ rules_text: `Draw a card. ${ROOM_REMINDER_TEXT}` }))).toEqual(["rules_text"]);
    const door = room();
    door.second_part = { ...door.second_part!, rules_text: "Scry 2. (Unlock this door as a sorcery.)" };
    expect(lintLayoutDesign(door, "room").errors.map((error) => error.message)).toEqual([expect.stringContaining("the right door's rules text")]);
    // The right door's own cost and rules, as every two-part card's.
    const empty = room();
    empty.second_part = { ...empty.second_part!, cost: "", rules_text: "" };
    expect(lintLayoutDesign(empty, "room").errors.map((error) => error.field)).toEqual(["cost", "rules_text"]);
  });

  it("the whole card's colour covers both doors (M2)", () => {
    expect(lintLayoutDesign(room({ color_identity: ["white"] }), "room").errors.map((error) => error.field)).toEqual(["color_identity"]);
  });

  it("the autofix restores print's shape and never invents a door", () => {
    const wrong = room({ card_type: "creature", supertype: "Creature", subtypes: [], power: "2", toughness: "2", color_identity: ["white"] });
    wrong.second_part = { ...wrong.second_part!, rules_text: `Draw two cards.\n${ROOM_REMINDER_TEXT}`, subtypes: [] };
    const fixed = autofixLayoutParts(autofixLayoutFront(wrong, "room"), "room");
    expect(fixed).toMatchObject({ card_type: "enchantment", supertype: null, subtypes: ["Room"], power: null, toughness: null });
    expect([...fixed.color_identity].sort()).toEqual(["blue", "multicolor", "white"]);
    expect(fixed.second_part).toMatchObject({ card_type: "enchantment", supertype: null, subtypes: ["Room"], rules_text: "Draw two cards." });
    expect(lintLayoutDesign(fixed, "room").errors).toEqual([]);
    expect(autofixLayoutParts(room({ second_part: null }), "room").second_part).toBeNull();
  });
});

describe("the unlock reminder in a door", () => {
  it("is found in brackets, near miss or written out — and nowhere else", () => {
    expect(roomReminderProblem(ROOM_REMINDER_TEXT)).not.toBeNull();
    expect(roomReminderProblem("Draw a card. (You may cast either half.)")).not.toBeNull();
    expect(roomReminderProblem("Draw a card. (As a sorcery, you may pay the mana cost of a locked door to unlock it.)")).not.toBeNull();
    expect(roomReminderProblem(`Draw a card. ${ROOM_REMINDER_TEXT.slice(1, -1)}`)).not.toBeNull();
    expect(roomReminderProblem("You may cast either half of a split card you own.")).not.toBeNull();
    expect(roomReminderProblem("When you unlock this door, draw two cards.")).toBeNull();
    expect(roomReminderProblem("Flying (This creature can't be blocked except by creatures with flying or reach.)")).toBeNull();
    expect(roomReminderProblem(null)).toBeNull();
  });

  it("the autofix takes it out — every shape the lint is sure of — and keeps the door's own words", () => {
    expect(withoutRoomReminder(`When you unlock this door, draw two cards.\n${ROOM_REMINDER_TEXT}`)).toBe("When you unlock this door, draw two cards.");
    expect(withoutRoomReminder(`Draw a card. ${ROOM_REMINDER_TEXT}`)).toBe("Draw a card.");
    expect(withoutRoomReminder("Draw a card. (You may cast either half.) Scry 1.")).toBe("Draw a card. Scry 1.");
    expect(withoutRoomReminder(`Draw a card. ${ROOM_REMINDER_TEXT.slice(1, -1)}`)).toBe("Draw a card.");
    expect(withoutRoomReminder("Flying\nWhen you unlock this door, draw a card.")).toBe("Flying\nWhen you unlock this door, draw a card.");
  });
});

describe("the plan's fit — every gate the save runs", () => {
  const face = (card: LayoutDesignCard, over: Record<string, unknown> = {}) => ({ ...card, second_part: card.second_part ?? null, ...over });

  it("fits the Room frame in both doors' colours, each door its own (4.26) — or the look off where a door's colour isn't verified", () => {
    expect(layoutFitOf("room", face(room()), EVERY)).toMatchObject({
      ok: true,
      partColour: { on: true, first: ["white"], second: ["blue"] },
    });
    const noBlue = new Set([...EVERY].filter((key) => key !== "room/u"));
    expect(layoutFitOf("room", face(room()), noBlue)).toMatchObject({ ok: true, partColour: { on: false } });
  });

  it("refuses a Room the save would refuse: not an enchantment, a colour the frame isn't published in", () => {
    expect(layoutFitOf("room", face(room({ card_type: "creature" })), EVERY).ok).toBe(false);
    const noWhite = new Set([...EVERY].filter((key) => !key.startsWith("room/")));
    expect(layoutFitOf("room", face(room()), noWhite).ok).toBe(false);
  });

  it("judges the reminder only in a door the AI wrote — a kept door is the maker's", () => {
    const withReminder = room();
    withReminder.second_part = { ...withReminder.second_part!, rules_text: `Draw two cards. ${ROOM_REMINDER_TEXT}` };
    expect(layoutFitOf("room", face(withReminder, { rules_kept: false, second_part_rules_kept: false }), EVERY)).toMatchObject({ ok: false });
    expect(layoutFitOf("room", face(withReminder, { rules_kept: false, second_part_rules_kept: true }), EVERY)).toMatchObject({ ok: true });
    // A left door with no cost is the save's to take (a fill that keeps it).
    expect(layoutFitOf("room", face(room({ cost: "" })), EVERY).ok).toBe(true);
  });

  it("a card on the borderless Room keeps it where it fits there, else the bordered frame", () => {
    expect(layoutFrameFitOf("room", face(room()), EVERY, "m15borderlessroom")).toMatchObject({ ok: true, template: "m15borderlessroom" });
    const noBorderless = new Set([...EVERY].filter((key) => !key.startsWith("m15borderlessroom/")));
    expect(layoutFrameFitOf("room", face(room()), noBorderless, "m15borderlessroom")).toMatchObject({ ok: true, template: "room" });
  });
});

describe("the fill into the creator's own paths", () => {
  it("the right door comes back as the import lands it: the left door's type, its own name, cost and rules — no P/T", () => {
    expect(fillSecondPartOf("room", room().second_part!, ["card_type", "title", "cost", "rules_text", "stats", "flavor_text"])).toEqual({
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      title: "Hall of Portraits",
      cost: "{3}{U}",
      rules_text: "When you unlock this door, draw two cards.",
    });
  });

  it("a fill of one field writes only what was asked: the door's title alone with the type kept", () => {
    expect(fillSecondPartOf("room", room().second_part!, ["title"], { cost: "{3}{U}", rules_text: "Kept." })).toEqual({
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      title: "Hall of Portraits",
    });
  });
});

describe("the per-field fill of a Room's left door (the creator's room_door marker)", () => {
  const fillRules = (answer: string, roomDoor = true) => {
    s.answers = [[{ ...structuredClone(ROOM), rules_text: answer }]];
    return designCardFill({
      want: ["rules_text"],
      locked: { title: "Mildewed Study", card_type: "enchantment", subtypes: ["Room"], cost: "{1}{W}", color_identity: ["white"], ...(roomDoor ? { room_door: true as const } : {}) },
      steer: {},
    });
  };

  it("tells the designer it is a door, and takes the reminder out of what it wrote", async () => {
    const { fields } = await fillRules(`When you unlock this door, gain 3 life.\n${ROOM_REMINDER_TEXT}`);
    expect(s.calls[0]!.prompt).toContain(ROOM_DOOR_FILL_NOTE);
    expect(fields.rules_text).toBe("When you unlock this door, gain 3 life.");
  });

  it("any other fill is what it always was: no door words, the text as written", async () => {
    const { fields } = await fillRules(`Gain 3 life. ${ROOM_REMINDER_TEXT}`, false);
    expect(s.calls[0]!.prompt).not.toContain(ROOM_DOOR_FILL_NOTE);
    expect(fields.rules_text).toBe(`Gain 3 life. ${ROOM_REMINDER_TEXT}`);
    expect(fillPromptNote({ room_door: true }, ["title"])).not.toContain(ROOM_DOOR_FILL_NOTE);
  });
});
