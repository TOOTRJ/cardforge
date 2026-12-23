"use client";

// The anatomy switches (TODO 4.6.0) — the printed legendary crown (4.6a)
// and the two-colour frame (4.6b). Both are ADDITIONS, opt-in per card
// (owner rule 2026-09-29, lib/cards/anatomy.ts): a new card starts with the
// switch on, a stored card shows it OFF — with a one-line hint while its
// owner has never set it — and nothing changes until the owner turns it on.
// A switch shows only where it can draw something: the template draws the
// piece (its PROFILES entry declares it) and the card qualifies (Legendary
// for the crown; for the two-colour frame a pair, or a plain "multicolor"
// card whose cost spans two colours or names none, and never a LAND on a
// nonland frame — owner round 17, 2026-09-30 — offersTwoColor). Both draw on
// the m15 / m15artifact / m15land PROFILES entries: the crown (4.6a) and the
// two-colour pair masters (4.6b).
//
// The border (TODO 4.30 white, 4.69 gold, 4.78 silver) is the third: the
// printed border of the core sets up to Ninth Edition, of the World
// Championship decks or of the Un-sets, on the frames whose profile declares
// it (the 1997 and 2003 frames; the 1993 frame's white — Unlimited's, TODO
// 4.30b; silver on the 2015 frame too). Not a switch but a chip row of the
// colours the frame draws — Black | White on the 1993 frame (BorderRow: one tab stop, the
// arrows move the focus, Space / Enter picks — ChipGroup's single-select
// keyboard), only the colours the frame draws. It is the one row here that
// starts on BLACK for a new card — a coloured border is a printing choice,
// not a default — and it has no "New:" hint (its stored key is "white",
// "gold" or absent, so "never set" and "black" are the same card).
//
// Each part in its own colour (TODO 4.26) is the fourth: on the two-part
// frames that draw it (split, aftermath — a seam; Prepare — the spell's
// page), shown on the SECOND part's tab with the part's colour row under it
// (SecondPartColorRow), filled from the part's cost (useSecondPartColorFollow
// for a new card; the switch itself for a stored card's owner). A new card
// starts on; a stored card shows it off with a hint until its owner turns
// it on.
//
// The borderless nickname plate (TODO 6.3a) is the fifth: on the borderless
// frames that draw it, shown under the Nickname field (identity-panel.tsx)
// while the card has a nickname; a new card starts on
// (useNicknamePlateFollow), a stored card shows it off with a hint.
//
// The two-colour frame needs the card's colour PAIR (color_identity): the
// "Two colours" row (TwoColorPairRow) — under the Multicolor chip on the
// Card step for a new card, and here, pre-filled from the cost, when the
// owner of a stored multicolour card switches the frame on (owner decision
// 2026-09-29: never derived at render, never a silent re-colour).

import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { useFormContext, useWatch, type UseFormReturn } from "react-hook-form";
import { ChipGroup, type ChipOption } from "@/components/ui/chip-group";
import { cn } from "@/lib/utils";
import {
  frameAnatomyOf,
  frameBorderColorsOf,
  frameStyleWithPick,
  pairColorIdentity,
  twoColorDressOf,
  twoColorFromCost,
  twoColorPairOf,
  twoColorSwitchFaces,
  type FrameAnatomyKey,
  type TwoColorPair,
} from "@/lib/cards/anatomy";
import { DerivedBackBodyContext, useLegendaryVariation } from "@/components/creator/panels/legendary-variation";
import { drawsPartColor, partColorFromCost, samePartColor } from "@/lib/cards/part-color";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import type { FormValues } from "@/lib/creator/form-types";
import type { ColorIdentity, FrameStyle } from "@/types/card";
import { isCardBorderColor, type CardBorderColor } from "@/lib/cards/card-border";

/** The keys this panel can show as a switch: the booleans and the collector
 *  line's two keys. The transform icon FAMILY (`dfcIcon`, TODO 5.0a) is a
 *  chip row of the Card step, not a switch (5.2), so it has no copy here;
 *  nor has the text alignment (`rulesAlign`, TODO 4.21e), a Left / Centred
 *  choice of the Text step (text-panel.tsx). */
export type SwitchKey = Exclude<FrameAnatomyKey, "dfcIcon" | "rulesAlign">;

/** The one-line hint a stored card shows beside a switch its owner has never
 *  set (owner decision 2026-09-29: the switch and a /news post, never a
 *  badge or a notification). The collector line's (TODO 4.9b) is shown by
 *  the Set & collector info step (collector-panel.tsx); the ★ has none. */
export const ANATOMY_HINTS: Partial<Record<SwitchKey, string>> = {
  crown: "New: the printed legendary crown. Switch it on to add it.",
  twoColor: "New: the printed two-colour frame. Switch it on to add it.",
  // The collector line's hint names the stamp too where the frame draws
  // one (collector-panel.tsx picks COLLECTOR_ONLY_HINT otherwise).
  collector: "New: add a collector line and holofoil stamp",
  stamp: "New: the printed holofoil stamp. Switch it on to add it.",
  partColor: "New: each part in its own colour. Switch it on to add it.",
  nicknamePlate: "New: the borderless nickname plate. Switch it on to print the nickname.",
};

/** The collector line's hint on a frame that draws no stamp (a token, an
 *  emblem): honest about what the switch adds. */
export const COLLECTOR_ONLY_HINT = "New: add a collector line";

const ANATOMY_COPY: Record<SwitchKey, { label: string; help: string }> = {
  crown: {
    label: "Legendary crown",
    help: "The crown printed on legendary cards since 2018. Legendary cards printed before 2018 have no crown.",
  },
  twoColor: {
    label: "Two-colour frame",
    help: "The frame printed in the card's two colours. A cost made only of hybrid pips gets the hybrid frame.",
  },
  collector: {
    label: "Collector line",
    help: "The two lines in the bottom border: the collector number and rarity letter, the set code, language and artist.",
  },
  star: {
    label: "Foil printing (★)",
    help: "Prints the ★ between the set code and the language, as a foil-only printing does. Free for every plan, no sheen.",
  },
  stamp: {
    label: "Holofoil stamp",
    help: "The silver oval printed in the bottom border of rares and mythics since 2014. Our own neutral oval, no symbol.",
  },
  border: {
    label: "Border",
    help: "Black is the standard border.",
  },
  partColor: {
    label: "Each part in its own colour",
    help: "As printed: the second part in its own colour — a split half, an aftermath half, a Prepare spell's page. Off draws the whole card in the card's colour.",
  },
  listStamp: {
    label: "The List stamp",
    help: "The white planeswalker symbol The List prints in the bottom-left corner of its reprints — on the older frames, on a black tab cut into the frame's corner. Off for any other card.",
  },
  nicknamePlate: {
    label: "Nickname plate",
    help: "As borderless Universes Beyond and Secret Lair cards print it: the nickname in the title bar and the card's name on a plate under it. Off shows the card's name.",
  },
};

const PART_COLORS = ["white", "blue", "black", "red", "green"] as const;

/** Every combo — a panel handed no verified set (a test) offers every colour. */
const EVERY_COMBO: ReadonlySet<string> = { has: () => true } as unknown as ReadonlySet<string>;
type PartColor = (typeof PART_COLORS)[number];

/** The words picked in the second part's colour row, stored in printed
 *  order: one colour, a pair (its printed order — the cost's dress picks
 *  gold or hybrid), three or more as "multicolor" (gold); none = the card's
 *  own colour. */
function partColorOfPicks(picks: readonly PartColor[]): ColorIdentity[] {
  if (picks.length === 0) return [];
  if (picks.length === 1) return [picks[0]!];
  if (picks.length === 2) {
    const pair = twoColorPairOf([...picks]);
    return pair ? pairColorIdentity(pair) : [...picks];
  }
  return ["multicolor"];
}

/**
 * A NEW card's second-part colour follows the part's cost (TODO 4.26: "the
 * second colour from the second part's cost, in the editor"): while the
 * switch is on, on a frame that draws a part in its own colour, the part's
 * colour is what its cost says (partColorFromCost) — until a pick in the
 * row (the returned `markTouched`), or a colour something else set (an
 * import's, a remix's stored one). The fill is not an edit of the user's
 * (no dirty flag). Called by the form itself, so it follows the cost on
 * every step; disabled for an edit, whose owner fills it by switching the
 * look on (AnatomyPanel).
 */
export function useSecondPartColorFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue">,
  enabled: boolean,
  /** The verified (template, colour) combos: a colour the frame is not
   *  verified in is never filled (TODO 4.26, M1). */
  verifiedKeys: ReadonlySet<string>,
): SecondPartColorFollow {
  const { control, setValue } = form;
  const [template, partColor, backCost, backColors, colorIdentity, firstPartColor] = useWatch({
    control,
    name: [
      "frame_style.template",
      "frame_style.partColor",
      "back_face.cost",
      "back_face.color_identity",
      "color_identity",
      "frame_style.firstPartColor",
    ],
  });
  const touched = useRef(false);
  const filled = useRef<ColorIdentity[] | null>(null);
  // The switch itself: a new card (or a remix) starts ON where the frame
  // draws a part in its own colour — the new-card default, set here and not
  // in NEW_CARD_ANATOMY so a card on any other frame sends what it always
  // did. Only while the switch names nothing (an import, a remix of a card
  // stored before 4.26, a frame picked later): the owner's off stays off.
  const draws = drawsPartColor(template);
  useEffect(() => {
    if (enabled && draws && partColor === undefined) setValue("frame_style.partColor", true);
  }, [enabled, draws, partColor, setValue]);
  // L3: a colour this hook filled never crosses onto a frame that is not a
  // part-colour frame (a double-faced body reads back_face.color_identity
  // as its back's colour), and a back's colour picked on a double-faced
  // body is not carried onto one — the cost fills it again there.
  const drewBefore = useRef(draws);
  useEffect(() => {
    if (drewBefore.current === draws) return;
    const was = drewBefore.current;
    drewBefore.current = draws;
    if (!enabled) return;
    const current = (backColors ?? []) as ColorIdentity[];
    if (was && filled.current && samePartColor(current, filled.current)) setValue("back_face.color_identity", []);
    if (!was && current.length > 0) setValue("back_face.color_identity", []);
    filled.current = null;
    touched.current = false;
    // (Only the frame's move is this effect's business.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draws]);
  // M2: the first part's own colour (an import's, Fire's red where the card
  // is red AND blue) belongs to the card colour it came with: a colour
  // picked by hand afterwards IS the first part's, so it goes. An import
  // sets both at once (noteImport, N1): its colour change is the new pair's
  // baseline, never a pick — a second split import kept losing its own
  // first half to the colour it set itself.
  const firstFor = useRef<string | null>(null);
  const firstKeyFor = useRef<string | null>(null);
  const importing = useRef(false);
  useEffect(() => {
    const identity = [...((colorIdentity ?? []) as string[])].sort().join(",");
    const firstKey = [...((firstPartColor ?? []) as string[])].join(",");
    if (!firstPartColor || firstPartColor.length === 0) {
      firstFor.current = null;
      firstKeyFor.current = null;
      importing.current = false;
      return;
    }
    // A new first half (an import's) or an import in progress: the colour
    // it came with is the baseline.
    if (importing.current || firstFor.current === null || firstKeyFor.current !== firstKey) {
      firstFor.current = identity;
      firstKeyFor.current = firstKey;
      importing.current = false;
      return;
    }
    if (firstFor.current !== identity) {
      firstFor.current = null;
      firstKeyFor.current = null;
      setValue("frame_style.firstPartColor", undefined);
    }
  }, [colorIdentity, firstPartColor, setValue]);
  useEffect(() => {
    if (!enabled || touched.current) return;
    if (!drawsPartColor(template) || partColor !== true) return;
    const current = (backColors ?? []) as ColorIdentity[];
    // A colour this hook did not fill (an import's, a stored one) stays.
    if (current.length > 0 && !(filled.current && samePartColor(current, filled.current))) return;
    // Never a colour the frame isn't verified in (M1): the part keeps the
    // card's own colour instead.
    const fromCost = partColorFromCost(backCost);
    const next = fromCost.length > 0 && partColorVerified(template, fromCost, verifiedKeys) ? fromCost : [];
    filled.current = next;
    if (!samePartColor(current, next)) setValue("back_face.color_identity", next);
  }, [enabled, template, partColor, backCost, backColors, verifiedKeys, setValue]);
  const markTouched = useCallback(() => {
    touched.current = true;
  }, []);
  const noteImport = useCallback(() => {
    importing.current = true;
  }, []);
  // Whether the colour `current` is still the cost's to fill (the fill
  // effect's own test, read by the fuse dress's follow — TODO 4.7's fuse):
  // no pick in the row, and either none or the one this hook filled.
  const followsCost = useCallback(
    (current: readonly ColorIdentity[]) =>
      enabled && !touched.current && (current.length === 0 || (filled.current !== null && samePartColor(current, filled.current))),
    [enabled],
  );
  return useMemo(() => ({ markTouched, noteImport, followsCost }), [markTouched, noteImport, followsCost]);
}

/** What useSecondPartColorFollow hands the form: `markTouched` — a pick in
 *  the second part's colour row ends the cost's fill; `noteImport` — the
 *  colour an import is about to set is the baseline of the first half's own
 *  colour it sets with it (TODO 4.26, N1), never a hand pick; `followsCost`
 *  — the colour a card holds is still the cost's to fill (no pick, none or
 *  this hook's own), so on another frame it becomes the cost's colour where
 *  verified there (the fuse dress's follow reads it, TODO 4.7's fuse). */
export type SecondPartColorFollow = {
  markTouched: () => void;
  noteImport: () => void;
  followsCost: (current: readonly ColorIdentity[]) => boolean;
};

/**
 * The borderless nickname plate's switch (TODO 6.3a) for a NEW card (or a
 * remix): on where the frame draws the floating plate — the new-card
 * default, set here and not in NEW_CARD_ANATOMY so a card on any other
 * frame sends what it always did (useSecondPartColorFollow's pattern).
 * Only while the switch names nothing: an owner's off stays off, a remix
 * keeps its parent's value. And only once the card HAS a nickname (on
 * either face: a double-faced back's own, TODO 6.3b): a card
 * without one sends what it always sent (the plate draws nothing for it),
 * and the save stamps the same default for a payload that names none
 * (lib/cards/anatomy.ts anatomyDefaults).
 */
export function useNicknamePlateFollow(form: Pick<UseFormReturn<FormValues>, "control" | "setValue">, enabled: boolean): void {
  const { control, setValue } = form;
  const [template, on, nickname, hasBack, backNickname] = useWatch({
    control,
    name: ["frame_style.template", "frame_style.nicknamePlate", "nickname", "has_back_face", "back_face.nickname"],
  });
  const draws = frameAnatomyOf(template).nicknamePlate === true;
  // (…the front's nickname, or a back's own — TODO 6.3b: the ONE switch
  // prints both faces'.)
  const named = Boolean(nickname?.trim()) || (hasBack === true && Boolean(backNickname?.trim()));
  useEffect(() => {
    if (enabled && draws && named && on === undefined) setValue("frame_style.nicknamePlate", true);
  }, [enabled, draws, named, on, setValue]);
}

/** A second part's colour is verified on the frame (the master or page it
 *  paints — its colour key, a pair's gold `m`). */
function partColorVerified(
  template: string | null | undefined,
  colors: readonly ColorIdentity[],
  verifiedKeys: ReadonlySet<string>,
): boolean {
  return isFrameComboAvailable(normalizeFrameTemplate(template ?? undefined), pickFrameColorKey([...colors]), verifiedKeys);
}

/** The second part's colour row (TODO 4.26): pick its colour — one, two
 *  (the pair) or more (gold); none = the card's own colour. A colour that
 *  would land on one the frame isn't verified in is offered off, with its
 *  reason (M1; the chip rules: aria-disabled, never disabled). */
export function SecondPartColorRow({
  colors,
  onChange,
  template,
  verifiedKeys,
  error,
}: {
  colors: readonly ColorIdentity[];
  onChange: (next: ColorIdentity[]) => void;
  template: string | null | undefined;
  verifiedKeys: ReadonlySet<string>;
  /** A refused save's message for the part's colour (the server's gate). */
  error?: string | null;
}) {
  const multicolor = colors.includes("multicolor");
  const selected = PART_COLORS.filter((c) => colors.includes(c));
  const options: ChipOption<PartColor>[] = PART_COLORS.map((color) => {
    // Picking a colour off is always allowed; picking one on, only where
    // the colour the pick makes is verified on the frame.
    const reachable = selected.includes(color) || partColorVerified(template, partColorOfPicks([...selected, color]), verifiedKeys);
    return {
      value: color,
      label: color,
      ...(reachable ? {} : { disabled: true, description: "Not available on this frame in this colour yet" }),
    };
  });
  // (Unique per row: the tab may mount the panel more than once — N3.)
  const helpId = useId();
  return (
    <div
      className="flex flex-col gap-2"
      data-testid="second-part-colour-row"
      data-field-anchor="back_face.color_identity"
      tabIndex={-1}
    >
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Second part&rsquo;s colour</span>
      <ChipGroup
        multiSelect
        ariaLabel="Second part's colour"
        ariaDescribedBy={helpId}
        layout="wrap"
        size="md"
        value={selected}
        onChange={(next) => onChange(partColorOfPicks(next))}
        options={options}
      />
      <p id={helpId} className={cn("text-[11px] leading-4", error ? "text-danger" : "text-subtle")} data-testid="second-part-colour-help">
        {error
          ? error
          : multicolor && selected.length === 0
            ? "Gold (three colours or more). Pick colours to change it."
            : selected.length === 0
              ? "None picked: the second part prints in the card's own colour."
              : "Filled in from the second part's mana cost — change it if its colours differ."}
      </p>
    </div>
  );
}

/** Shown under the two-colour switch when the card's cost asks for the
 *  hybrid dress on a frame that has none (m15artifact: no hybrid P/T plate
 *  yet, TODO 4.6b; the snow frames: no hybrid snow print exists, 4.6f wave
 *  2c) — the render falls back to the split pair master (lib/cards/anatomy.ts
 *  resolveTwoColor), and the owner should know why. */
export const HYBRID_FALLBACK_NOTE =
  "This frame has no hybrid version yet, so an all-hybrid cost gets its split two-colour frame.";

/** Under the two-colour switch of a double-faced card whose BACK alone is
 *  two colours (TODO 5.13d): the one switch dresses that face. */
export const TWO_COLOR_BACK_ONLY_NOTE =
  "Only the back face is two colours: this switch draws its two-colour frame (the front stays as it is).";

/** The two notes' ids — the switch's description names them. */
const TWO_COLOR_HYBRID_NOTE_ID = "anatomy-twoColor-hybrid-note";
const TWO_COLOR_BACK_NOTE_ID = "anatomy-twoColor-back-note";

const PAIR_COLORS = ["white", "blue", "black", "red", "green"] as const;
type PairColor = (typeof PAIR_COLORS)[number];

/**
 * A NEW card's pair follows its cost (create and remix; owner decision
 * 2026-09-29: "pre-filled from the cost's pips"): while the card is plain
 * "multicolor" — or holds the pair this hook filled in — on a template that
 * draws the two-colour frame, a cost spanning exactly two colours fills the
 * pair, and a cost that stops spanning them takes it out again; so does a
 * move to a template that doesn't draw it. A pick in the
 * "Two colours" row (the returned `markTouched`) or any other colour ends
 * it. The fill is not an edit of the user's (no dirty flag). Called by the
 * form itself (it takes the form's methods: it runs above the provider),
 * so it follows the cost on every step. Disabled for a
 * stored card's edit: there the pair is filled only when its owner switches
 * the two-colour frame on (AnatomyPanel).
 */
export function useTwoColorPairFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue">,
  enabled: boolean,
): () => void {
  const { control, setValue } = form;
  const [template, cost, colorIdentity] = useWatch({
    control,
    name: ["frame_style.template", "cost", "color_identity"],
  });
  const touched = useRef(false);
  const filled = useRef<TwoColorPair | null>(null);
  useEffect(() => {
    if (!enabled || touched.current) return;
    const identity = (colorIdentity ?? []) as ColorIdentity[];
    const current = twoColorPairOf(identity);
    if (frameAnatomyOf(template).twoColor.length === 0) {
      // The frame stopped drawing the two-colour frame (a Variations or
      // Frame pick): the pair this hook filled goes back to plain
      // "multicolor" — the row that shows it hides here, and a split frame
      // (Dragon Wing) would draw it with nothing on screen saying why (4.6
      // review). A pair picked by hand or imported stays (touched).
      if (filled.current !== null && current === filled.current) {
        filled.current = null;
        setValue("color_identity", ["multicolor"]);
      }
      return;
    }
    const plain = identity.length === 1 && identity[0] === "multicolor";
    if (!plain && !(current !== null && current === filled.current)) return;
    const fromCost = twoColorFromCost(cost);
    if (fromCost && fromCost !== current) {
      filled.current = fromCost;
      setValue("color_identity", pairColorIdentity(fromCost));
    } else if (!fromCost && current !== null) {
      filled.current = null;
      setValue("color_identity", ["multicolor"]);
    }
  }, [enabled, template, cost, colorIdentity, setValue]);
  return useCallback(() => {
    touched.current = true;
  }, []);
}

/**
 * The "Two colours" row: pick the two colours of a multicolour card. Exactly
 * two picked = the card's pair (color_identity, in printed order); fewer =
 * plain "multicolor" (the gold frame) — the one colour picked so far waits
 * here for the second. A third pick is ignored: take one off first.
 */
export function TwoColorPairRow({
  pair,
  onChange,
  help,
}: {
  pair: TwoColorPair | null;
  onChange: (next: TwoColorPair | null) => void;
  help?: string;
}) {
  const [pending, setPending] = useState<PairColor | null>(null);
  const selected: PairColor[] = pair
    ? (pairColorIdentity(pair) as PairColor[])
    : pending
      ? [pending]
      : [];
  const pick = (next: PairColor[]) => {
    if (next.length > 2) return;
    if (next.length === 2) {
      setPending(null);
      onChange(twoColorPairOf(next));
      return;
    }
    setPending(next[0] ?? null);
    if (pair) onChange(null);
  };
  const options: ChipOption<PairColor>[] = PAIR_COLORS.map((color) => ({ value: color, label: color }));
  return (
    <div className="flex flex-col gap-2" data-testid="two-colour-row">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Two colours</span>
      <ChipGroup
        multiSelect
        ariaLabel="Two colours"
        layout="wrap"
        size="sm"
        value={selected}
        onChange={pick}
        options={options}
      />
      <p className="text-[11px] leading-4 text-subtle">
        {help ?? "Pick the card's two colours for the two-colour frame, or none for the gold frame."}
      </p>
    </div>
  );
}

/** One switch with its label, help and optional hint — the collector
 *  panel's rows too (collector-panel.tsx). */
export function SwitchRow({
  anatomy,
  on,
  hint,
  help,
  onToggle,
  children,
  describedBy = [],
}: {
  anatomy: SwitchKey;
  on: boolean;
  hint: string | null;
  /** The row's help where it depends on the frame (the stamp's shape). */
  help?: string;
  onToggle: (next: boolean) => void;
  children?: React.ReactNode;
  /** The ids of the notes under the switch (in `children`) that describe
   *  it too — after the help, in the order they are drawn. */
  describedBy?: readonly string[];
}) {
  const copy = help ? { ...ANATOMY_COPY[anatomy], help } : ANATOMY_COPY[anatomy];
  const helpId = `anatomy-${anatomy}-help`;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-elevated/30 px-4 py-3" data-anatomy={anatomy}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground">{copy.label}</span>
          <span id={helpId} className="text-xs leading-5 text-muted">
            {copy.help}
          </span>
          {hint ? (
            <span className="text-xs leading-5 text-accent" data-testid={`anatomy-hint-${anatomy}`}>
              {hint}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={copy.label}
          aria-describedby={[helpId, ...describedBy].join(" ")}
          onClick={() => onToggle(!on)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            on ? "bg-primary" : "border border-border bg-elevated",
          )}
        >
          <span
            className={cn(
              "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
              on ? "translate-x-[22px]" : "translate-x-0.5",
            )}
          />
        </button>
      </div>
      {children}
    </div>
  );
}

/** The border's words: each colour's chip, and the one line of help it adds
 *  under the row's own (ANATOMY_COPY.border). */
const BORDER_CHOICES: Record<"black" | CardBorderColor, { label: string; help?: string }> = {
  black: { label: "Black" },
  white: { label: "White", help: "White: as core sets printed until 2007, with a thin black line round the frame." },
  gold: { label: "Gold", help: "Gold: as the World Championship decks printed it, 1997–2004." },
  silver: { label: "Silver", help: "Silver: as the Un-sets printed it (Unglued, Unhinged, Unstable, Unsanctioned)." },
};

/**
 * The border row (TODO 4.30, 4.69): Black, then each colour the frame draws,
 * as ONE single-select chip row named for the field — no switch (three
 * values) and no role on the wrapper (FieldGroup's `control` shape: the
 * radiogroup is named "Border" and described by the help). The form holds
 * "black" (or no key) for the black border; the save never stores it.
 */
export function BorderRow({
  colors,
  value,
  onChange,
}: {
  colors: readonly CardBorderColor[];
  value: unknown;
  onChange: (next: "black" | CardBorderColor) => void;
}) {
  const helpId = "anatomy-border-help";
  const picked: "black" | CardBorderColor = isCardBorderColor(value) && colors.includes(value) ? value : "black";
  const options: ChipOption<"black" | CardBorderColor>[] = (["black", ...colors] as const).map((color) => ({
    value: color,
    label: BORDER_CHOICES[color].label,
  }));
  const help = [ANATOMY_COPY.border.help, ...colors.map((color) => BORDER_CHOICES[color].help)].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-elevated/30 px-4 py-3" data-anatomy="border">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{ANATOMY_COPY.border.label}</span>
        <span id={helpId} className="text-xs leading-5 text-muted">
          {help}
        </span>
      </span>
      <ChipGroup
        ariaLabel={ANATOMY_COPY.border.label}
        ariaDescribedBy={helpId}
        layout="wrap"
        size="sm"
        value={picked}
        // The chip SHOWN as picked is no change: ChipGroup fires onChange
        // for it too, and the form may hold a colour this frame doesn't
        // draw (a white printing landed on the 2015 frame shows Black) —
        // writing anything there would mark an untouched import Edited
        // (#883's check, H2 residual).
        onChange={(next) => {
          if (next !== picked) onChange(next);
        }}
        options={options}
      />
    </div>
  );
}

/** The stored card an EDIT starts from (frame_style and colours as saved). */
export type AnatomyStoredCard = {
  frameStyle: FrameStyle | null;
  colorIdentity: readonly ColorIdentity[];
};

/**
 * The switches for `which` pieces, each shown only where it can draw.
 * `stored` is the saved card when EDITING it: a switch its frame_style names
 * no value for shows the hint, and a stored pair is locked like the rest of
 * its colour. Null for a new card or a remix, which start with every switch
 * on (NEW_CARD_ANATOMY).
 */
export function AnatomyPanel({
  which,
  stored = null,
  onPairTouched,
  onPartColorTouched,
  onBorderPicked,
  verifiedKeys,
  pairRow = true,
}: {
  which: readonly SwitchKey[];
  stored?: AnatomyStoredCard | null;
  /** A pick in the "Two colours" row (useTwoColorPairFollow's markTouched). */
  onPairTouched?: () => void;
  /** A pick in the second part's colour row (useSecondPartColorFollow's
   *  markTouched). */
  onPartColorTouched?: () => void;
  /** A pick in the Border row, with the picked colour (TODO 4.30d: the
   *  imported printing's border follows no later frame change; 4.30e: a
   *  revise mode's own border is the pick — useImportedBorderFollow's
   *  borderPicked). */
  onBorderPicked?: (picked: string) => void;
  /** The verified combos — the second part's colour row offers only
   *  colours verified on the frame (TODO 4.26, M1). */
  verifiedKeys?: ReadonlySet<string>;
  /** Show the "Two colours" row under the two-colour switch — for an edit
   *  or a remix, whose Colour step is locked. A new card picks its pair in
   *  the Colour step's own row (card-setup-panel.tsx), so the Card step
   *  passes false. */
  pairRow?: boolean;
}) {
  const { control, setValue, getValues, formState, clearErrors } = useFormContext<FormValues>();
  const [template, crown, twoColor, cardType, cost, colorIdentity, border, partColor, backCost, backColors, backType] = useWatch({
    control,
    name: [
      "frame_style.template",
      "frame_style.crown",
      "frame_style.twoColor",
      "card_type",
      "cost",
      "color_identity",
      "frame_style.border",
      "frame_style.partColor",
      "back_face.cost",
      "back_face.color_identity",
      "back_face.card_type",
    ],
  });
  // The body the form derives for a double-faced card's back (the live
  // preview's and the save's) — undefined outside the form, null with none.
  const derivedBackBody = useContext(DerivedBackBodyContext);
  const anatomy = frameAnatomyOf(template);
  const colors = (colorIdentity ?? []) as ColorIdentity[];
  const pair = twoColorPairOf(colors);
  // The crown's row shows when a face of the card draws one: the ONE rule
  // the Variations section's "Legendary" entry reads too (TODO 3b.17,
  // lib/creator/legendary-variation.ts), so the two controls are one state.
  // A double-faced card's ONE crown switch (TODO 5.1d) serves both faces:
  // the back wears it by its own supertype on its own body (lib/cards/
  // faces.ts carries the card's switches onto the back), so the row shows
  // when EITHER face prints a crown — a nonlegendary front with a
  // legendary back (MOM #43's shape, Westvale Abbey // Ormendahl) included
  // — judged on the body the back's type and family derive, the same
  // derivation as the form's live preview (bodyFor), never a back body
  // that draws none (the ▼ land back, the modal land pair).
  const legendary = useLegendaryVariation();
  const showCrown = which.includes("crown") && legendary.switchShown;
  // Only a card the two-colour frame is for (offersTwoColor): never a
  // three-colour identity, nor a "multicolor" card whose cost spans one or
  // three-plus colours — there the switch would do nothing, or offer a pair
  // the cost contradicts — and never a LAND on a nonland frame (a two-colour
  // land stored with no template draws on m15, whose gold-split isn't a
  // land's; owner round 17: hidden, with its hint).
  // …and a double-faced card's BACK (TODO 5.13d, #905's check): the ONE
  // switch dresses both faces, so it shows where EITHER would draw a pair —
  // a mono front over a two-colour back (MH3 #237's shape) included, which
  // a new card starts on (NEW_CARD_ANATOMY) and must be able to turn off.
  const ownBackColors = (backColors ?? []) as ColorIdentity[];
  const twoColorFaces = twoColorSwitchFaces(
    { template, cardType, colors, cost },
    derivedBackBody
      ? { template: derivedBackBody, cardType: backType, colors: ownBackColors.length > 0 ? ownBackColors : colors, cost: backCost }
      : null,
  );
  const showTwoColor = which.includes("twoColor") && (twoColorFaces.front || twoColorFaces.back);
  // The border (TODO 4.30, 4.69): wherever the frame draws a coloured one,
  // whatever the card's type or colours.
  const borderColors = frameBorderColorsOf(template);
  const showBorder = which.includes("border") && anatomy.border && borderColors.length > 0;
  // Each part in its own colour (TODO 4.26): wherever the frame draws a
  // seam or a page.
  const showPartColor = which.includes("partColor") && anatomy.partColor;
  if (!showCrown && !showTwoColor && !showBorder && !showPartColor) return null;

  const editing = stored !== null;
  const hintFor = (key: "crown" | "twoColor" | "partColor", on: boolean) =>
    editing && !on && typeof stored?.frameStyle?.[key] !== "boolean" ? (ANATOMY_HINTS[key] ?? null) : null;
  const setSwitch = (key: Exclude<SwitchKey, "border">, next: boolean) =>
    setValue(`frame_style.${key}`, next, { shouldDirty: true });
  const setPair = (next: TwoColorPair | null) =>
    setValue("color_identity", next ? pairColorIdentity(next) : ["multicolor"], { shouldDirty: true });

  // An all-hybrid cost on a frame with no hybrid dress draws the gold-split
  // pair (resolveTwoColor's fallback): say so under the switch.
  const hybridFallback =
    showTwoColor && twoColorDressOf(cost, cardType) === "hybrid" && !anatomy.twoColor.includes("hybrid");

  // A stored card that already names a pair keeps it: its colours are locked
  // like the rest of its colour. A stored plain-multicolour card gets the
  // row, pre-filled from the cost, once its owner switches the frame on.
  const pairEditable = !editing || twoColorPairOf(stored?.colorIdentity) === null;

  return (
    // A group with FieldGroup's look (its `kind="group"` shape, drawn here
    // because the heading has a fixed id) — never a <label>, which would
    // name the first switch inside it with its caption.
    <div role="group" aria-labelledby="anatomy-panel-heading" className="flex flex-col gap-1.5" data-testid="anatomy-panel">
      <span id="anatomy-panel-heading" className="text-xs font-semibold uppercase tracking-wider text-subtle">
        Printed details
      </span>
      <div className="flex flex-col gap-3">
        {showCrown ? (
          <SwitchRow
            anatomy="crown"
            on={crown === true}
            hint={hintFor("crown", crown === true)}
            onToggle={(next) => setSwitch("crown", next)}
          />
        ) : null}
        {showTwoColor ? (
          <SwitchRow
            anatomy="twoColor"
            on={twoColor === true}
            hint={hintFor("twoColor", twoColor === true)}
            // (The notes under it are part of its description — a screen
            // reader hears which face it dresses, and the hybrid fallback.)
            describedBy={[
              ...(hybridFallback && twoColorFaces.front ? [TWO_COLOR_HYBRID_NOTE_ID] : []),
              ...(twoColorFaces.back && !twoColorFaces.front ? [TWO_COLOR_BACK_NOTE_ID] : []),
            ]}
            onToggle={(next) => {
              setSwitch("twoColor", next);
              // Switching it on pre-fills a missing pair from the cost for
              // the owner to confirm below (never at render) — the front's,
              // where the front is what it dresses.
              if (next && !pair && twoColorFaces.front) {
                const fromCost = twoColorFromCost(cost);
                if (fromCost) setPair(fromCost);
              }
            }}
          >
            {hybridFallback && twoColorFaces.front ? (
              <p id={TWO_COLOR_HYBRID_NOTE_ID} className="text-xs leading-5 text-muted" data-testid="anatomy-note-twoColor">
                {HYBRID_FALLBACK_NOTE}
              </p>
            ) : null}
            {twoColorFaces.back && !twoColorFaces.front ? (
              <p id={TWO_COLOR_BACK_NOTE_ID} className="text-xs leading-5 text-muted" data-testid="anatomy-note-twoColor-back">
                {TWO_COLOR_BACK_ONLY_NOTE}
              </p>
            ) : null}
            {pairRow && twoColor === true && pairEditable && twoColorFaces.front ? (
              <TwoColorPairRow
                pair={pair}
                onChange={(next) => {
                  onPairTouched?.();
                  setPair(next);
                }}
                help={
                  pair
                    ? "Filled in from the mana cost — change it if the card's colours differ."
                    : "Pick the card's two colours to draw the two-colour frame."
                }
              />
            ) : null}
          </SwitchRow>
        ) : null}
        {showPartColor ? (
          <SwitchRow
            anatomy="partColor"
            on={partColor === true}
            hint={hintFor("partColor", partColor === true)}
            onToggle={(next) => {
              setSwitch("partColor", next);
              // Switching it on fills a part with no colour of its own from
              // its cost, for the owner to confirm below.
              const current = (backColors ?? []) as ColorIdentity[];
              if (next && current.length === 0) {
                const fromCost = partColorFromCost(backCost);
                if (fromCost.length > 0 && partColorVerified(template, fromCost, verifiedKeys ?? EVERY_COMBO)) {
                  setValue("back_face.color_identity", fromCost, { shouldDirty: true });
                }
              }
            }}
          >
            {partColor === true ? (
              <SecondPartColorRow
                colors={(backColors ?? []) as ColorIdentity[]}
                template={template}
                verifiedKeys={verifiedKeys ?? EVERY_COMBO}
                error={(formState.errors.back_face as { color_identity?: { message?: string } } | undefined)?.color_identity?.message ?? null}
                onChange={(next) => {
                  onPartColorTouched?.();
                  clearErrors("back_face.color_identity");
                  setValue("back_face.color_identity", next, { shouldDirty: true });
                }}
              />
            ) : null}
          </SwitchRow>
        ) : null}
        {showBorder ? (
          <BorderRow
            colors={borderColors}
            value={border}
            // Black on a card the form opened without a border key takes
            // the key back out: re-picking the card's own border is no
            // change (frameStyleWithPick).
            onChange={(next) => {
              onBorderPicked?.(next);
              setValue(
                "frame_style",
                frameStyleWithPick(getValues("frame_style"), "border", next, formState.defaultValues?.frame_style?.border),
                { shouldDirty: true },
              );
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

