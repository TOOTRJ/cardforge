import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5 — Customize on a line of the deck's dungeons (fix round 1:
// SF2 / DB F9; fix round 2: no Scryfall, the verified list alone).
//
// Since the importer maps dungeons (PR 3, #921) EVERY dungeon printing
// imports as a dungeon, published stone or not — round 1's rule ("the
// printing imports as a dungeon", read through Scryfall on every owner
// render) offered Customize with no stone published, and the creator then
// kept its frame and the save was refused. The rule now: a line of the
// dungeons with a printing and no card offers Customize once the dungeon
// frame is published in ANY stone (the creator's kind change moves an
// import whose own stone isn't published onto one that is — its own test:
// tests/unit/components/creator-dungeon-import.test.tsx "a stone that isn't
// published"), and the deck page reads nothing but the verified list.
// ---------------------------------------------------------------------------

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ isAdminConfigured: () => false, createAdminClient: vi.fn() }));
vi.mock("@/lib/scryfall/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scryfall/client")>()),
  getScryfallSet: async () => null,
}));

import { importPatchOf } from "@/lib/tools/bulk-customize/server";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { DUNGEON_TONE_KEY, DUNGEON_TONE_VALUES, dungeonToneForKey } from "@/lib/cards/dungeon";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import type { FrameColorKey } from "@/lib/creator/card-kinds";
import {
  DUNGEON_CUSTOMIZE_UNPUBLISHED,
  asksAboutDungeonCustomize,
  dungeonCustomizeRefusal,
  dungeonFramePublished,
  importLandsAsDungeon,
  markDungeonCustomize,
} from "@/lib/decks/dungeon-customize";
import { entryCustomizable } from "@/lib/decks/return-to";
import lostMine from "./fixtures/lost-mine-of-phandelver.scryfall.json";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const toneKeys = (...keys: string[]) => new Set(keys.map((key) => frameComboKey("dungeon", key)));
/** Every subset of the four stones' keys. */
const STONE_SUBSETS: string[][] = Array.from({ length: 16 }, (_, mask) =>
  DUNGEON_TONE_VALUES.filter((_, i) => mask & (1 << i)).map((tone) => DUNGEON_TONE_KEY[tone]),
);

describe("after #921 every dungeon printing imports as a dungeon — published or not", () => {
  it("Lost Mine of Phandelver, nothing verified: a dungeon all the same (round 1's rule would have offered it)", async () => {
    const patch = await importPatchOf(scryfallCardSchema.parse(lostMine), new Set());
    expect(patch.card_type).toBe("dungeon");
    expect(importLandsAsDungeon(patch)).toBe(true);
    // …so the import alone can't say whether the creator can save it: the
    // verified list does, and with no stone published Bulk Customize skips
    // the line in words before anything is priced.
    expect(dungeonCustomizeRefusal("dungeon", patch, new Set())).toBe(DUNGEON_CUSTOMIZE_UNPUBLISHED);
    expect(dungeonCustomizeRefusal("dungeon", patch, toneKeys("c"))).toBeNull();
  });
});

describe("the rule is the creator's: the dungeon frame published in ANY stone", () => {
  it("published ⇔ the creator's kind change lands a dungeon import on the dungeon frame in a stone — from every printing's stone, for every set of ticks", () => {
    for (const keys of STONE_SUBSETS) {
      const verified = toneKeys(...keys);
      for (const printed of DUNGEON_TONE_VALUES) {
        // card-creator-form.tsx resolveKindPatchFrame: a dungeon is judged in
        // its stone's key, the frame kept, the stone moved where it must.
        const landing = resolvePublishedFrame({
          kind: "dungeon",
          candidates: ["dungeon"],
          colorKey: DUNGEON_TONE_KEY[printed] as FrameColorKey,
          verifiedKeys: verified,
          prefer: "frame",
        });
        expect(landing.status !== "unavailable").toBe(dungeonFramePublished(verified));
        if (landing.status !== "unavailable") {
          expect(landing.template).toBe("dungeon");
          expect(dungeonToneForKey(landing.colorKey)).not.toBeNull();
        }
      }
    }
  });

  it("a stone's key only: another frame's ticks, or a key no stone uses, publish nothing", () => {
    expect(dungeonFramePublished(new Set())).toBe(false);
    expect(dungeonFramePublished(new Set(["m15/c", "m15/u", "emblem/c"]))).toBe(false);
    expect(dungeonFramePublished(toneKeys("w", "r", "m"))).toBe(false);
    for (const tone of DUNGEON_TONE_VALUES) expect(dungeonFramePublished(toneKeys(DUNGEON_TONE_KEY[tone]))).toBe(true);
  });
});

describe("the owner's deck page marks the lines Customize may start from", () => {
  const line = (over: Record<string, unknown> = {}) => ({
    entry: { id: "e-1", board: "dungeon", scryfall_id: lostMine.id, card_id: null as string | null, ...over },
    card: null,
  });

  it("no stone published: nothing marked — the line offers no Customize", () => {
    const items = [line()];
    expect(markDungeonCustomize(items, new Set())).toEqual(items);
    expect(markDungeonCustomize(items, new Set(["m15/c"]))).toEqual(items);
    expect(entryCustomizable(markDungeonCustomize(items, new Set())[0]!)).toBe(false);
  });

  it("a stone published (any — the printing's own or another): marked, and Customize offered", () => {
    for (const key of ["c", "u", "g", "b"]) {
      const [marked] = markDungeonCustomize([line()], toneKeys(key));
      expect(marked).toMatchObject({ dungeonCustomize: true });
      expect(entryCustomizable(marked!)).toBe(true);
    }
  });

  it("only a line of the dungeons with a printing and no card asks — and only it is marked", () => {
    const others = [line({ board: "main" }), line({ card_id: "c-1" }), line({ scryfall_id: null }), { ...line(), card: { id: "c-2", slug: "vault" } }];
    expect(others.some(asksAboutDungeonCustomize)).toBe(false);
    expect(asksAboutDungeonCustomize(line())).toBe(true);
    expect(markDungeonCustomize([...others, line()], toneKeys("c"))).toEqual([...others, { ...line(), dungeonCustomize: true }]);
  });

  it("fails closed: a verified list that couldn't be read (null) marks nothing", () => {
    expect(markDungeonCustomize([line()], null)).toEqual([line()]);
  });

  it("the deck page reads the verified list — never Scryfall — and only for a deck with such a line", () => {
    const page = read("app/(marketing)/deck/[slug]/page.tsx");
    expect(page).not.toMatch(/dungeon-customize-server/);
    expect(page).toMatch(/isOwner && shownItems\.some\(asksAboutDungeonCustomize\)\s*\?\s*markDungeonCustomize\(shownItems, await readVerifiedFrameKeys\(\)/);
    expect(page).toMatch(/read\.unavailable \? null : new Set\(read\.keys\)/);
    // The rule itself asks no one: no Scryfall, no database, no cache.
    const rule = read("lib/decks/dungeon-customize.ts");
    expect(rule).not.toMatch(/from "@\/lib\/scryfall|from "@\/lib\/supabase|from "next\/cache|server-only/);
    expect(() => read("lib/decks/dungeon-customize-server.ts")).toThrow();
  });
});
