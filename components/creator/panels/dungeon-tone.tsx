"use client";

// The dungeon's stone (TODO 4.86, owner decision Q5): the Card step's row in
// place of the colours — a dungeon is colourless (CR 202.1b), and its frame
// comes in print's four stones. One chip per tone; a tone whose master is not
// verified yet is `aria-disabled` with its reason in its name (the chip
// rule). The pick writes `frame_style.dungeonTone` (the save stores a tone
// other than stone only — normalizeAnatomy).

import { useFormContext, useWatch } from "react-hook-form";
import { ChipGroup, type ChipOption } from "@/components/ui/chip-group";
import { SetupSection } from "@/components/creator/panels/setup-section";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { DUNGEON_TONE_KEY, DUNGEON_TONE_LABELS, DUNGEON_TONE_VALUES, dungeonToneOf, type DungeonTone } from "@/lib/cards/dungeon";
import type { FormValues } from "@/lib/creator/form-types";

/** Each tone's swatch: its stone beside the map, as printed. */
const TONE_SWATCH: Readonly<Record<DungeonTone, string>> = {
  stone: "#776a5f",
  slate: "#5f6b7e",
  moss: "#5f6a5c",
  amethyst: "#54495e",
};
/** What each tone is, after its printed dungeon. */
const TONE_HINT: Readonly<Record<DungeonTone, string>> = {
  stone: "Grey-brown, as Lost Mine of Phandelver",
  slate: "Blue-grey, as Dungeon of the Mad Mage",
  moss: "Green-grey, as Tomb of Annihilation",
  amethyst: "Purple, as Undercity",
};

export const DUNGEON_TONE_HELP = "The stone round the map. A dungeon has no colour: its tone is only its frame’s.";

/** The tones' chips, each disabled where its master is not verified. */
export function dungeonToneOptions(verifiedKeys: ReadonlySet<string>): ChipOption<DungeonTone>[] {
  return DUNGEON_TONE_VALUES.map((tone) => {
    const available = isFrameComboAvailable("dungeon", DUNGEON_TONE_KEY[tone], verifiedKeys);
    return {
      value: tone,
      label: available ? DUNGEON_TONE_LABELS[tone] : `${DUNGEON_TONE_LABELS[tone]} — awaiting verification`,
      description: TONE_HINT[tone],
      leading: <span aria-hidden className="inline-block h-3 w-3 rounded-full border border-border" style={{ background: TONE_SWATCH[tone] }} />,
      ...(available ? {} : { disabled: true }),
    };
  });
}

export function DungeonToneSection({ verifiedKeys }: { verifiedKeys: ReadonlySet<string> }) {
  const { control, setValue, clearErrors } = useFormContext<FormValues>();
  const stored = useWatch({ control, name: "frame_style.dungeonTone" });
  const tone = dungeonToneOf({ dungeonTone: stored });
  return (
    <SetupSection title="Stone" value={DUNGEON_TONE_LABELS[tone]} testId="dungeon-tone">
      <div className="flex flex-col gap-2">
        <ChipGroup
          ariaLabel="Dungeon stone"
          ariaDescribedBy="dungeon-tone-help"
          layout="grid-2"
          size="md"
          value={tone}
          onChange={(next) => {
            if (next === tone) return;
            setValue("frame_style.dungeonTone", next, { shouldDirty: true });
            clearErrors("frame_style");
          }}
          options={dungeonToneOptions(verifiedKeys)}
        />
        <p id="dungeon-tone-help" className="text-xs leading-5 text-muted">
          {DUNGEON_TONE_HELP}
        </p>
      </div>
    </SetupSection>
  );
}
