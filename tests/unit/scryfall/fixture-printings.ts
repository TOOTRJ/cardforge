import fs from "node:fs";
import path from "node:path";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// Every Scryfall printing the unit fixtures hold, wherever it sits in its
// file — for the tests that hold a registry change to "nothing else moves"
// (fuse-gap-main.test.ts). A card is any object Scryfall's schema reads that
// carries a set, a collector number and a layout; its key is its file and
// its path in the file, so the same printing in two files is two entries
// (a fixture may hold a hand-edited variant under a real id).
// ---------------------------------------------------------------------------

const DIRS = ["tests/unit/scryfall/fixtures", "tests/unit/cards/fixtures", "tests/unit/creator/fixtures"];

function looksLikeCard(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return typeof v.set === "string" && typeof v.collector_number === "string" && typeof v.layout === "string" && typeof v.name === "string";
}

function walk(value: unknown, at: string, out: Map<string, ScryfallCard>, file: string): void {
  if (looksLikeCard(value)) {
    const parsed = scryfallCardSchema.safeParse(value);
    if (parsed.success) out.set(`${file}#${at}`, parsed.data as ScryfallCard);
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${at}[${i}]`, out, file));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, at ? `${at}.${k}` : k, out, file);
}

/** Every fixture printing, keyed "<file>#<path>", in a stable order. */
export function allFixturePrintings(root = process.cwd()): Map<string, ScryfallCard> {
  const out = new Map<string, ScryfallCard>();
  for (const dir of DIRS) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const name of fs.readdirSync(abs).sort()) {
      if (!name.endsWith(".json")) continue;
      // A recorded-outcome file holds no printing (and is large).
      if (/(main-outcomes|main-landings)\.json$/.test(name)) continue;
      walk(JSON.parse(fs.readFileSync(path.join(abs, name), "utf8")), "", out, `${dir}/${name}`);
    }
  }
  return out;
}
