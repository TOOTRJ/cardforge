import { describe, expect, it } from "vitest";

import { fieldsForSlot, writeSlotField } from "@/components/admin/frame-profile-editor";
import {
  isStatSlotPath,
  listSlotPaths,
  mergeProfile,
  parseFrameProfileOverride,
  resolveFrameProfile,
  slotRect,
  type FrameProfileOverride,
} from "@/lib/cards/profile-override";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

describe("mergeProfile", () => {
  const base = getFrameProfile("m15");

  it("returns the base object unchanged for empty/absent overrides", () => {
    expect(mergeProfile(base)).toBe(base);
    expect(mergeProfile(base, null)).toBe(base);
    expect(mergeProfile(base, {})).toBe(base);
  });

  it("merges nested rect partials without clobbering siblings", () => {
    const merged = mergeProfile(base, { title: { rect: { topPct: 9.9 } } });
    expect(merged.title.rect.topPct).toBe(9.9);
    expect(merged.title.rect.leftPct).toBe(base.title.rect.leftPct);
    expect(merged.title.sizePct).toBe(base.title.sizePct);
    expect(merged.type).toEqual(base.type);
    // base is untouched
    expect(base.title.rect.topPct).not.toBe(9.9);
  });

  it("lets scalar overrides win", () => {
    const merged = mergeProfile(base, { costSizePct: 0.06 });
    expect(merged.costSizePct).toBe(0.06);
  });
});

describe("resolveFrameProfile", () => {
  it("applies only the requested template's override", () => {
    const overrides = {
      m15: { title: { rect: { topPct: 1.1 } } },
      saga: { title: { rect: { topPct: 2.2 } } },
    };
    expect(resolveFrameProfile("m15", overrides).title.rect.topPct).toBe(1.1);
    expect(resolveFrameProfile("saga", overrides).title.rect.topPct).toBe(2.2);
    expect(resolveFrameProfile("retro", overrides).title.rect.topPct).toBe(
      getFrameProfile("retro").title.rect.topPct,
    );
  });

  it("never lets an unknown template pick up another override via fallback", () => {
    const overrides = { m15: { title: { rect: { topPct: 1.1 } } } };
    // Unknown template falls back to the M15 base profile but must NOT
    // apply the m15 override (it wasn't asked for).
    expect(
      resolveFrameProfile("not-a-template", overrides).title.rect.topPct,
    ).toBe(getFrameProfile("m15").title.rect.topPct);
  });
});

describe("parseFrameProfileOverride", () => {
  it("accepts valid geometry-only overrides", () => {
    expect(
      parseFrameProfileOverride({
        title: { rect: { topPct: 5 }, sizePct: 0.05 },
        costSizePct: 0.048,
        pt: { valueDyEm: -0.1 },
      }),
    ).not.toBeNull();
  });

  it("rejects unknown keys, colors, and out-of-range values", () => {
    expect(parseFrameProfileOverride({ title: { colorHex: "#fff" } })).toBeNull();
    expect(parseFrameProfileOverride({ nonsense: true })).toBeNull();
    expect(parseFrameProfileOverride({ title: { sizePct: 5 } })).toBeNull();
    expect(
      parseFrameProfileOverride({ title: { rect: { topPct: 500 } } }),
    ).toBeNull();
    expect(parseFrameProfileOverride("garbage")).toBeNull();
    expect(parseFrameProfileOverride({})).toBeNull();
  });
});

describe("listSlotPaths / slotRect", () => {
  it("covers the m15 standard slots", () => {
    const paths = listSlotPaths(getFrameProfile("m15"));
    expect(paths).toEqual(
      expect.arrayContaining(["artSlot", "title", "type", "rules", "footer", "pt"]),
    );
    expect(paths).not.toContain("chapters");
  });

  it("exposes saga chapters and aftermath second faces", () => {
    expect(listSlotPaths(getFrameProfile("saga"))).toContain("chapters");
    const aftermath = listSlotPaths(getFrameProfile("aftermath"));
    expect(aftermath).toEqual(
      expect.arrayContaining(["secondFace.title", "secondFace.rules"]),
    );
  });

  it("with a kind, lists the walker shield, defense and chapter rail for their own kind only (TODO 4.5.0)", () => {
    const walker = getFrameProfile("m15pw");
    expect(listSlotPaths(walker, "planeswalker")).toEqual(listSlotPaths(walker));
    expect(listSlotPaths(walker, "planeswalker")).toContain("loyalty");
    expect(listSlotPaths(walker, "creature")).toEqual(listSlotPaths(walker).filter((p) => p !== "loyalty"));
    const battle = getFrameProfile("battle");
    expect(listSlotPaths(battle, "battle")).toContain("defense");
    expect(listSlotPaths(battle, "creature")).not.toContain("defense");
    const saga = getFrameProfile("saga");
    expect(listSlotPaths(saga, "saga")).toContain("chapters");
    expect(listSlotPaths(saga, "enchantment")).not.toContain("chapters");
    // The P/T and the second faces are not a kind's own: any kind keeps them.
    expect(listSlotPaths(getFrameProfile("m15"), "artifact")).toContain("pt");
    expect(listSlotPaths(getFrameProfile("flip"), "flip")).toEqual(listSlotPaths(getFrameProfile("flip")));
    expect(listSlotPaths(getFrameProfile("flip"), "creature")).toEqual(listSlotPaths(getFrameProfile("flip")));
  });

  it("resolves rects for bare-rect and slotted paths on every template", () => {
    for (const template of ["m15", "saga", "aftermath", "battle", "m15pw"]) {
      const profile = getFrameProfile(template);
      for (const path of listSlotPaths(profile)) {
        const rect = slotRect(profile, path);
        expect(rect, `${template}/${path}`).not.toBeNull();
        expect(typeof rect?.topPct).toBe("number");
      }
    }
  });
});

describe("stat slots, by path (isStatSlotPath)", () => {
  it("names exactly the paths the override schema reads as stat slots", () => {
    const stat = ["pt", "loyalty", "defense", "secondFace.pt"] as const;
    for (const path of stat) expect(isStatSlotPath(path), path).toBe(true);
    for (const path of ["artSlot", "costRect", "symbolRect", "title", "type", "rules", "footer", "chapters", "adventure.title", "secondFace.title", "secondFace.rules", "secondFace.artSlot"] as const) {
      expect(isStatSlotPath(path), path).toBe(false);
    }
    // The schema agrees: a stat path takes the value's offsets and refuses a
    // text slot's fields; a text path the other way round.
    const nested = (path: string, value: unknown) => path.split(".").reduceRight<unknown>((acc, key) => ({ [key]: acc }), value);
    for (const path of stat) {
      expect(parseFrameProfileOverride(nested(path, { valueDyEm: 0.1, sizePct: 0.03 })), path).not.toBeNull();
      expect(parseFrameProfileOverride(nested(path, { lineHeight: 1.1 })), path).toBeNull();
      expect(parseFrameProfileOverride(nested(path, { letterSpacingEm: 0.02 })), path).toBeNull();
    }
    for (const path of ["title", "rules", "secondFace.title"]) {
      expect(parseFrameProfileOverride(nested(path, { lineHeight: 1.1 })), path).not.toBeNull();
      expect(parseFrameProfileOverride(nested(path, { valueDyEm: 0.1 })), path).toBeNull();
    }
  });

  it("covers the stat slots that carry no plate, badge or value offset — the battle's defense in its painted shield (TODO 4.21b)", () => {
    // The layout editor used to tell a stat slot by those three keys. The
    // battle's defense has none of them since its shield is the master's
    // (it lost `badgeColorHex`), nor has a P/T printed on the art: by its
    // keys each would be offered a text slot's line height and tracking,
    // which the strict stat schema refuses on save.
    const byKeys = (slot: object) => "valueDyEm" in slot || "plateAssetPathTemplate" in slot || "badgeColorHex" in slot;
    const defense = getFrameProfile("battle").defense!;
    expect(byKeys(defense)).toBe(false);
    expect(Object.keys(defense).sort()).toEqual(["colorHex", "inkSpanPct", "paintedRect", "rect", "sizePct", "weight"]);
    expect(listSlotPaths(getFrameProfile("battle"))).toContain("defense");
    expect(isStatSlotPath("defense")).toBe(true);
    const missed: string[] = [];
    for (const template of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(template);
      for (const path of listSlotPaths(profile)) {
        if (!isStatSlotPath(path)) continue;
        const slot = path === "secondFace.pt" ? profile.secondFace!.pt! : profile[path as "pt" | "loyalty" | "defense"]!;
        expect(typeof slot.sizePct, `${template}/${path}`).toBe("number");
        if (!byKeys(slot)) missed.push(`${template}/${path}`);
      }
    }
    expect(missed).toContain("battle/defense");
    expect(missed).toContain("retro/pt");
    // Five in all: the battle's defense and four P/T slots with no plate
    // (the Alpha frames, retro and retroland; the retired Alpha token's was
    // the eleventh, TODO 4.54, the Lord of the Rings scroll's and ring's —
    // their plates since TODO 4.11 — the tenth and the ninth, the Avatar
    // elemental's and Bloomburrow woodland's — MSE's plates since layout v69
    // — the eighth and the seventh, and the Bloomburrow anime's — MSE's
    // outline since v70 — the sixth). The source-material frame's P/T (TODO
    // 4.36) is a sixth again: stroked digits on the art, no plate. The 1997
    // frame's reprint look (TODO 4.10e) brings two more, RETRO's. The clan
    // showcase's (TODO 4.36 part B) is the ninth: white digits on its black
    // body, no plate.
    expect(missed).toContain("sourcematerial/pt");
    expect(missed).toContain("retroreprint/pt");
    expect(missed).toContain("retrolandreprint/pt");
    expect(missed).toContain("tdmclan/pt");
    expect(missed).toHaveLength(9);
    expect(missed).not.toContain("bloomanime/pt");
    expect(missed).not.toContain("lotrscroll/pt");
    expect(missed).not.toContain("lotr/pt");
    expect(missed).not.toContain("avatar/pt");
    expect(missed).not.toContain("bloomburrow/pt");
    // The editor reads the path: each of them is offered the stat fields.
    for (const id of missed) {
      const [template, path] = id.split("/") as [string, "pt" | "defense"];
      expect(fieldsForSlot(getFrameProfile(template), path).map((f) => f.field), id).toEqual([
        "topPct",
        "leftPct",
        "widthPct",
        "heightPct",
        "sizePct",
        "valueDxEm",
        "valueDyEm",
      ]);
    }
  });

  it("offers, on every template and slot, only fields the override schema accepts — a draft of any of them saves", () => {
    // The editor's Save parses the whole draft through the strict schema: one
    // field the schema doesn't know under a slot and nothing is saved. Every
    // field the editor offers is written the way the editor writes it
    // (writeSlotField) and parsed — one at a time, and all of a slot's at once.
    const sample = (field: string, kind: string) => (kind === "rect" ? 12.5 : field === "sizePct" ? 0.03 : field === "lineHeight" ? 1.1 : 0.02);
    let checked = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(template);
      for (const path of listSlotPaths(profile)) {
        const fields = fieldsForSlot(profile, path);
        expect(fields.length, `${template}/${path}`).toBeGreaterThanOrEqual(4);
        let all = {} as FrameProfileOverride;
        for (const field of fields) {
          const one = writeSlotField({} as FrameProfileOverride, path, field, sample(field.field, field.kind));
          expect(parseFrameProfileOverride(one), `${template}/${path}.${field.field}`).not.toBeNull();
          all = writeSlotField(all, path, field, sample(field.field, field.kind));
          checked += 1;
        }
        expect(parseFrameProfileOverride(all), `${template}/${path}`).toEqual(all);
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // A stat slot is never offered a text slot's fields, nor the saga's
    // chapter rail (its schema reads a rect and a size) — both were, by the
    // keys their slots carry, and a draft that touched one could not be saved.
    const names = (template: string, path: Parameters<typeof fieldsForSlot>[1]) => fieldsForSlot(getFrameProfile(template), path).map((f) => f.field);
    for (const [template, path] of [["battle", "defense"], ["retro", "pt"], ["m15", "pt"], ["m15pw", "loyalty"], ["flip", "secondFace.pt"]] as const) {
      expect(names(template, path), `${template}/${path}`).not.toContain("lineHeight");
      expect(names(template, path), `${template}/${path}`).not.toContain("letterSpacingEm");
      expect(names(template, path), `${template}/${path}`).toContain("valueDyEm");
    }
    expect(names("saga", "chapters")).toEqual(["topPct", "leftPct", "widthPct", "heightPct", "sizePct"]);
    expect(names("m15", "title")).toEqual(["topPct", "leftPct", "widthPct", "heightPct", "sizePct", "lineHeight", "letterSpacingEm"]);
    expect(names("m15", "artSlot")).toEqual(["topPct", "leftPct", "widthPct", "heightPct"]);
  });
});

describe("costRect (independent pip box)", () => {
  it("is offered for cost-bearing frames and synthesizes a default region", () => {
    // Retro has no explicit costRect (modern and m15pw gained one when the
    // production overrides were folded into code, migration 0114).
    const retro = getFrameProfile("retro");
    expect(retro.costRect).toBeUndefined();
    expect(listSlotPaths(retro)).toContain("costRect");
    const rect = slotRect(retro, "costRect");
    // Right half of the title band until an explicit costRect exists.
    expect(rect?.topPct).toBe(retro.title.rect.topPct);
    expect(rect ? rect.leftPct + rect.widthPct : 0).toBeCloseTo(
      retro.title.rect.leftPct + retro.title.rect.widthPct,
      1,
    );
  });

  it("returns the explicit box once a frame carries one", () => {
    const modern = getFrameProfile("modern");
    expect(slotRect(modern, "costRect")).toEqual(modern.costRect);
  });

  it("is not offered on hideCost frames and accepts overrides", () => {
    expect(listSlotPaths(getFrameProfile("m15land"))).not.toContain("costRect");
    expect(
      parseFrameProfileOverride({
        costRect: { topPct: 5, leftPct: 60, widthPct: 30, heightPct: 5 },
      }),
    ).not.toBeNull();
    const merged = mergeProfile(getFrameProfile("modern"), {
      costRect: { topPct: 5, leftPct: 60, widthPct: 30, heightPct: 5 },
    });
    expect(merged.costRect?.leftPct).toBe(60);
  });
});

describe("symbolRect (independent set-symbol box)", () => {
  it("is offered on every frame and synthesizes a default at the type band's right end", () => {
    const retro = getFrameProfile("retro");
    expect(retro.symbolRect).toBeUndefined();
    expect(listSlotPaths(retro)).toContain("symbolRect");
    const rect = slotRect(retro, "symbolRect");
    expect(rect?.topPct).toBe(retro.type.rect.topPct);
    expect(rect ? rect.leftPct + rect.widthPct : 0).toBeCloseTo(
      retro.type.rect.leftPct + retro.type.rect.widthPct,
      1,
    );
    // A frame with an explicit box reports that box.
    const modern = getFrameProfile("modern");
    expect(slotRect(modern, "symbolRect")).toEqual(modern.symbolRect);
  });

  it("accepts overrides and merges", () => {
    expect(
      parseFrameProfileOverride({
        symbolRect: { topPct: 57, leftPct: 80, widthPct: 8, heightPct: 4 },
      }),
    ).not.toBeNull();
    const merged = mergeProfile(getFrameProfile("m15"), {
      symbolRect: { topPct: 57, leftPct: 80, widthPct: 8, heightPct: 4 },
    });
    expect(merged.symbolRect?.leftPct).toBe(80);
  });
});
