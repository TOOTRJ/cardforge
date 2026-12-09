import { describe, expect, it } from "vitest";
import printingsData from "@/tests/unit/cards/fixtures/reference-printings.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { WALKER_ROW_BOX_PINS } from "@/lib/scryfall/frame-signatures";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7's tall walker: the registry's `planeswalker/tall/2015`. A walker on
// the plain 2015 frame with FOUR printed rows or more (walkerRowCount)
// prints the tall box: nearest on m15pw — where the import always landed —
// until m15pwtall is verified in its colour, then exact on it. The bordered
// printings whose box isn't the one their rows pick (the census of all 999
// black-bordered one-faced 2015-frame walker printings, 2026-12-09) are
// WALKER_ROW_BOX_PINS: the era rule's `row-box` gap. The reference printings
// are the captured ones (tests/unit/cards/fixtures/reference-printings.json);
// the others are built here from Scryfall's own fields.
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const ref = (id: string) => scryfallCardSchema.parse(printings[id]) as ScryfallCard;
const CHANDRA_KLD = ref("ff8086cd-b868-4f4e-823e-2635ad7ebc07");
const TEFERI_M21 = ref("9c0c61e3-9f3d-4e7f-9046-0ea336dd8a2d");
const BOLAS_WAR = ref("98b68dea-a7be-4f99-8a50-4c8cf0e0f7a9");
const TEZZERET_EOE = ref("02e8e540-8aa3-4e6a-9a11-c3949cab5f0f");
const KARN_DOM = ref("07a3d9e8-8597-498b-869c-cff79e0df516");

const printing = (over: Partial<ScryfallCard>) =>
  scryfallCardSchema.parse({
    id: "6c2a1d4e-3b5f-4a7c-9d8e-1f2a3b4c5d6e",
    object: "card",
    name: "Probe",
    lang: "en",
    layout: "normal",
    set: "war",
    set_type: "expansion",
    collector_number: "1",
    released_at: "2019-05-03",
    frame: "2015",
    border_color: "black",
    rarity: "mythic",
    type_line: "Legendary Planeswalker — Probe",
    mana_cost: "{2}{W}{W}",
    colors: ["W"],
    color_identity: ["W"],
    loyalty: "4",
    oracle_text: "+1: A.\n−2: B.\n−7: C.",
    ...over,
  }) as ScryfallCard;

const GIDEON_WAR = printing({
  name: "Gideon Blackblade",
  collector_number: "13",
  mana_cost: "{1}{W}{W}",
  oracle_text:
    "During your turn, Gideon Blackblade is a 4/4 Human Soldier creature with indestructible that's still a planeswalker.\nPrevent all damage that would be dealt to Gideon Blackblade during your turn.\n+1: Up to one other target creature you control gains your choice of vigilance, lifelink, or indestructible until end of turn.\n−6: Exile target nonland permanent.",
});
const KAITO_NEO = printing({
  name: "Kaito Shizuki",
  set: "neo",
  collector_number: "226",
  released_at: "2022-02-18",
  mana_cost: "{1}{U}{B}",
  colors: ["B", "U"],
  color_identity: ["B", "U"],
  oracle_text:
    "At the beginning of your end step, if Kaito entered this turn, he phases out.\n+1: Draw a card. Then discard a card unless you attacked this turn.\n−2: Create a 1/1 blue Ninja creature token with \"This token can't be blocked.\"\n−7: You get an emblem.",
});
const PLAYTEST = printing({
  name: "Chandra, Pride of Avishkar",
  set: "punk",
  set_type: "funny",
  collector_number: "2027-04",
  released_at: "2026-11-13",
  promo_types: ["playtest"],
  mana_cost: "{3}{R}{R}",
  colors: ["R"],
  color_identity: ["R"],
  oracle_text: "Gruulfriends — a static.\n+1: A.\n−2: B.\n−7: C.",
});

const EVERY = ["w", "u", "b", "r", "g", "c", "m"];
const ticked = (...templates: FrameTemplate[]) => new Set(templates.flatMap((t) => EVERY.map((k) => frameComboKey(t, k))));

describe("planeswalker/tall/2015 (TODO 4.7's tall walker)", () => {
  it("names the tall box for a four-row walker: nearest on m15pw, exact on m15pwtall once verified", () => {
    for (const card of [CHANDRA_KLD, TEFERI_M21, BOLAS_WAR, TEZZERET_EOE]) {
      const match = frameMatchFromScryfall(card);
      expect({ signature: match.signature, status: match.status, template: match.template, onceVerified: match.onceVerified, blockedBy: match.blockedBy }, card.name).toEqual({
        signature: "planeswalker/tall/2015",
        status: "nearest",
        template: "m15pw",
        onceVerified: "m15pwtall",
        blockedBy: "4.7",
      });
      expect(match.reason, card.name).toBe("PipGlyph's tall planeswalker frame isn't verified yet");
      // Not ticked: the landing m15pw always had.
      const before = finalizeImportMatch(mapScryfallToFormPatch(card), ticked("m15pw"));
      expect([before.frame_template, before.frame_match?.status], card.name).toEqual(["m15pw", "nearest"]);
      // Ticked: exact on the tall box.
      const after = finalizeImportMatch(mapScryfallToFormPatch(card), ticked("m15pw", "m15pwtall"));
      expect([after.frame_template, after.frame_match?.template, after.frame_match?.status], card.name).toEqual(["m15pwtall", "m15pwtall", "exact"]);
    }
  });

  it("leaves a three-row walker exact on m15pw, as main", () => {
    const match = frameMatchFromScryfall(KARN_DOM);
    expect([match.signature, match.status, match.template]).toEqual(["era/2015", "exact", "m15pw"]);
    const after = finalizeImportMatch(mapScryfallToFormPatch(KARN_DOM), ticked("m15pw", "m15pwtall"));
    expect(after.frame_template).toBe("m15pw");
  });

  it("keeps a two-colour four-row walker's gap (the tall box's pairs are a later step)", () => {
    const match = frameMatchFromScryfall(KAITO_NEO);
    expect(match.signature).toBe("planeswalker/tall/2015+two-colour");
    expect(match.status).toBe("nearest");
    const after = finalizeImportMatch(mapScryfallToFormPatch(KAITO_NEO), ticked("m15pw", "m15pwtall"));
    expect(after.frame_template).toBe("m15pwtall");
    expect(after.frame_match?.status).toBe("nearest");
  });

  it("leaves a playtest walker where main landed it", () => {
    const match = frameMatchFromScryfall(PLAYTEST);
    expect(match.signature).not.toMatch(/^planeswalker\/tall/);
    expect(finalizeImportMatch(mapScryfallToFormPatch(PLAYTEST), ticked("m15pw", "m15pwtall")).frame_template).toBe("m15pw");
  });

  it("pins the bordered printings that print the other box than their rows pick (row-box, 4.7)", () => {
    expect(WALKER_ROW_BOX_PINS.war).toEqual(["13", "13★"]);
    expect(WALKER_ROW_BOX_PINS.pwar).toEqual(["13p", "13s", "13s★"]);
    expect(WALKER_ROW_BOX_PINS.sld).toEqual(["503"]);
    expect(WALKER_ROW_BOX_PINS.rvr).toEqual(["20"]);
    expect(WALKER_ROW_BOX_PINS.unf).toEqual(expect.arrayContaining(["166", "452"]));
    const match = frameMatchFromScryfall(GIDEON_WAR);
    expect({ signature: match.signature, status: match.status, template: match.template, blockedBy: match.blockedBy }).toEqual({
      signature: "era/2015+row-box",
      status: "nearest",
      template: "m15pw",
      blockedBy: "4.7",
    });
    // The rows (two statics share one) pick the regular box: it lands there.
    expect(finalizeImportMatch(mapScryfallToFormPatch(GIDEON_WAR), ticked("m15pw", "m15pwtall")).frame_template).toBe("m15pw");
  });

  it("the chooser: m15pw for a four-row walker until the tall box is ticked; no chooser once it is (exact)", () => {
    const plan = (keys: ReadonlySet<string>) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(CHANDRA_KLD), keys), keys);
    const before = plan(ticked("m15pw"));
    expect(before.mode).toBe("choose");
    if (before.mode !== "choose") return;
    expect(before.preselected).toEqual({ template: "m15pw" });
    expect(before.options.map((o) => o.template)).toEqual(["m15pw"]);
    // (…the request log's "Not yet verified": the frame exists.)
    expect(before.match.reason).toBe("not yet verified in red");
    expect(plan(ticked("m15pw", "m15pwtall")).mode).toBe("none");
  });

  it("a borderless four-row walker lands on m15pw as before (1.18); once the bordered tall box is ticked the chooser drops m15pw for it", () => {
    const teferi = ref("ba95c4fc-f0fc-4bfe-bef7-694c3d82a6c7"); // M21 #281, the tall borderless box
    const plan = (keys: ReadonlySet<string>) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(teferi), keys), keys);
    const borderless = ["m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[];
    const before = plan(ticked("m15pw", ...borderless));
    const after = plan(ticked("m15pw", "m15pwtall", ...borderless));
    expect(finalizeImportMatch(mapScryfallToFormPatch(teferi), ticked("m15pw", "m15pwtall", ...borderless)).frame_template).toBe("m15pw");
    expect(before.mode).toBe("choose");
    expect(after.mode).toBe("choose");
    if (before.mode !== "choose" || after.mode !== "choose") return;
    expect(before.preselected).toEqual({ template: "m15pw" });
    // (m15pw no longer fits four rows there: its row twin, the bordered
    // tall box, is preselected in its place — never the edge-to-edge frame,
    // whose window Scryfall's art crop can't fill — with the printing's own
    // tall borderless box beside it.)
    expect(after.preselected).toEqual({ template: "m15pwtall" });
    expect(after.options.map((o) => o.template)).not.toContain("m15pw");
    expect(after.options.map((o) => o.template)).toEqual(expect.arrayContaining(["m15pwtall", "m15borderlesspwtall"]));
  });
});
