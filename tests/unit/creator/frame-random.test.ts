import { describe, expect, it } from "vitest";
import {
  colorHintsForFrame,
  frameChoicesForType,
  resolveGeneratedFrame,
} from "@/lib/creator/frame-random";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { borrowedTypeWord, isBorrowedVariation } from "@/lib/creator/card-kinds";

// Verified-keys fixtures — the gate is (template, colorKey) pairs exactly as
// /admin/frame-compare publishes them.
const keys = (...pairs: Array<[string, string]>) =>
  new Set(pairs.map(([template, color]) => frameComboKey(template as never, color)));

describe("frameChoicesForType", () => {
  it("only offers frames that can dress the type", () => {
    const verified = keys(["m15", "r"], ["retro", "r"], ["m15pw", "r"]);
    const templates = frameChoicesForType("creature", verified).map(
      (choice) => choice.template,
    );
    expect(templates).toContain("m15");
    expect(templates).not.toContain("m15pw");
  });
});

describe("resolveGeneratedFrame", () => {
  it("returns null when the caller didn't ask for a frame", () => {
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: undefined,
        colorIdentity: ["red"],
        verifiedKeys: keys(["m15", "r"]),
      }),
    ).toBeNull();
  });

  it("keeps a specific frame when its color is published", () => {
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "retro",
        colorIdentity: ["red"],
        verifiedKeys: keys(["retro", "r"], ["m15", "r"]),
      }),
    ).toBe("retro");
  });

  it("never honours a request for a frame that prints no text when the designed card has some (TODO 1.24; the textless promo pair since layout v58)", () => {
    const verified = keys(["m15textless", "r"], ["m15", "r"]);
    const base = { cardType: "creature" as const, requested: "m15textless" as const, colorIdentity: ["red" as const], verifiedKeys: verified, random: () => 0 };
    // With rules or flavour text: the pool picks, and keeps the textless frame out.
    expect(resolveGeneratedFrame({ ...base, face: { cardType: "creature", rulesText: "Haste" } })).toBe("m15");
    expect(resolveGeneratedFrame({ ...base, face: { cardType: "creature", flavorText: "Fast." } })).toBe("m15");
    // With none: the frame asked for by name.
    expect(resolveGeneratedFrame({ ...base, face: { cardType: "creature" } })).toBe("m15textless");
    // Only the textless frame published: it stays (the pool's last resort, as for a random request).
    expect(resolveGeneratedFrame({ ...base, verifiedKeys: keys(["m15textless", "r"]), face: { cardType: "creature", rulesText: "Haste" } })).toBe("m15textless");
  });

  it("falls back to a published frame when the requested color isn't", () => {
    const resolved = resolveGeneratedFrame({
      cardType: "creature",
      requested: "retro",
      colorIdentity: ["blue"], // retro/u NOT published
      verifiedKeys: keys(["retro", "r"], ["m15", "u"]),
      random: () => 0,
    });
    expect(resolved).toBe("m15");
  });

  it("random picks only frames published for the card's color key", () => {
    const verified = keys(["m15", "m"], ["retro", "r"], ["alpha", "g"]);
    const resolved = resolveGeneratedFrame({
      cardType: "creature",
      requested: "random",
      colorIdentity: ["red", "green", "multicolor"], // colorKey "m"
      verifiedKeys: verified,
      random: () => 0,
    });
    expect(resolved).toBe("m15");
  });

  it("returns null when nothing is published for the color", () => {
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "random",
        colorIdentity: ["white"],
        verifiedKeys: keys(["m15", "r"]),
      }),
    ).toBeNull();
  });
});

// TODO 1.7: a creature borrows the M15 artifact frame as a variation. An AI
// pick — random or by name — must not dress a plain creature as an
// artifact; an Artifact Creature gets it.
describe("resolveGeneratedFrame — the artifact frame on a creature", () => {
  const verified = keys(["m15artifact", "c"]);
  const face = (supertype: string | null) => ({
    cardType: "creature",
    supertype,
    subtypes: ["Golem"],
    title: "Test Golem",
    rulesText: "",
  });

  it("offers it among a creature's frames", () => {
    expect(frameChoicesForType("creature", verified).map((c) => c.template)).toContain("m15artifact");
  });

  it("never picks it at random for a plain creature", () => {
    for (const f of [face(null), face("Legendary"), undefined]) {
      expect(
        resolveGeneratedFrame({
          cardType: "creature",
          requested: "random",
          colorIdentity: ["colorless"],
          verifiedKeys: verified,
          face: f,
          random: () => 0,
        }),
      ).toBeNull();
    }
  });

  it("picks it at random for an Artifact Creature", () => {
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "random",
        colorIdentity: ["colorless"],
        verifiedKeys: verified,
        face: face("Legendary Artifact"),
        random: () => 0,
      }),
    ).toBe("m15artifact");
  });

  it("honours an explicit request only for an Artifact Creature", () => {
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "m15artifact",
        colorIdentity: ["colorless"],
        verifiedKeys: verified,
        face: face("Artifact"),
      }),
    ).toBe("m15artifact");
    // A designed plain creature never lands on it by name either: the
    // request degrades like any frame that can't dress the card (here to
    // nothing, since m15artifact is the only verified frame).
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "m15artifact",
        colorIdentity: ["colorless"],
        verifiedKeys: verified,
        face: face(null),
      }),
    ).toBeNull();
    expect(
      resolveGeneratedFrame({
        cardType: "creature",
        requested: "m15artifact",
        colorIdentity: ["colorless"],
        verifiedKeys: new Set([...verified, ...keys(["m15", "c"])]),
        face: face("Legendary"),
        random: () => 0,
      }),
    ).toBe("m15");
  });
});

// Owner decision A3: a creature borrows Nyx for an Enchantment Creature — an
// AI pick gives it only to a design whose type line says Enchantment.
describe("resolveGeneratedFrame — Nyx on a creature", () => {
  const verified = keys(["nyx", "w"]);
  const face = (supertype: string | null) => ({
    cardType: "creature",
    supertype,
    subtypes: ["God"],
    title: "Test God",
    rulesText: "",
  });
  const pick = (supertype: string | null, requested: "random" | "nyx") =>
    resolveGeneratedFrame({
      cardType: "creature",
      requested,
      colorIdentity: ["white"],
      verifiedKeys: verified,
      face: face(supertype),
      random: () => 0,
    });

  it("offers it among a creature's frames", () => {
    expect(frameChoicesForType("creature", verified).map((c) => c.template)).toContain("nyx");
  });

  it("gives it to an Enchantment Creature, never to a plain or artifact one", () => {
    expect(pick("Legendary Enchantment", "random")).toBe("nyx");
    expect(pick("Legendary Enchantment", "nyx")).toBe("nyx");
    expect(pick("Legendary", "random")).toBeNull();
    expect(pick("Artifact", "nyx")).toBeNull();
  });
});

// TODO 4.11 wave 2 (owner 2026-10-27: "also creatures" = Enchantment
// Creatures): the Enchanting Tales showcase is borrowed as Nyx is — an AI
// pick gives it to a creature only when the design's type line says
// Enchantment, and picking it writes the word.
describe("resolveGeneratedFrame — Enchanting Tales on a creature", () => {
  const verified = keys(["enchantingtales", "u"], ["m15", "u"]);
  const face = (supertype: string | null) => ({
    cardType: "creature",
    supertype,
    subtypes: ["Faerie"],
    title: "Test Faerie",
    rulesText: "",
  });
  const pick = (supertype: string | null, requested: "random" | "enchantingtales") =>
    resolveGeneratedFrame({
      cardType: "creature",
      requested,
      colorIdentity: ["blue"],
      verifiedKeys: verified,
      face: face(supertype),
      random: () => 0,
    });

  it("offers it among a creature's frames, as a borrowed showcase that writes Enchantment", () => {
    expect(frameChoicesForType("creature", verified).map((c) => c.template)).toContain("enchantingtales");
    expect(isBorrowedVariation("creature", "enchantingtales")).toBe(true);
    expect(borrowedTypeWord("creature", "enchantingtales")).toBe("Enchantment");
    // The Enchantment kind wears it as its own: nothing is borrowed.
    expect(borrowedTypeWord("enchantment", "enchantingtales")).toBeNull();
  });

  it("gives it to an Enchantment Creature, never to a plain or artifact one", () => {
    expect(pick("Enchantment", "enchantingtales")).toBe("enchantingtales");
    expect(pick("Legendary Enchantment", "enchantingtales")).toBe("enchantingtales");
    expect(pick(null, "enchantingtales")).not.toBe("enchantingtales");
    expect(pick("Artifact", "enchantingtales")).not.toBe("enchantingtales");
    for (const supertype of [null, "Legendary", "Artifact"]) {
      for (let i = 0; i < 50; i += 1) {
        const r = resolveGeneratedFrame({ cardType: "creature", requested: "random", colorIdentity: ["blue"], verifiedKeys: verified, face: face(supertype), random: () => i / 50 });
        expect(r, `${supertype} ${i}`).not.toBe("enchantingtales");
      }
    }
  });
});

// TODO 0.26: the full-art basic land frame can't draw a nonbasic's rules, so
// an AI-generated land only lands on it when the design is one basic land.
describe("resolveGeneratedFrame — basic-only frames", () => {
  const verified = keys(["fullartland", "w"]);
  const plains = { cardType: "land", supertype: "Basic", subtypes: ["Plains"], title: "Plains", rulesText: "" };
  const fountain = {
    cardType: "land",
    supertype: null,
    subtypes: ["Plains", "Island"],
    title: "Hallowed Fountain",
    rulesText: "({T}: Add {W} or {U}.)",
  };

  it("gives a generated basic land the full-art basic frame", () => {
    for (const requested of ["fullartland", "random"] as const) {
      expect(
        resolveGeneratedFrame({
          cardType: "land",
          requested,
          colorIdentity: ["white"],
          verifiedKeys: verified,
          face: plains,
          random: () => 0,
        }),
      ).toBe("fullartland");
    }
  });

  it("never gives it to a nonbasic land, nor to a card whose identity is unknown", () => {
    for (const face of [fountain, undefined]) {
      for (const requested of ["fullartland", "random"] as const) {
        expect(
          resolveGeneratedFrame({
            cardType: "land",
            requested,
            colorIdentity: ["white"],
            verifiedKeys: keys(["fullartland", "w"], ["m15land", "w"]),
            face,
            random: () => 0,
          }),
        ).toBe("m15land");
      }
    }
  });
});

// TODO 4.5a: the IP showcases print P/T only, so the AI never dresses a
// planeswalker or a battle in one — asked for by name or picked at random —
// even with every colour of them published.
describe("resolveGeneratedFrame — showcases with no walker or battle anatomy (TODO 4.5a)", () => {
  const SHOWCASES = [
    "lotr",
    "lotrscroll",
    "avatar",
    "bloomburrow",
    "bloomanime",
    "tarkirdraconic",
    "tarkirghostfire",
    "tarkirdragon",
    // The D&D Sourcebook (TODO 4.11 wave 2): P/T only, like the rest.
    "dndsourcebook",
    // The MKM dossier (TODO 4.11 wave 2): P/T only, like the rest.
    "dossier",
    // The Enchanting Tales (TODO 4.11 wave 2): enchantment dress, P/T only.
    "enchantingtales",
    // The Strixhaven Mystical Archive (TODO 4.11 wave 2): P/T only, like the rest.
    "mysticalarchive",
    // The Doctor Who TARDIS (TODO 4.11 wave 2): P/T only, like the rest.
    "tardis",
    // The Ravnica City (TODO 4.61): P/T only, like the rest.
    "ravnicacity",
    // The OTJ Breaking News (TODO 4.11 wave 2): P/T only, like the rest.
    "breakingnews",
    // The Innistrad: Double Feature frame (TODO 5.9): P/T only, like the rest.
    "doublefeature",
    // The Modern Horizons 2 sketch (TODO 4.67): P/T only, like the rest.
    "mh2sketch",
  ] as const;
  const everyColour = (...templates: string[]) =>
    keys(...templates.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((c) => [t, c] as [string, string])));

  it("degrades a requested showcase to the walker or battle frame", () => {
    for (const template of SHOWCASES) {
      const verified = everyColour(template, "m15pw", "battle");
      expect(
        resolveGeneratedFrame({ cardType: "planeswalker", requested: template, colorIdentity: ["red"], verifiedKeys: verified, random: () => 0 }),
        template,
      ).toBe("m15pw");
      expect(
        resolveGeneratedFrame({ cardType: "battle", requested: template, colorIdentity: ["red"], verifiedKeys: verified, random: () => 0 }),
        template,
      ).toBe("battle");
      // A creature still gets it — the Enchanting Tales an enchantment (a
      // plain creature only borrows it as an Enchantment Creature, above).
      expect(
        resolveGeneratedFrame({ cardType: template === "enchantingtales" ? "enchantment" : "creature", requested: template, colorIdentity: ["red"], verifiedKeys: verified }),
        template,
      ).toBe(template);
    }
  });

  it("never picks one at random, nor offers it in the options dialog", () => {
    const verified = everyColour(...SHOWCASES, "m15pw", "battle");
    for (const cardType of ["planeswalker", "battle"] as const) {
      const offered = frameChoicesForType(cardType, verified).map((choice) => choice.template);
      for (const template of SHOWCASES) expect(offered, `${cardType}/${template}`).not.toContain(template);
      for (let i = 0; i < 20; i++) {
        const picked = resolveGeneratedFrame({
          cardType,
          requested: "random",
          colorIdentity: ["blue"],
          verifiedKeys: verified,
          random: () => i / 20,
        });
        expect(picked).toBe(cardType === "planeswalker" ? "m15pw" : "battle");
      }
    }
  });
});

describe("colorHintsForFrame", () => {
  it("maps a frame's published color keys to identity words", () => {
    const hints = colorHintsForFrame(
      "creature",
      "m15",
      keys(["m15", "r"], ["m15", "m"], ["m15", "c"]),
    );
    expect(new Set(hints)).toEqual(
      new Set(["red", "multicolor", "colorless"]),
    );
  });

  it("returns [] for a frame that can't dress the type", () => {
    expect(
      colorHintsForFrame("creature", "m15pw", keys(["m15pw", "r"])),
    ).toEqual([]);
  });
});
