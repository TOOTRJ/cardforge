"use client";

// The collector line's switches (TODO 4.9b) and the holofoil stamp's (TODO
// 4.9c) on the Set & collector info step — ADDITIONS, opt-in per card (owner
// rule 2026-09-29, lib/cards/anatomy.ts): a new card starts with the line
// OFF (owner 2026-10-30; switched on, it takes collectorStyleForNumber's
// style) and the stamp on "auto" (the oval on a rare or mythic); an import
// follows its printing; a stored card from before either shows it OFF with a
// one-line hint until its owner switches it on — the line then in the 2015
// style when its number carries a set size (a 2015-era import's "107/281"),
// else the 2023 style (collectorStyleForNumber), the stamp on "auto"; an
// explicit "off" / "none" shows no hint. The style chip swaps the two
// printed styles; the ★ switch prints a foil-only printing's star between
// the set code and the language (owner 2026-09-29: a separate flag, no
// sheen, free for every plan — a Foil finish prints it too). The stamp's
// chips: "Auto" (as the frame's print: rares and mythics on an oval frame,
// every rarity on a triangle frame — matte grey below a rare), "Always"
// (the frame's own shape), "Never" — and on a frame with a stamp slot per
// shape (the source-material frame's oval and triangle, TODO 4.36a): "Auto"
// (the first shape's rule), "Oval", "Triangle", "Never", and the switch
// turned back on gives the card the triangle it wore when it was turned off
// (else the first shape's "on", as on every other frame). Shown only where
// the template has the slot (COLLECTOR_TEMPLATES)
// and, for the stamp, the notch (frameAnatomyOf(template).stamp) — never
// on a token or an emblem (STAMPLESS_CARD_TYPES); elsewhere the frame
// prints its own footer.

import { useRef } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { ChipGroup, type ChipOption } from "@/components/ui/chip-group";
import { ANATOMY_HINTS, COLLECTOR_ONLY_HINT, SwitchRow } from "@/components/creator/panels/anatomy-panel";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import {
  collectorLetter,
  collectorNumberRuns,
  collectorStyleForNumber,
  isCollectorStyle,
  type CollectorStyle,
} from "@/lib/cards/collector-line";
import {
  holoStampToneOf,
  holoStampWanted,
  isHoloStampSwitch,
  offersHoloStampForType,
  type HoloStampShape,
  type HoloStampSwitch,
} from "@/lib/cards/holo-stamp";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { resolveListStamp } from "@/lib/cards/list-stamp";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

/** What a frame without the slot says instead of the switch. */
export const NO_COLLECTOR_SLOT_NOTE = "This frame prints its own footer. The collector line comes to it in a later release.";

/** Shown under the ★ switch while the card's finish is Foil. */
export const FOIL_FINISH_STAR_NOTE = "A Foil or Etched finish prints the ★ already.";

/** The stamp's chips (lib/cards/holo-stamp.ts): "Auto" says what it stamps
 *  on THIS frame (a triangle frame prints the stamp on every rarity);
 *  "Always" writes the frame's own shape — the oval on every wave-1 frame.
 *  A frame with a SECOND shape (`second`: the source-material frame's
 *  triangle, TODO 4.36a — drawn only when named) names both shapes in
 *  place of "Always". */
export function holoStampChipOptions(shape: HoloStampShape, second: HoloStampShape | null = null): ChipOption<HoloStampSwitch>[] {
  const auto: ChipOption<HoloStampSwitch> = { value: "auto", label: shape === "triangle" ? "Auto: every rarity" : "Auto: rares & mythics" };
  if (second) {
    const name = (s: HoloStampShape) => (s === "triangle" ? "Triangle" : "Oval");
    return [auto, { value: shape, label: name(shape) }, { value: second, label: name(second) }, { value: "none", label: "Never" }];
  }
  return [auto, { value: shape, label: "Always" }, { value: "none", label: "Never" }];
}

/** A frame's stamp shapes: its first slot's (the one "auto" reads), and a
 *  second slot's drawn only when named (HoloStampArt.namedOnly: the
 *  source-material frame's triangle, TODO 4.36a), else null. */
export function holoStampShapesOf(profile: ReturnType<typeof getFrameProfile>): { shape: HoloStampShape; second: HoloStampShape | null } {
  const slots = (profile.overlays ?? []).flatMap((slot) => (slot.anatomy === "holoStamp" ? [slot] : []));
  const first = slots.find((slot) => !slot.stamp.namedOnly);
  const second = slots.find((slot) => slot.stamp.namedOnly === true);
  return { shape: first?.stamp.shape ?? "oval", second: second?.stamp.shape ?? null };
}

/** The stamp row's help on a frame whose stamp is the TRIANGLE (the
 *  Universes Beyond frames, TODO 4.25); the oval's is the row's own. */
export const TRIANGLE_STAMP_HELP =
  "The triangle Universes Beyond printed in the bottom border from 2021 to 2025, on every rarity. Auto does the same: matte grey on a common or uncommon, silver on a rare or mythic. Our own neutral triangle, no symbol.";

/** The stamp row's help on the source-material frame (TODO 4.36a): its
 *  oval (Auto) and Final Fantasy Through the Ages' triangle. */
export const TWO_SHAPE_STAMP_HELP =
  "The silver oval printed on rares and mythics (Auto), or the triangle Final Fantasy Through the Ages printed on every rarity: matte grey on a common or uncommon, silver on a rare or mythic. Our own neutral shapes, no symbol.";

/** The two rows' help on a frame whose collector line runs down the LEFT
 *  border (`CollectorSlot.turn`: the Room, TODO 4.27 — the landscape card is
 *  the portrait card turned, so its "bottom" border is on the left). */
export const TURNED_COLLECTOR_HELP =
  "The two lines down the left border: the collector number and rarity letter, the set code, language and artist.";
export const TURNED_STAMP_HELP =
  "The silver oval printed on the left border of rares and mythics. Our own neutral oval, no symbol.";

/** The live answer under the chips: what the card draws now on a frame
 *  whose stamp is `shape` (the oval when it isn't said). */
export function holoStampAnswer(
  stamp: unknown,
  card: { cardType?: string | null; rarity?: string | null },
  frameShape: HoloStampShape = "oval",
  /** The frame's second shape, drawn only when named (TODO 4.36a). */
  second: HoloStampShape | null = null,
): string {
  const rarity = (card.rarity ?? "").trim();
  const label = rarity ? rarity.charAt(0).toUpperCase() + rarity.slice(1) : "No rarity";
  const named = second !== null && stamp === second;
  const shape = named ? second : frameShape;
  if (!holoStampWanted(stamp, { ...card, shape, namedOnly: named })) return `${label} → no stamp`;
  if (shape !== "triangle") return `${label} → stamp`;
  return holoStampToneOf(shape, card.rarity) === "matte" ? `${label} → matte grey triangle` : `${label} → silver triangle`;
}

/** Each style's example line 1 for the chips, from the card's own letter
 *  and number ("R 0040" / "040/281 R"), a sample number when it has none. */
export function collectorStyleExamples(card: {
  cardType?: string | null;
  supertype?: string | null;
  rarity?: string | null;
  collectorNumber?: string | null;
}): Record<CollectorStyle, string> {
  const letter = collectorLetter(card) ?? "R";
  const number = (card.collectorNumber ?? "").trim() || "40/281";
  const text = (style: CollectorStyle) =>
    collectorNumberRuns(number, style)
      .map((run) => (run.kind === "text" ? run.text : "★"))
      .join("");
  return {
    "2023": `${letter} ${text("2023")}`,
    "2015": `${text("2015")} ${letter}`,
  };
}

/**
 * The collector line's switch, its style chips, the ★ switch and the
 * holofoil stamp's switch with its chips. `stored` is the saved card's frame
 * style when EDITING it (a hint shows while it names no `collector`, and
 * under the stamp while it names no `stamp`); null for a new card or a
 * remix.
 */
export function CollectorSwitches({ stored = null }: { stored?: FrameStyle | null }) {
  const { control, setValue } = useFormContext<FormValues>();
  // The template whose SECOND stamp shape (the source-material frame's
  // triangle, TODO 4.36a) the card had when the maker turned the stamp off —
  // by the switch or Never — so switching it back on restores that shape:
  // the switch's own "on" is the first slot's ("auto" or its shape). Null
  // when there is none to restore: a one-shape frame is unchanged.
  const secondBeforeOff = useRef<string | null>(null);
  const [template, collector, star, stamp, finish, cardType, supertype, rarity, collectorNumber] = useWatch({
    control,
    name: [
      "frame_style.template",
      "frame_style.collector",
      "frame_style.star",
      "frame_style.stamp",
      "frame_style.finish",
      "card_type",
      "supertype",
      "rarity",
      "collector_number",
    ],
  });
  const anatomy = frameAnatomyOf(template);
  if (!anatomy.collector) {
    return (
      <p className="text-xs leading-5 text-muted" data-testid="collector-no-slot">
        {NO_COLLECTOR_SLOT_NOTE}
      </p>
    );
  }
  const on = isCollectorStyle(collector);
  const editing = stored !== null;
  // The stamp's control: the frame has the notch and the card's type prints
  // one (never a token or an emblem).
  const showStamp = anatomy.stamp && offersHoloStampForType(cardType);
  // Honest about what the switch adds: the stamp only where it is offered.
  const collectorHint =
    editing && !on && stored?.collector === undefined ? (showStamp ? (ANATOMY_HINTS.collector ?? null) : COLLECTOR_ONLY_HINT) : null;
  const examples = collectorStyleExamples({ cardType, supertype, rarity, collectorNumber });
  const styleOptions: ChipOption<CollectorStyle>[] = [
    { value: "2023", label: `Current (${examples["2023"]})` },
    { value: "2015", label: `2015–2022 (${examples["2015"]})` },
  ];
  // The stamp's switch state for this card: on while the value asks for one
  // the card draws (the renderers key the notch by the master drawn — the
  // colour's, or the pair's on a two-colour card since the 4.9c follow-up).
  const profile = getFrameProfile(template);
  const { shape, second } = holoStampShapesOf(profile);
  // A turned card (the Room) prints both on its LEFT border.
  const turned = profile.collector?.turn === 90;
  // True when a stamp value draws on this card: the second shape only by
  // its own name (namedOnly), every other value by the first slot's rule.
  const stampDraws = (value: unknown) =>
    showStamp &&
    (second !== null && value === second ? holoStampWanted(value, { cardType, rarity, shape: second, namedOnly: true }) : holoStampWanted(value, { cardType, rarity, shape }));
  const stampOn = stampDraws(stamp);
  // The hint while the stored card names no stamp and the form still
  // holds none (a click on the switch or a chip sets a value and hides it).
  const stampHint = showStamp && editing && stored?.stamp === undefined && !isHoloStampSwitch(stamp) ? (ANATOMY_HINTS.stamp ?? null) : null;
  // The switch's "on" is a value that DRAWS for this card: "auto" where the
  // auto rule stamps it (a rare or mythic; every rarity on a triangle
  // frame), else the frame's own shape (the chips' "Always") — on an oval
  // frame's common, "auto" would leave the switch off and the click dead.
  // "Off" is the owner's Never.
  const switchOn: HoloStampSwitch = holoStampWanted("auto", { cardType, rarity, shape }) ? "auto" : shape;
  // Every write of the stamp goes through here: turning it off while the
  // card wears the frame's second shape remembers it for the switch.
  const setStamp = (next: HoloStampSwitch) => {
    if (next === "none" && second !== null && stamp === second) secondBeforeOff.current = template ?? null;
    else if (next !== "none") secondBeforeOff.current = null;
    setValue("frame_style.stamp", next, { shouldDirty: true });
  };
  // The switch turned back on: the second shape the card had, while it is
  // still this frame's and draws for the card; else the switch's own "on".
  const stampBackOn = (): HoloStampSwitch =>
    second !== null && secondBeforeOff.current !== null && secondBeforeOff.current === template && stampDraws(second) ? second : switchOn;
  return (
    <div className="flex flex-col gap-3" data-testid="collector-switches">
      <SwitchRow
        anatomy="collector"
        on={on}
        hint={collectorHint}
        help={turned ? TURNED_COLLECTOR_HELP : undefined}
        onToggle={(next) =>
          setValue("frame_style.collector", next ? collectorStyleForNumber(collectorNumber) : "off", { shouldDirty: true })
        }
      >
        {on ? (
          <div className="flex flex-col gap-2" data-testid="collector-style">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Style</span>
            <ChipGroup
              ariaLabel="Collector line style"
              layout="wrap"
              size="sm"
              value={collector as CollectorStyle}
              onChange={(next) => setValue("frame_style.collector", next, { shouldDirty: true })}
              options={styleOptions}
            />
          </div>
        ) : null}
      </SwitchRow>
      {on ? (
        <SwitchRow
          anatomy="star"
          on={star === true}
          hint={null}
          onToggle={(next) => setValue("frame_style.star", next ? true : undefined, { shouldDirty: true })}
        >
          {finish === "foil" || finish === "etched" ? (
            <p className="text-xs leading-5 text-muted" data-testid="collector-foil-note">
              {FOIL_FINISH_STAR_NOTE}
            </p>
          ) : null}
        </SwitchRow>
      ) : null}
      {showStamp ? (
        <SwitchRow
          anatomy="stamp"
          on={stampOn}
          hint={stampHint}
          help={second ? TWO_SHAPE_STAMP_HELP : shape === "triangle" ? TRIANGLE_STAMP_HELP : turned ? TURNED_STAMP_HELP : undefined}
          onToggle={(next) => setStamp(next ? stampBackOn() : "none")}
        >
          <div className="flex flex-col gap-2" data-testid="stamp-rule">
            <ChipGroup
              ariaLabel="Holofoil stamp"
              layout="wrap"
              size="sm"
              value={(stamp as HoloStampSwitch | undefined) ?? "none"}
              onChange={(next) => setStamp(next)}
              options={holoStampChipOptions(shape, second)}
            />
            <p className="text-[11px] leading-4 text-subtle" data-testid="stamp-answer">
              {holoStampAnswer(stamp, { cardType, rarity }, shape, second)}
            </p>
          </div>
        </SwitchRow>
      ) : null}
    </div>
  );
}

/**
 * The List's stamp's switch (TODO 4.76; lib/cards/list-stamp.ts): shown
 * wherever the frame draws the stamp (FrameProfile.listStamp — the 2015
 * frame's black-bordered fronts and the 1997, 2003 and Future Sight frames)
 * unless the card is DRAWN with a coloured border, white, gold or silver — the
 * renderers' own rule, resolveListStamp, read here as if the switch were
 * on: The List printed no white-, gold- or silver-bordered card, and the old frames'
 * tab is the border's black. A colour the form still holds on a frame that
 * draws no such border (Retro → M15 in the creator) draws the black border
 * — and the stamp — so the switch stays. An ADDITION that
 * starts OFF on every card — a new one included (a reprint marker is a
 * printing's, never a default) — so it has no "New:" hint: its stored key
 * is `true` or absent, and "never set" and "switched off" are the same
 * card. An import of a `plst` printing turns it on.
 */
export function ListStampSwitch() {
  const { control, setValue } = useFormContext<FormValues>();
  const [template, listStamp, border] = useWatch({
    control,
    name: ["frame_style.template", "frame_style.listStamp", "frame_style.border"],
  });
  // The renderers' own rule, asked as if the switch were on: the frame
  // declares the stamp and does not draw this card with a coloured border
  // (white or gold: The List printed neither).
  if (!resolveListStamp(getFrameProfile(template), { listStamp: true, border })) return null;
  return (
    <SwitchRow
      anatomy="listStamp"
      on={listStamp === true}
      hint={null}
      // Off is no key at all: a new card that never turns it on sends what
      // it always did.
      onToggle={(next) => setValue("frame_style.listStamp", next ? true : undefined, { shouldDirty: true })}
    />
  );
}
