"use client";

// The second part of a one-picture two-part card, per step (TODO 5.14, Face
// tabs part 2): a split card's right half, an aftermath card's sideways
// half, an adventure's spell, a flip card's other side.
//
// Until part 2 the whole second part was ONE panel (`LayoutPanel`) inside
// the Identity step's "More options — artist credit & right half" fold.
// With the switch ("Left half | Right half") each of its fields sits on the
// step its first-part twin sits on, in the same order, shown while the
// second tab is selected:
//
//   Identity step   SecondPartIdentityFields — name, card type, Types,
//                   Subtypes, artwork + positioner, artist credit, Clear
//   Text & stats    SecondPartCostField, SecondPartRulesField,
//                   SecondPartFlavorField, SecondPartStatsFields
//
// Every field writes the SAME form path as before (`back_face.*`) with the
// same control — nothing about what is stored, sent or drawn changes; the
// fields only moved (tests/unit/components/creator-face-tabs-payload.test.tsx
// replays saves recorded on `origin/main`).
//
// A field the card NEVER DRAWS for the second part is hidden while it is
// empty and shown whenever it holds a value (owner round 52, 2026-10-13;
// the rule and what "never drawn" means per frame:
// lib/creator/second-part-fields.ts — `shown`, from the form's
// useSecondPartFields): loyalty, defense, flavour text and the artist
// credit on every second part; power / toughness where the frame has no
// plate for the part (split, aftermath, adventure — a flip side has one);
// the art box where the part has no picture of its own (flip, adventure).
// A hidden field is not rendered at all — no label, no helper, nothing to
// tab to — and the form keeps its (empty) value, so a save sends what it
// always sent. A stored value is shown, editable and round-trips.
//
// A second part's card type picks no frame and no colour (the card's are
// shared by both parts), so — unlike a double-faced back's — it is not
// structure: it stays editable on an edit, and its chips stand on the
// Identity step above the type line they feed.

import { TypesField } from "@/components/creator/types-field";
import { FlavorMarkupField, MarkupTwinField } from "@/components/creator/markup-fields";
import { Controller, useController, useFormContext, useWatch } from "react-hook-form";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { parseSubtypes } from "@/lib/creator/card-fields";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/chip-group";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { FuseBarNote } from "@/components/creator/fuse-bar-note";
import { useRoomReminderNote } from "@/components/creator/room-reminder-note";
import {
  PipTextEditor,
  type PipTextEditorHandle,
} from "@/components/creator/pip-text-editor";
import { ArtUploader } from "@/components/creator/art-uploader";
import { RealCardArtButton } from "@/components/creator/real-card-art-dialog";
import {
  CARD_TYPE_OPTIONS,
  FieldGroup,
  MoreOptions,
  inputClass,
  joinIds,
  textareaClass,
} from "@/components/creator/field-group";
import {
  EMPTY_BACK_FACE,
  type BackFaceFormValues,
  type FormValues,
} from "@/lib/creator/form-types";
import { SECOND_FACE_NAME_HINT } from "@/lib/cards/second-face-name";
import type { ArtWindow } from "@/lib/cards/art-positioner-window";
import { secondPartFieldName, type SecondPartWords } from "@/lib/creator/second-part";
import { EVERY_SECOND_PART_UNIT, type SecondPartShown } from "@/lib/creator/second-part-fields";
import { PtNotDrawnNote, usePtNotDrawnNoteId } from "@/components/creator/pt-not-drawn-note";
import { FLAVOR_MARKUP_HINT } from "@/lib/cards/flavor-markup";

/** Under a second part's art box on a frame that gives the part no picture
 *  of its own (a flip card: one picture, between the two sides). */
export const secondPartArtNotDrawnNote = (partWords: SecondPartWords) =>
  `This card has one picture, shared by ${partWords.both} — artwork set here is saved with the card but not drawn on it.`;

// (No "second part is switched off" state — TODO 3b.11. A frame that paints
// a second part always has it on: the form's own effect sets
// `has_back_face` the moment such a frame is current, and every path that
// switches it off leaves the frame too, so the old empty card with its "Add
// the right half" button could never be seen.)

// ---------------------------------------------------------------------------
// Identity step.
// ---------------------------------------------------------------------------

type SecondPartIdentityFieldsProps = {
  userId: string | null;
  /** The second part's own art window (split's other half, aftermath's
   *  sideways window — TODO 3b.13), else the front's: the positioner's
   *  surface. */
  artWindow: ArtWindow;
  /** The Adventure frame: the name field's helper says "adventure spell". */
  isAdventureFrame: boolean;
  /** False where the frame gives the part no picture of its own (a flip
   *  card, an adventure): its art box shows only while it holds a picture
   *  (`shown.art`), with one line saying the picture is not drawn. */
  ownArt: boolean;
  /** The card prints ONE type line for both parts (the Room's shared bar,
   *  TODO 4.27: FrameProfile.secondFace.sharedType): the part shows no type
   *  fields — its type is the first part's, derived at the save
   *  (sharedTypeLineOf) — and one line says the first part's prints. */
  sharedTypeLine?: boolean;
  /** Which never-drawn fields are on screen (the art box, the artist
   *  credit) — lib/creator/second-part-fields.ts. */
  shown?: SecondPartShown;
  partWords: SecondPartWords;
  /** What "Clear" leaves behind: a blank part typed for the card's kind
   *  (a split half is an instant, not a creature — TODO 3b.8). */
  blankSecondFace?: BackFaceFormValues;
  /** Shown between the type line and the artwork, where the first part's
   *  tab shows the card's printed-pieces switches (the crown is the
   *  card's). */
  afterTypeLine?: React.ReactNode;
};

/** The second part's name, card type, type line, artwork and artist — the
 *  Identity step's fields, in the first part's order. */
export function SecondPartIdentityFields({
  userId,
  artWindow,
  isAdventureFrame,
  ownArt,
  sharedTypeLine = false,
  shown = EVERY_SECOND_PART_UNIT,
  partWords,
  blankSecondFace = EMPTY_BACK_FACE,
  afterTypeLine,
}: SecondPartIdentityFieldsProps) {
  const {
    register,
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();

  return (
    <>
      {/* Required-ness is enforced by the form resolver
          (lib/creator/form-schema.ts, gated on has_back_face and the
          draft policy in lib/cards/second-face-name.ts) — register-level
          rules are ignored once a resolver is set. The field is a view of
          the name's words and its italic twin (MarkupTwinField). */}
      <MarkupTwinField
        label="Title"
        showFace
        helper={
          isAdventureFrame
            ? `The adventure spell's name (shown on the left page). ${SECOND_FACE_NAME_HINT}`
            : `The name printed on ${partWords.phrase}. ${SECOND_FACE_NAME_HINT}`
        }
        error={errors.back_face?.title?.message}
        paths={{ text: "back_face.title", twin: "back_face.title_markup" }}
        kind="name"
        placeholder={partWords.namePlaceholder}
        className={inputClass(Boolean(errors.back_face?.title))}
      />

      {/* The part's card type: the nine chips, full width (beside another
          field their labels ran into each other — TODO 5.14). None on a
          frame that prints one type line for both parts (the Room): the
          part's type IS the first part's, derived at the save
          (lib/creator/shared-type-line.ts) — one line below says so. */}
      {sharedTypeLine ? null : (
      <FieldGroup kind="control" label="Card type" error={errors.back_face?.card_type?.message}>
        {(aria) => (
          <Controller
            control={control}
            name="back_face.card_type"
            render={({ field }) => (
              <ChipGroup
                ariaLabel={secondPartFieldName(partWords, "card type")}
                ariaDescribedBy={aria["aria-describedby"]}
                ariaInvalid={aria["aria-invalid"]}
                layout="grid-3"
                value={field.value}
                onChange={(next) => field.onChange(next)}
                options={CARD_TYPE_OPTIONS}
              />
            )}
          />
        )}
      </FieldGroup>

      )}

      {sharedTypeLine ? null : (
      <div className="grid gap-4 sm:grid-cols-2" data-testid="second-part-type-line-fields">
        <TypesField face="back" />
        <MarkupTwinField
          label="Subtypes"
          helper="Comma-separated."
          error={errors.back_face?.subtypes_text?.message}
          paths={{ text: "back_face.subtypes_text", twin: "back_face.subtypes_markup" }}
          kind="subtypes"
          placeholder="Human, Wizard"
          className={inputClass(Boolean(errors.back_face?.subtypes_text))}
        />
      </div>
      )}
      {sharedTypeLine ? (
        <p className="text-xs leading-5 text-muted" data-testid="second-part-type-line-shared">
          {`The card prints one type line for ${partWords.both}: the ${partWords.first.toLowerCase()}'s, which the ${partWords.second.toLowerCase()} takes.`}
        </p>
      ) : null}

      {afterTypeLine}

      {/* A part with no picture of its own (a flip side, an adventure's
          spell) has no art box until it holds a picture. */}
      {shown.art ? (
        <>
          {/* The uploader's own heading names the part (no second label). */}
          <div className="flex flex-col gap-1.5" data-testid="second-part-artwork">
            <Controller
              control={control}
              name="back_face.art_url"
              render={({ field: artUrlField }) => (
                <Controller
                  control={control}
                  name="back_face.art_position"
                  render={({ field: artPosField }) => (
                    <ArtUploader
                      userId={userId}
                      artUrl={artUrlField.value}
                      artPosition={artPosField.value}
                      artWindow={artWindow}
                      fieldAnchor="back_face.art_url"
                      heading={`${partWords.second} — Artwork`}
                      primaryPasteTarget={false}
                      actionSlot={
                        // TODO 1.15: a real printing's art on this part
                        // only (its art, position and artist credit).
                        <RealCardArtButton target="back" signedIn={Boolean(userId)} />
                      }
                      onArtChange={({ artUrl, artPosition }) => {
                        // Controller onChange is the single write path —
                        // it updates the value AND dirties the field.
                        artUrlField.onChange(artUrl ?? "");
                        artPosField.onChange(artPosition);
                      }}
                    />
                  )}
                />
              )}
            />
            {errors.back_face?.art_url?.message ? (
              <p role="alert" className="text-xs text-danger">
                {errors.back_face.art_url.message}
              </p>
            ) : null}
            {!ownArt ? (
              <p className="text-xs leading-5 text-muted" data-testid="second-part-art-not-drawn">
                {secondPartArtNotDrawnNote(partWords)}
              </p>
            ) : null}
          </div>
        </>
      ) : null}

      {/* The footer prints the card's artist, never a second part's: the
          fold is here only while the part holds a credit. */}
      {shown.artist ? (
        <>
          <MoreOptions
            summary="More options — artist credit"
            openWhen={Boolean(errors.back_face?.artist_credit)}
          >
            <FieldGroup
              label="Artist credit"
              helper={`Who made ${partWords.phrase}'s artwork?`}
              error={errors.back_face?.artist_credit?.message}
            >
              <input
                {...register("back_face.artist_credit")}
                placeholder="Anya Vale"
                className={inputClass(false)}
                autoComplete="off"
              />
            </FieldGroup>
          </MoreOptions>
        </>
      ) : null}

      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            // The frame paints this part no matter what: the action is
            // "clear the content", never "remove the part" (the form keeps
            // has_back_face on for these frames).
            setValue("back_face", blankSecondFace, { shouldDirty: true });
          }}
        >
          {`Clear ${partWords.phrase}`}
        </Button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Text & stats step.
// ---------------------------------------------------------------------------

export function SecondPartCostField() {
  const {
    control,
    formState: { errors },
  } = useFormContext<FormValues>();
  return (
    // A set of controls (the cost picker): a named group, never a <label>.
    <FieldGroup kind="group" label="Cost" error={errors.back_face?.cost?.message}>
      <Controller
        control={control}
        name="back_face.cost"
        render={({ field }) => <ManaCostPicker value={field.value ?? ""} onChange={field.onChange} />}
      />
    </FieldGroup>
  );
}

export function SecondPartRulesField({
  partWords,
  backRulesTextRef,
  onInsertSymbol,
}: {
  partWords: SecondPartWords;
  /** Hoisted register("back_face.rules_text") — merged with the caret ref. */
  backRulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Caret-preserving symbol insertion into back_face.rules_text. */
  onInsertSymbol: (token: string) => void;
}) {
  const {
    control,
    formState: { errors },
  } = useFormContext<FormValues>();
  const { field: backRulesField } = useController({ control, name: "back_face.rules_text" });
  // The words row (TODO 6.2): this face's own "this …".
  const backType = useWatch({ control, name: "back_face.card_type" });
  const backSubtypes = useWatch({ control, name: "back_face.subtypes_text" });
  // A Room's right door holding the unlock reminder (TODO 4.27's Room
  // follow-up (f)): the left door's note, under this box.
  const roomReminder = useRoomReminderNote("back_face.rules_text");
  return (
    <FieldGroup kind="control" label="Rules text" error={errors.back_face?.rules_text?.message}>
      {(aria) => (
        <div className="flex flex-col gap-2">
          <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReferenceFor(backType, parseSubtypes(backSubtypes ?? ""))} />
          {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
          <SelfNameLiteralNote texts={[backRulesField.value]} />
          <MarkupLiteralNote texts={[backRulesField.value]} />
          {/* The fuse dress (TODO 4.7's fuse, Q3): the same note as the
              first half's — the bar is the card's. */}
          <FuseBarNote />
          <PipTextEditor
            ref={(handle) => {
              backRulesTextRef.current = handle;
              backRulesField.ref(handle);
            }}
            name={backRulesField.name}
            value={backRulesField.value ?? ""}
            onChange={backRulesField.onChange}
            onBlur={backRulesField.onBlur}
            aria-label={secondPartFieldName(partWords, "rules text")}
            aria-describedby={joinIds(aria["aria-describedby"], roomReminder.describedBy)}
            aria-invalid={aria["aria-invalid"]}
            placeholder={partWords.rulesPlaceholder}
            rows={4}
            className={textareaClass(false)}
          />
          {roomReminder.note}
        </div>
      )}
    </FieldGroup>
  );
}

export function SecondPartFlavorField() {
  const {
    formState: { errors },
  } = useFormContext<FormValues>();
  return (
    <FlavorMarkupField
      label="Flavor text"
      error={errors.back_face?.flavor_text?.message}
      helper={FLAVOR_MARKUP_HINT}
      path="back_face.flavor_text"
      placeholder="Optional."
      rows={2}
      className={textareaClass(false)}
    />
  );
}

const STAT_GRID_COLS = ["", "", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"] as const;
const STAT_NOTE_SPAN = ["", "", "sm:col-span-2", "sm:col-span-3", "sm:col-span-4"] as const;

/** The second part's stat inputs: the ones its frame draws (a flip side's
 *  power / toughness) and each one it never draws that holds a value
 *  (`shown` — a stored split half's loyalty). Nothing at all, not an empty
 *  row, when none is shown. */
export function SecondPartStatsFields({ shown = EVERY_SECOND_PART_UNIT }: { shown?: SecondPartShown }) {
  const {
    register,
    formState: { errors },
  } = useFormContext<FormValues>();
  const count = (shown.pt ? 2 : 0) + (shown.loyalty ? 1 : 0) + (shown.defense ? 1 : 0);
  // The "this frame draws no power / toughness" note describes both inputs.
  const ptNoteId = usePtNotDrawnNoteId({ face: "second", onlyWithValue: true });
  if (count === 0) return null;
  const back = errors.back_face;
  return (
    <div className={`grid gap-4 ${STAT_GRID_COLS[count]}`}>
      {shown.pt ? (
        <>
          <FieldGroup label="Power" error={back?.power?.message}>
            <input {...register("back_face.power")} placeholder="3" aria-describedby={ptNoteId} className={inputClass(Boolean(back?.power))} autoComplete="off" />
          </FieldGroup>
          <FieldGroup label="Toughness" error={back?.toughness?.message}>
            <input {...register("back_face.toughness")} placeholder="2" aria-describedby={ptNoteId} className={inputClass(Boolean(back?.toughness))} autoComplete="off" />
          </FieldGroup>
        </>
      ) : null}
      {shown.loyalty ? (
        <FieldGroup label="Loyalty" error={back?.loyalty?.message}>
          <input {...register("back_face.loyalty")} placeholder="—" className={inputClass(Boolean(back?.loyalty))} autoComplete="off" />
        </FieldGroup>
      ) : null}
      {shown.defense ? (
        <FieldGroup label="Defense" error={back?.defense?.message}>
          <input {...register("back_face.defense")} placeholder="—" className={inputClass(Boolean(back?.defense))} autoComplete="off" />
        </FieldGroup>
      ) : null}
      {/* A split or aftermath half has no P/T slot: say so once a number
          is typed (this row isn't gated on the type). */}
      {shown.pt ? <PtNotDrawnNote face="second" onlyWithValue id={ptNoteId} className={STAT_NOTE_SPAN[count]} /> : null}
    </div>
  );
}
