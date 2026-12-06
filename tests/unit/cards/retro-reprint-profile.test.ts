import { describe, expect, it } from "vitest";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import fs from "node:fs";
import path from "node:path";
import {
  CARD_KIND_VALUES,
  FRAME_COLOR_KEYS,
  firstAvailableFrame,
  framesForKind,
  isPickOnlyDress,
  isPickOnlyFrame,
  kindHasAvailableFrame,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { FRAME_ERA_LABELS, FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.10e (owner 2026-12-05): the 1997 frame's 2021+ reprint look — a
// Variation of the Retro (1997) frame, a pick only. Its text is the
// originals' (every slot RETRO's), its masters and art window the reprints'.
// ---------------------------------------------------------------------------

const retro = getFrameProfile("retro");
const reprint = getFrameProfile("retroreprint");
const retroland = getFrameProfile("retroland");
const reprintLand = getFrameProfile("retrolandreprint");
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;

describe("the profiles", () => {
  it("keep every RETRO slot but the art window, the name's, the type line's and the P/T's measured nudges", () => {
    expect(reprint.label).toBe("Retro (2021 reprints)");
    for (const slot of ["rules", "footer", "copyrightSlot", "symbolStyle", "costSizePct", "flavorDivider"] as const) {
      expect(reprint[slot], slot).toEqual(retro[slot]);
    }
    expect({ ...reprint.title, dy: undefined }).toEqual({ ...retro.title, dy: undefined });
    expect((reprint.title.dy! - retro.title.dy!) * 1500).toBeCloseTo(5, 6);
    expect({ ...reprint.type, dy: undefined }).toEqual({ ...retro.type, dy: undefined });
    expect((reprint.type.dy! - retro.type.dy!) * 1500).toBeCloseTo(-4, 6);
    expect({ ...reprint.pt!, rect: undefined }).toEqual({ ...retro.pt!, rect: undefined });
    expect(((reprint.pt!.rect.topPct - retro.pt!.rect.topPct) / 100) * 2100).toBeCloseTo(-6, 6);
    expect(reprint.pt!.rect.leftPct).toBe(retro.pt!.rect.leftPct);
  });

  it("cover the reprint masters' art window (174–1328 × 211–1136 px) with ≥ 0.05 % of the card to spare", () => {
    const { leftPct, topPct, widthPct, heightPct } = reprint.artSlot;
    const px = { l: (leftPct / 100) * 1500, r: ((leftPct + widthPct) / 100) * 1500, t: (topPct / 100) * 2100, b: ((topPct + heightPct) / 100) * 2100 };
    expect(px.l).toBeLessThanOrEqual(174 - 0.75);
    expect(px.r).toBeGreaterThanOrEqual(1328 + 0.75);
    expect(px.t).toBeLessThanOrEqual(211 - 1.05);
    expect(px.b).toBeGreaterThanOrEqual(1136 + 1.05);
    expect(reprintLand.artSlot).toEqual(reprint.artSlot);
  });

  it("dress a colourless artifact in the artifact frame, the colourless (Eldrazi) frame being `c`", () => {
    expect(reprint.artifactMasterKeys).toEqual({ c: "a" });
    expect(retro.artifactMasterKeys).toBeUndefined();
    expect(reprintLand.artifactMasterKeys).toBeUndefined();
  });

  it("the land frame: no cost, the two-colour pairs as retroland's, the © slot white on every key — no white border on either", () => {
    expect(reprintLand.hideCost).toBe(true);
    expect(reprintLand.twoColorMasters).toEqual(retroland.twoColorMasters);
    expect(reprintLand.twoColorForLands).toBe(true);
    expect(reprintLand.copyrightSlot).toEqual(retroland.copyrightSlot);
    expect(reprint.whiteBorder).toBeUndefined();
    expect(reprintLand.whiteBorder).toBeUndefined();
    expect(retro.whiteBorder).toBeDefined();
    expect(reprint.twoColorMasters).toBeUndefined();
  });
});

describe("in the creator", () => {
  it("is a Variation of the Retro (1997) frame and land frame, labelled and grouped with it", () => {
    expect(TEMPLATE_SKIN_VARIANTS.retro).toEqual(["retroreprint"]);
    expect(TEMPLATE_SKIN_VARIANTS.retroland).toEqual(["retrolandreprint"]);
    expect(FRAME_TEMPLATE_SET.retroreprint).toBe("retro");
    expect(FRAME_TEMPLATE_SET.retrolandreprint).toBe("retro");
    expect(FRAME_ERA_LABELS.retro).toBe("Retro (1997)");
    expect(FRAME_TEMPLATE_LABELS.retroreprint).toBe("2021 Reprints");
    expect(FRAME_TEMPLATE_LABELS.retrolandreprint).toBe("2021 Reprints Land");
  });

  it("is offered beside the Retro standard once verified, a skin, to the kinds it dresses only", () => {
    const verified = new Set([...KEYS.map((k) => frameComboKey("retro", k)), ...KEYS.map((k) => frameComboKey("retroreprint", k)), ...KEYS.map((k) => frameComboKey("retroland", k)), ...KEYS.map((k) => frameComboKey("retrolandreprint", k))]);
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "artifact"] as const) {
      const choice = framesForKind(kind, verified).find((c) => c.template === "retroreprint");
      expect(choice, kind).toMatchObject({ group: "skin", era: "retro" });
      expect(templateRefusesKind("retroreprint", kind), kind).toBe(false);
    }
    expect(framesForKind("land", verified).find((c) => c.template === "retrolandreprint")).toMatchObject({ group: "skin", era: "retro" });
    for (const kind of ["planeswalker", "token", "saga", "battle", "land"] as const) expect(templateRefusesKind("retroreprint", kind), kind).toBe(true);
    expect(templateRefusesKind("retrolandreprint", "creature")).toBe(true);
    // Not verified: offered in no colour.
    const none = new Set(KEYS.map((k) => frameComboKey("retro", k)));
    expect(framesForKind("creature", none).find((c) => c.template === "retroreprint")?.availableColorKeys ?? []).toEqual([]);
    expect(framesForKind("creature", verified).find((c) => c.template === "retroreprint")?.availableColorKeys).toEqual([...KEYS]);
  });

  it("is a pick only — never a new card's default, never a random or AI pick — and paints with the Retro brief", () => {
    // A pick-only FRAME (PICK_ONLY_FRAMES), not a subtype dress.
    expect(isPickOnlyFrame("retroreprint")).toBe(true);
    expect(isPickOnlyFrame("retrolandreprint")).toBe(true);
    expect(isPickOnlyFrame("retro")).toBe(false);
    expect(isPickOnlyDress("retroreprint")).toBe(false);
    expect(frameArtBrief("retroreprint")).toBe(frameArtBrief("retro"));
    expect(frameArtBrief("retrolandreprint")).toBe(frameArtBrief("retroland"));
  });

  it("an AI's random frame never lands on it; asked for by name, it is honoured", () => {
    const verified = new Set([frameComboKey("retro", "u"), frameComboKey("retroreprint", "u"), frameComboKey("m15", "u")]);
    const drawn = new Set<string | null>();
    for (let i = 0; i < 60; i += 1) {
      drawn.add(resolveGeneratedFrame({ cardType: "creature", requested: "random", colorIdentity: ["blue"], verifiedKeys: verified, random: () => i / 60 }));
    }
    expect(drawn.has("retroreprint")).toBe(false);
    expect(drawn.has("retro")).toBe(true);
    expect(resolveGeneratedFrame({ cardType: "creature", requested: "retroreprint", colorIdentity: ["blue"], verifiedKeys: verified, random: () => 0 })).toBe("retroreprint");
  });
});

// ---------------------------------------------------------------------------
// The #870 check (2026-12-05): "never a stand-in" held in the fallbacks too —
// resolvePublishedFrame's keep-colour fallback and firstAvailableFrame (the
// kind chip's default) never land on the reprint look, which a card wears
// only when asked for by name. Proved by invariance: adding every reprint
// combo to a ticked set changes no decision about any OTHER frame.
// ---------------------------------------------------------------------------
describe("the reprint look is never a stand-in", () => {
  const REPRINT = ["retroreprint", "retrolandreprint"] as const;
  const REPRINT_KEYS = REPRINT.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));

  it("with only the reprint look ticked, a card wanting M15 or the kind's default never lands on it", () => {
    const blue = new Set([frameComboKey("retroreprint", "u")]);
    const creature = resolvePublishedFrame({ kind: "creature", candidates: ["m15"], colorKey: "u", verifiedKeys: blue, prefer: "colour" });
    expect(creature.status).toBe("unavailable");
    expect(firstAvailableFrame("creature", blue)).toBeNull();
    expect(kindHasAvailableFrame("creature", blue)).toBe(false);
    const blueLand = new Set([frameComboKey("retrolandreprint", "u")]);
    const land = resolvePublishedFrame({ kind: "land", candidates: ["m15land"], colorKey: "u", verifiedKeys: blueLand, prefer: "colour" });
    expect(land.status).toBe("unavailable");
    expect(firstAvailableFrame("land", blueLand)).toBeNull();
    // Asked for by name it is honoured.
    expect(resolvePublishedFrame({ kind: "creature", candidates: ["retroreprint"], colorKey: "u", verifiedKeys: blue, prefer: "colour" })).toMatchObject({ status: "exact", template: "retroreprint" });
  });

  /** Production's ticks as supabase/seed.sql mirrors them (every colour of
   *  the listed templates, plus the single combos). */
  const seedTicks = (): Set<string> => {
    const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
    const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
    const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
    const out = new Set<string>();
    for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of FRAME_COLOR_KEYS) out.add(frameComboKey(template as never, k));
    for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour as never));
    return out;
  };
  /** A seeded draw of a third of every other combo. */
  const sample = (seed: number): Set<string> => {
    let x = seed;
    const next = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
    const out = new Set<string>();
    for (const t of FRAME_TEMPLATE_VALUES) for (const k of FRAME_COLOR_KEYS) if (next() < 0.33) out.add(frameComboKey(t, k));
    return out;
  };

  it("adding every reprint combo changes no decision about any other frame — every kind, wanted frame, colour and policy", () => {
    const seed = seedTicks();
    expect(seed.size).toBeGreaterThan(100);
    const sets: Set<string>[] = [new Set(), seed, sample(7), sample(1234)];
    let compared = 0;
    for (const base of sets) {
      const withReprint = new Set([...base, ...REPRINT_KEYS]);
      for (const kind of CARD_KIND_VALUES) {
        expect(firstAvailableFrame(kind, withReprint), kind).toEqual(firstAvailableFrame(kind, base));
        expect(kindHasAvailableFrame(kind, withReprint), kind).toBe(kindHasAvailableFrame(kind, base));
        for (const wanted of FRAME_TEMPLATE_VALUES) {
          if ((REPRINT as readonly string[]).includes(wanted)) continue;
          for (const colorKey of FRAME_COLOR_KEYS) {
            for (const prefer of ["colour", "frame"] as const) {
              const input = { kind, candidates: [wanted], colorKey, prefer };
              expect(resolvePublishedFrame({ ...input, verifiedKeys: withReprint }), `${kind} ${wanted}/${colorKey} ${prefer}`).toEqual(
                resolvePublishedFrame({ ...input, verifiedKeys: base }),
              );
              compared += 1;
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(20_000);
  }, 120_000);
});
