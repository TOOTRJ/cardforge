import { AI_TEXT_FIELD_KEYS } from "@/lib/cards/ai-provenance-keys";
import { STATION_MAX_THRESHOLD, STATION_MAX_TIERS, STATION_ROW_MAX_CHARS } from "@/lib/cards/station";
import { z } from "zod";
import { isWatermarkPresetKey } from "@/lib/cards/watermark";
import { COLLECTOR_SWITCH_VALUES } from "@/lib/cards/collector-line";
import { HOLO_STAMP_SWITCH_VALUES } from "@/lib/cards/holo-stamp";
import { SAVED_DFC_ICON_FAMILY_VALUES } from "@/lib/cards/walker-faces";
import {
  CARD_LANG_VALUES,
  COLLECTOR_NUMBER_MAX,
  COLLECTOR_NUMBER_PATTERN,
  SET_CODE_MAX,
  SET_CODE_MIN,
  SET_CODE_PATTERN,
} from "@/lib/cards/collector-fields";
import { LEGACY_SUPABASE_HOSTS } from "@/lib/media/storage-hosts";
import {
  CARD_FINISH_VALUES,
  CARD_TYPE_VALUES,
  COLOR_IDENTITY_VALUES,
  RULES_ALIGN_VALUES,
  CARD_BORDER_VALUES,
  FRAME_TEMPLATE_VALUES,
  RARITY_VALUES,
  RETIRED_CARD_FINISHES,
  RETIRED_FRAME_TEMPLATES,
  VISIBILITY_VALUES,
  type DfcIconFamily,
} from "@/types/card";
import { DUNGEON_TONE_VALUES } from "@/lib/cards/dungeon";

/** The families a save takes, as a zod enum's tuple (lib/cards/walker-faces.ts). */
const SAVED_DFC_ICON_FAMILIES = SAVED_DFC_ICON_FAMILY_VALUES as unknown as [DfcIconFamily, ...DfcIconFamily[]];

// ---------------------------------------------------------------------------
// Primitive field schemas — mirror the cards table check constraints from
// supabase/migrations/0003_card_data_model.sql exactly. Every constraint here
// has a matching one in the DB; the DB is the source of truth.
// ---------------------------------------------------------------------------

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const optionalEmptyString = (schema: z.ZodType<string>) =>
  schema
    .optional()
    .or(z.literal("").transform(() => undefined));

/** Blocks javascript:/data:/etc. — image URLs must be https, or http only
 *  for the local Supabase stack (127.0.0.1/localhost storage URLs in dev).
 *  The loopback allowance is gated to non-production so a user can't store a
 *  `http://127.0.0.1/…` value that a server-side fetch (OG bake, AI art
 *  refetch) would then request in prod. */
export const isSafeImageUrl = (value: string): boolean =>
  value.startsWith("https://") ||
  (process.env.NODE_ENV !== "production" &&
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(value));

/** Hosts the SERVER is allowed to fetch image bytes from (OG data-URI bake,
 *  AI parent-art refetch). A stored `*_url` is user-influenced, so fetching it
 *  server-side is an SSRF sink — restrict to our storage bucket + Scryfall's
 *  CDN (plus loopback in dev for the local stack). Everything else — internal
 *  services, cloud metadata endpoints, arbitrary hosts — is refused. */
/** Storage hosts this project has EVER minted public URLs on — see
 *  lib/media/storage-hosts.ts (client-safe; re-exported here for the
 *  existing importers). */
export { LEGACY_SUPABASE_HOSTS };

function allowedServerImageFetchHosts(): Set<string> {
  const hosts = new Set<string>(["cards.scryfall.io", "api.scryfall.com", ...LEGACY_SUPABASE_HOSTS]);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    try {
      hosts.add(new URL(supabaseUrl).host);
    } catch {
      /* misconfigured env — fall through with just the Scryfall hosts */
    }
  }
  return hosts;
}

export function isAllowedServerImageFetchUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const devLoopback =
    process.env.NODE_ENV !== "production" &&
    url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if (url.protocol !== "https:" && !devLoopback) return false;
  return devLoopback || allowedServerImageFetchHosts().has(url.host);
}

/** A card title's (and a second face's) maximum length — the DB's
 *  `cards_title_length` CHECK (migration 0122, TODO 1.12). 150, not 120, so
 *  the longest printed name imports: Unhinged #107's "Our Market Research
 *  Shows That Players Like Really Long Card Names…" is 141 characters. Deck,
 *  challenge and news titles keep their own 120. */
export const CARD_TITLE_MAX = 150;
const CARD_TITLE_MAX_MESSAGE = `Title must be ${CARD_TITLE_MAX} characters or fewer.`;

export const cardTitleSchema = z
  .string()
  .trim()
  .min(1, "Title is required.")
  .max(CARD_TITLE_MAX, CARD_TITLE_MAX_MESSAGE);

/** A card's nickname (cards.nickname, migration 0141; TODO 6.3): the name
 *  printed in the title bar over the card's own. Optional; the DB CHECK
 *  (cards_nickname_length) says 1–150 and never blank — an empty field is
 *  NULL (BLANK_IS_NULL_TEXTS). */
export const CARD_NICKNAME_MAX = CARD_TITLE_MAX;
export const cardNicknameSchema = z
  .string()
  .trim()
  .max(CARD_NICKNAME_MAX, `Nickname must be ${CARD_NICKNAME_MAX} characters or fewer.`);

/** Italic text's display twins (migration 0219, lib/cards/text-markup.ts):
 *  the name / the subtypes (joined with spaces) WITH their `*…*` spans.
 *  The lengths are the DB CHECKs' (a span adds two stars). WHAT a twin may
 *  hold — a span, and the column's words exactly — is the actions' rule
 *  (lib/cards/markup-twins.ts: a stale twin is dropped, never refused). */
export const CARD_TITLE_MARKUP_MAX = 240;
export const cardTitleMarkupSchema = z
  .string()
  .trim()
  .max(CARD_TITLE_MARKUP_MAX, `The styled name must be ${CARD_TITLE_MARKUP_MAX} characters or fewer.`);
export const CARD_PRINTED_SUBTYPES_MAX = 600;
export const cardPrintedSubtypesSchema = z
  .string()
  .trim()
  .max(CARD_PRINTED_SUBTYPES_MAX, `The styled subtypes must be ${CARD_PRINTED_SUBTYPES_MAX} characters or fewer.`);

export const cardSlugSchema = z
  .string()
  .trim()
  .min(1, "Slug is required.")
  .max(80, "Slug must be 80 characters or fewer.")
  .regex(
    SLUG_PATTERN,
    "Slug must use lowercase letters, numbers, and hyphens (no leading/trailing hyphen).",
  );

/** A cost's longest string ("{2}{W/U}" is 8) — the cost picker stops adding
 *  at it (components/cards/mana-cost-picker.tsx). */
export const CARD_COST_MAX = 64;

export const cardCostSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(CARD_COST_MAX, `Cost must be ${CARD_COST_MAX} characters or fewer.`),
);

export const cardSupertypeSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(64, "Supertype must be 64 characters or fewer."),
);

/** The Types field as typed (cards.printed_types, migration 0137; TODO
 *  3b.16): the words printed left of the type line's dash. NOT emptied to
 *  undefined like the other optional texts — "" is a maker who cleared the
 *  field (the subtypes print alone); null / omitted = the line is built
 *  from the supertype and the card type. 80 = PRINTED_TYPES_MAX
 *  (lib/cards/type-line-field.ts) = the DB CHECK. */
export const cardPrintedTypesSchema = z
  .string()
  .trim()
  .max(80, "The type line must be 80 characters or fewer.");

export const cardRulesTextSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(4000, "Rules text must be 4000 characters or fewer."),
);

export const cardFlavorTextSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(1000, "Flavor text must be 1000 characters or fewer."),
);

export const cardStatStringSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(16, "Value must be 16 characters or fewer."),
);

export const cardArtistCreditSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(120, "Artist credit must be 120 characters or fewer."),
);

export const cardArtUrlSchema = optionalEmptyString(
  z
    .string()
    .trim()
    .max(2048, "Art URL must be 2048 characters or fewer.")
    .url("Art URL must be a valid URL.")
    .refine(isSafeImageUrl, "Art URL must be an https:// URL."),
);

// ⚠️ zod materializes .default() values even through .partial() — an omitted
// key comes out of parsing as the default, NOT undefined. On the update
// path that turns a partial payload into a destructive wipe of every
// defaulted column (bit us live 2026-07-10: the AI paint-and-publish
// update erased color_identity/subtypes on every generated card). Each
// defaulted schema below therefore keeps a default-FREE base that
// updateCardSchema uses, and only createCardSchema sees the defaults.

const cardSubtypesBaseSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Subtype cannot be empty.")
      .max(40, "Each subtype must be 40 characters or fewer."),
  )
  .max(10, "A card can have up to 10 subtypes.");

const cardSubtypesSchema = cardSubtypesBaseSchema.default([]);

// Freeform discovery tags. Normalized to lowercase alphanumeric + spaces/hyphens,
// deduped, ≤30 chars each, ≤12 total — matching the DB cardinality check (0034).
function normalizeTags(tags: string[]): string[] {
  return Array.from(
    new Set(
      tags
        .map((tag) =>
          tag
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, "")
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter((tag) => tag.length > 0 && tag.length <= 30),
    ),
  ).slice(0, 12);
}

const cardTagsBaseSchema = z.array(z.string()).transform(normalizeTags);

// The collector fields (migration 0133, TODO 4.9a) — each mirrors its CHECK
// through lib/cards/collector-fields.ts (tests/unit/db/card-collector-
// fields-migration.test.ts holds the two together). `null` clears; `undefined`
// leaves the column alone on update.
/** cards_set_code_format: the PRINTED set code, upper-cased before the
 *  check so "dmu" stores as "DMU". */
export const cardSetCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    SET_CODE_PATTERN,
    `Set code must be ${SET_CODE_MIN}–${SET_CODE_MAX} letters or digits.`,
  )
  .nullable()
  .optional();
/** cards_collector_number_format: 1–12 of digits, letters, ★, †, / and -. */
export const cardCollectorNumberSchema = z
  .string()
  .trim()
  .min(1, "Collector number can't be blank.")
  .max(COLLECTOR_NUMBER_MAX, `Collector number must be ${COLLECTOR_NUMBER_MAX} characters or fewer.`)
  .regex(COLLECTOR_NUMBER_PATTERN, "Collector number can use digits, letters, ★, †, / and - only.")
  .nullable()
  .optional();
/** cards_lang_valid: one of Scryfall's 18 language codes. The column is NOT
 *  NULL (default 'en'), so there is no `null`: omitted leaves it alone. */
export const cardLangSchema = z.enum(CARD_LANG_VALUES).optional();

export const cardTagsSchema = z
  .array(z.string())
  .default([])
  .transform(normalizeTags);

const cardColorIdentityBaseSchema = z
  .array(z.enum(COLOR_IDENTITY_VALUES))
  .max(7, "Color identity has at most 7 values.");

const cardColorIdentitySchema = cardColorIdentityBaseSchema.default([]);

const cardRaritySchema = z.enum(RARITY_VALUES).optional();
const cardTypeSchema = z.enum(CARD_TYPE_VALUES).optional();

const cardVisibilityBaseSchema = z.enum(VISIBILITY_VALUES);
const cardVisibilitySchema = cardVisibilityBaseSchema.default("private");

const artPositionBaseSchema = z
  .object({
    focalX: z.number().min(0).max(1).optional(),
    focalY: z.number().min(0).max(1).optional(),
    scale: z.number().min(0.1).max(4).optional(),
    // Legacy key: accepted (two old rows carry rotation: 0) but never rendered
    // — it is not part of ArtPosition (types/card.ts).
    rotation: z.number().min(-180).max(180).optional(),
  })
  .strict();

const artPositionSchema = artPositionBaseSchema.default({});

// A retired finish (RETIRED_CARD_FINISHES, migration 0119) reads as the
// finish that draws the same pixels, so an old draft or remix never fails to
// parse; anything else unknown is still refused.
const cardFinishSchema = z.preprocess(
  (value) =>
    typeof value === "string" ? (RETIRED_CARD_FINISHES.get(value) ?? value) : value,
  z.enum(CARD_FINISH_VALUES),
);

// A retired template (RETIRED_FRAME_TEMPLATES, TODO 4.54) reads as the frame
// that replaced it, so an old draft, a stale tab or a remix of an unmigrated
// row never fails to parse — and never falls to the default creature frame.
// The field alone can't see the card's text, so this is the BARE frame —
// the last line of defence, not the save path: createCardAction rewrites a
// payload that names a retired value to the frame its own text asks for
// BEFORE it parses (withRetiredFrameTemplate, lib/cards/card-display.ts),
// and the creator's own load (lib/creator/card-fields.ts) has already picked
// the text-box frame for a stored card with text. What still lands here is
// an update patch that names the retired value itself (never sent by the
// creator) — and the bare token frame still prints its text, on its scrim.
// Anything else unknown is still refused.
const frameTemplateSchema = z.preprocess(
  (value) =>
    typeof value === "string" ? (RETIRED_FRAME_TEMPLATES.get(value)?.bare ?? value) : value,
  z.enum(FRAME_TEMPLATE_VALUES),
);

// The per-card anatomy switches (lib/cards/anatomy.ts; TODO 4.6.0): the
// legendary crown and the two-colour frame are ADDITIONS, opt-in per card
// (owner rule 2026-09-29). Booleans only; absent = off. No DB CHECK exists on
// frame_style, so the schema is the one gate.
const frameStyleBaseSchema = z
  .object({
    finish: cardFinishSchema.optional(),
    template: frameTemplateSchema.optional(),
    crown: z.boolean().optional(),
    twoColor: z.boolean().optional(),
    // The collector line's switches (TODO 4.9b, lib/cards/collector-line.ts):
    // a printed style, the owner's explicit "off", or absent (a stored card
    // from before the line); the foil-printing ★ is `true` or absent.
    collector: z.enum(COLLECTOR_SWITCH_VALUES).optional(),
    star: z.literal(true).optional(),
    // The holofoil stamp's switch (TODO 4.9c, lib/cards/holo-stamp.ts):
    // "auto" (rares and mythics; every rarity on a triangle frame), "oval" /
    // "triangle" (always), "none", or
    // absent (a card from before the stamp).
    stamp: z.enum(HOLO_STAMP_SWITCH_VALUES).optional(),
    // The transform icon family (TODO 5.0a, lib/cards/dfc.ts): one of the
    // families a save takes (SAVED_DFC_ICON_FAMILY_VALUES — the six, the
    // spark since the walker faces' editor, TODO 5.13d:
    // lib/cards/walker-faces.ts) or absent. The save drops it on any
    // template that is not a transform front body (normalizeAnatomy).
    dfcIcon: z.enum(SAVED_DFC_ICON_FAMILIES).optional(),
    // The rules text's alignment (TODO 4.21e, FrameProfile.rulesAlignSwitch):
    // the form's "left" or "center". The save stores "center" only, and only
    // on a template that offers the choice (normalizeAnatomy).
    rulesAlign: z.enum(RULES_ALIGN_VALUES).optional(),
    // The border (TODO 4.30 FrameProfile.whiteBorder, 4.69 goldBorder, 4.78
    // silverBorder): the form's "black", "white", "gold" or "silver". The
    // save stores a colour only, and only on a template that draws it
    // (normalizeAnatomy).
    border: z.enum(CARD_BORDER_VALUES).optional(),
    // CARDNAME / `~` (TODO 6.2): "literal" only on a card migration 0142
    // flagged (a remix of one keeps its parent's look); absent = the name.
    selfName: z.literal("literal").optional(),
    // Italic text (migration 0219): "literal" only on a card the migration
    // flagged (a remix of one keeps its parent's look); absent — or
    // "italic", which a save of THIS code stamps on a card whose rules
    // areas / Types words hold a span (withItalicStamp), so 0219 skips it —
    // = spans switch their words' style.
    markup: z.enum(["literal", "italic"]).optional(),
    // Each part in its own colour (TODO 4.26): the save keeps it only on a
    // template that draws a seam or a page (normalizeAnatomy).
    partColor: z.boolean().optional(),
    // …and the first part's own frame colour (M2: the card's colour stays
    // the whole card's), colour words; kept only on a seam frame.
    firstPartColor: z.array(z.enum(COLOR_IDENTITY_VALUES)).min(1).max(5).optional(),
    // A two-colour Expedition's plain-land frame (TODO 4.11): frame data,
    // kept only on a frame that declares the stand-in (normalizeAnatomy).
    plainLandMaster: z.literal(true).optional(),
    // The borderless nickname plate (TODO 6.3a): on or off; the save keeps
    // it only on a frame that declares the floating plate (normalizeAnatomy).
    nicknamePlate: z.boolean().optional(),
    // The List's stamp (TODO 4.76, FrameProfile.listStamp): on or off; the
    // save stores `true` only, and only on a frame that declares the stamp
    // (normalizeAnatomy).
    listStamp: z.boolean().optional(),
    // The dungeon's stone (TODO 4.86, lib/cards/dungeon.ts): one of the four
    // tones; the save stores a tone other than stone only, and only on the
    // dungeon frame (normalizeAnatomy).
    dungeonTone: z.enum(DUNGEON_TONE_VALUES).optional(),
  })
  .strict();

export const frameStyleSchema = frameStyleBaseSchema.default({});

const pairColorSchema = z.enum(["white", "blue", "black", "red", "green"]);

/**
 * An EDIT's change to the anatomy switches (updateCardAction). Edits never
 * send frame_style — the frame, finish and colour are locked structure
 * (lib/creator/revise.ts) — so the switches travel on their own key and the
 * action merges them over the STORED frame_style. `pair` confirms the colour
 * pair of a stored "multicolor" card when its owner switches the two-colour
 * frame on (owner decision 2026-09-29: pre-filled from the cost, never
 * derived at render); the action accepts it only as a refinement of a
 * multicolour identity that names no other colour.
 */
export const frameAnatomyPatchSchema = z
  .object({
    crown: z.boolean().optional(),
    twoColor: z.boolean().optional(),
    // The collector line (TODO 4.9b): a style or the owner's "off"; the ★
    // flag — `false` takes a stored `true` off (the stored key is `true` or
    // absent).
    collector: z.enum(COLLECTOR_SWITCH_VALUES).optional(),
    star: z.boolean().optional(),
    // The holofoil stamp (TODO 4.9c): "auto", "oval", "triangle" or "none".
    stamp: z.enum(HOLO_STAMP_SWITCH_VALUES).optional(),
    // The transform icon family (TODO 5.0a): a family only — there is no
    // "off" (a transform card always wears one); the save drops it off any
    // template that is not a transform front body. The saved ones, as the
    // create's (the spark since the walker faces' editor, TODO 5.13d).
    dfcIcon: z.enum(SAVED_DFC_ICON_FAMILIES).optional(),
    // The rules text's alignment (TODO 4.21e): "center", or "left" to take
    // a stored "center" off.
    rulesAlign: z.enum(RULES_ALIGN_VALUES).optional(),
    // The border (TODO 4.30, 4.69, 4.78): "white", "gold" or "silver", or
    // "black" to take a stored colour off.
    border: z.enum(CARD_BORDER_VALUES).optional(),
    // CARDNAME / `~` (TODO 6.2): "name" takes a stored "literal" off — the
    // card's `~` then draws as its name. Nothing switches it back on.
    selfName: z.literal("name").optional(),
    // Italic text (migration 0219): "italic" takes a stored "literal" off —
    // the card's spans then switch their words' style. Nothing switches it
    // back on.
    markup: z.literal("italic").optional(),
    // Each part in its own colour (TODO 4.26): on or off.
    partColor: z.boolean().optional(),
    // The borderless nickname plate (TODO 6.3a): on or off.
    nicknamePlate: z.boolean().optional(),
    // The List's stamp (TODO 4.76): `true`, or `false` to take a stored one
    // off.
    listStamp: z.boolean().optional(),
    // The dungeon's stone (TODO 4.86): a tone, or "stone" to take a stored
    // one off; the card action gates the new tone's master (frameGateColors).
    dungeonTone: z.enum(DUNGEON_TONE_VALUES).optional(),
    pair: z
      .tuple([pairColorSchema, pairColorSchema])
      .refine(([a, b]) => a !== b, "Pick two different colours.")
      .optional(),
  })
  .strict()
  .refine((patch) => !patch.pair || patch.twoColor === true, {
    message: "A colour pair comes with the two-colour frame switched on.",
    path: ["pair"],
  });

const uuidSchema = z.string().uuid("Must be a valid UUID.");

// ---------------------------------------------------------------------------
// Back-face schema (Phase 11 chunk 10; the back's own body since TODO 5.0a)
//
// Same field shape as the front face, minus the shared/cross-face fields
// (rarity, finish, the set symbol, the collector fields, the anatomy
// switches, visibility, slug, owner, etc.) — those live on the front-card
// row and apply to both faces — plus, for a double-faced card (Phase 5,
// owner decision Q1: ONE card holds both faces), the back's own BODY
// (`frame_style.template`, a back-face template) and COLOUR
// (`color_identity`). Both absent on a LEGACY back (the 8 imported DFCs,
// every inline layout's second panel): the back draws on the front's
// template and colour, as it always has. No DB CHECK exists on the jsonb
// (0015 / 0041 by design), so this schema is the one gate; the actions add
// the structural rule (lib/cards/dfc.ts backBodyError: a body only under a
// front that has a back face, and only a back body — none exists until
// 5.1a).
//
// The title may be empty HERE: a private draft may keep an unnamed second
// face, and whether a save needs the name depends on the card's visibility
// (lib/cards/second-face-name.ts — TODO 3b.5), which the card actions gate
// on the row as it will be stored. Everything else is optional and follows
// the same length/format rules as the front.
// ---------------------------------------------------------------------------

const backFaceTitleSchema = z
  .string()
  .trim()
  .max(CARD_TITLE_MAX, CARD_TITLE_MAX_MESSAGE);

/** A back face's body: the template alone (the finish, the switches and the
 *  rest of FrameStyle are the card's). Any template name passes HERE — the
 *  structural rule (a back body under a DFC front) is the actions'
 *  (lib/cards/dfc.ts), which keeps this module free of the profiles. */
const backBodySchema = z.enum(FRAME_TEMPLATE_VALUES);

export const backFaceSchema = z
  .object({
    title: backFaceTitleSchema,
    // The face's OWN nickname (TODO 6.3b): the front's rule (1–150, never
    // blank) — an emptied field is no key at all, so a back without one is
    // stored as it always was.
    nickname: cardNicknameSchema.transform((value) => value || undefined).optional(),
    cost: cardCostSchema,
    card_type: cardTypeSchema,
    supertype: cardSupertypeSchema,
    printed_types: cardPrintedTypesSchema.optional(),
    subtypes: cardSubtypesSchema,
    // The face's italic name / subtypes (display twins, migration 0219).
    title_markup: cardTitleMarkupSchema.optional(),
    printed_subtypes: cardPrintedSubtypesSchema.optional(),
    rules_text: cardRulesTextSchema,
    flavor_text: cardFlavorTextSchema,
    power: cardStatStringSchema,
    toughness: cardStatStringSchema,
    loyalty: cardStatStringSchema,
    defense: cardStatStringSchema,
    artist_credit: cardArtistCreditSchema,
    art_url: cardArtUrlSchema,
    art_position: artPositionSchema,
    frame_style: z.object({ template: backBodySchema }).strict().optional(),
    color_identity: cardColorIdentityBaseSchema.optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Structured face content (cards.face_content, migration 0050) — loyalty
// ability rows / saga chapters as data. Bounds match real cards: loyalty
// rows run 1–6 (WAR uncommons = 1, Urza PW = 6), saga chapters 1–6
// (The Night of the Doctor = 2, Long List of the Ents = I–VI).
// ---------------------------------------------------------------------------

// "+1" | "-3" | "0" | "X" | "-X" — accepts the U+2212 minus Scryfall oracle
// text uses and normalizes it to ASCII so the stored form matches what
// parseLoyaltyAbilities emits (the Satori bake's fonts lack U+2212).
// Exported so the creator's client-side form schema (lib/creator/
// form-schema.ts) validates loyalty costs with the exact same rule.
export const loyaltyCostSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/−|–/g, "-"))
  .pipe(
    z
      .string()
      .regex(
        /^([+-]?\d{1,3}|[+-]?X|0)$/i,
        "Loyalty cost must look like +1, -3, 0, or X.",
      ),
  )
  .transform((v) => v.toUpperCase())
  .nullable();

export const faceContentSchema = z
  .object({
    v: z.literal(1),
    loyalty: z
      .object({
        abilities: z
          .array(
            z.object({
              cost: loyaltyCostSchema,
              text: z.string().trim().min(1).max(600),
            }),
          )
          .min(1)
          .max(6),
      })
      .optional(),
    saga: z
      .object({
        intro: z.string().trim().max(400).nullable().optional(),
        chapters: z
          .array(
            z.object({
              numerals: z
                .array(z.number().int().min(1).max(6))
                .min(1)
                .max(6),
              text: z.string().trim().min(1).max(600),
            }),
          )
          .min(1)
          .max(6),
      })
      .optional(),
    // The station frame's tiers (TODO 4.27a, lib/cards/station.ts): 0–3 rows
    // (a FOURTH is refused — owner round 54), thresholds 1–99 rising down
    // the card, the power / toughness on at most one of them.
    station: z
      .object({
        intro: z.string().trim().max(STATION_ROW_MAX_CHARS).nullable().optional(),
        tiers: z
          .array(
            z.object({
              threshold: z.number().int().min(1).max(STATION_MAX_THRESHOLD),
              text: z.string().trim().min(1).max(STATION_ROW_MAX_CHARS),
              pt: z.literal(true).optional(),
            }),
          )
          .max(STATION_MAX_TIERS, `A card has up to ${STATION_MAX_TIERS} tiers.`),
      })
      .refine((v) => v.tiers.filter((t) => t.pt).length <= 1, { message: "Only one tier carries the power and toughness.", path: ["tiers"] })
      .refine((v) => v.tiers.every((t, i) => i === 0 || t.threshold > v.tiers[i - 1].threshold), { message: "Tier thresholds rise down the card.", path: ["tiers"] })
      .optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Per-card design watermark (cards.watermark, migration 0050). Preset keys
// are validated against the shipped asset list once the preset library
// lands (PR 7); until then the key is a bounded string.
// ---------------------------------------------------------------------------

const watermarkCommon = {
  opacity: z.number().min(0.04).max(0.9).optional(),
  size: z.enum(["normal", "large"]).optional(),
};

const watermarkSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("mana"),
      key: z.enum(["w", "u", "b", "r", "g", "c"]),
      ...watermarkCommon,
    })
    .strict(),
  z
    .object({
      kind: z.literal("preset"),
      key: z
        .string()
        .regex(/^[a-z0-9-]{1,40}$/, "Unknown watermark preset.")
        .refine(isWatermarkPresetKey, "Unknown watermark preset."),
      ...watermarkCommon,
    })
    .strict(),
  z
    .object({
      kind: z.literal("custom"),
      url: z
        .string()
        .url()
        .max(2048)
        .refine(isSafeImageUrl, "Watermark URL must be an https:// URL."),
      ...watermarkCommon,
    })
    .strict(),
]);

// ---------------------------------------------------------------------------
// Composite schemas — the shapes server actions consume.
// ---------------------------------------------------------------------------

const baseCardSchema = z.object({
  title: cardTitleSchema,
  // The nickname (TODO 6.3). A new card stores none unless one is sent; on
  // an update `null` clears it and omitted leaves it alone.
  nickname: cardNicknameSchema.optional(),
  slug: cardSlugSchema.optional(),
  game_system_id: uuidSchema,
  cost: cardCostSchema,
  color_identity: cardColorIdentitySchema,
  supertype: cardSupertypeSchema,
  // `null` = the built line (and clears a stored text on update);
  // `undefined` leaves the column untouched on update.
  printed_types: cardPrintedTypesSchema.nullable().optional(),
  // Italic text's display twins (migration 0219): sent only when the name /
  // the subtypes hold a span (or, on an edit, when the styling changed —
  // null clears it); omitted leaves the column untouched on update.
  title_markup: cardTitleMarkupSchema.nullable().optional(),
  printed_subtypes: cardPrintedSubtypesSchema.nullable().optional(),
  card_type: cardTypeSchema,
  subtypes: cardSubtypesSchema,
  tags: cardTagsSchema,
  rarity: cardRaritySchema,
  rules_text: cardRulesTextSchema,
  flavor_text: cardFlavorTextSchema,
  power: cardStatStringSchema,
  toughness: cardStatStringSchema,
  loyalty: cardStatStringSchema,
  defense: cardStatStringSchema,
  artist_credit: cardArtistCreditSchema,
  art_url: cardArtUrlSchema,
  art_position: artPositionSchema,
  frame_style: frameStyleSchema,
  visibility: cardVisibilitySchema,
  parent_card_id: uuidSchema.optional(),
  // Optional back face (Phase 11 chunk 10). `null` clears any existing
  // back face; `undefined` (omitted) leaves it untouched on update. The
  // back_face object must validate against backFaceSchema when provided.
  back_face: backFaceSchema.nullable().optional(),
  // The retired "v2" back face — a FK to another owned card (migration
  // 0041). A double-faced card is ONE row since Phase 5 (owner decision Q1;
  // its editor is TODO 5.2), so the key stays only to CLEAR a stored link
  // (`null`) until the column drops: an old tab's save that still sends it
  // must not fail validation, and a crafted uuid is refused.
  back_card_id: z.null().optional(),
  // Scryfall provenance (Phase 11 chunk 13). Set when the card was
  // imported from Scryfall via the import dialog. UUID-shaped per
  // Scryfall's id format. `null` clears; `undefined` leaves alone.
  source_scryfall_id: uuidSchema.nullable().optional(),
  // The set this card is added to + whose symbol it displays. The action
  // denormalized a set's icon onto the card (the sets feature is gone; the
  // `null` clears the association; `undefined` leaves it untouched on update.
  // Direct set-symbol override (the Set icon step, now that the sets UI is
  // hidden): an uploaded image URL or a preset Keyrune code written straight
  // onto the card's denormalized icon columns. When provided they WIN over
  // icon is a plain card field now). `null` clears back to the default PipGlyph mark;
  // `undefined` leaves the columns untouched on update.
  set_icon_url: z
    .string()
    .trim()
    .max(2048, "Icon URL must be 2048 characters or fewer.")
    .url("Icon URL must be a valid URL.")
    .refine(isSafeImageUrl, "Icon URL must be an https:// URL.")
    .nullable()
    .optional(),
  set_icon_code: z
    .string()
    .trim()
    .max(32, "Set code must be 32 characters or fewer.")
    .regex(/^[a-z0-9]+$/, "Set code must be lowercase letters and numbers only.")
    .nullable()
    .optional(),
  // The collector fields (migration 0133, TODO 4.9a): the PRINTED set code
  // (beside the Keyrune code above, never derived from it), the collector
  // number and the printing's language. Card content: editable on an
  // existing card (lib/creator/revise.ts) and filled by the Scryfall import.
  set_code: cardSetCodeSchema,
  collector_number: cardCollectorNumberSchema,
  lang: cardLangSchema,
  // A deck to drop this card into on create (a custom-only deck_cards entry,
  // mainboard ×1). Create-flow convenience only — the action ignores it on
  // update (deck membership is managed from the deck dashboard).
  deck_id: uuidSchema.nullable().optional(),
  // Structured loyalty/saga content (migration 0050). `null` clears (card
  // reverts to rules_text parsing); `undefined` leaves alone on update.
  face_content: faceContentSchema.nullable().optional(),
  // Design watermark. Same null/undefined semantics.
  watermark: watermarkSchema.nullable().optional(),
  /** Subscriber footer mark for THIS card (migration 0090), three values:
   *  a text = this card's own; "" = explicitly NO footer mark (the field
   *  emptied); null = "use my profile default", resolved at download time
   *  (app/api/cards/[id]/png + pdf: `footer_text ?? profile default`) — a
   *  new card that names none stores it. On an update, omitted leaves the
   *  column alone: the editor sends the key only when the maker changed the
   *  field (it SHOWS the default on a null row, and resending that froze
   *  the null). Never blank-is-NULL (BLANK_IS_NULL_TEXTS). Ignored for free
   *  accounts by the actions. */
  footer_text: z.string().trim().max(40, "Keep it under 40 characters.").nullable().optional(),
  /** An admin's frame-preview save (TODO 2.3): the creator asks for it in
   *  admin preview mode. The actions honour it ONLY for an admin (checked
   *  on the server) — the card then skips the verification gate, lands
   *  private and is flagged `frame_preview` (migration 0121). Anyone else's
   *  request is ignored and the gate applies as usual. */
  frame_preview: z.boolean().optional(),
  /** The parts the creator says AI wrote and the maker left as written (an
   *  AI fill or idea applied this session — TODO CP1,
   *  lib/cards/ai-provenance.ts). A CLAIM only: the actions keep a part
   *  only when a receipt the server wrote at generation time holds the same
   *  text (lib/cards/ai-provenance-server.ts); the column itself is the
   *  server's (migration 0162). Sent only when there is one. */
  ai_fields: z.array(z.enum(AI_TEXT_FIELD_KEYS)).max(AI_TEXT_FIELD_KEYS.length).optional(),
});

/** A NEW card also says whether it still prints what its Scryfall import
 *  gave it (TODO DK2.5, lib/creator/import-baseline.ts): only then does
 *  createCardAction store the import's fingerprint (migration 0144,
 *  insert-only). An edit can't send it — updateCardSchema is the base's. */
export const createCardSchema = baseCardSchema.extend({
  import_unchanged: z.boolean().optional(),
});

// Update accepts the same shape but everything is optional. We model it as a
// partial of the base, THEN override every defaulted field with its
// default-free base: zod fills defaults for omitted keys even through
// .partial(), and the action layer treats "defined" as "write this column" —
// without the overrides a partial update silently wipes those columns.
//
// The optional texts also take `null` here: "this edit EMPTIED the field",
// which clears the column. (Omitted leaves the column untouched — and the
// creator sent nothing for an empty field, so it could never clear a flavor
// text, a cost, a stat… on a stored card.) Create never takes null.
export const updateCardSchema = baseCardSchema.partial().extend({
  nickname: cardNicknameSchema.nullable().optional(),
  cost: cardCostSchema.nullable(),
  rules_text: cardRulesTextSchema.nullable(),
  flavor_text: cardFlavorTextSchema.nullable(),
  power: cardStatStringSchema.nullable(),
  toughness: cardStatStringSchema.nullable(),
  loyalty: cardStatStringSchema.nullable(),
  defense: cardStatStringSchema.nullable(),
  artist_credit: cardArtistCreditSchema.nullable(),
  art_url: cardArtUrlSchema.nullable(),
  subtypes: cardSubtypesBaseSchema.optional(),
  tags: cardTagsBaseSchema.optional(),
  color_identity: cardColorIdentityBaseSchema.optional(),
  visibility: cardVisibilityBaseSchema.optional(),
  art_position: artPositionBaseSchema.optional(),
  frame_style: frameStyleBaseSchema.optional(),
  frame_anatomy: frameAnatomyPatchSchema.optional(),
});

/** The nullable text columns whose EMPTY value is NULL — what a new card
 *  stores for a field left empty, and what the editor's emptied field clears
 *  to. The schemas above let a crafted `""` (or spaces: they trim) through
 *  as `""`, and both card actions then stored the empty string: a second
 *  spelling of "no text" beside NULL.
 *  NOT `printed_types` ("" = emptied, the subtypes print alone; NULL = the
 *  built line — CLAUDE.md "The type line") and NOT `footer_text` ("" =
 *  explicitly no footer mark; NULL = the profile default — migration 0090):
 *  there the two values mean two things. (`cost` is already normalised by
 *  the actions; an empty `art_url` never parses as "".) */
export const BLANK_IS_NULL_TEXTS = [
  "nickname",
  "supertype",
  "rules_text",
  "flavor_text",
  "power",
  "toughness",
  "loyalty",
  "defense",
  "artist_credit",
] as const;

/** `data` with every blank text of BLANK_IS_NULL_TEXTS it NAMES replaced by
 *  `blank` — `undefined` for a new card (the insert stores NULL for an
 *  absent text), `null` for an edit (clear the column; `undefined` there
 *  would mean "leave it alone"). A key the payload doesn't name stays
 *  absent, and a text with ink is returned as it is. */
export function withBlankTexts<T extends object>(data: T, blank: null | undefined): T {
  let out: Record<string, unknown> | null = null;
  for (const key of BLANK_IS_NULL_TEXTS) {
    const value = (data as Record<string, unknown>)[key];
    if (typeof value !== "string" || value.trim() !== "") continue;
    out ??= { ...(data as Record<string, unknown>) };
    if (blank === undefined) delete out[key];
    else out[key] = blank;
  }
  return (out ?? data) as T;
}

// ---------------------------------------------------------------------------
// Slug helpers
// ---------------------------------------------------------------------------

const SLUG_REPLACE = /[^a-z0-9]+/g;
const SLUG_TRIM = /^-+|-+$/g;

/**
 * Convert a free-form title into a kebab-case slug that matches the DB
 * `cards_slug_format` check constraint. Caller should still ensure
 * uniqueness within the owner's namespace.
 */
/** Slugs a card can never take because the URL segment after
 *  /card/<username>/ or /card/ is a route of its own (the owner editor lives
 *  at /card/<slug>/edit). A card slugged "edit" was unreachable at its
 *  public URL; ensureUniqueSlugForUser treats these as taken and suffixes
 *  them like a duplicate title. */
export const RESERVED_CARD_SLUGS: ReadonlySet<string> = new Set([
  "edit",
  "new",
  "create",
  "remix",
  "delete",
  "api",
]);

export function isReservedCardSlug(slug: string): boolean {
  return RESERVED_CARD_SLUGS.has(slug.toLowerCase());
}

/** Lowercase, diacritics folded, non-alphanumerics collapsed to single
 *  hyphens, cut at `max` — `fallback` when nothing survives. */
export function slugify(input: string, max = 80, fallback = "untitled-card"): string {
  // U+0300–U+036F is the Unicode combining diacritical marks block; stripping
  // those after NFKD-normalizing folds "café" → "cafe" before slug cleanup.
  const DIACRITIC_PATTERN = /[̀-ͯ]/g;
  const cleaned = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(DIACRITIC_PATTERN, "")
    .replace(SLUG_REPLACE, "-")
    .replace(SLUG_TRIM, "")
    .slice(0, max)
    // A cut that lands on a hyphen would fail the slug CHECK constraints.
    .replace(SLUG_TRIM, "");
  return cleaned.length > 0 ? cleaned : fallback;
}

export { SLUG_PATTERN };
