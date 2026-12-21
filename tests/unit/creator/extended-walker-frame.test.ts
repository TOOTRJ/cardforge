import { describe, expect, it } from "vitest";
import printingsData from "../cards/fixtures/reference-printings.json";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import referencesData from "@/lib/cards/frame-references.json";
import { LIST_STAMP_M15_TEMPLATES } from "@/lib/cards/list-stamp";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { EXTENDEDARTPW_HOLO_STAMP, M15PW_COLLECTOR, M15PW_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import {
  CARD_KIND_VALUES,
  firstAvailableFrame,
  followWalkerRows,
  framesForKind,
  isPickOnlyFrame,
  isRowDress,
  templateRefusesKind,
  walkerRowsFrameFor,
} from "@/lib/creator/card-kinds";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitsImport } from "@/lib/creator/import-frame-choice";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_SET, FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type ColorIdentity } from "@/types/card";
import { CC_TEMPLATES, EXTENDED_PW_SEAM_ROWS, sealExtendedPwSeams } from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 4.5b b2 — the extended-art planeswalker (`extendedartpw`): Card
// Conjurer's 'Extended Art' planeswalker pack (the Ultimate Masters box
// toppers, PUMA #U2 Karn Liberated and #U10 Liliana of the Veil) on m15pw's
// slots, the art open to the side edges, the borderless walkers' neutral
// stripes and a white type line. A stored template of its own the
// Planeswalker kind alone wears — an M15 treatment beside extended art, a
// Variations pick (never a new card's frame), an import's landing once
// verified (tests/unit/scryfall/extended-walker-imports.test.ts).
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const byId = (id: string) => scryfallCardSchema.parse(printings[id]);

describe("the profile", () => {
  const xpw = getFrameProfile("extendedartpw");
  const pw = getFrameProfile("m15pw");
  const bpw = getFrameProfile("m15borderlesspw");

  it("is m15pw's slots with the pack's art window, a white type line, the dark bars' set-symbol keyline and the borderless walkers' stripes", () => {
    const { label, artSlot, type, rules, loyaltyRows, loyalty, overlays, setSymbolKeyline, twoColorMasters, ...rest } = xpw;
    const {
      label: _l,
      artSlot: _a,
      type: pwType,
      rules: _r,
      loyaltyRows: _rows,
      loyalty: _loyalty,
      overlays: _o,
      setSymbolKeyline: pwKeyline,
      twoColorMasters: pwPairs,
      pairPlates: pwPairPlates,
      underFrameArt: pwUnder,
      ...restPw
    } = pw;
    void _l;
    void _a;
    void _r;
    void _rows;
    void _loyalty;
    void _o;
    expect(rest).toEqual(restPw);
    expect(label).toBe("Extended Art Planeswalker");
    // Card Conjurer's artBounds: rows 76–1924, edge to edge.
    expect(artSlot).toEqual({ topPct: 3.62, leftPct: 0, widthPct: 100, heightPct: 88 });
    expect(type).toEqual({ ...pwType, colorHex: "#ffffff" });
    expect(pwKeyline).toBeUndefined();
    expect(setSymbolKeyline).toBeDefined();
    // The rows, the plain box's ground and the shield: the borderless
    // walker's anatomy over this frame's own shield pieces.
    expect(rules).toEqual({ ...bpw.rules });
    expect(loyaltyRows).toEqual(bpw.loyaltyRows);
    expect(loyalty).toEqual({ ...bpw.loyalty, plateAssetPathTemplate: "/frames/extendedartpw/loyalty/{color}.png" });
    // No crown (the pack has none), no pair dress (no two-colour print), its
    // own notch, m15pw's collector slot.
    expect(pwPairs).toEqual(["split", "hybrid"]);
    expect(pwPairPlates).toBe(true);
    expect(twoColorMasters).toBeUndefined();
    expect(xpw.pairPlates).toBeUndefined();
    // The colourless key is the pack's OPAQUE colourless frame: no art under
    // the frame (m15pw's see-through `c`).
    expect(pwUnder?.colors).toEqual(["c"]);
    expect(xpw.underFrameArt).toBeUndefined();
    expect(overlays).toEqual([EXTENDEDARTPW_HOLO_STAMP]);
    expect(EXTENDEDARTPW_HOLO_STAMP).toEqual({ ...M15PW_HOLO_STAMP, assetPathTemplate: "/frames/extendedartpwholostamp/{key}.png", keys: ["w", "u", "b", "r", "g", "m", "c"] });
    expect(xpw.collector).toBe(M15PW_COLLECTOR);
  });

  it("draws the notch, the collector line and The List's stamp — no crown, no two-colour, no tall twin", () => {
    const anatomy = frameAnatomyOf("extendedartpw");
    expect(anatomy).toMatchObject({ crown: false, twoColor: [], collector: true, stamp: true, listStamp: true, rulesAlign: false });
    expect(PLATE_INK["/frames/extendedartpw/loyalty/{color}.png"]).toBeDefined();
    expect(M15_FAMILY_TEMPLATES).toContain("extendedartpw");
    expect(LIST_STAMP_M15_TEMPLATES).toContain("extendedartpw");
    expect(COLLECTOR_TEMPLATES).toContain("extendedartpw");
    expect(EDGE_CONTRACTS.extendedartpw).toBeDefined();
    expect(EDGE_CONTRACTS.extendedartpw).not.toBe(EDGE_CONTRACTS.m15pw);
    // No tall box: four rows or more stay on it, their rows set shorter.
    expect(isRowDress("planeswalker", "extendedartpw")).toBe(false);
    expect(walkerRowsFrameFor("planeswalker", "extendedartpw", 5)).toBe("extendedartpw");
    expect(followWalkerRows({ kind: "planeswalker", template: "extendedartpw", rows: 5 })).toBeNull();
  });
});

describe("a Planeswalker Variations pick", () => {
  it("is an extended-art treatment the Planeswalker kind alone wears, offered beside the walker skins", () => {
    expect(FRAME_TEMPLATE_SET.extendedartpw).toBe("extended");
    for (const variants of Object.values(TEMPLATE_SKIN_VARIANTS)) expect(variants ?? []).not.toContain("extendedartpw");
    expect(CARD_KIND_VALUES.filter((kind) => !templateRefusesKind("extendedartpw", kind))).toEqual(["planeswalker"]);
    const offered = framesForKind("planeswalker", EVERY);
    expect(offered.find((f) => f.template === "extendedartpw")).toMatchObject({ group: "skin" });
    for (const kind of CARD_KIND_VALUES.filter((k) => k !== "planeswalker")) {
      expect(framesForKind(kind, EVERY).map((f) => f.template), kind).not.toContain("extendedartpw");
    }
  });

  it("is never a new walker's first frame: m15pw stays the kind's standard", () => {
    expect(firstAvailableFrame("planeswalker", EVERY)?.template).toBe("m15pw");
    const without = new Set([...EVERY].filter((k) => !k.startsWith("m15pw/")));
    expect(firstAvailableFrame("planeswalker", without)?.template).not.toBe("extendedartpw");
  });

  it("the server's gate takes a planeswalker and refuses anything else", () => {
    expect(frameKindGateError("extendedartpw", { cardType: "planeswalker", subtypes: ["Karn"], title: "Karn Liberated" })).toBeNull();
    expect(frameKindGateError("extendedartpw", { cardType: "creature", subtypes: [], title: "x" })).toMatch(/doesn't dress Creature cards/);
  });

  it("the import chooser offers it to a planeswalker", () => {
    const patch = { card_type: "planeswalker" as const, supertype: "Legendary", subtypes_text: "Karn", title: "x", rules_text: "", color_identity: ["colorless" as const] };
    expect(frameFitsImport("extendedartpw", { kind: "planeswalker", verifiedKeys: EVERY, patch })).toBe(true);
  });
});

describe("AI and random frames (resolveGeneratedFrame)", () => {
  it("asks the AI for extended art's wide composition", () => {
    expect(frameArtBrief("extendedartpw")).toBe(frameArtBrief("extendedart"));
    expect(frameArtBrief("extendedartpw")).not.toBe(frameArtBrief("m15pw"));
  });

  it("is in a random walker's pool, as the borderless walker is — and taken when asked for by name", () => {
    // Not a pick-only frame (PICK_ONLY_FRAMES is the one-set showcases and
    // reprint looks): the walker skins the kind offers all draw at random.
    expect(isPickOnlyFrame("extendedartpw")).toBe(false);
    expect(isPickOnlyFrame("m15borderlesspw")).toBe(false);
    const face = { cardType: "planeswalker", subtypes: ["Liliana"], title: "Liliana of the Veil", loyalty: "3" };
    const colorIdentity: ColorIdentity[] = ["black"];
    const pool = new Set<string | null>();
    for (let i = 0; i < 60; i += 1) {
      pool.add(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity, verifiedKeys: EVERY, face, random: () => i / 60 }));
    }
    // (…and the ghostfire walker, TODO 4.5b b3: another walker skin, also
    // drawn at random once ticked.)
    expect([...pool].sort()).toEqual(["extendedartpw", "m15borderlesspw", "m15pw", "tarkirghostfirepw"]);
    expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "extendedartpw", colorIdentity, verifiedKeys: EVERY, face })).toBe("extendedartpw");
    // Unverified in the colour: never drawn, and a request for it falls back.
    const unticked = new Set([...EVERY].filter((k) => k !== frameComboKey("extendedartpw", "b")));
    for (let i = 0; i < 60; i += 1) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity, verifiedKeys: unticked, face, random: () => i / 60 })).not.toBe("extendedartpw");
    }
    expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "extendedartpw", colorIdentity, verifiedKeys: unticked, face })).not.toBe("extendedartpw");
  });
});

describe("references", () => {
  it("references the two box toppers — Liliana (b) and Karn (c) — and leaves the five colours no print has documented as null", () => {
    const entry = (referencesData as unknown as Record<string, { colors: Record<string, { scryfallId: string }[] | null> }>).extendedartpw;
    expect(entry).toBeDefined();
    const filled = Object.entries(entry!.colors).filter(([, refs]) => (refs?.length ?? 0) > 0);
    expect(filled.map(([k, refs]) => [k, refs!.map((r) => r.scryfallId)])).toEqual([
      ["b", ["1e945c79-6c1e-404a-8993-655851566928"]],
      ["c", ["247689bc-b97c-4a2a-8854-1cde24a185b0"]],
    ]);
    for (const [colour, refs] of filled) {
      for (const ref of refs!) {
        expect(validateReferenceForCombo(byId(ref.scryfallId), "extendedartpw", colour).errors, `${colour} ${ref.scryfallId}`).toEqual([]);
      }
    }
  });
});

describe("the importer's recipe", () => {
  type Layer = { src: string; mask?: string };
  const defs = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; shield?: unknown; masterPass?: unknown; pack?: string }>;
  const def = defs.extendedartpw!;

  it("is the pack's master per colour whole — the colourless key its `l` (Karn Liberated is no artifact) — with m15pw's shield cut", () => {
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[key], key).toEqual([{ src: `img/frames/planeswalker/boxTopper/${key}.png` }]);
    expect(def.colors.c).toEqual([{ src: "img/frames/planeswalker/boxTopper/l.png" }]);
    expect(Object.keys(def.colors).filter((k) => k.length > 1)).toEqual([]);
    expect(def.shield).toEqual(defs.m15pw!.shield);
    expect(typeof def.masterPass).toBe("function");
  });

  it("seals the pack's seams outside the art slot's rows and leaves them alone inside", () => {
    const width = 4;
    const height = 2100;
    const buf = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        buf[i] = 10;
        buf[i + 1] = 20;
        buf[i + 2] = 30;
        // A seam pixel (α 209) on column 1, a see-through one (α 0) on 3.
        buf[i + 3] = x === 1 ? 209 : x === 3 ? 0 : 255;
      }
    }
    const log = sealExtendedPwSeams(buf, width, height);
    expect(EXTENDED_PW_SEAM_ROWS).toEqual({ from: 76, to: 1925 });
    const at = (x: number, y: number) => [...buf.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
    for (const y of [0, 75, 1925, 2099]) {
      expect(at(1, y), `row ${y}`).toEqual([10, 20, 30, 255]);
      // (…its colour kept; a pixel the pack leaves fully clear too — outside
      // the slot's rows nothing shows the art.)
      expect(at(3, y)[3], `row ${y}`).toBe(255);
    }
    for (const y of [76, 1000, 1924]) {
      expect(at(1, y), `row ${y}`).toEqual([10, 20, 30, 209]);
      expect(at(3, y)[3], `row ${y}`).toBe(0);
    }
    expect(log).toMatch(/seam px outside rows 76–1924 made opaque/);
  });
});
