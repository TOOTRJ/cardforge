import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/future-sight-printings.json";
import signaturePrintings from "./fixtures/signature-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameColorsFromScryfall, frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { FUTURE_REDRAWN_FROM } from "@/lib/scryfall/frame-signatures";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { FUTURE_LILAC_KEY } from "@/lib/cards/future-ticks";
import { importedAnatomy, resolveTwoColor } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.15: the FUTURESHIFTED frame's imports. Every printing Scryfall
// gives `frame: "future"` — fixtures/future-sight-printings.json, the 253 of
// 2026-12-05 (FUT's 81, Mystery Booster 2's 136, The List's 14, Mystery
// Booster Commander's 10, the MagicFest promos, the FUT promos, Magic
// Online's three and the 30th Anniversary promo), trimmed to what the import
// reads. Owner 2026-12-05: the 2007 printing is the reference — a printing
// lands where main landed it (the M15 frame) until `future` / `futureland`
// is verified in its colour, then there, EXACT for every 2007 printing with
// a text box (and Magic Online's three renders) — since TODO 4.15b the lilac
// colourless Ghostfire on `future/c`, Dryad Arbor on the green land and the
// five duals on the land's pairs too; the 2024 redrawing names its own frame
// (TODO 4.15d: `futurereprint` / `futurelandreprint`, exact there once
// verified — the two-colour rim and the hybrid split drawn) and keeps main's
// landing until then; the textless printings are `textless/future`'s, exact
// on the textless body once verified (TODO 4.15c).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const card = (key: string) => scryfallCardSchema.parse(printings[key]);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const every = (template: FrameTemplate) => new Set(KEYS.map((k) => frameComboKey(template, k)));
const rows = Object.keys(printings).map((key) => {
  const c = card(key);
  return { key, c, match: frameMatchFromScryfall(c) };
});
const redrawn = (c: { released_at?: string | null }) => (c.released_at ?? "") >= FUTURE_REDRAWN_FROM;
/** Every M15-era frame a printing could land on, verified in every colour:
 *  main's landing is always available. */
const M15_ERA = new Set<string>(
  (["m15", "m15land", "m15artifact", "m15textless", "m15textlessland"] as FrameTemplate[]).flatMap((t) => [...every(t)]),
);

describe("the futureshifted imports", () => {
  it("covers every printing of the frame: 253, all black-bordered", () => {
    expect(rows).toHaveLength(253);
    for (const r of rows) expect([r.c.frame, r.c.border_color], r.key).toEqual(["future", "black"]);
    expect(rows.filter((r) => r.c.set === "fut")).toHaveLength(81);
    expect(rows.filter((r) => r.c.set === "mb2")).toHaveLength(136);
    expect(rows.filter((r) => redrawn(r.c))).toHaveLength(152);
  });

  it("names the futureshifted frame once verified, on main's landing until then", () => {
    for (const r of rows.filter((x) => !x.c.textless && !x.c.full_art)) {
      expect(r.match.signature.startsWith("future"), r.key).toBe(true);
      expect(r.match.status, r.key).toBe("nearest");
      // The 2024 redrawing names its own frame (TODO 4.15d).
      expect(redrawn(r.c) ? ["futurereprint", "futurelandreprint"] : ["future", "futureland"], r.key).toContain(r.match.onceVerified);
      expect(r.match.signature.startsWith("future/reprint"), r.key).toBe(redrawn(r.c));
    }
    // The textless printings keep their own rule (4.15c), and so does The
    // List's full-art Fomori Nomad (a full-art one-off, as on main).
    for (const r of rows.filter((x) => x.c.textless)) {
      expect(r.match.signature, r.key).toBe(redrawn(r.c) ? "textless/future+future-redrawn" : "textless/future");
      expect(r.match.onceVerified, r.key).toBe("futuretextless");
    }
    expect(rows.find((r) => r.key === "plst-FUT-114")!.match.signature).toBe("fullart/one-off");
  });

  it("lands exactly where main landed while unverified, and logs the ask", () => {
    for (const r of rows) {
      const raw = mapScryfallToFormPatch(r.c);
      const landed = finalizeImportMatch(raw, M15_ERA);
      expect(landed.frame_template?.startsWith("future"), r.key).toBe(false);
      expect(landed.frame_match?.status, r.key).not.toBe("exact");
      expect(frameRequestFromImport(landed, { artImported: true, source: "import", verifiedKeys: M15_ERA }), r.key).not.toBeNull();
    }
  });

  it("is exact on every 2007 printing with a text box once verified — the lilac card and the coloured lands too — and Magic Online's three", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), FUTURE_LILAC_KEY, ...every("futureland")]);
    const exact: string[] = [];
    const nearest: string[] = [];
    for (const r of rows.filter((x) => !x.c.textless)) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(r.c), ticked);
      (landed.frame_match?.status === "exact" ? exact : nearest).push(r.key);
      if (landed.frame_match?.status === "exact") {
        expect(redrawn(r.c), r.key).toBe(false);
        expect(["future", "futureland"], r.key).toContain(landed.frame_template);
        expect(frameRequestFromImport(landed, { artImported: true, source: "import", verifiedKeys: ticked }), r.key).toBeNull();
      }
    }
    const digital = (key: string) => key.startsWith("prm-") || key.startsWith("td0-");
    expect(exact.filter(digital)).toHaveLength(3);
    // 84 on PR 1; + Ghostfire, the five duals and Dryad Arbor (FUT and The
    // List) since TODO 4.15b.
    expect(exact.filter((k) => !digital(k))).toHaveLength(92);
    // The 2007 drawing's one nearest: The List's full-art Fomori Nomad.
    expect(nearest.filter((k) => !redrawn(card(k))).sort()).toEqual(["plst-FUT-114"]);
    // Every redrawn printing stays nearest, with its reason.
    for (const r of rows.filter((x) => !x.c.textless && redrawn(x.c))) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(r.c), ticked);
      expect(landed.frame_match?.status, r.key).toBe("nearest");
      expect(String(landed.frame_match?.reason), r.key).toMatch(/2024 redrawing/);
    }
  });

  it("lands the 2024 redrawing on its own frame once verified (TODO 4.15d): all 149 with a text box exact, the two-colour cards on their rim pair or the hybrid split", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), ...every("futureland"), ...every("futurereprint"), ...every("futurelandreprint")]);
    const landings: Record<string, number> = {};
    for (const r of rows.filter((x) => !x.c.textless && redrawn(x.c))) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(r.c), ticked);
      const anatomy = importedAnatomy(landed as never, landed.frame_template);
      const tag = `${landed.frame_template} ${landed.frame_match?.status}${anatomy.style.twoColor ? ` ${landed.color_pair}` : ""}`;
      landings[tag] = (landings[tag] ?? 0) + 1;
      expect(frameRequestFromImport(landed, { artImported: true, source: "import", verifiedKeys: ticked }), r.key).toBeNull();
    }
    expect(landings).toEqual({
      "futurereprint exact": 135,
      "futurelandreprint exact": 8,
      // MB2 #137 Hostage Taker, #250 Captain Sisay, #251 Gerrard, #252 Mirri,
      // #253 Xantcha: the gold card, its rim in the two colours…
      "futurereprint exact ub": 1,
      "futurereprint exact gw": 2,
      "futurereprint exact rw": 1,
      "futurereprint exact br": 1,
      // …and MB2 #136 Hogaak: the hybrid split.
      "futurereprint exact bg": 1,
    });
    // What the two draw: Hogaak's hybrid split on its own pale plate (inside
    // the green rim), Hostage Taker's rim pair on its own (the gold face
    // inside the black rim) — FrameProfile.pairPlates.
    const profile = getFrameProfile("futurereprint");
    const hogaak = finalizeImportMatch(mapScryfallToFormPatch(card("mb2-136")), ticked);
    const hogaakStyle = importedAnatomy(hogaak as never, hogaak.frame_template).style;
    expect(resolveTwoColor(profile, hogaakStyle, { colors: ["black", "green"], cost: hogaak.cost ?? null, cardType: "creature" })).toEqual({ pair: "bg", dress: "hybrid", masterKey: "bg-h", plateKey: "bg-h" });
    const hostage = finalizeImportMatch(mapScryfallToFormPatch(card("mb2-137")), ticked);
    const hostageStyle = importedAnatomy(hostage as never, hostage.frame_template).style;
    expect(resolveTwoColor(profile, hostageStyle, { colors: ["blue", "black"], cost: hostage.cost ?? null, cardType: "creature" })).toEqual({ pair: "ub", dress: "split", masterKey: "ub", plateKey: "ub" });
    // Until it is verified: main's landing — the 2007 frame where THAT is
    // verified (nearest, the 2024 reason), the two-colour switch off.
    const without2024 = new Set([...M15_ERA, ...every("future"), ...every("futureland")]);
    for (const key of ["mb2-137", "mb2-147", "mb2-239"]) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(card(key)), without2024);
      expect([landed.frame_template?.startsWith("future"), landed.frame_template?.includes("reprint"), landed.frame_match?.status], key).toEqual([true, false, "nearest"]);
      expect(String(landed.frame_match?.reason), key).toMatch(/2024 redrawing/);
      expect(importedAnatomy(landed as never, landed.frame_template).style.twoColor, key).toBeFalsy();
    }
  });

  it("lands the lilac colourless card on `c` and the coloured lands on their colour or pair (TODO 4.15b), exact once verified", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), FUTURE_LILAC_KEY, ...every("futureland")]);
    const land = (key: string, verified: ReadonlySet<string> = ticked) => finalizeImportMatch(mapScryfallToFormPatch(card(key)), verified);
    // Ghostfire: colourless, no artifact — the lilac frame `c`, once a `c`
    // tick at v80 publishes it (FUTURE_LILAC_KEY); a `c` tick alone (v78:
    // the artifact frame) leaves it where main landed it.
    const ghostfire = land("fut-115");
    expect([ghostfire.frame_template, ghostfire.frame_match?.status]).toEqual(["future", "exact"]);
    expect(land("fut-115", new Set([...ticked].filter((k) => k !== FUTURE_LILAC_KEY))).frame_template).not.toBe("future");
    expect(pickFrameColorKey(ghostfire.color_identity)).toBe("c");
    // Dryad Arbor: the green land.
    const arbor = land("fut-174");
    expect([arbor.frame_template, arbor.frame_match?.status, arbor.color_identity]).toEqual(["futureland", "exact", ["green"]]);
    // The five duals: the pair, its first colour on the left, the switch on.
    for (const [key, pair] of [
      ["fut-175", "br"],
      ["fut-176", "rg"],
      ["fut-177", "gw"],
      ["fut-178", "wu"],
      ["fut-179", "ub"],
    ] as const) {
      const dual = land(key);
      expect([dual.frame_template, dual.frame_match?.status, dual.color_pair, dual.printed_two_color], key).toEqual(["futureland", "exact", pair, true]);
      // The pairs ride the `m` tick (4.6h's rule): without it, main's landing.
      // (#882: the guard is printed_two_color_frames — the pair look is the
      // futureshifted land's, never a gold M15 land's.)
      const noGold = new Set([...ticked].filter((k) => k !== frameComboKey("futureland", "m")));
      const main = land(key, noGold);
      expect([main.frame_template, main.frame_match?.status], key).toEqual(["m15land", "nearest"]);
      expect(importedAnatomy(main as never, main.frame_template).style.twoColor, key).toBeFalsy();
      expect(importedAnatomy(dual as never, dual.frame_template).style.twoColor, key).toBe(true);
    }
    // Zoetic Cavern: the plain land, exact on `futureland` once ticked.
    const zoetic = land("fut-180");
    expect([zoetic.frame_template, zoetic.frame_match?.status]).toEqual(["futureland", "exact"]);
  });

  it("lands the textless printings on the textless body once verified (TODO 4.15c): FUT's five exact, MB2's three nearest with the 2024 reason", () => {
    const ticked = new Set([...M15_ERA, ...every("futuretextless")]);
    const textless = rows.filter((r) => r.c.textless);
    expect(textless.map((r) => r.key).sort()).toEqual(["fut-114", "fut-148", "fut-19", "fut-49", "fut-88", "mb2-194", "mb2-206", "mb2-228"]);
    for (const r of textless) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(r.c), ticked);
      expect(landed.frame_template, r.key).toBe("futuretextless");
      expect(landed.frame_match?.status, r.key).toBe(redrawn(r.c) ? "nearest" : "exact");
      if (redrawn(r.c)) expect(String(landed.frame_match?.reason), r.key).toMatch(/2024 redrawing/);
      // Main's landing until it is verified: the textless promo frame.
      expect(finalizeImportMatch(mapScryfallToFormPatch(r.c), M15_ERA).frame_template, r.key).toBe("m15textless");
    }
  });

  it("lands each card in its own colour, on the artifact frame's `c` for a colourless artifact", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), FUTURE_LILAC_KEY, ...every("futureland")]);
    for (const [key, template, colour] of [
      ["fut-31", "future", "w"],
      ["fut-61", "future", "u"],
      ["fut-91", "future", "b"],
      ["fut-122", "future", "r"],
      ["fut-153", "future", "g"],
      ["fut-167", "future", "c"],
    ] as const) {
      const raw = mapScryfallToFormPatch(card(key));
      expect(pickFrameColorKey(frameColorsFromScryfall(card(key))), key).toBe(colour);
      const landed = finalizeImportMatch(raw, ticked);
      expect([landed.frame_template, landed.frame_match?.status], key).toEqual([template, "exact"]);
      // …and on M15 while only ANOTHER colour of the frame is ticked.
      const other = finalizeImportMatch(raw, new Set([...M15_ERA, frameComboKey("future", colour === "w" ? "u" : "w")]));
      expect(other.frame_template?.startsWith("future"), key).toBe(false);
    }
  });

  it("every remix path lands where the import lands: main's frame while unverified, the futureshifted frame once verified", () => {
    // remixFrameFor is the deck remix's, Bulk Customize's and Re-art's
    // landing for a printing (finalizeImportMatch, the import's own).
    const ticked = new Set([...M15_ERA, ...every("future"), FUTURE_LILAC_KEY, ...every("futureland")]);
    for (const r of rows) {
      const raw = mapScryfallToFormPatch(r.c);
      for (const verified of [M15_ERA, ticked]) {
        const remix = remixFrameFor(raw, verified);
        const landed = finalizeImportMatch(raw, verified);
        if (!remix.ok) throw new Error(`${r.key}: ${remix.error}`);
        expect(remix.template, r.key).toBe(landed.frame_template);
      }
      expect(remixFrameFor(raw, M15_ERA).ok && (remixFrameFor(raw, M15_ERA) as { template: string }).template.startsWith("future"), r.key).toBe(false);
    }
    const tiger = remixFrameFor(mapScryfallToFormPatch(card("fut-31")), ticked);
    expect(tiger).toEqual({ ok: true, template: "future", card_type: "creature" });
  });

  it("never lands a colourless card that is no artifact on the 2024 frame, whose `c` is the artifact frame (#886's check: a refused save after paid art)", () => {
    // None is printed (every colourless 2024 printing is an artifact): a
    // synthetic 2024 colourless INSTANT, Walking Ballista's printing retyped.
    const ballista = printings["mb2-238"] as Record<string, unknown>;
    const synthetic = scryfallCardSchema.parse({ ...ballista, id: "00000000-0000-4000-8000-000000000886", name: "Synthetic Bolt", type_line: "Instant", mana_cost: "{3}", oracle_text: "Synthetic Bolt deals 2 damage to any target.", power: undefined, toughness: undefined });
    const everything = new Set([...M15_ERA, ...every("future"), FUTURE_LILAC_KEY, ...every("futureland"), ...every("futurereprint"), ...every("futurelandreprint")]);
    const raw = mapScryfallToFormPatch(synthetic);
    expect(raw.card_type).toBe("instant");
    for (const verified of [M15_ERA, everything]) {
      const landed = finalizeImportMatch(raw, verified);
      expect(landed.frame_template, "the import").not.toBe("futurereprint");
      const remix = remixFrameFor(raw, verified);
      if (!remix.ok) throw new Error(remix.error);
      expect(remix.template, "the remix").toBe(landed.frame_template);
      // …and wherever it lands, the save's kind gate passes it.
      expect(frameKindGateError(remix.template, { cardType: "instant", supertype: null, colorIdentity: [] }), String(remix.template)).toBeNull();
    }
    // The same printing as an artifact (Walking Ballista): exact there.
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("mb2-238")), everything).frame_template).toBe("futurereprint");
  });

  it("is never the AI's random pick — only a request by name lands there", () => {
    // (The lilac `c` a tick at layout v80 publishes — lib/cards/future-ticks.ts.)
    const verified = new Set([...every("m15"), ...every("m15artifact"), ...every("future"), FUTURE_LILAC_KEY]);
    const pool = new Set<string | null>();
    for (let i = 0; i < 400; i += 1) {
      pool.add(resolveGeneratedFrame({ cardType: "creature", requested: "random", colorIdentity: ["red"], verifiedKeys: verified, random: () => i / 400 }));
    }
    expect(pool.has("future")).toBe(false);
    expect(resolveGeneratedFrame({ cardType: "creature", requested: "future", colorIdentity: ["red"], verifiedKeys: verified, random: () => 0 })).toBe("future");
    // …and the creator offers it where it is verified.
    expect(frameChoicesForType("creature", verified).find((f) => f.template === "future")?.availableColorKeys).toEqual(expect.arrayContaining([...KEYS]));
    expect(frameChoicesForType("creature", every("m15")).find((f) => f.template === "future")?.availableColorKeys ?? []).toEqual([]);
  });

  it("the import chooser never offers or preselects it for a printing that doesn't name it — it waits under Show all frames", () => {
    // DSK #389 (a blue Japan showcase, nearest M15): with the futureshifted
    // frame the only creature frame published in blue, the chooser's
    // fallback (every frame of the kind) offered it first and preselected it.
    const showcase = scryfallCardSchema.parse((signaturePrintings as Record<string, unknown>)["dsk-389"]);
    const plan = (verified: Set<string>) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(showcase), verified), verified);
    const only = plan(new Set([frameComboKey("future", "u")]));
    if (only.mode !== "choose") throw new Error(`a choice, not ${only.mode}`);
    expect(only.options.map((o) => o.template)).not.toContain("future");
    expect(only.preselected).not.toEqual({ template: "future" });
    expect(only.moreOptions.map((o) => o.template)).toContain("future");
    // Beside another era's frame, that one is offered and preselected.
    const both = plan(new Set([frameComboKey("retro", "u"), frameComboKey("future", "u")]));
    if (both.mode !== "choose") throw new Error(`a choice, not ${both.mode}`);
    expect(both.options.map((o) => o.template)).toEqual(["retro"]);
    expect(both.preselected).toEqual({ template: "retro" });
    expect(both.moreOptions.map((o) => o.template)).toContain("future");
  });
});
