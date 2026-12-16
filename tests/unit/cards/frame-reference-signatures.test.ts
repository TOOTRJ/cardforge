import { describe, expect, it } from "vitest";
import referencesData from "@/lib/cards/frame-references.json";
import printingsData from "./fixtures/reference-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, frontFacePairFromScryfall, printsTwoColorFrame } from "@/lib/scryfall/import-mapper";
import { TWO_COLOR_PAIRS, frameComboKey, framePairReferenceOptions } from "@/lib/cards/frame-reference-registry";
import { withVerification } from "@/lib/creator/frame-resolve";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { backBodyFor, dfcBodyOf, dfcIconFamilyFromEffects, dfcLookOf, templateHasBackFace } from "@/lib/cards/dfc";
import { parseTypeLine } from "@/lib/scryfall/import-mapper";
import type { FrameTemplate } from "@/types/card";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 1.4 (c): every frame-registry reference printing resolves, through
// the frame signature registry, to its OWN template (exact or nearest) and
// passes the pin check (validateReferenceForCombo) — except the documented
// allowlist below. The printings were captured once from Scryfall
// (/cards/collection, 2026-09-28; TODO 4.49's token pins 2026-09-29; TODO
// 5.8's Ixalan parchment land backs 2026-12-05; TODO 5.13b's walker
// printings, the 5.13 research's capture of 2026-12-05) and
// trimmed to the fields the validator and the resolver read
// (tests/unit/cards/fixtures/reference-printings.json, keyed by Scryfall id;
// it keeps the M20+ token prints 4.49 moved off the arch frames for 4.48 /
// 4.50); no network in tests.
// ---------------------------------------------------------------------------

type Ref = { name: string; set: string; scryfallId: string; face?: 1; note?: string };
const registry = referencesData as unknown as Record<
  string,
  { colors: Record<string, Ref[] | null> }
>;
const printings = printingsData as Record<string, unknown>;

// "template/colour#index" → why the reference stays although its signature
// resolves to another template. Each is the DEFAULT reference of a combo
// production has verified, which this registry never replaces: the owner
// re-verifies it against an alternate that resolves to the row's template.
//
// The m15snow w/b/g rows are gone (TODO 1.4 owner step A6, done on
// production 2026-09-29): the owner re-verified those combos against Search
// for Glory KHM #27, Priest of the Haunted Edge KHM #104 and Sculptor of
// Winter KHM #193, which are now their defaults; the non-snow printings
// (Axgard Braggart, Deathknell Berserker, Sarulf's Packmate) left the
// registry.
// The Spacecraft's borderless dress (TODO 4.27a step 2) is no import's
// landing: as every edge-to-edge frame its printings land on the bordered
// equivalent (Scryfall's art crop is the window, 1.18) — the bordered station
// frame once verified. Its two printings are still the look it is verified
// against.
const ALLOWLIST: Record<string, string> = {
  // Future Sight printed no gold card, so the 2007 frame's gold references
  // are the 2024 redrawing's (TODO 4.15): since 4.15d they resolve to that
  // drawing's own frame (`future/reprint`), whose `m` they reference too.
  "future/m#0":
    "Future Sight printed no gold card: MB2 #138 O-Kagachi is the 2024 redrawing's gold, the shapes and hue the 2007 gold is judged by; it resolves to futurereprint (4.15d), whose m it references too",
  "future/m#1":
    "Future Sight printed no gold card: PF25 #3 The First Sliver is the 2024 redrawing's gold, the shapes and hue the 2007 gold is judged by; it resolves to futurereprint (4.15d), whose m it references too",
  "m15borderlessstation/m#0":
    "an edge-to-edge frame (borderless): EOC #1 resolves to the borderless artifact frame and lands on the bordered station frame; it is the printing the dress is verified against",
  "m15borderlessstation/m#1":
    "an edge-to-edge frame (borderless): EOC #2 resolves to the borderless artifact frame and lands on the bordered station frame; it is the printing the dress is verified against",
  // The bordered tall walker (TODO 4.7's tall walker): KLD #110 prints four
  // rows on the TALL box, so it resolves to m15pwtall once verified — and
  // stays m15pw's verified default r (it leads m15pwtall/r too).
  "m15pw/r#0":
    "verified default (curated); Chandra, Torch of Defiance KLD #110 prints four rows on the tall box, so it resolves to m15pwtall (planeswalker/tall/2015) — whose r it references too",
  // The extended-art frame's colourless artifact (TODO 4.5f): NEO #497
  // Mechtitan Core is an extended-art Vehicle — since the extended-art
  // Vehicle frame it resolves there (`extendedart/vehicle`), and it stays
  // extendedart/c's second reference (the silver artifact bars and box it
  // was picked for are the same pixels; c#0 BRO The Stasis Coffin resolves
  // to extendedart).
  "extendedart/c#1":
    "verified reference; NEO #497 Mechtitan Core is an extended-art Vehicle, so it resolves to extendedartvehicle (extendedart/vehicle, TODO 4.5f) — its silver artifact bars and box are extendedart's own; c#0 resolves to extendedart",
  "m15devoid/c#0":
    "verified default; no colourless devoid printing exists, so the row is referenced to BFZ's colourless Eldrazi frame (Kozilek's Channeler BFZ #10)",
  // The 2022 design's one printed left-disc Wastes is FIN #309, in the
  // Universes Beyond bars (TODO 4.25 / 4.39): since `m15fullartlandub` it
  // resolves there (`fullart/basic/ub`), and it stays the verified default
  // of `m15fullartland/c` (4.39: the owner signed the bar tone off on it).
  "m15fullartland/c#0":
    "verified default (4.39, the owner's tone sign-off); FIN #309 is the 2022 design's one printed left-disc Wastes, in the Universes Beyond bars, so it resolves to m15fullartlandub — whose c it references too",
  // The borderless light box (TODO 4.37): no one-faced print sets its whole
  // look; the light double-faced FRONTS do — the registry sends them to the
  // double-faced bodies (borderless/dfc/light, 5.7), and each is the light
  // look the frame is verified against (its second reference, Secret Lair's
  // 2026 run, resolves to this frame once verified).
  "m15borderlesslight/w#0": "a light double-faced front (Archangel Avacyn SLD #1156): borderless/dfc/light names the double-faced bodies; the one print of the whole light look in white",
  "m15borderlesslight/u#0": "a light double-faced front (Delver of Secrets SLD #722): borderless/dfc/light names the double-faced bodies; the one print of the whole light look in blue",
  "m15borderlesslight/b#0": "a light double-faced front (Bloodline Keeper SLD #1157): borderless/dfc/light names the double-faced bodies; the one print of the whole light look in black",
  "m15borderlesslight/g#0": "a light double-faced front (Esika SLD #1155): borderless/dfc/light names the modal bodies; the one print of the whole light look in green",
  // The transform walker front (TODO 5.13b): the import drops a printing's
  // walker face until the walker import (5.13e), so a walker-front printing
  // resolves where it always has (no signature names the body yet:
  // TEMPLATES_WITHOUT_PRINTED_SIGNATURE); each is the print the body is
  // verified against.
  "m15pwdfcfront/u#0": "ECL #61 Oko, Lorwyn Liege: a walker front — the import drops the walker face until 5.13e; the blue walker front's one mono print",
  "m15pwdfcfront/g#0": "V17 #9 Garruk Relentless: a walker front (the sun) — the import drops the walker face until 5.13e",
  "m15pwdfcfront/g#1": "INR #197 Garruk Relentless: a walker front (the ▲) — the import drops the walker face until 5.13e",
  // The dungeon (TODO 4.86): a dungeon printing has no import before PR 3
  // (no signature names the frame yet: TEMPLATES_WITHOUT_PRINTED_SIGNATURE);
  // each is the print its stone's tone is verified against.
  "dungeon/c#0": "Lost Mine of Phandelver: the Stone tone's print (TAFR/TCLB) — no dungeon import until PR 3",
  "dungeon/c#1": "Lost Mine of Phandelver: the Stone tone's print (OAFR/OCLB) — no dungeon import until PR 3",
  "dungeon/u#0": "Dungeon of the Mad Mage: the Slate tone's print (TAFR/TCLB) — no dungeon import until PR 3",
  "dungeon/u#1": "Dungeon of the Mad Mage: the Slate tone's print (OAFR/OCLB) — no dungeon import until PR 3",
  "dungeon/g#0": "Tomb of Annihilation: the Moss tone's print (TAFR/TCLB) — no dungeon import until PR 3",
  "dungeon/g#1": "Tomb of Annihilation: the Moss tone's print (OAFR/OCLB) — no dungeon import until PR 3",
  "dungeon/b#0": "Undercity (its front face): the Amethyst tone's print (TAFR/TCLB) — no dungeon import until PR 3",
  "dungeon/b#1": "Undercity (its front face): the Amethyst tone's print (OAFR/OCLB) — no dungeon import until PR 3",
};

type Row = { combo: string; template: FrameTemplate; colour: string; ref: Ref };
const rows: Row[] = Object.entries(registry).flatMap(([template, def]) =>
  Object.entries(def.colors).flatMap(([colour, list]) =>
    (list ?? []).map((ref, index) => ({
      combo: `${template}/${colour}#${index}`,
      template: template as FrameTemplate,
      colour,
      ref,
    })),
  ),
);

describe("frame registry references vs the signature registry (TODO 1.4 (c))", () => {
  it("has a captured printing for every reference", () => {
    const missing = rows.filter((row) => !(row.ref.scryfallId in printings)).map((row) => row.combo);
    expect(missing).toEqual([]);
    expect(rows.length).toBeGreaterThan(450);
  });

  it.each(rows)("$combo $ref.name resolves to its own template and passes the pin check", (row) => {
    const card = scryfallCardSchema.parse(printings[row.ref.scryfallId]);
    const match = frameMatchFromScryfall(card);
    const { errors } = validateReferenceForCombo(card, row.template, row.colour);
    expect(errors, row.combo).toEqual([]);
    // The modal walker bodies (TODO 5.13c): no row of lib/cards/dfc.ts's
    // tables names them and the signature registry doesn't either until the
    // editor and the import take walker faces (5.13d / 5.13e) — so their
    // references are held to what they are: a modal printing whose face
    // under test is a planeswalker. (The TRANSFORM walker bodies, 5.13b, are
    // held below: their printings are transform cards.)
    if (dfcBodyOf(row.template)?.walker && dfcBodyOf(row.template)?.layout === "modal") {
      expect(card.layout, row.combo).toBe("modal_dfc");
      expect(parseTypeLine(card.card_faces?.[row.ref.face ?? 0]?.type_line).card_type, row.combo).toBe("planeswalker");
      return;
    }
    if (row.ref.face === 1) {
      // A back body's reference (TODO 5.1a; the pin check holds the same,
      // folded into 5.0b's back-body rules): the printing's FRONT resolves
      // to a front body of its layout (once verified) — transform, or
      // 5.1b's modal — and its BACK wears this body: by its family
      // (frame_effects; the modal pair has one) and the back's type. (A
      // walker back body's printing — TODO 5.13b — is still the import's
      // walker-face drop until 5.13e: its front resolves as it always has.)
      const front = match.onceVerified ?? match.template;
      if (getFrameProfile(row.template).dfc?.walker) expect(match.signature, row.combo).toBe("dfc/walker");
      else expect(templateHasBackFace(front), `${row.combo} ${match.signature}`).toBe(true);
      const back = card.card_faces?.[1];
      const { card_type, subtypes_text } = parseTypeLine(back?.type_line);
      const layout = card.layout === "modal_dfc" ? "modal" : "transform";
      // (…in the body's look: a borderless front's back is borderless, 5.7;
      // a Saga back wears the double-faced saga back, 5.5 (b) PR 2.)
      expect(backBodyFor(layout, { cardType: card_type, subtypes: subtypes_text }, dfcIconFamilyFromEffects(card.frame_effects), dfcLookOf(row.template)), row.combo).toBe(row.template);
      return;
    }
    if (row.combo in ALLOWLIST) {
      // (Resolved as below: the frame named once verified, else the landing.)
      expect(match.onceVerified ?? match.template, `${row.combo} is allowlisted but now resolves to its own template`).not.toBe(
        row.template,
      );
      return;
    }
    // A full-art token (TODO 4.48) resolves to its own template through
    // `onceVerified`: the 2014–19 arch stands in until it is verified.
    expect(match.onceVerified ?? match.template, `${row.combo} ${match.signature} ${match.reason ?? ""}`).toBe(row.template);
    expect(match.status).not.toBe("unsupported");
  });

  it("every borderless land reference is exact, with no print variation the master doesn't draw (4.34)", () => {
    // The master tints the title bar, the type bar AND the box; the registry
    // pins the prints that don't (the dark bars, a dark type bar alone, the
    // short box) — a reference that prints one of those would have the
    // owner verify the frame against a look it doesn't draw.
    const land = rows.filter((row) => row.template === "m15borderlessland");
    // w, u and g one each (owner rounds 15 and 16), b, r, c and m two.
    expect(land.length).toBe(11);
    for (const row of land) {
      const match = frameMatchFromScryfall(scryfallCardSchema.parse(printings[row.ref.scryfallId]));
      expect({ status: match.status, gaps: match.gaps }, `${row.combo} ${row.ref.name}`).toEqual({
        status: "exact",
        gaps: undefined,
      });
    }
  });

  it("every borderless land PAIR reference is the exact borderless land in that pair, with no print variation the pair masters don't draw (TODO 4.56)", () => {
    // Two prints per pair, each a two-colour land the registry calls exact
    // on m15borderlessland with no gap left — never a dark-bar, shadow-box,
    // short-box, crowned or nicknamed print — and whose pair, in printed
    // order, is the row's.
    let checked = 0;
    for (const pair of TWO_COLOR_PAIRS) {
      for (const ref of framePairReferenceOptions("m15borderlessland", pair)) {
        const raw = printings[ref.scryfallId];
        expect(raw, `${pair} ${ref.name}: a captured printing`).toBeDefined();
        const card = scryfallCardSchema.parse(raw);
        expect({ name: card.name, set: card.set }, pair).toEqual({ name: ref.name, set: ref.set });
        const match = frameMatchFromScryfall(card);
        expect({ status: match.status, template: match.template, signature: match.signature, landOn: match.landOn, gaps: match.gaps }, `${pair} ${ref.name}`).toEqual({
          status: "exact",
          template: "m15borderlessland",
          signature: "borderless/land",
          landOn: "m15land",
          gaps: undefined,
        });
        expect(frontFacePairFromScryfall(card), ref.name).toBe(pair);
        expect(printsTwoColorFrame(card), ref.name).toBe(true);
        expect(card.frame_effects ?? [], ref.name).not.toContain("legendary");
        checked += 1;
      }
    }
    expect(checked).toBe(20);
  });

  it("Ancient Den SLD #300 still imports as the exact borderless land, though no longer a reference (owner round 16)", () => {
    // It left white's references (Monumental Henge MH3 #354 alone); the
    // registry's answer for it is unchanged: `exact` on m15borderlessland,
    // no gap, landing on the bordered land frame (1.18) — Secret Lair's
    // centred one-line print, which the master sets at the left.
    const id = "d1f4c301-6015-456a-8989-e0055402809e";
    expect(rows.some((row) => row.ref.scryfallId === id)).toBe(false);
    const card = scryfallCardSchema.parse(printings[id]);
    expect({ name: card.name, set: card.set, number: card.collector_number }).toEqual({ name: "Ancient Den", set: "sld", number: "300" });
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({ status: "exact", template: "m15borderlessland", signature: "borderless/land", landOn: "m15land" });
    expect(match.gaps).toBeUndefined();
  });

  it("every allowlisted combo is still in the registry", () => {
    const combos = new Set(rows.map((row) => row.combo));
    for (const combo of Object.keys(ALLOWLIST)) expect(combos.has(combo), combo).toBe(true);
  });

  // The textless frames (TODO 4.42, 2026-11-30) are verified against prints
  // of the black-bordered promos' design only — never a borderless one —
  // so each is the registry's `textless/2015` printing: the M15 standard
  // until the textless frame is verified in its colour, then EXACT on the
  // row's own template, no gap (a grey-rim colourless card is no reference).
  const textlessRows = rows.filter((row) => row.template === "m15textless" || row.template === "m15textlessland");
  it.each(textlessRows)("$combo $ref.name prints the textless promos' design: exact on its frame once verified (4.42a)", (row) => {
    const card = scryfallCardSchema.parse(printings[row.ref.scryfallId]);
    expect(card.border_color).toBe("black");
    const match = frameMatchFromScryfall(card);
    expect(match, `${row.combo} ${match.signature}`).toMatchObject({ signature: "textless/2015", status: "nearest", onceVerified: row.template });
    expect(match.onceVerifiedMatch).toEqual({ status: "exact", reason: null });
    const verified = withVerification(match, row.colour, new Set([frameComboKey(row.template, row.colour)]));
    expect({ status: verified.status, template: verified.template, gaps: verified.gaps }).toEqual({ status: "exact", template: row.template, gaps: undefined });
  });
  it("the textless frames' references: every colour of m15textless, and Urza's Saga alone on m15textlessland", () => {
    expect(textlessRows.filter((row) => row.template === "m15textless").map((row) => row.colour)).toEqual(
      expect.arrayContaining(["w", "u", "b", "r", "g", "c", "m"]),
    );
    expect(textlessRows.filter((row) => row.template === "m15textlessland").map((row) => `${row.colour} ${row.ref.set} ${row.ref.name}`)).toEqual([
      "c sch Urza's Saga",
    ]);
  });

  // split/m (owner 2026-11-30): verified against the GOLD half of a 2018+
  // hybrid // gold split — no gold // gold split was printed in the frame
  // the masters draw. The import of such a printing stays NEAREST on the
  // split frame (its hybrid half is undrawn: the `two-colour-hybrid` gap,
  // TODO 4.26), verified or not — the rule is not changed for the reference;
  // each reference's note tells the owner to compare the gold half.
  const splitGoldRows = rows.filter((row) => row.template === "split" && row.colour === "m");
  it.each(splitGoldRows)("$combo $ref.name: a hybrid // gold split, compared on its gold half, imports nearest (4.26)", (row) => {
    const card = scryfallCardSchema.parse(printings[row.ref.scryfallId]);
    expect(card.released_at! >= "2018-01-01", row.ref.name).toBe(true);
    const [hybridHalf, goldHalf] = card.card_faces!;
    expect(hybridHalf.mana_cost, row.ref.name).toMatch(/\{[WUBRG]\/[WUBRG]\}/);
    expect(goldHalf.mana_cost, row.ref.name).not.toMatch(/\//);
    expect(goldHalf.mana_cost!.match(/\{[WUBRG]\}/g)!.length, row.ref.name).toBeGreaterThanOrEqual(2);
    expect(row.ref.note, row.ref.name).toContain(`Compare the RIM and BARS of the gold half only — ${goldHalf.name}`);
    const match = frameMatchFromScryfall(card);
    expect(match, row.ref.name).toMatchObject({ status: "nearest", template: "split", signature: "layout/2015+two-colour-hybrid", blockedBy: "4.26" });
    const verified = withVerification(match, "m", new Set([frameComboKey("split", "m")]));
    expect(verified.status, row.ref.name).toBe("nearest");
  });
  it("split/m has its gold-half references: GRN #221 Assure // Assemble first", () => {
    expect(splitGoldRows.map((row) => `${row.ref.set} ${row.ref.name}`)[0]).toBe("grn Assure // Assemble");
    expect(splitGoldRows.length).toBeGreaterThanOrEqual(2);
  });

  // The borderless planeswalkers (TODO 4.33) are verified against these
  // printings, so each must print the dress the master draws: the light
  // bars with dark ink, in one colour, no nickname or indicator — `exact`,
  // no gap. A dark-barred black walker (BLC #78's white ink only looks
  // light over its pale art) or an `inverted` one would verify the frame
  // against a look it doesn't draw.
  const walkerRows = rows.filter((row) => row.template === "m15borderlesspw" || row.template === "m15borderlesspwtall");
  it.each(walkerRows)("$combo $ref.name prints the light borderless walker itself (4.33)", (row) => {
    const match = frameMatchFromScryfall(scryfallCardSchema.parse(printings[row.ref.scryfallId]));
    expect(match, `${row.combo} ${match.signature}`).toMatchObject({ status: "exact", signature: "borderless/planeswalker" });
    expect(match.gaps ?? []).toEqual([]);
  });
});

describe("the pin check reads the signature (TODO 1.4)", () => {
  const card = (id: string) => scryfallCardSchema.parse(printings[id]);
  const idOf = (template: string, colour: string, name: string) =>
    registry[template]!.colors[colour]!.find((ref) => ref.name.startsWith(name))!.scryfallId;

  it("accepts a Theros god on Nyx outright: an Enchantment Creature borrows it (A3)", () => {
    const heliod = card(idOf("nyx", "w", "Heliod"));
    const result = validateReferenceForCombo(heliod, "nyx", "w");
    expect(result.errors).toEqual([]);
    // No kind exception needed any more: the creator dresses it.
    expect(result.warnings.join(" ")).not.toMatch(/accepted because this printing is that frame/);
    // A creature on the saga frame is still refused.
    expect(validateReferenceForCombo(heliod, "saga", "w").errors).toHaveLength(1);
  });

  it("refuses a plain creature on Nyx, as on the artifact frame (A3, 1.7)", () => {
    const serra = card(idOf("m15", "w", "Serra Angel"));
    expect(validateReferenceForCombo(serra, "nyx", "w").errors).toEqual([
      "Serra Angel isn't an Enchantment Creature; the Nyx — Constellation frame dresses a creature only when it is an enchantment.",
    ]);
  });

  it("keeps the Ghostfire walker references through the 'this printing is that frame' warning (TODO 4.5a)", () => {
    // The Ghostfire frame dresses no planeswalker since 4.5a, but its w and
    // (only) c references are the Elspeth #411 / Ugin #409 walkers, which
    // print it: accepted with a warning until 4.5b re-homes them.
    for (const [colour, name] of [
      ["c", "Ugin"],
      ["w", "Elspeth"],
    ] as const) {
      const result = validateReferenceForCombo(card(idOf("tarkirghostfire", colour, name)), "tarkirghostfire", colour);
      expect(result.errors, name).toEqual([]);
      expect(result.warnings.join(" "), name).toMatch(
        /is a planeswalker, which the .*Ghostfire frame doesn't dress in the creator yet — accepted because this printing is that frame/,
      );
    }
  });

  it("accepts a snow artifact on the snow frame (Replicating Ring KHM #244)", () => {
    const ring = card(idOf("m15snow", "c", "Replicating Ring"));
    expect(validateReferenceForCombo(ring, "m15snow", "c").errors).toEqual([]);
  });

  it("warns when the printing's signature resolves to another template", () => {
    // The Treasure token XLN #7 — m15token/c's default until TODO 4.49's
    // re-pin (TBFZ #1 Eldrazi) — prints the ARTIFACT token frame with a text
    // box (m15tokenartifacttext's default since 4.49 (b)).
    const treasure = card("720f3e68-84c0-462e-a0d1-90236ccc494a");
    expect(treasure.name).toBe("Treasure");
    expect(validateReferenceForCombo(treasure, "m15token", "c").warnings.join(" ")).toMatch(
      /frame signature registry resolves it to the Artifact Token \(2014–2019\), text box frame, not Token \(2014–2019\)\./,
    );
    expect(validateReferenceForCombo(treasure, "m15tokenartifacttext", "c").warnings).toEqual([]);
  });

  it("a 1993-frame token resolves to the M15 token, as nearest (TODO 4.54: the Alpha token is retired)", () => {
    // No 1993-frame token was printed; a printing that claims the frame
    // lands where the 1997 and 2003 tokens do (token/old-frame, 4.43).
    const soldier = card(idOf("m20token", "w", "Soldier"));
    const oldBorder = scryfallCardSchema.parse({ ...(printings[soldier.id] as object), frame: "1993" });
    const match = frameMatchFromScryfall(oldBorder);
    expect(match.template).toBe("m15token");
    expect(match.status).toBe("nearest");
  });
});
