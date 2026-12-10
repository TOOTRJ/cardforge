import { describe, expect, it } from "vitest";
import {
  firstColourToWalk,
  isFramePreviewSave,
  parsePreviewFramesParam,
  parseWalkthroughSeed,
  resolveFramePreviewMode,
  walkthroughHref,
  walkthroughKind,
  walkthroughKindFor,
  withPreviewFramesParam,
  withoutPreviewParams,
} from "@/lib/creator/frame-preview";
import { templateSupportsKind } from "@/lib/creator/card-kinds";
import { dfcBodyOf, isDfcBackBody } from "@/lib/cards/dfc";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Admin frame preview (TODO 2.1/2.2): the URL contract, the admin-only union
// with the verified set, which saves are previews, and the walk-through's
// kind + link. Pure rules; the pages and the form lean on them.
// ---------------------------------------------------------------------------

const ALL = FRAME_TEMPLATE_VALUES.length * FRAME_COLOR_KEYS.length;

describe("parsePreviewFramesParam", () => {
  it("'all' names every template in every colour", () => {
    const parsed = parsePreviewFramesParam("all");
    expect(parsed?.param).toBe("all");
    expect(parsed?.keys).toHaveLength(ALL);
    expect(new Set(parsed?.keys).size).toBe(ALL);
    // 'all' anywhere in a list wins.
    expect(parsePreviewFramesParam("battle,ALL")?.param).toBe("all");
  });

  it("a template means all seven colours; template/colour means one", () => {
    const parsed = parsePreviewFramesParam("battle, saga/w");
    expect(parsed?.param).toBe("battle,saga/w");
    expect(parsed?.keys.sort()).toEqual(
      [...FRAME_COLOR_KEYS.map((k) => frameComboKey("battle", k)), "saga/w"].sort(),
    );
  });

  it("drops unknown templates, colours and malformed tokens; nothing valid → null", () => {
    expect(parsePreviewFramesParam("nope,saga/x,saga/w/extra")).toBeNull();
    expect(parsePreviewFramesParam("nope,m15/u")?.keys).toEqual(["m15/u"]);
    expect(parsePreviewFramesParam("")).toBeNull();
    expect(parsePreviewFramesParam(undefined)).toBeNull();
    expect(parsePreviewFramesParam(null)).toBeNull();
  });

  it("reads Next's array form for a repeated parameter and dedupes", () => {
    const parsed = parsePreviewFramesParam(["saga/w", "saga/w", "battle/u"]);
    expect(parsed?.keys.sort()).toEqual(["battle/u", "saga/w"]);
    expect(parsed?.param).toBe("saga/w,battle/u");
  });
});

describe("resolveFramePreviewMode — admins only, decided by the caller's profile", () => {
  const verified = ["m15/w", "saga/w"];

  it("is null for a non-admin whatever the URL says", () => {
    expect(resolveFramePreviewMode({ isAdmin: false, param: "all", verifiedKeys: verified })).toBeNull();
  });

  it("is null for an admin without a valid parameter", () => {
    expect(resolveFramePreviewMode({ isAdmin: true, param: undefined, verifiedKeys: verified })).toBeNull();
    expect(resolveFramePreviewMode({ isAdmin: true, param: "nope", verifiedKeys: verified })).toBeNull();
  });

  it("unions the previewed combos with the verified set and keeps the verified set apart", () => {
    const mode = resolveFramePreviewMode({ isAdmin: true, param: "saga", verifiedKeys: verified });
    expect(mode?.publishedKeys).toEqual(verified);
    expect(mode?.unverifiedKeys).toHaveLength(FRAME_COLOR_KEYS.length - 1);
    expect(mode?.unverifiedKeys).not.toContain("saga/w");
    expect(new Set(mode?.pickableKeys)).toEqual(
      new Set([...verified, ...FRAME_COLOR_KEYS.map((k) => `saga/${k}`)]),
    );
  });
});

describe("isFramePreviewSave", () => {
  const mode = { publishedKeys: ["m15/w"] };

  it("never outside preview mode", () => {
    expect(
      isFramePreviewSave({ mode: null, walkthrough: true, template: "battle", colorIdentity: ["white"] }),
    ).toBe(false);
  });

  it("a verified combo saves normally; an unverified one is a preview", () => {
    expect(
      isFramePreviewSave({ mode, walkthrough: false, template: "m15", colorIdentity: ["white"] }),
    ).toBe(false);
    expect(
      isFramePreviewSave({ mode, walkthrough: false, template: "m15", colorIdentity: ["blue"] }),
    ).toBe(true);
    // Identities map like the gate: two colours → multicolor.
    expect(
      isFramePreviewSave({ mode, walkthrough: false, template: "m15", colorIdentity: ["white", "blue"] }),
    ).toBe(true);
  });

  it("every save during a walk-through is a preview (a test card)", () => {
    expect(
      isFramePreviewSave({ mode, walkthrough: true, template: "m15", colorIdentity: ["white"] }),
    ).toBe(true);
  });
});

describe("walkthroughKindFor", () => {
  it.each([
    ["m15", "creature"],
    ["m15artifact", "artifact"],
    ["m15land", "land"],
    ["m15snowland", "land"],
    ["m15pw", "planeswalker"],
    ["m15token", "token"],
    ["battle", "battle"],
    ["saga", "saga"],
    ["adventure", "adventure"],
    ["split", "split"],
    ["aftermath", "aftermath"],
    ["flip", "flip"],
    ["retroland", "land"],
    ["nyx", "enchantment"],
    ["expeditionland", "land"],
    ["fullartland", "land"],
  ] as const)("%s → %s", (template, kind) => {
    expect(walkthroughKindFor(template)).toBe(kind);
  });

  it("every template's walk starts on a kind that can wear it — a double-faced BACK body's on the kind whose cards it dresses the back of (TODO 5.1a)", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const kind = walkthroughKindFor(template);
      if (isDfcBackBody(template)) {
        // The kind whose cards the back body dresses the back of: the
        // Transform kind for the transform backs, the Modal kind for the
        // modal backs (5.1b).
        expect(kind, template).toBe(template.includes("mdfc") ? "mdfc" : "transform");
        expect(templateSupportsKind(template, kind), template).toBe(false);
        continue;
      }
      // The walker FRONTS walk as their layout's kind — the transform
      // planeswalker front (TODO 5.13b) as a Transform card, the modal walker
      // front (5.13c) as a Modal one — and no kind's gallery lists either
      // until the editor's walker faces (5.13d).
      if (dfcBodyOf(template)?.walker) {
        expect(kind, template).toBe(dfcBodyOf(template)!.layout === "transform" ? "transform" : "mdfc");
        expect(templateSupportsKind(template, kind), template).toBe(false);
        continue;
      }
      expect(templateSupportsKind(template, kind), template).toBe(true);
    }
    expect(walkthroughKindFor("m15dfcfront")).toBe("transform");
    expect(walkthroughKindFor("m15dfclandfront")).toBe("transform");
    expect(walkthroughKindFor("m15mdfcfront")).toBe("mdfc");
    expect(walkthroughKindFor("m15mdfclandfront")).toBe("mdfc");
    expect(walkthroughKindFor("m15mdfcback")).toBe("mdfc");
  });

  it("walkthroughKind keeps a URL kind the template can wear, else the template's own", () => {
    expect(walkthroughKind("m15", "instant")).toBe("instant");
    expect(walkthroughKind("m15pw", "creature")).toBe("planeswalker");
    expect(walkthroughKind("saga", "garbage")).toBe("saga");
    expect(walkthroughKind("battle", undefined)).toBe("battle");
  });
});

describe("walk-through links", () => {
  it("walkthroughHref is the spec's /create?previewFrames=all&kind=…&template=…&color=…&seed=reference", () => {
    const href = walkthroughHref({ template: "adventure", colorKey: "g" });
    const url = new URL(href, "https://pipglyph.test");
    expect(url.pathname).toBe("/create");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      previewFrames: "all",
      kind: "adventure",
      template: "adventure",
      color: "g",
      seed: "reference",
    });
    expect(walkthroughHref({ template: "m15", colorKey: "w", seed: "none" })).not.toContain("seed=");
  });

  it("walkthroughHref carries `face=back` only for a walk on the back face (TODO 5.0b)", () => {
    const back = new URL(walkthroughHref({ template: "m15", colorKey: "w", face: "back" }), "https://pipglyph.test");
    expect(Object.fromEntries(back.searchParams)).toEqual({
      previewFrames: "all",
      kind: "creature",
      template: "m15",
      color: "w",
      seed: "reference",
      face: "back",
    });
    for (const face of ["front", null, undefined] as const) {
      expect(walkthroughHref({ template: "m15", colorKey: "w", face })).not.toContain("face=");
    }
  });

  it("walkthroughHref carries the registry alternate on screen (`ref`), so the walk seeds from the same printing", () => {
    const id = "a8a23e3f-57c8-4cbb-bb6c-d5fdf49a2d9c";
    const href = new URL(walkthroughHref({ template: "extendedart", colorKey: "w", ref: id, face: "back" }), "https://pipglyph.test");
    expect(Object.fromEntries(href.searchParams)).toEqual({
      previewFrames: "all",
      kind: "creature",
      template: "extendedart",
      color: "w",
      seed: "reference",
      ref: id,
      face: "back",
    });
    // A checklist row names none: the link is what it always was.
    for (const ref of [null, undefined, ""] as const) {
      expect(walkthroughHref({ template: "extendedart", colorKey: "w", ref })).toBe(
        "/create?previewFrames=all&kind=creature&template=extendedart&color=w&seed=reference",
      );
    }
  });

  it("parseWalkthroughSeed only knows reference and sample", () => {
    expect(parseWalkthroughSeed("reference")).toBe("reference");
    expect(parseWalkthroughSeed("sample")).toBe("sample");
    expect(parseWalkthroughSeed("other")).toBe("none");
    expect(parseWalkthroughSeed(undefined)).toBe("none");
  });

  it("firstColourToWalk: unverified first, then needing re-verification, else white", () => {
    expect(
      firstColourToWalk([
        { colorKey: "w", verified: true },
        { colorKey: "u", verified: false },
      ]),
    ).toBe("u");
    expect(
      firstColourToWalk([
        { colorKey: "w", verified: true },
        { colorKey: "b", verified: true, stale: true },
      ]),
    ).toBe("b");
    expect(firstColourToWalk([{ colorKey: "u", verified: true }])).toBe("w");
  });

  it("the create → edit hop keeps the mode; Exit preview drops only the preview params", () => {
    expect(withPreviewFramesParam("/card/x/edit?step=publish", "all")).toBe(
      "/card/x/edit?step=publish&previewFrames=all",
    );
    expect(withPreviewFramesParam("/card/x/edit?step=publish", null)).toBe(
      "/card/x/edit?step=publish",
    );
    expect(
      withoutPreviewParams("/create", {
        previewFrames: "all",
        template: "saga",
        color: "w",
        kind: "saga",
        seed: "reference",
        ref: "abc",
        face: "back",
        tag: "challenge-tag",
      }),
    ).toBe("/create?tag=challenge-tag");
    expect(withoutPreviewParams("/create", { previewFrames: "all" })).toBe("/create");
  });
});
