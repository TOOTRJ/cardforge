// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import dungeonData from "../scryfall/fixtures/dungeon-printings.json";
import importPrintings from "../scryfall/fixtures/import-printings.json";
import { ImportDetail, type NamedResponse } from "@/components/creator/import/import-detail";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { DUNGEON_ART_NOTE, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { DEFAULT_PRINTING_VIEW } from "@/lib/scryfall/printing-views";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 3, the #921 fix round — the import dialog's detail for a
// dungeon: in place of "Also import artwork" one note that says the map
// isn't imported AND that a new card's picture goes too (the creator's
// import resets it); and, where the printing's stone isn't published, the
// chooser tells the truth — the dungeon frame offered in the stone the
// creator moves it to, said in the stones' words.
// ---------------------------------------------------------------------------

type Raw = { set: string; collector_number: string };
const dungeon = (set: string, cn: string): ScryfallCard =>
  scryfallCardSchema.parse(structuredClone((dungeonData as { printings: Raw[] }).printings.find((c) => c.set === set && c.collector_number === cn)));
const tones = (...keys: string[]) => new Set(keys.map((k) => frameComboKey("dungeon", k)));

function renderDetail(card: ScryfallCard, verified: Set<string>) {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const plan = importFramePlan(patch, verified, "m15");
  const data: NamedResponse = {
    ok: true,
    card: {
      id: card.id,
      name: card.name,
      oracle_id: null,
      set: card.set ?? null,
      set_name: null,
      print_url: null,
      thumb_url: null,
      scryfall_uri: null,
      image_status: null,
    },
    patch,
  };
  render(
    <ImportDetail
      data={data}
      busy={false}
      importArt
      onImportArtChange={vi.fn()}
      printings={null}
      view={DEFAULT_PRINTING_VIEW}
      onViewChange={vi.fn()}
      onSelectPrinting={vi.fn()}
      pendingPrintingId={null}
      plan={plan}
      frameChoice={plan.mode === "choose" ? plan.preselected : null}
      onFrameChoiceChange={vi.fn()}
      locked={false}
    />,
  );
  return plan;
}

afterEach(cleanup);

describe("the import dialog's detail for a dungeon", () => {
  it("says the map isn't imported and that a new card's earlier picture goes too — no art tick box", () => {
    renderDetail(dungeon("tafr", "22"), tones("c", "u", "g", "b"));
    expect(screen.getByTestId("import-dungeon-art-note").textContent).toBe(DUNGEON_ART_NOTE);
    expect(DUNGEON_ART_NOTE).toMatch(/isn't imported/);
    expect(DUNGEON_ART_NOTE).toMatch(/Importing it into a new card also removes the picture already on it/);
    expect(screen.queryByRole("checkbox", { name: /Also import/ })).toBeNull();
  });

  it("any other printing keeps the art tick box", () => {
    const elves = scryfallCardSchema.parse(structuredClone((importPrintings as Record<string, unknown>)["dom-168"]));
    renderDetail(elves, new Set(["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey("m15", k))));
    expect(screen.queryByTestId("import-dungeon-art-note")).toBeNull();
    expect(screen.getByRole("checkbox", { name: /Also import/ })).toBeTruthy();
  });

  it("Mad Mage with only Stone published: the chooser offers the dungeon frame in Stone, named — never 'nothing published'", () => {
    const plan = renderDetail(dungeon("tafr", "20"), tones("c"));
    expect(plan.mode).toBe("choose");
    expect(
      screen.getByText(
        "PipGlyph doesn't have the dungeon frame in Slate yet — this dungeon imports in Stone, a stone that is published; pick one of these",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/No frame for this card type is published/)).toBeNull();
    const chooser = screen.getByTestId("import-frame-chooser");
    expect(chooser.querySelectorAll('[role="radio"]').length).toBeGreaterThan(1);
  });
});
