import { describe, expect, it, vi } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// TODO 4.86, decision Q5 — the independent check's finding 1: on the
// dungeon frame a ROW's colour key is a stone's TONE (c Stone, u Slate,
// g Moss, b Amethyst). The compare tool (buildFrameComparePayload), the
// sign-off's side-by-side (the same payload, or sampleFramePreview without a
// reference) and the creator's walkthrough (the seed's sample) must draw
// THAT tone's master — they drew stone on every row, and the owner would
// have ticked slate, moss and amethyst looking at stone.
// ---------------------------------------------------------------------------

const TOMB_ID = "70b284bd-7a8f-4b60-8238-f746bdc5b236";
const TOMB_ORACLE = [
  "Trapped Entry — Each player loses 1 life. (Leads to: Veils of Fear, Oubliette)",
  "Veils of Fear — Each player loses 2 life unless they discard a card. (Leads to: Sandfall Cell)",
  "Sandfall Cell — Each player loses 2 life unless they sacrifice a creature, artifact, or land of their choice. (Leads to: Cradle of the Death God)",
  "Oubliette — Discard a card and sacrifice a creature, an artifact, and a land. (Leads to: Cradle of the Death God)",
  "Cradle of the Death God — Create The Atropal, a legendary 4/4 black God Horror creature token with deathtouch.",
].join("\n");
const png = `https://cards.scryfall.io/png/front/7/0/${TOMB_ID}.png`;
const tomb = {
  id: TOMB_ID,
  name: "Tomb of Annihilation",
  layout: "token",
  set: "tafr",
  set_type: "token",
  collector_number: "22",
  rarity: "common",
  frame: "2015",
  border_color: "black",
  type_line: "Dungeon",
  oracle_text: TOMB_ORACLE,
  colors: [],
  color_identity: [],
  image_status: "highres_scan",
  image_uris: { png, normal: png, art_crop: png, large: png },
} as unknown as ScryfallCard;

vi.mock("@/lib/scryfall/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall/client")>();
  return { ...actual, getCardById: async (id: string) => (id === TOMB_ID ? tomb : null) };
});

import { buildFrameComparePayload } from "@/lib/scryfall/reference-preview";
import { sampleFramePreview, type FrameColorKey } from "@/lib/cards/frame-reference-registry";
import { sampleWalkthroughPatch } from "@/lib/creator/frame-walkthrough-seed";
import { withDungeonRowTone, dungeonRowTone } from "@/lib/cards/dungeon-row";
import { frameMasterKey } from "@/components/cards/frame-layer";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { dungeonProblems } from "@/lib/cards/dungeon";

const TONE_KEYS: FrameColorKey[] = ["c", "u", "g", "b"];
const DUNGEON = getFrameProfile("dungeon");
const masterOf = (preview: { colorIdentity?: readonly string[] | null; frameStyle?: object | null }) =>
  frameMasterKey(DUNGEON, (preview.colorIdentity ?? []) as never, { cardType: "dungeon" }, (preview.frameStyle ?? {}) as never);

describe("each dungeon row draws its own stone", () => {
  it("the compare payload: the reference printing on the row's tone", async () => {
    for (const key of TONE_KEYS) {
      const payload = await buildFrameComparePayload(TOMB_ID, "dungeon", "front", key);
      expect(masterOf(payload!.preview), key).toBe(key);
      expect(payload!.preview.colorIdentity, key).toEqual(["colorless"]);
    }
    // No row named (an older caller): the printing as it is — Tomb's moss
    // since its import follows the printing's stone (TODO 4.86 PR 3).
    expect(masterOf((await buildFrameComparePayload(TOMB_ID, "dungeon"))!.preview)).toBe("g");
  });

  it("the sample (a row with no reference, the side-by-side's fallback): a dungeon, its rooms a map with no problem, on the row's tone", () => {
    for (const key of TONE_KEYS) {
      const sample = sampleFramePreview("dungeon", key);
      expect(sample.cardType).toBe("dungeon");
      expect(sample.colorIdentity).toEqual(["colorless"]);
      expect(dungeonProblems(sample.rulesText ?? "")).toEqual([]);
      expect(masterOf(sample), key).toBe(key);
    }
  });

  it("the walkthrough's seed: the sample, colourless (the walk sets the tone on the form)", () => {
    const patch = sampleWalkthroughPatch("dungeon", "g", "dungeon");
    expect(patch).toMatchObject({ card_type: "dungeon", color_identity: ["colorless"], frame_template: "dungeon" });
    expect(dungeonRowTone("dungeon", "g")).toBe("moss");
  });

  it("leaves every other frame's row as it was", () => {
    const preview = { frameStyle: { template: "m15" }, colorIdentity: ["red"] };
    expect(withDungeonRowTone(preview, "m15", "u")).toBe(preview);
    expect(dungeonRowTone("m15", "u")).toBeNull();
    expect(dungeonRowTone("dungeon", "r")).toBeNull();
    // Stone stores no key, as a saved card does.
    expect(withDungeonRowTone({ frameStyle: { template: "dungeon", dungeonTone: "moss" }, colorIdentity: [] }, "dungeon", "c").frameStyle).toEqual({ template: "dungeon" });
  });
});
