import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/textless-printings.json";
import signaturePrintings from "./fixtures/signature-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { FrameMatchStatus } from "@/lib/scryfall/frame-signatures";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { importSubstitutionMessage } from "@/lib/creator/import-frame-choice";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The textless printings' import rules (TODO 4.42 / 4.42a / 4.37, owner
// 2026-11-30). Every fixture is a real printing captured once from Scryfall
// (2026-11-30) and trimmed to the fields the registry, the importer and the
// reference check read (tests/unit/scryfall/fixtures/textless-printings.json
// — a file of its own: every printing of signature-printings.json is a case
// of the frame picker's recording of main,
// tests/unit/creator/frame-picker-groups.test.ts); tests never call Scryfall.
// ---------------------------------------------------------------------------

type PrintingKey = keyof typeof printingsData;
const printing = (key: PrintingKey) => scryfallCardSchema.parse(printingsData[key]);

// The textless printings, 2026-11-30 (TODO 4.42 / 4.42a / 4.37): every
// black-bordered 2015-frame textless printing that wears the promos' design
// is exact on the textless frames once they are verified in its colour, the
// M15 standard standing in until then; the other designs (headliners, the
// full-art land design, one-offs, borderless) stay nearest, and the
// borderless textless basics land where the borderless basics do.
describe("the textless printings (TODO 4.42 / 4.42a / 4.37)", () => {
  const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))));
  const NONE = new Set<string>();
  const imported = (key: PrintingKey, verified: ReadonlySet<string>) =>
    finalizeImportMatch(mapScryfallToFormPatch(printing(key)), verified);

  // [fixture, signature, blockedBy, the import before the textless frames
  // are verified (status, frame), after (status, frame)]
  type TextlessRow = [PrintingKey, string, string | undefined, [FrameMatchStatus, FrameTemplate], [FrameMatchStatus, FrameTemplate]];
  const rows: TextlessRow[] = [
    // The promos' design: the M15 standard, then exact on the textless frame.
    ["pf19-1", "textless/2015", "4.42", ["nearest", "m15"], ["exact", "m15textless"]],
    ["pf20-1", "textless/2015", "4.42", ["nearest", "m15"], ["exact", "m15textless"]],
    ["sch-3", "textless/2015", "4.42", ["nearest", "m15"], ["exact", "m15textless"]],
    // c = the artifacts' silver rim; m = gold, three colours and more.
    ["pf26-1", "textless/2015", "4.42", ["nearest", "m15artifact"], ["exact", "m15textless"]],
    // A TWO-colour promo prints its pair's split pinline, which the gold
    // textless master doesn't draw (only its crown is split): nearest, the
    // two-colour gap (4.6f) — though the stand-in, the M15 standard, draws
    // the pairs (the rule's `undrawnGaps`).
    ["pf26-15", "textless/2015+two-colour", "4.42", ["nearest", "m15"], ["nearest", "m15textless"]],
    // (Urza's Saga SCH #29, the design's one land: its own test below.)
    // A colourless card that isn't an artifact prints a grey rim: nearest on
    // the textless frame once verified, its gap named.
    ["sch-32", "textless/2015+grey-rim", "4.42", ["nearest", "m15"], ["nearest", "m15textless"]],
    ["slp-52", "textless/2015+grey-rim", "4.42", ["nearest", "m15"], ["nearest", "m15textless"]],
    // The other textless lands print the full-art basic design's bars.
    ["pf23-3", "textless/2015/land", "4.42", ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
    ["pw25-17", "textless/2015/land", "4.42", ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
    ["sld-744", "textless/2015/land", "4.42", ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
    // One-offs: the pixel window, a serialized headliner.
    ["sld-758", "textless/2015/one-off", undefined, ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
    ["fra-402", "textless/2015/headliner", "4.27c", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    // Borderless, with a type bar: the import on the textless frame,
    // waiting on 4.37's borderless textless frame — once it is verified the
    // match names it (its own design then, 4.11) and the import still lands
    // here (tests/unit/creator/borderless-textless-frame.test.ts). The land,
    // its own design from the start, 4.11.
    ["msh-385", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["trk-1701", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["tla-361", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["sld-806", "borderless/textless", "4.11", ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
    // The borderless textless basics: the borderless full-art basic, the
    // import on the land frame (1.18). EOE's design is a candidate frame.
    ["eoe-262", "borderless/basic/textless/eoe", "4.37", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["sld-2418", "borderless/basic/textless/eoe", "4.37", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["sld-2754", "borderless/basic/textless/eoe", "4.37", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["one-365", "borderless/basic/textless", "4.11", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["sld-1950", "borderless/basic/textless", "4.11", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["unf-235", "borderless/basic/textless", "4.11", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["unf-491", "borderless/basic/textless", "4.11", ["nearest", "m15land"], ["nearest", "m15land"]],
    ["ust-212", "borderless/basic/textless", "4.11", ["nearest", "m15land"], ["nearest", "m15land"]],
  ];

  it.each(rows)("%s → %s (%s): before verification %j, after %j", (key, signature, blockedBy, before, after) => {
    const match = frameMatchFromScryfall(printing(key));
    expect({ signature: match.signature, blockedBy: match.blockedBy }).toEqual({ signature, blockedBy });
    for (const [verified, [status, template]] of [[NONE, before], [ALL, after]] as const) {
      const patch = imported(key, verified);
      expect({ status: patch.frame_match?.status, frame: patch.frame_template }, `${key} ${verified === ALL ? "verified" : "unverified"}`).toEqual({
        status,
        frame: template,
      });
    }
  });

  it("the promos' design says what is missing before verification, and nothing after", () => {
    const waiting = imported("pf19-1", NONE).frame_match!;
    expect(waiting).toMatchObject({ status: "nearest", template: "m15", reason: "not yet verified in red", unverified: true });
    const done = imported("pf19-1", ALL).frame_match!;
    expect(done).toMatchObject({ status: "exact", template: "m15textless", reason: null });
    expect(done.unverified).toBeUndefined();
    // …verified in ANOTHER colour only: still the stand-in.
    const otherColour = new Set([...ALL].filter((k) => k !== frameComboKey("m15textless", "r")));
    expect(imported("pf19-1", otherColour)).toMatchObject({ frame_template: "m15", frame_match: { status: "nearest", unverified: true } });
    // The grey rim is a gap the frame doesn't draw: its reason after the swap.
    expect(imported("sch-32", ALL).frame_match).toMatchObject({
      status: "nearest",
      template: "m15textless",
      blockedBy: "4.42",
      reason: "this printing's colourless rim is grey, and PipGlyph's colourless textless frame is the artifacts' silver",
      gaps: ["grey-rim"],
    });
  });

  it("a two-colour promo names the two-colour gap once the textless frame is verified (the frame wears gold)", () => {
    expect(imported("pf26-15", ALL).frame_match).toMatchObject({
      status: "nearest",
      template: "m15textless",
      blockedBy: "4.6f",
      reason: "two-colour cards print a split frame, and PipGlyph uses its gold one",
      gaps: ["two-colour"],
    });
    // Three colours and more print the gold rim: exact.
    expect(frameMatchFromScryfall(printing("sch-3")).signature).toBe("textless/2015");
  });

  it("…and before that, on the M15 standard (which draws the R | G split), says only that the textless frame isn't verified", () => {
    for (const verified of [NONE, new Set([...ALL].filter((k) => k !== frameComboKey("m15textless", "m")))]) {
      const patch = imported("pf26-15", verified);
      expect(patch.frame_template).toBe("m15");
      expect(patch.printed_two_color).toBe(true);
      expect(patch.frame_match).toMatchObject({ status: "nearest", template: "m15", reason: "PipGlyph's textless promo frame isn't verified yet", blockedBy: "4.42" });
      expect(importSubstitutionMessage(patch.frame_match, "m15", () => true, "m")).toBe("PipGlyph's textless promo frame isn't verified yet — using M15 (2015) Standard.");
    }
  });

  describe("Urza's Saga SCH #29, the design's one land (an Enchantment Land — Urza's Saga)", () => {
    const TEXTLESS_LAND_C = frameComboKey("m15textlessland", "c");
    const WITHOUT = new Set([...ALL].filter((k) => k !== TEXTLESS_LAND_C));
    const typeOf = (patch: ReturnType<typeof imported>) => ({
      kind: patch.kind,
      card_type: patch.card_type,
      supertype: patch.supertype,
      // (Two subtypes, Urza's and Saga, as on every printing of the card.)
      subtypes: patch.subtypes_text,
      frame: patch.frame_template,
    });

    it("the registry reads the land it prints: the textless land frame once verified", () => {
      expect(frameMatchFromScryfall(printing("sch-29"))).toMatchObject({
        signature: "textless/2015",
        status: "nearest",
        template: "m15land",
        onceVerified: "m15textlessland",
        onceVerifiedMatch: { status: "exact", reason: null },
      });
      // The mapper's own patch is main's: the saga kind, no frame of its own.
      expect(typeOf(mapScryfallToFormPatch(printing("sch-29")))).toEqual({ kind: "saga", card_type: "enchantment", supertype: "Land", subtypes: "Urza's, Saga", frame: undefined });
    });

    it("until `m15textlessland/c` is verified it imports as main did — the saga, on the saga frame, its chapters drawn", () => {
      for (const verified of [NONE, WITHOUT]) {
        const patch = imported("sch-29", verified);
        expect(typeOf(patch)).toEqual({ kind: "saga", card_type: "enchantment", supertype: "Land", subtypes: "Urza's, Saga", frame: undefined });
        expect(patch.frame_match).toMatchObject({ status: "nearest", template: "m15textlessland", landOn: "saga", reason: "not yet verified in colorless", unverified: true });
        expect(patch.rules_text).toMatch(/^\(As this Saga enters/);
      }
    });

    it("once it is verified it imports as the land it prints, on the textless land frame, exact", () => {
      for (const verified of [ALL, new Set([TEXTLESS_LAND_C])]) {
        const patch = imported("sch-29", verified);
        expect(typeOf(patch)).toEqual({ kind: "land", card_type: "land", supertype: "Enchantment", subtypes: "Urza's, Saga", frame: "m15textlessland" });
        expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15textlessland", reason: null });
        expect(patch.frame_match?.landOn).toBeUndefined();
      }
    });

    it("the AI remix follows the import: the saga until the frame is verified — and after, as a Saga's chapters are its rules (the textless land frame would hide them)", () => {
      const SAGA_AND_LAND = new Set(["saga", "m15land"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t as FrameTemplate, k))));
      for (const verified of [SAGA_AND_LAND, WITHOUT, ALL]) {
        const resolved = scryfallRemixMechanics(mapScryfallToFormPatch(printing("sch-29")), "Urza's Saga", verified);
        if (!resolved.ok) throw new Error(resolved.error);
        expect({ frame: resolved.mechanics.frame_template, card_type: resolved.mechanics.card_type, supertype: resolved.mechanics.supertype, standIn: resolved.mechanics.text_stand_in }, verified === ALL ? "verified" : "unverified").toEqual({
          frame: "saga",
          card_type: "enchantment",
          supertype: "Land",
          standIn: undefined,
        });
      }
    });

    it("its other printings stay sagas, whatever is verified", () => {
      const plain = scryfallCardSchema.parse({ ...printingsData["sch-29"], textless: false, full_art: false });
      expect(mapScryfallToFormPatch(plain).kind).toBe("saga");
      expect(finalizeImportMatch(mapScryfallToFormPatch(plain), ALL).kind).toBe("saga");
    });
  });

  it("a borderless textless basic's import message says PipGlyph lacks its design — never 'cropped' as if the frame were there", () => {
    for (const key of ["eoe-262", "ust-212"] as const) {
      const patch = imported(key, ALL);
      const message = importSubstitutionMessage(patch.frame_match, patch.frame_template!, () => true, "w");
      expect(message, key).toMatch(/^PipGlyph doesn.t have the .* yet — using M15 \(2015\) Land\.$/);
      expect(message, key).not.toMatch(/cropped/);
    }
    expect(importSubstitutionMessage(imported("eoe-262", ALL).frame_match, "m15land", () => true, "w")).toBe(
      "PipGlyph doesn't have the Edge of Eternities borderless textless basic land frame yet — using M15 (2015) Land.",
    );
  });

  it("every other borderless basic keeps the cropped-art message: FRA #382's two-bar basics ARE `fullartland`, SLD #2544 is `borderless/basic`", () => {
    const fra = signaturePrintings["fra-382"];
    for (const [raw, signature, label] of [
      [fra, "borderless/basic/two-bar", "Borderless full-art basic land (title bar + type bar)"],
      [printingsData["sld-2544"], "borderless/basic", "Borderless full-art basic land"],
    ] as const) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(scryfallCardSchema.parse(raw)), ALL);
      expect(patch.frame_match).toMatchObject({ signature, status: "nearest", template: "fullartland", landOn: "m15land" });
      expect(importSubstitutionMessage(patch.frame_match, "m15land", () => true, "w")).toBe(
        `Scryfall's art for this printing is cropped to the bordered window — using M15 (2015) Land instead of the ${label} frame.`,
      );
    }
  });

  it("the import message's new wording is the borderless textless basics' alone: over every captured printing it equals main's rule (the match without its signature) elsewhere", () => {
    const dir = join(process.cwd(), "tests/unit/scryfall/fixtures");
    let compared = 0;
    const changed = new Set<string>();
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".json")).sort()) {
      const json = JSON.parse(readFileSync(join(dir, file), "utf8")) as Record<string, unknown>;
      for (const raw of Object.values(json)) {
        const record = raw as { id?: unknown; layout?: unknown } | null;
        if (!record || typeof record.id !== "string" || typeof record.layout !== "string") continue;
        const parsed = scryfallCardSchema.safeParse(raw);
        if (!parsed.success) continue;
        for (const verified of [ALL, NONE]) {
          const patch = finalizeImportMatch(mapScryfallToFormPatch(parsed.data), verified);
          const match = patch.frame_match;
          if (!match) continue;
          const landed = patch.frame_template ?? match.landOn ?? match.template;
          for (const available of [() => true, () => false]) {
            const ours = importSubstitutionMessage(match, landed, available, "w");
            const mains = importSubstitutionMessage({ ...match, signature: undefined }, landed, available, "w");
            compared += 1;
            if (ours !== mains) changed.add(match.signature);
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(1000);
    // (…and the borderless textless spells, TODO 4.37: once the borderless
    // textless frame is verified the match names it, landing on the textless
    // promo frame — the message names the printing's own design.)
    expect([...changed].sort()).toEqual(["borderless/basic/textless", "borderless/basic/textless/eoe", "borderless/textless"]);
  });

  it("names the borderless textless basics' own designs", () => {
    expect(frameMatchFromScryfall(printing("eoe-262"))).toMatchObject({
      template: "fullartland",
      landOn: "m15land",
      reason: "this printing is Edge of Eternities' borderless textless basic (the name in a pill with the mana disc), which PipGlyph doesn't have yet",
    });
    expect(frameMatchFromScryfall(printing("ust-212"))).toMatchObject({
      template: "fullartland",
      landOn: "m15land",
      reason: "each set prints its own borderless textless basic design",
    });
  });
});

