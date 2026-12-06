import { describe, expect, it } from "vitest";
import fixture from "./fixtures/fuse-printings.json";
import { publicFrameLabel } from "@/lib/frames/requested-frames";
import { frameMatchFromScryfall, kindFromScryfall } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse (research 2026-12-04, design-backup/mutate/research) —
// every fuse printing on Scryfall (`keyword:fuse`, 46, captured 2026-12-04:
// fixtures/fuse-printings.json) through the registry. PipGlyph's split frame
// draws no fuse bar, so:
//   • the 2015-frame printings — paper GK1 #45, CMR #456, DMC #174, MOC #343,
//     TMC #35, WHO #131 / #736, PIP #222 / #750 and Magic Online's ten (PIO)
//     — are NEAREST on split with the `fuse` gap (item 4.7); the Universes
//     Beyond four keep that dress among their gaps;
//   • the five Mystery Booster playtest fuse cards (UNK) are NEAREST with
//     the `playtest` gap first (item 4.15: their own portrait frame);
//   • the 21 on the 2003 frame (DGM 2013, its promo, The List) and Magic
//     Online's 2003 promo are `layout/older`'s words and item (4.10g) under a
//     key of their own, `fuse/older`, since the fuse dress.
// Main named all twenty-four 2015 printings EXACT (`layout/2015`) but the
// Universes Beyond four (`layout/2015+universes-beyond`). Every one keeps its
// landing — the frame, the patch, the remixes (fuse-gap-main.test.ts) —
// until the fuse dress (TODO 4.7's fuse) is verified: the static match names
// it `onceVerified`, exact there for the 2015 printings but the Universes
// Beyond four (their dress), nearest for the 2003 ones; never for a playtest
// card (fuse-dress-imports.test.ts lands each one).
// ---------------------------------------------------------------------------

const PRINTINGS = Object.fromEntries(
  Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, scryfallCardSchema.parse(raw) as ScryfallCard]),
);

type Expected = {
  signature: string;
  gaps: string[] | null;
  blockedBy: string;
  was: string;
  /** The fuse dress once verified (TODO 4.7's fuse): what the match says
   *  there, or null where it never names it. */
  once: { status: string; reason: string | null; gaps?: string[] } | null;
};
const FUSE: Expected = { signature: "fuse/2015+fuse", gaps: ["fuse"], blockedBy: "4.7", was: "layout/2015 (exact)", once: { status: "exact", reason: null } };
const FUSE_UB: Expected = {
  signature: "fuse/2015+fuse",
  gaps: ["fuse", "universes-beyond"],
  blockedBy: "4.7",
  was: "layout/2015+universes-beyond",
  once: { status: "nearest", reason: "this printing wears the Universes Beyond dress, which PipGlyph draws on its plain spell, artifact and land frames only", gaps: ["universes-beyond"] },
};
const PLAYTEST: Expected = { signature: "fuse/2015+playtest", gaps: ["playtest", "fuse"], blockedBy: "4.15", was: "layout/2015 (exact)", once: null };
// (The 2003 printings: nearest on the dress, layout/older's words — the
// match keeps its status and reason after the swap: no onceVerifiedMatch.)
const OLDER: Expected = { signature: "fuse/older", gaps: null, blockedBy: "4.10g", was: "layout/older", once: { status: "nearest", reason: "PipGlyph's layout frames are M15-era" } };

/** Every printing's match: all nearest, all on split. */
const LANDINGS: Record<string, Expected> = {
  // 2015 frame, paper.
  "gk1-45": FUSE,
  "cmr-456": FUSE,
  "dmc-174": FUSE,
  "moc-343": FUSE,
  "tmc-35": FUSE,
  "who-131": FUSE_UB,
  "who-736": FUSE_UB,
  "pip-222": FUSE_UB,
  "pip-750": FUSE_UB,
  // 2015 frame, Magic Online.
  "pio-384": FUSE,
  "pio-385": FUSE,
  "pio-387": FUSE,
  "pio-388": FUSE,
  "pio-389": FUSE,
  "pio-391": FUSE,
  "pio-392": FUSE,
  "pio-395": FUSE,
  "pio-396": FUSE,
  "pio-398": FUSE,
  // Mystery Booster playtest cards.
  "unk-20230922": PLAYTEST,
  "unk-20250206": PLAYTEST,
  "unk-20250218": PLAYTEST,
  "unk-20260505": PLAYTEST,
  "unk-20260508": PLAYTEST,
  // 2003 frame.
  "pdgm-124★": OLDER,
  "dgm-121": OLDER,
  "dgm-122": OLDER,
  "dgm-123": OLDER,
  "dgm-124": OLDER,
  "dgm-125": OLDER,
  "dgm-126": OLDER,
  "dgm-127": OLDER,
  "dgm-128": OLDER,
  "dgm-129": OLDER,
  "dgm-130": OLDER,
  "dgm-131": OLDER,
  "dgm-132": OLDER,
  "dgm-133": OLDER,
  "dgm-134": OLDER,
  "dgm-135": OLDER,
  "plst-DGM-135": OLDER,
  "plst-DGM-123": OLDER,
  "plst-DGM-128": OLDER,
  "plst-DGM-129": OLDER,
  "plst-DGM-122": OLDER,
  "prm-48586": OLDER,
};

describe("fuse printings import nearest on split (TODO 4.7)", () => {
  it("the table covers all 46 printings of the capture", () => {
    expect(Object.keys(PRINTINGS).sort()).toEqual(Object.keys(LANDINGS).sort());
    expect(Object.keys(PRINTINGS)).toHaveLength(46);
  });

  it("every printing: the split kind, nearest on split, its signature, gaps and item", () => {
    for (const [key, expected] of Object.entries(LANDINGS)) {
      const card = PRINTINGS[key]!;
      expect(kindFromScryfall(card), key).toBe("split");
      const match = frameMatchFromScryfall(card);
      expect(match, key).toMatchObject({ status: "nearest", template: "split", signature: expected.signature, blockedBy: expected.blockedBy });
      expect(match.gaps ?? null, key).toEqual(expected.gaps);
      // The fuse dress once verified (TODO 4.7's fuse).
      expect(match.onceVerified ?? null, key).toBe(expected.once ? "fuse" : null);
      const after = match.onceVerifiedMatch ?? (match.onceVerified ? { status: match.status, reason: match.reason } : null);
      expect(after ? { status: after.status, reason: after.reason, ...("gaps" in after && after.gaps ? { gaps: [...after.gaps] } : {}) } : null, key).toEqual(expected.once);
    }
  });

  it("says why in words", () => {
    expect(frameMatchFromScryfall(PRINTINGS["cmr-456"]!).reason).toBe("PipGlyph's split frame doesn't draw the fuse bar yet");
    expect(frameMatchFromScryfall(PRINTINGS["unk-20250206"]!).reason).toBe(
      "a playtest card prints its own playtest frame, which PipGlyph doesn't draw",
    );
  });

  it("the request list names the frame and the missing piece", () => {
    expect(publicFrameLabel("fuse/2015+fuse")).toEqual({ label: "Fuse split card", detail: "The fuse bar" });
    expect(publicFrameLabel("fuse/2015+playtest")).toEqual({ label: "Fuse split card", detail: "The playtest card frame" });
    expect(publicFrameLabel("fuse/older")).toEqual({ label: "Fuse split card (2003 design)", detail: null });
  });

  it("a split card without fuse keeps `layout/2015` (Fire // Ice style, no Fuse keyword)", () => {
    const card = PRINTINGS["cmr-456"]!;
    const plain = { ...card, keywords: [], oracle_text: undefined } as ScryfallCard;
    expect(frameMatchFromScryfall(plain).signature).toBe("layout/2015");
  });
});
