import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import type { CardFace } from "@/lib/cards/card-face";
import { LEGENDARY_MASTER_SUFFIX, baseMasterKey, isLegendaryMasterKey, legendaryMasterKey } from "@/lib/cards/master-key";
import { basicLandNameForColorKey } from "@/lib/cards/watermark";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import referencesData from "@/lib/cards/frame-references.json";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";
import { DEFAULT_DUNGEON_TONE, dungeonToneForKey } from "@/lib/cards/dungeon";

// ---------------------------------------------------------------------------
// Frame reference registry — real printed cards per (template, colour)
// combination, used by the admin frame-compare tool to verify that every
// frame the site ships renders like the real thing.
//
// The DATA lives in lib/cards/frame-references.json (one entry per
// template: an optional note, a `confirm` flag for families Scryfall can't
// tell apart, and per colour an ORDERED list of printings or null when no
// real printing exists — a white, black or green split card, 1993 tokens…).
// The first
// printing is the default the checklist and the score use; the rest are
// alternates the compare view can switch to (short vs long text, another
// set), because one reference can't exercise every fit rule.
//
// A template whose two-colour pair masters have printed references of
// their own lists them under `pairs` (TODO 4.56: the borderless land's ten
// pairs, two prints each; TODO 4.6g moves the other templates' two-colour
// references there and builds the compare page's pair strip on it). A pair
// is NOT a combo: it rides its template's "m" tick, so `pairs` feeds no
// checklist row and no score — framePairReferenceOptions only.
//
// Provenance: the M15-era defaults were researched by hand against the live
// API (2026-07-01, `highres_scan` prints); everything else was found by
// scripts/find-frame-references.mjs (2026-09-25) with a quality TIER:
// absent = highres non-foil non-promo, 1 = only a low-res scan exists,
// 2 = foil-only or promo print (scans of foils distort). Rerun the script to
// refresh candidates; edit the JSON to curate.
// ---------------------------------------------------------------------------

export type FrameReference = {
  /** Card name as printed. */
  name: string;
  /** Scryfall set code of the exact printing. */
  set: string;
  /** Scryfall id of the exact printing. */
  scryfallId: string;
  /** Scan quality caveat (see header); absent = ideal. */
  tier?: 1 | 2;
  /** Hand-researched default (2026-07-01) rather than a script candidate. */
  curated?: true;
  /** The printing's SECOND face is the reference (TODO 5.0b): Scryfall's
   *  `card_faces[1]` and its `/back/` scan — the entries of a BACK body
   *  (FrameProfile.dfc.role "back"), whose template never dresses a front.
   *  Absent = the front. */
  face?: 1;
  /** What to compare on this printing when it isn't the whole card — the
   *  compare view and the template sign-off show it beside the reference
   *  (split/m, owner 2026-11-30: the GOLD half of a hybrid // gold split;
   *  the hybrid half is TODO 4.26's). Absent = the whole card. */
  note?: string;
};

/** The Class and Case templates and what their text column holds (the
 *  profiles' `classText` sections; tests/unit/frames/class-nyx-and-see-
 *  through.test.ts holds the two together). */
export const CLASS_SAMPLE_TEMPLATES: Readonly<Partial<Record<string, "levels" | "solve">>> = {
  class: "levels",
  classnyx: "levels",
  case: "solve",
  casenyx: "solve",
};

/** The face a registry entry stands for. */
export function referenceFace(ref: FrameReference | { face?: 1 }): CardFace {
  return ref.face === 1 ? "back" : "front";
}

export const FRAME_COLOR_KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;

export type FrameColorKey = (typeof FRAME_COLOR_KEYS)[number];

/** The ten colour pairs in printed order (TODO 4.6): the first colour is the
 *  frame's left side — the guild sequence canonicalColorSequence gives the
 *  cost pips (WU WB UB UR BR BG RG RW GW GU). */
export const TWO_COLOR_PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"] as const;

export type TwoColorPair = (typeof TWO_COLOR_PAIRS)[number];

/** A two-colour dress's pair masters (FrameProfile.twoColorMasters): the
 *  gold-split `<pair>` and the hybrid `<pair>-h`. */
export const TWO_COLOR_MASTER_KEYS = [
  ...TWO_COLOR_PAIRS,
  ...TWO_COLOR_PAIRS.map((pair) => `${pair}-h` as const),
] as const;

/** The crowned twins of the masters (TODO 4.6f, wave 2a; lib/cards/
 *  master-key.ts): a template whose legendary crown is baked into its
 *  masters (FrameProfile.crownMasters — the borderless floating crown, which
 *  erases part of the frame under it, so no overlay can draw it) has
 *  `<key>-legendary.png` beside each `<key>.png`: the seven colour keys and
 *  the pair masters of each dress it declares (`wu-legendary`,
 *  `wu-h-legendary`). */
export const LEGENDARY_MASTER_KEYS = [
  ...FRAME_COLOR_KEYS.map((key) => `${key}${LEGENDARY_MASTER_SUFFIX}` as const),
  ...TWO_COLOR_MASTER_KEYS.map((key) => `${key}${LEGENDARY_MASTER_SUFFIX}` as const),
  // …and the artifact dress's crowned twin, `a-legendary`, on a profile
  // with BOTH crowned twins and the artifact stand-in (the borderless
  // double-faced bodies, TODO 5.7: a colourless Artifact face paints `a`).
  `a${LEGENDARY_MASTER_SUFFIX}` as const,
] as const;

export type LegendaryMasterKey = (typeof LEGENDARY_MASTER_KEYS)[number];

export { LEGENDARY_MASTER_SUFFIX, baseMasterKey, isLegendaryMasterKey, legendaryMasterKey };

/** Every frame MASTER key (the file a render paints): the colour keys plus
 *  "a", the Alpha frame's colourless ARTIFACT card, which a profile paints
 *  instead of "c" for an artifact (FrameProfile.artifactMasterKeys), the
 *  two-colour pair masters (TWO_COLOR_MASTER_KEYS, painted only where a
 *  profile declares twoColorMasters and the card switched the look on), and
 *  the crowned twins (LEGENDARY_MASTER_KEYS, painted only where a profile
 *  declares crownMasters, for a Legendary card with the crown switched on).
 *  Not a colour: combos, references and the frame_reviews gate stay on
 *  FRAME_COLOR_KEYS (a pair rides its template's "m" tick, owner decision
 *  2026-09-29; a crowned twin its colour's). */
export const FRAME_MASTER_KEYS = [...FRAME_COLOR_KEYS, "a", ...TWO_COLOR_MASTER_KEYS, ...LEGENDARY_MASTER_KEYS] as const;

export type FrameMasterKey = (typeof FRAME_MASTER_KEYS)[number];

/** Every stat-plate key (`pt/{color}.png`): the colour keys, and "a" — the
 *  silver ARTIFACT plate a colourless card paints on a profile that names
 *  it (FrameProfile.colorlessPlateKey, TODO 4.25: the Universes Beyond
 *  extended-art frame, whose `c` master is the artifact frame while its grey
 *  `c` plate is the hybrid dress's), or a colourless ARTIFACT on a profile
 *  whose plate follows its type-dressed master (FrameProfile.
 *  artifactPlateKeys, TODO 4.61: the Ravnica City). A two-colour card's plate is one of the
 *  colour keys (plateKeyFor: gold-split "m", hybrid "c") — or, on a profile
 *  whose pairs paint their OWN plates (FrameProfile.pairPlates, TODO 4.15d:
 *  the 2024 futureshifted frame), the pair's master key `<pair>` /
 *  `<pair>-h` (TWO_COLOR_MASTER_KEYS); a new plate dress (4.6d's Vehicle
 *  "v") joins here, so the bake's plate path never falls back to another
 *  file than the preview's. */
export const FRAME_PLATE_KEYS = [...FRAME_COLOR_KEYS, "a", ...TWO_COLOR_MASTER_KEYS] as const;

type ReferenceRow = Record<FrameColorKey, FrameReference | null>;

type TemplateReferences = {
  note?: string;
  confirm?: boolean;
  colors: Record<string, FrameReference[] | null>;
  /** The printed references of the template's pair masters, per pair. */
  pairs?: Partial<Record<TwoColorPair, FrameReference[]>>;
};

const DATA = referencesData as Record<string, TemplateReferences>;

/** Every candidate printing for a combo, default first; empty when no real
 *  printing exists. */
export function frameReferenceOptions(
  template: string,
  colorKey: string,
): FrameReference[] {
  return DATA[template]?.colors[colorKey] ?? [];
}

/** The printings a template's pair master `pair` is judged against (TODO
 *  4.56), the best-registered first; empty when the template lists none. */
export function framePairReferenceOptions(template: string, pair: TwoColorPair): FrameReference[] {
  return DATA[template]?.pairs?.[pair] ?? [];
}

/** The registry default (first option) per template × colour. */
export const FRAME_REFERENCES: Record<FrameTemplate, ReferenceRow> =
  Object.fromEntries(
    FRAME_TEMPLATE_VALUES.map((template) => [
      template,
      Object.fromEntries(
        FRAME_COLOR_KEYS.map((key) => [
          key,
          frameReferenceOptions(template, key)[0] ?? null,
        ]),
      ) as ReferenceRow,
    ]),
  ) as Record<FrameTemplate, ReferenceRow>;

/** Curator notes for a template and whether its family needs a human eye
 *  on the thumbnail before trusting the reference. */
export function frameReferenceNote(template: string): {
  note: string | null;
  confirm: boolean;
} {
  const entry = DATA[template];
  return { note: entry?.note ?? null, confirm: entry?.confirm === true };
}

/** A registry option by id — the validation behind `?ref=` so the compare
 *  page only ever renders printings the registry lists for that combo. */
export function findFrameReference(
  template: string,
  colorKey: string,
  scryfallId: string | null | undefined,
): FrameReference | null {
  if (!scryfallId) return null;
  return (
    frameReferenceOptions(template, colorKey).find(
      (ref) => ref.scryfallId === scryfallId,
    ) ?? null
  );
}

/** Human caveat for a reference's scan quality, or null when ideal. */
export function referenceTierLabel(ref: FrameReference | null | undefined): string | null {
  if (!ref?.tier) return null;
  return ref.tier === 1
    ? "only a low-resolution scan exists for this printing"
    : "foil-only or promo printing — scans of foils distort";
}

/** Thumbnail URL for a reference — Scryfall's CDN shards by the id's first
 *  two characters, so the URL is constructible without an API call. The CDN
 *  has no rate limits. `face` picks the printing's `/front/` or `/back/`
 *  scan (TODO 5.0b; a back body's rows show the back): the entry's own
 *  face by default, the template's for an admin-pinned printing
 *  (lib/cards/dfc.ts faceUnderTest). */
export function referenceThumbUrl(ref: FrameReference, face: CardFace = referenceFace(ref)): string {
  return `https://cards.scryfall.io/normal/${face}/${ref.scryfallId[0]}/${ref.scryfallId[1]}/${ref.scryfallId}.jpg`;
}

/** Stable key for a (template, color) combination — used by the review
 *  table, the availability set, and the compare tool's URLs. */
export function frameComboKey(template: string, colorKey: string): string {
  return `${template}/${colorKey}`;
}

// ---------------------------------------------------------------------------
// Sample content for combos with NO real printing (a white, black or green
// split, colorless adventures, …): the compare tool still renders our frame with
// era-plausible placeholder content so geometry can be eyeballed.
// ---------------------------------------------------------------------------

const SAMPLE_COLOR_IDENTITY: Record<FrameColorKey, string[]> = {
  w: ["white"],
  u: ["blue"],
  b: ["black"],
  r: ["red"],
  g: ["green"],
  c: ["colorless"],
  m: ["white", "blue"],
};

const SAMPLE_COST: Record<FrameColorKey, string> = {
  w: "{2}{W}",
  u: "{2}{U}",
  b: "{2}{B}",
  r: "{2}{R}",
  g: "{2}{G}",
  c: "{3}",
  m: "{1}{W}{U}",
};

/** Placeholder second-face content for the frames that paint one inline —
 *  without it the compare view shows an empty adventure page / bottom half,
 *  which is exactly the geometry those frames exist to verify. */
function sampleBackFace(template: FrameTemplate, colorKey: FrameColorKey) {
  switch (template) {
    case "adventure":
      return {
        title: "Sample Adventure",
        cost: SAMPLE_COST[colorKey],
        card_type: "instant",
        subtypes: ["Adventure"],
        rules_text: "Sample adventure text on the storybook page.",
      };
    case "prepare":
    // …and its extended-art dress (TODO 4.27b): the same page.
    case "extendedartprepare":
      return {
        title: "Sample Spell",
        cost: SAMPLE_COST[colorKey],
        card_type: "sorcery",
        rules_text: "Sample spell text on the page.",
      };
    // The Omen frame (TODO 4.27): the spell on the left-hand page.
    case "omen":
      return {
        title: "Sample Omen",
        cost: SAMPLE_COST[colorKey],
        card_type: "sorcery",
        subtypes: ["Omen"],
        rules_text: "Sample Omen text on the page. (Then shuffle this card into its owner's library.)",
      };
    case "flip":
      return {
        title: "Sample, Flipped",
        card_type: "creature",
        subtypes: ["Sample"],
        rules_text: "Sample text for the flipped half.",
        power: "4",
        toughness: "4",
      };
    case "split":
      return {
        title: "Sample Half",
        cost: SAMPLE_COST[colorKey],
        card_type: "instant",
        rules_text: "Sample text for the right half.",
      };
    // The split frame's fuse dress (TODO 4.7's fuse): each half ends with the
    // Fuse line, as Oracle's does — the bar prints it once.
    case "fuse":
      return {
        title: "Sample Half",
        cost: SAMPLE_COST[colorKey],
        card_type: "instant",
        rules_text: `Sample text for the right half.\n${FUSE_LINE_TEXT}`,
      };
    case "aftermath":
      return {
        title: "Sample Half",
        cost: SAMPLE_COST[colorKey],
        card_type: "sorcery",
        rules_text: "Sample text for the sideways half.",
      };
    // The Room's right door (TODO 4.27): an enchantment door of its own.
    case "room":
    case "m15borderlessroom":
      return {
        title: "Sample Door",
        cost: SAMPLE_COST[colorKey],
        card_type: "enchantment",
        subtypes: ["Room"],
        rules_text: "Sample text for the right door.",
      };
    default:
      return null;
  }
}

/** Placeholder CardPreviewData-shaped content for a (template, color) combo
 *  without a real reference. Kept schema-free (plain object) so this module
 *  stays client-safe; the page casts it where CardPreviewData is expected. */
// The reference scans for the land templates are BASIC lands (big centered
// mana symbol, no rules text) — the sample must match or the compare reads
// as broken. Multicolor land references are nonbasic (Command Tower), so
// "m" keeps sample rules text.

/** The dungeon sample's rooms: a 1-2-1 map (PipGlyph's own words). */
export const DUNGEON_SAMPLE_ROOMS = [
  "Sample Gate — Scry 1. (Leads to: West Hall, East Hall)",
  "West Hall — Draw a card. (Leads to: Sample Vault)",
  "East Hall — Each opponent loses 1 life. (Leads to: Sample Vault)",
  "Sample Vault — Create a Treasure token.",
].join("\n");

/** The sample's frame style: the template, with the collector line switched
 *  on where the template has its slot (TODO 4.9b: the walk-through and the
 *  compare tool show the line a new card prints). */
function sampleFrameStyle(template: FrameTemplate): { template: FrameTemplate; collector?: "2023" } {
  return (COLLECTOR_TEMPLATES as readonly string[]).includes(template)
    ? { template, collector: "2023" }
    : { template };
}

export function sampleFramePreview(template: FrameTemplate, colorKey: FrameColorKey) {
  const isLand = template.endsWith("land");
  const isToken = template.includes("token");
  // (…and its tall twin, TODO 4.7's tall walker: four rows, so the walk
  // stays on the box it verifies — the rows pick it.)
  // (The Tarkir ghostfire walker's two heights too, TODO 4.5b b3.)
  const isPwTall = template === "m15pwtall" || template === "tarkirghostfirepwtall";
  const isPw = template === "m15pw" || template === "tarkirghostfirepw" || isPwTall;
  const isBattle = template === "battle";
  // Split/aftermath halves are spells — a 3/3 creature front would hide the
  // very geometry (no P/T, spell type line) the frame is verified for.
  const isSpellHalf = template === "split" || template === "fuse" || template === "aftermath";
  const isFuse = template === "fuse";
  const basicName = isLand ? basicLandNameForColorKey(colorKey) : null;
  if (isLand && basicName) {
    return {
      title: basicName,
      cost: null,
      cardType: "land",
      supertype: "Basic",
      subtypes: [basicName],
      rarity: "common",
      colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
      rulesText: null,
      flavorText: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: sampleFrameStyle(template),
    };
  }
  // A dungeon sample is a dungeon (TODO 4.86): PipGlyph's own four rooms in
  // the room grammar (lib/cards/dungeon.ts), colourless, on the row's STONE
  // — the colour key is its tone (stone c, slate u, moss g, amethyst b), so
  // each row draws its own master and floor.
  if (template === "dungeon") {
    const tone = dungeonToneForKey(colorKey);
    return {
      title: "Sample Dungeon",
      cost: null,
      cardType: "dungeon",
      supertype: null,
      subtypes: [],
      rarity: "common",
      colorIdentity: ["colorless"],
      rulesText: DUNGEON_SAMPLE_ROOMS,
      flavorText: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: { ...sampleFrameStyle(template), ...(tone && tone !== DEFAULT_DUNGEON_TONE ? { dungeonTone: tone } : {}) },
    };
  }
  // An emblem sample is an emblem (TODO 6.23 / 4.52): the walker's name, no
  // cost, types or stats, and one centred rules line — what the frame is
  // verified for. Its master is the same silver frame in every key.
  if (template === "emblem") {
    return {
      title: "Sample Walker",
      cost: null,
      cardType: "emblem",
      supertype: null,
      subtypes: [],
      rarity: "common",
      colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
      rulesText: "Creatures you control get +1/+1.",
      flavorText: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: sampleFrameStyle(template),
    };
  }
  // A saga creature sample is a saga creature (TODO 4.5d): the reminder in
  // its band, three chapters on the rail, an ability in the second box and
  // a P/T — the pieces the body is verified for.
  if (template === "sagacreature") {
    return {
      title: "Summon: Sample",
      cost: SAMPLE_COST[colorKey],
      cardType: "enchantment",
      supertype: "Creature",
      subtypes: ["Saga", "Sample"],
      rarity: "rare",
      colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
      rulesText:
        "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Sample chapter text.\nII — A second chapter, long enough to take two lines.\nIII — The last chapter's text.\nFlying",
      flavorText: null,
      power: "3",
      toughness: "3",
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: sampleFrameStyle(template),
    };
  }
  // A Class sample is a Class and a Case sample a Case (TODO 4.5e; their
  // textured looks too, PR 3): the reminder, three levels with their costs,
  // or the Case's text, To solve and Solved — the pieces each frame is
  // verified for; no P/T, no flavour. (By name: this module never reads the
  // profiles — a test's mocked profile module imports it.)
  const classSample = CLASS_SAMPLE_TEMPLATES[template];
  if (classSample) {
    const isClass = classSample === "levels";
    const symbol = SAMPLE_COST[colorKey].match(/\{[WUBRG]\}/)?.[0] ?? "{1}";
    return {
      title: isClass ? "Sample Class" : "Case of the Sample",
      cost: SAMPLE_COST[colorKey],
      cardType: "enchantment",
      supertype: null,
      subtypes: [isClass ? "Class" : "Case"],
      rarity: "uncommon",
      colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
      rulesText:
        isClass
          ? `${CLASS_REMINDER}\nSample text for level 1.\n{2}${symbol}: Level 2\nSample text for level 2, long enough to take two lines.\n{4}${symbol}: Level 3\nSample text for level 3.`
          : `When this Case enters, sample text.\nTo solve — A sample condition. ${CASE_SOLVE_REMINDER}\nSolved — Sample text for the solved Case.`,
      flavorText: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: sampleFrameStyle(template),
    };
  }
  // A Room sample is a Room (TODO 4.27): an "Enchantment — Room" door on
  // each side — no P/T, no flavour (no Room prints one); the band prints
  // the frame's own reminder.
  if (template === "room" || template === "m15borderlessroom") {
    return {
      title: "Sample Room",
      cost: SAMPLE_COST[colorKey],
      cardType: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      rarity: "rare",
      colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
      rulesText: "When you unlock this door, sample text sized to fill the left door's box.",
      flavorText: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artistCredit: "Sample Artist",
      artUrl: null,
      frameStyle: sampleFrameStyle(template),
    };
  }
  return {
    title: "Sample Card",
    cost: isLand ? null : SAMPLE_COST[colorKey],
    cardType: isLand
      ? "land"
      : isToken
        ? "token"
        : isPw
          ? "planeswalker"
          : isBattle
            ? "battle"
            : template === "aftermath"
              ? "sorcery"
              : isSpellHalf
                ? "instant"
                : "creature",
    // A token sample is a creature token of its frame's own type words
    // (TODO 3b.15): a token prints its P/T only with "Creature", and the
    // Artifact word is what keeps a walk on the artifact token frame — the
    // creator's frame follows the words. Without them the walk-through of
    // the colours no printing covers (m15token/m, m15tokenartifact
    // w/b/r/g/m) showed no P/T plate and landed on the plain token frame.
    supertype: isToken ? (template.includes("artifact") ? "Artifact Creature" : "Creature") : null,
    subtypes: isLand || isPw || isSpellHalf ? [] : ["Sample"],
    rarity: "rare",
    colorIdentity: SAMPLE_COLOR_IDENTITY[colorKey],
    rulesText: isPwTall
      ? "Sample static ability for the first row.\n+1: Draw a card.\n-2: Sample text for the middle row.\n-7: A longer emblem line to fill the last row."
      : isPw
      ? "+1: Draw a card.\n-2: Sample text for the middle row.\n-7: A longer emblem line to fill the last row."
      : isFuse
        ? `Sample ability text sized to fill the rules box.\n${FUSE_LINE_TEXT}`
        : "Sample ability text sized to fill the rules box.\nSecond line for spacing.",
    flavorText: isLand || isPw || isBattle || isFuse ? null : "Placeholder flavor line.",
    power: !isLand && !isPw && !isBattle && !isSpellHalf ? "3" : null,
    toughness: !isLand && !isPw && !isBattle && !isSpellHalf ? "3" : null,
    loyalty: isPw ? "4" : null,
    defense: isBattle ? "5" : null,
    artistCredit: "Sample Artist",
    artUrl: null,
    frameStyle: sampleFrameStyle(template),
    backFace: sampleBackFace(template, colorKey),
  };
}
