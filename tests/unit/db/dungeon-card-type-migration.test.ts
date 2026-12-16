import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARD_TYPE_VALUES } from "@/types/card";
import { createCardSchema } from "@/lib/validation/card";

// ---------------------------------------------------------------------------
// TODO 4.86 — the dungeon card type. The DB CHECK (cards_card_type_valid,
// migration *_dungeon_card_type.sql — found by name so a renumber at rebase
// doesn't break this) and the app's list (CARD_TYPE_VALUES, which the zod
// enum reads) must name the same values, 'dungeon' among them; it is the
// LATEST migration to state the CHECK.
// ---------------------------------------------------------------------------

const dir = join(process.cwd(), "supabase/migrations");
const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const file = files.find((f) => /^\d{4}_dungeon_card_type\.sql$/.test(f));
const strip = (sql: string) =>
  sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

describe("the dungeon card type migration", () => {
  it("has its migration, the latest to state the card type CHECK", () => {
    expect(file).toBeDefined();
    const stating = files.filter((f) => /add constraint cards_card_type_valid/i.test(strip(readFileSync(join(dir, f), "utf8"))));
    expect(stating.at(-1)).toBe(file);
  });

  const sql = file ? readFileSync(join(dir, file), "utf8") : "";
  const body = strip(sql);

  it("the CHECK names exactly CARD_TYPE_VALUES, dungeon included", () => {
    const list = /card_type\s+in\s*\(([^)]*)\)/i.exec(body)?.[1] ?? "";
    const values = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(values).toContain("dungeon");
    expect([...values].sort()).toEqual([...CARD_TYPE_VALUES].sort());
  });

  it("replaces the constraint idempotently, in plain statements (no transaction, no lock), and touches nothing else", () => {
    expect(body).toMatch(/drop constraint if exists cards_card_type_valid/i);
    expect(body).toMatch(/add constraint cards_card_type_valid/i);
    expect(body.match(/^\s*(grant|revoke|create|update|insert|delete|lock|begin|commit)\b/gim)).toBeNull();
    expect(sql).toMatch(/Grants: none/);
  });

  it("the shared schema accepts a dungeon", () => {
    const parsed = createCardSchema.safeParse({
      title: "The Drowned Archive",
      game_system_id: "33333333-3333-4333-8333-333333333333",
      card_type: "dungeon",
      color_identity: ["colorless"],
      rules_text: "Flooded Stair — Scry 1. (Leads to: The Silent Index)\nThe Silent Index — Draw two cards.",
      frame_style: { template: "dungeon", dungeonTone: "moss" },
    });
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });

  it("the dev seed gives previews dungeons: their own card type on the dungeon frame, colourless, common, no cost or stats", () => {
    const seed = readFileSync(join(process.cwd(), "supabase/seeds/61_dungeons.sql"), "utf8");
    expect(seed).toMatch(/'dungeon', array\[\]::text\[\], 'common', c\.rules_text, null, null, null/);
    expect(seed).toMatch(/c\.title, c\.slug, null, array\['colorless'\], null,/);
    expect(seed.match(/"template":"dungeon"/g)).toHaveLength(3);
    expect(seed).toMatch(/"dungeonTone":"amethyst"/);
    expect(seed).toMatch(/"dungeonTone":"moss"/);
  });
});
