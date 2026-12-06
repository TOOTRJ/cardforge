import { describe, expect, it } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_SIGNATURE_KEYS } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import type { FrameTemplate } from "@/types/card";
import { frameMasterKey } from "@/components/cards/frame-layer";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameManifestEntry } from "@/lib/frames/frame-url";

// ---------------------------------------------------------------------------
// TODO 4.10e (owner 2026-12-05): the 1997 frame's 2021+ REPRINT look. A
// black-bordered spell, creature, artifact, enchantment or land on the frame
// released from 2021 names `retroreprint` / `retrolandreprint` once it is
// verified in the card's colour — exact there — and lands where it always
// did until then: the originals' retro frame, or the M15 frame for The
// Brothers' War Retro Artifacts (a masterpiece set), the Aftermath's retro
// showcases and a coloured artifact. Secret Lair, The List, Time Spiral's
// timeshifted cards, the originals, walkers and double-faced cards never
// reach it.
// ---------------------------------------------------------------------------

const printing = (over: Partial<ScryfallCard>) =>
  ({
    id: "7a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    name: "Probe",
    set: "rvr",
    set_type: "masters",
    collector_number: "302",
    released_at: "2024-01-12",
    frame: "1997",
    border_color: "black",
    layout: "normal",
    type_line: "Creature — Archon",
    mana_cost: "{6}{W}{W}{W}",
    colors: ["W"],
    ...over,
  }) as ScryfallCard;

const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const every = (template: FrameTemplate) => KEYS.map((k) => frameComboKey(template, k));
const STANDARDS = new Set([...every("retro"), ...every("retroland"), ...every("m15"), ...every("m15artifact"), ...every("m15land")]);
const VERIFIED = new Set([...STANDARDS, ...every("retroreprint"), ...every("retrolandreprint")]);
const REASON = "PipGlyph's Retro (2021 reprints) frame isn't verified in this colour yet";
const landed = (card: ScryfallCard, verified: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(card), verified);

describe("retro/reprint — the rules' place", () => {
  it("sits before the masterpiece, showcase and old-frame rules it takes printings from", () => {
    const at = (key: string) => FRAME_SIGNATURE_KEYS.indexOf(key);
    for (const key of ["retro/reprint/masterpiece", "retro/reprint/showcase", "retro/reprint/coloured-artifact", "retro/reprint"]) {
      expect(at(key), key).toBeGreaterThan(-1);
      for (const later of ["masterpiece", "showcase", "era/1997/coloured-artifact", "era/1997"]) expect(at(key), `${key} < ${later}`).toBeLessThan(at(later));
    }
  });
});

describe("retro/reprint — a 2021+ reprint names the reprint frame once verified", () => {
  it("today's landing until then: the originals' frame, nearest, with the reprint gap's item", () => {
    for (const [over, template] of [
      [{}, "retro"],
      [{ type_line: "Land", mana_cost: "", colors: [], collector_number: "464" }, "retroland"],
      [{ set: "tsr", collector_number: "290", released_at: "2021-03-19" }, "retro"],
      [{ set: "mh3", collector_number: "388", type_line: "Creature — Eldrazi Elemental", mana_cost: "{7}", colors: [] }, "retro"],
    ] as [Partial<ScryfallCard>, FrameTemplate][]) {
      expect(frameMatchFromScryfall(printing(over)), JSON.stringify(over)).toMatchObject({
        signature: "retro/reprint",
        status: "nearest",
        template,
        onceVerified: template === "retroland" ? "retrolandreprint" : "retroreprint",
        onceVerifiedMatch: { status: "exact", reason: null },
        reason: REASON,
        blockedBy: "4.10e",
        exactLabel: "Retro (1997) frame, 2021 reprints",
      });
    }
  });

  it("exact on the reprint frame once verified in the card's colour, today's landing while it isn't", () => {
    const spell = landed(printing({}), VERIFIED);
    expect(spell).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });
    const land = landed(printing({ type_line: "Land", mana_cost: "", colors: [], collector_number: "464" }), VERIFIED);
    expect(land).toMatchObject({ frame_template: "retrolandreprint", frame_match: { status: "exact" } });
    // The colourless Eldrazi frame is the reprint frame's own `c`.
    const eldrazi = landed(printing({ set: "mh3", collector_number: "388", type_line: "Creature — Eldrazi Elemental", mana_cost: "{7}", colors: [] }), VERIFIED);
    expect(eldrazi).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });
    // Not ticked in white: the originals' frame, nearest.
    const notWhite = new Set([...VERIFIED].filter((k) => k !== frameComboKey("retroreprint", "w")));
    expect(landed(printing({}), notWhite)).toMatchObject({ frame_template: "retro", frame_match: { status: "nearest" } });
    expect(landed(printing({}), STANDARDS)).toMatchObject({ frame_template: "retro", frame_match: { status: "nearest" } });
  });

  it("The Brothers' War Retro Artifacts, the Aftermath's retro showcases and a coloured artifact keep their M15 landing until verified", () => {
    const brr = printing({ set: "brr", set_type: "masterpiece", collector_number: "2", released_at: "2022-11-18", type_line: "Artifact", mana_cost: "{4}", colors: [] });
    expect(frameMatchFromScryfall(brr)).toMatchObject({ signature: "retro/reprint/masterpiece", status: "nearest", template: "m15artifact", onceVerified: "retroreprint" });
    expect(landed(brr, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });

    const mat = printing({ set: "mat", set_type: "expansion", collector_number: "70", released_at: "2023-05-12", frame_effects: ["showcase"], type_line: "Instant", mana_cost: "{2}{G}", colors: ["G"] });
    expect(frameMatchFromScryfall(mat)).toMatchObject({ signature: "retro/reprint/showcase", status: "nearest", template: "m15", onceVerified: "retroreprint" });
    expect(landed(mat, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });

    const angel = printing({ set: "brc", set_type: "commander", collector_number: "68", released_at: "2022-11-18", type_line: "Artifact Creature — Angel", mana_cost: "{5}{W}{W}", colors: ["W"] });
    expect(frameMatchFromScryfall(angel)).toMatchObject({ signature: "retro/reprint/coloured-artifact", status: "nearest", template: "m15artifact", onceVerified: "retroreprint" });
    expect(landed(angel, VERIFIED)).toMatchObject({ frame_template: "retroreprint", color_identity: ["white"], frame_match: { status: "exact" } });
  });

  it("every other old-frame gap still names its own item: the tombstone mark stays nearest, on the reprint frame once verified", () => {
    const tombstone = printing({ frame_effects: ["tombstone"] });
    expect(frameMatchFromScryfall(tombstone)).toMatchObject({
      signature: "retro/reprint+marks",
      status: "nearest",
      template: "retro",
      onceVerifiedMatch: { status: "nearest", gaps: ["marks"], blockedBy: "4.7" },
    });
    expect(landed(tombstone, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "nearest" } });
  });
});

describe("retro/reprint — what never reaches it", () => {
  it("the originals, Time Spiral's timeshifted cards and The List keep their landing", () => {
    expect(frameMatchFromScryfall(printing({ set: "tmp", collector_number: "1", released_at: "1997-10-14" }))).toMatchObject({ signature: "era/1997", status: "exact" });
    expect(frameMatchFromScryfall(printing({ set: "tsb", collector_number: "1", released_at: "2006-10-06" })).signature).toBe("era/1997+timeshifted-frame");
    expect(frameMatchFromScryfall(printing({ set: "plst", collector_number: "TSR-392", released_at: "2021-07-23" })).signature).toBe("era/1997+reprint-colours");
  });

  it("Secret Lair's mixed designs, a white or silver border, a walker and a double-faced card keep theirs", () => {
    expect(frameMatchFromScryfall(printing({ set: "sld", set_type: "box", collector_number: "286" })).signature).toBe("era/1997+reprint-colours");
    expect(frameMatchFromScryfall(printing({ border_color: "silver" })).signature).not.toMatch(/^retro\/reprint/);
    const walker = printing({ set: "inr", collector_number: "475", type_line: "Legendary Planeswalker — Liliana", mana_cost: "{1}{B}{B}", colors: ["B"], loyalty: "3" });
    expect(frameMatchFromScryfall(walker).signature).toBe("era/1997/planeswalker");
  });
});

// ---------------------------------------------------------------------------
// The #870 check (2026-12-05): a two-colour GOLD reprint prints ONE gold
// frame (GOLD_PAIR_TEMPLATES, measured on 21 prints), so it is exact on the
// reprint frame once verified — never the "split frame" gap; a HYBRID
// reprint (RVR #363 Deathrite Shaman: the body split black | green over a
// parchment box) still is the hybrid gap's. And a two-colour LAND reaches
// the reprint land frame once its keys are ticked as retroland's are — its
// `m` with them: the pairs ride that tick (owner V-A, 2026-09-29).
// ---------------------------------------------------------------------------
describe("retro/reprint — two colours", () => {
  it("a gold card, a gold artifact and a gold showcase are exact on the reprint frame once verified", () => {
    // TSR #370 Abrupt Decay: one gold frame on the print.
    const decay = printing({ name: "Abrupt Decay", set: "tsr", collector_number: "370", released_at: "2021-03-19", type_line: "Instant", mana_cost: "{B}{G}", colors: ["B", "G"] });
    expect(frameMatchFromScryfall(decay)).toMatchObject({
      signature: "retro/reprint+two-colour",
      status: "nearest",
      template: "retro",
      onceVerified: "retroreprint",
      onceVerifiedMatch: { status: "exact", reason: null },
    });
    expect(landed(decay, VERIFIED)).toMatchObject({ frame_template: "retroreprint", color_identity: ["multicolor"], frame_match: { status: "exact", reason: null } });
    const construct = printing({ name: "Gold Construct", set: "brc", set_type: "commander", collector_number: "70", released_at: "2022-11-18", type_line: "Artifact Creature — Construct", mana_cost: "{2}{W}{U}", colors: ["W", "U"] });
    expect(frameMatchFromScryfall(construct)).toMatchObject({ signature: "retro/reprint/coloured-artifact+two-colour", onceVerifiedMatch: { status: "exact" } });
    expect(landed(construct, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });
    const showcase = printing({ name: "Gold Showcase", set: "mat", set_type: "expansion", collector_number: "83", released_at: "2023-05-12", frame_effects: ["showcase"], type_line: "Legendary Creature — Merfolk", mana_cost: "{2}{G}{U}", colors: ["G", "U"] });
    expect(frameMatchFromScryfall(showcase)).toMatchObject({ signature: "retro/reprint/showcase+two-colour", onceVerifiedMatch: { status: "exact" } });
    expect(landed(showcase, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "exact" } });
    // …and nowhere else did the gold-split gap drop: the M15 frames it lands
    // on until then keep it.
    expect(frameMatchFromScryfall(construct)).toMatchObject({ status: "nearest", template: "m15artifact" });
  });

  it("a hybrid card is still the hybrid gap's: nearest on the reprint frame, verified or not", () => {
    const deathrite = printing({ name: "Deathrite Shaman", collector_number: "363", type_line: "Creature — Elf Shaman", mana_cost: "{B/G}", colors: ["B", "G"] });
    expect(frameMatchFromScryfall(deathrite)).toMatchObject({ signature: "retro/reprint+two-colour-hybrid", status: "nearest", onceVerifiedMatch: { status: "nearest", gaps: ["two-colour-hybrid"] } });
    expect(landed(deathrite, VERIFIED)).toMatchObject({ frame_template: "retroreprint", frame_match: { status: "nearest" } });
  });

  it("a two-colour land reaches the reprint land frame once its keys are ticked as retroland's — its m with them", () => {
    const fountain = printing({ name: "Hallowed Fountain", collector_number: "404", type_line: "Land — Plains Island", mana_cost: "", colors: [], color_identity: ["W", "U"], produced_mana: ["W", "U"] });
    const asRetroland = new Set([...STANDARDS, ...every("retroreprint"), ...every("retrolandreprint")]);
    expect(landed(fountain, asRetroland)).toMatchObject({ frame_template: "retrolandreprint", frame_match: { status: "exact" } });
    // Without the m tick a two-colour land never reaches it (the gate keys a
    // pair on `m`): it keeps retroland.
    const noM = new Set([...asRetroland].filter((key) => key !== frameComboKey("retrolandreprint", "m")));
    expect(landed(fountain, noM)).toMatchObject({ frame_template: "retroland" });
  });
});

// ---------------------------------------------------------------------------
// The land frame's m is the PLAIN land (owner 2026-12-05): the reprints'
// three-colour lands print its orange box, so they import exact onto it, and
// a two-colour land with its switch off draws it too. (On the first #870
// heads m was retroland's gold-box stand-in, which no reprint wears.)
// ---------------------------------------------------------------------------
describe("retro/reprint — the land frame's m", () => {
  const plainLand = frameManifestEntry("/frames/retrolandreprint/c.png")!.sha256;
  const drawn = (key: string) => frameManifestEntry(`/frames/retrolandreprint/${key}.png`)?.sha256;
  const land = getFrameProfile("retrolandreprint");

  it("BRC #173 and #179, the reprints' three-colour lands, import exact onto the plain land", () => {
    for (const [cn, name, ci] of [["173", "Arcane Sanctum", ["W", "U", "B"]], ["179", "Crumbling Necropolis", ["U", "B", "R"]]] as const) {
      const tri = printing({ name, set: "brc", set_type: "commander", collector_number: cn, released_at: "2022-11-18", type_line: "Land", mana_cost: "", colors: [], color_identity: [...ci], produced_mana: [...ci] });
      const got = landed(tri, VERIFIED);
      expect(got, name).toMatchObject({ frame_template: "retrolandreprint", color_identity: ["multicolor"], frame_match: { status: "exact" } });
      const key = frameMasterKey(land, got.color_identity, { cardType: "land" }, {});
      expect(key, name).toBe("m");
      expect(drawn(key), name).toBe(plainLand);
    }
  });

  it("a two-colour land draws the plain land with its switch off, its pair with it on", () => {
    const off = frameMasterKey(land, ["white", "blue"], { cardType: "land" }, { twoColor: false });
    expect(off).toBe("m");
    expect(drawn(off)).toBe(plainLand);
    expect(frameMasterKey(land, ["white", "blue"], { cardType: "land" }, { twoColor: true })).toBe("wu");
    expect(drawn("wu")).not.toBe(plainLand);
  });
});
