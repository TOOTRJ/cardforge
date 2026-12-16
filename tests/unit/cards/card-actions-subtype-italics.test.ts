// ---------------------------------------------------------------------------
// A subtype's italics on an EDIT (TODO 6.31 follow-up; lib/cards/
// markup-twins.ts printedSubtypesEditRefusal). The subtypes are locked on an
// edit — the creator never sends `subtypes` there — but their styling is a
// display twin (`cards.printed_subtypes`, migration 0219), so an edit may
// send it: ONLY as the stars of the STORED words. A twin of other words, or
// one sent beside subtypes that change them, is refused with a typed field
// error (never stored as null, never a way to change the words); null takes
// the styling off. Print typography never rewrites the stored words' twin
// (a curled quote or a capital would make it the twin of other words).
// Styling an import's subtypes makes it Edited (the twin is fingerprinted
// since #910): it may go public.
// ---------------------------------------------------------------------------
import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";
import { importEditStateOf, importFingerprintOf } from "@/lib/cards/import-fingerprint";
import { printTypographyPatch, withPrintTypography, withPrintTypographyUpdate } from "@/lib/validation/print-typography";
import { restyleOnto, toggleMarkup, twinMarkup, writeStyled } from "@/lib/cards/text-markup";
import { twinTypography } from "@/lib/validation/print-typography";

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const SOURCE = "581b7327-3215-4a4f-b4ae-d9d4002ba882";

const state = vi.hoisted(() => ({
  existing: null as unknown,
  client: null as unknown,
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
  isAdminConfigured: () => false,
}));
vi.mock("@/lib/cards/frame-reviews", () => ({
  getVerifiedFrameKeys: async () => ["m15/w", "m15/g"],
}));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: true, removeWatermark: true, cardCapacity: -1 }),
}));
vi.mock("@/lib/cards/bake-render", () => ({ bakeAndPersistCardRender: vi.fn() }));
vi.mock("@/lib/decks/membership", () => ({ addCustomCardEntryToDeck: async () => undefined }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordActivity: async () => undefined }));
vi.mock("@/lib/cards/revalidate", () => ({
  purgeHiddenCard: vi.fn(),
  purgeHiddenCards: vi.fn(),
  revalidateCardListSurfaces: vi.fn(),
  revalidateCardPages: vi.fn(),
  revalidateCardPaths: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { updateCardAction } from "@/lib/cards/actions";

function db() {
  const stub = chainClient((table): ChainAnswer =>
    table === "cards" ? { data: { id: CARD, slug: "grim" }, error: null } : { error: null },
  );
  state.client = stub.client;
  return stub;
}
const cardWrites = (stub: ReturnType<typeof chainClient>) => stub.forTable("cards").filter((entry) => called(entry.calls, "update"));
const updateOf = (stub: ReturnType<typeof chainClient>) => payloadOf(cardWrites(stub).at(-1)!.calls, "update") as Record<string, unknown>;

const row = (overrides: Record<string, unknown> = {}) => ({
  id: CARD,
  owner_id: USER,
  slug: "grim",
  title: "Grim Tidings",
  card_type: "creature",
  supertype: null,
  subtypes: ["Human", "Wizard"],
  printed_subtypes: null,
  rules_text: "Flying",
  flavor_text: null,
  tags: [],
  color_identity: ["white"],
  frame_style: { template: "m15" },
  visibility: "public",
  art_url: "https://example.com/art.png",
  back_face: null,
  ...overrides,
});

beforeEach(() => {
  state.existing = null;
});

describe("updateCardAction — the subtypes' styling on an edit", () => {
  it("the stars of the STORED words: stored as sent, and `subtypes` is never written", async () => {
    state.existing = row();
    const stub = db();
    const result = await updateCardAction(CARD, { printed_subtypes: "*Human* Wizard" });
    expect(result).toMatchObject({ ok: true });
    const update = updateOf(stub);
    expect(update.printed_subtypes).toBe("*Human* Wizard");
    expect(update).not.toHaveProperty("subtypes");
  });

  it.each([
    ["other words", "*Elf* Wizard"],
    ["a word dropped", "*Human*"],
    ["a word added", "*Human* Wizard Shaman"],
    ["the words reordered", "*Wizard* Human"],
  ])("a twin of %s is REFUSED with a typed field error — nothing written", async (_case, twin) => {
    state.existing = row();
    const stub = db();
    const result = await updateCardAction(CARD, { printed_subtypes: twin });
    expect(result).toMatchObject({ ok: false, code: "SUBTYPES_WORDS_LOCKED" });
    expect((result as { fieldErrors?: Record<string, string> }).fieldErrors?.printed_subtypes).toMatch(/never change them/);
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("a twin sent beside subtypes that change them is refused — even when it is the new words' (the twin is no way to reword)", async () => {
    state.existing = row();
    const stub = db();
    for (const payload of [
      { subtypes: ["Elf"], printed_subtypes: "*Elf*" },
      { subtypes: ["Elf"], printed_subtypes: "*Human* Wizard" },
    ]) {
      const result = await updateCardAction(CARD, payload);
      expect(result, JSON.stringify(payload)).toMatchObject({ ok: false, code: "SUBTYPES_WORDS_LOCKED" });
    }
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("…but beside the SAME subtypes, it is the stars of the stored words", async () => {
    state.existing = row();
    const stub = db();
    const result = await updateCardAction(CARD, { subtypes: ["Human", "Wizard"], printed_subtypes: "Human *Wizard*" });
    expect(result).toMatchObject({ ok: true });
    expect(updateOf(stub).printed_subtypes).toBe("Human *Wizard*");
  });

  it("null — or a blank — takes the styling off", async () => {
    for (const off of [null, ""]) {
      state.existing = row({ printed_subtypes: "*Human* Wizard" });
      const stub = db();
      const result = await updateCardAction(CARD, { printed_subtypes: off });
      expect(result, String(off)).toMatchObject({ ok: true });
      expect(updateOf(stub).printed_subtypes, String(off)).toBe(null);
    }
  });

  it("an edit that names no twin leaves the stored one alone", async () => {
    state.existing = row({ printed_subtypes: "*Human* Wizard" });
    const stub = db();
    await updateCardAction(CARD, { flavor_text: "Hold." });
    expect(updateOf(stub)).not.toHaveProperty("printed_subtypes");
  });

  it("print typography never rewrites the stored words' twin (a straight quote and a lower-case word kept)", async () => {
    state.existing = row({ subtypes: ["urza's", "Mine"] });
    const stub = db();
    const result = await updateCardAction(CARD, { printed_subtypes: "*urza's* Mine" });
    expect(result).toMatchObject({ ok: true });
    expect(updateOf(stub).printed_subtypes).toBe("*urza's* Mine");
  });
});

describe("the independent check (2026-12-16)", () => {
  it("a twin beside subtypes REGROUPED (the same words joined) is refused — the twin path never changes the array", async () => {
    state.existing = row({ subtypes: ["Time Lord", "Doctor"] });
    const stub = db();
    const result = await updateCardAction(CARD, { subtypes: ["Time", "Lord Doctor"], printed_subtypes: "*Time* Lord Doctor" });
    expect(result).toMatchObject({ ok: false, code: "SUBTYPES_WORDS_LOCKED" });
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("beside the stored subtypes item by item, a restyle of old-style words keeps its characters", async () => {
    state.existing = row({ subtypes: ["urza's"] });
    const stub = db();
    const result = await updateCardAction(CARD, { subtypes: ["urza's"], printed_subtypes: "*urza's*" });
    expect(result).toMatchObject({ ok: true });
    expect(updateOf(stub).printed_subtypes).toBe("*urza's*");
  });

  it.each([
    ["a blank entry", ["Goblin", "", "Wizard"], "*Goblin* Wizard"],
    ["a space-padded entry", [" Goblin", "Wizard"], "*Goblin* Wizard"],
    ["a null entry", ["Goblin", null, "Wizard"], "*Goblin* Wizard"],
  ])("a stored row with %s (written outside the app: the CHECK joins it otherwise) is refused in words that say why — never a raw database error", async (_case, subtypes, twin) => {
    state.existing = row({ subtypes });
    const stub = db();
    const result = await updateCardAction(CARD, { printed_subtypes: twin });
    expect(result).toMatchObject({ ok: false, code: "SUBTYPES_WORDS_LOCKED" });
    expect((result as { fieldErrors?: Record<string, string> }).fieldErrors?.printed_subtypes).toMatch(/blank or space-padded entry/);
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("the NAME: a restyle of a stored title with a straight quote keeps its characters (was stored as null, \"Changes saved\")", async () => {
    state.existing = row({ title: "Urza's Tower", title_markup: null });
    const stub = db();
    const result = await updateCardAction(CARD, { title: "Urza's Tower", title_markup: "Urza's *Tower*" });
    expect(result).toMatchObject({ ok: true });
    const update = updateOf(stub);
    expect(update.title_markup).toBe("Urza's *Tower*");
    // (Its title resent as stored, unconverted.)
    expect(update.title).toBe("Urza's Tower");
  });

  it("…while a RENAME converts the twin with its title, as ever", async () => {
    state.existing = row({ title: "Urza's Tower", title_markup: null });
    const stub = db();
    await updateCardAction(CARD, { title: "Urza's Mine", title_markup: "Urza's *Mine*" });
    const update = updateOf(stub);
    expect(update.title).toBe("Urza\u2019s Mine");
    expect(update.title_markup).toBe("Urza\u2019s *Mine*");
  });

  it("a patch poured into the form (a remix's opening values) converts the twins WITH their words, so they stay in step", () => {
    const patch = printTypographyPatch({
      title: "urza's tower",
      title_markup: "urza's *tower*",
      subtypes_text: "goblin, wizard",
      subtypes_markup: "goblin, *wizard*",
      back_face: { title: "ice's edge", title_markup: "*ice's* edge", subtypes_text: "arcane", subtypes_markup: "*arcane*" },
    });
    expect(patch).toMatchObject({
      title: "urza\u2019s tower",
      title_markup: "urza\u2019s *tower*",
      subtypes_text: "Goblin, Wizard",
      subtypes_markup: "Goblin, *Wizard*",
      back_face: { title: "ice\u2019s edge", title_markup: "*ice\u2019s* edge", subtypes_text: "Arcane", subtypes_markup: "*Arcane*" },
    });
  });
});

describe("styling an import's subtypes on an edit makes it the maker's own (the twin is fingerprinted)", () => {
  function storedExactCopy(): Record<string, unknown> {
    const stored: Record<string, unknown> = {
      id: CARD,
      owner_id: USER,
      title: "Llanowar Elves",
      slug: "llanowar-elves",
      color_identity: ["green"],
      card_type: "creature",
      supertype: null,
      subtypes: ["Elf", "Druid"],
      cost: "{G}",
      rules_text: "{T}: Add {G}.",
      power: "1",
      toughness: "1",
      visibility: "unlisted",
      art_url: "https://example.supabase.co/storage/v1/object/public/card-art/u/a.png",
      back_face: null,
      frame_preview: false,
      frame_style: { template: "m15", finish: "regular" },
      printed_types: null,
      footer_text: null,
      lang: "en",
      source_scryfall_id: SOURCE,
      import_scryfall_id: SOURCE,
    };
    stored.import_fingerprint = importFingerprintOf(stored);
    return stored;
  }

  it("still the import, asked for public: unlisted (the control)", async () => {
    state.existing = storedExactCopy();
    const stub = db();
    const result = await updateCardAction(CARD, { visibility: "public" });
    expect(updateOf(stub).visibility).toBe("unlisted");
    expect(result).toMatchObject({ ok: true, exactCopyUnlisted: true });
  });

  it("its subtypes styled: Edited, and public as asked", async () => {
    const existing = storedExactCopy();
    state.existing = existing;
    const stub = db();
    const result = await updateCardAction(CARD, { visibility: "public", printed_subtypes: "*Elf* Druid" });
    const update = updateOf(stub);
    expect(update.printed_subtypes).toBe("*Elf* Druid");
    expect(update.visibility).toBe("public");
    expect(result).not.toHaveProperty("exactCopyUnlisted");
    expect(importEditStateOf({ ...existing, ...update } as never)).toBe("edited");
  });
});

describe("the narrow re-check (2026-12-16, round 3)", () => {
  it("a twin beside FEWER subtypes (a prefix of the stored ones) is refused — the array never shrinks under it", async () => {
    state.existing = row({ subtypes: ["Human", "Wizard"] });
    const stub = db();
    const result = await updateCardAction(CARD, { subtypes: ["Human"], printed_subtypes: "*Human* Wizard" });
    expect(result).toMatchObject({ ok: false, code: "SUBTYPES_WORDS_LOCKED" });
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it.each([
    ["a quote", "Urza's Tower", "Urza\u2019s Tower", "Urza's *Tower*", "Urza\u2019s *Tower*"],
    ["an elision a span splits", "'Tis the Season", "\u2019Tis the Season", "'T*is* the Season", "\u2019T*is* the Season"],
  ])("a RENAMED title (%s set as print sets it, the twin still in the old characters): the twin follows the title", async (_case, storedTitle, sentTitle, twin, expected) => {
    state.existing = row({ title: storedTitle, title_markup: null });
    const stub = db();
    await updateCardAction(CARD, { title: sentTitle, title_markup: twin });
    const update = updateOf(stub);
    expect(update.title).toBe(sentTitle);
    expect(update.title_markup).toBe(expected);
  });

  // Each reproduced: the twin converted on its own went out of step with its
  // words (the dash rules and the elision read a word whole; a star splits
  // it), and the italics were dropped as a stale twin.
  const NAME_CASES = [
    // (Its words keep their hyphen — a dash is never set between digits — while the twin alone was dashed.)
    ["a spaced hyphen before a span", "Route 5 - 2", "Route 5 - *2*", "Route 5 - 2", "Route 5 - *2*"],
    ["a span ending on the hyphen", "Fire - Ice", "*Fire -* Ice", "Fire \u2014 Ice", "*Fire \u2014* Ice"],
    ["a span starting on the hyphen", "Fire - Ice", "Fire *- Ice*", "Fire \u2014 Ice", "Fire *\u2014 Ice*"],
    ["a span edge between the hyphens of --", "Ember -- Warden", "Ember -*- Warden*", "Ember \u2014 Warden", "Ember \u2014 *Warden*"],
    ["an elision a span splits", "'Tis the Season", "'T*is* the Season", "\u2019Tis the Season", "\u2019T*is* the Season"],
  ] as const;

  it.each(NAME_CASES)("a new card: %s — the twin converted WITH its words, still theirs", (_case, title, twin, words, expected) => {
    const out = withPrintTypography({ title, title_markup: twin });
    expect(out.title).toBe(words);
    expect(out.title_markup).toBe(expected);
    expect(twinMarkup(out.title_markup, out.title)).toBe(expected);
  });

  it.each(NAME_CASES)("a patch poured into the form (a remix, an import): %s", (_case, title, twin, words, expected) => {
    const once = printTypographyPatch({ title, title_markup: twin });
    expect(once).toMatchObject({ title: words, title_markup: expected });
    // Idempotent: a second pass changes nothing.
    expect(printTypographyPatch(once)).toEqual(once);
  });

  it("the subtypes' twin likewise: an elision a span splits (the twin alone set `‘`)", () => {
    const out = withPrintTypography({ title: "X", subtypes: ["'tis", "folk"], printed_subtypes: "'t*is* folk" });
    expect(out.subtypes).toEqual(["\u2019tis", "Folk"]);
    expect(out.printed_subtypes).toBe("\u2019t*is* Folk");
    expect(twinMarkup(out.printed_subtypes, (out.subtypes ?? []).join(" "))).toBe("\u2019t*is* Folk");
  });

  it("a BACK face with an old lower-case subtype kept and one added: the twin follows the items as each is converted", () => {
    const out = withPrintTypographyUpdate(
      { back_face: { title: "Ice", subtypes: ["goblin", "wizard"], printed_subtypes: "goblin *wizard*" } },
      { back_face: { title: "Ice", subtypes: ["goblin"] } },
    );
    expect(out.back_face?.subtypes).toEqual(["goblin", "Wizard"]);
    expect(out.back_face?.printed_subtypes).toBe("goblin *Wizard*");
  });

  it("restyleOnto: the result strips to the words exactly; one line only", () => {
    expect(restyleOnto("*Urza's* Tower", "Urza\u2019s Tower")).toBe("*Urza\u2019s* Tower");
    expect(restyleOnto("a *b*", "a b")).toBe("a *b*");
    expect(restyleOnto("a\n*b*", "a\nb")).toBe(null);
  });
});

describe("the fuzz check (2026-12-16, round 4)", () => {
  const styledAsBefore = (twin: string, field: "name" | "type") => {
    const words = (twin.replace(/\*/g, ""));
    return twinTypography(twin, words, printTypographyOf(words, field), field);
  };
  // (The words as the column converts them.)
  const printTypographyOf = (words: string, field: "name" | "type") =>
    field === "type" ? withPrintTypography({ title: "X", subtypes: [words] }).subtypes![0] : withPrintTypography({ title: words }).title;

  it.each([
    ["a quote before a styled word", "'*x*", "\u2018*X*"],
    ["a double quote before a styled word", '"*the*', "\u201c*The*"],
    ["a quote before a styled word, more words after", "'*goblin* rogue", "\u2018*Goblin* Rogue"],
    ["an all-caps word lowered, one letter styled", "G*O*BLIN", "G*o*blin"],
    ["an all-caps word lowered, the word styled", "*WIZARD* a", "*Wizard* A"],
  ])("%s keeps its style on the same letters (%s)", (_case, twin, expected) => {
    expect(styledAsBefore(twin, "type")).toBe(expected);
  });

  it("in a run of replaced characters, each one put in takes the style of the one it replaced, in order", () => {
    // `'"` → `‘“`: the quote outside the span stays upright, the one inside it italic.
    expect(styledAsBefore(`'*"hi*"'`, "name")).toBe("\u2018*\u201chi*\u201d\u2019");
  });

  it("the writer leaves the grammar's spaces — NEL among them — outside its stars (a span never opens on one)", () => {
    expect(writeStyled("\u0085GO", [true, true, true])).toBe("\u0085*GO*");
    expect(writeStyled("GO\u0085", [true, true, true])).toBe("*GO*\u0085");
    expect(toggleMarkup("a \u0085GO", 2, 5).value).toBe("a \u0085*GO*");
  });
});
