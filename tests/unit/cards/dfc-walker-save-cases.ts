import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// The crafted saves of #895's independent check (TODO 5.13b, R2 / R3 / R5),
// shared by tests/unit/cards/dfc-walker-closed.test.ts (walker faces not
// savable — the flag as shipped: every one refused as on main) and
// dfc-walker-open.test.ts (the flag on, as 5.13d will turn it: the intended
// admissions). Every combo is verified: no case is refused for a missing
// tick, only for what it is.
// ---------------------------------------------------------------------------

export const USER = "11111111-1111-4111-8111-111111111111";
export const CARD = "22222222-2222-4222-8222-222222222222";
export const GAME = "33333333-3333-4333-8333-333333333333";

/** Every template × colour key verified. */
export const EVERY_COMBO = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));

export const CREATURE_BACK = {
  title: "Insectile Aberration",
  card_type: "creature",
  subtypes: ["Human", "Insect"],
  power: "3",
  toughness: "2",
  rules_text: "Flying",
  art_url: "https://example.com/back.png",
  art_position: { scale: 1, focalX: 0.5, focalY: 0.5 },
};

export const WALKER_BACK = {
  title: "Gideon, Battle-Forged",
  card_type: "planeswalker",
  supertype: "Legendary",
  subtypes: ["Gideon"],
  loyalty: "3",
  rules_text: "+2: Up to one target creature an opponent controls attacks this turn.\n+1: Untap target creature.",
  art_url: "https://example.com/back.png",
  art_position: { scale: 1, focalX: 0.5, focalY: 0.5 },
};

/** A transform card's create payload: a creature front on the spell front
 *  body over `back`. */
export function transformPayload(over: Record<string, unknown> = {}, back: Record<string, unknown> | null = CREATURE_BACK) {
  return {
    title: "Kytheon, Hero of Akros",
    game_system_id: GAME,
    cost: "{W}",
    color_identity: ["white"],
    card_type: "creature",
    supertype: "Legendary",
    subtypes: ["Human", "Soldier"],
    power: "2",
    toughness: "1",
    art_url: "https://example.com/art.png",
    frame_style: { template: "m15dfcfront", finish: "regular" },
    visibility: "public",
    back_face: back,
    ...over,
  };
}

/** A walker front on the walker front body (Garruk Relentless's shape). */
export const WALKER_FRONT = {
  title: "Garruk Relentless",
  cost: "{3}{G}",
  color_identity: ["green"],
  card_type: "planeswalker",
  supertype: "Legendary",
  subtypes: ["Garruk"],
  power: undefined,
  toughness: undefined,
  loyalty: "3",
  rules_text: "0: Garruk Relentless deals 3 damage to target creature.",
  frame_style: { template: "m15pwdfcfront", finish: "regular" },
};

/** A stored card whose LEGACY back is a modal walker with a cost (Valki //
 *  Tibalt's shape, Chrollo's import: the back carries no body). */
export function storedLegacyWalkerBack() {
  return {
    id: CARD,
    owner_id: USER,
    title: "Valki, God of Lies",
    slug: "valki",
    cost: "{1}{B}",
    color_identity: ["black"],
    card_type: "creature",
    supertype: "Legendary",
    subtypes: ["God"],
    power: "2",
    toughness: "1",
    rules_text: null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: {
      title: "Tibalt, Cosmic Impostor",
      cost: "{5}{B}{R}",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Tibalt"],
      loyalty: "5",
      rules_text: "+2: Exile the top card of each player's library.",
      color_identity: ["black", "red"],
    },
    frame_preview: false,
    frame_style: { template: "m15", finish: "regular" },
  };
}

/** A stored transform card on the spell bodies whose family a direct API
 *  write set to "spark" (R1): its back a creature. */
export function storedSparkRow() {
  return {
    id: CARD,
    owner_id: USER,
    title: "Delver of Secrets",
    slug: "delver",
    cost: "{U}",
    color_identity: ["blue"],
    card_type: "creature",
    supertype: null,
    subtypes: ["Human", "Wizard"],
    power: "1",
    toughness: "1",
    rules_text: null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: { ...CREATURE_BACK, frame_style: { template: "m15dfcback" }, color_identity: ["blue"] },
    frame_preview: false,
    frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" },
  };
}

/** A stored own card the remix reads: a creature front on the spell front
 *  over a walker back on its ▼ walker body (only the flag can have saved it). */
export const OWN_WALKER_BACK_CARD = {
  title: "Ral, Monsoon Mage",
  card_type: "creature",
  supertype: "Legendary",
  subtypes: ["Human", "Wizard"],
  color_identity: ["red"],
  rules_text: "Instant and sorcery spells you cast cost {1} less to cast.",
  frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "arrows" },
  back_face: {
    title: "Ral, Leyline Prodigy",
    card_type: "planeswalker",
    supertype: "Legendary",
    subtypes: ["Ral"],
    loyalty: "2",
    rules_text: "+1: Until your next turn, instant and sorcery spells you cast cost {1} less.",
    color_identity: ["red"],
    frame_style: { template: "m15pwdfcback" },
  },
};
