import { describe, expect, it } from "vitest";
import { frameBrief, frameMoveNotice } from "@/lib/ai/frame-brief";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import {
  enchantmentFrameFor,
  framesForKind,
  isSnowDress,
  saysSnow,
  snowDressBaseOf,
  snowFrameFor,
  wordDressFor,
  type CardKind,
} from "@/lib/creator/card-kinds";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import type { CardType, FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The snow follow (owner 2026-12-01): a NEW card whose type words say Snow
// (the word in `supertype`, never `printed_types`) follows onto the snow
// dress of its frame where it is verified in its colour — m15 → m15snow,
// extended art → extendedartsnow (TODO 4.72), the land frame → m15snowland —
// as print does since Kaldheim (2021). Where the words say Enchantment too
// the SNOW dress wins where it is verified (owner 2026-12-01), the Nyx dress
// where only it is (wordDressFor). The rule (card-kinds), the AI's frame
// (resolveGeneratedFrame), the AI deck, and the frame brief. The
// creator's own follow: tests/unit/components/creator-snow-follow.test.tsx.
// ---------------------------------------------------------------------------

const words = (cardType: string, supertype: string | null, subtypes: string[] = []) => ({ cardType, supertype, subtypes });
const keys = (...pairs: [FrameTemplate, string][]) => new Set(pairs.map(([t, k]) => frameComboKey(t, k)));

describe("the rule (snowFrameFor)", () => {
  it("names the three snow dresses, and no other frame", () => {
    for (const t of ["m15snow", "m15snowland", "extendedartsnow"] as const) expect(isSnowDress(t), t).toBe(true);
    for (const t of ["m15", "m15land", "extendedart", "m15nyx", "extendedartnyx", "m15devoid", "m15fullartland"] as const) expect(isSnowDress(t), t).toBe(false);
  });

  it("reads the Snow word in the supertype alone, in any case", () => {
    expect(saysSnow({ supertype: "Snow" })).toBe(true);
    expect(saysSnow({ supertype: "Legendary Snow" })).toBe(true);
    expect(saysSnow({ supertype: "basic snow" })).toBe(true);
    expect(saysSnow({ supertype: "Snowy" })).toBe(false);
    expect(saysSnow({ supertype: null })).toBe(false);
  });

  it("moves a card whose words say Snow from each base onto its dress, in the kinds the dress is offered to", () => {
    for (const kind of ["creature", "instant", "sorcery"] as const) {
      expect(snowFrameFor(kind, "m15", words(kind, "Snow")), kind).toBe("m15snow");
      expect(snowFrameFor(kind, "extendedart", words(kind, "Legendary Snow")), kind).toBe("extendedartsnow");
    }
    expect(snowFrameFor("land", "m15land", words("land", "Snow"))).toBe("m15snowland");
    expect(snowFrameFor("land", "m15land", words("land", "Basic Snow"))).toBe("m15snowland");
  });

  it("the dress's kinds are the creator's: every base → dress pair is offered to its kind", () => {
    const verified = new Set(["m15", "m15land", "m15snow", "m15snowland", "extendedart", "extendedartsnow"].flatMap((t) => ["w", "u", "l"].map((k) => frameComboKey(t as FrameTemplate, k))));
    for (const kind of ["creature", "instant", "sorcery", "enchantment", "land"] as const satisfies readonly CardKind[]) {
      const offered = new Set(framesForKind(kind, verified).map((choice) => choice.template));
      for (const base of ["m15", "m15land", "extendedart"] as const) {
        const dress = snowFrameFor(kind, base, words(kind, "Snow", kind === "enchantment" ? ["Room"] : []));
        if (dress === base) continue;
        expect(offered.has(base), `${kind} ${base}`).toBe(true);
        expect(offered.has(dress), `${kind} ${dress}`).toBe(true);
        expect(snowDressBaseOf(kind, dress), `${kind} ${dress}`).toBe(base);
      }
    }
  });

  it("never moves a card whose words don't say Snow, a frame that is no base, or a kind with no dress", () => {
    expect(snowFrameFor("creature", "m15", words("creature", null))).toBe("m15");
    expect(snowFrameFor("creature", "m15", words("creature", "Legendary"))).toBe("m15");
    // The Artifact Creature's artifact frame: the frame wrote the word there.
    expect(snowFrameFor("creature", "m15artifact", words("creature", "Snow Artifact"))).toBe("m15artifact");
    expect(snowFrameFor("artifact", "m15artifact", words("artifact", "Snow"))).toBe("m15artifact");
    // Extended art's land dress has no snow twin (KHM #371 keeps it).
    expect(snowFrameFor("land", "extendedartland", words("land", "Snow"))).toBe("extendedartland");
    // Other eras and dresses keep their frame.
    for (const t of ["modern", "retro", "m15borderless", "m15devoid", "m15ub"] as const) {
      expect(snowFrameFor("creature", t, words("creature", "Snow")), t).toBe(t);
    }
    // A token, a walker, a saga: no snow dress.
    expect(snowFrameFor("token", "m15token", words("token", "Snow Creature"))).toBe("m15token");
    expect(snowFrameFor("planeswalker", "m15pw", words("planeswalker", "Legendary Snow"))).toBe("m15pw");
  });

  it("is the way ON only: a card on a snow dress stays whatever its words — the way back is snowDressBaseOf, the creator's own follow's", () => {
    expect(snowFrameFor("creature", "m15snow", words("creature", null))).toBe("m15snow");
    expect(snowFrameFor("creature", "extendedartsnow", words("creature", null))).toBe("extendedartsnow");
    expect(snowDressBaseOf("creature", "m15snow")).toBe("m15");
    expect(snowDressBaseOf("creature", "extendedartsnow")).toBe("extendedart");
    expect(snowDressBaseOf("land", "m15snowland")).toBe("m15land");
    expect(snowDressBaseOf("land", "m15snow")).toBeNull();
    expect(snowDressBaseOf("creature", "m15nyx")).toBeNull();
  });

  it("Snow wins over Enchantment (owner 2026-12-01): a card whose words say both follows the snow dress", () => {
    const snowEnchantmentCreature = words("creature", "Snow Enchantment");
    expect(snowFrameFor("creature", "m15", snowEnchantmentCreature)).toBe("m15snow");
    expect(snowFrameFor("creature", "extendedart", snowEnchantmentCreature)).toBe("extendedartsnow");
    // A plain snow enchantment too (KHM #171 Glittering Frost, J22 #319 /
    // #374: the three printed snow enchantments wear the snow frame)…
    expect(snowFrameFor("enchantment", "m15", words("enchantment", "Snow"))).toBe("m15snow");
    expect(snowFrameFor("enchantment", "m15", words("enchantment", "Snow", ["Aura"]))).toBe("m15snow");
    // …while the Nyx rule itself is unchanged (it reads no Snow).
    expect(enchantmentFrameFor("creature", "m15", snowEnchantmentCreature)).toBe("m15nyx");
  });

  it("wordDressFor: the snow dress where it is published, else the Nyx dress where IT is, else the frame", () => {
    const at = (...published: FrameTemplate[]) => (t: FrameTemplate) => published.includes(t);
    const both = words("creature", "Snow Enchantment");
    expect(wordDressFor("creature", "m15", both, at("m15snow", "m15nyx"))).toBe("m15snow");
    expect(wordDressFor("creature", "m15", both, at("m15snow"))).toBe("m15snow");
    expect(wordDressFor("creature", "m15", both, at("m15nyx"))).toBe("m15nyx");
    expect(wordDressFor("creature", "m15", both, at())).toBe("m15");
    expect(wordDressFor("creature", "extendedart", both, at("extendedartsnow", "extendedartnyx"))).toBe("extendedartsnow");
    expect(wordDressFor("creature", "extendedart", both, at("extendedartnyx"))).toBe("extendedartnyx");
    // One word alone: its own dress.
    expect(wordDressFor("creature", "m15", words("creature", "Snow"), at("m15snow", "m15nyx"))).toBe("m15snow");
    expect(wordDressFor("creature", "m15", words("creature", "Enchantment"), at("m15snow", "m15nyx"))).toBe("m15nyx");
    // A dress (or a pick) already worn stays: the way ON only, but the Nyx
    // follow's own way back from a dress whose words left it — and on from
    // that base to its snow dress where the words say Snow (the re-check of
    // #849: it stopped at the base).
    expect(wordDressFor("creature", "m15nyx", both, at("m15snow", "m15nyx", "m15"))).toBe("m15nyx");
    expect(wordDressFor("creature", "m15snow", both, at("m15snow", "m15nyx"))).toBe("m15snow");
    expect(wordDressFor("creature", "m15nyx", words("creature", "Snow"), at("m15snow", "m15nyx", "m15"))).toBe("m15snow");
    expect(wordDressFor("creature", "m15nyx", words("creature", "Snow"), at("m15nyx", "m15"))).toBe("m15");
    expect(wordDressFor("creature", "extendedartnyx", words("creature", "Snow"), at("extendedartsnow", "extendedartnyx", "extendedart"))).toBe("extendedartsnow");
    expect(wordDressFor("creature", "m15nyx", words("creature", null), at("m15snow", "m15nyx", "m15"))).toBe("m15");
  });
});

describe("AI cards (resolveGeneratedFrame): a frame asked for, by name or at random", () => {
  const face = { cardType: "creature", supertype: "Snow", subtypes: ["Troll"], title: "Icehide Troll", power: "2", toughness: "3" };
  const pick = (requested: FrameTemplate | "random", verified: ReadonlySet<string>, over: Partial<typeof face> & { cardType?: string } = {}, colour = "green", roll = 0) =>
    resolveGeneratedFrame({
      cardType: (over.cardType ?? "creature") as CardType,
      requested,
      colorIdentity: [colour as never],
      verifiedKeys: verified,
      face: { ...face, ...over },
      random: () => roll,
      fallback: "none",
    });

  it("a Snow creature asked onto Standard lands on the snow frame where it is published in its colour, on Standard where it isn't", () => {
    expect(pick("m15", keys(["m15", "g"], ["m15snow", "g"]))).toBe("m15snow");
    expect(pick("m15", keys(["m15", "g"]))).toBe("m15");
    expect(pick("m15", keys(["m15", "g"], ["m15snow", "u"]))).toBe("m15");
  });

  it("extended art and the land frame the same", () => {
    expect(pick("extendedart", keys(["extendedart", "g"], ["extendedartsnow", "g"]))).toBe("extendedartsnow");
    expect(pick("extendedart", keys(["extendedart", "g"]))).toBe("extendedart");
    const land = { cardType: "land", supertype: "Snow", subtypes: [], title: "Arctic Treeline", power: undefined, toughness: undefined } as never;
    expect(pick("m15land", keys(["m15land", "g"], ["m15snowland", "g"]), land)).toBe("m15snowland");
    expect(pick("m15land", keys(["m15land", "g"]), land)).toBe("m15land");
  });

  it("at random, never the base where the dress is published — the dress itself stays in the draw for any card", () => {
    const both = keys(["m15", "g"], ["m15snow", "g"]);
    for (const roll of [0, 0.3, 0.6, 0.99]) expect(pick("random", both, {}, "green", roll)).toBe("m15snow");
    const notSnow = { supertype: null } as never;
    const drawn = new Set([0, 0.3, 0.6, 0.99].map((roll) => pick("random", both, notSnow, "green", roll)));
    expect(drawn).toEqual(new Set(["m15", "m15snow"]));
  });

  it("a snow dress asked for by name stays, whatever the words: never moved back", () => {
    const both = keys(["m15", "g"], ["m15snow", "g"]);
    expect(pick("m15snow", both, { supertype: null } as never)).toBe("m15snow");
  });

  it("the snow dress wins for a Snow Enchantment Creature where it is published, the Nyx dress where only it is", () => {
    const all = keys(["m15", "g"], ["m15snow", "g"], ["m15nyx", "g"]);
    expect(pick("m15", all, { supertype: "Snow Enchantment" })).toBe("m15snow");
    expect(pick("m15", keys(["m15", "g"], ["m15snow", "g"]), { supertype: "Snow Enchantment" })).toBe("m15snow");
    expect(pick("m15", keys(["m15", "g"], ["m15nyx", "g"]), { supertype: "Snow Enchantment" })).toBe("m15nyx");
    expect(pick("m15", keys(["m15", "g"]), { supertype: "Snow Enchantment" })).toBe("m15");
    // At random the Nyx dress gives way to the snow one too.
    for (const roll of [0, 0.3, 0.6, 0.99]) expect(pick("random", all, { supertype: "Snow Enchantment" }, "green", roll)).toBe("m15snow");
    // A dress asked for by name stays — Nyx included.
    expect(pick("m15nyx", all, { supertype: "Snow Enchantment" })).toBe("m15nyx");
    // A Snow creature that says no Enchantment asked onto Nyx BY NAME: the
    // Nyx dress refuses it, and its base takes the snow dress (as it did
    // before Snow won — the re-check of #849), extended art too.
    expect(pick("m15nyx", all, { supertype: "Snow" })).toBe("m15snow");
    expect(pick("m15nyx", keys(["m15", "g"], ["m15nyx", "g"]), { supertype: "Snow" })).toBe("m15");
    const extended = keys(["extendedart", "g"], ["extendedartsnow", "g"], ["extendedartnyx", "g"]);
    expect(pick("extendedartnyx", extended, { supertype: "Snow" })).toBe("extendedartsnow");
    expect(pick("extendedartnyx", keys(["extendedart", "g"], ["extendedartnyx", "g"]), { supertype: "Snow" })).toBe("extendedart");
    // A plain snow enchantment the same.
    const ench = { cardType: "enchantment", supertype: "Snow", subtypes: ["Aura"], title: "Glittering Frost", power: undefined, toughness: undefined } as never;
    expect(pick("m15", all, ench)).toBe("m15snow");
  });
});

describe("the AI deck", () => {
  const deck = (cardType: CardType, supertype: string | null, verified: ReadonlySet<string>) =>
    resolveDeckCardFrame({ cardType, colorIdentity: ["blue"], verifiedKeys: verified, face: { cardType, supertype, subtypes: [], title: "X", rulesText: "" } });
  it("a Snow creature on the snow frame, a snow land on the snow land frame, a Snow Artifact Creature on the snow frame — where published", () => {
    const all = keys(["m15", "u"], ["m15snow", "u"], ["m15land", "u"], ["m15snowland", "u"], ["m15artifact", "u"]);
    expect(deck("creature", "Snow", all)).toBe("m15snow");
    expect(deck("land", "Snow", all)).toBe("m15snowland");
    expect(deck("creature", "Snow Artifact", all)).toBe("m15snow");
    expect(deck("creature", "Snow", keys(["m15", "u"]))).toBe("m15");
    expect(deck("creature", "Snow Artifact", keys(["m15", "u"], ["m15artifact", "u"]))).toBe("m15artifact");
  });

  // The same answer in every verification state (the independent check of
  // #849): the deck, a single AI card asked onto Standard and the creator's
  // rule (wordDressFor over the creator's availability test) — the creator
  // form itself: tests/unit/components/creator-snow-follow.test.tsx, the
  // same table.
  it.each([
    ["both verified", ["m15snow", "m15nyx"], "m15snow"],
    ["the snow frame alone", ["m15snow"], "m15snow"],
    ["the Nyx frame alone", ["m15nyx"], "m15nyx"],
    ["neither", [], "m15"],
  ] as const)("a Snow Enchantment Creature, %s: the deck, a single card and the creator all land on %s", (_name, dresses, landing) => {
    const verified = keys(["m15", "u"], ...dresses.map((t) => [t, "u"] as [FrameTemplate, string]));
    const face = { cardType: "creature", supertype: "Snow Enchantment", subtypes: ["Spirit"], title: "X", rulesText: "", power: "2", toughness: "2" };
    expect(resolveDeckCardFrame({ cardType: "creature", colorIdentity: ["blue"], verifiedKeys: verified, face })).toBe(landing);
    expect(resolveGeneratedFrame({ cardType: "creature", requested: "m15", colorIdentity: ["blue"], verifiedKeys: verified, face, fallback: "none" })).toBe(landing);
    expect(wordDressFor("creature", "m15", words("creature", "Snow Enchantment"), (t) => isFrameComboAvailable(t, "u", verified), "u")).toBe(landing);
  });
});

describe("the frame brief and the move notice", () => {
  it("a base frame the Snow word would move off asks the designer not to say it", () => {
    for (const [template, cardType] of [["m15", "creature"], ["m15", "instant"], ["m15", "sorcery"], ["extendedart", "creature"], ["m15land", "land"]] as const) {
      expect(frameBrief(template, cardType), `${template} ${cardType}`).toContain('must NOT include "Snow"');
    }
    // …an enchantment too (Snow wins over Nyx, owner 2026-12-01)…
    expect(frameBrief("m15", "enchantment")).toContain('must NOT include "Snow"');
    // …and no other frame: the artifact frame and a snow dress itself are
    // never moved by the word, nor is a picked Nyx dress.
    for (const [template, cardType] of [["m15artifact", "artifact"], ["m15artifact", "creature"], ["m15snow", "creature"], ["extendedartsnow", "creature"], ["m15snowland", "land"], ["m15nyx", "creature"], ["m15nyx", "enchantment"], ["modern", "creature"]] as const) {
      expect(frameBrief(template, cardType), `${template} ${cardType}`).not.toContain('include "Snow"');
    }
  });

  it("where the brief knows the published frames, only a dress published in a colour the design may have is avoided — the Nyx line too", () => {
    const pinnedBlue = (...pairs: [FrameTemplate, string][]) => ({ verifiedKeys: keys(...pairs), colorKeys: ["u"] });
    // Extended Art Snow published nowhere: nothing would move the card.
    expect(frameBrief("extendedart", "creature", undefined, pinnedBlue(["extendedart", "u"]))).not.toContain('include "Snow"');
    expect(frameBrief("extendedart", "creature", undefined, pinnedBlue(["extendedart", "u"], ["extendedartsnow", "u"]))).toContain(
      'must NOT include "Snow"',
    );
    // Published in another colour than the card's: nothing moves it either.
    expect(frameBrief("m15", "creature", undefined, pinnedBlue(["m15", "u"], ["m15snow", "w"]))).not.toContain('include "Snow"');
    // A free colour: any of the frame's colours the dress is published in.
    expect(frameBrief("m15", "creature", ["w", "u"], { verifiedKeys: keys(["m15", "u"], ["m15", "w"], ["m15snow", "w"]), colorKeys: ["w", "u"] })).toContain(
      'must NOT include "Snow"',
    );
    // The Enchantment line reads the same test.
    expect(frameBrief("m15", "creature", undefined, pinnedBlue(["m15", "u"]))).not.toContain('include "Enchantment"');
    expect(frameBrief("m15", "creature", undefined, pinnedBlue(["m15", "u"], ["m15nyx", "u"]))).toContain('must NOT include "Enchantment"');
    // Without it (a caller that knows no frames), the words that would move
    // the card somewhere are avoided wherever they are, as before.
    expect(frameBrief("extendedart", "creature")).toContain('must NOT include "Snow"');
    expect(frameBrief("m15", "creature")).toContain('must NOT include "Enchantment"');
  });

  it("a Snow Enchantment moved onto the snow frame is told it is the Snow word", () => {
    expect(frameMoveNotice({ picked: "m15", landed: "m15snow", cardType: "enchantment" })).toBe("Designed as a Snow Enchantment, so it's on Snow.");
  });

  it("a card moved onto a snow dress is told why, in one sentence", () => {
    expect(frameMoveNotice({ picked: "m15", landed: "m15snow", cardType: "creature" })).toBe("Designed as a Snow Creature, so it's on Snow.");
    expect(frameMoveNotice({ picked: "extendedart", landed: "extendedartsnow", cardType: "instant" })).toBe(
      "Designed as a Snow Instant, so it's on Extended Art Snow.",
    );
    expect(frameMoveNotice({ picked: "m15land", landed: "m15snowland", cardType: "land" })).toBe("Designed as a Snow Land, so it's on Snow Land.");
  });
});
