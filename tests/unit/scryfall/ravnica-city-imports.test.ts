import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/ravnica-city-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameColorsFromScryfall, frameMatchFromScryfall, frontFacePairFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameAnatomyOf, importedAnatomy, normalizeAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.61: the RAVNICA CITY showcase's imports. Every printing Scryfall
// gives the `ravnicacity` promo type — MUL #35, #45, #46, #53, #61, their
// halo-foil twins #165, #175, #176, #183, #191 and the serialized "z"
// printings, MOM #303, MAT #90 / #219, MKM #317–323 and #317z — plus MKM
// #318z–#323z (the serialized twins Scryfall leaves without the promo type),
// and the printings beside the run: MUL's etched twins of the same legends
// (#100, #118), MKM's 'magnified' #316, #324 and the dossier #336 —
// fixtures/ravnica-city-printings.json, captured 2026-12-01 and trimmed to
// what the import reads. The 32 Ravnica City printings land on the kind's
// M15 frame, nearest, until the frame is verified in the card's colour, then
// on `ravnicacity`, exact — 26 where they always landed, MKM #318z–#323z
// moved from the plain 2015 frame's exact landing (crown on). The card's colour is the
// printing's, always; every one is a legend, so the crown is ON on the
// frame (off on the stand-in); a two-colour card's split dress ON, the stamp
// and the collector line follow the printing.
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const card = (key: string) => scryfallCardSchema.parse(printings[key]);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const IDENTITY_OF: Record<string, string> = { w: "white", u: "blue", b: "black", r: "red", g: "green" };
const every = (template: FrameTemplate) => new Set(KEYS.map((k) => frameComboKey(template, k)));

const rows = Object.keys(printings).map((key) => {
  const c = card(key);
  return { key, c, match: frameMatchFromScryfall(c), colour: pickFrameColorKey(frameColorsFromScryfall(c)) };
});
const isRavnicaCity = (c: { set?: string | null; collector_number?: string | null; promo_types?: readonly string[] | null }) =>
  (c.promo_types ?? []).includes("ravnicacity") || (c.set === "mkm" && /^(31[7-9]|32[0-3])z?$/.test(c.collector_number ?? ""));
const city = rows.filter((r) => isRavnicaCity(r.c));

describe("the Ravnica City imports", () => {
  it("covers the run and its neighbours: 32 + 5 printings", () => {
    expect(rows).toHaveLength(37);
    expect(city).toHaveLength(32);
    expect(city.filter((r) => r.c.set === "mul")).toHaveLength(15);
    expect(city.filter((r) => r.c.set === "mkm")).toHaveLength(14);
    // Every one single-faced, black-bordered, on the 2015 frame, a
    // legendary creature of two colours or more.
    for (const r of city) {
      expect([r.c.layout, r.c.border_color, r.c.frame], r.key).toEqual(["normal", "black", "2015"]);
      expect(r.c.type_line, r.key).toMatch(/^Legendary Creature/);
      expect((r.c.colors ?? []).length, r.key).toBeGreaterThanOrEqual(2);
    }
  });

  it("names `ravnicacity` once verified, where it always landed until then", () => {
    for (const r of city) {
      expect(r.match.signature, r.key).toBe("showcase/ravnica-city");
      expect([r.match.status, r.match.template, r.match.onceVerified], r.key).toEqual(["nearest", "m15", "ravnicacity"]);
      expect(r.match.landOn, r.key).toBeUndefined();
      expect(r.match.gaps ?? [], r.key).toEqual([]);
    }
    expect(rows.find((r) => r.key === "mkm-317")!.match.exactLabel).toBe("Murders at Karlov Manor Ravnica City showcase");
    expect(rows.find((r) => r.key === "mul-53")!.match.exactLabel).toBe("Multiverse Legends Ravnica City showcase");
    expect(rows.find((r) => r.key === "mom-303")!.match.exactLabel).toBe("Ravnica City showcase");
  });

  it("leaves MUL's etched twins, the magnified run, the dossier and the neighbours where they were", () => {
    for (const r of rows.filter((x) => !isRavnicaCity(x.c))) {
      expect(r.match.signature, r.key).not.toBe("showcase/ravnica-city");
      expect(r.match.onceVerified, r.key).not.toBe("ravnicacity");
    }
    expect(rows.find((r) => r.key === "mul-100")!.match.signature).toBe("showcase/mul");
    expect(rows.find((r) => r.key === "mul-118")!.match.signature).toBe("showcase/mul");
    expect(rows.find((r) => r.key === "mkm-316")!.match.signature).toBe("showcase");
    expect(rows.find((r) => r.key === "mkm-336")!.match.signature).toBe("showcase/mkm/dossier");
  });

  it("is nearest on M15 until the card's colour is verified, exact once it is — and logs the ask until then", () => {
    for (const key of ["mul-35", "mul-46", "mul-53", "mom-303", "mat-90", "mkm-318", "mkm-321z", "mkm-323"]) {
      const raw = mapScryfallToFormPatch(card(key));
      const colour = pickFrameColorKey(raw.color_identity ?? []);
      const m15 = new Set([frameComboKey("m15", colour)]);
      const none = finalizeImportMatch(raw, m15);
      expect([none.frame_template, none.frame_match?.status], key).toEqual(["m15", "nearest"]);
      expect(frameRequestFromImport(none, { artImported: true, source: "import", verifiedKeys: m15 }), key).toMatchObject({ signature: "showcase/ravnica-city", status: "nearest" });
      const other = finalizeImportMatch(raw, new Set([...m15, frameComboKey("ravnicacity", colour === "w" ? "u" : "w")]));
      expect([other.frame_template, other.frame_match?.status], key).toEqual(["m15", "nearest"]);
      const ticked = new Set([...m15, frameComboKey("ravnicacity", colour)]);
      const exact = finalizeImportMatch(raw, ticked);
      expect([exact.frame_template, exact.frame_match?.status], key).toEqual(["ravnicacity", "exact"]);
      expect(frameRequestFromImport(exact, { artImported: true, source: "import", verifiedKeys: ticked }), key).toBeNull();
    }
  });

  it("keeps the printing's colour, the crown on the frame, the two-colour dress on a pair, the stamp and the collector line as printed", () => {
    let stamped = 0;
    let pairs = 0;
    for (const r of city) {
      const patch = mapScryfallToFormPatch(r.c, { set: { printed_size: 286 } as never });
      const pair = frontFacePairFromScryfall(r.c);
      const { style, colorIdentity } = importedAnatomy(patch, "ravnicacity");
      expect(colorIdentity, r.key).toEqual(pair ? [...pair].map((l) => IDENTITY_OF[l]) : frameColorsFromScryfall(r.c));
      const saved = normalizeAnatomy({ ...style, template: "ravnicacity" }, "ravnicacity", patch.card_type ?? "creature");
      // Every printing is a legend under the roofline: ON on its own frame…
      expect(saved.crown, r.key).toBe(true);
      // …and OFF on the M15 stand-in an unverified import lands on.
      const standIn = normalizeAnatomy({ ...importedAnatomy(patch, "m15").style, template: "m15" }, "m15", patch.card_type ?? "creature");
      expect(standIn.crown === true, r.key).toBe(false);
      const twoColour = (r.c.colors ?? []).length === 2;
      if (twoColour) pairs += 1;
      expect(saved.twoColor === true, r.key).toBe(twoColour);
      // The oval on a rare or mythic; none on the one uncommon (MUL #46 Juri
      // and its twins: Scryfall names no stamp).
      const rare = r.c.rarity === "rare" || r.c.rarity === "mythic";
      expect(saved.stamp, r.key).toBe(rare ? "oval" : "none");
      if (rare) stamped += 1;
      expect(saved.collector, r.key).toBe("2023");
    }
    expect(stamped).toBe(29);
    expect(pairs).toBe(24);
    expect(frameAnatomyOf("ravnicacity")).toMatchObject({ crown: true, twoColor: ["split"], collector: true, stamp: true });
  });

  it("moves MKM #318z–#323z onto the showcase rule, as #317–323 (with no promo type they read as the plain 2015 frame before)", () => {
    // The one change to an existing landing: before 4.61 these six fell to
    // `era/2015`, exact on M15 with its crown ON; they are Ravnica City
    // prints, so they land as the run does — nearest on M15, the crown off
    // on that stand-in (the test above), the ask logged until the colour is
    // ticked (mkm-321z in the test before it).
    const twins = rows.filter((r) => r.c.set === "mkm" && /^3(1[89]|2[0-3])z$/.test(r.c.collector_number ?? ""));
    expect(twins.map((r) => r.c.collector_number).sort()).toEqual(["318z", "319z", "320z", "321z", "322z", "323z"]);
    for (const r of twins) {
      expect(r.c.promo_types ?? [], r.key).not.toContain("ravnicacity");
      expect([r.match.signature, r.match.status, r.match.template], r.key).toEqual(["showcase/ravnica-city", "nearest", "m15"]);
    }
  });

  it("holds the promo type to the run's shape: black-bordered, on the 2015 frame", () => {
    const base = printings["mul-35"] as Record<string, unknown>;
    expect(frameMatchFromScryfall(card("mul-35")).signature).toBe("showcase/ravnica-city");
    for (const patch of [{ border_color: "borderless" }, { border_color: "white" }, { frame: "1997" }]) {
      const m = frameMatchFromScryfall(scryfallCardSchema.parse({ ...base, ...patch }));
      expect(m.signature, JSON.stringify(patch)).not.toBe("showcase/ravnica-city");
    }
  });

  it("the AI's random pool reaches the frame only once it is verified in the card's colour", () => {
    const pool = (verified: ReadonlySet<string>) => {
      const picks = new Set<string | null>();
      for (let i = 0; i < 400; i += 1) {
        picks.add(resolveGeneratedFrame({ cardType: "creature", requested: "random", colorIdentity: ["red"], verifiedKeys: verified, random: () => i / 400 }));
      }
      return picks;
    };
    const m15 = every("m15");
    expect(pool(m15).has("ravnicacity")).toBe(false);
    expect(pool(new Set([...m15, frameComboKey("ravnicacity", "w")])).has("ravnicacity")).toBe(false);
    expect(pool(new Set([...m15, frameComboKey("ravnicacity", "r")])).has("ravnicacity")).toBe(true);
    const offered = (verified: ReadonlySet<string>) => frameChoicesForType("creature", verified).find((f) => f.template === "ravnicacity");
    expect(offered(m15)?.availableColorKeys ?? []).toEqual([]);
    expect(offered(every("ravnicacity"))?.availableColorKeys).toEqual(expect.arrayContaining([...KEYS]));
    // A request for it by name on a planeswalker or a land never lands there.
    expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "ravnicacity", colorIdentity: ["red"], verifiedKeys: new Set([...every("ravnicacity"), ...every("m15pw")]), random: () => 0 })).toBe("m15pw");
  });
});
