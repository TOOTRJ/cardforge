"use client";

// The words a borrowed frame wrote (TODO 1.7 / 4.7; owner decision 3, Round
// 56, 2026-10-13). A frame a creature or an artifact BORROWS dresses the
// card as another type too — the artifact frame an Artifact Creature, the
// Nyx frame an Enchantment Creature / Artifact — so picking one on a card
// whose type words don't say that word WRITES it into the supertype
// (card-setup-panel.tsx). The word is the frame's: once the card leaves the
// frame that wrote it (Standard, another variation, another kind, a colour
// the frame isn't verified in) it comes out again.
//
// This is the memory of WHICH words a frame pick wrote, kept by the creator
// form — not by the Card step's panel, which unmounts on a step change and
// used to forget (the word then stayed for good). Three rules:
//   • only a word a frame pick wrote is ever removed, and only once — a
//     word that was there before the pick is the maker's and is never
//     touched;
//   • a word the maker types or keeps BY HAND is theirs from then on: any
//     edit of the front face's Types field forgets every word remembered
//     here (the field then says what the maker wants it to say);
//   • another card forgets too — an import, an AI fill or an idea that
//     writes the type words, Start over, a reset — so a memory can never
//     reach into a card it was not made on.
// A NEW card only: an edit or a remix has no Card step (the type words are
// locked), so nothing is ever remembered there and nothing is ever removed.
// It is not form state and never travels with a save.
//
// Its SUBTYPE twin (Room PR 2c, owner decision 5 of 2026-12-02): a kind
// whose every printing says one subtype writes it on a new card of its own —
// the Room kind's "Room" (kindSubtypeWord) — and the same three rules hold
// for the Subtypes field: the word comes out when the card leaves the kind,
// only if the pick wrote it (a "Room" that was there before the pick, or an
// imported Room's own, is never touched); a hand edit of the front face's
// Subtypes field makes its words the maker's (forgetSubtypes); another card
// forgets both halves (forget).

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import {
  borrowedTypeWord,
  kindSubtypeWord,
  kindTypeWord,
  withoutSubtypeWord,
  withoutTypeWord,
  type BorrowedTypeWord,
  type CardKind,
  type KindSubtypeWord,
} from "@/lib/creator/card-kinds";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { subtypesTwinAfter } from "@/lib/creator/markup-fields";
import { DEFAULT_FRAME_TEMPLATE, type FrameTemplate } from "@/types/card";
import type { FormValues } from "@/lib/creator/form-types";

export type BorrowedWordSeeds = {
  /** A frame pick wrote `word` into the type words. */
  seed: (word: BorrowedTypeWord) => void;
  /** The remembered words the card no longer wears a frame for, now that
   *  it is `kind` on `template` — forgotten as they are returned. */
  leave: (kind: CardKind, template: FrameTemplate) => BorrowedTypeWord[];
  /** Nothing is the frame's or the kind's any more (another card): both
   *  halves forgotten. */
  forget: () => void;
  /** The type words are the maker's (a hand edit of the Types field): the
   *  supertype half forgotten, the subtype twin kept. */
  forgetTypeWords: () => void;
  /** The words remembered (tests). */
  words: () => BorrowedTypeWord[];
  /** The subtype twin (Room PR 2c): a kind's pick wrote `word` into the
   *  subtypes. */
  seedSubtype: (word: KindSubtypeWord) => void;
  /** The remembered subtypes the card no longer is the kind for, now that
   *  it is `kind` — forgotten as they are returned. */
  leaveSubtypes: (kind: CardKind) => KindSubtypeWord[];
  /** The subtypes are the maker's (a hand edit of the Subtypes field). */
  forgetSubtypes: () => void;
  /** The subtypes remembered (tests). */
  subtypeWords: () => KindSubtypeWord[];
};

/** The memory itself. Pure but for its own sets. */
export function createBorrowedWordSeeds(): BorrowedWordSeeds {
  const seeded = new Set<BorrowedTypeWord>();
  const seededSubtypes = new Set<KindSubtypeWord>();
  return {
    seed: (word) => {
      seeded.add(word);
    },
    leave: (kind, template) => {
      if (seeded.size === 0) return [];
      // (…and the word a KIND writes — the Prototype kind's "Artifact",
      // kindTypeWord — stays while the card is that kind.)
      const wearing = [borrowedTypeWord(kind, template), kindTypeWord(kind)];
      const left = [...seeded].filter((word) => !wearing.includes(word));
      for (const word of left) seeded.delete(word);
      return left;
    },
    forget: () => {
      seeded.clear();
      seededSubtypes.clear();
    },
    forgetTypeWords: () => seeded.clear(),
    words: () => [...seeded],
    seedSubtype: (word) => {
      seededSubtypes.add(word);
    },
    leaveSubtypes: (kind) => {
      if (seededSubtypes.size === 0) return [];
      const wearing = kindSubtypeWord(kind);
      const left = [...seededSubtypes].filter((word) => word !== wearing);
      for (const word of left) seededSubtypes.delete(word);
      return left;
    },
    forgetSubtypes: () => seededSubtypes.clear(),
    subtypeWords: () => [...seededSubtypes],
  };
}

const BorrowedWordSeedsContext = createContext<BorrowedWordSeeds | null>(null);

/** The creator form hands its memory to the Card step's panel and to the
 *  Types field. */
export const BorrowedWordSeedsProvider = BorrowedWordSeedsContext.Provider;

/** The form's memory, or null outside a creator form. */
export function useProvidedBorrowedWordSeeds(): BorrowedWordSeeds | null {
  return useContext(BorrowedWordSeedsContext);
}

/**
 * Owns a memory: takes a remembered word out of the supertype when the card
 * leaves the frame that wrote it — and a remembered subtype out of the
 * subtypes when it leaves the kind that wrote it (Room PR 2c). `enabled`
 * false (a panel under a form that owns one already; an edit or a remix)
 * keeps the hook inert.
 */
export function useBorrowedWordSeedsOwner(
  { getValues, setValue }: Pick<UseFormReturn<FormValues>, "getValues" | "setValue">,
  input: {
    kind: CardKind;
    template: string | null | undefined;
    enabled: boolean;
    /** Told the supertype a leave wrote, just before it is written: a word
     *  change a FRAME PICK made, which the creator's word follows don't
     *  read as the maker's typing (the snow follow, #849). */
    onLeave?: (supertype: string) => void;
  },
): BorrowedWordSeeds {
  const { kind, template, enabled, onLeave } = input;
  const [seeds] = useState(createBorrowedWordSeeds);
  // The latest callback, read when a leave happens (never an effect dep).
  const onLeaveRef = useRef(onLeave);
  useEffect(() => {
    onLeaveRef.current = onLeave;
  }, [onLeave]);
  useEffect(() => {
    if (!enabled) return;
    const left = seeds.leave(kind, normalizeFrameTemplate((template ?? DEFAULT_FRAME_TEMPLATE) as FrameTemplate));
    if (left.length === 0) return;
    const before = getValues("supertype") ?? "";
    const next = left.reduce<string>((acc, word) => withoutTypeWord(acc, word), before);
    if (next === before) return;
    onLeaveRef.current?.(next);
    setValue("supertype", next, { shouldDirty: true });
  }, [seeds, enabled, kind, template, getValues, setValue]);
  // The subtype twin (Room PR 2c): the Room kind's "Room" leaves with it.
  useEffect(() => {
    if (!enabled) return;
    const left = seeds.leaveSubtypes(kind);
    if (left.length === 0) return;
    const before = getValues("subtypes_text") ?? "";
    const change = (text: string) => left.reduce<string>((acc, word) => withoutSubtypeWord(acc, word), text);
    const next = change(before);
    if (next === before) return;
    // The styled twin follows (the maker's italic subtypes stay theirs).
    const twin = subtypesTwinAfter(before, getValues("subtypes_markup"), change);
    setValue("subtypes_text", next, { shouldDirty: true });
    if (twin !== null) setValue("subtypes_markup", twin, { shouldDirty: true });
  }, [seeds, enabled, kind, getValues, setValue]);
  return seeds;
}
