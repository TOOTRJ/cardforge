// ---------------------------------------------------------------------------
// The legendary crown (TODO 4.6a; design 2026-09-29 §1.1) — the questions
// the creator, the admin compare page and the tests ask about one card's
// crown, answered by the ONE overlay rule both renderers draw with
// (lib/cards/anatomy.ts resolveFrameOverlays). The band itself is
// M15_CROWN in lib/cards/template-layout.ts, declared on the m15,
// m15artifact and m15land PROFILES entries only.
//
// The crown is an ADDITION (owner rule 2026-09-29, docs/FRAMES.md
// "Additions vs corrections"): drawn only when the card's switch
// (FrameStyle.crown) is exactly `true`, the supertype has the word
// Legendary, the card type prints one (not a planeswalker, token, battle or
// emblem) and the template draws it. Its key is the pinline of the master
// actually drawn: the colour; gold "m" for three or more colours or a pair
// drawn gold; the pair itself where the two-colour frame is drawn (4.6b);
// the colourless grey "c" on m15, the artifact silver "a" on m15artifact,
// the land grey "l" on m15land.
//
// On the borderless frames (4.6f, wave 2a) the crown is not a band but baked
// into the masters' crowned twins (`<key>-legendary`, FrameProfile.
// crownMasters): crownKeyFor names the twin's key there (the colour, or the
// pair where the two-colour frame is drawn), and crownOverlayFor is null.
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { pickFrameColorKey } from "@/components/cards/frame-layer";
import {
  crownKeyOf,
  resolveFrameOverlays,
  type AnatomyFacts,
  type FrameAnatomyStyle,
  type ResolvedFrameOverlay,
} from "@/lib/cards/anatomy";
import type { FrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** The card facts the crown depends on — a CardPreviewData or a form's
 *  values, reshaped. */
export type CrownCard = {
  colorIdentity: readonly ColorIdentity[] | null | undefined;
  cost?: string | null;
  cardType?: string | null;
  supertype?: string | null;
  frameStyle?: FrameAnatomyStyle | null;
};

type CrownProfile = Pick<FrameProfile, "overlays" | "twoColorMasters" | "twoColorForLands" | "crownMasters">;

function factsOf(card: CrownCard): AnatomyFacts & { colorKey: string } {
  return {
    colors: card.colorIdentity,
    cost: card.cost ?? null,
    cardType: card.cardType ?? null,
    supertype: card.supertype ?? null,
    colorKey: pickFrameColorKey(card.colorIdentity ?? undefined),
  };
}

/** The crown OVERLAY band `card` draws on `profile` (M15_CROWN's), or null —
 *  none on a profile whose crown is baked into its masters (4.6f:
 *  crownKeyFor still names it). */
export function crownOverlayFor(card: CrownCard, profile: CrownProfile): ResolvedFrameOverlay | null {
  return resolveFrameOverlays(profile, card.frameStyle, factsOf(card)).find((o) => o.anatomy === "crown") ?? null;
}

/** True when `card` draws the legendary crown on `profile` — as the overlay
 *  band or baked into its crowned master. */
export function showsCrown(card: CrownCard, profile: CrownProfile): boolean {
  return crownKeyFor(card, profile) !== null;
}

/** The crown key `card` draws on `profile` ("w", "m", "a", "l", "wu" … — the
 *  band's key, or the crowned master's colour or pair), or null when it
 *  draws none (lib/cards/anatomy.ts crownKeyOf). */
export function crownKeyFor(card: CrownCard, profile: CrownProfile): string | null {
  return crownKeyOf(profile, card.frameStyle, factsOf(card));
}

/** A crowned print the crown is judged against (the admin compare page's
 *  "Legendary" toggle, the PR's print sheet). Printing data only — no scan
 *  is kept (docs/FRAMES.md "Provenance and legal"). */
export type CrownReference = {
  name: string;
  set: string;
  collectorNumber: string;
  scryfallId: string;
};

const ref = (name: string, set: string, collectorNumber: string, scryfallId: string): CrownReference => ({
  name,
  set,
  collectorNumber,
  scryfallId,
});

/**
 * The crowned prints per crowned template × frame colour key (design
 * 2026-09-29 §1.1 "Crown key"): FDN's WotC digital renders for absolute
 * registration (pixel-identical across the set), the NEO lands, UMA's
 * colourless crowns. A key with no crowned print on that frame has none.
 */
export const CROWN_REFERENCES: Partial<Record<FrameTemplate, Partial<Record<string, CrownReference>>>> = {
  m15: {
    w: ref("Arahbo, the First Fang", "fdn", "2", "524a5d93-26ed-436d-a437-dc9460acce98"),
    u: ref("Kiora, the Rising Tide", "fdn", "45", "83f20a32-9f5d-4a68-8995-549e57554da2"),
    b: ref("Tinybones, Bauble Burglar", "fdn", "72", "ff3d85bc-ef2d-4251-baf4-a14bd0cee61e"),
    r: ref("Kellan, Planar Trailblazer", "fdn", "91", "f46a9329-7b91-441d-8653-50c1152c9120"),
    g: ref("Loot, Exuberant Explorer", "fdn", "106", "09980ce6-425b-4e03-94d0-0f02043cb361"),
    m: ref("Muldrotha, the Gravetide", "fdn", "243", "51710b19-68e3-4853-901f-e618bde61161"),
    c: ref("Kozilek, Butcher of Truth", "uma", "6", "6d47a1c7-d32b-425a-b15d-24eb35318f6f"),
  },
  m15artifact: {
    u: ref("The Reality Chip", "neo", "74", "d859de3a-0be1-4e66-b438-1c3d4ee756cd"),
    r: ref("Chandra's Regulator", "m20", "131", "8f1b1d5c-f71e-4c68-8baf-c134e42ed6f2"),
    c: ref("Pyromancer's Goggles", "fdn", "677", "f340d8a4-196a-4433-807c-b7124e96e44f"),
  },
  m15land: {
    w: ref("Eiganjo, Seat of the Empire", "neo", "268", "c375a022-5b57-496d-a802-e4ea8376e9e4"),
    u: ref("Otawara, Soaring City", "neo", "271", "486d7edc-d983-41f0-8b78-c99aecd72996"),
    b: ref("Takenuma, Abandoned Mire", "neo", "278", "499037cc-a577-41cb-8ca2-5e117945634f"),
    r: ref("Sokenzan, Crucible of Defiance", "neo", "276", "aa548dcd-c1dd-492d-a69f-c65dfeef0633"),
    g: ref("Boseiju, Who Endures", "neo", "266", "2135ac5a-187b-4dc9-8f82-34e8d1603416"),
    c: ref("Dark Depths", "uma", "241", "e00d16f9-ea27-4aa3-a134-4e04f934d020"),
  },
  // The borderless floating crown (TODO 4.6f, wave 2a): FDN's digital
  // renders for the five colours; a three-colour gold crown (2XM #354); the
  // colourless Eldrazi crown on the see-through frame (2X2 #336).
  m15borderless: {
    w: ref("Arahbo, the First Fang", "fdn", "294", "813a39af-bafe-4a38-a270-39a0ce0f4aa5"),
    u: ref("Kiora, the Rising Tide", "fdn", "309", "5a123794-096f-4d01-bfd4-1d23f22608f7"),
    b: ref("Tinybones, Bauble Burglar", "fdn", "324", "daf8d5d4-b52d-42c7-aa56-c104a539133c"),
    r: ref("Kellan, Planar Trailblazer", "fdn", "330", "0e413f37-b59a-4302-86d3-2abce81edc78"),
    g: ref("Loot, Exuberant Explorer", "fdn", "336", "73ce9555-a687-4a37-864c-eb59b1e80a8f"),
    m: ref("Kaalia of the Vast", "2xm", "354", "86f670f9-c5b7-4eb0-a7d0-d16513fadf74"),
    c: ref("Kozilek, Butcher of Truth", "2x2", "336", "64b4b6cd-6d0f-4060-b51f-61f481000d51"),
  },
  // The extended-art floating crown (TODO 4.6f, wave 2b): FDN's digital
  // renders for the five colours, a three-colour gold crown (M21 #278) and
  // the colourless Eldrazi crown of the Ultimate Masters box toppers
  // (PUMA U1).
  extendedart: {
    w: ref("Arahbo, the First Fang", "fdn", "442", "52605015-ba08-4427-8c06-b47ecd603b27"),
    u: ref("Kiora, the Rising Tide", "fdn", "455", "6b137e8d-3537-454d-8d6b-24d2a6d81993"),
    b: ref("Tinybones, Bauble Burglar", "fdn", "463", "f01d5f4b-a780-4a89-82b1-84d4f3b62a7b"),
    r: ref("Kellan, Planar Trailblazer", "fdn", "466", "64e35fbe-55b7-40c8-b24b-2d9d933bcdaa"),
    g: ref("Loot, Exuberant Explorer", "fdn", "470", "b6671b19-28d3-4d67-a8fa-83e4f6596c68"),
    m: ref("Rin and Seri, Inseparable", "m21", "278", "d605c780-a42a-4816-8fb9-63e3114a8246"),
    c: ref("Emrakul, the Aeons Torn", "puma", "U1", "38cd438d-be12-40aa-bd6c-be55e88b63ce"),
  },
  // Its land dress (TODO 4.7, owner Round 63): the same band over the land
  // frames — Kamigawa: Neon Dynasty's five legendary lands (NEO #501–505),
  // the any-colour Baldur's Gate (CLB #600, gold) and the colourless Dark
  // Depths of the Ultimate Masters box toppers (PUMA U35).
  extendedartland: {
    w: ref("Eiganjo, Seat of the Empire", "neo", "502", "ecb53f59-d89b-481c-af98-75c11c30ee17"),
    u: ref("Otawara, Soaring City", "neo", "503", "dbcdbf15-7578-465e-afa2-f65c01fb4802"),
    b: ref("Takenuma, Abandoned Mire", "neo", "505", "13410bd5-acee-4cc9-90e3-dbcf8415bcaf"),
    r: ref("Sokenzan, Crucible of Defiance", "neo", "504", "eca9f8ae-838f-4a9c-9341-38e39da68926"),
    g: ref("Boseiju, Who Endures", "neo", "501", "2488a80b-6882-4b59-8232-f02f800204a9"),
    m: ref("Baldur's Gate", "clb", "600", "a890abef-5291-4ffd-9c15-41c776ea9a00"),
    c: ref("Dark Depths", "puma", "U35", "e8fa97f8-2f52-426a-84f3-a7b85fda1344"),
  },
  // The Universes Beyond extended-art crown (TODO 4.25): Universes Beyond's
  // floating crowns — a crowned print per colour from Doctor Who, The Lord
  // of the Rings and Final Fantasy Commander, a three-colour gold one, and a
  // colourless legendary ARTIFACT for `c` (the spell frame's colourless
  // master is the artifact frame; its crown the silver A).
  extendedartub: {
    w: ref("Thancred Waters", "fic", "139", "bcd85c4e-c674-4753-ae82-80293554fdc5"),
    u: ref("Osgood, Operation Double", "who", "958", "88ce4ff5-7b9e-4ef8-9a7e-9d148983b04e"),
    b: ref("Lobelia Sackville-Baggins", "ltr", "768", "c6ee59c0-6e62-4f41-a27d-a54d25df1e32"),
    r: ref("Yasmin Khan", "who", "983", "60c1aefd-fb8a-42a7-b59f-b05c05cef8f8"),
    g: ref("Susan Foreman", "who", "991", "9ca13436-2e25-4853-be97-cff5675b41f8"),
    m: ref("The Valeyard", "who", "1041", "d154b5ec-9fd0-4627-bcf8-7993f1ab5b6b"),
    c: ref("Phial of Galadriel", "ltr", "793", "d20aabf4-5409-4228-956c-ab764afd45a8"),
  },
  // …and its land dress: the three crowned lands in print — blue, black and
  // the any-colour gold.
  // Extended art's Nyx dress (TODO 4.72): the crowned extended Nyx prints —
  // the floating crown with the starfield strip inside it (Marvel Super
  // Heroes Commander's Folk Hero, Lorwyn Eclipsed's Mornsong Aria, Kamigawa:
  // Neon Dynasty's Shigeki), a three-colour gold one (Commander Masters'
  // Anikthea) and March of the Machine: The Aftermath's G|W Calix for the
  // split crown. No crowned blue or red print exists.
  extendedartnyx: {
    w: ref("Folk Hero", "msc", "305", "c241aaf1-0d60-4e5e-a73e-958e86b0498d"),
    b: ref("Mornsong Aria", "ecl", "361", "05a553f3-3ff4-4601-bbf6-2f8b5ca6aaca"),
    g: ref("Shigeki, Jukai Visionary", "neo", "480", "bdd634f0-2373-4747-8b16-92dbf279e1ff"),
    m: ref("Anikthea, Hand of Erebos", "cmm", "773", "a71221a0-c474-4da1-9970-bb5adaad4f4d"),
    gw: ref("Calix, Guided by Fate", "mat", "165", "581e61d0-95b2-433b-b835-86f00bfb840b"),
  },
  // The Universes Beyond Vehicle (TODO 4.25 follow-up): the standard
  // Universes Beyond crown over the bronze frame — a crowned print per
  // colour from Fallout, Final Fantasy, The Lord of the Rings and Doctor
  // Who, Bessie for `c` (the artifact silver A crown, as the Vehicle
  // frame's) and Assassin's Creed's Jackdaw for the u|r split crown. No
  // green or three-colour Universes Beyond Vehicle was printed.
  m15ubvehicle: {
    w: ref("The Prydwen, Steel Flagship", "pip", "22", "9c0a8eda-bfeb-4fd9-9e41-12fce02883d8"),
    u: ref("The Lunar Whale", "fin", "60", "ae875471-346c-4a76-b26f-b7205dad5b80"),
    b: ref("Grond, the Gatebreaker", "ltr", "89", "4bc61b28-afdd-4de9-829b-ffe5ca7c7f19"),
    r: ref("RMS Titanic", "who", "93", "3f5bcf60-f956-4e0d-beb7-a7f5c1c83692"),
    c: ref("Bessie, the Doctor's Roadster", "who", "171", "e5bb585d-2b49-44a0-93d0-98dc8e0727c2"),
    ur: ref("Jackdaw", "acr", "58", "63056bb9-e825-418a-a8ff-692980aa65fe"),
  },
  // …and its extended-art dress (the 4.25 follow-up's extended-art
  // leftover): Universes Beyond's floating crown over the bronze frame — the
  // crowned extended-art Vehicle of each colour printed, Bessie for `c` (the
  // artifact silver A crown) and Jackdaw for the u|r split crown. No blue,
  // green or three-colour one was printed.
  extendedartubvehicle: {
    w: ref("The Prydwen, Steel Flagship", "pip", "370", "aafd7f68-4dab-49b3-a151-dec47f5c30b1"),
    b: ref("The Falcon, Airship Restored", "fic", "116", "81313ac5-ee30-4ac4-ad5f-e9dbda46b2b0"),
    r: ref("RMS Titanic", "who", "389", "f94727f3-4d5f-44aa-b66a-30a670ac07ed"),
    c: ref("Bessie, the Doctor's Roadster", "who", "455", "e82b7f05-a73e-4db3-85cf-4fb2be77073f"),
    ur: ref("Jackdaw", "acr", "167", "55196729-4a74-49b9-acd0-07b8f2d632bb"),
  },
  // …and the extended-art Vehicle in the regular dress (TODO 4.5f): the
  // extended frame's floating crown over the bronze frame — Lost Caverns
  // Commander's The Indomitable (blue), Marvel Super Heroes Commander's
  // Damocles Base (black) and The Fantasticar for `c` (extended art's grey
  // C crown, owner Round 67), Shorikai (w|u) and The Belligerent (u|r) for
  // the split crowns. No white, red, green or three-colour crowned one was
  // printed.
  extendedartvehicle: {
    u: ref("The Indomitable", "lcc", "43", "736cabaf-1387-4035-8751-3976eb835c8a"),
    b: ref("Damocles Base, Sword of Kang", "msc", "347", "32d79eb7-307a-4c26-b7dc-9ec019f2d2c0"),
    c: ref("The Fantasticar", "msc", "433", "b7d36772-c2eb-4824-94db-b9ee47fa098d"),
    wu: ref("Shorikai, Genesis Engine", "nec", "76", "0347cf84-42f5-4674-99de-619b0ae51d62"),
    ur: ref("The Belligerent", "lci", "384", "5a31f6e4-9fc7-46b3-85f8-82025817a35d"),
  },
  extendedartubland: {
    u: ref("Trenzalore Clocktower", "who", "1054", "7f517d29-aa30-4890-ba4e-b572ac873bb4"),
    b: ref("The Black Gate", "ltc", "160", "d6f6dca3-c618-4916-b93c-17c83ac3af0b"),
    m: ref("Gallifrey Council Chamber", "who", "1053", "0e03370a-05a7-4f84-aadd-9eba459e2696"),
  },
  // The black-bordered textless promos (TODO 4.35 follow-up, owner Round
  // 63): the standard band over the promo masters — Magic Spotlight's
  // Vendilion Clique (PSPL #8), the Store Championship legends (SCH #38 red,
  // SCH #12 three colours, gold); a pair's split crown over the gold rim is
  // Tymna (PF26 #16) and Jedit (PL22 #2), judged with the gold key's tick.
  m15textless: {
    u: ref("Vendilion Clique", "pspl", "8", "d05a2b18-f562-4aa5-8979-4c6942ce7edf"),
    r: ref("Goddric, Cloaked Reveler", "sch", "38", "02f38271-114f-4c00-a959-7dbccca76eb9"),
    m: ref("Thalia and The Gitrog Monster", "sch", "12", "b2880f80-b0c5-46a8-b08b-d331bb7967f3"),
  },
  // The Spacecraft's extended-art dress (TODO 4.27a step 2) wears that band:
  // its crowned printings — a white one, the five-colour gold one, a
  // colourless one (the grey C crown over the silver artifact frame;
  // print's is silver, as on extendedart).
  extendedartstation: {
    w: ref("The Seriema", "eoe", "323", "9361996c-414b-4d0d-9d94-b6d5fe04e987"),
    m: ref("Infinite Guideline Station", "eoe", "348", "334654be-c433-43b6-bf33-8ba040c3c3a8"),
    c: ref("Dawnsire, Sunstar Dreadnought", "eoe", "351", "8a242c45-07a7-48bf-8cd0-159fd9f5ecbc"),
  },
  // The snow frame (TODO 4.6f, wave 2c): the twelve crowned snow printings
  // are three KHM pairs (U|B, G|U, R|G — the m key's references, and the
  // pair bands'), two mono blues (J22 #12 Isu, #319 Marit Lage's Slumber),
  // two mono greens (PH19 #5 Myntasha, KHM #179 Jorn — an MDFC), three
  // List reprints and one land (below); no w, b, r or artifact snow crown
  // was ever printed, so those keys have none.
  m15snow: {
    u: ref("Isu the Abominable", "j22", "12", "1e1d50c3-3219-49cb-8f63-c1faff93215c"),
    g: ref("Myntasha, Honored One", "ph19", "5", "d7e57d2f-141f-461a-8f5a-4cec3020442e"),
    m: ref("Narfi, Betrayer King", "khm", "224", "421376e4-a4ad-427c-bc9c-d315308dcf68"),
  },
  // The snow land: DMR #244 Dark Depths, the only crowned snow-frame land
  // (colourless, so the land grey "l" crown over the snow land bars).
  m15snowland: {
    c: ref("Dark Depths", "dmr", "244", "3a8b11ad-d077-40b6-988c-0462e118fe3d"),
  },
  // The saga frame (TODO 4.6f, owner 2026-11-25): the only crowned plain
  // sagas (Scryfall `layout:saga frame:legendary`, 2026-11-25: four
  // printings) — DSK #75 The Tale of Tamiyo, blue (its prerelease and
  // promo-pack stamps aside), and PH18 #4 The Legend of Arena, a
  // three-colour saga on the gold frame. No other colour, no pair and no
  // colourless saga was printed crowned, so those keys have none.
  saga: {
    u: ref("The Tale of Tamiyo", "dsk", "75", "aaeba193-05d3-4c2d-a304-bbe7114c2eef"),
    m: ref("The Legend of Arena", "ph18", "4", "9acbbb54-f08d-4926-acdb-db376d4b46cd"),
  },
  // The Nyx Constellation frame (owner 2026-10-13): the Theros Beyond Death
  // showcase's five gods — every printing of the frame is legendary — and
  // its one two-colour card for the gold key (#268 prints red | green over a
  // gold bar; this frame draws no pair masters). No colourless print.
  nyx: {
    w: ref("Heliod, Sun-Crowned", "thb", "259", "e11cf760-da35-41f2-8cf5-a5141103eeb3"),
    u: ref("Thassa, Deep-Dwelling", "thb", "261", "27b52628-de05-4ec1-9978-e998cf17bb26"),
    b: ref("Erebos, Bleak-Hearted", "thb", "262", "68f3c60d-2fcb-476f-bcc6-eec5879b08ee"),
    r: ref("Purphoros, Bronze-Blooded", "thb", "265", "176596fd-fc6d-46ae-a64d-d9147430fe0f"),
    g: ref("Nylea, Keen-Eyed", "thb", "266", "2a022e36-5074-4875-ac30-aaa09b7ef421"),
    m: ref("Klothys, God of Destiny", "thb", "268", "4d747889-04db-4e7a-ad4c-7549514b5112"),
  },
  // The adventure frame (TODO 4.6f, owner 2026-11-22): a crowned plain
  // 2015-frame adventure per colour (Scryfall `layout:adventure frame:2015
  // frame:legendary`, 2026-11-22: 58 printings, the showcase, borderless and
  // extended-art ones aside), the gold WOE #220 Beluna, the colourless
  // artifact HOB #170 (keyed `c`, the frame colour key: the crown drawn is
  // the artifact silver `a`, the slot's keyMap) and the one crowned gold
  // pair, MKM #212 (G|U over the gold-split pair master; HOB #166 prints the
  // same crown over the hybrid one).
  adventure: {
    w: ref("Kellan, Daring Traveler", "lci", "231", "01739030-c280-492b-a5c9-b3e9f6debc6d"),
    u: ref("Bilbo Baggins, Burglar", "hob", "34", "6a109b3e-9f5b-4625-abb7-6b992c10530b"),
    b: ref("Gollum, Silent Slinker", "hob", "71", "6cfaa182-3fec-4907-8814-b4d29c33cec3"),
    r: ref("Kellan, the Fae-Blooded", "woe", "230", "ec5e2680-8b42-4571-ab45-4936aec51901"),
    g: ref("Beorn, Reluctant Host", "hob", "118", "804589b7-3ef9-473d-97cc-c61a2d41f70d"),
    m: ref("Beluna Grandsquall", "woe", "220", "3f5acc0d-33a6-476f-95ca-a1ad788334dd"),
    c: ref("The Arkenstone", "hob", "170", "a56a88ba-fcfa-4b56-bdae-a080b297b871"),
    gu: ref("Kellan, Inquisitive Prodigy", "mkm", "212", "c49690c7-c282-4eb4-8da3-5e0c46a80fc4"),
  },
  // The artifact dress: a crowned borderless artifact per colour where one
  // was printed; its colourless crown is CC's artifact crown (2XM #362).
  // The double-faced bodies (TODO 5.1d): a crowned printing per face per
  // colour where one exists on the plain 2015 frame (Scryfall, 2026-10-05:
  // every transform / modal printing with the `legendary` effect on the
  // black-bordered 2015 frame, no showcase — scratchpad dfc-1d/research/
  // classified.json). The transform FRONT in every colour and pair; the
  // 2016–22 back (MID / VOW) in w u b and two pairs — no r, g, m or c; the
  // ▼ back (MOM / FIN / ECL / LCC) in every colour, c and two pairs; the
  // transform land front SLX #9 Havengul Laboratory (a colourless legendary
  // land front: the `l` crown through the entry's keyMap); the modal front
  // (the KHM gods, STX's deans, MSH) in the five colours and two pairs; the
  // modal back in the five colours, gold (KHM #168 The Prismatic Bridge)
  // and five pairs (MSH's heroes). A back body's reference is the
  // printing's BACK face (faceUnderTest). No crowned print exists for the
  // ▼ land back or the modal land pair on this frame (LCI's and XLN's
  // legendary land backs are the parchment back, SLX #9's back the 2016–22
  // one), so those entries draw no crown.
  //
  // Corrected in TODO 5.0d (tests/unit/cards/crown-references-dfc.test.ts
  // holds every row below to its printing and to the pin check of its row):
  //   • the 2016–22 back has NO crowned red or gold print. The 5.1d survey
  //     read BOT's `convertdfc` as a left-well family and listed BOT #6
  //     Slicer (r) and #12 Megatron (m) here: their backs print the ▼ at the
  //     RIGHT (the ▲ / ▼ family, lib/cards/dfc.ts dfcIconFamilyFromEffects)
  //     and the pin check refuses both on this body. No red, green,
  //     three-colour or colourless non-land legendary back was printed
  //     crowned in a left-well family (Scryfall, 2026-10-06: the 52 paper
  //     printings with a sun / moon, moon / Emrakul, compass or fan effect
  //     AND `legendary` — their legendary backs are w, u, b, four pairs —
  //     VOW #236's W|B artifact among them — and XLN's / RIX's lands, the
  //     parchment back; SOI #5's red Avacyn, the Purifier predates the
  //     crown). The crown PIECES of r and m stay: m15dfccrown is the front
  //     body's band too, judged there against MOM #137 and FIN #231;
  //   • rows are keyed like every other entry here — the FRAME colour key
  //     the compare page's toggle asks with (or a pair): the artifact crowns
  //     of the transform front and the ▼ back are their `c` rows (the crown
  //     drawn is `a`, the slot's keyMap). 5.1d keyed them `a`, where the
  //     toggle never found them and crowned the sample.
  m15dfcfront: {
    w: ref("Katilda, Dawnhart Martyr", "vow", "21", "0ef240aa-2a88-4ec4-888a-918466372adb"),
    u: ref("Jacob Hauken, Inspector", "vow", "65", "6b4529c3-8edb-4909-b910-806450a39d2e"),
    b: ref("Jerren, Corrupted Bishop", "mid", "109", "0f6e668d-2502-4e82-b4c2-ef34c9afa27e"),
    r: ref("Etali, Primal Conqueror", "mom", "137", "95c14c4d-6c16-4826-8d93-d89ad04aee09"),
    g: ref("Polukranos Reborn", "mom", "200", "47f7d313-8333-41fe-8bfa-c96774dac228"),
    m: ref("Kefka, Court Mage", "fin", "231", "8fcf3fbb-1ddd-437e-81c1-f5a3133f5ee8"),
    c: ref("Matzalantli, the Great Door", "lci", "256", "b4c31b29-06ba-436d-a3d9-18f4796c39be"),
    rg: ref("Tovolar, Dire Overlord", "mid", "246", "f953fad3-0cd1-48aa-8ed9-d7d2e293e6e2"),
    wu: ref("Dennick, Pious Apprentice", "mid", "217", "35cf2d72-931f-47b1-a1b4-916f0383551a"),
    wb: ref("Edgar, Charmed Groom", "vow", "236", "63ba8eef-b834-4031-b0a1-0f8505d53813"),
    br: ref("Garland, Knight of Cornelia", "fin", "221", "dd463dbe-5f2c-4d4f-86f8-ad8ff407af62"),
    ub: ref("Ludevic, Necrogenius", "mid", "233", "788288f6-7944-48f4-91b0-f452e209c9ce"),
    rw: ref("Arcee, Sharpshooter", "bot", "7", "21462db4-7739-4853-845f-0c2aa38fd2a6"),
    ur: ref("The Emperor of Palamecia", "fin", "219", "3d75e8fd-6139-4b10-9ce3-195b47d72e0c"),
    bg: ref("Exdeath, Void Warlock", "fin", "220", "1b4bab87-4000-461d-8b58-d34928fee305"),
    gw: ref("Serah Farron", "fin", "240", "62fa74c0-43ae-445c-8039-ca9d00e9709a"),
  },
  m15dfcbackleft: {
    w: ref("Katilda's Rising Dawn", "vow", "21", "0ef240aa-2a88-4ec4-888a-918466372adb"),
    u: ref("Hauken's Insight", "vow", "65", "6b4529c3-8edb-4909-b910-806450a39d2e"),
    b: ref("Ormendahl, the Corrupter", "mid", "109", "0f6e668d-2502-4e82-b4c2-ef34c9afa27e"),
    rg: ref("Tovolar, the Midnight Scourge", "mid", "246", "f953fad3-0cd1-48aa-8ed9-d7d2e293e6e2"),
    ub: ref("Olag, Ludevic's Hubris", "mid", "233", "788288f6-7944-48f4-91b0-f452e209c9ce"),
  },
  m15dfcback: {
    w: ref("Hydaelyn, the Mothercrystal", "fin", "39", "2625c00d-0a51-4481-bf36-cf13a2546242"),
    u: ref("Caetus, Sea Tyrant of Segovia", "mom", "63", "9df3e743-7bb8-482a-afd1-4d51119d416c"),
    b: ref("Marchesa, Resolute Monarch", "mom", "114", "b3af679b-6ee6-4a1d-8ec3-b659bdd90b4a"),
    r: ref("Grub, Notorious Auntie", "ecl", "105", "1f51adf8-8234-4dae-aedf-7633310d5111"),
    g: ref("Zilortha, Apex of Ikoria", "mom", "190", "5d59c8f2-f6af-40a6-8dfe-8cc45bf231ce"),
    m: ref("Kefka, Ruler of Ruin", "fin", "231", "8fcf3fbb-1ddd-437e-81c1-f5a3133f5ee8"),
    c: ref("Balamb Garden, Airborne", "fin", "272", "001e9f20-5b15-41cb-bf82-46172decc235"),
    gw: ref("Polukranos, Engine of Ruin", "mom", "200", "47f7d313-8333-41fe-8bfa-c96774dac228"),
    ub: ref("Rona, Tolarian Obliterator", "mom", "75", "f487b582-e73f-4325-939f-95fc5a9aba49"),
  },
  // The saga creature's back (TODO 4.5d, part B): FIN's legendary summon
  // backs wear the Nyx crown cut round the ▼ well — w, u, b and r (no green,
  // gold or colourless legendary one: FIN #185's back is not legendary, #229
  // and #245 are two-colour).
  sagacreaturedfcback: {
    w: ref("Bahamut, Warden of Light", "fin", "16", "8c0f9306-2058-476d-a711-bd37a6e15e42"),
    u: ref("Shiva, Warden of Ice", "fin", "58", "1f163763-4802-4a96-a5bc-f3c381db7b5c"),
    b: ref("Braska's Final Aeon", "fin", "104", "4ec91fe8-b3da-47fa-b45e-94b62a260aba"),
    r: ref("Ifrit, Warden of Inferno", "fin", "133", "9a069e96-2786-493d-aca8-f70611435dbe"),
  },
  m15dfclandfront: {
    c: ref("Havengul Laboratory", "slx", "9", "823b019e-10c0-4712-8167-d4f37a71e782"),
  },
  m15mdfcfront: {
    w: ref("Halvar, God of Battle", "khm", "15", "97502411-5c93-434c-b77b-ceb2c32feae7"),
    u: ref("Alrund, God of the Cosmos", "khm", "40", "5d131784-c1a3-463e-a37b-b720af67ab62"),
    b: ref("Tergrid, God of Fright", "khm", "112", "14dc88ee-bba9-4625-af0d-89f3762a0ead"),
    r: ref("Birgi, God of Storytelling", "khm", "123", "44657ab1-0a6a-4a5f-9688-86f239083821"),
    g: ref("Esika, God of the Tree", "khm", "168", "f6cd7465-9dd0-473c-ac5e-dd9e2f22f5f6"),
    wu: ref("King T'Challa", "msh", "219", "add7d3ce-aa58-4da0-8c2a-cfd01c3a8975"),
    wb: ref("Extus, Oriq Overlord", "stx", "149", "ba09360a-067e-48a5-bdc5-a19fd066a785"),
  },
  m15mdfcback: {
    w: ref("Sword of the Realms", "khm", "15", "97502411-5c93-434c-b77b-ceb2c32feae7"),
    u: ref("Hakka, Whispering Raven", "khm", "40", "5d131784-c1a3-463e-a37b-b720af67ab62"),
    b: ref("Tergrid's Lantern", "khm", "112", "14dc88ee-bba9-4625-af0d-89f3762a0ead"),
    r: ref("Harnfel, Horn of Bounty", "khm", "123", "44657ab1-0a6a-4a5f-9688-86f239083821"),
    g: ref("The Ringhart Crest", "khm", "181", "b76bed98-30b1-4572-b36c-684ada06826c"),
    m: ref("The Prismatic Bridge", "khm", "168", "f6cd7465-9dd0-473c-ac5e-dd9e2f22f5f6"),
    wu: ref("Black Panther, Hope Enduring", "msh", "219", "add7d3ce-aa58-4da0-8c2a-cfd01c3a8975"),
    rw: ref("Photon, Living Light", "msh", "23", "3f995518-b12a-4623-9ab3-b79a5cef3cba"),
    rg: ref("The Incredible Hulk", "msh", "49", "e0dbbdcf-84e1-494f-8b8c-0a094f603fa9"),
    ur: ref("The Invincible Iron Man", "msh", "80", "4cea42fd-035e-4b8f-8b1d-ff363b694f14"),
    gw: ref("The Sensational She-Hulk", "msh", "18", "61237530-ad49-469c-a952-67c92315708e"),
  },
  m15borderlessartifact: {
    w: ref("Rammas Echor, Ancient Shield", "ltc", "505", "558c1fcc-cb01-4031-ada5-4e39d65aee27"),
    u: ref("The Water Crystal", "fin", "333", "7572888a-c394-4d9f-b66f-30d91364d265"),
    b: ref("The Last Ride", "dft", "308", "f2d563b1-f03b-4ce3-9de0-05dab257b67c"),
    r: ref("The Fire Crystal", "fin", "337", "58306c68-5de8-48f4-9ce5-ea69792af58c"),
    g: ref("The Skullspore Nexus", "lci", "340", "85c4b837-1557-4dda-a324-9646ce702dfd"),
    m: ref("Breya, Etherium Shaper", "mh3", "372", "468e5d5a-01cc-4d01-88fb-ab556e2383cb"),
    c: ref("Mox Opal", "2xm", "362", "547e3aa5-d88a-4418-ab9d-dd65385f031b"),
  },
  // …and the Spacecraft's borderless dress (TODO 4.27a step 2): its crowned
  // twins are the artifact dress's; its two printings are three-colour
  // commanders, gold.
  m15borderlessstation: {
    m: ref("Hearthhull, the Worldseed", "eoc", "1", "6b913e79-a9f6-44d4-bb37-c4f6f66b8151"),
  },
  // The 2014–19 arch token's crown (TODO 4.53b): ONE gold band whatever the
  // token's colour — every legendary arch printing with Scryfall's
  // `legendary` effect (seven: Scryfall 2026-12-06), by the template and
  // frame colour key it lands on. The textless arch: GS1 #T1 Mowu (green,
  // the front of a double-sided token) and TWAR #17 Voja, Friend to Elves for
  // the gold key (G|W: print splits that frame green | white, the arch draws
  // gold — the `two-colour` gap; the crown is gold either way, and only the
  // crown is judged against it: the compare page shows the frame's colours
  // apart, said in m15token's note in frame-references.json — no gold or
  // three-colour legendary arch token was printed). The text
  // box: TDOM #10 Karox Bladewing (red), TMH1 #6 Marit Lage (black). The
  // artifact text box: TCM2 #15 Tuktuk the Returned (colourless; its type
  // line has no "Legendary" — the import writes it, legendaryTokenSupertype).
  // No legendary arch token was printed white, blue, colourless outside the
  // artifact dress, or with the tall box; those keys have none.
  m15token: {
    g: ref("Mowu", "gs1", "T1", "b10441dd-9029-4f95-9566-d3771ebd36bd"),
    m: ref("Voja, Friend to Elves", "twar", "17", "39475e91-1e71-4546-ae4a-47ea66e47536"),
  },
  m15tokentext: {
    r: ref("Karox Bladewing", "tdom", "10", "7c0cdb0d-f720-4ed2-af08-ced9b54f6702"),
    b: ref("Marit Lage", "tmh1", "6", "7b993828-e139-4cb6-a329-487accc1c515"),
  },
  m15tokenartifacttext: {
    c: ref("Tuktuk the Returned", "tcm2", "15", "0b1686c8-5ce1-49bd-aae3-dce89578094a"),
  },
};

/** The crowned print for a template × frame colour key, or null. */
export function crownReferenceFor(template: FrameTemplate, colorKey: string): CrownReference | null {
  return CROWN_REFERENCES[template]?.[colorKey] ?? null;
}
