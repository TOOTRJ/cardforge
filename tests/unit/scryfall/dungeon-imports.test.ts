import { describe, expect, it } from "vitest";
import dungeonData from "./fixtures/dungeon-printings.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import {
  droppedFaceNotice,
  dungeonToneOfPrinting,
  frameMatchFromScryfall,
  importTakesArt,
  kindFromScryfall,
  mapScryfallToFormPatch,
  verifiedFrameMatchFromScryfall,
} from "@/lib/scryfall/import-mapper";
import {
  describeFrame,
  dungeonRemixRefusal,
  finalizeImportMatch,
  importFrameColorKey,
  remixDungeonStoneUnavailable,
  remixFrameFor,
  resolvePublishedFrame,
} from "@/lib/creator/frame-resolve";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { frameGateError } from "@/lib/cards/frame-availability";
import { cardFieldsFace, frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { dungeonEntryTypography, dungeonRulesTypography, printTypography, printTypographyPatch } from "@/lib/validation/print-typography";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { importedAnatomy, importedFormAnatomy, normalizeAnatomy } from "@/lib/cards/anatomy";
import {
  DUNGEON,
  dungeonEntryOf,
  dungeonMap,
  dungeonProblemFact,
  dungeonProblemMessage,
  dungeonProblems,
  dungeonTextError,
  type DungeonProblem,
  type DungeonTone,
} from "@/lib/cards/dungeon";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameGateColors } from "@/lib/cards/part-color";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import { previewFromImportPatch } from "@/lib/scryfall/preview-from-patch";
import { dungeonLayout } from "@/lib/cards/dungeon-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { withEmblemShape } from "@/lib/cards/emblem";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 3 — imports of the official dungeons. Every dungeon Scryfall
// prints (`t:dungeon`, 9 printings fetched 2026-12-15, card JSON only in
// fixtures/dungeon-printings.json) imports on the dungeon kind with the
// emblem's shape (colourless, no cost / supertype / stats, common) and no
// subtype; its rooms are Oracle's text; its stone is the printing's (owner
// Q5: Lost Mine Stone, Mad Mage Slate, Tomb Moss, Undercity Amethyst) and
// the dungeon frame is exact only once that TONE is verified. Undercity
// imports its dungeon face alone, Oracle's text whole — its entry line drawn
// on the stone since PR 4 (#922 reconciled it with #921); Baldur's
// Gate Wilderness is unsupported (its paths are only printed). Tests never
// call Scryfall.
// ---------------------------------------------------------------------------

type Raw = { set: string; collector_number: string };
const all: ScryfallCard[] = (dungeonData as { printings: Raw[] }).printings.map((raw) => scryfallCardSchema.parse(raw));
const find = (set: string, cn: string): ScryfallCard => {
  const card = all.find((c) => c.set === set && c.collector_number === cn);
  if (!card) throw new Error(`no fixture ${set} #${cn}`);
  return card;
};
const ALL_TONES = new Set(["c", "u", "g", "b"].map((k) => frameComboKey("dungeon", k)));
const TONE_KEY: Record<DungeonTone, string> = { stone: "c", slate: "u", moss: "g", amethyst: "b" };

/** The four official dungeons, each printing (the token set and its
 *  oversized twin), with the stone it prints and its room count. */
const OFFICIAL: ReadonlyArray<readonly [string, string, string, DungeonTone, number]> = [
  ["tafr", "21", "Lost Mine of Phandelver", "stone", 7],
  ["oafr", "21", "Lost Mine of Phandelver", "stone", 7],
  ["tafr", "20", "Dungeon of the Mad Mage", "slate", 9],
  ["oafr", "20", "Dungeon of the Mad Mage", "slate", 9],
  ["tafr", "22", "Tomb of Annihilation", "moss", 5],
  ["oafr", "22", "Tomb of Annihilation", "moss", 5],
  ["tclb", "20", "Undercity", "amethyst", 9],
  ["oclb", "20", "Undercity", "amethyst", 9],
];

describe("the fixture", () => {
  it("holds Scryfall's nine dungeon printings: the four dungeons, their oversized twins and Baldur's Gate Wilderness", () => {
    expect(all.map((c) => `${c.set} #${c.collector_number}`).sort()).toEqual(
      ["oafr #20", "oafr #21", "oafr #22", "oclb #20", "tafr #20", "tafr #21", "tafr #22", "tclb #0", "tclb #20"].sort(),
    );
    // The O-sets are the same cards bigger.
    expect(find("oafr", "21").oversized).toBe(true);
    expect(find("tafr", "21").oversized).toBe(false);
  });
});

describe.each(OFFICIAL)("%s #%s %s", (set, cn, name, tone, rooms) => {
  const card = find(set, cn);
  const patch = mapScryfallToFormPatch(card);

  it("imports on the dungeon kind with the emblem's shape and no subtype", () => {
    expect(kindFromScryfall(card)).toBe("dungeon");
    expect(patch.kind).toBe("dungeon");
    expect(patch.card_type).toBe("dungeon");
    expect(patch.title).toBe(name);
    expect(patch.color_identity).toEqual(["colorless"]);
    expect(patch.rarity).toBe("common");
    for (const field of [patch.cost, patch.supertype, patch.printed_types, patch.subtypes_text, patch.nickname]) {
      expect(field ?? undefined).toBeUndefined();
    }
    for (const stat of [patch.power, patch.toughness, patch.loyalty, patch.defense]) expect(stat).toBeUndefined();
    // The creator's save shape changes nothing more.
    const shaped = withEmblemShape({
      card_type: "dungeon",
      cost: patch.cost,
      color_identity: patch.color_identity,
      supertype: patch.supertype,
      power: patch.power,
      toughness: patch.toughness,
      loyalty: patch.loyalty,
      defense: patch.defense,
    } as never) as Record<string, unknown>;
    expect(shaped.color_identity).toEqual(["colorless"]);
  });

  it(`prints ${tone === "stone" ? "the default stone" : tone}: the tone follows the printing (owner Q5)`, () => {
    expect(dungeonToneOfPrinting(card)).toBe(tone);
    expect(patch.printed_dungeon_tone).toBe(tone);
    expect(importFrameColorKey("dungeon", patch)).toBe(TONE_KEY[tone]);
    // The saved frame style: the tone on the dungeon frame (stone is absent).
    const style = normalizeAnatomy({ ...importedFormAnatomy(importedAnatomy(patch, "dungeon").style) }, "dungeon", "dungeon");
    expect(style.dungeonTone).toBe(tone === "stone" ? undefined : tone);
    expect(pickFrameColorKey(frameGateColors("dungeon", style, patch.color_identity))).toBe(TONE_KEY[tone]);
    // …and the compare tool's preview of the printing draws that stone.
    expect(previewFromImportPatch(patch, name, "dungeon").frameStyle?.dungeonTone).toBe(tone === "stone" ? undefined : tone);
  });

  it(`imports its ${rooms} rooms from Oracle: a map the card draws, inside the caps`, () => {
    const map = dungeonMap(patch.rules_text);
    expect(dungeonTextError(patch.rules_text)).toBeNull();
    expect(map.rooms).toHaveLength(rooms);
    expect(map.rooms.length).toBeLessThanOrEqual(DUNGEON.maxRooms);
    // …and its words fit their rooms on the card (no effect cut).
    expect(dungeonLayout(getFrameProfile("dungeon"), { rulesText: patch.rules_text ?? "" }).clipped).toBe(false);
    // Oracle's words, line for line.
    const oracle = (card.card_faces?.[0]?.oracle_text ?? card.oracle_text ?? "").split("\n");
    for (const line of (patch.rules_text ?? "").split("\n")) expect(oracle).toContain(line);
  });

  it("imports no picture and no artist: the map IS its art — the stone floor stands in", () => {
    expect(importTakesArt(patch)).toBe(false);
    expect(patch.preview_art_url ?? null).toBeNull();
    expect(mapScryfallToFormPatch(card, { artPreviewUrl: "https://cards.scryfall.io/art_crop/x.jpg" }).preview_art_url).toBeNull();
    expect(patch.artist_credit).toBe("");
  });

  it("is exact on the dungeon frame only once its tone is verified", () => {
    // Every official dungeon — Undercity too, its entry line drawn (PR 4).
    const base = "exact";
    expect(frameMatchFromScryfall(card).template).toBe("dungeon");
    expect(frameMatchFromScryfall(card).status).toBe(base);
    // Nothing ticked: never exact; the reason names the STONE, not a colour.
    const none = finalizeImportMatch(patch, new Set()).frame_match!;
    expect(none.status).toBe("nearest");
    expect(none.template).toBe("dungeon");
    if (base === "exact") {
      expect(none.reason).toBe(`not yet verified in ${tone[0]!.toUpperCase()}${tone.slice(1)}`);
      expect(none.unverified).toBe(true);
    }
    // Every OTHER tone ticked: still not exact.
    const others = new Set([...ALL_TONES].filter((key) => key !== frameComboKey("dungeon", TONE_KEY[tone])));
    expect(finalizeImportMatch(patch, others).frame_match!.status).toBe("nearest");
    expect(verifiedFrameMatchFromScryfall(card, others).status).toBe("nearest");
    // Its own tone ticked: exact.
    const own = new Set([frameComboKey("dungeon", TONE_KEY[tone])]);
    expect(finalizeImportMatch(patch, own).frame_match!.status).toBe(base);
    expect(verifiedFrameMatchFromScryfall(card, own).status).toBe(base);
  });

  it("logs a frame request while its tone isn't verified — 'not yet verified', never 'missing'", () => {
    const row = frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set() });
    expect(row).not.toBeNull();
    expect(row!.template).toBe("dungeon");
    expect(row!.cause).toBe("unverified");
    expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: ALL_TONES })).toBeNull();
  });

  it("the import dialog lands it without a chooser once its tone is verified (Undercity too: its entry line is drawn)", () => {
    const finalized = finalizeImportMatch(patch, ALL_TONES);
    const plan = importFramePlan(finalized, ALL_TONES, "m15");
    expect(plan.mode).toBe("none");
  });
});

describe("Undercity // The Initiative (TCLB #20, OCLB #20)", () => {
  it.each([find("tclb", "20"), find("oclb", "20")])("imports the dungeon face alone, and says so in its own words", (card) => {
    const patch = mapScryfallToFormPatch(card);
    expect(patch.dropped_face).toBe("dungeon-front");
    expect(patch.back_face).toBeUndefined();
    expect(droppedFaceNotice(patch, card.name)).toBe(
      "Undercity // The Initiative is a dungeon with a reminder card on its back — PipGlyph imported the dungeon, Undercity.",
    );
  });

  it.each([find("tclb", "20"), find("oclb", "20")])(
    "%#: stores Oracle's text WHOLE — the entry line first, then the nine rooms — and lands on dungeon/2015, exact once Amethyst is ticked",
    (card) => {
      const oracle = card.card_faces![0]!.oracle_text!;
      const [entry, ...roomLines] = oracle.split("\n");
      expect(entry).toBe("You can't enter this dungeon unless you \"venture into Undercity.\"");
      const patch = mapScryfallToFormPatch(card);
      // Byte for byte as Oracle has it.
      expect(patch.rules_text).toBe(oracle);
      // The grammar reads the first line as the entry line, the rest as the
      // rooms — a map the card draws, the entry on the stone above it.
      expect(dungeonEntryOf(patch.rules_text ?? "")).toEqual({ text: entry, line: 0 });
      expect(dungeonTextError(patch.rules_text)).toBeNull();
      expect(dungeonMap(patch.rules_text).rooms.map((room) => room.name)).toEqual(roomLines.map((line) => line.split(" — ")[0]));
      const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: patch.rules_text ?? "" });
      expect(laid.entry).not.toBeNull();
      expect(laid.clipped).toBe(false);
      // The registry: the dungeon frame itself, no entry-line gap.
      const match = frameMatchFromScryfall(card);
      expect(match.signature).toBe("dungeon/2015");
      expect(match.status).toBe("exact");
      expect(match.reason ?? null).toBeNull();
      expect(match.blockedBy ?? null).toBeNull();
      expect(finalizeImportMatch(patch, tonesOf("b")).frame_match!.status).toBe("exact");
      expect(finalizeImportMatch(patch, tonesOf("c", "u", "g")).frame_match!.status).toBe("nearest");
      // The back face (the Initiative's reminder card) is still dropped.
      expect(patch.dropped_face).toBe("dungeon-front");
    },
  );

  it("the import's print typography sets the entry line as the entry rule does — can’t, the curly quotes — and the server's pass leaves it as it is", () => {
    const card = find("tclb", "20");
    const oracle = card.card_faces![0]!.oracle_text!;
    const [entry, ...roomLines] = oracle.split("\n");
    const set = printTypographyPatch(mapScryfallToFormPatch(card)).rules_text!;
    const [setEntry] = set.split("\n");
    expect(setEntry).toBe("You can’t enter this dungeon unless you “venture into Undercity.”");
    expect(setEntry).toBe(dungeonEntryTypography(entry!));
    // The rooms as the room-by-room rule sets them (the server's pass).
    expect(set).toBe(dungeonRulesTypography(oracle));
    // Idempotent: the server's pass over what the form sends changes nothing
    // (an untouched import saves what it fingerprinted).
    expect(dungeonRulesTypography(set)).toBe(set);
    expect(dungeonEntryOf(set)?.text).toBe(setEntry);
    expect(set.split("\n").slice(1)).toHaveLength(roomLines.length);
  });

  it("every other reader of the import sees the same whole text: Bulk Customize, the remix's landing and refusal", () => {
    const card = find("tclb", "20");
    const oracle = card.card_faces![0]!.oracle_text!;
    const verified = tonesOf("b");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
    expect(patch.rules_text).toBe(oracle);
    expect(dungeonRemixRefusal(patch)).toBeNull();
    expect(remixFrameFor(patch, verified)).toEqual({ ok: true, template: "dungeon", card_type: "dungeon" });
    const mechanics = scryfallRemixMechanics(patch, card.name, verified);
    expect(mechanics.ok).toBe(true);
    if (mechanics.ok) expect(mechanics.mechanics.rules_text).toBe(oracle);
    const planned = planCustomizedCard({
      patch,
      fallbackTitle: card.name,
      scryfallSet: card.set ?? null,
      choices: { ...DEFAULT_BULK_CHOICES, art: "ai" },
      verifiedKeys: verified,
      removeWatermark: true,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    // The card Bulk Customize saves is the printing's text, entry line and all
    // ("Each printing's art" alone changes nothing: an exact copy, never made).
    // (Typeset by the card action's server pass, as every Bulk Customize save is.)
    expect(planned.payload.rules_text).toBe(oracle);
    expect(dungeonEntryOf(planned.payload.rules_text ?? "")?.text).toBe(oracle.split("\n")[0]);
    expect(dungeonTextError(planned.payload.rules_text)).toBeNull();
  });
});

describe("Baldur's Gate Wilderness (TCLB #0)", () => {
  const card = find("tclb", "0");
  const patch = mapScryfallToFormPatch(card);

  it("is unsupported, in plain words: an oversized event card whose paths are only printed", () => {
    expect(card.oversized).toBe(true);
    const match = frameMatchFromScryfall(card);
    expect(match.status).toBe("unsupported");
    expect(match.signature).toBe("dungeon/unmapped");
    expect(match.reason).toBe(
      "this dungeon's paths are only printed on the card — its Oracle text doesn't say which room leads where (an oversized event card), so PipGlyph can't draw its map",
    );
    // Its Oracle rooms say no "Leads to": no map the card draws.
    expect(dungeonTextError(patch.rules_text)).not.toBeNull();
    // Whatever is verified.
    expect(finalizeImportMatch(patch, ALL_TONES).frame_match!.status).toBe("unsupported");
  });

  it("a dungeon record with no Oracle text is never judged 'paths only printed' (nothing to judge)", () => {
    const bare = scryfallCardSchema.parse({ ...structuredClone(find("tafr", "21")), oracle_text: undefined });
    expect(frameMatchFromScryfall(bare).signature).toBe("dungeon/2015");
  });

  it("still imports on the dungeon kind (its default stone), and the request log counts it", () => {
    expect(patch.kind).toBe("dungeon");
    expect(patch.printed_dungeon_tone).toBeUndefined();
    const row = frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: ALL_TONES });
    expect(row?.status).toBe("unsupported");
    expect(row?.cause).toBe("missing");
    expect(row?.signature).toBe("dungeon/unmapped");
  });
});

// ---------------------------------------------------------------------------
// The #921 review's fix round.
// ---------------------------------------------------------------------------

const tonesOf = (...keys: string[]) => new Set(keys.map((k) => frameComboKey("dungeon", k)));

describe("a remix of a dungeon lands where its save passes: in the PRINTING's stone (the remix lands where the import lands)", () => {
  it.each([
    ["tafr", "20"],
    ["tafr", "22"],
  ] as const)("%s #%s: only Stone ticked — no landing, said in the stone's words, and Bulk Customize plans no paid picture", (set, cn) => {
    const card = find(set, cn);
    const verified = tonesOf("c");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
    expect(remixFrameFor(patch, verified)).toEqual({ ok: false, error: remixDungeonStoneUnavailable(patch.printed_dungeon_tone) });
    expect(remixDungeonStoneUnavailable(patch.printed_dungeon_tone)).toBe(
      `The dungeon frame isn't published in ${patch.printed_dungeon_tone === "slate" ? "Slate" : "Moss"} yet.`,
    );
    const planned = planCustomizedCard({
      patch,
      fallbackTitle: card.name,
      scryfallSet: card.set ?? null,
      choices: { ...DEFAULT_BULK_CHOICES, art: "ai" },
      verifiedKeys: verified,
      removeWatermark: true,
    });
    expect(planned.ok).toBe(false);
    if (planned.ok) return;
    expect(planned.reason).toBe("no_frame");
    // Bulk Customize's skip reason names the stone too.
    expect(planned.message).toBe(remixDungeonStoneUnavailable(patch.printed_dungeon_tone));
  });

  it.each([
    ["tafr", "20", "slate"],
    ["tafr", "22", "moss"],
    ["tafr", "21", "stone"],
  ] as const)("%s #%s: its own stone ticked — the dungeon frame in that stone, one credit", (set, cn, tone) => {
    const card = find(set, cn);
    const verified = tonesOf(TONE_KEY[tone]);
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
    expect(remixFrameFor(patch, verified)).toEqual({ ok: true, template: "dungeon", card_type: "dungeon" });
    const planned = planCustomizedCard({
      patch,
      fallbackTitle: card.name,
      scryfallSet: card.set ?? null,
      choices: { ...DEFAULT_BULK_CHOICES, art: "ai" },
      verifiedKeys: verified,
      removeWatermark: true,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.credits).toBe(1);
    expect(planned.payload.frame_style.template).toBe("dungeon");
    expect(planned.payload.frame_style.dungeonTone).toBe(tone === "stone" ? undefined : tone);
    // …the stone its save is judged in.
    expect(pickFrameColorKey(frameGateColors("dungeon", planned.payload.frame_style, planned.payload.color_identity))).toBe(TONE_KEY[tone]);
  });
});

describe("the dialog's chooser when the printing's stone isn't published", () => {
  it("Mad Mage with only Stone: the dungeon frame offered and preselected in Stone, the heading naming both stones", () => {
    const verified = tonesOf("c");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "20")), verified);
    const plan = importFramePlan(patch, verified, "m15");
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.options.map((o) => o.template)).toEqual(["dungeon"]);
    expect(plan.preselected).toEqual({ template: "dungeon" });
    expect(plan.dungeonStone).toEqual({ printed: "slate", landed: "stone" });
    expect(plan.heading).toBe(
      "PipGlyph doesn't have the dungeon frame in Slate yet — this dungeon imports in Stone, a stone that is published; pick one of these",
    );
    // "Keep my current frame": M15 can't dress a dungeon at all (the kind
    // gate) — no stone would help, so none is named.
    expect(plan.keepCurrent.available).toBe(false);
    expect(plan.keepCurrent.reason).toBe(`${describeFrame("m15")} can't dress dungeon cards`);
  });

  it("Tomb with Stone and Slate published: the stone the creator moves it to (the dungeon frame's first published one)", () => {
    const verified = tonesOf("c", "u");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "22")), verified);
    const plan = importFramePlan(patch, verified, "dungeon");
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.dungeonStone?.printed).toBe("moss");
    // The creator's switch (resolvePublishedFrame's colour switch) lands on
    // the same stone the plan names.
    const switched = resolvePublishedFrame({ kind: "dungeon", candidates: ["dungeon"], colorKey: "g", verifiedKeys: verified, prefer: "frame" });
    expect(switched.status).toBe("colour-switched");
    if (switched.status !== "colour-switched") return;
    expect(TONE_KEY[plan.dungeonStone!.landed]).toBe(switched.colorKey);
    expect(plan.keepCurrent.available).toBe(true);
    expect(plan.preselected).toEqual({ template: "dungeon" });
  });

  it("its own stone published: no switch — the plan is as before (none)", () => {
    const verified = tonesOf("u");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "20")), verified);
    expect(importFramePlan(patch, verified, "m15").mode).toBe("none");
  });

  it("no stone published: nothing to offer, as before", () => {
    const patch = finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "20")), new Set());
    const plan = importFramePlan(patch, new Set(), "m15");
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.dungeonStone).toBeUndefined();
    expect(plan.options).toEqual([]);
  });
});

describe("a dungeon whose printed stone PipGlyph doesn't know", () => {
  // A dungeon printed after the table (a renamed Lost Mine stands in): the
  // default stone, NEAREST with a plain reason — never exact.
  const future = scryfallCardSchema.parse({ ...structuredClone(find("tafr", "21")), name: "Halls of the Unknown" });

  it("is nearest on the dungeon frame, its reason the unknown stone, even with Stone ticked", () => {
    expect(dungeonToneOfPrinting(future)).toBeUndefined();
    const match = frameMatchFromScryfall(future);
    expect(match.signature).toBe("dungeon/unknown-stone");
    expect(match.status).toBe("nearest");
    expect(match.template).toBe("dungeon");
    // (Only what is known: where it lands is the creator's — the default
    // stone, or the published one it moves to.)
    expect(match.reason).toBe("PipGlyph doesn't know which stone this dungeon is printed in");
    expect(verifiedFrameMatchFromScryfall(future, ALL_TONES).status).toBe("nearest");
    expect(finalizeImportMatch(mapScryfallToFormPatch(future), tonesOf("c")).frame_match!.status).toBe("nearest");
  });

  it("the four official dungeons stay on dungeon/2015 (Undercity too: its entry line is drawn)", () => {
    for (const [set, cn] of OFFICIAL) {
      expect(frameMatchFromScryfall(find(set, cn)).signature).toBe("dungeon/2015");
    }
  });
});

// ---------------------------------------------------------------------------
// The #921 review's second round.
// ---------------------------------------------------------------------------

describe("the dialog's heading for a dungeon whose stone PipGlyph doesn't know", () => {
  const future = scryfallCardSchema.parse({ ...structuredClone(find("tafr", "21")), name: "Halls of the Unknown" });

  it.each([
    ["an unknown dungeon", future],
    ["Baldur's Gate Wilderness", find("tclb", "0")],
  ] as const)("%s, only Slate published: says the stone is unknown and where it imports — never 'no frame in Stone'", (_label, card) => {
    const verified = tonesOf("u");
    const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(card), verified), verified, "m15");
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.dungeonStone).toEqual({ printed: null, landed: "slate" });
    expect(plan.heading).toBe(
      "PipGlyph doesn't know which stone this dungeon is printed in — it imports in Slate, a stone that is published; pick one of these",
    );
    expect(plan.heading).not.toMatch(/in Stone/);
  });

  it("a known stone still names it (Mad Mage, only Stone published)", () => {
    const verified = tonesOf("c");
    const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "20")), verified), verified, "m15");
    if (plan.mode !== "choose") throw new Error("expected a chooser");
    expect(plan.dungeonStone).toEqual({ printed: "slate", landed: "stone" });
  });
});

describe("a dungeon whose map the card can't draw is never remixed (one rule: dungeonRemixRefusal, in remixFrameFor)", () => {
  const bgw = find("tclb", "0");

  it("Baldur's Gate Wilderness, every stone ticked: no landing, no mechanics, no Bulk Customize plan — no credit", () => {
    const patch = finalizeImportMatch(mapScryfallToFormPatch(bgw), ALL_TONES);
    const refusal = dungeonRemixRefusal(patch);
    expect(refusal).toBe(
      "PipGlyph can't remix this dungeon: this dungeon's paths are only printed on the card — its Oracle text doesn't say which room leads where (an oversized event card), so PipGlyph can't draw its map.",
    );
    expect(remixFrameFor(patch, ALL_TONES)).toEqual({ ok: false, error: refusal });
    expect(scryfallRemixMechanics(patch, bgw.name, ALL_TONES)).toEqual({ ok: false, error: refusal });
    for (const art of ["ai", "keep", "later"] as const) {
      const planned = planCustomizedCard({
        patch,
        fallbackTitle: bgw.name,
        scryfallSet: bgw.set ?? null,
        choices: { ...DEFAULT_BULK_CHOICES, art },
        verifiedKeys: ALL_TONES,
        removeWatermark: true,
      });
      expect(planned.ok).toBe(false);
      if (planned.ok) return;
      expect(planned.message).toBe(refusal);
    }
  });

  it("a dungeon whose rooms break the map (a Leads to dropped) is refused by the rooms check, whatever its match", () => {
    const card = find("tafr", "22");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), ALL_TONES);
    const broken = { ...patch, rules_text: (patch.rules_text ?? "").replace(/ \(Leads to:[^)]*\)/g, "") };
    expect(dungeonTextError(broken.rules_text)).not.toBeNull();
    expect(broken.frame_match?.status).toBe("exact");
    const refusal = dungeonRemixRefusal(broken);
    // A skip line has nothing to write in: the problem as a fact, never the
    // creator's instruction ("give it a Leads to", "Write the rooms…").
    expect(refusal).toBe(`PipGlyph can't draw this dungeon's map: ${dungeonProblemFact(dungeonProblems(broken.rules_text)[0]!)}.`);
    expect(refusal).toMatch(/^PipGlyph can't draw this dungeon's map: “.+” (has no way out|can’t be reached)\.$/);
    expect(refusal).not.toContain(dungeonTextError(broken.rules_text)!);
    expect(remixFrameFor(broken, ALL_TONES)).toEqual({ ok: false, error: refusal });
  });

  it("a dungeon with no rooms at all: said as a fact, not \"Write the rooms, one per line…\"", () => {
    const patch = finalizeImportMatch(mapScryfallToFormPatch(find("tafr", "21")), ALL_TONES);
    expect(dungeonRemixRefusal({ ...patch, rules_text: "" })).toBe("PipGlyph can't draw this dungeon's map: it has no rooms.");
    expect(dungeonRemixRefusal({ ...patch, rules_text: undefined })).toBe("PipGlyph can't draw this dungeon's map: it has no rooms.");
  });

  // Every problem kind: a plain fact with no instruction to write, add,
  // give, list, link or pick anything — unlike the creator's message.
  const N = "Vault";
  const PROBLEMS: DungeonProblem[] = [
    { kind: "empty" },
    { kind: "missing_name", line: 2 },
    { kind: "missing_effect", room: N },
    { kind: "duplicate_name", room: N },
    { kind: "unknown_room", from: N, to: "Crypt" },
    { kind: "leads_up", from: N, to: "Crypt" },
    { kind: "no_way_in", room: N },
    { kind: "no_way_out", room: N },
    { kind: "skips_too_far", from: N, to: "Crypt" },
    { kind: "mixed_skip", from: N, to: "Crypt" },
    { kind: "no_door", from: N, to: "Crypt" },
    { kind: "level_too_wide", level: 3, count: 5 },
    { kind: "too_many_levels", count: 9 },
    { kind: "too_many_rooms", count: 40 },
  ];
  it.each(PROBLEMS.map((problem) => [problem.kind, problem] as const))("%s: a fact, no instruction", (_kind, problem) => {
    const fact = dungeonProblemFact(problem);
    expect(fact).toMatch(/^[a-z“]/);
    expect(fact).not.toMatch(/[.:]$/);
    expect(fact).not.toMatch(/\b(write|give|add|list|link|pick|must)\b/i);
    expect(fact).not.toBe(dungeonProblemMessage(problem));
  });

  it("any other card: no refusal", () => {
    expect(dungeonRemixRefusal({ kind: "creature", card_type: "creature", rules_text: "Flying", frame_match: undefined })).toBeNull();
  });

  // Every fixture printing × every subset of the four stones: a remix or a
  // Bulk Customize plan that comes back ok is one the save takes — the
  // frame gate in its stone, the kind gate and the rooms — so no picture
  // is ever paid for before a refused save.
  const SUBSETS = Array.from({ length: 16 }, (_, mask) => ["c", "u", "g", "b"].filter((_k, i) => mask & (1 << i)));
  it.each(all.map((card) => [`${card.set} #${card.collector_number}`, card] as const))(
    "%s: ok ⇒ the save gate, kind gate and rooms all pass (16 stone subsets)",
    (_label, card) => {
      let landed = 0;
      for (const subset of SUBSETS) {
        const verified = tonesOf(...subset);
        const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
        const mechanics = scryfallRemixMechanics(patch, card.name, verified);
        const planned = planCustomizedCard({
          patch,
          fallbackTitle: card.name,
          scryfallSet: card.set ?? null,
          choices: { ...DEFAULT_BULK_CHOICES, art: "ai" },
          verifiedKeys: verified,
          removeWatermark: true,
        });
        // The planner and the remix agree on whether it lands.
        expect(planned.ok).toBe(mechanics.ok);
        if (!mechanics.ok || !planned.ok) continue;
        landed += 1;
        const m = mechanics.mechanics;
        const saves = [
          { template: m.frame_template, style: m.anatomy, colors: m.color_identity ?? ["colorless"], fields: m },
          {
            template: planned.payload.frame_style.template,
            style: planned.payload.frame_style,
            colors: planned.payload.color_identity,
            fields: planned.payload,
          },
        ];
        for (const save of saves) {
          expect(
            frameGateError(save.template, frameGateColors(save.template, save.style, save.colors), verified, {
              cardType: save.fields.card_type,
              supertype: save.fields.supertype,
            }),
          ).toBeNull();
          expect(
            frameKindGateError(
              save.template,
              cardFieldsFace({
                card_type: save.fields.card_type,
                supertype: save.fields.supertype,
                subtypes: save.fields.subtypes,
                title: save.fields.title,
                rules_text: save.fields.rules_text,
                color_identity: save.colors,
              }),
            ),
          ).toBeNull();
          expect(dungeonTextError(save.fields.rules_text)).toBeNull();
          // …as the server stores it (print typography first).
          expect(dungeonTextError(printTypography(save.fields.rules_text ?? "", "rules"))).toBeNull();
        }
      }
      // Baldur's Gate Wilderness never lands; each official dungeon lands
      // in exactly the 8 subsets that tick its own stone.
      expect(landed).toBe(card.collector_number === "0" ? 0 : 8);
    },
  );
});

describe("the remix's skip for a dungeon whose printed stone PipGlyph doesn't know", () => {
  const future = scryfallCardSchema.parse({ ...structuredClone(find("tafr", "21")), name: "Halls of the Unknown" });

  it("says the printed stone is unknown and that Stone is only the one it would use", () => {
    const verified = tonesOf("u");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(future), verified);
    expect(patch.printed_dungeon_tone).toBeUndefined();
    const expected = "This dungeon's printed stone is unknown, and Stone, the one it would use, isn't published yet.";
    expect(remixDungeonStoneUnavailable(undefined)).toBe(expected);
    expect(remixFrameFor(patch, verified)).toEqual({ ok: false, error: expected });
    const planned = planCustomizedCard({
      patch,
      fallbackTitle: future.name,
      scryfallSet: future.set ?? null,
      choices: { ...DEFAULT_BULK_CHOICES, art: "ai" },
      verifiedKeys: verified,
      removeWatermark: true,
    });
    expect(planned.ok).toBe(false);
    if (planned.ok) return;
    expect(planned.message).toBe(expected);
  });

  it("a known stone keeps its plain wording", () => {
    expect(remixDungeonStoneUnavailable("slate")).toBe("The dungeon frame isn't published in Slate yet.");
    expect(remixDungeonStoneUnavailable("stone")).toBe("The dungeon frame isn't published in Stone yet.");
  });
});
