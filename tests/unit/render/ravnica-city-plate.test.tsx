import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { plateKeyFor } from "@/lib/cards/anatomy";
import { FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { setFrameStorageForTests, type FrameManifest } from "@/lib/frames/frame-url";
import { frameAssetPathsFor } from "@/lib/render/card-image";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.61: the Ravnica City's stat plate follows the MASTER drawn. Its
// profile dresses a colourless ARTIFACT on the pack's artifact frame `a`
// (artifactMasterKeys) and any other colourless card on its colourless frame
// `c`, so the plate does the same (artifactPlateKeys, read by plateKeyFor
// with the card's type): `pt/a` on the artifact master, `pt/c` on the
// colourless one. ONE function both renderers call — the bake's preload
// (frameAssetPathsFor) and the preview's plate are read here; every other
// profile's plate keeps the colour key it had.
// ---------------------------------------------------------------------------

const hash = (c: string) => c.repeat(12);
const entry = (c: string) => ({ hash: hash(c), sha256: c.repeat(64), bytes: 1, width: 1, height: 1 });
const PLATE_KEYS = ["w", "u", "b", "r", "g", "c", "m", "a"];
const MANIFEST: FrameManifest = {
  version: 1,
  bucket: "frames",
  files: Object.fromEntries(
    PLATE_KEYS.flatMap((k, i) => [
      [`ravnicacity/pt/${k}.png`, entry(String(i + 1))],
      [`ravnicacity/pt/${k}.webp`, entry(String.fromCharCode(97 + i))],
    ]),
  ),
};

let restore: () => void = () => {};
afterEach(() => {
  restore();
  restore = () => {};
});

const card = (over: Partial<CardPreviewData>): CardPreviewData =>
  ({
    title: "Matter Reshaper",
    cost: "{2}{C}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Eldrazi"],
    rarity: "rare",
    colorIdentity: [],
    rulesText: "",
    flavorText: "",
    power: "3",
    toughness: "2",
    artUrl: null,
    frameStyle: { template: "ravnicacity" },
    ...over,
  }) as unknown as CardPreviewData;

/** The plate keys the bake warms (and draws) for a card. */
const bakePlates = (c: CardPreviewData) =>
  frameAssetPathsFor(c)
    .filter((p) => p.includes("/pt/"))
    .map((p) => p.replace(/^\/frames\/ravnicacity\/pt\/([a-z]+)\.png$/, "$1"));

/** The plate keys the preview draws for a card (its <img> srcs). */
function previewPlates(c: CardPreviewData): string[] {
  restore = setFrameStorageForTests({ manifest: MANIFEST, origin: "https://b.example/frames" });
  const html = renderToStaticMarkup(<CardPreview {...c} />);
  return [...new Set([...html.matchAll(/\/frames\/ravnicacity\/pt\/([a-z]+)\.[0-9a-z]{12}\.png/g)].map((m) => m[1]))];
}

const pair = { colorIdentity: ["white", "blue"], cost: "{2}{W}{U}", supertype: "Legendary" } as Partial<CardPreviewData>;
const CASES: [string, Partial<CardPreviewData>, string][] = [
  ["a colourless ARTIFACT creature: the artifact master, pt/a", { supertype: "Artifact", subtypes: ["Golem"], title: "Solemn Simulacrum", cost: "{4}" }, "a"],
  ["a colourless artifact (the card type): pt/a", { cardType: "artifact", supertype: "Artifact", subtypes: ["Vehicle"], cost: "{3}" }, "a"],
  ["a colourless NON-artifact creature (an Eldrazi): the colourless master, pt/c", {}, "c"],
  ["a white creature: pt/w", { colorIdentity: ["white"], cost: "{2}{W}" }, "w"],
  ["a white ARTIFACT creature: its colour, pt/w (only `c` is dressed by type)", { colorIdentity: ["white"], cost: "{2}{W}", supertype: "Artifact" }, "w"],
  ["a pair, gold frame: pt/m", pair, "m"],
  ["a pair on its split master: the gold plate, pt/m (the pair rule)", { ...pair, frameStyle: { template: "ravnicacity", twoColor: true } as CardPreviewData["frameStyle"] }, "m"],
];

describe("the Ravnica City's plate follows the master drawn", () => {
  it("plateKeyFor: an artifact's dressed key, every other card its colour key", () => {
    const p = getFrameProfile("ravnicacity");
    expect(p.artifactPlateKeys).toEqual({ c: "a" });
    // The plate follows the master: the same dressing as artifactMasterKeys.
    expect(p.artifactPlateKeys).toEqual(p.artifactMasterKeys);
    expect(p.colorlessPlateKey).toBeUndefined();
    expect(plateKeyFor("c", null, p, { cardType: "artifact" })).toBe("a");
    expect(plateKeyFor("c", null, p, { cardType: "creature", supertype: "Artifact" })).toBe("a");
    expect(plateKeyFor("c", null, p, { cardType: "creature", supertype: null })).toBe("c");
    expect(plateKeyFor("c", null, p)).toBe("c");
    for (const key of ["w", "u", "b", "r", "g", "m"]) {
      expect(plateKeyFor(key, null, p, { cardType: "artifact" }), key).toBe(key);
      expect(plateKeyFor(key, null, p, { cardType: "creature" }), key).toBe(key);
    }
    // A pair: the look's rule, whatever the type.
    expect(plateKeyFor("m", { pair: "wu", dress: "split", masterKey: "wu" }, p, { cardType: "artifact" })).toBe("m");
  });

  for (const [what, over, key] of CASES) {
    it(`${what} — the bake and the preview alike`, () => {
      const c = card(over);
      expect(bakePlates(c)).toEqual([key]);
      expect(previewPlates(c)).toEqual([key]);
    });
  }

  it("no other profile's plate moves: only ravnicacity and the futureshifted spell frames dress a plate by type, and extendedartub keeps its colorlessPlateKey", () => {
    // (The futureshifted frame and its textless body, TODO 4.15b: a
    // colourless artifact's plate is the artifact frame's `a`, its master's.)
    const DRESSED = ["ravnicacity", "future", "futuretextless"];
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).artifactPlateKeys !== undefined).sort()).toEqual([...DRESSED].sort());
    for (const t of ["future", "futuretextless"]) expect(getFrameProfile(t).artifactPlateKeys, t).toEqual({ c: "a" });
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (DRESSED.includes(template)) continue;
      const p = getFrameProfile(template);
      for (const key of FRAME_COLOR_KEYS) {
        for (const type of [{ cardType: "artifact" }, { cardType: "creature", supertype: "Artifact" }, { cardType: "creature" }]) {
          expect(plateKeyFor(key, null, p, type), `${template}/${key}/${JSON.stringify(type)}`).toBe(plateKeyFor(key, null, p));
        }
      }
    }
    const ub = getFrameProfile("extendedartub");
    expect(plateKeyFor("c", null, ub, { cardType: "artifact" })).toBe("a");
    expect(plateKeyFor("c", null, ub, { cardType: "creature" })).toBe("a");
  });
});
