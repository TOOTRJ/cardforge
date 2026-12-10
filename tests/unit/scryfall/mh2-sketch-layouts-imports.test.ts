import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/mh2-sketch-printings.json";
import mainLandings from "./fixtures/mh2-sketch-main-landings.json";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { FRAME_SIGNATURE_KEYS } from "@/lib/scryfall/frame-signatures";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { frameKindGateError, cardFieldsFace } from "@/lib/cards/frame-kind-gate";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.67's follow-ups — the Modern Horizons 2 sketch drawing on the
// aftermath and saga layouts. MH2 #376 Road // Ruin and #380 Urza's Saga
// take rules of their OWN (`showcase/mh2/sketch/aftermath`, `…/saga`): each
// names its template once verified, exact there, and until then lands where
// main landed it — the aftermath and saga frames, nearest. The aftermath is
// named only where the card can be SAVED on it: both parts' colours verified
// there (the look on), else its whole colour (the look off). Every other
// printing of the run imports and remixes exactly as main did
// (fixtures/mh2-sketch-main-landings.json, main's own code's output), and so
// do these two short of the tick — the walkers on a rule of their own
// (`showcase/mh2/sketch/walker`), and #378 Dermotaxi too
// (`showcase/mh2/sketch/vehicle`, owner 2026-12-05: as main short of the
// Vehicle frame's colourless tick, nearest on that frame with it).
// ---------------------------------------------------------------------------

function seedVerifiedKeys(): Set<string> {
  const sql = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "");
  if (!block) throw new Error("frame_reviews block missing from seed.sql");
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const keys = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const colour of ["w", "u", "b", "r", "g", "c", "m"]) keys.add(frameComboKey(template as never, colour));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) keys.add(frameComboKey(template as never, colour));
  return keys;
}
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v,
  );
}
const sha16 = (v: unknown) => createHash("sha256").update(canonical(v)).digest("hex").slice(0, 16);

const printings = printingsData as Record<string, unknown>;
const card = (key: string) => scryfallCardSchema.parse(printings[key]);
const NEW: FrameTemplate[] = ["mh2sketchaftermath", "mh2sketchsaga", "mh2sketchpw"];
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.filter((t) => !NEW.includes(t)).flatMap((t) => KEYS.map((k) => `${t}/${k}`)));
const SETS: Record<string, Set<string>> = {
  seed: seedVerifiedKeys(),
  all: ALL,
  "all-but-aftermath-saga": new Set([...ALL].filter((k) => !k.startsWith("aftermath/") && !k.startsWith("saga/"))),
};
const MAIN = mainLandings as unknown as { main: string; sets: Record<string, Record<string, Record<string, unknown>>> };
const ROAD = "mh2-376";
const URZA = "mh2-380";
/** The walkers (#363 Dakkon, #367 Geyadrone Dihada, #368 Grist): their own
 *  rule since the sketch walker body (`showcase/mh2/sketch/walker`). */
const WALKERS = ["mh2-363", "mh2-367", "mh2-368"];
/** #378 Dermotaxi: its own rule (`showcase/mh2/sketch/vehicle`), the Vehicle
 *  frame once verified in colourless — compared with main short of that tick. */
const DERMOTAXI = "mh2-378";
/** #368 Grist, the Hunger Tide (b|g): since the walker pairs (2026-12-09)
 *  m15pw draws the two-colour frame, so its AI remix — which lands on m15pw
 *  — keeps the pair and the switch on (its import and landing are main's). */
const GRIST = "mh2-368";
/** #363 Dakkon and #367 Geyadrone Dihada print four ability rows (a static
 *  line and three loyalty abilities): short of the sketch walker body their
 *  bordered landing takes its TALL twin where m15pwtall is verified in gold
 *  (TODO 4.7's tall walker, the #896 check R4) — the landing, the remix and
 *  the match's stand-in; everything else is main's. (Grist prints the
 *  two-colour frame: m15pw keeps its pair dress.) */
const TALL_SKETCH = ["mh2-363", "mh2-367"];
const TALL_TICK = "m15pwtall/m";
const VEHICLE_TICK = "m15vehicle/c";

/** What the fixture records, on this branch's code. */
function landing(key: string, verified: ReadonlySet<string>) {
  const { frame_match: match, ...patch } = finalizeImportMatch(mapScryfallToFormPatch(card(key)), verified);
  const anatomy = importedAnatomy(patch, (patch.frame_template ?? match?.template ?? "m15") as FrameTemplate);
  const remix = remixFrameFor(mapScryfallToFormPatch(card(key)), verified);
  const mech = scryfallRemixMechanics(mapScryfallToFormPatch(card(key)), "x", verified);
  const mechFinal = scryfallRemixMechanics(finalizeImportMatch(mapScryfallToFormPatch(card(key)), verified), "x", verified);
  return {
    kind: patch.kind,
    frame_template: patch.frame_template ?? null,
    printed_part_color: patch.printed_part_color ?? null,
    style: anatomy.style,
    patch: sha16(patch),
    match: { signature: match?.signature, status: match?.status, template: match?.template, landOn: match?.landOn ?? null, sha: sha16(match) },
    remix: remix.ok ? remix.template : `error: ${remix.error}`,
    mechanics: mech.ok ? sha16(mech.mechanics) : `error: ${mech.error}`,
    mechanicsFinalized: mechFinal.ok ? sha16(mechFinal.mechanics) : `error: ${mechFinal.error}`,
    mappedTemplate: mapScryfallToFormPatch(card(key)).frame_template ?? null,
  };
}

describe("the sketch aftermath and saga's imports (TODO 4.67 follow-ups)", () => {
  it("puts both rules with the run's own, before the generic showcase rule", () => {
    const at = (key: string) => FRAME_SIGNATURE_KEYS.indexOf(key);
    expect(at("showcase/mh2/sketch/aftermath")).toBeGreaterThan(-1);
    expect(at("showcase/mh2/sketch/saga")).toBeGreaterThan(-1);
    expect(at("showcase/mh2/sketch/aftermath")).toBeLessThan(at("showcase"));
    expect(at("showcase/mh2/sketch/saga")).toBeLessThan(at("showcase"));
  });

  it("short of the tick, every printing of the run imports and remixes exactly as main did — but the two rules' own keys", () => {
    expect(MAIN.main).toBe("87ded9070");
    expect(Object.keys(MAIN.sets).sort()).toEqual(Object.keys(SETS).sort());
    for (const [name, verified] of Object.entries(SETS)) {
      const rows = MAIN.sets[name]!;
      expect(Object.keys(rows).sort(), name).toEqual(Object.keys(printings).sort());
      for (const [key, want] of Object.entries(rows)) {
        // Dermotaxi as main short of the Vehicle frame's tick (main never
        // read it: its landing is the same with it or without).
        const got = landing(key, key === DERMOTAXI ? new Set([...verified].filter((k) => k !== VEHICLE_TICK)) : verified);
        if (key === ROAD || key === URZA || WALKERS.includes(key) || key === DERMOTAXI) {
          // The one intended difference: the match's key (and so its sha).
          const signature =
            key === ROAD ? "showcase/mh2/sketch/aftermath" : key === URZA ? "showcase/mh2/sketch/saga" : key === DERMOTAXI ? "showcase/mh2/sketch/vehicle" : "showcase/mh2/sketch/walker";
          const { match: wantMatch, ...wantRest } = want as { match: Record<string, unknown> };
          const { match: gotMatch, ...gotRest } = got;
          if (key === GRIST && !String(got.mechanics).startsWith("error")) {
            // The walker pairs' one change: the remix's mechanics (the pair
            // kept, the two-colour switch on); everything else is main's.
            const { mechanics: _m, mechanicsFinalized: _f, ...gotSame } = gotRest;
            const { mechanics: _wm, mechanicsFinalized: _wf, ...wantSame } = wantRest as Record<string, unknown>;
            expect(gotSame, `${name} ${key}`).toEqual(wantSame);
            const remixed = scryfallRemixMechanics(mapScryfallToFormPatch(card(key)), "x", verified);
            expect(remixed.ok && { template: remixed.mechanics.frame_template, twoColor: remixed.mechanics.anatomy?.twoColor, colors: remixed.mechanics.color_identity }, `${name} ${key}`).toEqual({
              template: "m15pw",
              twoColor: true,
              colors: ["black", "green"],
            });
          } else if (TALL_SKETCH.includes(key) && verified.has(TALL_TICK)) {
            // (The landing, the remix and the hashes of what they make.)
            const moved = ["frame_template", "remix", "patch", "mechanics", "mechanicsFinalized"];
            const same = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([field]) => !moved.includes(field)));
            const was = wantRest as Record<string, unknown>;
            expect(same(gotRest), `${name} ${key}`).toEqual(same(was));
            expect({ frame_template: gotRest.frame_template, remix: gotRest.remix, was: [was.frame_template, was.remix] }, `${name} ${key}`).toEqual({
              frame_template: "m15pwtall",
              remix: "m15pwtall",
              was: ["m15pw", "m15pw"],
            });
            expect({ ...gotMatch, sha: undefined }, `${name} ${key}`).toEqual({ ...wantMatch, sha: undefined, signature, template: "m15pwtall" });
            continue;
          } else {
            expect(gotRest, `${name} ${key}`).toEqual(wantRest);
          }
          expect({ ...gotMatch, sha: undefined }, `${name} ${key}`).toEqual({ ...wantMatch, sha: undefined, signature });
          continue;
        }
        expect(got, `${name} ${key}`).toEqual(want);
      }
    }
  });

  it("lands #378 Dermotaxi on the Vehicle frame — nearest — wherever that is verified in colourless, the remix there too", () => {
    for (const [name, base] of Object.entries(SETS)) {
      expect(base.has(VEHICLE_TICK), name).toBe(true);
      const got = landing(DERMOTAXI, base);
      expect(got.match, name).toMatchObject({ signature: "showcase/mh2/sketch/vehicle", status: "nearest", template: "m15vehicle" });
      expect(got.frame_template, name).toBe("m15vehicle");
      expect(got.remix, name).toBe("m15vehicle");
      expect(got.kind, name).toBe("artifact");
    }
  });

  it("names the sketch walker once verified in the walkers' colour (the gold m) — exact, the remix there too; Grist on its two-colour dress", () => {
    for (const key of WALKERS) {
      const before = landing(key, SETS.seed!);
      expect(before.match, key).toMatchObject({ signature: "showcase/mh2/sketch/walker", status: "nearest", template: "m15pw" });
      for (const base of Object.values(SETS)) {
        const ticked = landing(key, new Set([...base, "mh2sketchpw/m"]));
        expect(ticked.match, key).toMatchObject({ signature: "showcase/mh2/sketch/walker", status: "exact", template: "mh2sketchpw" });
        expect(ticked.kind, key).toBe("planeswalker");
        expect(ticked.frame_template, key).toBe("mh2sketchpw");
        if (base.has("m15pw/m")) expect(ticked.remix, key).toBe("mh2sketchpw");
        // A tick in another colour moves nothing.
        expect(landing(key, new Set([...base, "mh2sketchpw/w"])), key).toEqual(landing(key, base));
      }
    }
    // Grist (B/G, gold) prints the two-colour frame: its import turns the
    // dress on, drawn from the walker's pair masters (the hybrid drawing).
    const grist = landing("mh2-368", new Set([...SETS.seed!, "mh2sketchpw/m"]));
    expect(grist.style).toMatchObject({ twoColor: true });
  });

  it("names the sketch saga once verified in Urza's Saga's colour (c) — exact, the remix there too", () => {
    const before = landing(URZA, SETS.seed!);
    expect(before.match).toMatchObject({ signature: "showcase/mh2/sketch/saga", status: "nearest", template: "saga" });
    expect(before.remix).toBe("saga");
    for (const base of Object.values(SETS)) {
      const ticked = landing(URZA, new Set([...base, "mh2sketchsaga/c"]));
      expect(ticked.match).toMatchObject({ signature: "showcase/mh2/sketch/saga", status: "exact", template: "mh2sketchsaga" });
      expect(ticked.kind).toBe("saga");
      if (base.has("saga/c")) expect(ticked.remix).toBe("mh2sketchsaga");
      // A tick in another colour moves nothing.
      expect(landing(URZA, new Set([...base, "mh2sketchsaga/w"]))).toEqual(landing(URZA, base));
    }
  });

  it("names the sketch aftermath only where Road // Ruin can be saved on it: both parts verified (the look on), or its whole colour (the look off)", () => {
    const seed = SETS.seed!;
    const tick = (...keys: string[]) => new Set([...seed, ...keys]);
    // One part alone: nearest on the aftermath frame, as main landed it.
    for (const one of [tick("mh2sketchaftermath/g"), tick("mh2sketchaftermath/r")]) {
      const got = landing(ROAD, one);
      expect(got.match).toMatchObject({ status: "nearest", template: "aftermath" });
      expect(got.remix).toBe(landing(ROAD, seed).remix);
    }
    // Both parts: exact, each part in its own colour; the remix there too.
    const both = landing(ROAD, tick("mh2sketchaftermath/g", "mh2sketchaftermath/r"));
    expect(both.match).toMatchObject({ signature: "showcase/mh2/sketch/aftermath", status: "exact", template: "mh2sketchaftermath" });
    expect(both.printed_part_color).toBeNull();
    expect(both.remix).toBe("mh2sketchaftermath");
    // Gold alone on a frame with no aftermath frame verified: exact, the look
    // off (the card's whole colour) — never a save the gate refuses.
    const gold = landing(ROAD, new Set([...SETS["all-but-aftermath-saga"]!, "mh2sketchaftermath/m"]));
    expect(gold.match).toMatchObject({ status: "exact", template: "mh2sketchaftermath" });
    expect(gold.printed_part_color).toBe(false);
    expect(gold.remix).toBe("mh2sketchaftermath");
  });

  it("judges the sketch aftermath on its OWN ticks, never the plain aftermath's (the #864 round-2 check)", () => {
    // Both sketch parts ticked, the plain aftermath's red half NOT: the
    // sketch frame can save Road // Ruin with the look on, so it lands there
    // — exact, each part in its own colour — whatever the aftermath frame's
    // ticks say.
    const base = new Set([...SETS.all!].filter((key) => key !== "aftermath/r"));
    const got = landing(ROAD, new Set([...base, "mh2sketchaftermath/g", "mh2sketchaftermath/r"]));
    expect(got.match).toMatchObject({ signature: "showcase/mh2/sketch/aftermath", status: "exact", template: "mh2sketchaftermath" });
    expect(got.printed_part_color).toBeNull();
    // …and the other way round: the plain aftermath fully ticked, the
    // sketch's red half not — the sketch frame can't save the look on, and
    // its whole colour (gold) isn't ticked either: the landing it always had.
    const short = landing(ROAD, new Set([...SETS.all!, "mh2sketchaftermath/g"]));
    expect(short.match).toMatchObject({ status: "nearest", template: "aftermath" });
    expect(short).toEqual({ ...landing(ROAD, SETS.all!), match: short.match });
  });

  it("lets the kind gate pass the two printings onto their sketch frames", () => {
    for (const [key, template] of [
      [URZA, "mh2sketchsaga"],
      [ROAD, "mh2sketchaftermath"],
    ] as const) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card(key)), SETS.seed!);
      const face = cardFieldsFace({ card_type: patch.card_type, supertype: patch.supertype, subtypes: patch.subtypes_text ? patch.subtypes_text.split(", ") : [], title: patch.title, rules_text: patch.rules_text, color_identity: patch.color_identity });
      expect(frameKindGateError(template, face), key).toBeNull();
    }
  });
});
