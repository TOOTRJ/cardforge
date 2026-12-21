// ---------------------------------------------------------------------------
// The walker box's two heights, keyed by TEMPLATE (TODO 5.13a; frames plan
// 4.33 for the borderless walker, owner Q5 of the double-faced walker round
// 2026-12-05 for the double-faced bodies).
//
// A planeswalker prints its ability rows in a regular box or, for FOUR
// printed rows or more, a TALL one (Card Conjurer's 'Tall' masters: the type
// bar and the window's top moved up). The two heights of one frame are
// TWINS: never a choice of their own — the rows pick (walkerRowsTwinFor):
//
//   • m15pw ↔ m15pwtall (TODO 4.7's tall walker),
//     m15borderlesspw ↔ m15borderlesspwtall (4.33) and
//     tarkirghostfirepw ↔ tarkirghostfirepwtall (4.5b b3): the planeswalker kind's
//     front — the creator, the import, the import chooser and the AI's frame
//     pick follow the rows (lib/creator/card-kinds.ts ROW_DRESSES, which
//     reads this table for the kind that wears each regular template);
//   • every walker DOUBLE-FACED body and its tall twin (Q5: "twins for every
//     walker DFC body" — the transform bodies are 5.13b's, the modal ones
//     5.13c's, their tall twins 5.13f's): a back body is no card's template
//     and has no kind, so the table is keyed by template, and the server's
//     back gate moves a STORED back body onto its twin when the back's rows
//     say so — the one exception to "the stored body wins"
//     (lib/cards/dfc-gate.ts resolveDfcBackFace). None is declared yet: the
//     gate's exception has nothing to act on until 5.13f.
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { resolveLoyaltyRows } from "@/lib/cards/face-content";
import type { FaceContent, FrameTemplate } from "@/types/card";

/** The printed rows from which a walker wears the tall box. */
export const TALL_WALKER_MIN_ROWS = 4;

/** Regular → tall, every walker frame with two heights. */
export const WALKER_ROW_TWINS: Readonly<Partial<Record<FrameTemplate, FrameTemplate>>> = {
  // The bordered walker's tall box (TODO 4.7's tall walker, the
  // prerequisite of 5.13f): an addition — a NEW walker follows its rows
  // onto it where it is verified in the card's colour; a stored one keeps
  // its frame (lib/creator/edit-frame-follow.ts: a stored frame its stored
  // rows don't pick is a pick).
  m15pw: "m15pwtall",
  m15borderlesspw: "m15borderlesspwtall",
  // The Tarkir ghostfire walker (TODO 4.5b b3): MSE's two drawings, the
  // tall one TDM #399 / #401's (a static run over three loyalty rows).
  tarkirghostfirepw: "tarkirghostfirepwtall",
};

/** The ability rows a planeswalker PRINTS: one per loyalty ability, and one
 *  for each run of static abilities (the prints set consecutive statics in
 *  one row). The abilities are the renderers' own (resolveLoyaltyRows: the
 *  structured rows when there are any, else a line of the rules text each);
 *  `editorRows` are the creator's row editor (liveFaceContent: the rows with
 *  text, when there are any). A back face (no face_content, owner Q4) is
 *  counted from its rules text. */
export function walkerRowCount(input: {
  faceContent?: FaceContent | null;
  rulesText?: string | null;
  editorRows?: readonly { cost?: string | null; text: string }[] | null;
}): number {
  const edited = (input.editorRows ?? []).filter((row) => row.text.trim());
  const abilities =
    edited.length > 0
      ? edited.map((row) => ({ cost: row.cost?.trim() ? row.cost : null }))
      : resolveLoyaltyRows(input.faceContent, input.rulesText);
  let rows = 0;
  let inStatics = false;
  for (const ability of abilities) {
    const isStatic = !ability.cost;
    if (!isStatic || !inStatics) rows += 1;
    inStatics = isStatic;
  }
  return rows;
}

/** The two heights `template` belongs to, or null when it has no twin. */
export function walkerRowTwinsOf(
  template: FrameTemplate | string | null | undefined,
): { regular: FrameTemplate; tall: FrameTemplate } | null {
  if (!template) return null;
  for (const [regular, tall] of Object.entries(WALKER_ROW_TWINS) as [FrameTemplate, FrameTemplate][]) {
    if (template === regular || template === tall) return { regular, tall };
  }
  return null;
}

/** The regular height of a twin (the tall one → its regular twin); any
 *  other template as it is — what "the same body" compares. */
export function walkerRowTwinBase(template: FrameTemplate): FrameTemplate {
  return walkerRowTwinsOf(template)?.regular ?? template;
}

/** The height `rows` printed rows pick for a frame with twins: the tall one
 *  from TALL_WALKER_MIN_ROWS, else the regular one; any other template as it
 *  is. */
export function walkerRowsTwinFor(template: FrameTemplate, rows: number): FrameTemplate {
  const twins = walkerRowTwinsOf(template);
  if (!twins) return template;
  return rows >= TALL_WALKER_MIN_ROWS ? twins.tall : twins.regular;
}
