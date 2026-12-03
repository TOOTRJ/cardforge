import { describe, expect, it } from "vitest";
import fixture from "./fixtures/room-printings.json";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { ROOM_REMINDER_TEXT, roomDoorText } from "@/lib/cards/room";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.27 — every Room printing on Scryfall (63, captured 2026-12-02:
// tests/unit/scryfall/fixtures/room-printings.json) through the import:
//   • the Room kind KEEPS both doors — the first door the card, the second
//     its second part, which the Room frame draws (main imported the first
//     door as an enchantment on M15, the second a legacy back no frame drew:
//     the `layout` gap);
//   • the 53 plain printings (DSK, PDSK, DSC, PLST and the two Alchemy
//     YDSK cards) land EXACT on `room` once it is verified in the colour;
//     the 10 borderless "inverted" ones nearest on it (no borderless Room
//     dress: 4.38);
//   • on the frame, each door's text loses the unlock reminder Scryfall
//     repeats under it — the frame prints it once, in its band;
//   • a two-colour Room is both doors' colour (M2, as split's), its first
//     door's own colour beside it, its second door's on the part;
//   • short of the frame in the colour, the import is main's.
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const card = (key: string) => {
  const found = PRINTINGS[key];
  if (!found) throw new Error(`no captured printing ${key}`);
  return found;
};
const KEYS = Object.keys(PRINTINGS);
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`)));
const ROOM_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("room/")));
/** Every Room colour but blue ticked. */
const BLUE_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => k !== "room/u"));

describe("the Room printings, imported", () => {
  it("captures all 63", () => {
    expect(KEYS).toHaveLength(63);
    for (const key of KEYS) {
      expect(card(key).layout, key).toBe("split");
      expect(card(key).type_line, key).toBe("Enchantment — Room // Enchantment — Room");
    }
  });

  it("is the Room kind and keeps the second door as its second part", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      expect(kindFromScryfall(printing), key).toBe("room");
      expect(patch.kind, key).toBe("room");
      expect(patch.card_type, key).toBe("enchantment");
      expect(patch.subtypes_text, key).toBe("Room");
      expect(patch.title, key).toBe(printing.card_faces![0]!.name);
      const door = printing.card_faces![1]!;
      expect(patch.back_face, key).toMatchObject({ title: door.name, cost: door.mana_cost, card_type: "enchantment", subtypes_text: "Room" });
    }
  });

  it("names the frame and the reason for every printing", () => {
    const table: Record<string, number> = {};
    for (const key of KEYS) {
      const m = frameMatchFromScryfall(card(key));
      const row = `${m.status} ${m.template}${m.landOn ? `→${m.landOn}` : ""} ${m.signature} ${m.blockedBy ?? "-"}`;
      table[row] = (table[row] ?? 0) + 1;
    }
    expect(table).toEqual({
      "exact room layout/2015 -": 53,
      "nearest room borderless/layout 4.38": 10,
    });
    expect(KEYS.filter((k) => card(k).border_color === "borderless").sort()).toEqual(
      ["dsk-334", "dsk-335", "dsk-336", "dsk-337", "dsk-338", "dsk-339", "dsk-340", "dsk-341", "dsk-342", "dsk-343"],
    );
  });

  it("drops the reminder from both doors on the frame — the band prints it", () => {
    for (const key of KEYS) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      expect(patch.kind, key).toBe("room");
      expect(patch.rules_text, key).not.toContain("You may cast either half");
      expect(patch.back_face?.rules_text, key).not.toContain("You may cast either half");
      // …and each door keeps its own abilities, word for word.
      for (const [face, text] of [
        [0, patch.rules_text],
        [1, patch.back_face?.rules_text],
      ] as const) {
        const oracle = card(key).card_faces![face]!.oracle_text!;
        // (The two Alchemy Rooms, YDSK #4 / #13, carry no reminder on Arena.)
        expect(oracle.endsWith(ROOM_REMINDER_TEXT), key).toBe(card(key).set !== "ydsk");
        expect(text, key).toBe(oracle.endsWith(ROOM_REMINDER_TEXT) ? oracle.slice(0, -ROOM_REMINDER_TEXT.length).trimEnd() : oracle);
      }
    }
    // DSK #334's convoke reminder is the door's own, and stays.
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("dsk-334")), ALL_VERIFIED).rules_text).toContain("(Your creatures can help cast those spells.");
  });

  it("paints each door of a two-colour Room in its own colour", () => {
    for (const key of ["dsk-227", "pdsk-227p", "pdsk-227s", "dsk-342"]) {
      const patch = mapScryfallToFormPatch(card(key));
      // Restricted Office // Lecture Hall: a white door, a blue one.
      expect(patch.color_identity, key).toEqual(["multicolor"]);
      expect(patch.printed_first_part_color, key).toEqual(["white"]);
      expect(patch.back_face?.color_identity, key).toEqual(["blue"]);
      const landed = finalizeImportMatch(patch, ALL_VERIFIED);
      expect(landed.kind, key).toBe("room");
      expect(landed.printed_part_color, key).toBeUndefined();
    }
    for (const key of ["dsk-230", "dsk-235"]) {
      const patch = mapScryfallToFormPatch(card(key));
      expect(patch.printed_first_part_color, key).toEqual(["red"]);
      expect(patch.back_face?.color_identity, key).toEqual(["blue"]);
    }
    // A one-colour Room names no first part's colour (its card's own).
    expect(mapScryfallToFormPatch(card("dsk-43")).printed_first_part_color).toBeUndefined();
  });

  it("is main's import short of the frame in its colour", () => {
    // (Field for field, every path: room-fallback-main.test.ts.)
    for (const key of KEYS) {
      const printing = card(key);
      const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), ROOM_UNVERIFIED);
      expect(patch.kind, key).toBe("enchantment");
      // M15 for every printing: main landed the borderless ten there too.
      expect(patch.frame_template, key).toBe("m15");
      expect(patch, key).not.toHaveProperty("printed_room_fallback");
      expect(patch.color_pair, key).toBeUndefined();
      expect(patch.printed_two_color, key).toBeUndefined();
      // …and main's match: an unmodelled layout (the chooser, the chip and
      // the request log as before the Room frame).
      expect(patch.frame_match?.template, key).not.toBe("room");
      expect(patch.frame_match?.status, key).toBe("nearest");
      expect(patch.frame_match?.blockedBy, key).toBe(printing.border_color === "borderless" ? "4.38" : "4.27");
      // The doors' texts as Oracle prints them, the second door a legacy
      // back of no colour of its own, the card its first door's colour.
      expect(patch.rules_text, key).toBe(printing.card_faces![0]!.oracle_text);
      expect(patch.back_face?.rules_text, key).toBe(printing.card_faces![1]!.oracle_text);
      expect(patch.back_face, key).not.toHaveProperty("color_identity");
      expect(patch.printed_first_part_color, key).toBeUndefined();
    }
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("dsk-227")), ROOM_UNVERIFIED).color_identity).toEqual(["white"]);
    // One colour short is short too: a blue Room before room/u's tick.
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("dsk-43")), BLUE_UNVERIFIED).kind).toBe("enchantment");
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("dsk-3")), BLUE_UNVERIFIED).kind).toBe("room");
  });
});

describe("the AI deck remix of a Room (TODO 4.27)", () => {
  // The remix reads the printing mapped with Oracle's rules
  // (lib/ai/generation-jobs.ts); a Room lands where its import does.
  const remix = (key: string, verified: ReadonlySet<string>) => {
    const printing = card(key);
    const result = scryfallRemixMechanics(mapScryfallToFormPatch(printing, { oracleRules: true }), printing.name, verified);
    if (!result.ok) throw new Error(`${key}: ${result.error}`);
    return result.mechanics;
  };

  it("on the Room frame: both doors, each with its own abilities — the band prints the reminder", () => {
    const fold = (text: string | null | undefined) => (text ?? "").replace(/[’‘]/g, "'");
    for (const key of KEYS.filter((k) => card(k).border_color !== "borderless")) {
      const m = remix(key, ALL_VERIFIED);
      expect(m.frame_template, key).toBe("room");
      expect(fold(m.rules_text), key).not.toContain(fold(ROOM_REMINDER_TEXT));
      expect(fold(m.back_face?.rules_text), key).not.toContain(fold(ROOM_REMINDER_TEXT));
      expect(m.rules_text, key).toBe(roomDoorText(card(key).card_faces![0]!.oracle_text));
      expect(m.back_face?.rules_text, key).toBe(roomDoorText(card(key).card_faces![1]!.oracle_text));
    }
    // A two-colour Room: both doors' colour, each door its own.
    const office = remix("dsk-227", ALL_VERIFIED);
    // (The look on: no "off" — a new card's default is on, as the import's.)
    expect(office.anatomy.partColor).not.toBe(false);
    expect(office.anatomy.firstPartColor).toEqual(["white"]);
    expect(office.back_face?.color_identity).toEqual(["blue"]);
  });

  it("short of the frame: main's remix, Oracle's text as it is", () => {
    const m = remix("dsk-43", ROOM_UNVERIFIED);
    expect(m.frame_template).toBe("m15");
    expect(m.rules_text).toBe(card("dsk-43").card_faces![0]!.oracle_text);
  });
});

describe("roomDoorText", () => {
  it("drops the reminder's own line, and nothing else", () => {
    expect(roomDoorText(`Flying\n${ROOM_REMINDER_TEXT}`)).toBe("Flying");
    // Typed apostrophes, extra spaces: the same words.
    expect(roomDoorText(`Draw a card.\n  ${ROOM_REMINDER_TEXT.replace("door to", "door  to")} `)).toBe("Draw a card.");
    // The reminder inside a longer line stays the maker's.
    expect(roomDoorText(`Draw a card. ${ROOM_REMINDER_TEXT}`)).toBe(`Draw a card. ${ROOM_REMINDER_TEXT}`);
    expect(roomDoorText("Draw a card.")).toBe("Draw a card.");
    expect(roomDoorText(null)).toBeNull();
  });
});
