import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { frameRequestFromImport, signatureBlockedBy } from "@/lib/frames/frame-requests";
import { dfcImportOf } from "@/lib/scryfall/import-mapper";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import printingsData from "./fixtures/ixalan-land-back-printings.json";
import { withoutListStampKeys } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 5.8 — the Ixalan parchment land back (owner 2026-12-05). Every
// transform printing whose BACK is a land (86, fixtures/ixalan-land-back-
// printings.json, Scryfall 2026-12-05) through the import and the AI remix's
// landing:
//   • until the parchment back is verified in a back's colour, every
//     printing imports EXACTLY as it did on origin/main — the whole finalized
//     patch but its frame match, and the remix's landing
//     (fixtures/ixalan-land-back-main-landings.json, recorded on origin/main
//     87ded9070 by this file with IXALAN_LAND_BACK_CAPTURE set);
//   • once it is (with the transform front), exactly the 54 compass-family
//     printings (XLN / RIX and their twins) land their back on it, in the
//     colour of the mana the land makes — gold for "any colour", the grey land
//     for colourless; the rest (Lost Caverns of Ixalan's own parchment back,
//     which has no source; Havengul; the borderless ones; FIN #31) stay.
// ---------------------------------------------------------------------------

const printings = Object.fromEntries(
  Object.entries(printingsData as Record<string, unknown>)
    .filter(([key]) => key !== "_note")
    .map(([key, card]) => [key, scryfallCardSchema.parse(card) as ScryfallCard]),
);
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const BODY = "ixalanlandback";

/** Production's verified combos (supabase/seed.sql's frame_reviews block),
 *  less any tick of the new body. */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  for (const key of [...out]) if (key.startsWith(`${BODY}/`) || key.startsWith(`${BODY}:`)) out.delete(key);
  return out;
}
const PROD = productionKeys();
/** …and the parchment back ticked in every colour. */
const TICKED = new Set([...PROD, ...KEYS.map((k) => frameComboKey(BODY as never, k))]);

/** The finalized patch as the creator is handed it, without its frame match
 *  (which names the new rule), and where the remix lands. */
function landingOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card, { artPreviewUrl: null }) as never, verified) as Record<string, unknown>;
  const { frame_match: frameMatch, ...patch } = finalized;
  const remix = remixFrameFor(mapScryfallToFormPatch(card, { artPreviewUrl: null }) as never, verified);
  return {
    // (The List's stamp's keys, TODO 4.76, are list-stamp-landings-main.test.ts's;
    // so is a back's own nickname, TODO 6.3b — SLD #1502's "The Lost
    // Valley", which main never read — taken out here.)
    patch: withoutBackNickname(withoutListStampKeys(JSON.parse(JSON.stringify(patch)) as Record<string, unknown>)),
    match: frameMatch as {
      status: string;
      template: string;
      landOn?: string;
      signature: string;
      gaps?: string[];
      reason: string | null;
      unverified?: true;
      blockedBy?: string;
    },
    finalized,
    remix: withoutListStampKeys(JSON.parse(JSON.stringify(remix)) as unknown),
  };
}

/** A patch without its back's own nickname (TODO 6.3b): the key main never
 *  wrote (the back's rules are main's — SLD #1502's never name it). */
function withoutBackNickname(patch: Record<string, unknown>): Record<string, unknown> {
  const back = patch.back_face as Record<string, unknown> | null | undefined;
  if (!back || !("nickname" in back)) return patch;
  const { nickname: _nickname, ...rest } = back;
  void _nickname;
  return { ...patch, back_face: rest };
}

const capture = process.env.IXALAN_LAND_BACK_CAPTURE;

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every printing's landing", () => {
    const landings = Object.fromEntries(
      Object.entries(printings).map(([key, card]) => {
        const { patch, remix } = landingOf(card, PROD);
        return [key, { patch, remix }];
      }),
    );
    fs.writeFileSync(capture!, JSON.stringify({ base: "origin/main", landings }, null, 1) + "\n");
  });
});

/** The 54 compass-family printings, and the colour of the mana each back
 *  makes (the parchment's rims). */
const COMPASS: Record<string, string> = {
  "xln-22": "white", "pxln-22s": "white", "pxtc-22": "white", "plst-XLN-22": "white",
  "xln-74": "blue", "pxln-74s": "blue", "pxtc-74": "blue", "plst-XLN-74": "blue",
  "xln-90": "black", "pxln-90s": "black", "pxtc-90": "black", "v17-2": "black",
  "xln-173": "red", "pxln-173s": "red", "pxtc-173": "red",
  "xln-191": "green", "pxln-191s": "green", "pxtc-191": "green", "p22-10": "green",
  "xln-234": "colorless", "pxln-234s": "colorless", "pxtc-234": "colorless",
  "xln-249": "colorless", "pxln-249s": "colorless", "pxtc-249": "colorless", "plst-XLN-249": "colorless",
  "xln-250": "colorless", "pxln-250s": "colorless", "pxtc-250": "colorless", "plst-XLN-250": "colorless",
  "xln-235": "multicolor", "pxln-235s": "multicolor", "pxtc-235": "multicolor", "plst-XLN-235": "multicolor",
  "xln-243": "multicolor", "pxln-243s": "multicolor", "pxtc-243": "multicolor",
  "rix-158": "multicolor", "prix-158s": "multicolor", "plst-RIX-158": "multicolor",
  "rix-160": "multicolor", "prix-160s": "multicolor", "plst-RIX-160": "multicolor",
  "rix-165": "multicolor", "prix-165s": "multicolor",
  "rix-166": "multicolor", "prix-166s": "multicolor",
  "rix-173": "multicolor", "prix-173s": "multicolor",
  "rix-176": "multicolor", "prix-176s": "multicolor", "plst-RIX-176": "multicolor",
  "rix-179": "multicolor", "prix-179s": "multicolor",
};
/** Conqueror's Galleon's front is a Vehicle: no Vehicle transform front. */
const VEHICLE_FRONT = ["xln-234", "pxln-234s", "pxtc-234"];
const COLOUR_KEY: Record<string, string> = { white: "w", blue: "u", black: "b", red: "r", green: "g", colorless: "c", multicolor: "m" };

describe.skipIf(Boolean(capture))("the Ixalan parchment land back's imports (TODO 5.8)", () => {
  // (Read when the tests run, not when the recording collects them.)
  const mainOf = (): Record<string, { patch: unknown; remix: unknown }> =>
    (
      JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/unit/scryfall/fixtures/ixalan-land-back-main-landings.json"), "utf8")) as {
        landings: Record<string, { patch: unknown; remix: unknown }>;
      }
    ).landings;

  it("holds the 86 printings with a land back, 54 of them the compass family's", () => {
    expect(Object.keys(printings)).toHaveLength(86);
    for (const [key, card] of Object.entries(printings)) {
      expect(card.card_faces?.[1]?.type_line, key).toMatch(/\bLand\b/);
      expect((card.frame_effects ?? []).includes("compasslanddfc"), key).toBe(key in COMPASS);
    }
    expect(Object.keys(COMPASS)).toHaveLength(54);
  });

  it("the mapper puts every compass-family back on the parchment back, in the colour of its land's mana; every other back where it was", () => {
    for (const [key, card] of Object.entries(printings)) {
      const facts = dfcImportOf(card);
      const raw = mapScryfallToFormPatch(card, { artPreviewUrl: null }) as { back_face?: { frame_style?: { template?: string }; color_identity?: string[] } };
      if (key in COMPASS) {
        expect([facts?.kind, facts?.frontBody, facts?.backBody, facts?.family], key).toEqual(["transform", "m15dfcfront", BODY, "compass"]);
        expect(raw.back_face?.color_identity, key).toEqual([COMPASS[key]]);
      } else {
        expect(facts?.backBody, key).not.toBe(BODY);
        expect(raw.back_face?.frame_style?.template ?? null, key).not.toBe(BODY);
      }
    }
  });

  it("before the parchment back is ticked, every printing lands exactly as on origin/main — the import and the remix", () => {
    const main = mainOf();
    expect(Object.keys(main).sort()).toEqual(Object.keys(printings).sort());
    for (const [key, card] of Object.entries(printings)) {
      const { patch, remix } = landingOf(card, PROD);
      expect({ patch, remix }, key).toEqual(main[key]);
    }
  });

  it("before the parchment back is ticked, a compass printing's match names THAT body: not yet verified, 5.8", () => {
    for (const key of Object.keys(COMPASS)) {
      const { match, finalized } = landingOf(printings[key], PROD);
      expect([match.signature, match.status, match.unverified, match.blockedBy], key).toEqual([
        "transform/parchment/2015",
        "nearest",
        true,
        "5.8",
      ]);
      expect(match.gaps, key).toBeUndefined();
      expect(match.reason, key).toBe(`the back face's Ixalan parchment frame isn't verified in ${COMPASS[key]} yet`);
      const row = frameRequestFromImport(finalized as never, { artImported: true, source: "import", verifiedKeys: PROD });
      expect([row?.signature, row?.cause, signatureBlockedBy(row!.signature, row!.template)], key).toEqual([
        "transform/parchment/2015",
        "unverified",
        "5.8",
      ]);
    }
  });

  it("a tick moves exactly the printings whose back wears that colour", () => {
    const main = mainOf();
    for (const colour of KEYS) {
      const verified = new Set([...PROD, frameComboKey(BODY as never, colour)]);
      for (const [key, card] of Object.entries(printings)) {
        const { patch } = landingOf(card, verified);
        const moves = key in COMPASS && COLOUR_KEY[COMPASS[key]] === colour;
        const back = patch.back_face as { frame_style?: { template?: string } } | undefined;
        if (moves) expect(back?.frame_style?.template, `${key} on ${colour}`).toBe(BODY);
        else expect(patch, `${key} on ${colour}`).toEqual(main[key].patch);
      }
    }
  });

  it("once ticked: the 54 compass printings land both faces, the back on the parchment in its land's colour — the import and the remix", () => {
    for (const key of Object.keys(COMPASS)) {
      const { patch, match, remix } = landingOf(printings[key], TICKED);
      const back = patch.back_face as { frame_style?: { template?: string }; color_identity?: string[]; card_type?: string; rules_text?: string };
      expect([patch.kind, patch.frame_template, back.frame_style?.template, back.color_identity, patch.printed_dfc_icon], key).toEqual([
        "transform",
        "m15dfcfront",
        BODY,
        [COMPASS[key]],
        "compass",
      ]);
      expect(back.card_type, key).toBe("land");
      // "(Transforms from …)" is the back's Oracle text, kept as text.
      expect(back.rules_text, key).toMatch(/^\(Transforms from [^)]+\.\)\n/);
      expect((remix as { ok: boolean; template?: string }).template, key).toBe("m15dfcfront");
      expect(match.signature.startsWith("transform/parchment/2015"), key).toBe(true);
      expect(match.unverified, key).toBeUndefined();
      expect(match.gaps ?? [], key).not.toContain("parchment-land-back");
      if (VEHICLE_FRONT.includes(key)) {
        expect([match.status, match.gaps], key).toEqual(["nearest", ["vehicle"]]);
      } else {
        expect([match.status, match.gaps ?? []], key).toEqual(["exact", []]);
      }
    }
  });

  it("once ticked: every other printing lands exactly as on origin/main — Lost Caverns' parchment back keeps its gap", () => {
    const main = mainOf();
    for (const [key, card] of Object.entries(printings)) {
      if (key in COMPASS) continue;
      const { patch, remix, match } = landingOf(card, TICKED);
      expect({ patch, remix }, key).toEqual(main[key]);
      if (key.startsWith("lci-") && !(card.frame_effects ?? []).some((e) => e === "showcase" || e === "extendedart")) {
        expect(match.gaps ?? [], key).toContain("parchment-land-back");
      }
    }
  });
});
