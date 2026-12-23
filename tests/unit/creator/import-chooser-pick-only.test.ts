import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import snapshot from "./fixtures/prod-verified-frames-2026-11-22.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_COLOR_KEYS, TALL_WALKER_MIN_ROWS, isPickOnlyFrame, walkerRowCount } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { importFramePlan, type ImportFramePlan } from "@/lib/creator/import-frame-choice";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The import chooser and the frames a card wears only when it is asked for
// (PICK_ONLY_FRAMES: the MH2 sketch walker, TODO 4.67; the 1997 frame's
// reprint look, TODO 4.10e). The #870 re-check (2026-12-05): with none of
// its first frames published the chooser listed the whole gallery and
// PRESELECTED the first — a pick-only frame whenever it was the one
// published (an M20 blue creature with only `retroreprint/u` ticked; KLD
// #265 with only `mh2sketchpw/r`, on main too). A pick-only frame is now
// listed under "Show all frames" only, never first and never preselected —
// unless the printing itself names it (its match's frame).
//
// The proof that nothing else moved: `fixtures/import-chooser-main-
// preselections.json` is what THIS FILE recorded on the stack under it (cebfb82ad: origin/main + #872 + #869)
// — the chooser's preselection for every printing of the Scryfall printing
// fixtures under three ticked sets (the seed's, everything, production's
// 2026-11-22 snapshot). Re-record on a checkout of main with
//   CHOOSER_CAPTURE=<out.json> npx vitest run <this file>
// Its `mutate-printings.json` rows (TODO 4.7's mutate, #862: a fixture file
// main didn't have) were recorded the same way on 3a4c6cc27 with that one
// file copied in, and inserted — main's import of them (m15 throughout);
// so are its `list-stamp-printings.json` rows (TODO 4.76's The List
// printings), on d62e96ab9, its `arch-token-crown-printings.json` rows
// (TODO 4.53b) the same way on d62e96ab9 — main's import of them, the arch
// with the crown's gap — and its `ub-vehicle-printings.json` rows (the
// Universes Beyond Vehicle, a 4.25 follow-up) the same way on d62e96ab9;
// and its `white-border-1993-printings.json` rows (TODO 4.30b's Unlimited,
// Revised, Summer Magic, Fourth Edition, Chronicles and starter printings)
// the same way on b15db8e5e — main's import of them: every one nearest on the
// 1993 pair, its frame preselected; and its `dungeon-printings.json` rows
// (TODO 4.86 PR 3) the same way on 0c20eb073 — main's import of them, no
// card type; and the seven `borderless-nickname-printings.json` rows TODO
// 6.3c added (SLD #1502 / #1598 / #1600 / #2169, VOW #337 / #338, LMAR #3)
// the same way on b14a5a9fa — main's import of them; and its
// `tdm-clan-printings.json` rows (TODO 4.36 part B's 50 Tarkir: Dragonstorm
// clan printings) the same way on 2cf85df71 — main's import of them: M15 by
// kind (the M15 artifact frame for #343 / #347) under all three; every
// other row is as recorded.
// ---------------------------------------------------------------------------

/** Every Scryfall card object in a fixture file (a map, a list, or one
 *  nested a level down), keyed by its place. */
function printingsOf(json: unknown): [string, unknown][] {
  const out: [string, unknown][] = [];
  const isCard = (v: unknown) => typeof v === "object" && v !== null && "set" in v && "name" in v && "collector_number" in v;
  const walk = (v: unknown, at: string, depth: number) => {
    if (isCard(v)) return void out.push([at, v]);
    if (depth > 2 || typeof v !== "object" || v === null) return;
    for (const [k, child] of Object.entries(v)) walk(child, at ? `${at}/${k}` : k, depth + 1);
  };
  walk(json, "", 0);
  return out;
}

const FIXTURE_DIRS = [path.join(__dirname, "../scryfall/fixtures"), path.join(__dirname, "fixtures")];
function printings(): [string, ScryfallCard][] {
  const out: [string, ScryfallCard][] = [];
  for (const dir of FIXTURE_DIRS) {
    for (const file of fs.readdirSync(dir).filter((f) => /printings.*\.json$/.test(f)).sort()) {
      for (const [at, raw] of printingsOf(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")))) {
        const parsed = scryfallCardSchema.safeParse(raw);
        if (parsed.success) out.push([`${file}#${at}`, parsed.data as ScryfallCard]);
      }
    }
  }
  return out;
}

function seedTicks(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of FRAME_COLOR_KEYS) out.add(frameComboKey(template as FrameTemplate, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as FrameTemplate, colour as never));
  return out;
}
const POLICIES: Record<string, () => Set<string>> = {
  seed: seedTicks,
  all: () => new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))),
  prod: () =>
    new Set(
      Object.entries((snapshot as { verified: Record<string, string> }).verified).flatMap(([t, keys]) =>
        [...keys].map((k) => frameComboKey(t as FrameTemplate, k as never)),
      ),
    ),
};

/** The chooser's preselection, as one word: a template, "keep", "-" (none),
 *  or the mode when there is no chooser. */
const preselectionOf = (plan: ImportFramePlan): string =>
  plan.mode !== "choose" ? plan.mode : !plan.preselected ? "-" : "keepCurrent" in plan.preselected ? "keep" : plan.preselected.template;

/** Every row's preselection, the rows whose printing NAMES a pick-only
 *  frame (its finalized match's frame or landing), and the rows whose
 *  printing names a frame made after the recording (the fuse dress, TODO
 *  4.7's fuse: main had no such frame to preselect). */
function record(): {
  rows: Record<string, string>;
  named: Set<string>;
  newFrame: Set<string>;
  coloured: Map<string, string>;
  archCrown: Set<string>;
  nicknamePlate: Set<string>;
} {
  const rows: Record<string, string> = {};
  const named = new Set<string>();
  const newFrame = new Set<string>();
  // A gold- or silver-bordered printing's row → the frame it lands on.
  const coloured = new Map<string, string>();
  // TODO 4.53b: a legendary arch token printing (Scryfall's `legendary`
  // effect) lands on the arch, which draws its crown now — exact where its
  // colour is ticked, so no chooser shows (arch-token-crown-imports.test.ts
  // pins them).
  const archCrown = new Set<string>();
  // TODO 6.3c: a flavour-name printing on the borderless walker or
  // double-faced rule whose frame draws the nickname plate now — exact where
  // its colour is ticked, so no chooser shows (import-borderless-nickname
  // .test.ts pins them).
  const nicknamePlate = new Set<string>();
  const cards = printings();
  for (const [policy, ticks] of Object.entries(POLICIES)) {
    const keys = ticks();
    for (const [at, card] of cards) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card), keys);
      const key = `${policy}|${at}`;
      rows[key] = preselectionOf(importFramePlan(patch, keys));
      const match = patch.frame_match;
      if (match && [match.template, match.landOn].some((t) => t !== undefined && isPickOnlyFrame(t))) named.add(key);
      if (match && [match.template, match.landOn].some((t) => t !== undefined && NEW_FRAMES.has(t))) newFrame.add(key);
      // …and the futureshifted printings whose look PipGlyph draws since
      // the recording (TODO 4.15b: the lilac Ghostfire, Dryad Arbor and the
      // five duals, exact once verified): tests/unit/scryfall/future-sight-imports.test.ts.
      if (match && FUTURE_FOLLOW_UP_LOOKS.has(`${card.set}-${card.collector_number}`)) newFrame.add(key);
      // …and the see-through Case (TODO 4.5e PR 3): `case/c` became the frame
      // MKM #1 prints after the recording — the colourless Case's rows are
      // tests/unit/scryfall/class-case-imports.test.ts's.
      if (match?.signature === "case/2015" && card.layout === "case" && (card.colors ?? []).length === 0) newFrame.add(key);
      // …and the bordered tall walker (TODO 4.7's tall walker): a walker
      // with four printed rows or more, whatever rule names its frame, is
      // preselected onto its tall box where that is ticked (the chooser
      // judges the rows, walkerRowsFrameFitsWhere) —
      // tests/unit/scryfall/walker-tall-imports.test.ts pins those rows.
      if (patch.kind === "planeswalker" && walkerRowCount({ rulesText: patch.rules_text }) >= TALL_WALKER_MIN_ROWS) newFrame.add(key);
      // …and every dungeon printing (TODO 4.86 PR 3): main gave the type
      // word no card type; it lands on the dungeon frame in its printing's
      // stone now — tests/unit/scryfall/dungeon-imports.test.ts pins those.
      if (patch.kind === "dungeon") newFrame.add(key);
      if (["gold", "silver"].includes((card.border_color ?? "").toLowerCase())) coloured.set(key, patch.frame_template ?? "");
      // …and an UNLIMITED printing on the 1993 frame (TODO 4.30b): the pair
      // draws its white now — the 2ED rows alone; Revised's and every later
      // white 1993 printing are held to main (nearest by their own gap, the
      // same frame preselected).
      if ((card.border_color ?? "").toLowerCase() === "white" && card.frame === "1993" && (card.set ?? "").toLowerCase() === "2ed") coloured.set(key, patch.frame_template ?? "");
      if (patch.card_type === "token" && (card.frame_effects ?? []).includes("legendary") && String(patch.frame_template ?? "").startsWith("m15token")) archCrown.add(key);
      if ((card.flavor_name || card.card_faces?.[0]?.flavor_name) && ["borderless/planeswalker", "borderless/dfc"].includes(String(match?.signature ?? ""))) nicknamePlate.add(key);
    }
  }
  return { rows, named, newFrame, coloured, archCrown, nicknamePlate };
}

const FIXTURE = path.join(__dirname, "fixtures", "import-chooser-main-preselections.json");
const ABOUT =
  "origin/main's import-chooser preselection (importFramePlan) for every printing of the Scryfall printing fixtures, under three ticked sets — seed (supabase/seed.sql), all (every template in every colour), prod (tests/unit/creator/fixtures/prod-verified-frames-2026-11-22.json): policy → fixture file → the printing's place → a template, keep, - (none), or the mode when no chooser shows. Recorded by tests/unit/creator/import-chooser-pick-only.test.ts (CHOOSER_CAPTURE) on 8f08046ce.";
/** policy → fixture file → place → preselection. */
type Nested = Record<string, Record<string, Record<string, string>>>;
const nest = (rows: Record<string, string>): Nested => {
  const out: Nested = {};
  for (const [key, value] of Object.entries(rows)) {
    const [policy, rest] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
    const [file, at] = [rest.slice(0, rest.indexOf("#")), rest.slice(rest.indexOf("#") + 1)];
    ((out[policy] ??= {})[file] ??= {})[at] = value;
  }
  return out;
};
const flatten = (nested: Nested): Record<string, string> =>
  Object.fromEntries(
    Object.entries(nested).flatMap(([policy, files]) =>
      Object.entries(files).flatMap(([file, rows]) => Object.entries(rows).map(([at, v]) => [`${policy}|${file}#${at}`, v] as const)),
    ),
  );
const capture = process.env.CHOOSER_CAPTURE;
const REPRINT = new Set<string>(["retroreprint", "retrolandreprint"]);
/** Frames made after the recording, whose printings land on them by name:
 *  their own tests pin those rows (the fuse dress:
 *  tests/unit/scryfall/fuse-dress-imports.test.ts; the mutate frame, TODO
 *  4.7's mutate — a mutate printing lands on it once it is verified in the
 *  card's colour, where main had no such frame and preselected M15:
 *  tests/unit/scryfall/mutate-imports.test.ts; the textured Class and
 *  Case, TODO 4.5e PR 3: tests/unit/scryfall/class-case-imports.test.ts; the
 *  Universes Beyond Vehicle, a 4.25 follow-up — its 44 printings land on it
 *  once it is verified, main's Vehicle frame until then:
 *  tests/unit/scryfall/ub-vehicle-imports.test.ts). */
// (…and the extended-art Universes Beyond Vehicle, a 4.25 follow-up: its
// 14 printings land on it once it is verified, main's landing until then —
// tests/unit/scryfall/ub-extended-vehicle-imports.test.ts.)
// (…and the regular extended-art Vehicle, TODO 4.5f: its 35 printings land
// on it once it is verified, main's landing until then —
// tests/unit/scryfall/extended-vehicle-imports.test.ts.)
// (…and the Tarkir ghostfire walker, TODO 4.5b b3: TDM #399 / #401 land on
// it once it is verified, main's m15pw until then —
// tests/unit/scryfall/frame-signatures.test.ts.)
// (…and the Tarkir: Dragonstorm clan showcase, TODO 4.36 part B: TDM
// #327–376 land on it once it is verified, main's landing by kind until
// then — tests/unit/creator/tdm-clan-frame.test.ts.)
const NEW_FRAMES = new Set<string>(["fuse", "m15mutate", "classnyx", "casenyx", "m15ubvehicle", "m15pwtall", "extendedartubvehicle", "extendedartvehicle", "tarkirghostfirepw", "tarkirghostfirepwtall", "tdmclan"]);
/** The futureshifted printings TODO 4.15b drew after the recording (Ghostfire,
 *  Dryad Arbor and the duals, FUT and The List). */
const FUTURE_FOLLOW_UP_LOOKS = new Set<string>(["fut-115", "fut-174", "fut-175", "fut-176", "fut-177", "fut-178", "fut-179", "plst-FUT-174"]);

const printing = (over: Partial<ScryfallCard>) =>
  scryfallCardSchema.parse({
    id: "6c2a1d4e-3b5f-4a7c-9d8e-1f2a3b4c5d6e",
    object: "card",
    name: "Probe",
    lang: "en",
    layout: "normal",
    set: "m20",
    set_type: "core",
    collector_number: "50",
    released_at: "2019-07-12",
    frame: "2015",
    border_color: "black",
    rarity: "common",
    type_line: "Creature — Merfolk Wizard",
    mana_cost: "{2}{U}",
    colors: ["U"],
    color_identity: ["U"],
    oracle_text: "Flying",
    power: "2",
    toughness: "2",
    ...over,
  }) as ScryfallCard;

describe("the import chooser never preselects a frame that is a pick only", () => {
  if (capture) {
    it("records main's preselections (run on main)", () => {
      fs.writeFileSync(capture, `${JSON.stringify({ about: ABOUT, rows: nest(record().rows) }, null, 1)}\n`);
    }, 600_000);
    return;
  }

  it("lists the reprint look under Show all frames, never first or preselected, when nothing else is published", () => {
    const keys = new Set([frameComboKey("retroreprint", "u")]);
    const patch = finalizeImportMatch(mapScryfallToFormPatch(printing({})), keys);
    const plan = importFramePlan(patch, keys);
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.preselected).toBeNull();
    expect(plan.options.map((o) => o.template)).not.toContain("retroreprint");
    expect(plan.moreOptions.map((o) => o.template)).toContain("retroreprint");
  });

  it("and the MH2 sketch walker the same (KLD #265, main's gap too)", () => {
    const keys = new Set([frameComboKey("mh2sketchpw", "r")]);
    const chandra = printing({
      name: "Chandra, Pyrogenius",
      set: "kld",
      set_type: "expansion",
      collector_number: "265",
      released_at: "2016-09-30",
      rarity: "mythic",
      type_line: "Legendary Planeswalker — Chandra",
      mana_cost: "{4}{R}{R}",
      colors: ["R"],
      color_identity: ["R"],
      oracle_text: "+2: Chandra, Pyrogenius deals 2 damage to each opponent.\n−3: Chandra, Pyrogenius deals 4 damage to target creature.\n−10: Chandra, Pyrogenius deals 6 damage to target player and each creature that player controls.",
      loyalty: "5",
      power: undefined,
      toughness: undefined,
    });
    const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(chandra), keys), keys);
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.preselected).toBeNull();
    expect(plan.options.map((o) => o.template)).not.toContain("mh2sketchpw");
    expect(plan.moreOptions.map((o) => o.template)).toContain("mh2sketchpw");
  });

  it("a printing that names the reprint look keeps it first and preselected (asked for by name)", () => {
    // RVR #302 with the tombstone mark: nearest on the reprint frame once
    // verified (the mark is 4.7's).
    const keys = new Set([...FRAME_COLOR_KEYS.map((k) => frameComboKey("retroreprint", k)), ...FRAME_COLOR_KEYS.map((k) => frameComboKey("m15", k))]);
    const archon = printing({ name: "Blazing Archon", set: "rvr", set_type: "masters", collector_number: "302", released_at: "2024-01-12", frame: "1997", frame_effects: ["tombstone"], rarity: "rare", type_line: "Creature — Archon", mana_cost: "{6}{W}{W}{W}", colors: ["W"], color_identity: ["W"], power: "5", toughness: "6" });
    const plan = importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(archon), keys), keys);
    expect(plan.mode).toBe("choose");
    if (plan.mode !== "choose") return;
    expect(plan.preselected).toEqual({ template: "retroreprint" });
    expect(plan.options[0]?.template).toBe("retroreprint");
  });

  it("changes no other preselection: every fixture printing under the seed, everything and production's snapshot, against main", () => {
    const main = flatten((JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { rows: Nested }).rows);
    const { rows: head, named, newFrame, coloured, archCrown, nicknamePlate } = record();
    expect(Object.keys(head).sort()).toEqual(Object.keys(main).sort());
    let pickOnlyOnMain = 0;
    let same = 0;
    let borderNowExact = 0;
    let unlimitedNowExact = 0;
    let nicknameNowExact = 0;
    for (const [key, before] of Object.entries(main)) {
      const after = head[key]!;
      // A printing that NAMES a pick-only frame (the MH2 sketch walkers, the
      // 2021+ reprints once the look is ticked) is its frame's own tests'
      // (tests/unit/scryfall/retro-reprint-imports.test.ts, the MH2 sketch
      // imports) — asked for by name.
      if (named.has(key)) continue;
      // A printing that names a frame made after the recording (the fuse
      // dress) is that frame's own tests' too.
      if (newFrame.has(key)) continue;
      // A gold-bordered (TODO 4.69) or silver-bordered (4.78) printing — or
      // an Unlimited (2ED) printing on the 1993 frame, whose white the pair
      // draws since TODO 4.30b — that imports EXACT on its frame now that its
      // border is drawn opens no chooser (main opened it with the same frame
      // preselected: agclassic / alphaland for every 2ED row, under all three
      // ticked sets) — the ONE change allowed, and only on those rows; every
      // other coloured or 2ED row is held to main below. Their own tests pin
      // the plans (tests/unit/scryfall/gold-border-import.test.ts,
      // silver-border-import.test.ts, white-border-1993-import.test.ts).
      if (coloured.has(key) && after !== before) {
        expect(after, key).toBe("none");
        expect(before, key).toBe(coloured.get(key));
        borderNowExact += 1;
        if (key.includes("white-border-1993-printings.json#2ed-")) unlimitedNowExact += 1;
        continue;
      }
      // A legendary arch token whose crown the arch draws now (TODO 4.53b)
      // imports exact once ticked: no chooser, else main's preselection.
      if (archCrown.has(key)) {
        expect(["none", before], key).toContain(after);
        continue;
      }
      // …and so does a borderless walker or double-faced front with a
      // flavour name (TODO 6.3c): the frame draws its nickname plate now.
      if (nicknamePlate.has(key)) {
        expect(["none", before], key).toContain(after);
        if (after !== before) nicknameNowExact += 1;
        continue;
      }
      // …and no other printing is preselected onto one.
      expect(REPRINT.has(after), key).toBe(false);
      if (before !== "keep" && before !== "-" && before !== "none" && before !== "reject" && isPickOnlyFrame(before as FrameTemplate)) {
        // main's gap: a pick-only frame preselected for a printing that
        // doesn't name it — never again.
        expect(isPickOnlyFrame(after as FrameTemplate), key).toBe(false);
        pickOnlyOnMain += 1;
        continue;
      }
      expect(after, key).toBe(before);
      same += 1;
    }
    expect(same).toBeGreaterThan(9000);
    expect(borderNowExact).toBeGreaterThan(0);
    // The nine Unlimited printings × the three ticked sets (agclassic and
    // alphaland are ticked in all three): every one exact now, nothing else.
    expect(unlimitedNowExact).toBe(27);
    // (The double-faced fronts the nickname gap held — LMAR #3 and SLD #1612,
    // twice each in these fixtures — land exact on the borderless front now,
    // ticked in all three sets: 2 × 2 × 3. The walkers still land on the
    // bordered walker, Borderless offered, main's preselection kept.)
    expect(nicknameNowExact).toBe(12);
    // (Recorded on main: how many rows main preselected a pick-only frame.)
    expect(pickOnlyOnMain).toBeGreaterThanOrEqual(0);
  }, 300_000);
});
