import { describe, expect, it, vi } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";
import fixture from "./fixtures/room-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.27 on /admin/frame-compare and the combo scorer
// (buildFrameComparePayload, which lib/frames/score-combo.ts reads): a Room
// printing compared on the Room frame shows each door's own abilities, as
// the import lands it — the frame prints the unlock reminder ONCE, in its
// band. The payload mapped the printing without finalizing it, so each door
// kept Scryfall's copy of the reminder and the owner's tick-review card
// printed it three times. On any other template the printing is as mapped.
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const byId = Object.fromEntries(Object.values(PRINTINGS).map((card) => [card.id, card]));

vi.mock("@/lib/scryfall/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall/client")>();
  const { default: rooms } = await import("./fixtures/room-printings.json");
  const cards = Object.values((rooms as { printings: Record<string, ScryfallCard> }).printings);
  return { ...actual, getCardById: async (id: string) => cards.find((card) => card.id === id) ?? null };
});

import { ROOM_REMINDER_TEXT } from "@/lib/cards/room";
import { buildFrameComparePayload } from "@/lib/scryfall/reference-preview";

const fold = (text: string | null | undefined) => (text ?? "").replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const REMINDER = fold(ROOM_REMINDER_TEXT);

describe("a Room on /admin/frame-compare (TODO 4.27)", () => {
  it("prints the reminder once — the band's — never in a door's box", async () => {
    // Every printing Scryfall gives the reminder (all but YDSK's two).
    const withReminder = Object.values(PRINTINGS).filter((card) => fold(card.card_faces?.[0]?.oracle_text).includes(REMINDER));
    expect(withReminder.length).toBeGreaterThanOrEqual(61);
    for (const card of withReminder) {
      const payload = await buildFrameComparePayload(card.id, "room");
      expect(payload, card.name).not.toBeNull();
      const preview = payload!.preview;
      expect(fold(preview.rulesText), `${card.set} #${card.collector_number}: the left door`).not.toContain(REMINDER);
      expect(fold(preview.backFace?.rules_text), `${card.set} #${card.collector_number}: the right door`).not.toContain(REMINDER);
      // …and each door keeps its own abilities.
      expect(preview.rulesText?.length ?? 0).toBeGreaterThan(10);
      expect(preview.backFace?.rules_text?.length ?? 0).toBeGreaterThan(10);
    }
  });

  it("keeps the printing as mapped on any other template", async () => {
    const card = PRINTINGS["dsk-43"]!;
    const payload = await buildFrameComparePayload(card.id, "m15");
    expect(fold(payload!.preview.rulesText)).toContain(REMINDER);
    expect(byId[card.id]).toBe(card);
  });
});
