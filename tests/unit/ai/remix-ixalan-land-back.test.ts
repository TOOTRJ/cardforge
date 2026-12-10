import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { newCardFrameStyle } from "@/lib/cards/anatomy";
import { dfcFrontColorError, dfcFrontTypeError, resolveDfcBackFace, type DfcBackFacePayload } from "@/lib/cards/dfc-gate";
import { frameGateError } from "@/lib/cards/frame-availability";
import { cardFieldsFace, frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "../scryfall/list-line-main";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { withoutListStampKeys } from "../scryfall/list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 5.8 — the AI remix of an Ixalan / Rivals PRINTING (the deck remix's
// step, Bulk Customize and the estimate all read scryfallRemixMechanics):
// the mapper names the parchment land back in the land's colour whether or
// not it is ticked, and the remix once copied that raw back into its
// payload — so with production's ticks every one of the 54 compass
// printings was refused by the save's gate AFTER both pictures were paid
// for (the independent check of #865). The remix's back is the import's
// LANDING: the parchment where it is published in the land's colour, else
// origin/main's plain land back, colourless.
//
// Every compass printing, two faces (a two-credit plan), under four states
// of the frame list — none, production's (supabase/seed.sql's
// frame_reviews, less any parchment tick), production's with the
// parchment's `c`, and every parchment key — through the save's own gates
// as createCardAction runs them; where the parchment isn't published in the
// land's colour the remix is origin/main's, field for field
// (fixtures/ixalan-land-back-remix-main.json, recorded on origin/main
// ef208e2f7 by this file with IXALAN_REMIX_CAPTURE set).
// ---------------------------------------------------------------------------

const printings = Object.fromEntries(
  Object.entries(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/unit/scryfall/fixtures/ixalan-land-back-printings.json"), "utf8")) as Record<
      string,
      unknown
    >,
  )
    .filter(([key]) => key !== "_note")
    .map(([key, card]) => [key, scryfallCardSchema.parse(card) as ScryfallCard])
    .filter(([, card]) => ((card as ScryfallCard).frame_effects ?? []).includes("compasslanddfc")),
) as Record<string, ScryfallCard>;

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const BODY = "ixalanlandback";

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
const STATES: Record<string, ReadonlySet<string>> = {
  none: new Set(),
  prod: PROD,
  "prod+c": new Set([...PROD, frameComboKey(BODY as never, "c")]),
  all: new Set([...PROD, ...KEYS.map((k) => frameComboKey(BODY as never, k))]),
};

type Recorded = { error: string } | { frame_template: string; anatomy: unknown; color_identity: unknown; back_face: unknown };

/** The deck step's call (generation-jobs.ts): Oracle's rules, a two-credit
 *  plan. */
function remixOf(card: ScryfallCard, keys: ReadonlySet<string>) {
  return scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, keys, { singleFace: false });
}

function recordOf(card: ScryfallCard, keys: ReadonlySet<string>): Recorded {
  const resolved = remixOf(card, keys);
  if (!resolved.ok) return { error: resolved.error };
  const m = resolved.mechanics;
  // (The List's stamp's keys, TODO 4.76, are list-stamp-landings-main.test.ts's.)
  return withoutListStampKeys(
    JSON.parse(JSON.stringify({ frame_template: m.frame_template, anatomy: m.anatomy, color_identity: m.color_identity, back_face: m.back_face ?? null })),
  ) as Recorded;
}

const capture = process.env.IXALAN_REMIX_CAPTURE;

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every compass printing's remix under each state", () => {
    const remixes: Record<string, Recorded> = {};
    for (const [key, card] of Object.entries(printings)) {
      for (const [state, keys] of Object.entries(STATES)) remixes[`${key}|${state}`] = recordOf(card, keys);
    }
    fs.writeFileSync(capture!, JSON.stringify({ base: "origin/main", remixes }, null, 1) + "\n");
  });
});

describe.skipIf(Boolean(capture))("the AI remix of a compass printing saves (TODO 5.8)", () => {
  const mainOf = () =>
    (
      JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/unit/ai/fixtures/ixalan-land-back-remix-main.json"), "utf8")) as {
        remixes: Record<string, Recorded>;
      }
    ).remixes;

  it("holds the 54 compass printings", () => {
    expect(Object.keys(printings)).toHaveLength(54);
  });

  it.each(Object.keys(STATES))("%s: every remix the save's gates pass — origin/main's where the parchment isn't published in the land's colour, else the parchment in that colour", async (state) => {
    // (Imported here: the recording runs on origin/main, which has no such module.)
    const { landManaColorIdentity } = await import("@/lib/cards/land-mana-colour");
    const keys = STATES[state]!;
    const main = mainOf();
    let parchment = 0;
    for (const [key, card] of Object.entries(printings)) {
      const resolved = remixOf(card, keys);
      const recorded = main[`${key}|${state}`];
      expect(recorded, key).toBeDefined();
      if (!resolved.ok) {
        expect({ error: resolved.error }, key).toEqual(recorded);
        continue;
      }
      const m = resolved.mechanics;
      const back = m.back_face as (DfcBackFacePayload & { rules_text?: string }) | undefined;
      // The save's own gates, as createCardAction runs them.
      const style = newCardFrameStyle({ template: m.frame_template, ...(m.anatomy as object) } as never, m.card_type as string) as {
        template?: string;
        dfcIcon?: string;
      };
      const colours = m.color_identity as never;
      expect(frameGateError(style.template as string, colours, keys), key).toBeNull();
      expect(frameKindGateError(style.template as string, cardFieldsFace(m as never)), key).toBeNull();
      expect(dfcFrontTypeError(style.template as string, m.card_type as string), key).toBeNull();
      expect(dfcFrontColorError(style.template as string, { cardType: m.card_type as string, supertype: (m.supertype as string) ?? null }, colours, keys), key).toBeNull();
      const gate = resolveDfcBackFace({
        frontTemplate: style.template as string,
        back: back ?? null,
        family: style.dfcIcon,
        frontColorIdentity: colours,
        verifiedKeys: keys,
      });
      expect(gate.ok ? "saves" : gate.message, key).toBe("saves");
      const landColour = landManaColorIdentity(card.card_faces?.[1]?.oracle_text);
      const published = keys.has(frameComboKey(BODY as never, pickFrameColorKey(landColour)));
      if (back && published) {
        parchment += 1;
        expect([back.frame_style?.template, back.color_identity], key).toEqual([BODY, landColour]);
        // The rest of the remix is origin/main's.
        const { back_face: mainBack, ...mainRest } = recorded as { back_face: Record<string, unknown> };
        expect({ ...recordOf(card, keys), back_face: undefined }, key).toEqual({ ...mainRest, back_face: undefined });
        const { frame_style: _a, color_identity: _b, ...content } = back as Record<string, unknown>;
        const { frame_style: _c, color_identity: _d, ...mainContent } = mainBack;
        void _a;
        void _b;
        void _c;
        void _d;
        // (The List's stamp's keys, TODO 4.76, are list-stamp-landings-main.test.ts's.)
        expect(withoutListStampKeys(JSON.parse(JSON.stringify(content))), key).toEqual(mainContent);
      } else {
        expect(recordOf(card, keys), key).toEqual(recorded);
      }
    }
    // (The states that tick the parchment move exactly its colours' lands.)
    expect(parchment).toBe(state === "all" ? 54 : state === "prod+c" ? 11 : 0);
  });
});
