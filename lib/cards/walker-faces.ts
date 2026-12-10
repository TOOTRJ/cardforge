import { SAVABLE_DFC_ICON_FAMILY_VALUES, type DfcIconFamily } from "@/types/card";

// ---------------------------------------------------------------------------
// Whether a SAVE takes a planeswalker FACE of a double-faced card — the
// server's twin of the creator's WALKER_FACES_IN_CREATOR (lib/cards/dfc.ts).
// The transform walker bodies exist since TODO 5.13b, the modal ones since
// 5.13c; their editor is 5.13d (the front's rows keyed by the face type, the
// back's loyalty and its row view of its rules text), which turned BOTH flags
// on together: a walker face the server admits is one the creator can open,
// edit and save again. One flag, never one without the other
// (tests/unit/cards/dfc-walker-open.test.ts: the crafted saves through the
// real actions).
// ---------------------------------------------------------------------------

/** On since the walker face's editor (TODO 5.13d), with
 *  WALKER_FACES_IN_CREATOR. */
export const WALKER_FACES_SAVABLE: boolean = true;

/** The icon families a SAVE takes (lib/validation/card.ts `dfcIcon`) and the
 *  save-side readers read (the gate's dfcFamilyOf, the anatomy normalizer,
 *  a remix's kept switches, the creator, the AI): every family a back body
 *  exists for — the spark, a walker back's alone (owner Q3), only while
 *  walker faces are savable. What a face DRAWS reads every family a body
 *  exists for (SAVABLE_DFC_ICON_FAMILY_VALUES, lib/cards/faces.ts
 *  dfcIconOf): a stored "spark" draws the spark since 5.13b. */
export const SAVED_DFC_ICON_FAMILY_VALUES: readonly DfcIconFamily[] = WALKER_FACES_SAVABLE
  ? SAVABLE_DFC_ICON_FAMILY_VALUES
  : SAVABLE_DFC_ICON_FAMILY_VALUES.filter((family) => family !== "spark");
