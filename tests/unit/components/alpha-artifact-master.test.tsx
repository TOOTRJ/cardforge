// @vitest-environment happy-dom
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { CardPreview } from "@/components/cards/card-preview";
import { FrameThumb } from "@/components/creator/frame-pickers";
import {
  frameColorKeysFor,
  frameMasterKey,
  frameMasterKeyForColor,
  isArtifactFrameType,
} from "@/components/cards/frame-layer";
import { frameGateError } from "@/lib/cards/frame-availability";
import { FRAME_COLOR_KEYS, FRAME_MASTER_KEYS, LEGENDARY_MASTER_KEYS, TWO_COLOR_MASTER_KEYS } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";

const manifest = manifestJson as { files: Record<string, { sha256: string }> };

// ---------------------------------------------------------------------------
// Alpha's colourless ARTIFACT paints the brown artifact card, agclassic/a.png
// (MSE's acard.jpg); every other colourless Alpha card keeps the grey
// agclassic/c.png (ccard.jpg) — owner decision 2026-09-25, TODO 4.31. ONE
// rule (frameMasterKey, FrameProfile.artifactMasterKeys) picks the master for
// the preview, the bake, the foil and etched masks, the bake's preload and
// the creator's tiles; the colour key (the frame_reviews gate, plates) stays
// "c". The bake half is pinned on real bakes in
// tests/unit/render/bake-followups.test.ts.
// ---------------------------------------------------------------------------

afterEach(cleanup);

const agclassic = getFrameProfile("agclassic");

describe("isArtifactFrameType", () => {
  it.each<[string, { cardType?: string | null; supertype?: string | null } | null, boolean]>([
    ["the Artifact card type (Jester's Mask, Sol Ring)", { cardType: "artifact" }, true],
    ["an Artifact Creature (Juggernaut)", { cardType: "creature", supertype: "Artifact" }, true],
    ["a Legendary Artifact Creature", { cardType: "creature", supertype: "Legendary Artifact" }, true],
    ["any case", { cardType: "creature", supertype: "legendary ARTIFACT" }, true],
    ["a creature (Dawn Treader)", { cardType: "creature", supertype: "Legendary" }, false],
    ["a land", { cardType: "land", supertype: "Basic" }, false],
    ["a word that only contains it", { cardType: "creature", supertype: "Artifactual" }, false],
    ["no type at all", { cardType: null, supertype: null }, false],
    ["nothing", null, false],
  ])("%s", (_label, type, want) => {
    expect(isArtifactFrameType(type)).toBe(want);
  });
});

describe("frameMasterKey — the one master rule", () => {
  it("agclassic: a colourless artifact paints a, a colourless non-artifact c", () => {
    expect(frameMasterKey(agclassic, ["colorless"], { cardType: "artifact" })).toBe("a");
    expect(frameMasterKey(agclassic, [], { cardType: "artifact" })).toBe("a");
    expect(frameMasterKey(agclassic, [], { cardType: "creature", supertype: "Artifact" })).toBe("a");
    // Dawn Treader: a colourless (empty identity) legendary creature.
    expect(frameMasterKey(agclassic, [], { cardType: "creature", supertype: "Legendary" })).toBe("c");
    expect(frameMasterKey(agclassic, ["colorless"], { cardType: "land" })).toBe("c");
    expect(frameMasterKey(agclassic, ["colorless"], null)).toBe("c");
  });

  it("agclassic: a coloured artifact keeps its colour's frame", () => {
    for (const [colors, key] of [[["black"], "b"], [["white"], "w"], [["white", "blue"], "m"], [["multicolor"], "m"]] as const) {
      expect(frameMasterKey(agclassic, [...colors] as ColorIdentity[], { cardType: "artifact" })).toBe(key);
    }
  });

  it("only agclassic and the three coloured transform bodies dress a colour by type: every other template paints the colour key", () => {
    const identities: ColorIdentity[][] = [["white"], ["blue"], ["black"], ["red"], ["green"], ["colorless"], [], ["white", "blue"]];
    // The transform bodies (TODO 5.1a, design D2): their `c` is CC's
    // artifact frame standing in, so an artifact draws it as `a` (the same
    // bytes) and the land pair, one master under every key, dresses none.
    // …and the modal spell pair (5.1b) the same way; its land pair, one
    // land tint per colour with the grey land modal as `c`, dresses none.
    // …and the extended-art frame (layout v58): its see-through `c` is the
    // pack's Eldrazi frame, a colourless ARTIFACT paints its silver `a`.
    // …and the borderless double-faced bodies (TODO 5.7), the same stand-in.
    // …and the Lord of the Rings scroll (TODO 4.11, layout v62): its `c` is
    // the pack's brown land frame, a colourless ARTIFACT paints its blue `a`.
    // …and the ring (layout v65), the same split.
    // …and the Strixhaven Mystical Archive (TODO 4.11 wave 2): its `c` the
    // pack's land frame, a colourless ARTIFACT paints its silver `a`.
    // …and the Ravnica City (TODO 4.61): its `c` the pack's colourless
    // frame, a colourless ARTIFACT paints the pack's artifact frame `a`.
    // …and the 1997 frame's reprint look (TODO 4.10e): its `c` the 2024
    // colourless (Eldrazi) frame, a colourless ARTIFACT paints `a`.
    // …and the futureshifted frame (TODO 4.15b): its `c` the pack's lilac
    // colourless frame, a colourless ARTIFACT paints the artifact frame `a`.
    const DRESSED = new Set(["agclassic", "extendedart", "lotrscroll", "lotr", "mysticalarchive", "breakingnews", "ravnicacity", "retroreprint", "future", "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15mdfcfront", "m15mdfcback", "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback"]);
    // …and Innistrad: Double Feature (TODO 5.9): EVERY artifact of the run
    // prints the pack's one artifact frame, whatever its colour — the one
    // profile that dresses a COLOURED key by type (a coloured artifact is
    // verified there only with `c` too: artifactMasterReviewKey).
    const EVERY_COLOUR = new Set(["doublefeature"]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(t);
      expect(Boolean(profile.artifactMasterKeys), t).toBe(DRESSED.has(t) || EVERY_COLOUR.has(t));
      if (DRESSED.has(t)) {
        expect(profile.artifactMasterKeys, t).toEqual({ c: "a" });
        continue;
      }
      if (EVERY_COLOUR.has(t)) {
        expect(profile.artifactMasterKeys, t).toEqual({ w: "a", u: "a", b: "a", r: "a", g: "a", m: "a", c: "a" });
        for (const colors of identities) {
          expect(frameColorKeysFor(profile, colors, { cardType: "artifact" }), `${t} ${colors}`).toEqual(["a"]);
          expect(frameColorKeysFor(profile, colors, { cardType: "creature", supertype: "Artifact" }), `${t} ${colors}`).toEqual(["a"]);
        }
        continue;
      }
      for (const colors of identities) {
        for (const cardType of ["artifact", "creature"] as const) {
          const [key] = frameColorKeysFor(profile, colors, { cardType, supertype: "Artifact" });
          expect(frameColorKeysFor(profile, colors, null)[0], `${t} ${colors}`).toBe(key);
        }
      }
    }
    expect(getFrameProfile("agclassic").artifactMasterKeys).toEqual({ c: "a" });
  });

  it("every type-dressed master is a known master key and ships a PNG and its WebP twin", () => {
    // The bake's loader only reads FRAME_MASTER_KEYS (anything else falls
    // back to "c"), and the browser has no PNG fallback.
    // (The two-colour pair masters join the list for TODO 4.6b's
    // twoColorMasters — never as type dresses.)
    expect([...FRAME_MASTER_KEYS]).toEqual([...FRAME_COLOR_KEYS, "a", ...TWO_COLOR_MASTER_KEYS, ...LEGENDARY_MASTER_KEYS]);
    for (const t of FRAME_TEMPLATE_VALUES) {
      for (const master of Object.values(getFrameProfile(t).artifactMasterKeys ?? {})) {
        expect(FRAME_MASTER_KEYS, `${t}/${master}`).toContain(master);
        // In git (Alpha), or in the frames bucket by the manifest (the
        // transform bodies, 5.1a — the same bytes as their `c`).
        if (manifest.files[`${t}/${master}.png`]) {
          expect(manifest.files[`${t}/${master}.webp`], `${t}/${master}.webp`).toBeDefined();
          // The transform bodies' `a` is their `c`'s bytes; the extended-art
          // frame's and the Lord of the Rings scroll's are the packs' own
          // artifact frames.
          // (…and the modal spell bodies', TODO 5.11a: their `c` is the
          // see-through frame, their `a` the pack's artifact frame.)
          if (t !== "extendedart" && t !== "lotrscroll" && t !== "lotr" && t !== "mysticalarchive" && t !== "breakingnews" && t !== "ravnicacity" && t !== "retroreprint" && t !== "future" && t !== "m15mdfcfront" && t !== "m15mdfcback") expect(manifest.files[`${t}/${master}.png`].sha256).toBe(manifest.files[`${t}/c.png`].sha256);
          continue;
        }
        expect(existsSync(`public/frames/${t}/${master}.png`), `${t}/${master}.png`).toBe(true);
        expect(existsSync(`public/frames/${t}/${master}.webp`), `${t}/${master}.webp`).toBe(true);
      }
    }
  });

  it("a see-through colour keeps its see-through art on its type-dressed master", () => {
    // underFrameArtRect is keyed by the master painted: a profile that
    // limits the under-frame art to a colour it also dresses by type must
    // list the dressed master too, or its artifacts would lose the art. No
    // profile does both but the extended-art frame (layout v58), whose `a`
    // is OPAQUE — the pack's silver artifact frame, no art under it — so it
    // is the one exception, held to that here.
    for (const t of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(t);
      const colors = profile.underFrameArt?.colors;
      if (!colors) continue;
      for (const [colorKey, master] of Object.entries(profile.artifactMasterKeys ?? {})) {
        // (…and the modal spell bodies, TODO 5.11a: their `a` is the pack's
        // OPAQUE artifact frame — a colourless artifact face draws no art
        // under it, as before — their `c` the see-through frame.)
        // (…and the futureshifted frame, TODO 4.15b: its `a` the opaque
        // artifact frame, its `c` the see-through lilac frame.)
        if (t === "extendedart" || t === "m15mdfcfront" || t === "m15mdfcback" || t === "future") {
          expect([colorKey, master, colors]).toEqual(["c", "a", ["c"]]);
          continue;
        }
        if (colors.includes(colorKey)) expect(colors, `${t}: ${colorKey} → ${master}`).toContain(master);
      }
    }
  });

  it("frameColorKeysFor (the bake's preload) carries the artifact master", () => {
    expect(frameColorKeysFor(agclassic, ["colorless"], { cardType: "artifact" })).toEqual(["a"]);
    expect(frameColorKeysFor(agclassic, [], { cardType: "creature" })).toEqual(["c"]);
  });

  it("the frame_reviews gate stays per colour: agclassic/c publishes both of its masters", () => {
    const verified = new Set(["agclassic/c"]);
    expect(frameGateError("agclassic", ["colorless"], verified)).toBeNull();
    expect(frameGateError("agclassic", ["colorless"], new Set())).toMatch(/colorless/);
    // There is no separate "a" row to verify — it is not a colour.
    expect(frameGateError("agclassic", ["colorless"], new Set(["agclassic/a"]))).not.toBeNull();
  });
});

function preview(over: { cardType: CardType; supertype?: string | null; colorIdentity: ColorIdentity[]; template?: FrameTemplate; finish?: "regular" | "foil" | "etched" }) {
  return render(
    <CardPreview
      title="Probe"
      cardType={over.cardType}
      supertype={over.supertype ?? null}
      colorIdentity={over.colorIdentity}
      frameStyle={{ template: over.template ?? "agclassic", finish: over.finish ?? "regular" }}
    />,
  ).container;
}

describe("CardPreview — the artifact card on the preview, its foil and its etched sheen", () => {
  it("Jester's Mask (a colourless artifact) paints agclassic/a; Dawn Treader (a colourless creature) agclassic/c", () => {
    const mask = preview({ cardType: "artifact", colorIdentity: ["colorless"] });
    const maskFrame = mask.querySelector<HTMLElement>("[data-frame-key]");
    expect(maskFrame?.dataset.frameKey).toBe("a");
    expect(maskFrame?.style.backgroundImage).toContain("/frames/agclassic/a.webp");
    expect(mask.innerHTML).not.toContain("/frames/agclassic/c.webp");
    cleanup();
    const treader = preview({ cardType: "creature", supertype: "Legendary", colorIdentity: [] });
    const treaderFrame = treader.querySelector<HTMLElement>("[data-frame-key]");
    expect(treaderFrame?.dataset.frameKey).toBe("c");
    expect(treaderFrame?.style.backgroundImage).toContain("/frames/agclassic/c.webp");
    expect(treader.innerHTML).not.toContain("/frames/agclassic/a.webp");
  });

  it.each(["foil", "etched"] as const)("%s: the sheen masks with the master the card paints", (finish) => {
    const mask = preview({ cardType: "artifact", colorIdentity: ["colorless"], finish });
    const hrefs = [...mask.querySelectorAll("mask image")].map((i) => i.getAttribute("href") ?? "");
    expect(hrefs.some((h) => h.includes("/frames/agclassic/a.webp")), finish).toBe(true);
    expect(hrefs.some((h) => h.includes("/frames/agclassic/c.webp")), finish).toBe(false);
    cleanup();
    const treader = preview({ cardType: "creature", colorIdentity: [], finish });
    const treaderHrefs = [...treader.querySelectorAll("mask image")].map((i) => i.getAttribute("href") ?? "");
    expect(treaderHrefs.some((h) => h.includes("/frames/agclassic/c.webp")), finish).toBe(true);
    expect(treaderHrefs.some((h) => h.includes("/frames/agclassic/a.webp")), finish).toBe(false);
  });

  it("alphaland has one land frame per colour: a colourless artifact land keeps c", () => {
    const land = preview({ cardType: "land", supertype: "Artifact", colorIdentity: ["colorless"], template: "alphaland" });
    expect(land.querySelector<HTMLElement>("[data-frame-key]")?.dataset.frameKey).toBe("c");
  });
});

describe("FrameThumb — the creator's colour tile shows the master the card would paint", () => {
  const tile = (template: FrameTemplate, colorKey: string, type: { cardType?: string | null; supertype?: string | null } | null) =>
    render(<FrameThumb template={template} colorKey={colorKey} type={type} />).container.firstElementChild as HTMLElement;

  it("agclassic's colourless tile is the artifact card for an artifact, the grey card otherwise", () => {
    const artifact = tile("agclassic", "c", { cardType: "artifact" });
    expect(artifact.dataset.frameKey).toBe("a");
    expect(artifact.style.backgroundImage).toContain("/frames/agclassic/a.webp");
    const juggernaut = tile("agclassic", "c", { cardType: "creature", supertype: "Artifact" });
    expect(juggernaut.dataset.frameKey).toBe("a");
    const creature = tile("agclassic", "c", { cardType: "creature" });
    expect(creature.dataset.frameKey).toBe("c");
    expect(creature.style.backgroundImage).toContain("/frames/agclassic/c.webp");
    expect(tile("agclassic", "c", null).dataset.frameKey).toBe("c");
  });

  it("every other tile shows its colour: coloured artifacts, other templates", () => {
    expect(tile("agclassic", "b", { cardType: "artifact" }).dataset.frameKey).toBe("b");
    expect(tile("alphaland", "c", { cardType: "artifact" }).dataset.frameKey).toBe("c");
    expect(tile("retro", "c", { cardType: "artifact" }).dataset.frameKey).toBe("c");
    expect(frameMasterKeyForColor(getFrameProfile("m15artifact"), "c", { cardType: "artifact" })).toBe("c");
  });
});
