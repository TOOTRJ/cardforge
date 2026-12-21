// The designs the layout tests hand the mocked model (the AI dialog, PR 2):
// one per saga / two-part kind, each clean under the lint (no warning, so
// no judge call), and the frame each is made on.

import type { RoomDoorDesign, SagaDesign, SecondPartDesign } from "@/lib/ai/layout-design";

export type FixtureDesign = {
  title: string;
  cost: string;
  card_type: string;
  supertype: string | null;
  subtypes: string[];
  rarity: string;
  color_identity: string[];
  rules_text: string;
  flavor_text: string | null;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  defense: string | null;
  art_prompt: string;
  saga?: SagaDesign | null;
  second_part?: SecondPartDesign | RoomDoorDesign | null;
};

export const designedCard = (over: Partial<FixtureDesign> = {}): FixtureDesign => ({
  title: "Hearthwood Giant",
  cost: "{3}{G}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Giant"],
  rarity: "uncommon",
  color_identity: ["green"],
  rules_text: "Reach",
  flavor_text: "It never minded the birds.",
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A mossy giant striding through a misty forest at dawn.",
  ...over,
});

export const SAGA = designedCard({
  title: "The Long Thaw",
  cost: "{2}{G}",
  card_type: "enchantment",
  subtypes: ["Saga"],
  rules_text: "I — Draw a card.\nII, III — Create a 2/2 green Bear creature token.",
  flavor_text: null,
  power: null,
  toughness: null,
  saga: {
    intro: null,
    chapters: [
      { numerals: [1], text: "Draw a card." },
      { numerals: [2, 3], text: "Create a 2/2 green Bear creature token." },
    ],
  },
  art_prompt: "A frozen river cracking open under a spring sun, bears waking on its banks.",
});

export const SPLIT = designedCard({
  title: "Emberlash",
  cost: "{1}{R}",
  card_type: "instant",
  subtypes: [],
  color_identity: ["red", "blue", "multicolor"],
  rules_text: "Emberlash deals 2 damage to any target.",
  flavor_text: null,
  power: null,
  toughness: null,
  second_part: {
    title: "Frostbind",
    cost: "{1}{U}",
    card_type: "instant",
    supertype: null,
    subtypes: [],
    rules_text: "Tap target permanent. Draw a card.",
    power: null,
    toughness: null,
  },
  art_prompt: "A duel of fire and ice above a frozen lake.",
});

export const AFTERMATH = designedCard({
  title: "Cleave",
  cost: "{2}{R}",
  card_type: "sorcery",
  subtypes: [],
  color_identity: ["red", "green", "multicolor"],
  rules_text: "Cleave deals 4 damage to target creature.",
  flavor_text: null,
  power: null,
  toughness: null,
  second_part: {
    title: "Regrowth Rite",
    cost: "{3}{G}",
    card_type: "sorcery",
    supertype: null,
    subtypes: [],
    rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCreate two 2/2 green Wolf creature tokens.",
    power: null,
    toughness: null,
  },
  art_prompt: "An axe splitting a boulder, saplings sprouting from the crack.",
});

export const ADVENTURE = designedCard({
  second_part: {
    title: "Stomp Through",
    cost: "{1}{G}",
    card_type: "instant",
    supertype: null,
    subtypes: ["Adventure"],
    rules_text: "Target creature you control gets +2/+2 until end of turn.",
    power: null,
    toughness: null,
  },
});

export const PREPARE = designedCard({
  title: "Lantern Scholar",
  cost: "{2}{W}",
  subtypes: ["Human", "Cleric"],
  color_identity: ["white"],
  rules_text: "Flying\nThis creature enters prepared. (While it's prepared, you may cast a copy of its spell. Doing so unprepares it.)",
  power: "2",
  toughness: "3",
  second_part: {
    title: "Gentle Recall",
    cost: "{W}",
    card_type: "sorcery",
    supertype: null,
    subtypes: [],
    rules_text: "You gain 3 life.",
    power: null,
    toughness: null,
  },
  art_prompt: "A robed scholar holding a lantern in a library tower.",
});

export const FLIP = designedCard({
  title: "Ashen Apprentice",
  cost: "{1}{R}",
  supertype: "Legendary",
  subtypes: ["Human", "Wizard"],
  color_identity: ["red"],
  rules_text: "Whenever you cast an instant or sorcery spell, put a ki counter on Ashen Apprentice. Then if it has two or more ki counters on it, flip it.",
  power: "1",
  toughness: "2",
  second_part: {
    title: "Ashen Pyromancer",
    cost: "",
    card_type: "creature",
    supertype: "Legendary",
    subtypes: ["Human", "Wizard"],
    rules_text: "Whenever you cast an instant or sorcery spell, Ashen Pyromancer deals 1 damage to each opponent.",
    power: "3",
    toughness: "3",
  },
  art_prompt: "A young wizard wreathed in ash and embers.",
});

/** A leveler (TODO 4.5e, PR 2): its levels are its rules text, in print's
 *  shape (lib/ai/leveler-design.ts). */
export const LEVELER = designedCard({
  title: "Tidewatch Initiate",
  cost: "{1}{U}",
  subtypes: ["Merfolk", "Wizard"],
  color_identity: ["blue"],
  rules_text: [
    "Level up {1}{U} ({1}{U}: Put a level counter on this. Level up only as a sorcery.)",
    "LEVEL 1-3",
    "2/3",
    "Flying",
    "LEVEL 4+",
    "3/4",
    "Flying",
    "Whenever this creature attacks, draw a card.",
  ].join("\n"),
  flavor_text: null,
  power: "1",
  toughness: "2",
  art_prompt: "A young merfolk wizard rising on a column of seawater above a tidal shrine.",
});

/** An Omen card (TODO 4.27, the frame's AI step): the creature, and its
 *  Omen spell on the page — "— Omen", print's reminder at its end. */
export const OMEN = designedCard({
  title: "Thornback Regent",
  cost: "{4}{G}",
  subtypes: ["Dragon"],
  color_identity: ["green"],
  rules_text: "Flying\nWhen this creature enters, you gain 3 life.",
  power: "4",
  toughness: "4",
  second_part: {
    title: "Call of the Grove",
    cost: "{1}{G}",
    card_type: "sorcery",
    supertype: null,
    subtypes: ["Omen"],
    rules_text: "Create a 3/3 green Beast creature token. (Then shuffle this card into its owner's library.)",
    power: null,
    toughness: null,
  },
  art_prompt: "A green dragon coiled over a forest canopy, its wings like leaves.",
});

/** A prototype (TODO 4.7, the frame's AI PR): an Artifact Creature, its
 *  Prototype line the first line of its rules text, its colour the
 *  prototype's (lib/ai/prototype-design.ts). */
export const PROTOTYPE = designedCard({
  title: "Bastion Sentry",
  cost: "{6}",
  supertype: "Artifact",
  subtypes: ["Construct"],
  color_identity: ["white"],
  rules_text: "Prototype {1}{W} — 2/2 (You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)\nVigilance",
  power: "5",
  toughness: "5",
  art_prompt: "A towering bronze sentinel guarding a city gate at dusk.",
});

/** A Room (Room PR 2c): one enchantment, two doors — the right door as the
 *  model writes it, its name, cost and rules text alone (its type is the
 *  left door's, roomDoorDesignSchema); the whole card's colour covers both
 *  doors (M2). */
export const ROOM = designedCard({
  title: "Mildewed Study",
  cost: "{1}{W}",
  card_type: "enchantment",
  subtypes: ["Room"],
  color_identity: ["white", "blue", "multicolor"],
  rules_text: "When you unlock this door, create a 1/1 white Spirit creature token with flying.",
  flavor_text: null,
  power: null,
  toughness: null,
  second_part: {
    title: "Hall of Portraits",
    cost: "{3}{U}",
    rules_text: "When you unlock this door, draw two cards.",
  },
  art_prompt: "A haunted manor's parlor and portrait gallery side by side, candles guttering, painted eyes watching.",
});

export const LAYOUT_DESIGNS = {
  saga: SAGA,
  adventure: ADVENTURE,
  prepare: PREPARE,
  omen: OMEN,
  leveler: LEVELER,
  prototype: PROTOTYPE,
  split: SPLIT,
  aftermath: AFTERMATH,
  room: ROOM,
  flip: FLIP,
} as const;

/** Every field the dialog can tick, as the Start-with hero does. */
export const WANT_ALL = ["card_type", "color_identity", "title", "cost", "rules_text", "flavor_text", "stats", "art"];
