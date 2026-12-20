import { describe, expect, it } from "vitest";
import { buildCardsExport, buildDeckExport, decideEntry } from "@/lib/tools/play-exports/build";
import { costColors, exportNameFor, fileStemOf, hasSharedPictures } from "@/lib/tools/play-exports/model";
import { GONE_CARD_NAME, PRIVATE_CARD_NAME, publicDeckItems } from "@/lib/decks/private-card-name";
import { BASE_URL, CTX, OTHER, OWNER, bake, cardId, cardRow, item, unchangedImport } from "./play-exports-fixtures";

// ---------------------------------------------------------------------------
// The play export's model (lib/tools/play-exports/build.ts): which entries go
// out as custom cards, which by name, which are left out — and the pictures,
// the stored display bakes only, never a private card's.
// ---------------------------------------------------------------------------

const DECK = { id: "55555555-5555-4555-8555-555555555555", title: "Wolf Pack", fileStem: "wolf-pack" };
const BOLT_ID = "33333333-3333-4333-8333-333333333333";

describe("decideEntry", () => {
  it("writes an edited card as a custom card, standing in for its printing", () => {
    const card = cardRow();
    const decided = decideEntry(item({ name: "Grizzly Bears", scryfall_id: BOLT_ID }, card));
    expect(decided).toMatchObject({ kind: "custom", standsInFor: "Grizzly Bears" });
  });

  it("writes an unchanged import of the entry's printing by name", () => {
    const card = unchangedImport(BOLT_ID);
    expect(decideEntry(item({ name: "Lightning Bolt", scryfall_id: BOLT_ID }, card))).toEqual({ kind: "real", name: "Lightning Bolt" });
  });

  it("keeps a deck's edited import apart from the real card when the entry has no printing", () => {
    const edited = cardRow({ title: "Lightning Bolt", import_scryfall_id: BOLT_ID, import_fingerprint: "v1:stale" });
    expect(decideEntry(item({ name: "Lightning Bolt" }, edited))).toMatchObject({ kind: "custom", standsInFor: "Lightning Bolt" });
    expect(decideEntry(item({ name: "Ember Wolf" }, cardRow()))).toMatchObject({ kind: "custom", standsInFor: null });
  });

  it("writes a pasted placeholder named like a sentinel by name", () => {
    expect(decideEntry(item({ name: PRIVATE_CARD_NAME, source: "import" }))).toEqual({ kind: "real", name: PRIVATE_CARD_NAME });
  });

  it("writes a printing and a pasted name by name", () => {
    expect(decideEntry(item({ name: "Sol Ring", scryfall_id: BOLT_ID }))).toEqual({ kind: "real", name: "Sol Ring" });
    expect(decideEntry(item({ name: "Mystery Card", source: "import" }))).toEqual({ kind: "real", name: "Mystery Card" });
  });

  it("leaves out a private card a visitor can't read, and a deleted card", () => {
    const hidden = item({ name: "Secret Plan", card_id: cardId(), source: "creator" });
    expect(decideEntry(hidden)).toEqual({ kind: "hidden" });
    expect(decideEntry(item({ name: GONE_CARD_NAME, source: "creator" }))).toEqual({ kind: "hidden" });
    // A hidden card standing in for a printing plays the printing by name…
    expect(decideEntry(item({ name: "Sol Ring", card_id: cardId(), scryfall_id: BOLT_ID }))).toEqual({ kind: "real", name: "Sol Ring" });
    // …unless the name itself was masked for the viewer.
    expect(decideEntry(item({ name: PRIVATE_CARD_NAME, card_id: cardId(), scryfall_id: BOLT_ID }))).toEqual({ kind: "hidden" });
  });
});

describe("buildDeckExport", () => {
  it("lists boards in order, counts the maybeboard out and each custom card once", () => {
    const wolf = cardRow();
    const exp = buildDeckExport(
      DECK,
      [
        item({ name: "Ember Wolf", quantity: 3 }, wolf),
        item({ name: "Ember Wolf", quantity: 1, board: "side" }, wolf),
        item({ name: "Sol Ring", scryfall_id: BOLT_ID, board: "commander" }),
        item({ name: "Maybe Card", scryfall_id: BOLT_ID, board: "maybe", quantity: 2 }),
        // TODO 4.86 PR 5: the deck's dungeons stay out of a play export, counted.
        item({ name: "Tomb of Annihilation", scryfall_id: BOLT_ID, board: "dungeon" }),
      ],
      CTX,
    );
    expect(exp.cards).toHaveLength(1);
    expect(exp.lines.map((line) => line.board)).toEqual(["commander", "main", "side"]);
    expect(exp.leftOut).toEqual({ hidden: 0, maybeboard: 2, dungeons: 1 });
  });

  it("points a public card at its stored bake through this site's /render-cdn", () => {
    const wolf = cardRow();
    const [card] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, wolf)], CTX).cards;
    expect(card.front.image).toBe(`${BASE_URL}/render-cdn/${OWNER}/${wolf.id}.png?v=1`);
    expect(card.front.thumb).toBe(`${BASE_URL}/render-cdn/${OWNER}/${wolf.id}.thumb.webp?v=1`);
    expect(card.pageUrl).toBe(`${BASE_URL}/card/maker/${wolf.slug}`);
    expect(card.front).toMatchObject({ name: "Ember Wolf", cost: "{1}{R}", typeLine: "Creature — Wolf", power: "2", toughness: "1", colors: ["R"] });
  });

  it("gives a private card no picture and no page, even with a pointer left on the row", () => {
    const secret = cardRow({ visibility: "private" });
    const [card] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, secret)], CTX).cards;
    expect(card.front.image).toBeNull();
    expect(card.front.thumb).toBeNull();
    expect(card.pageUrl).toBeNull();
    expect(hasSharedPictures(card)).toBe(false);
  });

  it("never draws a pointer that isn't this card's own bake", () => {
    const id = cardId();
    const borrowed = cardRow({ id, rendered_image_url: bake(OTHER, cardId()) });
    expect(buildDeckExport(DECK, [item({ name: "x" }, borrowed)], CTX).cards[0].front.image).toBeNull();
    const outside = cardRow({ rendered_image_url: "https://example.com/pixel.png" });
    expect(buildDeckExport(DECK, [item({ name: "x" }, outside)], CTX).cards[0].front.image).toBeNull();
  });

  it("renames a custom card that would take a real card's name", () => {
    const edited = cardRow({ title: "Lightning Bolt" });
    const exp = buildDeckExport(
      DECK,
      [item({ name: "Lightning Bolt", scryfall_id: BOLT_ID }, edited), item({ name: "Sol Ring", scryfall_id: BOLT_ID })],
      CTX,
    );
    expect(exp.cards[0].name).toBe("Lightning Bolt (PipGlyph)");
    expect(exp.cards[0].front.name).toBe("Lightning Bolt (PipGlyph)");
  });

  it("names a visitor's view of a private card nowhere (publicDeckItems first)", () => {
    const secret = cardRow({ visibility: "private", title: "Secret Plan" });
    const rows = [{ ...item({ name: "Secret Plan", card_id: secret.id, source: "creator" }), card: null }];
    const shown = publicDeckItems(rows, false);
    const exp = buildDeckExport(DECK, shown, CTX);
    expect(exp.cards).toEqual([]);
    expect(exp.lines).toEqual([]);
    expect(exp.leftOut.hidden).toBe(1);
    expect(JSON.stringify(exp)).not.toContain("Secret Plan");
  });

  it("exports a double-faced card as two faces with both bakes", () => {
    const id = cardId();
    const dfc = cardRow({
      id,
      frame_style: { template: "m15dfcfront" },
      back_face: { title: "Ash Wolf", card_type: "creature", subtypes: ["Wolf"], power: "3", toughness: "2", rules_text: "Trample", frame_style: { template: "m15dfcback" } },
      rendered_back_image_url: bake(OWNER, id, `${id}.back.png`),
      rendered_back_thumb_url: bake(OWNER, id, `${id}.back.thumb.webp`),
    });
    const [card] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, dfc)], CTX).cards;
    expect(card.layout).toBe("transform");
    expect(card.back).toMatchObject({ name: "Ash Wolf", rulesText: "Trample", power: "3", toughness: "2" });
    expect(card.back?.image).toBe(`${BASE_URL}/render-cdn/${OWNER}/${id}.back.png?v=1`);
  });

  // Owner 2026-11-30: a Battle or Split goes out UPRIGHT — /render-cdn's
  // turn=upright copy of the same bake, its ?v= kept — so every card in
  // TTS, Cockatrice and Draftmancer is one portrait shape.
  it.each(["battle", "split"])("hands over a %s's front upright: the same bake, ?v= kept, &turn=upright", (template) => {
    const card = cardRow({ frame_style: { template }, card_type: template === "battle" ? "battle" : "instant", defense: template === "battle" ? "5" : null });
    const [out] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, card)], CTX).cards;
    expect(out.front.image).toBe(`${BASE_URL}/render-cdn/${OWNER}/${card.id}.png?v=1&turn=upright`);
    expect(out.front.thumb).toBe(`${BASE_URL}/render-cdn/${OWNER}/${card.id}.thumb.webp?v=1&turn=upright`);
  });

  it("a battle's ▼ back is portrait: its own bake, unturned; a private battle has no picture at all", () => {
    const id = cardId();
    const battle = cardRow({
      id,
      frame_style: { template: "battle" },
      card_type: "battle",
      defense: "5",
      back_face: { title: "Serra Faithkeeper", card_type: "creature", power: "4", toughness: "4", rules_text: "Flying", frame_style: { template: "m15dfcback" } },
      rendered_back_image_url: bake(OWNER, id, `${id}.back.png`),
      rendered_back_thumb_url: bake(OWNER, id, `${id}.back.thumb.webp`),
    });
    const [card] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, battle)], CTX).cards;
    expect(card.front.image).toBe(`${BASE_URL}/render-cdn/${OWNER}/${id}.png?v=1&turn=upright`);
    expect(card.back?.image).toBe(`${BASE_URL}/render-cdn/${OWNER}/${id}.back.png?v=1`);
    expect(card.back?.thumb).toBe(`${BASE_URL}/render-cdn/${OWNER}/${id}.back.thumb.webp?v=1`);
    const [secret] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, { ...battle, visibility: "private" })], CTX).cards;
    expect(secret.front.image).toBeNull();
  });

  it("a portrait card is never turned", () => {
    const [card] = buildDeckExport(DECK, [item({ name: "Ember Wolf" }, cardRow())], CTX).cards;
    expect(card.front.image).not.toContain("turn=");
    expect(card.front.thumb).not.toContain("turn=");
  });
});

describe("buildCardsExport", () => {
  it("writes each card once as a custom card, an unchanged import apart from the real one", () => {
    const exp = buildCardsExport([cardRow(), unchangedImport(BOLT_ID)], CTX);
    expect(exp.source).toBe("cards");
    expect(exp.cards.map((card) => card.name)).toEqual(["Ember Wolf", "Lightning Bolt (PipGlyph)"]);
    expect(exp.lines.every((line) => line.kind === "custom" && line.quantity === 1)).toBe(true);
  });

  it("keeps an EDITED import apart from the real card too (Cockatrice would merge it)", () => {
    const edited = cardRow({ title: "Lightning Bolt", import_scryfall_id: BOLT_ID, import_fingerprint: "v1:stale" });
    const customized = cardRow({ title: "Sol Ring", source_scryfall_id: BOLT_ID });
    const scratch = cardRow({ title: "Ember Wolf" });
    const exp = buildCardsExport([edited, customized, scratch], CTX);
    expect(exp.cards.map((card) => card.name)).toEqual(["Lightning Bolt (PipGlyph)", "Sol Ring (PipGlyph)", "Ember Wolf"]);
  });

  it("gives each selection its own file stem and export key", () => {
    const a = buildCardsExport([cardRow()], CTX);
    const b = buildCardsExport([cardRow()], CTX);
    expect(a.fileStem).toMatch(/^pipglyph-cards-[a-z0-9]{6}$/);
    expect(a.fileStem).not.toBe(b.fileStem);
    expect(a.exportKey).not.toBe(b.exportKey);
  });
});

describe("model helpers", () => {
  it("reads a cost's colours, hybrid and Phyrexian included", () => {
    expect(costColors("{2}{G}{W/U}{B/P}")).toEqual(["W", "U", "B", "G"]);
    expect(costColors("{3}")).toEqual([]);
    expect(costColors(null)).toEqual([]);
  });

  it("makes a file stem", () => {
    expect(fileStemOf("Ëmber & Ash: Deck #2!")).toBe("ember-ash-deck-2");
    expect(fileStemOf("!!!")).toBe("pipglyph-export");
  });

  it("keeps export names unique, case-insensitively", () => {
    const taken = new Set<string>(["sol ring"]);
    expect(exportNameFor("Sol Ring", taken, null)).toBe("Sol Ring (PipGlyph)");
    expect(exportNameFor("sol ring", taken, null)).toBe("sol ring (PipGlyph 2)");
    expect(exportNameFor("  ", taken, null)).toBe("Untitled card");
  });
});
