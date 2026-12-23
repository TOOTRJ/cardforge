import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameMatchFromScryfall, kindFromScryfall } from "@/lib/scryfall/import-mapper";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES, type FrameStyle } from "@/types/card";
import { frameAnatomyOf, newCardFrameStyle } from "@/lib/cards/anatomy";
import { allFixturePrintings } from "./fixture-printings";
import { TALL_WALKER_MIN_ROWS, walkerRowCount } from "@/lib/cards/walker-row-twins";
import { isClassCaseFrame } from "@/lib/cards/class-frame";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { LIST_STAMP_KEYS, withoutListStampKeys } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// The List's stamp (TODO 4.76) is an import ADDITION: a `plst` printing names
// it (`printed_list_stamp`) and lands with `frame_style.listStamp` where its
// frame draws the stamp. Nothing else may move. This file holds every
// printing the unit fixtures hold (fixture-printings.ts, some 4,700 — The
// List's own fixture, fixtures/list-stamp-printings.json, among them) to its
// outcome on origin/main on three lists of verified combos — the creator's
// import (finalizeImportMatch's patch and the frame it lands on), the AI deck
// remix (scryfallRemixMechanics on Oracle's rules), Bulk Customize and Re-art
// (planCustomizedCard):
//   1. with every List-stamp key taken out (`printed_list_stamp`,
//      `listStamp`), every printing's outcome is main's, hash for hash;
//   2. a printing that is not on The List carries no such key at all;
//   3. a `plst` printing carries `printed_list_stamp: true` on its import and
//      `listStamp: true` on every plan (the remix's anatomy, the two plans'
//      frame style — never a back face's), and the SAVE keeps it exactly
//      where the frame it lands on draws the stamp (dropped on split / Room,
//      not built).
// fixtures/list-stamp-main-landings.json is recorded on origin/main by this
// file with LIST_STAMP_MAIN_CAPTURE set to the base (re-record there, never
// on a branch, if main moves a fixture printing's outcome). A PR stacked on
// this one records it on the stack WITHOUT The List's stamp (the base the
// stamp's PR was merged onto, with the stacked PR merged in — its fixture
// files included) and names the commits in `base`. A PR that only edits a
// fixture printing (TODO 4.7's tall walker: the walker references gained
// their oracle text) re-hashes those printings on main's code (without the
// stamp's keys — none is a plst printing) and says so in `base`.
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
const STATES: Record<string, ReadonlySet<string>> = {
  prod: productionKeys(),
  none: new Set(),
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
};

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

/** Every List-stamp value an outcome holds, by its path. */
function listKeysIn(value: unknown, at = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (Array.isArray(value)) value.forEach((v, i) => listKeysIn(v, `${at}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (LIST_STAMP_KEYS.has(k)) out[`${at}.${k}`] = v;
      else listKeysIn(v, `${at}.${k}`, out);
    }
  }
  return out;
}

/** TODO 4.30b (the 1993 frame's white border is Unlimited's) moves exactly
 *  these, by design — put back, every outcome is main's hash for hash:
 *    • an Unlimited printing's import carries `printed_border_unlimited`
 *      (the mark the 1993 pair draws an imported white for);
 *    • a LATER white 1993 printing (Revised on: in these fixtures the ITP,
 *      SUM, 4ED, 3ED and CHR printings) lands as before but by its own gap's
 *      NAME (`later-white-1993`; main's was the border gap, which the pair
 *      draws now), and the remix no longer HOLDS the white main held on the
 *      1993 landing (dropped at its save either way);
 *    • an UNLIMITED printing (2ED) is drawn: exact on the pair where main
 *      was nearest by the border gap, and its plans keep the white there.
 *  Landing, colour and every other field are main's. */
function asBefore430b(card: ScryfallCard, outcome: ReturnType<typeof everyList>): ReturnType<typeof everyList> {
  const white = (card.border_color ?? "").toLowerCase() === "white";
  if (!white) return outcome;
  const unlimited = (card.set ?? "").toLowerCase() === "2ed";
  const laterWhite1993 = card.frame === "1993" && !unlimited;
  const BORDER_REASON = "PipGlyph doesn't print a white border on this frame yet";
  return outcome.map((o) => {
    const { printed_border_unlimited: _unlimited, ...imported } = o.import as Record<string, unknown> & { frame_match?: Record<string, unknown> };
    void _unlimited;
    let match = imported.frame_match as Record<string, unknown> | undefined;
    if (match && laterWhite1993 && match.signature === "era/1993+later-white-1993") {
      match = {
        ...match,
        signature: "era/1993+border",
        reason: BORDER_REASON,
        blockedBy: "4.30",
        gaps: (match.gaps as string[] | undefined)?.map((gap) => (gap === "later-white-1993" ? "border" : gap)),
      };
    }
    if (match && unlimited && card.frame === "1993" && match.signature === "era/1993") {
      const { unverified: _unverified, ...rest } = match;
      void _unverified;
      match = { ...rest, status: "nearest", reason: BORDER_REASON, signature: "era/1993+border", blockedBy: "4.30", gaps: ["border"] };
    }
    const remix = o.remix as { ok: boolean; mechanics?: { frame_template?: string | null; anatomy?: Record<string, unknown> } };
    const heldOnPair = laterWhite1993 && remix.ok && remix.mechanics?.anatomy && ["agclassic", "alphaland"].includes(String(remix.mechanics.frame_template));
    const plan = (p: unknown) => {
      const planned = p as { ok: boolean; payload?: { frame_style: Record<string, unknown> } };
      if (!unlimited || !planned.ok || !["agclassic", "alphaland"].includes(String(planned.payload!.frame_style.template))) return p;
      const { border: _border, ...style } = planned.payload!.frame_style;
      void _border;
      return { ...planned, payload: { ...planned.payload!, frame_style: style } };
    };
    return {
      ...o,
      import: { ...imported, frame_match: match },
      remix: heldOnPair ? { ...remix, mechanics: { ...remix.mechanics!, anatomy: { ...remix.mechanics!.anatomy!, border: "white" } } } : o.remix,
      bulk: plan(o.bulk),
      reart: plan(o.reart),
    } as (typeof outcome)[number];
  });
}

/** TODO 4.30c (#902's follow-up) moves exactly this, by design: a GOLD
 *  printing of the 1993 frame — the Pro Tour Collector Set, in these
 *  fixtures gold-border-printings.json's PTC BL1SB — lands as before, by
 *  the same border gap, but names the later 1993 drawings' item (`4.30c`)
 *  where main named gold's (`4.69`): owner 2026-12-10, the set is printed on
 *  Fourth Edition's drawing and 4.69's 1993 part is closed unbuilt. Put
 *  back, every outcome is main's hash for hash. */
const isGold1993 = (card: ScryfallCard) => (card.border_color ?? "").toLowerCase() === "gold" && card.frame === "1993";
function asBefore430cGold(card: ScryfallCard, outcome: ReturnType<typeof everyList>): ReturnType<typeof everyList> {
  if (!isGold1993(card)) return outcome;
  const put = outcome.map((o) => {
    const imported = o.import as Record<string, unknown> & { frame_match?: Record<string, unknown> };
    const match = imported.frame_match;
    if (!match || match.blockedBy !== "4.30c" || !(match.gaps as string[] | undefined)?.includes("border")) return o;
    return { ...o, import: { ...imported, frame_match: { ...match, blockedBy: "4.69" } } } as (typeof outcome)[number];
  });
  // (The very same outcome where nothing was put back: the blank cards.)
  return put.every((o, i) => o === outcome[i]) ? outcome : put;
}

/** TODO 6.3c (the nickname plate on the borderless walkers and double-faced
 *  fronts) moves exactly this, by design: a flavour-name printing the
 *  borderless walker or double-faced rule matches loses the `nickname` gap —
 *  the four frames draw the plate now (`gapDrawnBy`). Where it was the gap
 *  the rule matched (the first), the match is the plain rule's: exact once
 *  verified (`unverified` and its reason on the `none` list), else the next
 *  gap's (SLD #1600: two-colour); where it was a later one (VOW #337) only
 *  the list of gaps is shorter; a face with no borderless body (SLD #1502,
 *  VOW #338: `borderless-dfc-face` first) keeps it. Put back — "nickname" in
 *  the rules' own order (after the face, inverted, dark-bars and etched
 *  gaps, before the rest), main's reason and item — every outcome is main's
 *  hash for hash; nothing but the import's match moves (the remix, Bulk
 *  Customize and Re-art plans are main's as they are).
 *  tests/unit/scryfall/import-borderless-nickname.test.ts pins the matches. */
const NICKNAME_63C_BASES = new Set(["borderless/planeswalker", "borderless/dfc"]);
const BEFORE_NICKNAME_GAPS = new Set(["marvel-variant-face", "borderless-dfc-face", "inverted", "dark-bars", "etched"]);
const MAIN_NICKNAME_REASON = "PipGlyph doesn't print the nickname plate on this borderless frame yet";
function asBefore63c(card: ScryfallCard, outcome: ReturnType<typeof everyList>): ReturnType<typeof everyList> {
  if (!card.flavor_name && !card.card_faces?.[0]?.flavor_name) return outcome;
  const put = outcome.map((o) => {
    const imported = o.import as Record<string, unknown> & { frame_match?: Record<string, unknown> };
    const match = imported.frame_match;
    const signature = String(match?.signature ?? "");
    const base = signature.split("+")[0];
    if (!match || !NICKNAME_63C_BASES.has(base)) return o;
    const gaps = (match.gaps as string[] | undefined) ?? [];
    if (gaps.includes("nickname")) return o;
    const at = gaps.filter((gap) => BEFORE_NICKNAME_GAPS.has(gap)).length;
    const mainGaps = [...gaps.slice(0, at), "nickname", ...gaps.slice(at)];
    let mainMatch: Record<string, unknown> = { ...match, gaps: mainGaps };
    if (at === 0) {
      // The gap the rule matched: main's nearest "+nickname" rule.
      const { unverified: _unverified, ...rest } = mainMatch;
      void _unverified;
      mainMatch = { ...(gaps.length === 0 ? { ...rest, status: "nearest" } : mainMatch), signature: `${base}+nickname`, reason: MAIN_NICKNAME_REASON, blockedBy: "6.3c" };
    }
    return { ...o, import: { ...imported, frame_match: mainMatch } } as (typeof outcome)[number];
  });
  return put.every((o, i) => o === outcome[i]) ? outcome : put;
}

/** TODO 6.3b (a back face's own nickname) moves exactly this, by design: a
 *  printing that names a flavour name on its BACK face carries it as the
 *  back's nickname where the back lands on a BODY — the import's
 *  `back_face.nickname` and Bulk Customize / Re-art's plans of it (the
 *  remix renames: it carries none) — and that back's rules write its own
 *  name as `~` (as the front's do since 6.3, `oracleSelfNamesAsTokens`).
 *  Main read no back flavour name at all, so main's outcome is this tree's
 *  for the printing WITHOUT it; put back that way, every outcome is main's
 *  hash for hash, and the two differ in nothing but those two back fields
 *  (`backNicknameDiffs`: the landing, the match, the remix and every other
 *  field are main's).
 *  tests/unit/scryfall/import-borderless-nickname.test.ts pins the backs. */
const backFlavourName = (card: ScryfallCard) => Boolean(card.card_faces?.[1]?.flavor_name?.trim());
const withoutBackFlavourName = (card: ScryfallCard): ScryfallCard =>
  ({ ...card, card_faces: card.card_faces!.map((face, i) => (i === 1 ? { ...face, flavor_name: undefined } : face)) }) as ScryfallCard;
function asBefore63b(card: ScryfallCard, outcome: ReturnType<typeof everyList>): ReturnType<typeof everyList> {
  if (!backFlavourName(card)) return outcome;
  const before = everyList(withoutBackFlavourName(card));
  return canonical(before) === canonical(outcome) ? outcome : before;
}
/** Every leaf path where two outcomes differ. */
function diffPaths(a: unknown, b: unknown, at = "", out: string[] = []): string[] {
  if (canonical(a) === canonical(b)) return out;
  const objects = a && b && typeof a === "object" && typeof b === "object";
  if (!objects) return [...out, at];
  for (const key of new Set([...Object.keys(a as object), ...Object.keys(b as object)])) {
    diffPaths((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], Array.isArray(a) ? `${at}[${key}]` : `${at}.${key}`, out);
  }
  return out;
}
/** The only places 6.3b moves: the back's nickname and its rules (`~`), on
 *  the import and the two plans — never the remix, the landing or a match. */
const BACK_NICKNAME_PLACES = /^\[\d+\]\.(import|bulk\.payload|reart\.payload)\.back_face\.(nickname|rules_text)$/;

/** …the fixtures' copies of the nine back-flavour printings (LMAR #3, SLD
 *  #1502 / #1612, VOW #332 / #335 / #336 / #338 / #341; SLD #2169 is in no
 *  fixture) — the reference copies are LMAR #3's and SLD #1612's. */
const BACK_NICKNAME_63B_COPIES: string[] = [
  "tests/unit/cards/fixtures/reference-printings.json#54c92a0d-ab6e-45b2-b7a8-e13a5dd4e74e",
  "tests/unit/cards/fixtures/reference-printings.json#64b5818e-7d5d-42ac-8d81-e3ad625eb11d",
  ...["lmar-3", "sld-1502", "sld-1612", "vow-338"].map((at) => `tests/unit/scryfall/fixtures/borderless-nickname-printings.json#${at}`),
  ...["lmar-3", "sld-1502", "sld-1612", "vow-332", "vow-335", "vow-336", "vow-338", "vow-341"].map((at) => `tests/unit/scryfall/fixtures/dfc-borderless-printings.json#${at}`),
  "tests/unit/scryfall/fixtures/ixalan-land-back-printings.json#sld-1502",
  "tests/unit/scryfall/fixtures/nickname-printings.json#vow-338",
].sort();

/** A two-colour printing short of a part-colour dress (TODO 4.27, Room PR
 *  2b's independent check): its words now name BOTH colours the dress waits
 *  for ("…in green and red"), where main named the first part's alone on
 *  production's list ("…in green": the very slip the check found on the
 *  borderless Rooms) and the gold key with nothing ticked ("…in
 *  multicolor"). Only the words; the landing, status and every plan are
 *  main's. The MH2 sketch aftermath's Road // Ruin (MH2 #376) is the one
 *  such printing outside the borderless Rooms, which move on their own. */
const MAIN_929_WORDS: Record<string, string> = {
  prod: "not yet verified in green",
  none: "not yet verified in multicolor",
};
function asBefore929Words(card: ScryfallCard, outcome: ReturnType<typeof everyList>): ReturnType<typeof everyList> {
  const states = Object.keys(STATES);
  const put = outcome.map((o, i) => {
    const imported = o.import as Record<string, unknown> & { frame_match?: Record<string, unknown> };
    const match = imported.frame_match;
    const mainWords = MAIN_929_WORDS[states[i]];
    if (!match || !mainWords || match.onceVerified !== "mh2sketchaftermath" || match.reason !== "not yet verified in green and red") return o;
    return { ...o, import: { ...imported, frame_match: { ...match, reason: mainWords } } } as (typeof outcome)[number];
  });
  return put.every((o, i) => o === outcome[i]) ? outcome : put;
}

/** Re-art's choices (lib/tools/re-art/server.ts reartBulkChoices). */
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

function outcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  return {
    import: finalized,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}
const everyList = (card: ScryfallCard) => Object.values(STATES).map((verified) => outcomeOf(card, verified));

/** A Class / Case printing's outcome as origin/main made it, on this tree
 *  (TODO 4.5e PR 4, owner Q14 (a): a printing's remix — the deck remix,
 *  Bulk Customize, Re-art — now lands where its import lands; main read the
 *  verified combos WITHOUT the Class / Case frames on those paths, its
 *  `withoutClassCaseFrames`, and the import with them). */
const isClassCaseFrameKey = (key: string) => isClassCaseFrame(key.slice(0, key.indexOf("/")));
function mainClassCaseOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const remixKeys = new Set([...verified].filter((key) => !isClassCaseFrameKey(key)));
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: remixKeys };
  return {
    import: finalized,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, remixKeys),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}
const isClassCaseCard = (card: ScryfallCard) => card.layout === "class" || card.layout === "case";

/** A mutate printing of the 2020 bordered design — the one the mutate
 *  frame's rule names (`mutate/2015`): since the frame's AI PR (TODO 4.7's
 *  mutate, owner Q14 (a)) its remix paths land where its import lands, and
 *  its import no longer carries main's record for them (`printed_mutate_main`,
 *  which every hash here held). Those printings are held to main by
 *  mutate-fallback-main.test.ts instead — every remix path, as main wherever
 *  the import doesn't land on the mutate frame, and the import wherever the
 *  frame isn't verified — and by mutate-imports.test.ts. */
const isMutateFramePrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).onceVerified === "m15mutate";

/** An extended-art Universes Beyond Vehicle (the 4.25 follow-up's
 *  extended-art leftover, 2026-12-10): its own rule (`ub/extendedart/vehicle`)
 *  names the extended-art Universes Beyond Vehicle frame — its ANSWER moves
 *  on every list and, where that frame is verified, its landing. Those
 *  printings are held to main by tests/unit/scryfall/ub-extended-vehicle
 *  -imports.test.ts instead: with the rule taken out every fixture printing
 *  lands as with it wherever the frame isn't verified. */
const isUbExtendedVehiclePrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature === "ub/extendedart/vehicle";

/** An extended-art Vehicle outside the Universes Beyond triangle dress
 *  (TODO 4.5f, 2026-12-10): its own rule (`extendedart/vehicle`) names the
 *  extended-art Vehicle frame — its ANSWER moves on every list and, where
 *  that frame is verified, its landing. Those printings are held to main by
 *  tests/unit/scryfall/extended-vehicle-imports.test.ts instead: with the
 *  rule taken out every fixture printing lands as with it wherever the
 *  frame isn't verified. */
const isExtendedVehiclePrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature === "extendedart/vehicle";

/** A DUNGEON printing (TODO 4.86 PR 3): the type word is the dungeon card
 *  type now (main: no card type of its own), so every path's outcome moves —
 *  the import's whole patch, the remix, Bulk Customize and Re-art. Held by
 *  tests/unit/scryfall/dungeon-imports.test.ts instead. */
const isDungeonPrinting = (card: ScryfallCard) => kindFromScryfall(card) === "dungeon";

/** A BORDERLESS Room printing (TODO 4.27 Room PR 2b): its own rule
 *  (`borderless/room`) names the Room's borderless dress once verified — its
 *  MATCH moves on every list (main: `borderless/layout`, 4.38), its landing
 *  never (the Room frame, 1.18, or main's short of it). Held by
 *  tests/unit/scryfall/room-imports.test.ts instead: with the rule taken out
 *  every fixture printing lands as with it, on every list. */
const isBorderlessRoomPrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature === "borderless/room";

/** An extended-art PLANESWALKER printing (TODO 4.5b b2): its own rule
 *  (`planeswalker/extendedart`) names the extended-art walker frame once
 *  verified — its MATCH moves on every list (main: `masterpiece`, the PUMA
 *  box toppers' set type), its landing only where that frame is verified.
 *  Held by tests/unit/scryfall/extended-walker-imports.test.ts instead: with
 *  the rule taken out every fixture printing lands as with it wherever the
 *  frame isn't verified. */
const isExtendedWalkerPrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature === "planeswalker/extendedart";
/** A black-bordered ghostfire WALKER printing (TODO 4.5b b3: TDM #399 Ugin,
 *  #401 Elspeth): its own rules (`showcase/tdm/ghostfire/walker…`) name the
 *  ghostfire walker body once verified — its MATCH moves on every list
 *  (main: the ghostfire itself, landing on m15pw), its landing on the
 *  `all` list (the body). Held by tests/unit/scryfall/frame-signatures
 *  .test.ts and tests/unit/creator/frame-picker-groups.test.ts instead
 *  (where the body isn't verified the landing, chooser and remix are
 *  main's, hash for hash). */
const isGhostfireWalkerPrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature.startsWith("showcase/tdm/ghostfire/walker");
/** A source-material printing with a flavour name or FCA's triangle (TODO
 *  4.36a / 4.36b): the frame draws the real-name line and the triangle's
 *  notch now (gapDrawnBy), so once it is verified the match is EXACT where
 *  main's stayed nearest on the gap (`borderless/sourcematerial+source-
 *  material-name`) — its MATCH moves on every list (the once-verified
 *  answer it records), its landing on the `all` list (the frame itself).
 *  Held by tests/unit/creator/source-material-frame.test.ts (unverified,
 *  the landing is main's). */
const isSourceMaterialGapPrinting = (card: ScryfallCard) => /^borderless\/sourcematerial\+source-material-(name|triangle)/.test(frameMatchFromScryfall(card).signature);
/** A Tarkir: Dragonstorm CLAN showcase printing (TODO 4.36 part B: TDM
 *  #327–376): its rule (`showcase/tdm/clan`) names the clan showcase frame
 *  once verified — its MATCH moves on every list (the once-verified answer
 *  it records), its landing on the `all` list (the frame itself, exact).
 *  Held by tests/unit/creator/tdm-clan-frame.test.ts instead (where the
 *  frame isn't verified the landing is main's, by kind). */
const isTdmClanPrinting = (card: ScryfallCard) => frameMatchFromScryfall(card).signature === "showcase/tdm/clan";
const SOURCE_MATERIAL_GAP_COPIES = [
  "tests/unit/scryfall/fixtures/source-material-printings.json#fca-4",
  "tests/unit/scryfall/fixtures/source-material-printings.json#fca-62",
  "tests/unit/scryfall/fixtures/source-material-printings.json#mar-24",
  "tests/unit/scryfall/fixtures/source-material-printings.json#mar-99",
  "tests/unit/scryfall/fixtures/ub-vehicle-printings.json#printings.fca-62",
];
const GHOSTFIRE_WALKER_COPIES = [
  "tests/unit/cards/fixtures/reference-printings.json#43085bc6-4d16-4a78-af31-b10cea602fc8",
  "tests/unit/cards/fixtures/reference-printings.json#f421da3b-b88d-4e9f-865b-61120bff917a",
  "tests/unit/scryfall/fixtures/signature-printings.json#tdm-399",
  "tests/unit/scryfall/fixtures/signature-printings.json#tdm-401",
];

/** A fuse printing's outcome as origin/main made it, on this tree (TODO
 *  4.7's fuse, its AI PR — owner Q14 (a): a printing's remix lands where its
 *  import lands; main read the verified combos WITHOUT the fuse dress on
 *  those paths, its `withoutFuseFrames` — remixFrameFor, the re-finalize of
 *  a finalized fuse patch in scryfallRemixMechanics and the Bulk Customize
 *  planner — and the import with them). */
const isFuseFrameKey = (key: string) => isFuseFrame(key.slice(0, key.indexOf("/")));
function mainFuseOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const remixKeys = new Set([...verified].filter((key) => !isFuseFrameKey(key)));
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: remixKeys };
  return {
    import: finalized,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, remixKeys),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}
const isFuseCard = (card: ScryfallCard) => card.layout === "split" && (card.keywords ?? []).some((k) => k.toLowerCase() === "fuse");

const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/list-stamp-main-landings.json");
const capture = process.env.LIST_STAMP_MAIN_CAPTURE;

type Recorded = {
  base: string;
  states: string[];
  /** Printing → hash of its outcome on every list, in `states` order. */
  outcomes: Record<string, string>;
};

const isList = (card: ScryfallCard) => (card.set ?? "").trim().toLowerCase() === "plst";
/** Where a List printing's outcome may hold the keys (every list, `[i]`):
 *  the import's `printed_list_stamp`, the remix's anatomy, the two plans'
 *  frame style — never a back face's. */
const LIST_KEY_PLACES = /^\[\d+\]\.(import\.printed_list_stamp|remix\.mechanics\.anatomy\.listStamp|(bulk|reart)\.payload\.frame_style\.listStamp)$/;

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every fixture printing's outcome", () => {
    const out: Recorded = { base: capture!, states: Object.keys(STATES), outcomes: {} };
    for (const [key, card] of allFixturePrintings()) out.outcomes[key] = hash(everyList(card));
    fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 0) + "\n");
  }, 600_000);
});

describe.skipIf(Boolean(capture))("The List's stamp moves the plst printings' stamp and nothing else (TODO 4.76)", () => {
  const main = JSON.parse(fs.existsSync(FIXTURE) ? fs.readFileSync(FIXTURE, "utf8") : "null") as Recorded;

  it("every fixture printing's outcome is main's but for the List-stamp keys; only a plst printing has them", () => {
    expect(main.states).toEqual(Object.keys(STATES));
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    expect(Object.keys(main.outcomes).sort()).toEqual([...printings.keys()].sort());

    const moved: string[] = [];
    /** Class / Case printings whose remix paths moved onto their frames on
     *  purpose (TODO 4.5e PR 4) — each one main's outcome once those frames
     *  are read as unverified there, as main read them. */
    const classCaseMoves: string[] = [];
    /** …and fuse printings whose remix paths moved onto the fuse dress on
     *  purpose (TODO 4.7's fuse, its AI PR) — each one main's outcome once
     *  the dress is read as unverified there, as main read it. */
    const fuseMoves: string[] = [];
    /** Mutate printings of the 2020 design (isMutateFramePrinting). */
    const mutateMoves: string[] = [];
    /** Extended-art Universes Beyond Vehicles (isUbExtendedVehiclePrinting). */
    const ubExtendedVehicleMoves: string[] = [];
    /** Extended-art Vehicles of the regular dress (isExtendedVehiclePrinting). */
    const extendedVehicleMoves: string[] = [];
    /** Dungeon printings (isDungeonPrinting). */
    const dungeonMoves: string[] = [];
    /** Borderless Room printings (isBorderlessRoomPrinting). */
    const borderlessRoomMoves: string[] = [];
    /** Extended-art planeswalker printings (isExtendedWalkerPrinting). */
    const extendedWalkerMoves: string[] = [];
    /** Black ghostfire walker printings (isGhostfireWalkerPrinting). */
    const ghostfireWalkerMoves: string[] = [];
    /** Source-material printings whose gaps the frame draws now (isSourceMaterialGapPrinting). */
    const sourceMaterialMoves: string[] = [];
    /** Tarkir: Dragonstorm clan showcase printings (isTdmClanPrinting). */
    const tdmClanMoves: string[] = [];
    /** Gold 1993-frame printings whose item asBefore430cGold put back. */
    const gold1993: string[] = [];
    /** Flavour-name printings whose nickname gap asBefore63c put back. */
    const nickname63c: string[] = [];
    /** Back-flavour-name printings whose back nickname asBefore63b put back. */
    const backNickname63b: string[] = [];
    /** Two-colour printings whose dress words asBefore929Words put back. */
    const dressWords929: string[] = [];
    const strangers: string[] = [];
    const wrong: string[] = [];
    let list = 0;
    let kept = 0;
    const dropped: Record<string, number> = {};
    const states = Object.keys(STATES);
    for (const [key, card] of printings) {
      const outcome = everyList(card);
      const before430c = asBefore430b(card, outcome);
      const asMainGold = asBefore430cGold(card, before430c);
      if (asMainGold !== before430c) gold1993.push(key);
      const asMain63b = asBefore63b(card, asMainGold);
      if (asMain63b !== asMainGold) {
        backNickname63b.push(key);
        for (const place of diffPaths(asMainGold, asMain63b)) if (!BACK_NICKNAME_PLACES.test(place)) wrong.push(`${key}: 6.3b moved ${place}`);
      }
      const asMain63c = asBefore63c(card, asMain63b);
      if (asMain63c !== asMain63b) nickname63c.push(key);
      const asMainOutcome = asBefore929Words(card, asMain63c);
      if (asMainOutcome !== asMain63c) dressWords929.push(key);
      if (hash(withoutListStampKeys(asMainOutcome)) !== main.outcomes[key]) {
        const asMain = isClassCaseCard(card) ? hash(withoutListStampKeys(Object.values(STATES).map((verified) => mainClassCaseOutcomeOf(card, verified)))) : null;
        const asMainFuse = isFuseCard(card) ? hash(withoutListStampKeys(Object.values(STATES).map((verified) => mainFuseOutcomeOf(card, verified)))) : null;
        if (asMain === main.outcomes[key]) classCaseMoves.push(key);
        else if (asMainFuse === main.outcomes[key]) fuseMoves.push(key);
        else if (isMutateFramePrinting(card)) mutateMoves.push(key);
        else if (isUbExtendedVehiclePrinting(card)) ubExtendedVehicleMoves.push(key);
        else if (isExtendedVehiclePrinting(card)) extendedVehicleMoves.push(key);
        else if (isDungeonPrinting(card)) dungeonMoves.push(key);
        else if (isBorderlessRoomPrinting(card)) borderlessRoomMoves.push(key);
        else if (isExtendedWalkerPrinting(card)) extendedWalkerMoves.push(key);
        else if (isGhostfireWalkerPrinting(card)) ghostfireWalkerMoves.push(key);
        else if (isSourceMaterialGapPrinting(card)) sourceMaterialMoves.push(key);
        else if (isTdmClanPrinting(card)) tdmClanMoves.push(key);
        else moved.push(key);
      }
      const keys = listKeysIn(outcome);
      if (!isList(card)) {
        if (Object.keys(keys).length > 0) strangers.push(key);
        continue;
      }
      list += 1;
      // Exactly these places hold it, and only as `true` — never a back
      // face's frame style, never `false`.
      for (const [at, value] of Object.entries(keys)) {
        if (!LIST_KEY_PLACES.test(at) || value !== true) wrong.push(`${key} ${at} = ${String(value)}`);
      }
      outcome.forEach((o, i) => {
        const where = `${key}|${states[i]}`;
        // The import names it on every List printing.
        if ((o.import as { printed_list_stamp?: unknown }).printed_list_stamp !== true) wrong.push(`${where}: the import names no stamp`);
        // Every path that plans a card carries it, and the SAVE keeps it
        // exactly where the frame it lands on draws the stamp.
        const remix = o.remix as { ok: boolean; mechanics?: { frame_template?: string | null; card_type?: string; anatomy?: Record<string, unknown> } };
        const planned: [string, FrameStyle | null, string | null][] = [
          ["remix", remix.ok ? ({ template: remix.mechanics!.frame_template ?? undefined, ...remix.mechanics!.anatomy } as FrameStyle) : null, remix.mechanics?.card_type ?? null],
          ...(["bulk", "reart"] as const).map((name): [string, FrameStyle | null, string | null] => {
            const plan = o[name] as { ok: boolean; payload?: { frame_style: FrameStyle; card_type: string } };
            return [name, plan.ok ? plan.payload!.frame_style : null, plan.payload?.card_type ?? null];
          }),
        ];
        for (const [name, style, cardType] of planned) {
          if (!style) continue;
          if (style.listStamp !== true) wrong.push(`${where} ${name}: planned without the stamp`);
          const saved = newCardFrameStyle(style, cardType);
          const draws = frameAnatomyOf(saved.template).listStamp === true;
          if ((saved.listStamp === true) !== draws) wrong.push(`${where} ${name}: saved ${String(saved.listStamp)} on ${String(saved.template)}`);
          if (draws) kept += 1;
          else dropped[String(saved.template)] = (dropped[String(saved.template)] ?? 0) + 1;
        }
      });
    }
    // The ONE other change allowed (TODO 4.7's tall walker): a planeswalker
    // on the 2015 frame with four printed rows or more lands on the
    // bordered tall box where it is verified (the `all` list) — the plain
    // ones through the registry's `planeswalker/tall/2015`, the borderless,
    // showcase and Double Feature ones because their bordered landing takes
    // its row twin (finalizeImportMatch) — on every path. Where it isn't
    // (`prod`, `none`) every landing is main's; the plain ones' match then
    // differs only in its signature (main: `era/2015`, the same label,
    // status and frame). A walker that prints the two-colour frame keeps
    // m15pw's pair dress everywhere. 20 plain + 24 others;
    // tests/unit/scryfall/walker-tall-imports.test.ts pins the landings.
    const tall = moved.filter((key) => {
      const card = printings.get(key)!;
      const face = card.card_faces?.[0];
      return (
        card.frame === "2015" &&
        /\bPlaneswalker\b/.test(face?.type_line ?? card.type_line ?? "") &&
        walkerRowCount({ rulesText: face?.oracle_text ?? card.oracle_text ?? "" }) >= TALL_WALKER_MIN_ROWS
      );
    });
    expect(tall.length).toBe(44);
    expect(moved.filter((key) => !tall.includes(key))).toEqual([]);
    // (Every Class / Case printing the fixtures hold whose remix, Bulk
    // Customize or Re-art landing reaches a Class / Case frame on one of the
    // three lists: 127 — and nothing else of theirs moved.)
    expect(classCaseMoves.length).toBe(127);
    // (The sketch aftermath's Road // Ruin, both fixture copies: unticked,
    // its words name the two colours the dress waits for — asBefore929Words
    // puts main's word back and the rest is main's, hash for hash.)
    expect(dressWords929.sort()).toEqual([
      "tests/unit/cards/fixtures/reference-printings.json#edf8a080-2327-4ae0-97bc-ed488a619797",
      "tests/unit/scryfall/fixtures/mh2-sketch-printings.json#mh2-376",
    ]);
    // (Every fuse printing the fixtures hold whose remix, Bulk Customize or
    // Re-art landing reaches the fuse dress on one of the three lists — and
    // nothing else of theirs moved. import-printings.json's dgm-123 Beck //
    // Call holds no rules text: it remixes on split, as main — the #899
    // check, F5: never an empty bar.)
    expect(fuseMoves.length).toBe(47);
    // (Every fixture copy of the 2020 design's mutate printings: the 86 of
    // mutate-printings.json, The List's IKO-47 again in
    // list-stamp-printings.json and 19 in cards/fixtures/
    // reference-printings.json — every one carried main's record.)
    expect(mutateMoves.length).toBe(106);
    // (Every fixture copy of the 14 extended-art Universes Beyond Vehicles:
    // ub-vehicle-printings.json's 14, the frame's eight references in
    // reference-printings.json and PIP #964 / WHO #1046 in the extended-art
    // fixture — every one's answer moved, its landing nowhere but on the
    // new frame.)
    expect(ubExtendedVehicleMoves.length).toBe(24);
    // (Every fixture copy of the 35 extended-art Vehicles of the regular
    // dress: extended-vehicle-printings.json's 26, ub-vehicle-printings
    // .json's 9 oval-stamped Universes Beyond ones, the frame's 13
    // references and extendedart's own colourless reference (NEO #497) in
    // reference-printings.json — every one's answer moved, its landing
    // nowhere but on the new frame.)
    expect(extendedVehicleMoves.length).toBe(49);
    // (Every fixture copy of a dungeon printing: dungeon-printings.json's 9,
    // the dungeon frame's 8 references in reference-printings.json and
    // Undercity's two in dft-printings.json — every one's outcome moved.)
    expect(dungeonMoves.length).toBe(19);
    // (Every fixture copy of a borderless Room printing: room-printings
    // .json's ten, DSK #334–343, signature-printings.json's DSK #334 and the
    // dress's eight references in reference-printings.json — every one's
    // match moved, its landing nowhere.)
    expect(borderlessRoomMoves.length).toBe(19);
    // (The fixtures' two extended-art planeswalkers, the frame's references
    // PUMA #U2 Karn Liberated and #U10 Liliana of the Veil in
    // reference-printings.json — every one's match moved, its landing
    // nowhere but on the new frame.)
    expect(extendedWalkerMoves.sort()).toEqual([
      "tests/unit/cards/fixtures/reference-printings.json#1e945c79-6c1e-404a-8993-655851566928",
      "tests/unit/cards/fixtures/reference-printings.json#247689bc-b97c-4a2a-8854-1cde24a185b0",
    ]);
    // (Every fixture copy of a black ghostfire walker printing: TDM #399 and
    // #401 in signature-printings.json and the walker body's two references
    // in reference-printings.json — every one's match moved.)
    expect(ghostfireWalkerMoves.sort()).toEqual(GHOSTFIRE_WALKER_COPIES);
    // (Every fixture copy of a flavour-named or triangle-stamped
    // source-material printing: MAR #24 / #99 and FCA #4 / #62, FCA #62
    // again in ub-vehicle-printings.json — every one's match moved, its
    // landing nowhere but on the frame once verified.)
    expect(sourceMaterialMoves.sort()).toEqual(SOURCE_MATERIAL_GAP_COPIES);
    // (Every fixture copy of a clan-showcase printing: the 50 of
    // tdm-clan-printings.json, TDM #327 in signature-printings.json and the
    // frame's 13 references in reference-printings.json — every one's match
    // moved, its landing nowhere but on the frame once verified.)
    expect(tdmClanMoves.length).toBe(64);
    expect(tdmClanMoves).toContain("tests/unit/scryfall/fixtures/signature-printings.json#tdm-327");
    // (The fixtures' one gold 1993-frame printing, whose item moved to
    // 4.30c — asBefore430cGold puts main's back — and nothing else of it.)
    expect(gold1993).toEqual(["tests/unit/scryfall/fixtures/gold-border-printings.json#ptc-bl1sb"]);
    // (Every fixture copy of a flavour-name printing on the borderless walker
    // or double-faced rule whose nickname gap TODO 6.3c draws — LMAR #3 and
    // SLD #1612 three times each (with the double-faced fixture's and the
    // front's reference), the walkers SLD #807 / #1598 / #1600 and VOW #337 —
    // put back to main's, hash for hash; SLD #1502 and VOW #338 keep it.)
    expect(nickname63c.sort()).toEqual(
      [
        "tests/unit/cards/fixtures/reference-printings.json#54c92a0d-ab6e-45b2-b7a8-e13a5dd4e74e",
        "tests/unit/cards/fixtures/reference-printings.json#64b5818e-7d5d-42ac-8d81-e3ad625eb11d",
        ...["lmar-3", "sld-1598", "sld-1600", "sld-1612", "sld-807", "vow-337"].map((at) => `tests/unit/scryfall/fixtures/borderless-nickname-printings.json#${at}`),
        "tests/unit/scryfall/fixtures/dfc-borderless-printings.json#lmar-3",
        "tests/unit/scryfall/fixtures/dfc-borderless-printings.json#sld-1612",
      ].sort(),
    );
    // (Every fixture copy of a printing that names a flavour name on its
    // BACK — TODO 6.3b: the back's own nickname, beside a body — put back to
    // main's, hash for hash.)
    expect(backNickname63b.sort()).toEqual(BACK_NICKNAME_63B_COPIES);
    expect(strangers).toEqual([]);
    expect(wrong).toEqual([]);
    // Every List printing the fixtures hold (fixtures/list-stamp-printings.json
    // and those in other files — arch-token-crown-printings.json's plst
    // TORI-7 among them). It is carried onto every landing and dropped by the
    // save only on the landscape frames (split, Room: not built) — which are
    // landed on only where they are verified. (…and PLST STX-153, Mila //
    // Lukka, the modal walker back's reference — TODO 5.13c.)
    expect(list).toBe(132);
    // (132 printings × 3 lists × the remix and two plans, wherever each
    // resolves: 506 saves keep it, 22 on the landscape frames drop it — 12
    // of split's 16 on the fuse dress since its AI PR: the DGM fuse cards'
    // remixes land where their import lands, owner Q14 (a).)
    expect({ kept, dropped }).toEqual({ kept: 506, dropped: { fuse: 12, room: 6, split: 4 } });
  }, 600_000);
});
