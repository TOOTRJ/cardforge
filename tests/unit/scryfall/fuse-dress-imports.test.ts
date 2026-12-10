import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/fuse-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse — every fuse printing (fixtures/fuse-printings.json, 46)
// once the split frame's fuse dress is verified, and every remix of one:
//   • the IMPORT (finalizeImportMatch, what /api/scryfall/named hands the
//     creator) lands on the dress where BOTH halves' colours are verified
//     there (judged part by part, the per-part colour on) — EXACT for a
//     2015-frame printing (the bar drawn), NEAREST for a Universes Beyond
//     one (their dress, the gap it keeps) and for a 2003-frame one (DGM: the
//     owner's decision, `fuse/older` — a gold // gold one on `fuse/m`); a
//     playtest card keeps main's landing (its own portrait frame); short of
//     that, main's landing — fuse-gap-main.test.ts holds that, on main's
//     four lists, byte for byte — and a second pass with another list lands
//     as a first pass would;
//   • every REMIX path — the AI deck remix (scryfallRemixMechanics), Bulk
//     Customize and Re-art (planCustomizedCard, which resolve their frame the
//     same way) — lands where its IMPORT lands since the dress's AI PR
//     (owner Q14 (a)): on the dress exactly where the import lands there,
//     Oracle's text in both halves (the Fuse line ending each: the bar
//     prints it once), its part colour on; everywhere else its outcome is
//     the outcome with the dress ticked in no colour, which
//     fuse-gap-main.test.ts pins to main. (Until that PR every remix landed
//     as main's whatever was verified: lib/cards/fuse-frame.ts
//     withoutFuseFrames, which now keeps only ONE-FACED designs off it.)
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];

/** Production's verified combos (supabase/seed.sql's frame_reviews block). */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const FUSE_TICKS = (colours: readonly string[]) => colours.map((k) => frameComboKey("fuse", k));
const PROD = productionKeys();
const ALL_BUT_FUSE = new Set(FRAME_TEMPLATE_VALUES.filter((t) => t !== "fuse").flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const ALL = new Set([...ALL_BUT_FUSE, ...FUSE_TICKS(KEYS)]);
/** The colours the references would tick: red, white and blue halves. */
const PROD_FUSE_WUR = new Set([...PROD, ...FUSE_TICKS(["w", "u", "r"])]);

const PRINTINGS = Object.fromEntries(
  Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, scryfallCardSchema.parse(raw) as ScryfallCard]),
);

const hasFuse = (card: ScryfallCard) => (card.keywords ?? []).some((k) => k.toLowerCase() === "fuse");
const isPlaytest = (card: ScryfallCard) => (card.promo_types ?? []).includes("playtest");
const isUb = (card: ScryfallCard) => card.security_stamp === "triangle";

type Finalized = ReturnType<typeof finalizeImportMatch> & {
  frame_template?: string;
  frame_match?: { status: string; template: string; landOn?: string; signature: string; onceVerified?: string; reason: string | null };
  printed_part_color?: boolean;
};
const landingOf = (f: Finalized) => f.frame_template ?? f.frame_match?.landOn ?? f.frame_match?.template ?? null;

/** JSON with its keys sorted: the same outcome however its object was built. */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v,
    ) ?? "null"
  );
}
const hash = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex").slice(0, 16);
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

/** Every remix path's outcome for one printing on one list. */
function remixesOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  return {
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}

describe("the fuse dress once verified — the import (TODO 4.7's fuse)", () => {
  it("covers the 46 printings: 19 on the 2015 frame (4 Universes Beyond), 5 playtest, 22 on the 2003 frame", () => {
    const cards = Object.values(PRINTINGS);
    expect(cards).toHaveLength(46);
    expect(cards.every(hasFuse)).toBe(true);
    expect(cards.filter((c) => c.frame === "2015" && !isPlaytest(c))).toHaveLength(19);
    expect(cards.filter((c) => c.frame === "2015" && !isPlaytest(c) && isUb(c))).toHaveLength(4);
    expect(cards.filter(isPlaytest)).toHaveLength(5);
    expect(cards.filter((c) => c.frame !== "2015")).toHaveLength(22);
  });

  it("everything ticked: the 2015 printings exact on the dress, the Universes Beyond and 2003 ones nearest there, the playtest cards on split", () => {
    const out: Record<string, string> = {};
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const f = finalizeImportMatch(mapScryfallToFormPatch(card), ALL) as Finalized;
      out[key] = `${landingOf(f)}|${f.frame_match?.status}|${f.frame_match?.signature}`;
      const expected = isPlaytest(card)
        ? `split|nearest|fuse/2015+playtest`
        : card.frame !== "2015"
          ? `fuse|nearest|fuse/older`
          : isUb(card)
            ? `fuse|nearest|fuse/2015+fuse`
            : `fuse|exact|fuse/2015+fuse`;
      expect(out[key], key).toBe(expected);
    }
    // The Universes Beyond four say which piece is still missing.
    const ub = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["who-131"]!), ALL) as Finalized;
    expect(ub.frame_match?.reason).toBe("this printing wears the Universes Beyond dress, which PipGlyph draws on its plain spell, artifact and land frames only");
    // A 2003-frame one keeps layout/older's words.
    const dgm = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["dgm-135"]!), ALL) as Finalized;
    expect(dgm.frame_match?.reason).toBe("PipGlyph's layout frames are M15-era");
  });

  it("the dress in the first part's colour, each half in its own colour where both are verified there", () => {
    // Wear // Tear (r | w), Turn // Burn (u | r): both halves ticked.
    for (const key of ["cmr-456", "dmc-174", "moc-343", "gk1-45", "tmc-35"]) {
      const f = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS[key]!), PROD_FUSE_WUR) as Finalized;
      expect(landingOf(f), key).toBe("fuse");
      expect(f.frame_match?.status, key).toBe("exact");
      expect(f.printed_part_color, key).not.toBe(false);
    }
    // Alive // Well (g | w): green isn't ticked — main's landing, split.
    const alive = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["pio-384"]!), PROD_FUSE_WUR) as Finalized;
    expect(landingOf(alive)).toBe("split");
    // Protect // Serve (w | u) lands. Profit // Loss (w | b) doesn't: black
    // isn't verified on the dress, so it would wear its whole colour there
    // (the look off) — gold, unticked — and keeps main's landing.
    const protect = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["pio-392"]!), PROD_FUSE_WUR) as Finalized;
    expect(landingOf(protect)).toBe("fuse");
    expect(protect.printed_part_color).not.toBe(false);
    const profit = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["pio-391"]!), PROD_FUSE_WUR) as Finalized;
    expect(landingOf(profit)).toBe("split");
    // …and the dress ticked in gold too changes nothing: the dress is judged
    // part by part (the #873 check, M1), never in a fuse card's whole colour.
    const gold = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["pio-391"]!), new Set([...PROD_FUSE_WUR, "fuse/m"])) as Finalized;
    expect(landingOf(gold)).toBe("split");
    expect(gold.frame_match?.reason).toBe("not yet verified in black");
  });

  // The #873 check, M1: the dress is judged PART BY PART — both halves'
  // colours verified on it, the look on — else the landing main gave the
  // printing, its match naming exactly the halves' colours still missing
  // (never the card's whole colour: ticking `fuse/m` lands no 2015 printing
  // there — every one is two colours, a half in each; the 2003 gold // gold
  // ones, whose halves ARE gold, are the next test's).
  it("short of both halves' colours: main's landing, the reason naming the missing ones — on the seed, seed + fuse/r, all but the dress, seed + fuse/m", () => {
    const LETTER: Record<string, string> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
    const partWord = (cost: string | null | undefined) => {
      const letters = [...new Set((cost ?? "").match(/[WUBRG]/g) ?? [])];
      return letters.length === 1 ? LETTER[letters[0]!]! : "multicolor";
    };
    const KEY: Record<string, string> = { white: "w", blue: "u", black: "b", red: "r", green: "g", multicolor: "m" };
    const lists: [string, ReadonlySet<string>, ReadonlySet<string>][] = [
      ["seed", PROD, PROD],
      ["seed + fuse/r", new Set([...PROD, ...FUSE_TICKS(["r"])]), PROD],
      ["all but the dress", ALL_BUT_FUSE, ALL_BUT_FUSE],
      ["seed + fuse/m", new Set([...PROD, ...FUSE_TICKS(["m"])]), PROD],
    ];
    let checked = 0;
    for (const [name, verified, unticked] of lists) {
      for (const [key, card] of Object.entries(PRINTINGS)) {
        if (card.frame !== "2015" || isPlaytest(card)) continue;
        const f = finalizeImportMatch(mapScryfallToFormPatch(card), verified) as Finalized;
        const main = finalizeImportMatch(mapScryfallToFormPatch(card), unticked) as Finalized;
        expect(landingOf(f), `${name} ${key}`).toBe(landingOf(main));
        expect(landingOf(f), `${name} ${key}`).not.toBe("fuse");
        const halves = (card.card_faces ?? []).map((face) => partWord(face.mana_cost));
        const missing = [...new Set(halves)].filter((word) => !verified.has(frameComboKey("fuse", KEY[word]!)));
        const said = `not yet verified in ${missing.join(" and ")}`;
        expect(f.frame_match?.reason, `${name} ${key}`).toBe(
          isUb(card) ? `${said}; this printing wears the Universes Beyond dress, which PipGlyph draws on its plain spell, artifact and land frames only` : said,
        );
        expect(f.frame_match?.reason ?? "", `${name} ${key}`).not.toMatch(/multicolor|fuse bar/);
        expect((f.frame_match as { unverified?: boolean }).unverified, `${name} ${key}`).toBe(true);
        expect((f.frame_match as { blockedBy?: string }).blockedBy, `${name} ${key}`).toBe(isUb(card) ? "4.25" : undefined);
        checked += 1;
      }
    }
    expect(checked).toBe(4 * 19);
  });

  // The #873 re-check, item 1: a 2003-frame printing whose two halves are
  // each GOLD (DGM's Beck // Call, Breaking // Entering, Catch // Release,
  // Flesh // Blood, Ready // Willing and their reprints) is judged part by
  // part like any other — each half's colour is `m` — so `fuse/m` alone puts
  // it on the dress, nearest (`fuse/older`: the owner's "DGM lands nearest
  // on the dress"). No 2015 printing is gold // gold.
  it("a 2003 gold // gold printing lands on the dress, nearest, once fuse/m is ticked — every other one keeps main's landing", () => {
    const isGoldHalf = (cost: string | null | undefined) => new Set((cost ?? "").match(/[WUBRG]/g) ?? []).size > 1;
    const goldGold = Object.entries(PRINTINGS)
      .filter(([, card]) => !isPlaytest(card) && (card.card_faces ?? []).length === 2 && (card.card_faces ?? []).every((face) => isGoldHalf(face.mana_cost)))
      .map(([key]) => key)
      .sort();
    expect(goldGold).toEqual(["dgm-123", "dgm-124", "dgm-125", "dgm-128", "dgm-132", "pdgm-124★", "plst-DGM-123", "plst-DGM-128", "prm-48586"].sort());
    for (const key of goldGold) expect(PRINTINGS[key]!.frame, key).toBe("2003");
    const prodM = new Set([...PROD, ...FUSE_TICKS(["m"])]);
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const main = finalizeImportMatch(mapScryfallToFormPatch(card), PROD) as Finalized;
      const f = finalizeImportMatch(mapScryfallToFormPatch(card), prodM) as Finalized;
      if (goldGold.includes(key)) {
        expect(landingOf(main), key).not.toBe("fuse");
        expect(landingOf(f), key).toBe("fuse");
        expect(f.frame_match?.status, key).toBe("nearest");
        expect(f.frame_match?.signature, key).toBe("fuse/older");
        expect(f.frame_match?.reason, key).toBe("PipGlyph's layout frames are M15-era");
        expect((f.frame_match as { unverified?: boolean }).unverified, key).toBeUndefined();
        expect(f.printed_part_color, key).not.toBe(false);
      } else {
        expect(landingOf(f), key).toBe(landingOf(main));
      }
    }
  });

  it("the import keeps Oracle's text: each half's Fuse line stays in the record", () => {
    const f = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS["cmr-456"]!), ALL) as Finalized & {
      rules_text?: string;
      back_face?: { rules_text?: string };
    };
    expect(f.rules_text).toBe("Destroy target artifact.\nFuse (You may cast one or both halves of this card from your hand.)");
    expect(f.back_face?.rules_text).toBe("Destroy target enchantment.\nFuse (You may cast one or both halves of this card from your hand.)");
  });
});

// The #873 re-check, item 2: finalizeImportMatch runs twice on one patch
// with different lists (Bulk Customize and Re-art finalize the import, then
// the remix finalizes it again), so a printing whose match names the dress
// keeps its STATIC match beside it (`printed_fuse_main`) on every pass —
// onto the dress or short of it — and a second pass restarts from it: never
// the first pass's part-colour verdict, its "not yet verified" or its
// rewritten match carried onto the dress.
describe("a second pass with another list lands as a first pass would (the fuse dress's printings)", () => {
  const NONE: ReadonlySet<string> = new Set();
  const PROD_RW = new Set([...PROD, ...FUSE_TICKS(["r", "w"])]);
  const LISTS: Record<string, ReadonlySet<string>> = {
    none: NONE,
    seed: PROD,
    "seed + fuse/r": new Set([...PROD, ...FUSE_TICKS(["r"])]),
    "seed + fuse/r + fuse/w": PROD_RW,
    "seed + fuse/m": new Set([...PROD, ...FUSE_TICKS(["m"])]),
    "seed + split": new Set([...PROD, ...KEYS.map((k) => frameComboKey("split", k))]),
    "all but the dress": ALL_BUT_FUSE,
    all: ALL,
  };
  const namesDress = (card: ScryfallCard) => (mapScryfallToFormPatch(card).frame_match as { onceVerified?: string } | undefined)?.onceVerified === "fuse";

  it("CMR #456 Wear // Tear: finalized with nothing ticked, then with both halves' colours — the dress, exact, the look on, the static match kept; and back", () => {
    const card = PRINTINGS["cmr-456"]!;
    const staticMatch = mapScryfallToFormPatch(card).frame_match;
    const once = finalizeImportMatch(mapScryfallToFormPatch(card), PROD_RW) as Finalized & { printed_fuse_main?: unknown };
    const twice = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), NONE), PROD_RW) as Finalized & { printed_fuse_main?: unknown };
    expect(landingOf(twice)).toBe("fuse");
    expect(twice.frame_match?.status).toBe("exact");
    expect((twice.frame_match as { unverified?: boolean }).unverified).toBeUndefined();
    expect(twice.printed_part_color).toBeUndefined();
    expect(twice.printed_fuse_main).toEqual(staticMatch);
    expect(canonical(twice)).toBe(canonical(once));
    // …and the reverse order: onto the dress, then nothing ticked.
    const back = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), PROD_RW), NONE);
    expect(canonical(back)).toBe(canonical(finalizeImportMatch(mapScryfallToFormPatch(card), NONE)));
  });

  it("every printing whose match names the dress, every ordered pair of lists", () => {
    const moved: string[] = [];
    let named = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      if (!namesDress(card)) continue;
      named += 1;
      for (const [b, second] of Object.entries(LISTS)) {
        const once = canonical(finalizeImportMatch(mapScryfallToFormPatch(card), second));
        for (const [a, first] of Object.entries(LISTS)) {
          const twice = canonical(finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), first), second));
          if (twice !== once) moved.push(`${key}: ${a} → ${b}`);
        }
      }
    }
    expect(moved).toEqual([]);
    // The 19 on the 2015 frame and DGM's 22 — never a playtest card.
    expect(named).toBe(41);
  });
});

describe("every remix of a fuse printing lands where its import lands (owner Q14 (a), the dress's AI PR)", () => {
  /** The frame each remix path saves on. */
  const templatesOf = (r: ReturnType<typeof remixesOf>) => ({
    remix: (r.remix as { ok: boolean; mechanics?: { frame_template?: string } }).mechanics?.frame_template ?? null,
    bulk: (r.bulk as { payload?: { frame_style?: { template?: string } } }).payload?.frame_style?.template ?? null,
    reart: (r.reart as { payload?: { frame_style?: { template?: string } } }).payload?.frame_style?.template ?? null,
  });

  it("the deck remix, Bulk Customize and Re-art: on the dress where the import lands there — Oracle's Fuse lines, the look on; elsewhere as with the dress unticked", () => {
    const strayed: string[] = [];
    const moved: string[] = [];
    let onDress = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [ticked, unticked] of [
        [ALL, ALL_BUT_FUSE],
        [PROD_FUSE_WUR, PROD],
      ] as const) {
        const landing = landingOf(finalizeImportMatch(mapScryfallToFormPatch(card), ticked) as Finalized);
        const a = remixesOf(card, ticked);
        const b = remixesOf(card, unticked);
        const templates = templatesOf(a);
        if (landing === "fuse") {
          onDress += 1;
          // (A path that makes nothing — Bulk Customize's "nothing changed"
          // on a set PipGlyph has no symbol for — refuses as it did.)
          for (const path of ["remix", "bulk", "reart"] as const) {
            const made = (a[path] as { ok: boolean }).ok;
            if (made ? templates[path] !== "fuse" : hash(a[path]) !== hash(b[path])) strayed.push(`${key} ${path} ${templates[path]}`);
          }
          const m = (a.remix as { mechanics: { rules_text?: string; back_face?: { rules_text?: string }; anatomy?: { partColor?: boolean } } }).mechanics;
          if (!m.rules_text?.endsWith(FUSE_LINE_TEXT) || !m.back_face?.rules_text?.endsWith(FUSE_LINE_TEXT)) strayed.push(`${key} text`);
          if (m.anatomy?.partColor === false) strayed.push(`${key} look off`);
        } else {
          for (const path of ["remix", "bulk", "reart"] as const) if (hash(a[path]) !== hash(b[path])) moved.push(`${key} ${path}`);
        }
      }
    }
    expect(strayed).toEqual([]);
    expect(moved).toEqual([]);
    // Not vacuous: 41 printings name the dress, every one but a playtest
    // card lands there with everything ticked.
    expect(onDress).toBeGreaterThan(40);
  });

  // The #873 check, L2: a patch the import finalized ONTO the dress, handed
  // straight to the remix's own resolution (scryfallRemixMechanics — Bulk
  // Customize's and Re-art's), remixes as the mapped patch does (the deck
  // remix's): finalized again from its static match, the per-part colour
  // judged where it lands, never carried.
  it("scryfallRemixMechanics on a patch finalized onto the dress — or short of it — remixes as the mapped patch", () => {
    const moved: string[] = [];
    let restarted = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const first of [ALL, PROD_FUSE_WUR, PROD, new Set<string>()]) {
        for (const ticked of [ALL, PROD_FUSE_WUR, PROD]) {
          const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), first) as { printed_fuse_main?: unknown };
          // (Only a patch whose match names the dress carries its static
          // match to restart from — every other printing is remixed on the
          // list its import was finalized on, as any card is.)
          if (!finalized.printed_fuse_main) continue;
          restarted += 1;
          const a = scryfallRemixMechanics(finalized as never, card.name, ticked);
          const b = scryfallRemixMechanics(finalizeImportMatch(mapScryfallToFormPatch(card), ticked) as never, card.name, ticked);
          if (hash(a) !== hash(b)) moved.push(key);
        }
      }
    }
    expect(moved).toEqual([]);
    expect(restarted).toBe(41 * 4 * 3);
  });

  // The #899 check, F5: the KEYWORD names the dress, the text gives the bar
  // its words — a printing whose text holds no Fuse line would print an
  // empty bar (and the deck remix's guard could never pass), so every remix
  // path lands it on split, as an own card with no Fuse line does.
  it("a fuse printing whose text holds no Fuse line: every remix path on split, never an empty bar", () => {
    const raw = structuredClone((fixture as { printings: Record<string, { card_faces: { oracle_text: string }[] }> }).printings["cmr-456"]!);
    for (const face of raw.card_faces) face.oracle_text = face.oracle_text.split("\n").filter((line) => !line.startsWith("Fuse")).join("\n");
    const bare = scryfallCardSchema.parse(raw) as ScryfallCard;
    const r = remixesOf(bare, ALL);
    expect(templatesOf(r)).toEqual({ remix: "split", bulk: "split", reart: "split" });
    const m = (r.remix as { mechanics: { rules_text?: string; back_face?: { rules_text?: string } } }).mechanics;
    expect(m.rules_text).toBe("Destroy target artifact.");
    expect(m.back_face?.rules_text).toBe("Destroy target enchantment.");
    // (The printing as Scryfall has it, Fuse lines and all: the dress.)
    expect(templatesOf(remixesOf(PRINTINGS["cmr-456"]!, ALL))).toEqual({ remix: "fuse", bulk: "fuse", reart: "fuse" });
  });

  it("CMR #456 Wear // Tear with the dress in red and white: every remix path on the dress, each half in its own colour", () => {
    const PROD_RW = new Set([...PROD, ...FUSE_TICKS(["r", "w"])]);
    const r = remixesOf(PRINTINGS["cmr-456"]!, PROD_RW);
    expect(templatesOf(r)).toEqual({ remix: "fuse", bulk: "fuse", reart: "fuse" });
    const m = (r.remix as { mechanics: Record<string, unknown> }).mechanics as { anatomy: Record<string, unknown>; back_face: { color_identity?: string[] } };
    expect(m.anatomy.firstPartColor).toEqual(["red"]);
    expect(m.back_face.color_identity).toEqual(["white"]);
    // …and short of white, main's split frame.
    const short = remixesOf(PRINTINGS["cmr-456"]!, new Set([...PROD, ...FUSE_TICKS(["r"])]));
    expect(templatesOf(short).remix).not.toBe("fuse");
  });
});
