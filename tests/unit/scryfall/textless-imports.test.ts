import { describe, expect, it } from "vitest";
import printingsData from "./fixtures/textless-printings.json";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { FrameMatchStatus } from "@/lib/scryfall/frame-signatures";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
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
    // c = the artifacts' silver rim; m = gold (a two-colour one with its
    // pair's split crown, pairCrownOnGold).
    ["pf26-1", "textless/2015", "4.42", ["nearest", "m15artifact"], ["exact", "m15textless"]],
    ["pf26-15", "textless/2015", "4.42", ["nearest", "m15"], ["exact", "m15textless"]],
    // Urza's Saga SCH #29, the design's one land: the land kind (the
    // textless printing shows no chapter), on the textless land frame.
    ["sch-29", "textless/2015", "4.42", ["nearest", "m15land"], ["exact", "m15textlessland"]],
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
    // Borderless, with a type bar: the textless frame stays the nearest.
    ["msh-385", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["trk-1701", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["tla-361", "borderless/textless", "4.37", ["nearest", "m15textless"], ["nearest", "m15textless"]],
    ["sld-806", "borderless/textless", "4.37", ["nearest", "m15textlessland"], ["nearest", "m15textlessland"]],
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

  it("Urza's Saga SCH #29 imports as a land (no chapter printed); its other printings stay sagas", () => {
    const patch = imported("sch-29", ALL);
    expect({ kind: patch.kind, card_type: patch.card_type, supertype: patch.supertype, subtypes: patch.subtypes_text }).toEqual({
      kind: "land",
      card_type: "land",
      supertype: "Enchantment",
      // (Two subtypes, Urza's and Saga, as on every printing of the card.)
      subtypes: "Urza's, Saga",
    });
    const plain = mapScryfallToFormPatch(scryfallCardSchema.parse({ ...printingsData["sch-29"], textless: false, full_art: false }));
    expect(plain.kind).toBe("saga");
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

