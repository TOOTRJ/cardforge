import { describe, expect, it, vi } from "vitest";
import printingsData from "../scryfall/fixtures/future-sight-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { framesForKind } from "@/lib/creator/card-kinds";
import { verifiedKeysOfRows } from "@/lib/cards/frame-reviews";
import { frameGateError, isFrameComboAvailable, lilacReviewKey, verifiedKeysForType } from "@/lib/cards/frame-availability";
import { verificationState } from "@/lib/cards/frame-verification-state";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FUTURE_FOLLOWUPS_LAYOUT_VERSION } from "@/lib/cards/layout-version";
import { FUTURE_LAND_REPRINT_STAND_IN_KEYS, FUTURE_LILAC_KEY, futureStaleTickKeys, futureTickKeys, futureTickStaleReason } from "@/lib/cards/future-ticks";
import { importedAnatomy } from "@/lib/cards/anatomy";
import type { FrameTemplate } from "@/types/card";

vi.mock("server-only", () => ({}));

// ---------------------------------------------------------------------------
// The Future Sight frame's ticks across its follow-ups (TODO 4.15b, layout
// v79; #882's check, 2026-12-07). Production ticked every colour of `future`
// and `futureland` at v78, by eye, on the looks this change replaces — so a
// tick before v79 publishes nothing of what changed (the 5.11a way):
//   • `future/c` at v78 verified the ARTIFACT frame: a colourless artifact
//     keeps it; the lilac frame (any other colourless card, Ghostfire's
//     import) needs a `c` tick at v79 or later (FUTURE_LILAC_KEY);
//   • `futureland/<w u b r g>` at v78 judged the plain land standing in, and
//     `m` publishes the ten pairs now: the six are left out until re-ticked.
// ---------------------------------------------------------------------------

const V = FUTURE_FOLLOWUPS_LAYOUT_VERSION;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const printings = printingsData as Record<string, unknown>;
const card = (key: string) => scryfallCardSchema.parse(printings[key]);
/** Production's rows of the two templates (2026-12-07), at `version`. */
const rowsAt = (version: number) =>
  (["future", "futureland"] as const).flatMap((template) => KEYS.map((color_key) => ({ template, color_key, verified: true, verified_layout_version: version })));
const M15_ERA = (["m15", "m15land", "m15artifact", "m15textless", "m15textlessland"] as FrameTemplate[]).flatMap((t) => KEYS.map((k) => frameComboKey(t, k)));
const keysAt = (version: number) => new Set([...M15_ERA, ...verifiedKeysOfRows(rowsAt(version))]);

describe("the Future Sight frame's ticks (TODO 4.15b, layout v79)", () => {
  it("a v78 row set publishes the 2007 spell colours, the artifact `c` and the plain land — never the lilac, the coloured lands or the pairs", () => {
    const keys = verifiedKeysOfRows(rowsAt(V - 1));
    expect(keys.filter((k) => k.startsWith("future/")).sort()).toEqual(KEYS.map((k) => `future/${k}`).sort());
    expect(keys.filter((k) => k.startsWith("futureland/"))).toEqual(["futureland/c"]);
    expect(keys).not.toContain(FUTURE_LILAC_KEY);
    expect([...futureStaleTickKeys(rowsAt(V - 1))].sort()).toEqual(["b", "g", "m", "r", "u", "w"].map((k) => `futureland/${k}`));
    expect(futureTickKeys(rowsAt(V - 1))).toEqual([]);
  });

  it("…and the same rows re-ticked at v79 publish everything, the lilac included", () => {
    const keys = verifiedKeysOfRows(rowsAt(V));
    expect(keys.filter((k) => k.startsWith("futureland/")).sort()).toEqual(KEYS.map((k) => `futureland/${k}`).sort());
    expect(keys).toContain(FUTURE_LILAC_KEY);
    expect(futureStaleTickKeys(rowsAt(V)).size).toBe(0);
    // An unticked `c` row publishes no lilac, whatever its version.
    expect(futureTickKeys([{ template: "future", color_key: "c", verified: false, verified_layout_version: V }])).toEqual([]);
    // A row with no version (a legacy tick) is older than v79.
    expect(futureTickKeys([{ template: "future", color_key: "c", verified_layout_version: null }])).toEqual([]);
  });

  it("the save's gate: with a v78 `c` tick a colourless ARTIFACT saves on `future`, any other colourless card is refused; with a v79 tick both save", () => {
    const old = keysAt(V - 1);
    expect(frameGateError("future", ["colorless"], old, { cardType: "artifact" })).toBeNull();
    expect(frameGateError("future", ["colorless"], old, { cardType: "creature", supertype: "Artifact" })).toBeNull();
    expect(frameGateError("future", ["colorless"], old, { cardType: "creature" })).not.toBeNull();
    expect(frameGateError("future", ["colorless"], old, { cardType: "instant" })).not.toBeNull();
    // (A coloured card never asks for the lilac.)
    expect(frameGateError("future", ["red"], old, { cardType: "instant" })).toBeNull();
    const fresh = keysAt(V);
    expect(frameGateError("future", ["colorless"], fresh, { cardType: "creature" })).toBeNull();
    expect(frameGateError("future", ["colorless"], fresh, { cardType: "artifact" })).toBeNull();
    // The rule is the lilac's alone.
    expect(lilacReviewKey("future", "c", { cardType: "instant" })).toBe(FUTURE_LILAC_KEY);
    expect(lilacReviewKey("future", "c", { cardType: "artifact" })).toBeNull();
    expect(lilacReviewKey("future", "w", { cardType: "instant" })).toBeNull();
    expect(lilacReviewKey("futuretextless", "c", { cardType: "creature" })).toBeNull();
    expect(lilacReviewKey("m15", "c", { cardType: "instant" })).toBeNull();
    // A caller that doesn't know the card reads the colour alone, as before.
    expect(isFrameComboAvailable("future", "c", old)).toBe(true);
  });

  it("the creator's offer and the import read the same rule (verifiedKeysForType): Ghostfire lands on main's frame with a v78 tick, exact on the lilac with a v79 one", () => {
    const old = keysAt(V - 1);
    expect(verifiedKeysForType(old, { cardType: "creature" }).has("future/c")).toBe(false);
    expect(verifiedKeysForType(old, { cardType: "artifact" }).has("future/c")).toBe(true);
    expect(verifiedKeysForType(keysAt(V), { cardType: "creature" }).has("future/c")).toBe(true);
    // The picker: `future` offered to a colourless creature only with the lilac.
    const offered = (keys: ReadonlySet<string>) => framesForKind("creature", verifiedKeysForType(keys, { cardType: "creature" })).find((f) => f.template === "future");
    expect(offered(old)?.availableColorKeys ?? [], "v78").not.toContain("c");
    expect(offered(keysAt(V))?.availableColorKeys ?? [], "v79").toContain("c");
    // Ghostfire (FUT #115, a colourless instant).
    const ghostfire = (keys: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(card("fut-115")), keys);
    expect(ghostfire(old).frame_template).not.toBe("future");
    expect([ghostfire(keysAt(V)).frame_template, ghostfire(keysAt(V)).frame_match?.status]).toEqual(["future", "exact"]);
    // A colourless artifact (FUT #167 Darksteel Garrison) lands on its frame with the v78 tick.
    const garrison = finalizeImportMatch(mapScryfallToFormPatch(card("fut-167")), old);
    expect([garrison.frame_template, garrison.frame_match?.status]).toEqual(["future", "exact"]);
  });

  it("the land in its colours and the duals wait for their re-tick: with v78 ticks Dryad Arbor and the duals land where main landed them (the duals gold on m15land, no pair)", () => {
    const land = (key: string, keys: ReadonlySet<string>) => finalizeImportMatch(mapScryfallToFormPatch(card(key)), keys);
    const old = keysAt(V - 1);
    expect(land("fut-174", old).frame_template).toBe("m15land");
    for (const key of ["fut-175", "fut-176", "fut-177", "fut-178", "fut-179"]) {
      const dual = land(key, old);
      expect(dual.frame_template, key).toBe("m15land");
      expect(importedAnatomy(dual as never, dual.frame_template).style.twoColor, key).toBeFalsy();
    }
    const fresh = keysAt(V);
    expect(land("fut-174", fresh).frame_template).toBe("futureland");
    for (const key of ["fut-175", "fut-176", "fut-177", "fut-178", "fut-179"]) {
      const dual = land(key, fresh);
      expect([dual.frame_template, dual.frame_match?.status], key).toEqual(["futureland", "exact"]);
      expect(importedAnatomy(dual as never, dual.frame_template).style.twoColor, key).toBe(true);
    }
    // Zoetic Cavern keeps the plain land its v78 tick verified.
    expect(land("fut-180", old).frame_template).toBe("futureland");
  });

  it("the admin checklist says which ticks to make again, and nothing else goes stale", () => {
    const at = (template: string, colorKey: string, version: number) =>
      verificationState({ verified: true, verifiedLayoutVersion: version, verifiedOverrideHash: "none", colorKey }, template, "none");
    expect(at("future", "c", V - 1).stale).toBe(true);
    expect(at("future", "c", V - 1).reasons.join(" ")).toMatch(/LILAC/);
    for (const k of ["w", "u", "b", "r", "g"]) expect(at("futureland", k, V - 1).reasons.join(" "), k).toMatch(/land in one colour/);
    expect(at("futureland", "m", V - 1).reasons.join(" ")).toMatch(/two-colour lands/);
    // Fresh at v79; the 2007 spell colours and the plain land never stale.
    for (const k of KEYS) {
      expect(at("future", k, V).stale, `future/${k} v79`).toBe(false);
      expect(at("futureland", k, V).stale, `futureland/${k} v79`).toBe(false);
      if (k !== "c") expect(at("future", k, V - 1).stale, `future/${k} v78`).toBe(false);
    }
    expect(at("futureland", "c", V - 1).stale).toBe(false);
    expect(futureTickStaleReason("futuretextless", "c", V - 1)).toBeNull();
  });

  it("the 2024 land's stand-ins publish nothing, whenever ticked (TODO 4.15d, #886's check) — its printed `c` and `m` do", () => {
    const reprintLand = (version: number) =>
      (["w", "u", "b", "r", "g", "c", "m"] as const).map((color_key) => ({ template: "futurelandreprint", color_key, verified_layout_version: version }));
    for (const version of [V - 1, V, V + 5]) {
      const keys = new Set(verifiedKeysOfRows(reprintLand(version)));
      for (const k of FUTURE_LAND_REPRINT_STAND_IN_KEYS) expect(keys.has(`futurelandreprint/${k}`), `${k} at v${version}`).toBe(false);
      expect([keys.has("futurelandreprint/c"), keys.has("futurelandreprint/m")], `v${version}`).toEqual([true, true]);
      expect([...futureStaleTickKeys(reprintLand(version))].sort()).toEqual(FUTURE_LAND_REPRINT_STAND_IN_KEYS.map((k) => `futurelandreprint/${k}`).sort());
    }
    // …so a green land never wears it, even after a tick by eye.
    const ticked = new Set([...M15_ERA, ...verifiedKeysOfRows(reprintLand(V))]);
    expect(isFrameComboAvailable("futurelandreprint", "g", ticked)).toBe(false);
    expect(isFrameComboAvailable("futurelandreprint", "c", ticked)).toBe(true);
    // The admin checklist says why.
    const at = (colorKey: string) =>
      verificationState({ verified: true, verifiedLayoutVersion: V, verifiedOverrideHash: "none", colorKey }, "futurelandreprint", "none");
    for (const k of FUTURE_LAND_REPRINT_STAND_IN_KEYS) expect(at(k).reasons.join(" "), k).toMatch(/stand-in with no print/);
    expect(at("c").stale).toBe(false);
    expect(at("m").stale).toBe(false);
  });
});
