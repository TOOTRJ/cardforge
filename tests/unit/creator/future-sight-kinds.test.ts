import { describe, expect, it } from "vitest";
import kindGateBase from "./fixtures/kind-gate-base.json";
import { CARD_KIND_VALUES, templateRefusesKind, type CardKind } from "@/lib/creator/card-kinds";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { FUTURE_LILAC_KEY } from "@/lib/cards/future-ticks";
import type { CardType } from "@/types/card";

// ---------------------------------------------------------------------------
// The futureshifted pair's kinds (TODO 4.15, owner decision 5, 2026-12-05):
// Future Sight printed the frame on six card types — creature, instant,
// sorcery, artifact and enchantment on `future`, the land on `futureland` —
// and the server's kind gate (frameKindGateError → templateRefusesKind)
// refuses every other kind on both. The pair is new, so no stored card
// sits on it. The other border-era standards are never judged (their
// legacy cards of any kind keep saving): main's answers, unchanged.
// ---------------------------------------------------------------------------

const SPELLS: readonly CardKind[] = ["creature", "instant", "sorcery", "artifact", "enchantment"];

describe("the futureshifted pair dresses its six printed card types only", () => {
  it("refuses every other kind on both templates", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(templateRefusesKind("future", kind), `future ${kind}`).toBe(!SPELLS.includes(kind));
      expect(templateRefusesKind("futureland", kind), `futureland ${kind}`).toBe(kind !== "land");
    }
  });

  it("the server's kind gate refuses a walker, a battle, a token and an emblem saved on it", () => {
    for (const cardType of ["planeswalker", "battle", "token", "emblem"] as CardType[]) {
      for (const template of ["future", "futureland"]) {
        expect(frameKindGateError(template, { cardType, title: "Probe" }), `${template} ${cardType}`).toMatch(/doesn't dress/);
      }
    }
    // A land on the spells' frame, a creature on the land's.
    expect(frameKindGateError("future", { cardType: "land", title: "Probe" })).toMatch(/doesn't dress/);
    expect(frameKindGateError("futureland", { cardType: "creature", title: "Probe" })).toMatch(/doesn't dress/);
    // …and the six it prints save.
    for (const cardType of SPELLS as CardType[]) expect(frameKindGateError("future", { cardType, title: "Probe" }), cardType).toBeNull();
    expect(frameKindGateError("futureland", { cardType: "land", title: "Probe" })).toBeNull();
  });

  it("leaves every other border-era standard as main judged it (legacy cards of any kind)", () => {
    const base = kindGateBase as { refuses: Record<string, string[]> };
    for (const template of ["agclassic", "alphaland", "retro", "retroland", "modern", "modernland", "m15", "m15land"] as const) {
      expect(CARD_KIND_VALUES.filter((kind) => templateRefusesKind(template, kind)), template).toEqual(base.refuses[template]);
    }
    expect(frameKindGateError("modern", { cardType: "planeswalker", title: "Probe" })).toBeNull();
    expect(frameKindGateError("retro", { cardType: "battle", title: "Probe" })).toBeNull();
  });
});

describe("the futureshifted pair is never a stand-in", () => {
  // Its era sits before M15 in every kind's gallery (framesForKind): the
  // last-resort stand-in (resolvePublishedFrame's keepColour) walks that
  // gallery, so a verified list with Future Sight in the colour and no M15
  // there would have put a plain card on it by itself.
  const plain = (verified: string[]) =>
    resolvePublishedFrame({ kind: "creature", candidates: ["m15"], colorKey: "r", verifiedKeys: new Set(verified), prefer: "frame" });

  it("leaves a plain card off Future Sight when only Future Sight is verified in its colour", () => {
    const r = plain([frameComboKey("future", "r")]);
    expect("template" in r ? r.template : null).not.toBe("future");
    const land = resolvePublishedFrame({ kind: "land", candidates: ["m15land"], colorKey: "c", verifiedKeys: new Set([frameComboKey("futureland", "c")]), prefer: "frame" });
    expect("template" in land ? land.template : null).not.toBe("futureland");
  });

  it("keeps main's stand-ins otherwise: the 1997 frame where it is the one verified", () => {
    expect(plain([frameComboKey("retro", "r"), frameComboKey("future", "r")])).toMatchObject({ status: "frame-switched", template: "retro" });
  });

  it("is still the frame where it is asked for", () => {
    expect(
      resolvePublishedFrame({ kind: "creature", candidates: ["future"], colorKey: "r", verifiedKeys: new Set([frameComboKey("future", "r")]), prefer: "frame" }),
    ).toMatchObject({ status: "exact", template: "future" });
  });
});

describe("a colourless card wears Future Sight on the lilac frame, an artifact on the artifact frame (TODO 4.15b)", () => {
  // Until 4.15b `future/c` was the ARTIFACT frame and a colourless creature,
  // instant, sorcery or enchantment never wore it (owner decision 6); since
  // then `c` is the pack's lilac colourless frame (FUT #115 Ghostfire) and a
  // colourless artifact paints `a`. The TEXTLESS body keeps the old rule:
  // its `c` is the artifact frame grown down (COLORLESS_ARTIFACT_FRAMES).
  // (…with the lilac `c` a tick at layout v79 publishes, lib/cards/future-ticks.ts.)
  const C = new Set([...["w", "u", "b", "r", "g", "c", "m"].flatMap((k) => ["m15", "m15artifact", "future", "futuretextless"].map((t) => frameComboKey(t, k))), FUTURE_LILAC_KEY]);
  const face = (over: Record<string, unknown> = {}) => ({ cardType: "creature" as CardType, title: "Probe", subtypes: ["Eldrazi"], ...over });

  it("the server's kind gate lets a colourless card of every printed kind onto the spell frame — and keeps the textless body to artifacts", () => {
    for (const cardType of ["creature", "instant", "sorcery", "enchantment"] as CardType[]) {
      expect(frameKindGateError("future", face({ cardType, colorIdentity: [] })), cardType).toBeNull();
      expect(frameKindGateError("future", face({ cardType, colorIdentity: ["colorless"] })), cardType).toBeNull();
      expect(frameKindGateError("futuretextless", face({ cardType, colorIdentity: ["colorless"] })), cardType).toMatch(/only as an artifact/);
    }
    expect(frameKindGateError("future", face({ colorIdentity: [], supertype: "Artifact" }))).toBeNull();
    expect(frameKindGateError("future", face({ cardType: "artifact", colorIdentity: [] }))).toBeNull();
    expect(frameKindGateError("futuretextless", face({ cardType: "artifact", colorIdentity: [] }))).toBeNull();
    expect(frameKindGateError("future", face({ colorIdentity: ["red"] }))).toBeNull();
    // The plain land IS the colourless land.
    expect(frameKindGateError("futureland", { cardType: "land", title: "Probe", colorIdentity: [] })).toBeNull();
  });

  it("an AI ask by name lands a colourless card there with `future/c` verified — never on the textless body with its text", () => {
    const ask = (requested: "future" | "futuretextless", supertype: string | null, colorIdentity: string[], rulesText = "") =>
      resolveGeneratedFrame({
        cardType: "creature",
        requested,
        colorIdentity: colorIdentity as never,
        verifiedKeys: C,
        face: { cardType: "creature", supertype, subtypes: [], title: "X", rulesText },
        random: () => 0,
        fallback: "none",
      });
    expect(ask("future", null, [])).toBe("future");
    expect(ask("future", "Artifact", [])).toBe("future");
    // A `future/c` tick before v79 (no lilac key): the artifact only.
    const old = new Set([...C].filter((k) => k !== FUTURE_LILAC_KEY));
    const askOld = (supertype: string | null) =>
      resolveGeneratedFrame({ cardType: "creature", requested: "future", colorIdentity: [] as never, verifiedKeys: old, face: { cardType: "creature", supertype, subtypes: [], title: "X", rulesText: "" }, random: () => 0, fallback: "none" });
    expect(askOld(null)).not.toBe("future");
    expect(askOld("Artifact")).toBe("future");
    expect(ask("future", null, ["red"])).toBe("future");
    // The textless body: asked for by name, only a card with no text to hide
    // (TODO 1.24) — and a colourless one only as an artifact.
    expect(ask("futuretextless", null, ["red"])).toBe("futuretextless");
    expect(ask("futuretextless", null, ["red"], "Flying")).not.toBe("futuretextless");
    expect(ask("futuretextless", null, [])).not.toBe("futuretextless");
    expect(ask("futuretextless", "Artifact", [])).toBe("futuretextless");
  });
});
