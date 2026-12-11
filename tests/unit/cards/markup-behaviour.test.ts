import { describe, expect, it } from "vitest";
import { withMarkupTwins, withMarkupTwinsUpdate } from "@/lib/cards/markup-twins";
import { drawnBackTypeLine } from "@/lib/cards/markup-card";
import { LITERAL_STAR, stripTextMarkup } from "@/lib/cards/text-markup";
import { buildTypeLine, buildTypeLineMarkup, typeLineWords, showsPowerToughness } from "@/lib/cards/card-display";
import {
  resolvePrintedTypes,
  splitTypedDash,
  supertypeFromTypes,
  typesAfterCardTypeChange,
  typesAfterSupertypeChange,
  wordsLineLeavesOut,
} from "@/lib/cards/type-line-field";
import { withSupertypeWord } from "@/lib/cards/card-display";
import { autoTagsFor } from "@/lib/cards/auto-tags";
import { keywordsInRulesText } from "@/lib/decks/keyword-frequency";
import { cardTokenTexts } from "@/lib/decks/deck-tokens";
import { cardPageRulesText } from "@/lib/cards/page-rules-text";
import { cardTextFacesOf } from "@/lib/cards/card-text-faces";
import { languageForcesPrivate, profaneFields } from "@/lib/moderation/profanity";
import { fingerprintMatches, importEditStateOf, importFingerprintOf, importFingerprintText, sha256Hex } from "@/lib/cards/import-fingerprint";
import { slugify } from "@/lib/validation/card";
import { italicTextChanged } from "@/lib/cards/layout-version";
import { applyFrameAnatomyPatch } from "@/lib/cards/anatomy";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { withPrintTypography } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// Italic text never reaches behaviour (lib/cards/text-markup.ts): the name
// and the subtypes keep their stars in DISPLAY TWINS (migration 0219) that a
// save stores only while live, and every reader of the words — the type
// line's derivations, tags, keywords, tokens, the card page, profanity, the
// slug, the import fingerprint — reads them without a span's stars.
// ---------------------------------------------------------------------------

describe("the display twins a save stores (lib/cards/markup-twins.ts)", () => {
  it("a new card: each twin only while live; a stale or span-less one is dropped", () => {
    expect(withMarkupTwins({ title: "Black Lotus", title_markup: "*Black* Lotus" })).toEqual({ title: "Black Lotus", title_markup: "*Black* Lotus" });
    expect(withMarkupTwins({ title: "Black Lotus", title_markup: "*Red* Lotus" })).toEqual({ title: "Black Lotus" });
    expect(withMarkupTwins({ title: "Black Lotus", title_markup: "Black Lotus" })).toEqual({ title: "Black Lotus" });
    expect(withMarkupTwins({ title: "X", subtypes: ["Human", "Time Lord"], printed_subtypes: "Human *Time Lord*" })).toMatchObject({
      printed_subtypes: "Human *Time Lord*",
    });
    expect(withMarkupTwins({ title: "X", subtypes: ["Human"], printed_subtypes: "*Elf*" })).not.toHaveProperty("printed_subtypes");
    // A card without italic words: the very same keys.
    expect(withMarkupTwins({ title: "Grizzly Bears", subtypes: ["Bear"] })).toEqual({ title: "Grizzly Bears", subtypes: ["Bear"] });
  });

  it("a back face's twins are judged on the face", () => {
    const out = withMarkupTwins({
      title: "Front",
      back_face: { title: "Stomp", title_markup: "*Stomp*", subtypes: ["Adventure"], printed_subtypes: "*Quest*" },
    });
    expect(out.back_face).toEqual({ title: "Stomp", title_markup: "*Stomp*", subtypes: ["Adventure"] });
  });

  it("an edit: a sent twin stored only while live, a stale stored one cleared by a rename, else untouched", () => {
    const stored = { title: "Black Lotus", title_markup: "*Black* Lotus", subtypes: ["Flower"], printed_subtypes: "*Flower*" };
    // An untouched edit names neither column.
    expect(withMarkupTwinsUpdate({ title: "Black Lotus" }, stored)).toEqual({ title: "Black Lotus" });
    expect(withMarkupTwinsUpdate({ rules_text: "x" } as never, stored)).toEqual({ rules_text: "x" });
    // A rename the twin no longer fits: cleared.
    expect(withMarkupTwinsUpdate({ title: "White Lotus" }, stored)).toEqual({ title: "White Lotus", title_markup: null });
    // Restyled: stored as sent; taken off: null.
    expect(withMarkupTwinsUpdate({ title: "Black Lotus", title_markup: "Black *Lotus*" }, stored)).toMatchObject({ title_markup: "Black *Lotus*" });
    expect(withMarkupTwinsUpdate({ title: "Black Lotus", title_markup: null }, stored)).toMatchObject({ title_markup: null });
    expect(withMarkupTwinsUpdate({ title_markup: "*Red* Lotus" }, stored)).toMatchObject({ title_markup: null });
    // Subtypes changed under a stored twin: cleared.
    expect(withMarkupTwinsUpdate({ subtypes: ["Tree"] }, stored)).toEqual({ subtypes: ["Tree"], printed_subtypes: null });
  });

  it("print typography converts a twin as its column, so it stays live", () => {
    const out = withMarkupTwins(withPrintTypography({ title: "Urza's Tower", title_markup: "*Urza's* Tower" }));
    expect(out).toEqual({ title: "Urza’s Tower", title_markup: "*Urza’s* Tower" });
  });
});

describe("the type line's words never hold a star", () => {
  it("typeLineWords / buildTypeLine read the Types words without a span's stars; the renderers' line keeps them", () => {
    const face = { cardType: "creature" as const, supertype: "Legendary", printedTypes: "*Legendary* Creature", subtypes: ["Human", "Wizard"] };
    expect(typeLineWords(face)).toEqual(["Legendary", "Creature"]);
    expect(buildTypeLine(face)).toBe("Legendary Creature — Human Wizard");
    expect(buildTypeLineMarkup({ ...face, printedSubtypes: "Human *Wizard*" })).toBe("*Legendary* Creature — Human *Wizard*");
    // A stale subtypes twin is never drawn.
    expect(buildTypeLineMarkup({ ...face, printedSubtypes: "*Elf* Wizard" })).toBe("*Legendary* Creature — Human Wizard");
  });

  it("the behavioural columns carry NO markup: a stored `*Goblin*` subtype or `*Legendary*` supertype word prints its stars", () => {
    const literal = (text: string) => text.replaceAll("*", LITERAL_STAR);
    const subtypes = { cardType: "creature" as const, supertype: null, printedTypes: null, subtypes: ["*Goblin*", "Warrior"] };
    expect(buildTypeLineMarkup(subtypes)).toBe(literal("Creature — *Goblin* Warrior"));
    expect(stripTextMarkup(buildTypeLineMarkup(subtypes))).toBe(buildTypeLine(subtypes));
    const supertype = { cardType: "creature" as const, supertype: "*Legendary*", printedTypes: null, subtypes: ["Elf"] };
    expect(buildTypeLineMarkup(supertype)).toBe(literal("*Legendary* Creature — Elf"));
    expect(stripTextMarkup(buildTypeLineMarkup(supertype))).toBe(buildTypeLine(supertype));
    // The back face's line likewise.
    expect(drawnBackTypeLine({ card_type: "creature", supertype: "*Snow*", subtypes: ["*Elf*"], printed_types: null } as never)).toBe(literal("*Snow* Creature — *Elf*"));
  });

  it("the Types field's derivations read the words, and a rewritten word keeps its stars", () => {
    expect(supertypeFromTypes("*Legendary* Creature", "creature")).toBe("Legendary");
    expect(supertypeFromTypes("*Legendary Creature*", "creature")).toBe("Legendary");
    expect(typesAfterCardTypeChange("Legendary *Creature*", "creature", "planeswalker")).toBe("Legendary *Planeswalker*");
    expect(typesAfterSupertypeChange("*Legendary* Creature", "Legendary", "", withSupertypeWord)).toBe("Creature");
    expect(wordsLineLeavesOut({ cardType: "creature", supertype: "Legendary", printedTypes: "*Legendary* Creature" })).toEqual([]);
    // Display only: a styled line is stored as typed (it differs from the built one).
    expect(resolvePrintedTypes({ cardType: "creature", supertype: "Legendary", printedTypes: "*Legendary* Creature" })).toBe("*Legendary* Creature");
    expect(splitTypedDash("Creature - *Goblin*")).toEqual({ types: "Creature", subtypes: ["*Goblin*"] });
  });

  it("the P/T rule reads the card's words: a styled Creature still prints a P/T", () => {
    expect(showsPowerToughness("land", [], supertypeFromTypes("Land *Creature*", "land"))).toBe(true);
  });
});

describe("plain readers see the words", () => {
  const card = {
    title: "Grizzly Bears",
    rules_text: "*Flying*, *haste*\nCreate a 1/1 *Goblin* creature token.",
    flavor_text: "A *growl*.",
    frame_style: { template: "m15" },
    face_content: null,
    card_type: "creature",
    supertype: null,
    subtypes: ["Bear"],
    color_identity: ["green"],
  };

  it("auto tags, keywords and deck tokens", () => {
    expect(autoTagsFor({ rules_text: card.rules_text, subtypes: card.subtypes })).toEqual(autoTagsFor({ rules_text: "Flying, haste\nCreate a 1/1 Goblin creature token.", subtypes: card.subtypes }));
    expect(keywordsInRulesText("*Flying*, *haste*").map((k) => k.key)).toEqual(["flying", "haste"]);
    expect(cardTokenTexts(card)).toEqual(["Flying, haste\nCreate a 1/1 Goblin creature token."]);
  });

  it("the card page's rules (details, meta description, JSON-LD) — but a flagged card's stars, which it prints", () => {
    expect(cardPageRulesText(card)).toBe("Flying, haste\nCreate a 1/1 Goblin creature token.");
    expect(cardPageRulesText({ ...card, frame_style: { template: "m15", markup: "literal" } })).toBe(card.rules_text);
    const faces = cardTextFacesOf({
      ...card,
      back_face: { title: "Back", rules_text: "*Trample*" },
      frame_style: { template: "m15dfcfront" },
    } as never);
    expect(faces.front.rulesText).toBe("Flying, haste\nCreate a 1/1 Goblin creature token.");
  });

  it("the profanity detector reads what the card prints", () => {
    // (The repo is public: the word is ROT13'd, as the detector's own tests do.)
    const rot13 = (text: string) => text.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + 97));
    const word = rot13("shpx");
    // Styled inside the word, it prints whole — and is found.
    const styled = `${word[0]}*${word.slice(1, 3)}*${word.slice(3)} that`;
    expect(styled).toMatch(/\*/);
    expect(profaneFields({ rules_text: styled })).toEqual(["rules_text"]);
    expect(profaneFields({ printed_types: `*${word}* Creature` })).toEqual(["type_line"]);
    expect(profaneFields({ rules_text: "*Flying*, *haste*" })).toEqual([]);
  });

  it("styling words is no edit of them: a card in view whose flagged field is only restyled is left alone", () => {
    const rot13 = (text: string) => text.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + 97));
    const word = rot13("shpx");
    const stored = { card: { rules_text: `Draw a card, ${word} it.` }, visibility: "public" };
    // The same words, some italic (the flagged one too): the policy is not
    // applied retroactively to a card whose words did not change.
    expect(languageForcesPrivate({ saved: { rules_text: `*Draw* a card, *${word}* it.` }, visibility: "public", stored })).toEqual([]);
    // A word changed is an edit, styled or not.
    expect(languageForcesPrivate({ saved: { rules_text: `*Draw* two cards, ${word} it.` }, visibility: "public", stored })).toEqual(["rules_text"]);
  });

  it("the slug is the plain name's", () => {
    expect(slugify("Black Lotus")).toBe("black-lotus");
  });
});

describe("the import fingerprint (v2): a styled name or subtypes is an edit; a stored v1 still matches", () => {
  const imported = { title: "Black Lotus", cost: "{0}", card_type: "artifact", frame_style: { template: "m15" } };

  it("a twin changes the fingerprint", () => {
    expect(importFingerprintOf({ ...imported, title_markup: "*Black* Lotus" })).not.toBe(importFingerprintOf(imported));
    expect(importFingerprintOf({ ...imported, printed_subtypes: "*Flower*" })).not.toBe(importFingerprintOf(imported));
    expect(importFingerprintOf(imported)).toMatch(/^v2:/);
  });

  it("a v1 stored before 0219 matches the untouched card, and not once it is styled", () => {
    const v1 = `v1:${sha256Hex(importFingerprintText(imported, 1))}`;
    expect(fingerprintMatches(imported, v1)).toBe(true);
    expect(fingerprintMatches({ ...imported, title_markup: null, printed_subtypes: null }, v1)).toBe(true);
    expect(fingerprintMatches({ ...imported, title_markup: "*Black* Lotus" }, v1)).toBe(false);
    expect(importEditStateOf({ ...imported, import_scryfall_id: "x", import_fingerprint: v1 })).toBe("unchanged");
    expect(importEditStateOf({ ...imported, title_markup: "*Black* Lotus", import_scryfall_id: "x", import_fingerprint: v1 })).toBe("edited");
  });
});

describe("layout v81's card scope and the literal flag", () => {
  const row = {
    rules_text: null,
    face_content: null,
    back_face: null,
    printed_types: null,
    frame_style: { template: "m15" },
    title_markup: null,
    printed_subtypes: null,
  };

  it("in scope: a display twin (the front's or the back's) — never a rules-area or Types-word span", () => {
    expect(italicTextChanged(row)).toBe(false);
    expect(italicTextChanged({ ...row, title_markup: "*Black* Lotus" })).toBe(true);
    expect(italicTextChanged({ ...row, printed_subtypes: "*Elf* Warrior" })).toBe(true);
    expect(italicTextChanged({ ...row, back_face: { title: "B", title_markup: "*B*" } })).toBe(true);
    expect(italicTextChanged({ ...row, back_face: { title: "B", printed_subtypes: "*Elf*" } })).toBe(true);
    // A span the sweep must never draw italic on a stored card — flagged or
    // (on a database 0219 has not reached yet) not.
    expect(italicTextChanged({ ...row, rules_text: "*Flying*" })).toBe(false);
    expect(italicTextChanged({ ...row, printed_types: "*Legendary* Creature" })).toBe(false);
    expect(italicTextChanged({ ...row, face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "*Draw*." }] } } })).toBe(false);
    expect(italicTextChanged({ ...row, back_face: { title: "B", rules_text: "*x*" } })).toBe(false);
    expect(italicTextChanged({ ...row, rules_text: "*Flying*", frame_style: { template: "m15", markup: "literal" } })).toBe(false);
    // A row without a column it reads: affected (can't judge).
    const { title_markup: _drop, ...without } = row;
    void _drop;
    expect(italicTextChanged(without)).toBe(true);
  });

  it("the flag is frame style a save keeps; an edit's `markup: \"italic\"` takes it off", () => {
    expect(frameStyleSchema.safeParse({ markup: "literal" }).success).toBe(true);
    // "italic" = the stamp a save of this code writes (withItalicStamp, so
    // 0219 skips the row); nothing else.
    expect(frameStyleSchema.safeParse({ markup: "italic" }).success).toBe(true);
    expect(frameStyleSchema.safeParse({ markup: "bold" }).success).toBe(false);
    expect(frameAnatomyPatchSchema.safeParse({ markup: "italic" }).success).toBe(true);
    expect(frameAnatomyPatchSchema.safeParse({ markup: "literal" }).success).toBe(false);
    const applied = applyFrameAnatomyPatch(
      { frameStyle: { template: "m15", markup: "literal" }, colorIdentity: ["green"], cardType: "creature" },
      { markup: "italic" },
    );
    expect(applied.ok && applied.frameStyle).not.toHaveProperty("markup");
  });
});
