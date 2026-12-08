import { describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import {
  FRAME_ANATOMY_KEYS,
  NEW_CARD_ANATOMY,
  anatomyDefaults,
  anatomyOn,
  applyFrameAnatomyPatch,
  frameAnatomyOf,
  importedAnatomy,
  importedFormAnatomy,
  newCardFrameStyle,
  normalizeAnatomy,
  storedAnatomyOf,
} from "@/lib/cards/anatomy";
import { backPreviewData, frontPreviewData } from "@/lib/cards/faces";
import { LIST_STAMP_LEFT_OUT, LIST_STAMP_M15_TEMPLATES, LIST_STAMP_TAB_TEMPLATES } from "@/lib/cards/list-stamp";
import { frameAnatomyPatchFor } from "@/lib/creator/revise";
import type { FormValues } from "@/lib/creator/form-types";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.76 — The List's stamp as an anatomy switch (FrameStyle.listStamp):
// an ADDITION, opt-in per card, stored as `true` or not at all, OFF on a new
// card (never a default), dropped by every save on a frame that declares no
// stamp, kept by a remix, set by an import of a `plst` printing, flipped by
// an edit's patch — and the FRONT face's alone.
// ---------------------------------------------------------------------------

const declaring = [...LIST_STAMP_M15_TEMPLATES, ...Object.keys(LIST_STAMP_TAB_TEMPLATES)];

describe("the anatomy key", () => {
  it("is the last of FRAME_ANATOMY_KEYS", () => {
    expect(FRAME_ANATOMY_KEYS.at(-1)).toBe("listStamp");
  });

  it("a template draws it exactly where its profile declares it — and names it nowhere else", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const anatomy = frameAnatomyOf(template);
      if (declaring.includes(template)) expect(anatomy.listStamp, template).toBe(true);
      else expect("listStamp" in anatomy, template).toBe(false);
    }
    expect(Object.keys(LIST_STAMP_LEFT_OUT)).toContain("m15borderless");
  });

  it("is on only for exactly `true`", () => {
    expect(anatomyOn({ listStamp: true }, "listStamp")).toBe(true);
    expect(anatomyOn({ listStamp: false }, "listStamp")).toBe(false);
    expect(anatomyOn({}, "listStamp")).toBe(false);
  });
});

describe("a new card", () => {
  it("starts OFF: no default stamps it, on any template", () => {
    expect("listStamp" in NEW_CARD_ANATOMY).toBe(false);
    for (const template of FRAME_TEMPLATE_VALUES) {
      expect("listStamp" in anatomyDefaults(template), template).toBe(false);
      expect("listStamp" in newCardFrameStyle({ template }, "creature"), template).toBe(false);
    }
  });

  it("keeps `true` where the frame declares the stamp, and drops it (and any `false`) everywhere else", () => {
    expect(newCardFrameStyle({ template: "m15", listStamp: true }, "creature").listStamp).toBe(true);
    expect(newCardFrameStyle({ template: "modern", listStamp: true }, "creature").listStamp).toBe(true);
    expect(newCardFrameStyle({ template: "emblem", listStamp: true }, "emblem").listStamp).toBe(true);
    for (const template of ["m15borderless", "split", "room", "battle", "agclassic", "enchantingtales"] as const) {
      expect("listStamp" in newCardFrameStyle({ template, listStamp: true }, "creature"), template).toBe(false);
    }
    expect("listStamp" in newCardFrameStyle({ template: "m15", listStamp: false }, "creature")).toBe(false);
    // …and an unchanged style comes back as the same object.
    const style = { template: "m15" as const, crown: true, listStamp: true };
    expect(normalizeAnatomy(style, "m15", "creature")).toBe(style);
  });

  it("the schema takes on / off and nothing else", () => {
    expect(frameStyleSchema.safeParse({ template: "m15", listStamp: true }).success).toBe(true);
    expect(frameStyleSchema.safeParse({ template: "m15", listStamp: false }).success).toBe(true);
    expect(frameStyleSchema.safeParse({ template: "m15", listStamp: "true" }).success).toBe(false);
    expect(frameAnatomyPatchSchema.safeParse({ listStamp: false }).success).toBe(true);
    expect(frameAnatomyPatchSchema.safeParse({ listStamp: "on" }).success).toBe(false);
  });
});

describe("a stored card", () => {
  it("keeps its key through a remix (storedAnatomyOf) — `true` only", () => {
    expect(storedAnatomyOf({ template: "m15", listStamp: true }).listStamp).toBe(true);
    expect("listStamp" in storedAnatomyOf({ template: "m15", listStamp: false })).toBe(false);
    expect("listStamp" in storedAnatomyOf({ template: "m15" })).toBe(false);
  });

  it("an edit's patch: `true` sets it, `false` takes it off, and a frame without the stamp never stores it", () => {
    const on = applyFrameAnatomyPatch({ frameStyle: { template: "m15", crown: true }, colorIdentity: ["red"], cardType: "creature" }, { listStamp: true });
    expect(on).toEqual({ ok: true, frameStyle: { template: "m15", crown: true, listStamp: true }, colorIdentity: null });
    const off = applyFrameAnatomyPatch({ frameStyle: { template: "retro", listStamp: true }, colorIdentity: ["red"], cardType: "creature" }, { listStamp: false });
    expect(off).toEqual({ ok: true, frameStyle: { template: "retro" }, colorIdentity: null });
    const nowhere = applyFrameAnatomyPatch({ frameStyle: { template: "m15borderless" }, colorIdentity: ["red"], cardType: "creature" }, { listStamp: true });
    expect(nowhere).toEqual({ ok: true, frameStyle: { template: "m15borderless" }, colorIdentity: null });
  });

  it("the editor sends a change only: on for a card without it, off (`false`) for one with it, nothing otherwise", () => {
    const values = (listStamp?: boolean) => ({ frame_style: { template: "m15", ...(listStamp !== undefined ? { listStamp } : {}) }, color_identity: ["red"] }) as unknown as Pick<FormValues, "frame_style" | "color_identity">;
    const stored = (listStamp?: true) => ({ frame_style: { template: "m15", ...(listStamp ? { listStamp } : {}) }, color_identity: ["red"] as const });
    expect(frameAnatomyPatchFor(stored(), values())).toBeUndefined();
    expect(frameAnatomyPatchFor(stored(), values(true))).toEqual({ listStamp: true });
    expect(frameAnatomyPatchFor(stored(true), values(true))).toBeUndefined();
    expect(frameAnatomyPatchFor(stored(true), values())).toEqual({ listStamp: false });
    expect(frameAnatomyPatchFor(stored(true), values(false))).toEqual({ listStamp: false });
  });
});

describe("an import", () => {
  it("a `plst` printing names it; every other printing names nothing", () => {
    expect(importedAnatomy({ printed_list_stamp: true }, "m15").style).toEqual({ listStamp: true });
    expect(importedAnatomy({}, "m15").style).toEqual({});
    expect(importedFormAnatomy({ listStamp: true }).listStamp).toBe(true);
    expect("listStamp" in importedFormAnatomy({})).toBe(false);
    // The save keeps it where the landed frame draws it.
    expect(newCardFrameStyle({ template: "retro", ...importedAnatomy({ printed_list_stamp: true }, "retro").style }, "creature").listStamp).toBe(true);
    expect("listStamp" in newCardFrameStyle({ template: "split", ...importedAnatomy({ printed_list_stamp: true }, "split").style }, "instant")).toBe(false);
  });
});

describe("the faces", () => {
  const base = {
    title: "Front",
    cost: "{1}{G}",
    cardType: "creature",
    supertype: null,
    subtypes: [],
    rarity: "rare",
    colorIdentity: ["green"],
    rulesText: null,
    flavorText: null,
    power: "2",
    toughness: "2",
    loyalty: null,
    defense: null,
    artistCredit: null,
    artUrl: null,
    artPosition: {},
    setIconUrl: null,
    setIconCode: null,
    faceContent: null,
    watermark: null,
  };
  const back = { title: "Back", card_type: "creature", color_identity: ["green"], power: "4", toughness: "4" };

  it("the front keeps it; a legacy back and a back with a body never draw it", () => {
    const legacy = { ...base, frameStyle: { template: "m15", listStamp: true }, backFace: back } as unknown as CardPreviewData;
    expect(frontPreviewData(legacy).frameStyle?.listStamp).toBe(true);
    expect("listStamp" in (backPreviewData(legacy)!.frameStyle ?? {})).toBe(false);
    const bodied = {
      ...base,
      frameStyle: { template: "m15dfcfront", listStamp: true, dfcIcon: "sun" },
      backFace: { ...back, frame_style: { template: "m15dfcback" } },
    } as unknown as CardPreviewData;
    expect(frontPreviewData(bodied).frameStyle?.listStamp).toBe(true);
    const backFace = backPreviewData(bodied)!;
    expect(backFace.frameStyle?.template).toBe("m15dfcback");
    expect("listStamp" in (backFace.frameStyle ?? {})).toBe(false);
  });

  it("a card without the key: the back's style is exactly what it was", () => {
    const legacy = { ...base, frameStyle: { template: "m15" }, backFace: back } as unknown as CardPreviewData;
    expect(backPreviewData(legacy)!.frameStyle).toBe(legacy.frameStyle);
  });
});
