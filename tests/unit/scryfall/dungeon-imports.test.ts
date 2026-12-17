import { describe, expect, it } from "vitest";
import dungeonData from "./fixtures/dungeon-printings.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import {
  droppedFaceNotice,
  dungeonRoomsOfOracle,
  dungeonToneOfPrinting,
  frameMatchFromScryfall,
  importTakesArt,
  kindFromScryfall,
  mapScryfallToFormPatch,
  verifiedFrameMatchFromScryfall,
} from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch, importFrameColorKey } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { importedAnatomy, importedFormAnatomy, normalizeAnatomy } from "@/lib/cards/anatomy";
import { DUNGEON, dungeonMap, dungeonTextError, type DungeonTone } from "@/lib/cards/dungeon";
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
// imports its dungeon face alone, its entry line left for PR 4; Baldur's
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
    const base = name === "Undercity" ? "nearest" : "exact";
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
    // Its own tone ticked: exact (Undercity stays nearest — its entry line).
    const own = new Set([frameComboKey("dungeon", TONE_KEY[tone])]);
    expect(finalizeImportMatch(patch, own).frame_match!.status).toBe(base);
    expect(verifiedFrameMatchFromScryfall(card, own).status).toBe(base);
  });

  it("logs a frame request while its tone isn't verified — 'not yet verified', never 'missing'", () => {
    const row = frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set() });
    expect(row).not.toBeNull();
    expect(row!.template).toBe("dungeon");
    if (name !== "Undercity") {
      expect(row!.cause).toBe("unverified");
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: ALL_TONES })).toBeNull();
    }
  });

  it("the import dialog lands it without a chooser once its tone is verified (Undercity: the dungeon, preselected)", () => {
    const finalized = finalizeImportMatch(patch, ALL_TONES);
    const plan = importFramePlan(finalized, ALL_TONES, "m15");
    if (name === "Undercity") {
      expect(plan.mode).toBe("choose");
      if (plan.mode !== "choose") return;
      expect(plan.preselected).toEqual({ template: "dungeon" });
    } else {
      expect(plan.mode).toBe("none");
    }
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

  it("stores its rooms without the entry line — Oracle's other words untouched — and the registry says why", () => {
    const card = find("tclb", "20");
    const oracle = card.card_faces![0]!.oracle_text!;
    const [entry, ...roomLines] = oracle.split("\n");
    expect(entry).toBe("You can't enter this dungeon unless you \"venture into Undercity.\"");
    // Oracle whole is no map the card draws (the entry line reads as a room
    // with no way in or out); its rooms are.
    expect(dungeonTextError(oracle)).not.toBeNull();
    expect(dungeonRoomsOfOracle(oracle)).toEqual({ rooms: roomLines.join("\n"), entryLine: entry });
    expect(mapScryfallToFormPatch(card).rules_text).toBe(roomLines.join("\n"));
    const match = frameMatchFromScryfall(card);
    expect(match.signature).toBe("dungeon/entry-line");
    expect(match.reason).toBe("PipGlyph doesn't draw a dungeon's entry line yet — its rooms import without it");
    expect(match.blockedBy).toBe("4.86");
  });

  it("an Oracle text with no entry line is kept whole", () => {
    const tomb = find("tafr", "22").oracle_text!;
    expect(dungeonRoomsOfOracle(tomb)).toEqual({ rooms: tomb, entryLine: null });
    expect(dungeonRoomsOfOracle(undefined)).toEqual({ rooms: undefined, entryLine: null });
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
