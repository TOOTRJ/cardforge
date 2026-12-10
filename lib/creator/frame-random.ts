// Pure frame selection for AI-generated cards. Shared by createCardGenerationJob
// (lib/ai/generation-jobs.ts), the AI options dialog (frameChoicesForType)
// and unit tests — no React, no Supabase.
//
// The AI options dialog lets the user pick a specific frame, ask for a
// random one, or leave it alone. Selection respects the same verification
// gate as the picker (lib/cards/frame-availability.ts): only PUBLISHED
// (template, color) combos are ever chosen, using the color key the
// generated card will actually render with.

import { ERA_TYPE_FRAME, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";
import {
  artifactCreatureFrameFor,
  isAskOnlyFrame,
  borrowedFrameFits,
  colorlessFrameFits,
  enchantmentFrameFits,
  enchantmentFrameFor,
  followsEnchantmentDress,
  followsTokenNyxDressIn,
  isEnchantmentDress,
  isPickOnlyDress,
  sagaCreatureFrameFits,
  classCaseFrameFits,
  sagaCreatureFrameFor,
  enchantmentDressBaseOf,
  saysSnow,
  snowFrameFor,
  wordDressFor,
  subtypeFrameFits,
  subtypeFrameFor,
  subtypesSay,
  framesForKind,
  extendedArtDressFor,
  isSingleBasicLand,
  kindFromCard,
  templateIsBasicOnly,
  tokenFrameFits,
  tokenFrameFor,
  typeWordFrameFits,
  typeWordFrameFor,
  walkerRowCount,
  walkerRowsFrameFitsWhere,
  walkerRowsFrameFor,
  rowDressBaseFor,
  isPickOnlyFrame,
  type FrameChoice,
  type TokenFrameFace,
} from "@/lib/creator/card-kinds";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import { printsPowerToughness } from "@/lib/cards/card-display";
import { resolveSagaChapters } from "@/lib/cards/face-content";
import { defaultTokenFrameIn, tokenFrameText } from "@/lib/creator/token-frame-auto";
import { newSagaFrame } from "@/lib/creator/saga-frame-auto";
import { archTallStandIn, isM20TokenTemplate } from "@/lib/cards/token-height";
import { tokenDesignOf } from "@/lib/cards/token-faces";
import { frameHidesRulesBoxText } from "@/lib/creator/frame-resolve";
import { isStationFrame } from "@/lib/cards/station-frame";
import { isClassCaseFrame, isTexturedClassLook, plainClassLookOf, texturedClassLookOf } from "@/lib/cards/class-frame";
import { generatedClassFrameFits } from "@/lib/ai/class-case-design";
import { generatedMutateFrameFits, mutateDressFor } from "@/lib/ai/mutate-design";
import { MUTATE_DRESS } from "@/lib/creator/mutate-follow";
import { classLookColourFits } from "@/lib/creator/class-frame-auto";
import { prototypeFrameFits } from "@/lib/cards/prototype-frame";
import { withoutFuseFrames } from "@/lib/cards/fuse-frame";
import { parseStationText } from "@/lib/cards/station";
import type { BasicLandFace } from "@/lib/cards/watermark";
import { verifiedKeysForType } from "@/lib/cards/frame-availability";
import { walkerTallDropsPair } from "@/lib/creator/walker-tall";

export type FrameRequest = FrameTemplate | "random" | undefined;

/** Frames that can dress this card type at all (any color published) — for
 *  an artifact, a frame that dresses its colour as the artifact master
 *  (Double Feature, TODO 5.9) only in the colours whose artifact master is
 *  reviewed too, and for any other card the Future Sight frame's lilac `c`
 *  only where its own tick publishes it (verifiedKeysForType: TODO 4.15b).
 *  `supertype` — where the caller knows it — makes an Artifact Creature an
 *  artifact. */
export function frameChoicesForType(
  cardType: CardType,
  verifiedKeys: ReadonlySet<string>,
  supertype?: string | null,
): FrameChoice[] {
  return framesForKind(kindFromCard(cardType, undefined), verifiedKeysForType(verifiedKeys, { cardType, supertype }));
}

/** The card types a FREE AI design may land on — those the AI may pick by
 *  itself (never an emblem, never the legacy "spell") — that have no frame
 *  published in ANY colour. A design left free to pick its type is told to
 *  avoid them (2026-10-28: with no battle frame published, a random design
 *  that came back as a battle landed the creator on a frame it can't save). */
export const FREE_DESIGN_TYPES: readonly CardType[] = [
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "land",
  "planeswalker",
  "battle",
  "token",
];

export function typesWithoutPublishedFrame(verifiedKeys: ReadonlySet<string>): CardType[] {
  // An empty set is an UNKNOWN set, never "nothing is published": a read
  // that fails throws (VerifiedFramesUnavailableError) and the card-ideas
  // route hands an empty set here, and treating that as truth refused every
  // free design (two design calls paid for nothing).
  if (verifiedKeys.size === 0) return [];
  const missing = FREE_DESIGN_TYPES.filter((type) =>
    frameChoicesForType(type, verifiedKeys).every((choice) => choice.availableColorKeys.length === 0),
  );
  // …and so is a set that would leave no type at all.
  return missing.length >= FREE_DESIGN_TYPES.length ? [] : missing;
}

/**
 * True when a FREE design (the AI picked its type) can land on a published
 * frame in its OWN colour — the colour-aware twin of
 * typesWithoutPublishedFrame, read at plan time (pure, no I/O). An unknown
 * (empty) verified set answers true: a failed read never refuses a design.
 */
export function designHasPublishedFrame(
  design: {
    cardType: CardType;
    colorIdentity: ColorIdentity[];
    face?: Parameters<typeof resolveGeneratedFrame>[0]["face"];
  },
  verifiedKeys: ReadonlySet<string>,
): boolean {
  if (verifiedKeys.size === 0) return true;
  return (
    resolveGeneratedFrame({
      cardType: design.cardType,
      requested: "random",
      colorIdentity: design.colorIdentity,
      verifiedKeys,
      face: design.face,
      random: () => 0,
    }) !== null
  );
}

/**
 * Resolve the frame an AI-generated card should save with.
 *
 *   - specific template → kept when it dresses the type AND its color for
 *     this card is published (and, for a basic-only frame, the card is one
 *     basic land; for a frame a creature borrows, the card says its word —
 *     an Artifact Creature on the artifact frame, an Enchantment Creature on
 *     Nyx); otherwise falls back like "random".
 *   - "random" → a uniformly random published frame whose available colors
 *     include the generated card's color key — for a token, one of the
 *     token designs only (owner 2026-11-25: never extended art or a
 *     showcase, which it wears only when asked for by name).
 *   - undefined → null (caller keeps the creator's era default).
 *
 * Returns null when nothing qualifies — the caller falls back to the
 * default kind frame, exactly like a manual type pick would.
 */
export function resolveGeneratedFrame(input: {
  cardType: CardType;
  requested: FrameRequest;
  colorIdentity: ColorIdentity[];
  verifiedKeys: ReadonlySet<string>;
  /** The generated card's identity. A basic-only frame (the full-art basic
   *  land) is a candidate only when this is one basic land; without it,
   *  those frames are left out. Its rules and flavour text pick a token's
   *  text box (TODO 4.49 (b)) and a full-art token's height (4.48; its P/T,
   *  when printed, keeps the rules clear of the plate); without them, the
   *  textless frame. */
  face?: BasicLandFace & { flavorText?: string | null; power?: string | null; toughness?: string | null };
  /** Injectable RNG for tests. Defaults to Math.random. */
  random?: () => number;
  /** Where a SPECIFIC request can't dress the card: "random" (the default —
   *  the single-card job and the fill) degrades to a random published frame
   *  the card fits; "none" (the AI deck's cards, owner 2026-10-14) returns
   *  null — no template, the default frame — so no other border era or
   *  showcase lands in a deck. */
  fallback?: "random" | "none";
}): FrameTemplate | null {
  const { cardType, colorIdentity, face } = input;
  if (!input.requested) return null;
  // An artifact reads a frame that dresses its colour as the artifact
  // master (Double Feature, TODO 5.9) as published only once that master's
  // review is ticked too — the save's gate (artifactMasterReviewKey).
  // (The Class and Case frames — TODO 4.5e PR 4 taught the designer their
  // shape — are in the list: a design lands on one only with a text in its
  // grammar and in a colour print has, below. So is the mutate frame since
  // its AI PR, TODO 4.7's mutate: a creature lands there only with its
  // Mutate line first, generatedMutateFrameFits below.)
  // …and never the fuse dress (TODO 4.7's fuse, lib/cards/fuse-frame.ts):
  // no one-faced design is a split card; its AI PR lands a fuse design
  // through the layout fill alone. (The Prototype frame is the Prototype kind's
  // alone — no other kind's design lands on it — and lands one only with a
  // text in its shape, prototypeFrameFits below: the frame's AI PR.)
  const verifiedKeys = withoutFuseFrames(verifiedKeysForType(input.verifiedKeys, { cardType, supertype: face?.supertype }));
  // A land asked onto the extended-art frame means its land dress, as the
  // picker and the import put it there (TODO 4.7, owner Round 63).
  const requestedFrame: FrameTemplate | "random" =
    input.requested === "random" ? "random" : extendedArtDressFor(kindFromCard(cardType, undefined), input.requested);

  const colorKey = pickFrameColorKey(colorIdentity);
  const choices = frameChoicesForType(cardType, verifiedKeys, face?.supertype);
  const basicLand = face !== undefined && isSingleBasicLand(face);
  // A frame never dresses a card as a type it isn't: the artifact frame a
  // creature borrows (TODO 1.7) is for an Artifact Creature only, the Nyx
  // showcase (owner decision A3) for an Enchantment Creature — asked for by
  // name or picked at random.
  // …and a token's type words pick between the plain and the artifact
  // token frame (TODO 3b.15): a Treasure never lands on the plain one, a
  // Soldier never on the artifact one; a request for either means the one
  // the words pick. Its text picks the text box the same way (TODO 4.49
  // (b), owner decision 5): rules or flavour text → the text-box arch, none
  // → the textless one, whichever of the two was asked for. That one is a
  // preference, not a gate: while the box isn't published in the card's
  // colour, the textless arch (whose scrim keeps the text) is what was asked
  // for, as in the creator.
  // …and on the full-art token design (TODO 4.48) the text picks the
  // height the same way — no text → no box, the regular box, the tall box —
  // whichever height was asked for.
  const kind = kindFromCard(cardType, undefined);
  const type = { cardType, supertype: face?.supertype, subtypes: face?.subtypes };
  const tokenFace: TokenFrameFace = {
    supertype: face?.supertype,
    rulesText: face?.rulesText,
    flavorText: face?.flavorText,
    printsPowerToughness: printsPowerToughness({
      cardType: cardType,
      supertype: face?.supertype,
      subtypes: face?.subtypes,
      power: face?.power,
      toughness: face?.toughness,
    }),
  };
  const rows = walkerRowCount({ rulesText: face?.rulesText });
  // (The design's colours as a pair, the switch as the save stamps it.)
  const walkerPair = { colors: colorIdentity, twoColor: true };
  const typed = choices.filter(
    (choice) =>
      choice.availableColorKeys.includes(colorKey as never) &&
      (basicLand || !templateIsBasicOnly(choice.template)) &&
      borrowedFrameFits(kind, choice.template, type) &&
      typeWordFrameFits(kind, choice.template, face?.supertype) &&
      // A subtype dress (TODO 4.5c) is for its subtype only: the Vehicle
      // frame never dresses a Sol Ring — and a NEW Vehicle wears it rather
      // than the plain artifact frame wherever it is published in the
      // card's colour (subtypeFrameFor).
      subtypeFrameFits(choice.template, face?.subtypes) &&
      // …and the STATION frame (TODO 4.27a, PR 3) only for a card whose text
      // has a tier: the frame prints the power / toughness on a tier and
      // nowhere else, so a generated Spacecraft with no "N+ | text" line
      // would land with its P/T undrawn. Left out of the pool, it falls
      // back as every dress does — to the base (the Artifact / Land frame,
      // where the P/T has its corner), asked for by name or at random.
      stationFrameFits(choice.template, face?.rulesText) &&
      // …and the Class and Case frames (TODO 4.5e; PR 4 teaches the
      // designer print's shape) only for a text in PRINT's grammar
      // (generatedClassFrameFits, the #893 check: two level lines with their
      // costs and abilities; both Case sections, each filled in) — stricter
      // than the creator's classFrameFits: a generated "Enchantment — Class"
      // with plain text, a fourth level or a level line with no cost lands
      // on its base, the station's pattern.
      generatedClassFrameFits(choice.template, face?.rulesText) &&
      // …and never for a card whose words say Creature (classCaseFrameFits:
      // the frames print no P/T).
      classCaseFrameFits(choice.template, type) &&
      // …and in a colour print has (owner Q16 (a)): a Case one colour or
      // colourless, never gold; a textured look one colour only
      // (classLookColourFits).
      classLookColourFits(choice.template, colorKey) &&
      // …and the Prototype frame (TODO 4.7) only for a text whose Prototype
      // line it can draw — the band, its cost box and its plate (the kind
      // gate already keeps every design of another kind off it).
      prototypeFrameFits(choice.template, face?.rulesText) &&
      // …and the mutate frame (TODO 4.7's mutate, its AI PR) only for a
      // creature whose text opens with a Mutate line in the grammar — its
      // band would print empty otherwise — and that is no Human
      // (generatedMutateFrameFits: never a design out of the grammar, on any
      // AI path).
      generatedMutateFrameFits(choice.template, face?.rulesText, face?.subtypes) &&
      // An enchantment dress (TODO 4.7: the Nyx frame) is for a card whose
      // type words say Enchantment — and a NEW Enchantment Creature or
      // Enchantment Artifact wears it rather than its plain frame wherever
      // it is published in the card's colour (enchantmentFrameFor).
      enchantmentFrameFits(choice.template, type) &&
      // A frame whose colourless `c` is an artifact frame only (TODO 4.25:
      // the Universes Beyond extended-art frame) never dresses a colourless
      // card that isn't an artifact — asked for by name or at random.
      colorlessFrameFits(choice.template, colorKey, type) &&
      // The borderless planeswalker's tall box is for four rows or more,
      // the regular one for fewer (4.33): a gate, like the type words. The
      // regular box still dresses four rows while its tall twin isn't
      // published in the card's colour (TODO 4.7's tall walker: m15pw,
      // until m15pwtall is ticked — what every walker wore before it).
      // …and never onto a tall box that would drop the pair dress the save
      // stamps on the regular one (TODO 4.7's tall walker, the #896
      // re-check R1: a new card's two-colour switch starts on, and
      // newCardFrameStyle keeps it where the frame draws pairs — m15pw's
      // walker pairs; the tall box's are a later step): a two-colour walker
      // stays on m15pw, its rows set shorter, as on main.
      !walkerTallDropsPair(choice.template, walkerPair) &&
      walkerRowsFrameFitsWhere(
        kind,
        choice.template,
        rows,
        (template) =>
          choices.some((c) => c.template === template && c.availableColorKeys.includes(colorKey as never)) &&
          !walkerTallDropsPair(template, walkerPair),
      ),
  );
  const has = (template: FrameTemplate) => typed.some((choice) => choice.template === template);
  // A plain Class / Case frame stands for its textured look too (TODO 4.5e
  // PR 4, owner Q5 (a) — the creator's new-card switch, classLookAvailable):
  // the subtype follow takes a card there where EITHER look is in the pool.
  // Every other template: `has`.
  const hasLook = (template: FrameTemplate) => {
    const textured = texturedClassLookOf(template);
    return has(template) || (textured !== null && has(textured));
  };
  // …and the look a Class / Case lands on (classLookFor): its TEXTURED look
  // where `preferTextured` asks for it and it is in the pool — a new card
  // the follow or a draw put there (owner Q5 (a)) — else the frame itself
  // where IT is, else the textured look where that alone is. A plain look
  // asked for by name sticks. Every other template as it is.
  const classLook = (template: FrameTemplate, preferTextured: boolean): FrameTemplate => {
    const textured = texturedClassLookOf(template);
    if (!textured) return template;
    if (preferTextured && has(textured)) return textured;
    return has(template) || !has(textured) ? template : textured;
  };
  // A token's RANDOM frame — a random request, or the fallback of a request
  // that can't dress it — is one of the token's own designs (owner
  // 2026-11-25): the 2014–19 arch or the full-art design, its Nyx dress
  // included (tokenDesignOf). Extended art and the showcases dress a token
  // only when asked for by name (`typed`, below); with them in the draw a
  // token landed on one about 9 times in 10. The token rules below (the
  // Artifact word, the box and height, the Nyx follow) pick among these; a
  // colour with none of them published falls back as before.
  // …and the futureshifted frame (TODO 4.15, owner 2026-12-05) is never
  // drawn at random either: the AI lands a card on it only when it is asked
  // for by name (`typed`, below) — main's draw, frame for frame.
  const drawable = (kind === "token" ? typed.filter((choice) => tokenDesignOf(choice.template) !== null) : typed).filter(
    (choice) => !isAskOnlyFrame(choice.template),
  );
  // …the frame the token's rules pick, or — for the arch's tall box (TODO
  // 4.55) while it isn't published — its regular text box standing in
  // (archTallStandIn), never the textless arch's scrim.
  const boxed = drawable.filter((choice) => {
    if (tokenFrameFits(kind, choice.template, tokenFace)) return true;
    const picked = tokenFrameFor(kind, choice.template, tokenFace);
    return !has(picked) && archTallStandIn(picked) === choice.template;
  });
  // The base of a subtype dress the card wears (m15artifact for a Vehicle)
  // gives way to the dress where both are published.
  // …and so does the base of an enchantment dress (m15 for an enchantment,
  // plain or creature — owner decision 1, Round 56). An enchantment that
  // prints on a body of its own (a Class, a Case…) follows nothing: the Nyx
  // frame is its maker's pick, never a random one.
  const dressed = (boxed.length > 0 ? boxed : drawable).filter((choice) => {
    // A pick-only dress (the Spacecraft's extended-art and borderless ones,
    // TODO 4.27a step 2) is never drawn at random: asked for by name only.
    // (A textured Class / Case look is drawn through its plain frame —
    // classLook below — and stands in for it only where that is not in the
    // pool: TODO 4.5e PR 4.)
    const texturedStandIn = isTexturedClassLook(choice.template) && !has(plainClassLookOf(choice.template)!);
    if (isPickOnlyDress(choice.template) && !texturedStandIn) return false;
    // …nor is a frame that is a pick only (PICK_ONLY_FRAMES: the MH2 sketch
    // walker, TODO 4.67 follow-up).
    if (isPickOnlyFrame(choice.template)) return false;
    const dress = subtypeFrameFor(choice.template, face?.subtypes);
    if (dress !== choice.template && hasLook(dress)) return false;
    // …and M15 gives way to the mutate dress for a creature whose text opens
    // with a Mutate line in the grammar, where the dress is in the pool (TODO
    // 4.7's mutate, owner Q8 (a): a random / Surprise-me design follows as
    // the creator's new card does, stepMutateFollow).
    if (mutateDressFor(kind, choice.template, face, has, { follow: true }) !== choice.template) return false;
    const nyx = enchantmentFrameFor(kind, choice.template, type, colorKey);
    if (nyx !== choice.template && has(nyx)) return false;
    // …and so does the base of a snow dress for a card whose words say Snow
    // (owner 2026-12-01, snowFrameFor: m15, extended art, the land frame).
    // A snow dress itself stays in the draw for any card, as it always was.
    const snow = snowFrameFor(kind, choice.template, type);
    if (snow !== choice.template && has(snow)) return false;
    if (!isEnchantmentDress(choice.template)) return true;
    // …and an enchantment dress gives way to the snow dress of its base for
    // a card whose words say Snow too (owner 2026-12-01: Snow wins over
    // Nyx, wordDressFor) — where that snow dress is published.
    const nyxBaseOf = saysSnow(type) ? enchantmentDressBaseOf(kind, choice.template) : null;
    if (nyxBaseOf) {
      const snowOfBase = snowFrameFor(kind, nyxBaseOf, type);
      if (snowOfBase !== nyxBaseOf && has(snowOfBase)) return false;
    }
    // The full-art token's Nyx dress (TODO 4.51, owner Round 74): drawn for
    // a single-colour token only — a two-colour one keeps the plain design
    // with its split (the dress is its maker's pick there, never a random one).
    if (kind === "token" && !followsTokenNyxDressIn(colorKey)) return false;
    return followsEnchantmentDress(type);
  });
  // …and a card with text never draws a frame that prints none (TODO 1.24,
  // frameHidesRulesBoxText — the full-art token's textless height) while
  // any other frame it fits is published: with no frame the text picks
  // (`boxed` empty), the arch's scrim keeps the text; the textless height
  // would hide it.
  const drawn = dressed.filter((choice) => !frameHidesRulesBoxText(choice.template, tokenFace));
  const pool = drawn.length > 0 ? drawn : dressed;

  if (requestedFrame !== "random") {
    // A request for the mutate dress on a card it can't dress — no Mutate
    // line in the grammar, a Human, a colour it isn't published in — means
    // its base (TODO 4.7's mutate, the subtype dresses' rule): the creature
    // on M15, the maker told why. A frame asked for BY NAME never follows
    // ONTO the dress (owner Q8 (a): M15 picked = M15).
    const requested = mutateDressFor(kind, requestedFrame, face, has, { follow: false });
    // The subtype's answer first — only a dress in the pool: a Spacecraft
    // asked for on the Vehicle frame lands on the Artifact frame while the
    // station frame is unpublished, as it did before that frame existed; a
    // request for the Vehicle frame on a card that is no Vehicle means its
    // base. THEN the enchantment dress of that answer — again only where it
    // is in the pool: an unpublished Nyx frame must never cost the card the
    // frame the subtype rule named (an Enchantment Artifact asked onto the
    // Vehicle frame lands on the artifact frame, as it did before the Nyx
    // frame).
    const bySubtype = subtypeFrameFor(requested, face?.subtypes, hasLook);
    // …the Nyx dress before the artifact frame an Artifact Creature borrows
    // (owner 2026-10-14): an Enchantment Artifact Creature prints on Nyx.
    // A token's dress is read on the frame its words and text pick first
    // (tokenFrameFor: the Artifact word, the box, the full-art height), so
    // the Nyx dress keeps the height the text asks for (TODO 4.51) — never
    // the textless dress for a token with text, nor the tall box for a line.
    const nyxBase = kind === "token" ? tokenFrameFor(kind, bySubtype, tokenFace) : bySubtype;
    // …and the SNOW dress before the Nyx dress where the words say Snow
    // (owner 2026-12-01, wordDressFor: m15 → m15snow, extended art → its
    // snow dress, the land frame → m15snowland), each only where it is in
    // the pool — a Snow Enchantment Creature on Nyx only where the snow
    // frame isn't published in its colour. The way ON only: a snow dress
    // (or a Nyx dress) asked for by name stays.
    const byDress = wordDressFor(kind, nyxBase, type, has, colorKey);
    const byWords = byDress !== nyxBase ? byDress : artifactCreatureFrameFor(kind, bySubtype, type);
    const vehicle = hasLook(byWords) ? byWords : bySubtype;
    const wanted = hasLook(vehicle) && vehicle !== requested
      ? vehicle
      : walkerRowsFrameFor(kind, tokenFrameFor(kind, requested, tokenFace), rows);
    const asked = walkerRowsFrameFor(kind, typeWordFrameFor(kind, requested, face?.supertype), rows);
    // The height asked for stands in only on the arch, whose textless frame
    // keeps the text on its scrim: a full-art height the text doesn't fit
    // would hide it (the textless height) or leave an empty box — the pool
    // below picks a published frame the text fits.
    const standIn = archTallStandIn(wanted);
    // …and a walker's tall box not published in the colour: its regular
    // twin stands in (walkerRowsFrameFitsWhere, TODO 4.7's tall walker).
    const walkerStandIn = rowDressBaseFor(kind, wanted);
    // A Class / Case lands on its textured look where it is published
    // (owner Q5 (a)) — but a PLAIN Class / Case asked for by name sticks,
    // and so does the look it wore when the words move it to the other one.
    const look = classLook(wanted, !(isClassCaseFrame(requested) && !isTexturedClassLook(requested)));
    const match =
      typed.find((choice) => choice.template === look) ??
      (standIn ? typed.find((choice) => choice.template === standIn) : undefined) ??
      (walkerStandIn !== wanted ? typed.find((choice) => choice.template === walkerStandIn) : undefined) ??
      (isM20TokenTemplate(asked) ? undefined : typed.find((choice) => choice.template === asked));
    // A frame that prints no text (a `textless` profile — the textless promo
    // pair since layout v58) is asked for by name only while the designed
    // card has no rules or flavour text to hide (TODO 1.24): with some, the
    // pool below — which keeps such a frame out while any other is
    // published — picks, as it does for a random request.
    if (match && !frameHidesRulesBoxText(match.template, tokenFace)) return match.template;
    // Requested frame can't dress this card (wrong type after generation, or
    // that color isn't published) — degrade to a random valid one, or to
    // none where the caller asked for that.
    if (input.fallback === "none") return null;
  }

  if (pool.length === 0) return null;
  const rng = input.random ?? Math.random;
  // (A Class / Case drawn lands on its textured look where that is
  // published: the creator's new-card switch, owner Q5 (a).)
  return classLook(pool[Math.floor(rng() * pool.length) % pool.length].template, true);
}

/** What an AI DECK card asks resolveGeneratedFrame for (owner 2026-10-14):
 *  the M15 standard of its card type — m15land for a land, m15artifact for
 *  an artifact, m15pw for a walker, m15token for a token — which the
 *  resolver then dresses exactly as it dresses a single generated card (a
 *  Vehicle's or a Spacecraft's subtype frame, the Nyx dress, a token's text
 *  box and height, a walker's rows, an Artifact Creature's artifact frame,
 *  never a textless frame for a text) wherever that frame is published in
 *  the card's colour. Where it is not, the deck asks for NO template
 *  (`fallback: "none"` — owner 2026-10-14: no other border era or showcase
 *  mixed into a deck): the default frame, as every deck card saved before. */
export function deckCardFrameRequest(cardType: CardType): FrameRequest {
  return ERA_TYPE_FRAME.m15?.[cardType];
}

/**
 * The frame an AI DECK card saves with: resolveGeneratedFrame asked for the
 * card type's M15 standard (deckCardFrameRequest, `fallback: "none"`), and
 * the looks a NEW deck card follows where they are VERIFIED in its colour
 * (owner 2026-10-14, the #568 follow-up) — decks only; the single-card job
 * asks for the frame its maker named, or a random one:
 *
 *   - a SAGA (an enchantment whose subtypes say Saga and whose text has at
 *     least one chapter line, read as the renderers read it) → the `saga`
 *     frame — a saga whose words say Creature the saga creature body
 *     (TODO 4.5d) where that is verified too, any other the TEXTURED saga
 *     (`saganyx`, 4.5d) where IT is, as the creator's new saga. A text with
 *     no chapter would leave its rail empty: it keeps the standard's
 *     landing.
 *   - a SNOW card (a Snow word in its type line) → `m15snow`, or
 *     `m15snowland` for a land. Since the snow follow (owner 2026-12-01)
 *     that is resolveGeneratedFrame's own answer for the standard it is
 *     asked for (wordDressFor: the snow dress first, then the Nyx dress,
 *     each where verified — an Artifact Creature too, before the artifact
 *     frame, as the import lands a snow printing), so a deck card lands
 *     where a single card and the creator land it in every verification
 *     state; the deck has no snow step of its own any more. A subtype dress
 *     keeps its frame, and an artifact or a token, whose kind the snow frame
 *     doesn't dress, its own.
 *   - a TOKEN → the frame a new token starts on in the creator
 *     (defaultTokenFrameIn): the full-art design at the height its text asks
 *     for where that is verified in the card's colour, else the 2014–19 arch
 *     its words and text pick, as before.
 *
 *   - a MUTATE creature (TODO 4.7's mutate, its AI PR: its text opens with a
 *     Mutate line in the grammar, no Human, not a colourless non-artifact)
 *     whose standard landing is M15 → `m15mutate`, the creator's new-card
 *     follow (stepMutateFollow) — never off another dress the words chose.
 *
 * Where a look isn't verified, the standard's landing — as #568 saved it.
 */
export function resolveDeckCardFrame(
  input: Omit<Parameters<typeof resolveGeneratedFrame>[0], "requested" | "fallback" | "random">,
): FrameTemplate | null {
  const { cardType, colorIdentity, verifiedKeys, face } = input;
  const colorKey = pickFrameColorKey(colorIdentity);
  const resolve = (requested: FrameRequest) =>
    resolveGeneratedFrame({ ...input, requested, fallback: "none" });

  if (
    cardType === "enchantment" &&
    subtypesSay(face?.subtypes, "Saga") &&
    resolveSagaChapters(null, face?.rulesText).chapters.length > 0
  ) {
    const sagaFrames = framesForKind("saga", verifiedKeys);
    const published = (template: FrameTemplate) =>
      sagaFrames.some((choice) => choice.template === template && choice.availableColorKeys.includes(colorKey as never));
    const words = { cardType, supertype: face?.supertype };
    // …a saga whose words say Creature (TODO 4.5d) on the saga creature body
    // where IT is verified in the card's colour (sagaCreatureFrameFor) —
    // never the textured look, which the kind gate refuses it
    // (sagaCreatureFrameFits) — else the saga frame.
    const creature = sagaCreatureFrameFor("saga", "saga", words);
    if (creature !== "saga") {
      if (published(creature)) return creature;
      if (published("saga")) return "saga";
    } else {
      // …any other saga on the default switch's answer (TODO 4.5d, the
      // creator's new saga, lib/creator/saga-frame-auto.ts): the textured
      // saga where IT is verified in the card's colour — on its own
      // verification, whatever the saga frame's — but never for a Legendary
      // or a colourless saga; else the saga frame where that is.
      const look = newSagaFrame(colorKey, verifiedKeys, words);
      if (published(look) && sagaCreatureFrameFits(look, words)) return look;
      if (published("saga")) return "saga";
    }
  }

  if (cardType === "token") {
    const start = defaultTokenFrameIn(
      tokenFrameText({
        cardType,
        supertype: face?.supertype,
        subtypes: face?.subtypes,
        rulesText: face?.rulesText,
        flavorText: face?.flavorText,
        power: face?.power,
        toughness: face?.toughness,
      }),
      "m15token",
      colorKey,
      verifiedKeys,
    );
    return resolve(start ?? deckCardFrameRequest(cardType));
  }

  // A snow card's look is the resolver's own (wordDressFor), as above.
  const standard = resolve(deckCardFrameRequest(cardType));
  // A creature whose text opens with a Mutate line in the grammar (TODO 4.7's
  // mutate, its AI PR — owner Q8 (a): a design no maker picked a frame for
  // follows as the creator's NEW creature does, stepMutateFollow) moves on
  // to the mutate dress where it is verified in the card's colour — but only
  // FROM M15, as the random draw and the creator's follow do: an Artifact
  // Creature's artifact frame, an Enchantment Creature's Nyx dress and a
  // Snow creature's snow dress keep the standard's landing.
  if (cardType === "creature" && standard === "m15") {
    const mutate = resolve(MUTATE_DRESS);
    if (mutate === MUTATE_DRESS) return mutate;
  }
  return standard;
}

/** True when a GENERATED card may land on `template` as far as the station
 *  frame goes: any other frame, or a station frame for a text with at least
 *  one tier (lib/cards/station.ts — the grammar both renderers draw). The
 *  creator has no such gate: a maker on the frame sees the tier editor and
 *  the "add a tier" note; a job saves with nobody looking. */
export function stationFrameFits(template: FrameTemplate, rulesText: string | null | undefined): boolean {
  return !isStationFrame(template) || parseStationText(rulesText).tiers.length > 0;
}

/** Color words a specific frame can render, for steering generation toward
 *  a color the frame actually has published art for. */
export function colorHintsForFrame(
  cardType: CardType,
  template: FrameTemplate,
  verifiedKeys: ReadonlySet<string>,
): ColorIdentity[] {
  const choice = frameChoicesForType(cardType, verifiedKeys).find(
    (c) => c.template === template,
  );
  if (!choice) return [];
  const byKey: Record<string, ColorIdentity> = {
    w: "white",
    u: "blue",
    b: "black",
    r: "red",
    g: "green",
    c: "colorless",
    m: "multicolor",
  };
  // (A Class / Case look in print's colours only — classLookColourFits, the
  // dialog's and the resolver's rule: TODO 4.5e PR 4.)
  return choice.availableColorKeys
    .filter((key) => classLookColourFits(template, key))
    .map((key) => byKey[key])
    .filter((word): word is ColorIdentity => Boolean(word));
}
