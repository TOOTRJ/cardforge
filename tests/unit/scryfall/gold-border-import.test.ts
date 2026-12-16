import { describe, expect, it } from "vitest";
import { importedAnatomy, importedFormAnatomy, newCardFrameStyle } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_COLOR_KEYS } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { frameRequestAnswered, printedBorderOfRowSet, signatureBlockedBy } from "@/lib/frames/frame-requests";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_SIGNATURE_RULES, signatureDrawnOn } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printedBorderOf } from "@/lib/scryfall/import-mapper";
import { previewFromImportPatch } from "@/lib/scryfall/preview-from-patch";
import printings from "./fixtures/gold-border-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.69 — "imports follow the printing" for the gold border. The World
// Championship decks (WC97 → WC04, every printing `border_color: gold`) on
// the 1997 frame (WC97 → WC02) and the 2003 frame (WC03, WC04) are EXACT on
// their frame and import with the gold border on — nothing else about their
// landing changes (the same template as before, when the `border` gap held
// them `nearest`). Census 2026-12-06 over all 1,005 such printings: 892
// nearest → exact (457 retro, 229 retroland, 138 modern, 68 modernland),
// 33 Odyssey-block printings with the flashback tombstone stay nearest on
// their `marks` gap alone and import gold; every other fixture printing of
// the suite (5,493) lands as it did. What stays as it was: the decks' split
// cards (the split frame draws no border of its own), their ad, bio and
// blank cards (unsupported), the Pro Tour Collector Set (the 1993 frame —
// 4.30b's ask-first), and a silver or yellow border.
// The player's signature printed on the art is part of the picture.
// Fixtures: real Scryfall printings, trimmed by scripts/lib/reference-
// printings.mjs.
// ---------------------------------------------------------------------------

const P = printings as unknown as Record<string, ScryfallCard>;
const match = (card: ScryfallCard) => {
  const m = frameMatchFromScryfall(card);
  return [m.status, m.template, (m.gaps ?? []).join("+")];
};
const savedBorder = (card: ScryfallCard, template: string) => {
  const patch = mapScryfallToFormPatch(card);
  return newCardFrameStyle({ template: template as never, ...importedAnatomy(patch, template).style }, patch.card_type ?? "creature").border;
};

describe("gold-bordered printings on the frames that draw the border", () => {
  it.each([
    ["wc97-jk1", "retro"],
    ["wc98-bs118", "retro"],
    ["wc97-pm153", "retro"],
    ["wc01-jt121", "retro"],
    ["wc99-kb298", "retro"],
    ["wc97-js424", "retroland"],
    ["wc97-jk430", "retroland"],
  ])("%s (1997 frame): exact on `%s`, gold", (key, template) => {
    expect(P[key].border_color).toBe("gold");
    expect(P[key].frame).toBe("1997");
    expect(match(P[key])).toEqual(["exact", template, ""]);
    const patch = mapScryfallToFormPatch(P[key]);
    expect(patch.printed_border).toBe("gold");
    const style = importedAnatomy(patch, template).style;
    expect(style.border).toBe("gold");
    expect(importedFormAnatomy(style).border).toBe("gold");
    expect(savedBorder(P[key], template)).toBe("gold");
  });

  it.each([
    ["wc03-dh24", "modern"],
    ["wc04-jn86", "modern"],
    ["wc04-ap100", "modern"],
    ["wc03-dz139", "modern"],
    ["wc04-gn143", "modernland"],
  ])("%s (2003 frame): exact on `%s`, gold", (key, template) => {
    expect(P[key].border_color).toBe("gold");
    expect(P[key].frame).toBe("2003");
    expect(match(P[key])).toEqual(["exact", template, ""]);
    expect(savedBorder(P[key], template)).toBe("gold");
  });

  it.each([["wc02-bk11", "retro"], ["wc03-dh20", "modern"]])("%s — a flashback tombstone: still nearest on its own gap, and gold", (key, template) => {
    expect(match(P[key])).toEqual(["nearest", template, "marks"]);
    expect(savedBorder(P[key], template)).toBe("gold");
  });

  it("a reference printing is compared with its gold border drawn", () => {
    const patch = mapScryfallToFormPatch(P["wc04-jn86"]);
    expect(previewFromImportPatch(patch, "Eternal Witness", "modern").frameStyle?.border).toBe("gold");
  });
});

describe("the import chooser", () => {
  it("opens for none of the exact ones (main opened it, the same frame preselected) and keeps the frame first for the rest", () => {
    const keys = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
    const plan = (key: string) => importFramePlan(finalizeImportMatch(mapScryfallToFormPatch(P[key]), keys), keys);
    for (const key of ["wc97-jk1", "wc97-js424", "wc04-jn86", "wc04-gn143"]) expect(plan(key).mode, key).toBe("none");
    for (const [key, template] of [["wc02-bk11", "retro"], ["wc03-dh20", "modern"]] as const) {
      const p = plan(key);
      expect(p.mode, key).toBe("choose");
      if (p.mode === "choose") expect(p.preselected, key).toEqual({ template });
    }
  });
});

describe("what doesn't change", () => {
  it("the split cards: on the split frame as before, which draws no border of its own", () => {
    expect(match(P["wc02-bk128"])).toEqual(["nearest", "split", ""]);
    expect(savedBorder(P["wc02-bk128"], "split")).toBeUndefined();
  });

  it("the 1993 frame (the Pro Tour Collector Set): nearest on its border gap — 4.30c's, Fourth Edition's drawing — and the save drops the border", () => {
    const m = frameMatchFromScryfall(P["ptc-bl1sb"]);
    // (Owner 2026-12-10: the set is printed on Fourth Edition's drawing; its
    // gold comes with that drawing's masters, TODO 4.30c — 4.69's 1993 part
    // is closed unbuilt. #902's follow-up.)
    expect(m).toMatchObject({ status: "nearest", template: "agclassic", blockedBy: "4.30c" });
    expect(m.gaps).toContain("border");
    expect(mapScryfallToFormPatch(P["ptc-bl1sb"]).printed_border).toBe("gold");
    expect(savedBorder(P["ptc-bl1sb"], "agclassic")).toBeUndefined();
  });

  it("the decks' ad and blank cards stay unsupported", () => {
    for (const key of ["wc97-0", "wc97-00"]) expect(frameMatchFromScryfall(P[key]).status, key).toBe("unsupported");
  });

  it("a yellow border names no border and stays a gap (silver is drawn since TODO 4.78)", () => {
    expect(printedBorderOf({ border_color: "silver" })).toEqual({ printed_border: "silver" });
    expect(printedBorderOf({ border_color: "yellow" })).toEqual({});
    expect(printedBorderOf({ border_color: "black" })).toEqual({});
    expect(printedBorderOf({ border_color: "Gold " })).toEqual({ printed_border: "gold" });
    expect(printedBorderOf({ border_color: "white" })).toEqual({ printed_border: "white" });
  });
});

describe("a \"+border\" request row from a World Championship deck", () => {
  it("is answered on the 1997 and 2003 frames, read off its set", () => {
    for (const set of ["wc97", "wc98", "wc99", "wc00", "wc01", "wc02", "wc03", "WC04"]) expect(printedBorderOfRowSet(set), set).toBe("gold");
    expect(signatureDrawnOn("era/1997+border", "retro", "gold")).toBe(true);
    expect(signatureDrawnOn("era/2003+border", "modernland", "gold")).toBe(true);
    // …never on the 1993 frame, and never without the set.
    expect(signatureDrawnOn("era/1993+border", "agclassic", "gold")).toBe(false);
    expect(signatureDrawnOn("era/1997+border", "retro")).toBe(false);
  });
});

describe("a PTC gold row on the admin request page names 4.30c (the #916 check, finding 4)", () => {
  it("`era/1993+border` waits on 4.30c on the 1993 pair, where the white border's own item (4.30) is done", () => {
    for (const template of ["agclassic", "alphaland", null]) expect(signatureBlockedBy("era/1993+border", template), String(template)).toBe("4.30c");
    // …the other eras' border gaps keep the white border's item.
    expect(signatureBlockedBy("era/1997+border", "retro")).toBe("4.30");
    expect(signatureBlockedBy("era/2003+border", "modern")).toBe("4.30");
    // The row stays open (the pair draws no gold) — and an Unlimited row on
    // the same key still reads answered (a per-frame item, never a string
    // override, which would keep the gap undrawn there).
    expect(frameRequestAnswered({ signature: "era/1993+border", template: "agclassic", setCode: "ptc" }, new Set())).toBe(false);
    expect(frameRequestAnswered({ signature: "era/1993+border", template: "agclassic", setCode: "2ed" }, new Set())).toBe(true);
  });
});

describe("gapItemFor where a match says what it is once verified (the #916 check, finding 5)", () => {
  // No rule today names a frame once verified for a gold 1993 printing: a
  // synthetic one, first in the registry for this test only, that names
  // `m15ub` once verified (no gold there) with `m15` standing in (no gold
  // there either) — both answers name the border gap's item for the
  // printing: 4.30c for the 1993 frame's gold, as the match's own does.
  it("the once-verified answer and the named stand-in's both name 4.30c for the PTC gold", () => {
    const rules = FRAME_SIGNATURE_RULES as unknown as Record<string, unknown>[];
    rules.unshift({
      key: "test/gold-1993-later",
      exactLabel: "Test gold 1993 frame",
      match: { frames: ["1993", "2015"], borders: ["gold"] },
      outcome: {
        status: "nearest",
        template: { family: "alpha" },
        reason: "test",
        blockedBy: "test",
        onceVerified: "m15ub",
        exactOnceVerified: true,
        onceVerifiedFallback: "m15",
      },
      gapsOnceVerified: ["border"],
    });
    try {
      const m = frameMatchFromScryfall(P["ptc-bl1sb"]);
      expect(m.signature).toBe("test/gold-1993-later");
      expect(m.onceVerifiedMatch).toMatchObject({ status: "nearest", blockedBy: "4.30c", gaps: ["border"] });
      expect(m.onceVerifiedFallback).toMatchObject({ template: "m15", match: { status: "nearest", blockedBy: "4.30c", gaps: ["border"] } });
      // …and a gold printing of another frame (a synthetic 2015-frame one)
      // keeps gold's own item, 4.69, in both.
      const later = frameMatchFromScryfall({ ...P["wc98-bs118"], frame: "2015" } as ScryfallCard);
      expect(later.signature).toBe("test/gold-1993-later");
      expect(later.onceVerifiedMatch?.blockedBy).toBe("4.69");
      expect(later.onceVerifiedFallback?.match.blockedBy).toBe("4.69");
    } finally {
      rules.shift();
    }
    expect(FRAME_SIGNATURE_RULES[0]!.key).not.toBe("test/gold-1993-later");
  });
});
