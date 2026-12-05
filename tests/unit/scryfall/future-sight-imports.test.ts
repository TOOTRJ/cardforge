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
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.15: the FUTURESHIFTED frame's imports. Every printing Scryfall
// gives `frame: "future"` — fixtures/future-sight-printings.json, the 253 of
// 2026-12-05 (FUT's 81, Mystery Booster 2's 136, The List's 14, Mystery
// Booster Commander's 10, the MagicFest promos, the FUT promos, Magic
// Online's three and the 30th Anniversary promo), trimmed to what the import
// reads. Owner 2026-12-05: the 2007 printing is the reference — a printing
// lands where main landed it (the M15 frame) until `future` / `futureland`
// is verified in its colour, then there, EXACT for the 2007 drawing's plain
// cards (84, and Magic Online's three renders); the 2024 redrawing, the lilac colourless card, the lands in
// their colours and the two-colour cards stay nearest with their reasons;
// the textless printings keep `textless/future`.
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
      expect(["future", "futureland"], r.key).toContain(r.match.onceVerified);
    }
    // The textless printings keep their own rule (4.15c), and so does The
    // List's full-art Fomori Nomad (a full-art one-off, as on main).
    for (const r of rows.filter((x) => x.c.textless)) expect(r.match.signature, r.key).toBe("textless/future");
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

  it("is exact on the 2007 drawing's plain cards once verified — 84 of its 93 printed with a text box, and Magic Online's three", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), ...every("futureland")]);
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
    expect(exact.filter((k) => !digital(k))).toHaveLength(84);
    // The 2007 drawing's nearest: Ghostfire's lilac, the six coloured lands
    // (the five duals and Dryad Arbor, FUT and The List) and The List's
    // full-art Fomori Nomad.
    expect(nearest.filter((k) => !redrawn(card(k))).sort()).toEqual(
      ["fut-115", "fut-174", "fut-175", "fut-176", "fut-177", "fut-178", "fut-179", "plst-FUT-114", "plst-FUT-174"].sort(),
    );
    // Every redrawn printing stays nearest, with its reason.
    for (const r of rows.filter((x) => !x.c.textless && redrawn(x.c))) {
      const landed = finalizeImportMatch(mapScryfallToFormPatch(r.c), ticked);
      expect(landed.frame_match?.status, r.key).toBe("nearest");
      expect(String(landed.frame_match?.reason), r.key).toMatch(/2024 redrawing/);
    }
  });

  it("keeps the lilac colourless card, the coloured lands and the gold two-colour cards nearest, each with its reason", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), ...every("futureland")]);
    const reasonOf = (key: string) => finalizeImportMatch(mapScryfallToFormPatch(card(key)), ticked).frame_match;
    expect(reasonOf("fut-115")).toMatchObject({ status: "nearest" });
    expect(String(reasonOf("fut-115")?.reason)).toMatch(/lilac colourless/);
    for (const key of ["fut-175", "fut-176", "fut-177", "fut-178", "fut-179", "fut-174"]) {
      expect(reasonOf(key), key).toMatchObject({ status: "nearest" });
      expect(String(reasonOf(key)?.reason), key).toMatch(/land frame in its colours/);
    }
    // Zoetic Cavern: the plain land, exact on `futureland` once ticked.
    const zoetic = finalizeImportMatch(mapScryfallToFormPatch(card("fut-180")), ticked);
    expect([zoetic.frame_template, zoetic.frame_match?.status]).toEqual(["futureland", "exact"]);
  });

  it("lands each card in its own colour, on the artifact frame's `c` for a colourless artifact", () => {
    const ticked = new Set([...M15_ERA, ...every("future"), ...every("futureland")]);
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
    const ticked = new Set([...M15_ERA, ...every("future"), ...every("futureland")]);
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

  it("is never the AI's random pick — only a request by name lands there", () => {
    const verified = new Set([...every("m15"), ...every("m15artifact"), ...every("future")]);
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
