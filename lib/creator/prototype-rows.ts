// ---------------------------------------------------------------------------
// The Prototype frame's editor rows (TODO 4.7; owner decisions 2026-12-04) —
// the Text step's rules field on a frame whose profile has `prototype`: the
// PROTOTYPE row (its mana cost, power / toughness and print's reminder) and
// the ABILITIES box (every other line). A VIEW of the one `rules_text`
// (lib/cards/prototype.ts): read from the text on every render, and every
// change rewrites ONLY its own part —
//
//   • the row rewrites the Prototype line alone, in Scryfall's shape
//     ("Prototype {1}{W} — 2/2 (…)"), keeping its line end; with no line yet
//     it is written FIRST, as every printing prints it;
//   • the box rewrites every other line, the Prototype line's characters,
//     its line end and its place among the lines kept.
//
// Nothing is written by opening a card. Pure and client-safe.
// ---------------------------------------------------------------------------

import { prototypeCostWidthPx } from "@/lib/cards/prototype-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import {
  PROTOTYPE_PT_VALUE,
  PROTOTYPE_REMINDER,
  prototypeCostFitsBox,
  prototypeBandColors,
  prototypeLinesOf,
  prototypeSpansOf,
  serializePrototypeLine,
  type PrototypeLine,
} from "@/lib/cards/prototype";
import { COLOR_IDENTITY_LABELS, type ColorIdentity } from "@/types/card";

export type PrototypeRows = {
  /** The Prototype line, or null when the text holds none. */
  line: PrototypeLine | null;
  /** Every other line, as the abilities box shows it ("\n" between). */
  rest: string;
};

/** The rows of a rules text. */
export function prototypeRowsOfText(rulesText: string | null | undefined): PrototypeRows {
  const spans = prototypeSpansOf(rulesText);
  const rest = spans.lines
    .filter((_, i) => i !== spans.at)
    .map((l) => l.text)
    .join("\n");
  return { line: spans.line, rest: spans.at === null ? spans.lines.map((l) => l.text).join("\n") : rest };
}

/** The Prototype row's values (each a string the row's inputs hold). */
export type PrototypeRowValues = { cost: string; power: string; toughness: string; reminder: boolean };

export type PrototypeEdit =
  /** The row: the line written from its values — complete values only (a
   *  cost of one symbol or more, a power and a toughness). */
  | { part: "line"; values: PrototypeRowValues }
  /** The abilities box: every other line. */
  | { part: "rest"; text: string };

/** True when the row's values make a Prototype line the grammar reads: a
 *  cost of one symbol or more, and a power and a toughness of a P/T's
 *  characters (digits, X, *, +, −) — never a line the text would no longer
 *  read as one (#863 round 3: "A/2" emptied the row and moved the line into
 *  the box). */
export function prototypeValuesComplete(values: PrototypeRowValues): boolean {
  return /^(\{[^{}]+\})+$/.test(values.cost.trim()) && PROTOTYPE_PT_VALUE.test(values.power.trim()) && PROTOTYPE_PT_VALUE.test(values.toughness.trim());
}

/** The Prototype line the row's values write (Scryfall's shape; print's
 *  reminder when the switch is on). */
export function prototypeLineText(values: PrototypeRowValues): string {
  return serializePrototypeLine({
    cost: values.cost.trim(),
    power: values.power.trim().toUpperCase(),
    toughness: values.toughness.trim().toUpperCase(),
    reminder: values.reminder ? PROTOTYPE_REMINDER : "",
  });
}

/**
 * `rulesText` with one part rewritten (the module's header). A line edit
 * with incomplete values changes nothing (the row keeps them as a draft
 * until they are whole). Returns the text unchanged when the part already
 * reads so.
 */
export function applyPrototypeEdit(rulesText: string, edit: PrototypeEdit): string {
  const spans = prototypeSpansOf(rulesText);
  const lines = spans.lines;
  if (edit.part === "line") {
    if (!prototypeValuesComplete(edit.values)) return rulesText;
    const text = prototypeLineText(edit.values);
    if (spans.at === null) {
      // No line yet: written first, before the rest as it is.
      return rulesText === "" ? text : `${text}\n${rulesText}`;
    }
    if (lines[spans.at]!.text === text) return rulesText;
    return lines.map((l, i) => (i === spans.at ? text : l.text) + l.end).join("");
  }
  // The abilities box.
  if (spans.at === null) return edit.text;
  const own = lines[spans.at]!;
  const before = prototypeRowsOfText(rulesText).rest;
  if (before === edit.text) return rulesText;
  const fresh = edit.text === "" ? [] : edit.text.split("\n");
  // The line keeps its place: after as many of the box's lines as stood
  // before it (all of them, when the box got shorter than that).
  const place = Math.min(spans.at, fresh.length);
  const out = [...fresh.slice(0, place), own.text, ...fresh.slice(place)];
  // Its own line end where it has a line after it ("\n" for the others).
  return out.map((text, i) => text + (i === out.length - 1 ? "" : i === place ? own.end || "\n" : "\n")).join("");
}

/** The anchors a blocked save focuses: the row's cost picker and its power
 *  and toughness inputs (fields of the rules text's step). */
export const PROTOTYPE_COST_ANCHOR = "rules_text.prototype_cost";
export const PROTOTYPE_POWER_ANCHOR = "rules_text.prototype_power";
export const PROTOTYPE_TOUGHNESS_ANCHOR = "rules_text.prototype_toughness";

/** What a prototype's cost may hold on the frame: as wide as print's
 *  longest box holds — its first disc on the box's fill (owner decision 7
 *  covers one to five symbols; lib/cards/prototype.ts
 *  PROTOTYPE_COST_MAX_WIDTH_PX: five symbols with up to two large pips).
 *  The box follows the cost's DRAWN width (prototypeCostBoxFor): a cost of
 *  large pips (hybrid, Phyrexian: wider discs) takes the next box up, and
 *  one too wide for the longest box — six symbols, five with three or more
 *  large pips — would run out of it over the band's text, so it is never
 *  saved (#863 rounds 3–4: the rule is the width, never a count). */
export function prototypeCostFits(cost: string): boolean {
  return prototypeCostFitsBox(prototypeCostWidthPx(cost, getFrameProfile("prototype")));
}

/** What a new or edited card on the Prototype frame is asked before it
 *  saves: its prototype (a mana cost and a power / toughness). */
export const PROTOTYPE_MISSING_PROBLEM = "Give the prototype its mana cost and power / toughness (the Prototype row on the Text step).";
export const PROTOTYPE_COST_MISSING = "Give the prototype its mana cost.";
export const PROTOTYPE_POWER_MISSING = "Give the prototype its power.";
export const PROTOTYPE_TOUGHNESS_MISSING = "Give the prototype its toughness.";
export const PROTOTYPE_COST_TOO_LONG = "This prototype's cost is too wide for print's longest box (five symbols, at most two of them hybrid or Phyrexian) — take a symbol out.";
export const PROTOTYPE_POWER_INVALID = "The prototype's power is a number, X or * (digits, X, *, + or −).";
export const PROTOTYPE_TOUGHNESS_INVALID = "The prototype's toughness is a number, X or * (digits, X, *, + or −).";

/** The row's values while they can't make a line (an emptied cost, power or
 *  toughness), and the text they were typed against: what the row SHOWS. */
export type PrototypeRowDraft = { values: PrototypeRowValues; text: string };

/** The row's draft that still stands for `rulesText` (typed against this
 *  very text) — else null: the row shows the line. */
export function activePrototypeDraft(draft: PrototypeRowDraft | null | undefined, rulesText: string | null | undefined): PrototypeRowValues | null {
  return draft && draft.text === (rulesText ?? "") ? draft.values : null;
}

/** Why a card on the Prototype frame can't be saved, and the field that
 *  needs fixing (the form's message, the focus a blocked save moves to):
 *  a row the maker left incomplete — an emptied cost, power or toughness,
 *  or a power / toughness the line can't hold ("A"), never saved as the
 *  line it no longer shows (#863 rounds 2–3) — a text with no Prototype
 *  line, or a cost too wide for the longest box. Null when it can. */
export function prototypeBlocked(
  rulesText: string | null | undefined,
  draft: PrototypeRowValues | null = null,
): { field: string; message: string } | null {
  if (draft) {
    if (!/^(\{[^{}]+\})+$/.test(draft.cost.trim())) return { field: PROTOTYPE_COST_ANCHOR, message: PROTOTYPE_COST_MISSING };
    if (draft.power.trim() === "") return { field: PROTOTYPE_POWER_ANCHOR, message: PROTOTYPE_POWER_MISSING };
    if (!PROTOTYPE_PT_VALUE.test(draft.power.trim())) return { field: PROTOTYPE_POWER_ANCHOR, message: PROTOTYPE_POWER_INVALID };
    if (draft.toughness.trim() === "") return { field: PROTOTYPE_TOUGHNESS_ANCHOR, message: PROTOTYPE_TOUGHNESS_MISSING };
    if (!PROTOTYPE_PT_VALUE.test(draft.toughness.trim())) return { field: PROTOTYPE_TOUGHNESS_ANCHOR, message: PROTOTYPE_TOUGHNESS_INVALID };
  }
  const line = prototypeSpansOf(rulesText).line;
  if (!line) return { field: PROTOTYPE_COST_ANCHOR, message: PROTOTYPE_MISSING_PROBLEM };
  if (!prototypeCostFits(line.cost)) return { field: PROTOTYPE_COST_ANCHOR, message: PROTOTYPE_COST_TOO_LONG };
  return null;
}

/** The colour a prototype's cost gives its band (lib/cards/prototype.ts
 *  prototypeBandColors), as the card's colour: [] when the cost names none. */
export function prototypeColorsOfText(rulesText: string | null | undefined): ColorIdentity[] {
  const line = prototypeSpansOf(rulesText).line;
  return line ? prototypeBandColors(line.cost) : [];
}

/** Why the card's colour is not its band's (the editor's note): an EDIT
 *  or a REMIX keeps the colour the card was made in; on a NEW card the
 *  maker PICKED another on the Card step, or the frame isn't verified in the
 *  cost's colour (the follow never moves a card there). */
export type PrototypeColorNoteReason = "edit" | "remix" | "picked" | "unverified";

/** The note the editor shows when the prototype's cost names another colour
 *  than the card's (owner decision 4) — or null when they agree. */
export function prototypeColorNote(
  rulesText: string | null | undefined,
  colorIdentity: readonly ColorIdentity[] | null | undefined,
  reason: PrototypeColorNoteReason = "edit",
): string | null {
  const wanted = prototypeColorsOfText(rulesText);
  if (wanted.length === 0) return null;
  const current = [...(colorIdentity ?? [])];
  const same = wanted.length === current.length && wanted.every((c) => current.includes(c));
  if (same) return null;
  const name = (colors: readonly ColorIdentity[]) => (colors.map((c) => COLOR_IDENTITY_LABELS[c] ?? c).join(" / ") || "no colour").toLowerCase();
  const lead = `This prototype's cost is ${name(wanted)}, but the band stays ${name(current)}`;
  switch (reason) {
    case "remix":
      return `${lead}: a remix keeps the colour of the card it was made from.`;
    case "picked":
      return `${lead}: the colour you picked on the Card step.`;
    case "unverified":
      return `${lead}: the Prototype frame isn't verified in ${name(wanted)} yet.`;
    default:
      return `${lead}: an edit keeps the colour the card was made in.`;
  }
}

/** The lines a text holds beyond its first Prototype line that read as
 *  Prototype lines too (they stay in the box as typed). */
export function extraPrototypeLines(rulesText: string | null | undefined): string[] {
  const spans = prototypeSpansOf(rulesText);
  if (spans.at === null) return [];
  return prototypeLinesOf(rulesText ?? "")
    .filter((l, i) => i !== spans.at && prototypeSpansOf(l.text).line !== null)
    .map((l) => l.text);
}
