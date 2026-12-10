import { describe, expect, it } from "vitest";
import printingsData from "@/tests/unit/cards/fixtures/reference-printings.json";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { WALKER_ROW_BOX_PINS } from "@/lib/scryfall/frame-signatures";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import type { FrameTemplate } from "@/types/card";
import { allFixturePrintings } from "./fixture-printings";

// ---------------------------------------------------------------------------
// TODO 4.7's tall walker: the registry's `planeswalker/tall/2015`. A walker on
// the plain 2015 frame with FOUR printed rows or more (walkerRowCount)
// prints the tall box. Until m15pwtall is verified in its colour the regular
// box STANDS IN — exact on m15pw, as main imported it, no chooser (the #896
// check, R3); once it is, exact on the tall box. A borderless, showcase or
// Double Feature four-row printing lands on m15pw (1.18) — on its tall twin
// once that is verified (finalizeImportMatch, R4), on every path. The bordered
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
  it("names the tall box for a four-row walker: the regular box stands in EXACT until m15pwtall is verified, exact on it after", () => {
    for (const card of [CHANDRA_KLD, TEFERI_M21, BOLAS_WAR, TEZZERET_EOE]) {
      const match = frameMatchFromScryfall(card);
      expect({ signature: match.signature, status: match.status, template: match.template, onceVerified: match.onceVerified }, card.name).toEqual({
        signature: "planeswalker/tall/2015",
        status: "exact",
        template: "m15pw",
        onceVerified: "m15pwtall",
      });
      // Not ticked: main's import — exact on m15pw, nothing waits (no
      // "not yet verified", no request row).
      const before = finalizeImportMatch(mapScryfallToFormPatch(card), ticked("m15pw"));
      expect([before.frame_template, before.frame_match?.status, before.frame_match?.unverified, before.frame_match?.reason ?? null], card.name).toEqual(["m15pw", "exact", undefined, null]);
      // …ticked in another colour only: the same.
      const elsewhere = new Set([...ticked("m15pw"), frameComboKey("m15pwtall", card.colors?.length === 1 ? card.colors[0]!.toLowerCase() === "w" ? "u" : "w" : "w")]);
      expect(finalizeImportMatch(mapScryfallToFormPatch(card), elsewhere).frame_template, card.name).toBe("m15pw");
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

  it("leaves a two-colour four-row walker on m15pw's pair dress (the walker pairs; the tall box's pairs are a later step)", () => {
    const match = frameMatchFromScryfall(KAITO_NEO);
    expect(match.signature).not.toMatch(/^planeswalker\/tall/);
    expect(match.onceVerified).toBeUndefined();
    const after = finalizeImportMatch(mapScryfallToFormPatch(KAITO_NEO), ticked("m15pw", "m15pwtall"));
    expect(after.frame_template).toBe("m15pw");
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

  it("the chooser: none for a plain four-row walker, before the tick (exact on m15pw, as main) and after it (exact on the tall box)", () => {
    const plan = (keys: ReadonlySet<string>) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(CHANDRA_KLD), keys), keys);
    expect(plan(ticked("m15pw")).mode).toBe("none");
    expect(plan(ticked("m15pw", "m15pwtall")).mode).toBe("none");
  });

  it("a borderless four-row walker lands on m15pw as before (1.18), and on the bordered tall box once that is ticked — the chooser preselecting it", () => {
    const teferi = ref("ba95c4fc-f0fc-4bfe-bef7-694c3d82a6c7"); // M21 #281, the tall borderless box
    const plan = (keys: ReadonlySet<string>) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(teferi), keys), keys);
    const borderless = ["m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[];
    const before = plan(ticked("m15pw", ...borderless));
    const after = plan(ticked("m15pw", "m15pwtall", ...borderless));
    expect(finalizeImportMatch(mapScryfallToFormPatch(teferi), ticked("m15pw", ...borderless)).frame_template).toBe("m15pw");
    const landed = finalizeImportMatch(mapScryfallToFormPatch(teferi), ticked("m15pw", "m15pwtall", ...borderless));
    expect([landed.frame_template, landed.frame_match?.template, landed.frame_match?.landOn]).toEqual(["m15pwtall", "m15borderlesspwtall", "m15pwtall"]);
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

  const fixture = (set: string, number: string) => {
    for (const card of allFixturePrintings().values()) if (card.set === set && card.collector_number === number) return card;
    throw new Error(`no fixture printing ${set} #${number}`);
  };
  /** Where each path that finalizes an import lands the printing: the
   *  creator's import, the AI deck remix, Bulk Customize and Re-art. */
  const everyPath = (card: ScryfallCard, keys: ReadonlySet<string>) => {
    const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), keys);
    const remix = scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, keys);
    const plan = (choices: typeof DEFAULT_BULK_CHOICES, removeWatermark: boolean) =>
      planCustomizedCard({ patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: keys, choices, removeWatermark });
    // (Bulk Customize as list-stamp-landings-main.test.ts runs it: the
    // printing's set symbol, the watermark off — a printing whose set
    // symbol it can't draw is refused there, as on main: "refused".)
    const bulk = plan({ ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, true);
    const reart = plan({ ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" }, false);
    return {
      import: finalized.frame_template,
      remix: remix.ok ? remix.mechanics.frame_template : null,
      bulk: bulk.ok ? bulk.payload.frame_style.template : "refused",
      reart: reart.ok ? reart.payload.frame_style.template : null,
    };
  };
  const on = (template: FrameTemplate, bulk: "refused" | null = null) => ({ import: template, remix: template, bulk: bulk ?? template, reart: template });

  it("every path lands a four-row printing on the tall box once it is ticked — on m15pw short of it (R4)", () => {
    const borderless = ["m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[];
    for (const [card, bulk] of [
      [CHANDRA_KLD, null],
      [ref("ba95c4fc-f0fc-4bfe-bef7-694c3d82a6c7"), null],
      [fixture("dbl", "208"), "refused"],
    ] as const) {
      expect(everyPath(card, ticked("m15pw", ...borderless)), card.name).toEqual(on("m15pw", bulk));
      expect(everyPath(card, ticked("m15pw", "m15pwtall", ...borderless)), card.name).toEqual(on("m15pwtall", bulk));
    }
  });

  it("a showcase or Double Feature four-row walker names the tall box as its nearest stand-in once it is ticked", () => {
    const wrenn = fixture("dbl", "208"); // Wrenn and Seven, Double Feature
    const before = finalizeImportMatch(mapScryfallToFormPatch(wrenn), ticked("m15pw"));
    expect([before.frame_template, before.frame_match?.status, before.frame_match?.template, before.frame_match?.landOn]).toEqual(["m15pw", "nearest", "m15pw", undefined]);
    const after = finalizeImportMatch(mapScryfallToFormPatch(wrenn), ticked("m15pw", "m15pwtall"));
    // (The match names the tall box where it named m15pw: "Nearest frame",
    // never "Frame substituted".)
    expect([after.frame_template, after.frame_match?.status, after.frame_match?.template, after.frame_match?.landOn]).toEqual(["m15pwtall", "nearest", "m15pwtall", undefined]);
  });

  it("keeps m15pw's pair dress for a four-row walker that prints the two-colour frame, on every path", () => {
    // DMU #370 Ajani, Sleeper Agent (stained-glass showcase, G/W) and MKM
    // #335 Kaya, Spirits' Justice (borderless, W/B): gold, the pair named
    // by `color_pair`, `printed_two_color`.
    for (const card of [fixture("dmu", "370"), fixture("mkm", "335")]) {
      const mapped = mapScryfallToFormPatch(card);
      expect([mapped.printed_two_color, mapped.color_pair !== undefined], card.name).toEqual([true, true]);
      expect(everyPath(card, ticked("m15pw", "m15pwtall", "m15borderlesspw", "m15borderlesspwtall")), card.name).toEqual(on("m15pw"));
    }
  });

  it("a second pass reads the stand-in's \"not yet verified\" back as exact: it lands as a single pass would", () => {
    for (const card of [CHANDRA_KLD, TEZZERET_EOE]) {
      const first = finalizeImportMatch(mapScryfallToFormPatch(card), new Set());
      expect([first.frame_match?.status, first.frame_match?.unverified], card.name).toEqual(["nearest", true]);
      for (const keys of [ticked("m15pw"), ticked("m15pw", "m15pwtall")]) {
        expect(finalizeImportMatch(first, keys), card.name).toEqual(finalizeImportMatch(mapScryfallToFormPatch(card), keys));
      }
    }
  });

  it("the chooser agrees with the landing for a printing that prints the two-colour frame: m15pw preselected, the tall box never offered (the #896 re-check R3)", () => {
    const keys = ticked("m15pw", "m15pwtall", "m15borderlesspw", "m15borderlesspwtall");
    const modes: string[] = [];
    for (const [set, number] of [["mkm", "335"], ["dmu", "375"], ["snc", "348"], ["snc", "448"], ["dmu", "370"], ["dmu", "371"], ["mh2", "368"]] as const) {
      const card = fixture(set, number);
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), keys);
      expect(finalized.frame_template, `${set} #${number}`).toBe("m15pw");
      const plan = importFramePlan(finalized, keys);
      modes.push(plan.mode);
      if (plan.mode !== "choose") continue;
      expect(plan.preselected, `${set} #${number}`).toEqual({ template: "m15pw" });
      expect(plan.options.map((o) => o.template), `${set} #${number}`).not.toContain("m15pwtall");
    }
    // (Every one of them asks: none is exact on its own frame here.)
    expect(modes).toEqual(Array(7).fill("choose"));
  });
});
