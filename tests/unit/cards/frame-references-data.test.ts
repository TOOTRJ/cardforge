import { describe, expect, it } from "vitest";
import { z } from "zod";
import referencesData from "@/lib/cards/frame-references.json";
import {
  FRAME_COLOR_KEYS,
  FRAME_REFERENCES,
  TWO_COLOR_PAIRS,
  findFrameReference,
  framePairReferenceOptions,
  frameReferenceNote,
  frameReferenceOptions,
  referenceFace,
  referenceThumbUrl,
  referenceTierLabel,
} from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { isDfcBackBody } from "@/lib/cards/dfc";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// lib/cards/frame-references.json is the compare tool's ground truth: every
// template × colour lists the printings it is verified against, default
// first. A typo here silently points a verification at the wrong card, so
// the shape, the ids and the coverage are pinned.
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const referenceSchema = z
  .object({
    name: z.string().min(1),
    set: z.string().min(2).max(6),
    scryfallId: z.string().regex(UUID),
    tier: z.union([z.literal(1), z.literal(2)]).optional(),
    /** Hand-researched against a highres scan (2026-07-01) rather than found by the script. */
    curated: z.literal(true).optional(),
    /** The printing's SECOND face is the reference (TODO 5.0b): the entries
     *  of a back-face body, compared with Scryfall's `/back/` scan. */
    face: z.literal(1).optional(),
    /** What to compare when it isn't the whole card (split/m: the gold half
     *  of a hybrid // gold split, owner 2026-11-30). */
    note: z.string().min(1).optional(),
  })
  .strict();

const templateSchema = z
  .object({
    note: z.string().min(1).optional(),
    confirm: z.literal(true).optional(),
    colors: z.object(
      Object.fromEntries(
        FRAME_COLOR_KEYS.map((key) => [key, z.array(referenceSchema).min(1).nullable()]),
      ),
    ).strict(),
    /** The printed references of the template's pair masters (TODO 4.56):
     *  all ten pairs or none, each at least one printing. */
    pairs: z
      .object(Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, z.array(referenceSchema).min(1)])))
      .strict()
      .optional(),
  })
  .strict();

// Combos with no real printing — a null here is documented, anything else
// null is a hole in the research.
const DOCUMENTED_NULLS = new Set([
  // The 2014–19 arch tokens (TODO 4.49's re-pin): no textless three-colour
  // arch token, and no white / black / red / green / gold arch artifact token
  // (the M20+ full-art prints are 4.48 / 4.50's).
  "m15token/m",
  "m15tokenartifact/w", "m15tokenartifact/b", "m15tokenartifact/r", "m15tokenartifact/g", "m15tokenartifact/m",
  // …and no white / black / red / green / gold text-box arch artifact token
  // either (4.49 (b)).
  "m15tokenartifacttext/w", "m15tokenartifacttext/b", "m15tokenartifacttext/r", "m15tokenartifacttext/g",
  "m15tokenartifacttext/m",
  // The emblem (TODO 4.52): colourless by rule (CR 114) — every printed one
  // is on the one silver frame, so only `c` has printings.
  "emblem/w", "emblem/u", "emblem/b", "emblem/r", "emblem/g", "emblem/m",
  // The dungeon (TODO 4.86): colourless, its four stones keyed c u g b —
  // w, r and m have no master.
  "dungeon/w", "dungeon/r", "dungeon/m",
  // The full-art tokens (4.48 / 4.50; heights measured on the prints,
  // Scryfall 2026-09-29): no red, colourless or three-colour tall token
  // outside a legend; no black (T40K #14 prints its own layout), green or
  // three-colour textless artifact token; no green or non-legendary gold
  // text-box one; tall artifact tokens are colourless (Map, MKM's Clues).
  "m20tokentall/r",
  "m20tokentall/c",
  "m20tokentall/m",
  "m20tokenartifact/b",
  "m20tokenartifact/g",
  "m20tokenartifact/m",
  "m20tokenartifacttext/g",
  "m20tokenartifacttext/m",
  "m20tokenartifacttall/w",
  "m20tokenartifacttall/u",
  "m20tokenartifacttall/b",
  "m20tokenartifacttall/r",
  "m20tokenartifacttall/g",
  "m20tokenartifacttall/m",
  "adventure/c",
  // The M15 split frame was printed in red (MH2 #123, TSR, WHO), blue (MH2
  // #60) and gold only as the gold half of a hybrid // gold split (GRN #221,
  // split/m since 2026-11-30) — TODO 4.21b; the other four are built and
  // never offered (split/c is a render stand-in).
  "split/w", "split/b", "split/g", "split/c",
  "aftermath/c",
  // No gold // gold aftermath exists (every two-colour one is mono // mono,
  // TODO 4.26's per-part colour): the HOU stand-ins were dropped so a
  // template Publish can't tick the combo (4.21a follow-up, 2026-10-02).
  "aftermath/m",
  "flip/c", "flip/m",
  "fullart/c",
  // Full-art basics (4.39): no multicolour basic, and the one left-disc
  // Wastes (FIN #309) is black-bordered — no borderless one (owner visual
  // sign-off instead).
  "m15fullartland/m",
  "fullartland/c", "fullartland/m",
  // The older full-art basics (4.40 / 4.41): no multicolour basic; the
  // stone-ring Wastes is OGW's, and no SNC or plain-bar Wastes was printed.
  "m15fullartlandzen/m",
  "m15fullartlandsnc/c", "m15fullartlandsnc/m",
  "m15fullartlandthb/c", "m15fullartlandthb/m",
  // …and the Universes Beyond one (4.25 / 4.39): no basic is multicolour.
  "m15fullartlandub/m",
  // The textless promos' land frame (TODO 4.42): Urza's Saga SCH #29 (`c`)
  // is the one land printed in the design — no coloured or gold one (the
  // black-bordered textless Command Towers print the full-art basic design,
  // the borderless textless basics their sets' own).
  "m15textlessland/w", "m15textlessland/u", "m15textlessland/b", "m15textlessland/r", "m15textlessland/g",
  "m15textlessland/m",
  // The anime frame is the raised-foil legends BLB #343–355: one mono-green
  // card and multicolour legends (TODO 1.4, checked by eye 2026-09-28).
  "bloomanime/w", "bloomanime/u", "bloomanime/b", "bloomanime/r", "bloomanime/c",
  // The Expeditions (TODO 4.11 wave 1): ZNE prints one mono-colour land
  // (#29 Valakut, red), EXP none.
  "expeditionland/w", "expeditionland/u", "expeditionland/b", "expeditionland/g",
  "expeditionlandbfz/w", "expeditionlandbfz/u", "expeditionlandbfz/b", "expeditionlandbfz/r", "expeditionlandbfz/g",
  "nyx/c",
  "lotr/c",
  // The Strixhaven Mystical Archive (TODO 4.11 wave 2): STA #1–63 are every
  // one an instant or a sorcery with a colour — no colourless print.
  "mysticalarchive/c",
  "bloomburrow/c",
  "tarkirdragon/u", "tarkirdragon/b", "tarkirdragon/r", "tarkirdragon/g", "tarkirdragon/c",
  // The Enchanting Tales showcase (TODO 4.11 wave 2): WOT #1–63 prints no
  // colourless and no multicoloured card.
  "enchantingtales/c", "enchantingtales/m",
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2): WHO #535–564 prints
  // no mono-green card (green only in its pairs).
  "tardis/g",
  // The Ravnica City showcase (TODO 4.61): every printing is a legend of
  // two colours or more — referenced on `m` alone (the pairs ride it).
  "ravnicacity/w", "ravnicacity/u", "ravnicacity/b", "ravnicacity/r", "ravnicacity/g", "ravnicacity/c",
  // The Innistrad: Double Feature land frame (TODO 5.9): DBL prints no
  // mono-colour land (its duals ride `m`, its colourless lands `c`).
  "doublefeatureland/w", "doublefeatureland/u", "doublefeatureland/b", "doublefeatureland/r", "doublefeatureland/g",
  // The Modern Horizons 2 sketch showcase (TODO 4.67): the run's one
  // colourless printing is an artifact (#379 Kaldra Compleat, on the artifact
  // dress's `c` — the same master), and it prints no black, red or green
  // artifact.
  "mh2sketch/c",
  "mh2sketchartifact/b", "mh2sketchartifact/r", "mh2sketchartifact/g",
  // …and its aftermath and saga (TODO 4.67 follow-ups): the run prints one
  // of each — #376 Road // Ruin, green over red (referenced part by part on
  // g and r), and #380 Urza's Saga, a colourless land (c).
  "mh2sketchaftermath/w", "mh2sketchaftermath/u", "mh2sketchaftermath/b", "mh2sketchaftermath/c", "mh2sketchaftermath/m",
  // The split frame's fuse dress (TODO 4.7's fuse): the 2015-frame fuse
  // printings are red // white (CMR #456, DMC #174, MOC #343 Wear // Tear)
  // and blue // red (GK1 #45 Turn // Burn), referenced half by half; no
  // black, green, gold or colourless one is printed on paper.
  "fuse/b", "fuse/g", "fuse/c", "fuse/m",
  "mh2sketchsaga/w", "mh2sketchsaga/u", "mh2sketchsaga/b", "mh2sketchsaga/r", "mh2sketchsaga/g", "mh2sketchsaga/m",
  // …and its walker (a 4.67 follow-up): the run's three walkers are gold
  // (#363 / #367 on m; #368 Grist on its pair dress, riding the m tick).
  "mh2sketchpw/w", "mh2sketchpw/u", "mh2sketchpw/b", "mh2sketchpw/r", "mh2sketchpw/g", "mh2sketchpw/c",
  // The extended-art walker (TODO 4.5b b2): two walkers ever printed it, the
  // PUMA box toppers — #U2 Karn Liberated (c) and #U10 Liliana of the Veil
  // (b); no white, blue, red, green or gold one.
  "extendedartpw/w", "extendedartpw/u", "extendedartpw/r", "extendedartpw/g", "extendedartpw/m",
  "tarkirghostfire/u", "tarkirghostfire/b",
  // …and its `c` since its one print, #399 Ugin, moved to the walker body
  // (TODO 4.5b b3): no colourless non-walker ghostfire card is printed.
  "tarkirghostfire/c",
  // The ghostfire walker (TODO 4.5b b3): both printed ghostfire walkers are
  // TALL (#401 Elspeth w, #399 Ugin c) — the regular box has no print, and
  // no blue, black, red, green or gold one is printed.
  "tarkirghostfirepw/w", "tarkirghostfirepw/u", "tarkirghostfirepw/b", "tarkirghostfirepw/r", "tarkirghostfirepw/g", "tarkirghostfirepw/c", "tarkirghostfirepw/m",
  "tarkirghostfirepwtall/u", "tarkirghostfirepwtall/b", "tarkirghostfirepwtall/r", "tarkirghostfirepwtall/g", "tarkirghostfirepwtall/m",
  // The New Capenna Art Deco (TODO 4.11 wave 2): every card of the run is
  // three colours — one gold master, referenced on `m` alone.
  "sncartdeco/w", "sncartdeco/u", "sncartdeco/b", "sncartdeco/r", "sncartdeco/g", "sncartdeco/c",
  // The Dominaria United Stained Glass (TODO 4.11 wave 2): every printing is
  // a coloured legendary creature — no mono-green one, no colourless one.
  "stainedglass/g", "stainedglass/c",
  // The transform land pair (TODO 5.1a): one master under every key, the
  // emblem's model — verified on c only (INR #287 / FIN #31).
  "m15dfclandfront/w", "m15dfclandfront/u", "m15dfclandfront/b", "m15dfclandfront/r", "m15dfclandfront/g", "m15dfclandfront/m",
  "m15dfclandback/w", "m15dfclandback/u", "m15dfclandback/b", "m15dfclandback/r", "m15dfclandback/g", "m15dfclandback/m",
  // The transform planeswalker bodies (TODO 5.13b; design-backup/dfc-walkers
  // census): every walker face is coloured (no `c`, refused by the gate);
  // the mono walker FRONTS printed are green (V17 #9 / INR #197 Garruk) and
  // blue (ECL #61 Oko) alone; the spark back's gold print (M19 #218 Bolas)
  // is the tall twin's (5.13f); every 2016–22 left-icon back and every ▼
  // back is a pair (5.13g) or tall (ECL #61's green, 5.13f) — those bodies
  // are judged by eye (owner Q11).
  "m15pwdfcfront/w", "m15pwdfcfront/b", "m15pwdfcfront/r", "m15pwdfcfront/c", "m15pwdfcfront/m",
  "m15pwdfcbackspark/c", "m15pwdfcbackspark/m",
  "m15pwdfcbackleft/w", "m15pwdfcbackleft/u", "m15pwdfcbackleft/b", "m15pwdfcbackleft/r", "m15pwdfcbackleft/g", "m15pwdfcbackleft/c", "m15pwdfcbackleft/m",
  "m15pwdfcback/w", "m15pwdfcback/u", "m15pwdfcback/b", "m15pwdfcback/r", "m15pwdfcback/g", "m15pwdfcback/c", "m15pwdfcback/m",
  // The modal land pair (TODO 5.1b): its `c` (CC's grey land modal) and `m`
  // (the gold land tint) are stand-ins — no colourless or gold modal land
  // was printed. (The spell bodies' `c` is STX #6 Wandering Archaic's
  // see-through frame since TODO 5.11a: referenced, front and back.)
  "m15mdfclandfront/c", "m15mdfclandfront/m",
  "m15mdfclandback/c", "m15mdfclandback/m",
  // The modal walker bodies (TODO 5.13c): one mono-colour modal walker
  // front was printed (STX #156 Rowan, red) and one regular-box mono back
  // (STX #153 Lukka, red) — STX #156's blue Will is the TALL box (5.13f) and
  // KHM #114's Tibalt a B|R pair (5.13g). The rest are ticked by eye on the
  // review sheet (owner Q11).
  "m15pwmdfcfront/w", "m15pwmdfcfront/u", "m15pwmdfcfront/b", "m15pwmdfcfront/g", "m15pwmdfcfront/c", "m15pwmdfcfront/m",
  "m15pwmdfcback/w", "m15pwmdfcback/u", "m15pwmdfcback/b", "m15pwmdfcback/g", "m15pwmdfcback/c", "m15pwmdfcback/m",
  // The station frame (TODO 4.27a): Edge of Eternities prints five Planets,
  // one per colour — no gold or colourless one. The two masters exist so no
  // colour of a land resolves to a missing master.
  "m15stationland/m", "m15stationland/c",
  // The Prepare frame (TODO 4.27): Secrets of Strixhaven prints no gold
  // page on the plain frame (a two-colour Prepare prints the split frame,
  // 4.6f) and no colourless Prepare card. The two masters exist so no
  // colour resolves to a missing master.
  "prepare/m", "prepare/c",
  // The Omen frame (TODO 4.27): no paper gold Omen creature (YTDM #26 is an
  // Alchemy card) and no colourless one; the masters exist so no colour
  // resolves to a missing master.
  "omen/m", "omen/c",
  // The Room (TODO 4.27): no Room is printed gold or colourless (every
  // two-colour Room is two one-colour doors). The two masters exist so no
  // colour resolves to a missing master.
  "room/m", "room/c",
  // …and its borderless dress (Room PR 2b): the ten borderless Rooms are
  // one colour per door, none gold or colourless.
  "m15borderlessroom/m", "m15borderlessroom/c",
  // The leveler frame (TODO 4.5e): no leveler was printed on the 2015 frame
  // in black, red, gold or colourless (black and red only on the 2003
  // frame, ROE 2010 — another design). The four masters are Card
  // Conjurer's drawing alone, judged by eye (owner decision 5a).
  "m15leveler/b", "m15leveler/r", "m15leveler/m", "m15leveler/c",
  // The Class and Case frames (TODO 4.5e): no Case is printed gold; no
  // Class is printed colourless. The masters exist so no colour resolves to
  // a missing master. (The Class's `m` is referenced by its two-colour
  // prints since PR 2 — its gold-split pairs ride the `m` tick; the Case's
  // `c` by MKM #1 since PR 3 — the see-through frame it prints.)
  "class/c",
  "case/m",
  // …and their textured looks (PR 3): only one-colour textured Classes are
  // printed (no gold, no colourless), and one textured Case, blue.
  "classnyx/m", "classnyx/c",
  "casenyx/w", "casenyx/b", "casenyx/r", "casenyx/g", "casenyx/m", "casenyx/c",
  // The mutate frame (TODO 4.7's mutate): no colourless mutate card was
  // printed; the colourless key is the artifact frame (owner answer 8).
  "m15mutate/c",
  // The Prototype frame (TODO 4.7): no gold prototype is printed — Card
  // Conjurer's drawing, judged by eye — and `c` is the artifact frame with
  // no band (no prototype of no colour is printed; never offered).
  "prototype/m", "prototype/c",
  // The saga creature (TODO 4.5d): no multicolour one-faced summon.
  "sagacreature/m",
  // The textured saga (TODO 4.5d): no colourless one printed with a black
  // border (SLC's Urza's Saga posters are borderless).
  "saganyx/c",
  // …and its extended-art dress (TODO 4.27b): the same — SOC #93–98 are
  // two-colour (judged with the gold key's tick), none is colourless.
  "extendedartprepare/m", "extendedartprepare/c",
  // The double-faced saga front (TODO 5.5 (b)): no colourless transforming
  // saga was printed (the land frame stands in, as on the saga).
  "sagadfcfront/c",
  // …and its back (5.5 (b) PR 2): no colourless Saga back was printed.
  "sagadfcback/c",
  // The saga creature's back (TODO 4.5d, part B): no colourless or gold
  // summon back — the two two-colour ones print the pair dress.
  "sagacreaturedfcback/c", "sagacreaturedfcback/m",
  // Its borderless Spacecraft dress (step 2): two printings, both
  // three-colour commanders (EOC #1 / #2) — gold only.
  "m15borderlessstation/w", "m15borderlessstation/u", "m15borderlessstation/b", "m15borderlessstation/r", "m15borderlessstation/g", "m15borderlessstation/c",
  // The borderless double-faced bodies (TODO 5.7): no colourless Artifact
  // face in the dark look (TLA's Aang backs are see-through faces, 5.11), no
  // black modal front outside a poster (SPM #233), and every modal back in
  // the look is gold (MSH's pairs, SPM #200 / #202) or a land (SLD #2655).
  "m15borderlessdfcfront/c", "m15borderlessdfcback/c", "m15borderlessmdfcfront/b", "m15borderlessmdfcfront/c", "m15borderlessmdfcback/w", "m15borderlessmdfcback/u", "m15borderlessmdfcback/b", "m15borderlessmdfcback/r", "m15borderlessmdfcback/g", "m15borderlessmdfcback/c",
  // The full-art token's Nyx dress (TODO 4.51): six M20+ Nyx token
  // printings in all (Scryfall 2026-10-17) — W / B / C textless (TDSK #4,
  // TDSK #10, SLD #1835), W / U regular (TSOC #3, TMDD #8), the artifact C
  // textless (TEOC #13); no tall box, no red, green or gold.
  "m20tokennyx/u", "m20tokennyx/r", "m20tokennyx/g", "m20tokennyx/m", "m20tokennyxtext/b", "m20tokennyxtext/r", "m20tokennyxtext/g", "m20tokennyxtext/c", "m20tokennyxtext/m", "m20tokennyxtall/w", "m20tokennyxtall/u", "m20tokennyxtall/b", "m20tokennyxtall/r", "m20tokennyxtall/g", "m20tokennyxtall/c", "m20tokennyxtall/m", "m20tokenartifactnyx/w", "m20tokenartifactnyx/u", "m20tokenartifactnyx/b", "m20tokenartifactnyx/r", "m20tokenartifactnyx/g", "m20tokenartifactnyx/m", "m20tokenartifactnyxtext/w", "m20tokenartifactnyxtext/u", "m20tokenartifactnyxtext/b", "m20tokenartifactnyxtext/r", "m20tokenartifactnyxtext/g", "m20tokenartifactnyxtext/c", "m20tokenartifactnyxtext/m", "m20tokenartifactnyxtall/w", "m20tokenartifactnyxtall/u", "m20tokenartifactnyxtall/b", "m20tokenartifactnyxtall/r", "m20tokenartifactnyxtall/g", "m20tokenartifactnyxtall/c", "m20tokenartifactnyxtall/m",
  // The arch's tall box (TODO 4.55): the 21 tall-box printings are white,
  // black and red creatures and an enchantment, and colourless Clues (the
  // artifact dress) — no other colour printed it.
  "m15tokentall/u", "m15tokentall/g", "m15tokentall/c", "m15tokentall/m",
  "m15tokenartifacttall/w", "m15tokenartifacttall/u", "m15tokenartifacttall/b", "m15tokenartifacttall/r", "m15tokenartifacttall/g", "m15tokenartifacttall/m",
  // Extended art's Nyx and snow dresses (TODO 4.72; Scryfall 2026-12-01): no
  // colourless extended Nyx card, and the nine extended snow printings are
  // KHM's w / u / b / r / g spells and a colourless land — no colourless or
  // gold snow spell.
  "extendedartnyx/c", "extendedartsnow/c", "extendedartsnow/m",
  // The Universes Beyond extended-art land (TODO 4.25): its 214 printings
  // (Scryfall 2026-11-25) are two-colour, colourless or a white, blue or
  // black land — no land that makes red or green mana alone.
  "extendedartubland/r", "extendedartubland/g",
  // …and its Vehicle's extended-art dress (a 4.25 follow-up): its 14
  // printings (Scryfall 2026-12-10) are colourless, white, black, red or
  // u|r — no blue or green extended-art Universes Beyond Vehicle.
  "extendedartubvehicle/u", "extendedartubvehicle/g",
  // The Universes Beyond Vehicle (TODO 4.25 follow-up): its 44 printings
  // (Scryfall 2026-12-06) are colourless, white, blue, black, red or u|r —
  // no green Universes Beyond Vehicle was printed.
  "m15ubvehicle/g",
  // The borderless textless frame (TODO 4.37): no borderless textless print
  // wears a black, silver or gold rim on this look (Scryfall 2026-12-01: the
  // Infinity Stones' rims are gold whatever their colour, the Avatar run's
  // neon) — stand-ins the owner accepts by eye.
  "m15borderlesstextless/b", "m15borderlesstextless/c", "m15borderlesstextless/m",
  // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): TDM #327–376
  // are mono-coloured or three-colour gold, no colourless printing
  // (Scryfall 2026-12-22) — the frame has no colour, so `c` is the same look.
  "tdmclan/c",
  // The borderless light box (TODO 4.37): no gold and no colourless print
  // sets the light borderless look (Scryfall 2026-11-30: the light fronts
  // are white, blue, black and green, the one-faced run w u b r g).
  "m15borderlesslight/m", "m15borderlesslight/c",
  // The futureshifted land (TODO 4.15 / 4.15b): Future Sight printed a plain
  // land (Zoetic Cavern, `c`), one green land (Dryad Arbor, `g`) and the five
  // two-colour duals (`m`); no white, blue, black or red one-colour land —
  // those keys are render stand-ins, never ticked.
  "futureland/w", "futureland/u", "futureland/b", "futureland/r",
  // The futureshifted textless body (TODO 4.15c): FUT's five textless spells
  // are w u b r g and MB2's a colourless artifact — no gold textless print.
  "futuretextless/m",
  // The futureshifted land's 2024 redrawing (TODO 4.15d): the 2024 drawing
  // printed only plain lands — `c` (MB2 #239, #241, #242) and `m` (a land
  // tapping for every colour: MB2 #240, #256, #257, MBC #79, #80) — so w u b
  // r g are the plain land, stand-ins never ticked.
  "futurelandreprint/w", "futurelandreprint/u", "futurelandreprint/b", "futurelandreprint/r", "futurelandreprint/g",
]);

describe("frame-references.json", () => {
  const data = referencesData as Record<string, unknown>;

  it("has exactly one entry per frame template and nothing else", () => {
    expect(Object.keys(data).sort()).toEqual([...FRAME_TEMPLATE_VALUES].sort());
  });

  for (const template of FRAME_TEMPLATE_VALUES) {
    it(`${template}: well-formed, unique ids, documented nulls`, () => {
      const parsed = templateSchema.safeParse(data[template]);
      expect(parsed.success, JSON.stringify(parsed.success ? null : parsed.error.issues)).toBe(true);
      if (!parsed.success) return;
      for (const key of FRAME_COLOR_KEYS) {
        const list = parsed.data.colors[key];
        const combo = `${template}/${key}`;
        if (list === null) {
          expect(DOCUMENTED_NULLS.has(combo), `${combo} is null but not documented`).toBe(true);
          continue;
        }
        expect(DOCUMENTED_NULLS.has(combo), `${combo} is documented null but has references`).toBe(false);
        const ids = list.map((ref) => ref.scryfallId);
        expect(new Set(ids).size).toBe(ids.length);
        // A back-face body's entries are its printings' BACK faces, and only
        // a back body's are (TODO 5.0b; 5.1a adds the first such entries —
        // today no template is a back body and no entry carries `face`).
        for (const ref of list) {
          expect(ref.face === 1, `${combo} ${ref.name}: face 1 ⇔ a back-face body`).toBe(isDfcBackBody(template));
        }
      }
    });
  }

  it("pair references (TODO 4.56): only on a template that draws pairs — today the borderless land's, two prints per pair, a digital render first", () => {
    const withPairs = FRAME_TEMPLATE_VALUES.filter((t) => (data[t] as { pairs?: unknown }).pairs !== undefined);
    expect(withPairs).toEqual(["m15borderlessland"]);
    for (const template of withPairs) expect(getFrameProfile(template).twoColorMasters ?? []).toContain("split");
    const ids = new Set<string>();
    for (const pair of TWO_COLOR_PAIRS) {
      const list = framePairReferenceOptions("m15borderlessland", pair);
      expect(list.map((ref) => ref.set), pair).toHaveLength(2);
      // The first of each pair is an MKM surveil land (a WotC digital render,
      // registered to the pixel); the second another tinted-look set's.
      expect(list[0].set, pair).toBe("mkm");
      expect(["mid", "otj", "dsk"], pair).toContain(list[1].set);
      for (const ref of list) {
        expect(ref.face, ref.name).toBeUndefined();
        expect(ids.has(ref.scryfallId), ref.name).toBe(false);
        ids.add(ref.scryfallId);
        // Never one of a colour's own references, and never a set that
        // prints a look the pair masters don't draw.
        for (const key of FRAME_COLOR_KEYS) expect(findFrameReference("m15borderlessland", key, ref.scryfallId), ref.name).toBeNull();
        expect(["woe", "acr", "fra", "unf", "spg", "ecl", "sos", "msh", "tdm", "eoe", "fic"], ref.name).not.toContain(ref.set);
      }
    }
    expect(ids.size).toBe(20);
    // The TODO's two headline prints are among them.
    expect(framePairReferenceOptions("m15borderlessland", "wu").map((r) => `${r.set} ${r.name}`)).toEqual(["mkm Meticulous Archive", "mid Deserted Beach"]);
    expect(framePairReferenceOptions("m15borderlessland", "ur").map((r) => `${r.set} ${r.name}`)).toEqual(["mkm Thundering Falls", "otj Spirebluff Canal"]);
    // A template that lists none answers empty, never another's.
    expect(framePairReferenceOptions("m15land", "wu")).toEqual([]);
    expect(framePairReferenceOptions("nope", "wu")).toEqual([]);
  });

  it("keeps the hand-researched M15 defaults first", () => {
    expect(FRAME_REFERENCES.m15.w?.name).toBe("Serra Angel");
    expect(FRAME_REFERENCES.m15.c?.name).toBe("Ulamog, the Ceaseless Hunger");
    // The gold saga (TODO 4.21c): 40K #126, a three-colour print on the
    // plain gold frame.
    expect(FRAME_REFERENCES.saga.m?.name).toBe("The Horus Heresy");
    expect(FRAME_REFERENCES.battle.w?.name).toMatch(/^Invasion of Gobakhan/);
  });

  it("references split by the colours the 2018+ M15 frame was printed in: red, blue and the gold half of a hybrid // gold split (TODO 4.21b)", () => {
    expect(FRAME_REFERENCES.split.r?.name).toBe("Fast // Furious");
    expect(FRAME_REFERENCES.split.r?.set).toBe("mh2");
    expect(FRAME_REFERENCES.split.u?.name).toBe("Said // Done");
    // No gold // gold split was printed in the frame the masters draw: C16
    // #239 Trial // Error is its PRE-2018 arrangement (the halves placed
    // otherwise). split/m is verified against the RIM and BARS of the gold
    // half of a 2018+ hybrid // gold split (owner 2026-11-30) — that half's
    // pinline and box print its pair's two-colour dress, which the gold
    // master doesn't draw — and every reference says so: the compare view
    // and the sign-off show the note.
    expect(frameReferenceNote("split").note).toMatch(/C16 #239 Trial \/\/ Error .* is the frame’s PRE-2018 arrangement/);
    expect(frameReferenceOptions("split", "m").map((ref) => `${ref.set} ${ref.name}`)).toEqual([
      "grn Assure // Assemble",
      "grn Integrity // Intervention",
      "rna Collision // Colossus",
      "clu Integrity // Intervention",
    ]);
    for (const ref of frameReferenceOptions("split", "m")) {
      expect(ref.note, ref.name).toMatch(/^Compare the RIM and BARS of the gold half only — /);
      expect(ref.note, ref.name).toMatch(/pinline and box print the [WUBRG]\/[WUBRG] pair.s two-colour dress \(TODO 4\.6f \/ 4\.26\)/);
      expect(ref.note, ref.name).toContain(ref.name.split(" // ")[1]);
    }
    expect(frameReferenceOptions("split", "m").map((ref) => ref.scryfallId)).not.toContain("383451e1-9b97-4c85-a044-7c68b61c8c65");
    // Only split/m's references carry a note — and the sketch aftermath's
    // (TODO 4.67 follow-up), verified part by part on its one printing:
    // every other reference is the whole card.
    expect(frameReferenceOptions("mh2sketchaftermath", "g").map((ref) => [ref.name, ref.note])).toEqual([["Road // Ruin", "Compare the upright TOP half (Road, green) only."]]);
    expect(frameReferenceOptions("mh2sketchaftermath", "r").map((ref) => [ref.name, ref.note])).toEqual([["Road // Ruin", "Compare the turned BOTTOM half (Ruin, red) only."]]);
    // …and the fuse dress's (TODO 4.7's fuse): every fuse printing is two
    // colours, each reference a half.
    expect(frameReferenceOptions("fuse", "r").map((ref) => [`${ref.set} ${ref.name}`, ref.note])).toEqual([
      ["cmr Wear // Tear", "Compare the LEFT half (Wear, red) only."],
      ["dmc Wear // Tear", "Compare the LEFT half (Wear, red) only."],
      ["moc Wear // Tear", "Compare the LEFT half (Wear, red) only."],
      ["gk1 Turn // Burn", "Compare the RIGHT half (Burn, red) only."],
    ]);
    expect(frameReferenceOptions("fuse", "w").map((ref) => ref.note)).toEqual(Array(3).fill("Compare the RIGHT half (Tear, white) only."));
    expect(frameReferenceOptions("fuse", "u").map((ref) => [`${ref.set} ${ref.name}`, ref.note])).toEqual([["gk1 Turn // Burn", "Compare the LEFT half (Turn, blue) only."]]);
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const key of FRAME_COLOR_KEYS) {
        if (template === "split" && key === "m") continue;
        if (template === "mh2sketchaftermath" && (key === "g" || key === "r")) continue;
        if (template === "fuse" && (key === "w" || key === "u" || key === "r")) continue;
        for (const ref of frameReferenceOptions(template, key)) expect(ref.note, `${template}/${key} ${ref.name}`).toBeUndefined();
      }
    }
    // Red's alternates: the Doctor Who and Time Spiral Remastered prints.
    expect(frameReferenceOptions("split", "r").map((ref) => `${ref.set} ${ref.name}`)).toEqual([
      "mh2 Fast // Furious",
      "who Coward // Killer",
      "tsr Boom // Bust",
      "tsr Dead // Gone",
      "tsr Rough // Tumble",
    ]);
    for (const key of ["w", "b", "g", "c"] as const) expect(FRAME_REFERENCES.split[key], key).toBeNull();
    // GRN #224 Expansion // Explosion (X in its gold half's cost) and DMR
    // #209 Pain // Suffering (mono // mono) stood in on split/m before; they
    // stay out.
    const ids = (["r", "u", "m"] as const).flatMap((key) => frameReferenceOptions("split", key).map((ref) => ref.scryfallId));
    expect(ids).not.toContain("e0644c92-4d67-475e-8c8e-0e2c493682fb");
    expect(ids).not.toContain("3d11164c-f27b-4cad-8620-d97ed384f0e6");
    // …nor is the Arena-only render of Fast // Furious (J21 #730).
    expect(ids).not.toContain("b601374d-c295-494c-881f-5c8ab7005ac2");
  });

  it("defaults m15snow w/b/g to the snow printings production verified them against (1.4 A6)", () => {
    // frame_reviews.verified_reference_id on production, 2026-09-29.
    expect(FRAME_REFERENCES.m15snow.w).toMatchObject({
      name: "Search for Glory",
      scryfallId: "b65c215d-562d-4c7c-bc9f-b1d741050158",
      curated: true,
    });
    expect(FRAME_REFERENCES.m15snow.b).toMatchObject({
      name: "Priest of the Haunted Edge",
      scryfallId: "0cde0f4d-5acc-4a25-a3d6-c6b9b734360c",
      curated: true,
    });
    expect(FRAME_REFERENCES.m15snow.g).toMatchObject({
      name: "Sculptor of Winter",
      scryfallId: "9dab2ca2-0039-4eac-a7dc-68756362737d",
      curated: true,
    });
    // The plain-frame printings that stood in for them are gone.
    const names = ["w", "b", "g"].flatMap((key) => frameReferenceOptions("m15snow", key).map((r) => r.name));
    for (const name of ["Axgard Braggart", "Deathknell Berserker", "Sarulf's Packmate"]) {
      expect(names).not.toContain(name);
    }
  });

  it("gives most combos an alternate printing", () => {
    let withAlternates = 0;
    let total = 0;
    // The Nyx dress of the full-art tokens (TODO 4.51) lists every printing
    // there is — one per combo — so it is left out of the share. So do the
    // two walker frames of TODO 4.5b: the extended-art walker's two PUMA box
    // toppers (b2) and the ghostfire walker's two black-bordered TDM prints
    // (b3, the tall box) are every printing either frame has.
    const ALL_PRINTINGS_LISTED = (t: string) =>
      (t.startsWith("m20token") && t.includes("nyx")) ||
      t === "extendedartpw" || t === "tarkirghostfirepw" || t === "tarkirghostfirepwtall";
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const key of FRAME_COLOR_KEYS) {
        const options = frameReferenceOptions(template, key);
        if (options.length === 0) continue;
        expect(FRAME_REFERENCES[template][key]).toEqual(options[0]);
        if (ALL_PRINTINGS_LISTED(template)) continue;
        total += 1;
        if (options.length > 1) withAlternates += 1;
      }
    }
    expect(total).toBeGreaterThan(200);
    expect(withAlternates / total).toBeGreaterThan(0.8);
  });
});

describe("registry helpers", () => {
  it("referenceThumbUrl: Scryfall's sharded CDN path for the entry's face, or the face asked for (TODO 5.0b)", () => {
    const ref = { name: "x", set: "y", scryfallId: "ab12cd34-0000-4000-8000-000000000000" };
    expect(referenceFace(ref)).toBe("front");
    expect(referenceThumbUrl(ref)).toBe(
      "https://cards.scryfall.io/normal/front/a/b/ab12cd34-0000-4000-8000-000000000000.jpg",
    );
    expect(referenceThumbUrl(ref, "back")).toBe(
      "https://cards.scryfall.io/normal/back/a/b/ab12cd34-0000-4000-8000-000000000000.jpg",
    );
    const back = { ...ref, face: 1 as const };
    expect(referenceFace(back)).toBe("back");
    expect(referenceThumbUrl(back)).toContain("/normal/back/");
    expect(referenceThumbUrl(back, "front")).toContain("/normal/front/");
  });

  it("findFrameReference only accepts ids the combo lists", () => {
    const [first] = frameReferenceOptions("m15", "w");
    expect(findFrameReference("m15", "w", first.scryfallId)).toEqual(first);
    expect(findFrameReference("m15", "u", first.scryfallId)).toBeNull();
    expect(findFrameReference("m15", "w", "not-an-id")).toBeNull();
    expect(findFrameReference("m15", "w", null)).toBeNull();
  });

  it("flags the families a human must confirm and explains the scan tiers", () => {
    expect(frameReferenceNote("bloomburrow").confirm).toBe(true);
    expect(frameReferenceNote("m15").confirm).toBe(false);
    // Split's note says which colours the M15 frame was printed in, that
    // split/m is the gold half of a hybrid // gold split, and what waits for
    // 4.26.
    expect(frameReferenceNote("split").note).toMatch(/No white, black or green split was printed in the M15 frame/);
    expect(frameReferenceNote("split").note).toMatch(/split\/m is verified against the GOLD HALF/);
    expect(frameReferenceNote("split").note).toMatch(/C16 #239 Trial \/\/ Error/);
    expect(frameReferenceNote("split").note).toMatch(/TODO 4\.26/);
    expect(referenceTierLabel({ name: "x", set: "y", scryfallId: "z" })).toBeNull();
    expect(referenceTierLabel({ name: "x", set: "y", scryfallId: "z", tier: 1 })).toMatch(/low-resolution/);
    expect(referenceTierLabel({ name: "x", set: "y", scryfallId: "z", tier: 2 })).toMatch(/foil/);
  });
});

// Frames plan 4.32 / 4.39: the references the items list, two per colour
// (short text first), looked up on Scryfall by set + collector number.
describe("4.32 / 4.34 / 4.39 references", () => {
  const ids = (template: string, key: string) =>
    frameReferenceOptions(template, key).map((r) => `${r.set} ${r.name}`);

  it("m15borderless: the borderless printings of TODO 4.32, per colour (print review 2026-09-26)", () => {
    expect(ids("m15borderless", "w")).toEqual(["inr Thraben Inspector", "hob The Eagles Are Coming!"]);
    expect(ids("m15borderless", "u")).toEqual(["mh3 Flare of Denial", "fdn An Offer You Can't Refuse"]);
    expect(ids("m15borderless", "b")).toEqual(["fdn Vengeful Bloodwitch", "m21 Grim Tutor"]);
    // CMM #697 (another treatment), SOS #294 (a Lesson emblem), IKO #377
    // (Godzilla layout), MH3 #328 (a blue devoid card), FRA #461 / TLA #306
    // (two-colour pinlines) can't be scored against: replaced by prints that
    // measured within ±1 px.
    expect(ids("m15borderless", "r")).toEqual(["fra Essence Burn", "fra Stingcaster Mage"]);
    expect(ids("m15borderless", "g")).toEqual(["fra Tarmogoyf", "msh Earth's Mightiest Heroes"]);
    expect(ids("m15borderless", "c")).toEqual(["fdn Sire of Seven Deaths", "hob Troop of Ponies"]);
    // m: three-colour prints, the uniform gold pinline the master draws.
    expect(ids("m15borderless", "m")).toEqual(["sld Titanic Ultimatum", "sld Ruinous Ultimatum"]);
    for (const key of FRAME_COLOR_KEYS) {
      for (const ref of frameReferenceOptions("m15borderless", key)) {
        expect(["iko", "cmm", "sos"].includes(ref.set) || ref.name === "Ugin's Binding", ref.name).toBe(false);
      }
    }
    // 1.17's fixtures FDN #311 and M21 #315 are registered.
    expect(findFrameReference("m15borderless", "u", "6f6aaee9-8c44-4e23-8167-ead64e599711")?.name).toBe(
      "An Offer You Can't Refuse",
    );
    expect(findFrameReference("m15borderless", "b", "fbf0dded-552a-4ad2-bb62-f1bfabad9bac")?.name).toBe("Grim Tutor");
    // FRA #447 is a foil-only promo.
    expect(frameReferenceOptions("m15borderless", "r")[1].tier).toBe(2);
    expect(frameReferenceNote("m15borderless").note).toMatch(/arch/i);
  });

  it("m15borderlessartifact: CC's artifact frame for colourless (TODO 4.32's A pair)", () => {
    expect(ids("m15borderlessartifact", "c")).toEqual(["cmm Jeweled Lotus", "mh2 Sword of Hearth and Home"]);
    expect(frameReferenceNote("m15borderlessartifact").confirm).toBe(true);
    // Its m references print a two-colour pinline, which the two-colour
    // switch draws since 4.6f (wave 2a).
    expect(frameReferenceNote("m15borderlessartifact").note).toMatch(/since 4\.6f/);
  });

  it("m15borderlessland: non-legendary prints whose type bar wears the title's tint, the best-registered first (TODO 4.34)", () => {
    // White verifies against Monumental Henge MH3 #354 alone (owner round
    // 16), like u and g: Ancient Den SLD #300 is no longer a reference.
    expect(ids("m15borderlessland", "w")).toEqual(["mh3 Monumental Henge"]);
    // Not FRA #380 / #381: they print a DARK type bar over the tinted box
    // (4.34's second skeptic pass; BORDERLESS_LAND_DARK_TYPE_BAR_PINS). One
    // reference each for u and g (owner round 15): the only other exact
    // mono-u / mono-g prints (SLD #230 / #301 / #304) show the art through
    // their bars, and SLD #304 is a scaled scan.
    expect(ids("m15borderlessland", "u")).toEqual(["mh3 Archway of Innovation"]);
    expect(ids("m15borderlessland", "b")).toEqual(["mh3 Spymaster's Vault", "mh2 Cabal Coffers"]);
    expect(ids("m15borderlessland", "r")).toEqual(["slp Valakut, the Molten Pinnacle", "mh3 Arena of Glory"]);
    expect(ids("m15borderlessland", "g")).toEqual(["mh3 Shifting Woodland"]);
    // c = colourless lands; m = three and more colours (gold bars and box).
    expect(ids("m15borderlessland", "c")).toEqual(["cmm Reliquary Tower", "cmm Myriad Landscape"]);
    expect(ids("m15borderlessland", "m")).toEqual(["cmm Command Tower", "msh Avengers Tower"]);
    for (const key of FRAME_COLOR_KEYS) {
      for (const ref of frameReferenceOptions("m15borderlessland", key)) {
        // Never a set that prints the DARK type bar, never a two-colour print
        // (those are the pair masters' references: `pairs`, 4.56).
        expect(["woe", "acr", "tdm", "eoe", "fic"], ref.name).not.toContain(ref.set);
        expect(["Deserted Beach", "Spirebluff Canal"], ref.name).not.toContain(ref.name);
        // Never the see-through SLD prints the owner turned down (round 15),
        // nor Ancient Den SLD #300 (round 16).
        expect(["Shelldock Isle", "Seat of the Synod", "Tree of Tales", "Ancient Den"], ref.name).not.toContain(ref.name);
      }
    }
    expect(frameReferenceNote("m15borderlessland").confirm).toBe(true);
    expect(frameReferenceNote("m15borderlessland").note).toMatch(/SPLIT pinline/);
  });

  it("m15fullartland: the 2024–25 printings (ONE / MOM are an older bar geometry); fullartland: FRA #382–396 only", () => {
    const second = { w: "tdm", u: "dsk", b: "dft", r: "tdm", g: "dsk" } as const;
    for (const [key, name] of [["w", "Plains"], ["u", "Island"], ["b", "Swamp"], ["r", "Mountain"], ["g", "Forest"]] as const) {
      expect(ids("m15fullartland", key)).toEqual([`fdn ${name}`, `${second[key]} ${name}`]);
      expect(ids("fullartland", key)).toEqual([`fra ${name}`, `fra ${name}`]);
    }
    for (const key of FRAME_COLOR_KEYS) {
      for (const ref of frameReferenceOptions("m15fullartland", key)) expect(["one", "mom"]).not.toContain(ref.set);
    }
    expect(frameReferenceNote("m15fullartland").note).toMatch(/ONE #262–266 and MOM #282–290/);
    // FIN #309, the one printed left-disc Wastes.
    expect(ids("m15fullartland", "c")).toEqual(["fin Wastes"]);
    expect(FRAME_REFERENCES.m15fullartland.c?.scryfallId).toBe("c61feafd-ef09-437c-a12c-fd7d6cb8c15a");
    // UNF / EOE textless basics and the old HOB / BFZ picks are gone.
    for (const key of FRAME_COLOR_KEYS) {
      for (const ref of frameReferenceOptions("fullartland", key)) expect(ref.set).toBe("fra");
    }
    expect(FRAME_REFERENCES.fullartland.c).toBeNull();
    expect(FRAME_REFERENCES.m15fullartland.m).toBeNull();
    expect(frameReferenceNote("fullartland").note).toMatch(/nearest/);
  });
})

// TODO 4.49's re-pin (token research 2026-09-29): the 2014–19 arch token
// frames are referenced to the arch prints only — 16 of m15token's 20 and
// all 13 of m15tokenartifact's references were M20+ full-art prints, and
// m15token/c was an ARTIFACT (TXLN #7 Treasure). The M20+ prints are 4.48 /
// 4.50's; the text-box prints wait for 4.49 (b)'s m15tokentext /
// m15tokenartifacttext.
describe("4.49 token references", () => {
  const ids = (template: string, key: string) =>
    frameReferenceOptions(template, key).map((r) => `${r.set} ${r.name}`);

  it("m15token: two textless 2014–19 arch prints per colour, none for m", () => {
    expect(ids("m15token", "w")).toEqual(["tdom Soldier", "tm19 Soldier"]);
    expect(ids("m15token", "u")).toEqual(["tbfz Octopus", "twar Wizard"]);
    expect(ids("m15token", "b")).toEqual(["tm19 Zombie", "tdom Cleric"]);
    expect(ids("m15token", "r")).toEqual(["tdom Goblin", "tmh1 Elemental"]);
    expect(ids("m15token", "g")).toEqual(["tdom Saproling", "tm19 Beast"]);
    // The see-through grey frame over the art that m15token/c draws.
    expect(ids("m15token", "c")).toEqual(["tbfz Eldrazi", "temn Eldrazi Horror"]);
    expect(FRAME_REFERENCES.m15token.c?.scryfallId).toBe("30ff04d5-ecaf-4be2-94f4-d5409f1c1e4e");
    expect(FRAME_REFERENCES.m15token.m).toBeNull();
  });

  it("m15tokenartifact: c TKLD #2 · TMH1 #18, u TC18 #7, nothing else", () => {
    expect(ids("m15tokenartifact", "c")).toEqual(["tkld Construct", "tmh1 Golem"]);
    expect(ids("m15tokenartifact", "u")).toEqual(["tc18 Myr"]);
    for (const key of ["w", "b", "r", "g", "m"] as const) expect(FRAME_REFERENCES.m15tokenartifact[key]).toBeNull();
  });

  it("lists no M20+ print on either arch frame (released before M20, 2019-07-12)", () => {
    // Every arch token set: the 2014–19 token sets the pins come from.
    const ARCH = new Set(["tdom", "tm19", "tbfz", "twar", "tmh1", "temn", "tkld", "tc18"]);
    for (const template of ["m15token", "m15tokenartifact"]) {
      for (const key of FRAME_COLOR_KEYS) {
        for (const ref of frameReferenceOptions(template, key)) expect(ARCH.has(ref.set), `${template}/${key} ${ref.set}`).toBe(true);
      }
      expect(frameReferenceNote(template).note).toMatch(/2014–19 arch/);
    }
  });
});

// TODO 4.49 (b): the text-box arch tokens are referenced to the 2014–19
// text-box prints, two per colour (4.49's list); m15tokenartifacttext has
// c and u only. TSOI #11 Clue, on 4.49's list, prints the TALL box (type bar
// at ~56 %H, no CC source: 4.49's P3), so TXLN #10 Treasure — the re-cut's
// ruler print — stands in for it.
describe("4.49 (b) text-box token references", () => {
  const ids = (template: string, key: string) =>
    frameReferenceOptions(template, key).map((r) => `${r.set} ${r.name}`);

  it("m15tokentext: two text-box arch prints per colour", () => {
    expect(ids("m15tokentext", "w")).toEqual(["tdom Knight", "tm19 Angel"]);
    expect(ids("m15tokentext", "u")).toEqual(["tm15 Squid", "tc16 Bird"]);
    expect(ids("m15tokentext", "b")).toEqual(["tm19 Bat", "twar Assassin"]);
    expect(ids("m15tokentext", "r")).toEqual(["tm19 Dragon", "tsoi Devil"]);
    expect(ids("m15tokentext", "g")).toEqual(["tm15 Insect", "txln Dinosaur"]);
    expect(ids("m15tokentext", "m")).toEqual(["tc17 Cat Dragon", "twar Citizen"]);
    // The see-through grey frame and box over the art that m15tokentext/c draws.
    expect(ids("m15tokentext", "c")).toEqual(["tbfz Eldrazi Scion", "togw Eldrazi Scion"]);
    expect(FRAME_REFERENCES.m15tokentext.w?.scryfallId).toBe("cc7d137c-f6c0-44e5-af9f-a8bbd52d3b2a");
  });

  it("m15tokenartifacttext: c TXLN #7 · TM19 #14 · TXLN #10, u TC16 #9 · TC18 #8, nothing else", () => {
    expect(ids("m15tokenartifacttext", "c")).toEqual(["txln Treasure", "tm19 Thopter", "txln Treasure"]);
    expect(ids("m15tokenartifacttext", "u")).toEqual(["tc16 Thopter", "tc18 Thopter"]);
    for (const key of ["w", "b", "r", "g", "m"] as const) expect(FRAME_REFERENCES.m15tokenartifacttext[key]).toBeNull();
    // Not the tall-box Clue.
    expect(frameReferenceOptions("m15tokenartifacttext", "c").map((r) => r.scryfallId)).not.toContain(
      "f2c859e1-181e-44d1-afbd-bbd6e52cf42a",
    );
  });

  it("lists only 2014–19 arch prints (released before M20, 2019-07-12)", () => {
    const ARCH = new Set(["tdom", "tm19", "tm15", "tc16", "twar", "tsoi", "txln", "tc17", "tbfz", "togw", "tc18"]);
    for (const template of ["m15tokentext", "m15tokenartifacttext"]) {
      for (const key of FRAME_COLOR_KEYS) {
        for (const ref of frameReferenceOptions(template, key)) expect(ARCH.has(ref.set), `${template}/${key} ${ref.set}`).toBe(true);
      }
      expect(frameReferenceNote(template).note).toMatch(/2014–19 arch/);
    }
  });
});

// TODO 4.48 / 4.50: the full-art tokens are referenced to M20+ prints of
// their own height — measured on the Scryfall PNGs (the type pill at ~81,
// ~67 or ~56 %H), since Scryfall has no field for it — mono-colour, no
// legend (the crown and two-colour gradients are 4.6), m = three colours.
describe("4.48 / 4.50 full-art token references", () => {
  const ids = (template: string, key: string) =>
    frameReferenceOptions(template, key).map((r) => `${r.set} ${r.name}`);

  it("m20token: textless prints, TFDN first; the first-year TM20 #2 and T2XM #4 on white", () => {
    expect(ids("m20token", "w")).toEqual(["tfdn Soldier", "tm20 Soldier", "t2xm Cat"]);
    expect(ids("m20token", "u")).toEqual(["tfdn Ninja", "tsoc Illusion"]);
    expect(ids("m20token", "b")).toEqual(["tfdn Zombie", "tfdc Zombie"]);
    expect(ids("m20token", "r")).toEqual(["tfdn Goblin", "tfic Rebel"]);
    expect(ids("m20token", "g")).toEqual(["tfdn Raccoon", "tpip Squirrel"]);
    expect(ids("m20token", "c")).toEqual(["teoe Sliver", "tcmm Eldrazi"]);
    expect(ids("m20token", "m")).toEqual(["tm3c Sand Warrior", "tdmu Sand Warrior"]);
  });

  it("m20tokentext: the regular box (TFDN #27 Cat, TFDN #26 Copy)", () => {
    expect(ids("m20tokentext", "w")).toEqual(["tfdn Cat", "tfdn Spirit"]);
    expect(ids("m20tokentext", "c")).toEqual(["tmh3 Eldrazi Spawn", "tfdn Copy"]);
    expect(ids("m20tokentext", "m")).toEqual(["ttdm Reliquary Dragon", "tfin Elemental"]);
  });

  it("m20tokentall: the tall box (TBLB #5 Warren Warleader)", () => {
    expect(ids("m20tokentall", "w")).toEqual(["tblb Warren Warleader", "tdrc Angel of Sanctions"]);
    expect(ids("m20tokentall", "u")).toEqual(["tblb Thundertrap Trainer"]);
    for (const key of ["r", "c", "m"] as const) expect(FRAME_REFERENCES.m20tokentall[key]).toBeNull();
  });

  it("the artifact templates: TFDN #23 Treasure, TDSK #7 Toy, TSOC #8 Myr, TMH3 #18 Wurm, TMOC #25 Gremlin, TLCI #17 Map", () => {
    expect(ids("m20tokenartifact", "c")).toEqual(["teoc Golem", "tcmm Servo"]);
    expect(ids("m20tokenartifact", "w")).toEqual(["tdsk Toy"]);
    expect(ids("m20tokenartifact", "u")).toEqual(["tsoc Phyrexian Myr", "tm3c Phyrexian Myr"]);
    expect(ids("m20tokenartifact", "r")).toEqual(["tmoc Gremlin"]);
    expect(ids("m20tokenartifacttext", "c")).toEqual(["tfdn Treasure", "tfdn Food"]);
    expect(ids("m20tokenartifacttext", "b")).toEqual(["tmh3 Phyrexian Wurm", "tmh3 Phyrexian Wurm"]);
    expect(ids("m20tokenartifacttall", "c")).toEqual(["tlci Map", "tmkm Clue"]);
    expect(FRAME_REFERENCES.m20tokenartifacttext.c?.scryfallId).toBe("21210145-8edd-41f5-9a64-9f0b5be79864");
  });

  it("lists only M20+ prints (released from 2019-07-12), none on the 2014–19 arch frames", () => {
    const ARCH = new Set(["tdom", "tm19", "tm15", "tc16", "twar", "tsoi", "txln", "tc17", "tbfz", "togw", "tc18", "tkld", "tmh1", "temn"]);
    for (const template of ["m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall"]) {
      for (const key of FRAME_COLOR_KEYS) {
        for (const ref of frameReferenceOptions(template, key)) expect(ARCH.has(ref.set), `${template}/${key} ${ref.set}`).toBe(false);
      }
      expect(frameReferenceNote(template).note).toMatch(/full-art/);
    }
  });
});

// TODO 4.21c (design 2026-09-29, D3): the regular saga frame's references.
// Gold is the two three-colour prints on the plain gold frame; the
// colourless key is the land saga; nothing on another saga master is listed.
describe("4.21c saga references", () => {
  const ids = (key: string) => frameReferenceOptions("saga", key).map((r) => `${r.set} ${r.name}`);
  const all = () => FRAME_COLOR_KEYS.flatMap((key) => frameReferenceOptions("saga", key));

  it("gold: 40K #126 The Horus Heresy, then LTC #58 In the Darkness Bind Them", () => {
    expect(ids("m")).toEqual(["40k The Horus Heresy", "ltc In the Darkness Bind Them"]);
    expect(FRAME_REFERENCES.saga.m).toMatchObject({ scryfallId: "c9551a51-2bbd-425b-a634-185921a96865", curated: true });
    expect(findFrameReference("saga", "m", "f7f7413b-0a65-4338-90eb-4b4c5462c21c")?.name).toBe("In the Darkness Bind Them");
    // NEO's transforming saga (a DFC marker and an enchantment frame effect)
    // and KHM's two-colour sagas (the two-colour frame, TODO 4.6f) are gone.
    for (const id of ["36052532-5028-43a8-9fc4-56221ec867fd", "d7de696a-49c2-421d-a86c-bcffd68870c6", "0bf01666-0fbf-4b15-a33d-964165bbfafb"]) {
      expect(findFrameReference("saga", "m", id), id).toBeNull();
    }
  });

  it("colourless: the land saga MH2 #259 Urza's Saga alone", () => {
    expect(ids("c")).toEqual(["mh2 Urza's Saga"]);
    expect(FRAME_REFERENCES.saga.c).toMatchObject({ scryfallId: "c1e0f201-42cb-46a1-901a-65bb4fc18f6c", curated: true });
  });

  it("w u b r g keep their DOM defaults, each with a regular-frame alternate", () => {
    expect(ids("w")).toEqual(["dom History of Benalia", "woe The Princess Takes Flight"]);
    expect(ids("u")).toEqual(["dom The Antiquities War", "thb Medomai's Prophecy", "woe Gadwick's First Duel"]);
    expect(ids("b")).toEqual(["dom The Eldest Reborn", "dom Rite of Belzenlok"]);
    expect(ids("r")).toEqual(["dom The First Eruption", "thb The Triumph of Anax"]);
    expect(ids("g")).toEqual(["dom The Mending of Dominaria", "woe Welcome to Sweettooth"]);
    for (const key of ["w", "u", "b", "r", "g"] as const) expect(FRAME_REFERENCES.saga[key]?.curated, key).toBe(true);
  });

  it("lists no print on another saga master: no FIN Summon (a saga creature), no DMU read-ahead saga, no transforming saga", () => {
    for (const ref of all()) {
      expect(ref.name, ref.name).not.toMatch(/^Summon: /);
      expect(ref.name, ref.name).not.toContain(" // ");
      // FIN's Summons print a P/T box (TODO 4.5d / 4.7); DMU's read-ahead
      // sagas a reminder box 97 px taller (chapters from 717 px, not 621);
      // NEO's sagas transform (TODO 5.5).
      expect(["fin", "dmu", "neo", "khm"], `${ref.set} ${ref.name}`).not.toContain(ref.set);
      expect(ref.face, ref.name).toBeUndefined();
    }
    const note = frameReferenceNote("saga");
    expect(note.confirm).toBe(false);
    expect(note.note).toMatch(/40K #126 The Horus Heresy/);
    expect(note.note).toMatch(/MH2 #259 Urza’s Saga/);
    expect(note.note).toMatch(/read-ahead/);
  });
});
