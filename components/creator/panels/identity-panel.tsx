"use client";

// Identity panel — title + the type line's two fields (TODO 3b.16: the
// Types field, pre-filled with the card type's word, and the subtypes). Rarity moved to the Text & stats step (rarity-panel.tsx); the
// Scryfall / AI quick-starts live in the hero cards above the stepper
// (start-with-hero.tsx); card type lives on the Card step.

import { useFormContext, useWatch } from "react-hook-form";
import {
  CARD_TYPE_OPTIONS,
  FieldGroup,
  MoreOptions,
  inputClass,
} from "@/components/creator/field-group";
import { TypesField } from "@/components/creator/types-field";
import { MarkupTwinField } from "@/components/creator/markup-fields";
import { useProvidedBorrowedWordSeeds } from "@/components/creator/borrowed-words";
import { SwitchRow } from "@/components/creator/panels/anatomy-panel";
import { ChipGroup } from "@/components/ui/chip-group";
import type { FormValues } from "@/lib/creator/form-types";
import { cn } from "@/lib/utils";
import type { CardType } from "@/types/card";

type IdentityPanelProps = {
  /** Edit / remix: the card's type words and subtypes are locked (see
   *  LockedSummary) — the Types field edits the PRINTED words only, and the
   *  Subtypes field (shown while the card has any) is read-only: its Italic
   *  button changes the stars, never the words (TODO 6.31 follow-up). */
  revise?: boolean;
  /** The token kind: "Token" is a fixed prefix beside the field, whose
   *  words are the token's types (the Card step's "Token type" toggles
   *  write the same words, TODO 3b.15). */
  token?: boolean;
  /** The emblem kind (TODO 6.23): the name is the source planeswalker's, and
   *  an emblem has no supertype — only the optional subtype ("Emblem —
   *  Kaito", the 2014–19 and AFR style) is offered. */
  emblem?: boolean;
  /** The dungeon kind (TODO 4.86): its name prints in the title pill; a
   *  dungeon prints no type line, so no Types or subtype field is offered
   *  (and no nickname: the pill holds the name alone). */
  dungeon?: boolean;
  /** Whether the card's frame prints the nickname plate (TODO 6.3,
   *  lib/cards/nickname.ts frameDrawsNickname): the field's helper says
   *  where the nickname goes, or that this frame prints none. */
  nicknamePrinted?: boolean;
  /** The card's frame draws the BORDERLESS plate (TODO 6.3a): an opt-in
   *  switch under the field while the card has a nickname. `hint` is a
   *  stored card's one line beside a switch its owner never set;
   *  `defaultOn` — a NEW card (or a remix), whose switch turns on by itself
   *  once a nickname is typed (useNicknamePlateFollow) while it names
   *  nothing. */
  nicknamePlateSwitch?: { hint: string | null; defaultOn: boolean } | null;
  /** A NEW card of a layout kind that draws more than one card type (TODO
   *  3b.14, `layoutKindTypeChoices`: an adventure, a flip card): the types
   *  it picks from, and the kind's name for the chip row. Never on an edit
   *  or a remix, whose card type is locked. */
  layoutTypes?: { kindLabel: string; types: readonly CardType[] } | null;
};

export function IdentityPanel({
  revise = false,
  token = false,
  emblem = false,
  dungeon = false,
  nicknamePrinted = false,
  nicknamePlateSwitch = null,
  layoutTypes = null,
}: IdentityPanelProps) {
  const {
    register,
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const nickname = useWatch({ control, name: "nickname" });
  const nicknamePlate = useWatch({ control, name: "frame_style.nicknamePlate" });
  const cardType = useWatch({ control, name: "card_type" });
  const subtypesText = useWatch({ control, name: "subtypes_text" }) ?? "";
  // The creator form's memory of the words a pick wrote (Room PR 2c: the
  // Room kind's "Room"); null outside a creator form.
  const borrowedSeeds = useProvidedBorrowedWordSeeds();
  // A revise's Subtypes field is read-only — offered only while there are
  // words to style (an empty locked field would hold nothing to select).
  const lockedSubtypes = revise && subtypesText.trim() !== "";

  return (
    <>
      {/* Required-ness is enforced by the form resolver
            (lib/creator/form-schema.ts) — register-level rules are
            ignored once a resolver is set. The field is a view of the
            name's words and its italic twin (MarkupTwinField), with the
            Italic button beside it. */}
      <MarkupTwinField
        label="Title"
        // On a card with Face tabs the label reads "Front face — Title".
        showFace
        helper={
          emblem
            ? "The planeswalker the emblem comes from — its name prints in the title bar."
            : dungeon
              ? "The dungeon's name — it prints in the title bar, in small capitals. It also becomes the card's web address."
              : "The card's name. It also becomes the card's web address."
        }
        error={errors.title?.message}
        paths={{ text: "title", twin: "title_markup" }}
        kind="name"
        placeholder={emblem ? "Kaito, Cunning Infiltrator" : dungeon ? "The Drowned Archive" : "Emberbound Wyrm"}
        className={inputClass(Boolean(errors.title))}
      />

      {/* The nickname (TODO 6.3): a flavour name printed in the title bar
          with the card's own name in small type under it, as Universes
          Beyond printings do. Folded away until it holds a value — never on
          an emblem, which prints its walker's name. */}
      {emblem || dungeon ? null : (
        <MoreOptions
          summary="More options — nickname"
          openWhen={Boolean(errors.nickname)}
          expandWhen={Boolean(nickname?.trim())}
        >
          <FieldGroup
            label="Nickname"
            helper={nicknameHelper({ printed: nicknamePrinted, plate: nicknamePlateSwitch, switchValue: nicknamePlate, named: Boolean(nickname?.trim()) })}
            error={errors.nickname?.message}
          >
            <input
              {...register("nickname")}
              placeholder="Wakandan War Panther"
              className={inputClass(Boolean(errors.nickname))}
              autoComplete="off"
            />
          </FieldGroup>
          {/* The borderless nickname plate's switch (TODO 6.3a): opt-in per
              card, shown while the card has a nickname to print. */}
          {nicknamePlateSwitch && nickname?.trim() ? (
            <SwitchRow
              anatomy="nicknamePlate"
              on={nicknamePlate === true}
              hint={nicknamePlate === true ? null : nicknamePlateSwitch.hint}
              onToggle={(next) => setValue("frame_style.nicknamePlate", next, { shouldDirty: true })}
            />
          ) : null}
        </MoreOptions>
      )}

      {/* Card type now lives on the Kind step (step 1) — the kind IS the
          type choice, and routing every type change through planKindChange
          is what makes silent frame overrides impossible. A layout kind
          whose frame draws more than one card type (TODO 3b.14: an
          adventure — a WOE Virtue is an Enchantment — or a flip card) picks
          it here: the frame and the kind stay, the type line, the P/T
          inputs and the type words follow the card type. */}
      {layoutTypes && !revise ? (
        <FieldGroup
          kind="control"
          label="Card type"
          helper={`The ${layoutTypes.kindLabel} frame stays — the card type sets the type line and whether the card has power and toughness.`}
          error={errors.card_type?.message}
        >
          {(aria) => (
            <ChipGroup
              ariaLabel={`${layoutTypes.kindLabel} card type`}
              ariaDescribedBy={aria["aria-describedby"]}
              layout="grid-3"
              size="md"
              value={(cardType || layoutTypes.types[0]) as CardType}
              onChange={(next) => setValue("card_type", next, { shouldDirty: true })}
              options={CARD_TYPE_OPTIONS.filter((option) => layoutTypes.types.includes(option.value))}
            />
          )}
        </FieldGroup>
      ) : null}

      {/* Quick path stops here: a title makes a real card. Everything below
          is detail control. */}
      {/* The type line (TODO 3b.16): its words left of the dash are ONE
          field, pre-filled with the card type's word — primary, never
          folded away. An emblem's line is fixed ("Emblem"); only its
          optional subtype is offered. On an edit or a remix the card's type
          words and subtypes are locked (LockedSummary): the field then
          changes the PRINTED words alone. */}
      {dungeon ? null : emblem ? (
        revise && !lockedSubtypes ? null : (
        <MoreOptions
          summary="More options — subtype"
          openWhen={Boolean(errors.subtypes_text)}
          expandWhen={lockedSubtypes}
        >
          <MarkupTwinField
            label="Subtype"
            helper={
              lockedSubtypes
                ? LOCKED_SUBTYPES_HELPER
                : "Optional — prints “Emblem — Kaito”, the 2014–19 style. Leave it empty for today’s “Emblem”."
            }
            error={errors.subtypes_text?.message}
            paths={{ text: "subtypes_text", twin: "subtypes_markup" }}
            kind="subtypes"
            locked={lockedSubtypes}
            placeholder="Kaito"
            className={lockedClass(inputClass(Boolean(errors.subtypes_text)), lockedSubtypes)}
          />
        </MoreOptions>
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2" data-testid="type-line-fields">
          <TypesField
            printedOnly={revise}
            token={token}
            label={revise ? "Type line" : "Types"}
            placeholder={token ? "Creature" : undefined}
          />
          {revise && !lockedSubtypes ? null : (
            <MarkupTwinField
              label="Subtypes"
              helper={lockedSubtypes ? LOCKED_SUBTYPES_HELPER : "After the dash. Comma-separated, up to 10 — e.g. Goblin, Wizard."}
              error={errors.subtypes_text?.message}
              paths={{ text: "subtypes_text", twin: "subtypes_markup" }}
              kind="subtypes"
              locked={lockedSubtypes}
              // Typed by hand, the subtypes are the maker's: a kind's "Room"
              // kept or typed here never comes out again (Room PR 2c).
              onTyped={() => borrowedSeeds?.forgetSubtypes()}
              placeholder="Dragon, Elder"
              className={lockedClass(inputClass(Boolean(errors.subtypes_text)), lockedSubtypes)}
            />
          )}
        </div>
      )}
    </>
  );
}

/** The read-only Subtypes field's note on an edit or a remix (TODO 6.31
 *  follow-up): what can change there, and how. */
export const LOCKED_SUBTYPES_HELPER =
  "The words stay as they are. Select some and press Italic (Ctrl+I / ⌘I) to set them in italic, or again to set them upright.";

/** A locked field's look: the input's, on the locked summary's ground. */
function lockedClass(base: string, locked: boolean): string {
  return locked ? cn(base, "bg-elevated/30") : base;
}

/** The Nickname field's words — true in every state of the frame and its
 *  switch (TODO 6.3a): a frame that always prints it (6.3); the borderless
 *  plate on, or about to turn on by itself (a new card's default, once a
 *  nickname is typed); the plate off, with or without a nickname to switch
 *  it on for (the switch shows only with one); a frame with no plate. */
export function nicknameHelper({
  printed,
  plate,
  switchValue,
  named,
  face = "front",
  unbodied = false,
}: {
  printed: boolean;
  plate: { defaultOn: boolean } | null;
  switchValue: unknown;
  named: boolean;
  /** A double-faced card's BACK face's own nickname (TODO 6.3b): its own
   *  words — the face's title bar, the card's one switch, and never
   *  "searchable" (the gallery's search reads the front's). */
  face?: "front" | "back";
  /** The back has no body of its own (its colour or shape is not published
   *  on a back frame): the save keeps no nickname there. */
  unbodied?: boolean;
}): string {
  const plateOn = plate !== null && (switchValue === true || (switchValue === undefined && plate.defaultOn));
  if (face === "back" && unbodied) {
    return "The back face has no frame of its own here, so its nickname isn't kept: it is left out when the card saves.";
  }
  if (face === "back") {
    if (printed || plateOn) {
      return "Optional — prints in the back face's title bar, with its name in small type under it. The name stays the face's name everywhere else.";
    }
    if (plate) {
      return named
        ? "Optional — the nickname plate is off, so the back face shows its name. Switch it on below to print it — one switch for the card's two faces. The nickname is kept and shown on the card's page."
        : "Optional — the back face's frame can print a nickname on its plate: type one, then switch the plate on below. The nickname is kept and shown on the card's page.";
    }
    return "Optional — the back face's frame doesn't print a nickname, so it shows its name. The nickname is kept and shown on the card's page.";
  }
  if (printed || plateOn) {
    return "Optional — prints in the title bar, with the card's name in small type under it (Universes Beyond style). The name stays the card's name everywhere else.";
  }
  if (plate) {
    return named
      ? "Optional — the nickname plate is off, so the card shows its name. Switch it on below to print the nickname. The nickname is kept, searchable and shown on the card's page."
      : "Optional — this frame can print a nickname on its plate: type one, then switch the plate on below. The nickname is kept, searchable and shown on the card's page.";
  }
  return "Optional — this frame doesn't print a nickname, so the card shows its name. The nickname is kept, searchable and shown on the card's page.";
}
