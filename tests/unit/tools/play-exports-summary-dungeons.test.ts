import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5, fix round 1 (nit 4): the play export's summary names the
// deck's dungeons it left out in ONE line, one or many — the helper
// `dungeonsLeftOutLine` (lib/decks/deck-dungeons.ts), never a second wording.
// ---------------------------------------------------------------------------

vi.mock("@/lib/tools/play-exports/actions", () => ({ buildPlayExportAction: vi.fn() }));

import { summaryLines } from "@/components/tools/play-exports/play-export-dialog";
import type { PlaySummary } from "@/lib/tools/play-exports/files";

const summary = (over: Partial<PlaySummary> = {}): PlaySummary => ({
  target: "cockatrice",
  customCards: 0,
  realCards: 60,
  unpictured: [],
  leftOutCards: 0,
  picturesFailed: 0,
  hiddenEntries: 0,
  maybeboard: 0,
  dungeons: 0,
  ...over,
});

describe("the play export's summary and the deck's dungeons", () => {
  it("one dungeon, many, none", () => {
    expect(summaryLines(summary({ dungeons: 1 })).warnings).toEqual(["1 dungeon stays out of this export."]);
    expect(summaryLines(summary({ dungeons: 3 })).warnings).toEqual(["3 dungeons stay out of this export."]);
    expect(summaryLines(summary()).warnings).toEqual([]);
  });
});
