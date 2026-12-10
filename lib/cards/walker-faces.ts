import { SAVABLE_DFC_ICON_FAMILY_VALUES, type DfcIconFamily } from "@/types/card";

// ---------------------------------------------------------------------------
// Whether a SAVE takes a planeswalker FACE of a double-faced card — the
// server's twin of the creator's WALKER_FACES_IN_CREATOR (lib/cards/dfc.ts).
// The transform walker bodies exist since TODO 5.13b and DRAW (the admin
// compare page, the frame preview, the review sheets), but the creator can't
// open a walker face until its editor (5.13d: the chips, the back's loyalty
// and its row view): a card the server admitted would be un-editable and
// un-remixable there. So until 5.13d turns BOTH flags on, every save path —
// create, update, the one-click move, the own-card remix's frame — refuses a
// walker face on any body exactly as main did before 5.13b, in its words,
// and reads a stored `frame_style.dfcIcon: "spark"` (a direct API write) as
// the default family, as main did. One flag; tests turn it on by mocking
// this module (tests/unit/cards/dfc-walker-open.test.ts).
// ---------------------------------------------------------------------------

/** Off until the walker face's editor (TODO 5.13d), which turns it on with
 *  WALKER_FACES_IN_CREATOR. */
export const WALKER_FACES_SAVABLE = false;

/** The icon families a SAVE takes (lib/validation/card.ts `dfcIcon`) and the
 *  save-side readers read (the gate's dfcFamilyOf, the anatomy normalizer,
 *  a remix's kept switches, the creator, the AI): every family a back body
 *  exists for — but the spark, a walker back's alone (owner Q3), only once
 *  walker faces are savable. What a face DRAWS reads every family a body
 *  exists for (SAVABLE_DFC_ICON_FAMILY_VALUES, lib/cards/faces.ts
 *  dfcIconOf): a stored "spark" draws the spark since 5.13b. */
export const SAVED_DFC_ICON_FAMILY_VALUES: readonly DfcIconFamily[] = WALKER_FACES_SAVABLE
  ? SAVABLE_DFC_ICON_FAMILY_VALUES
  : SAVABLE_DFC_ICON_FAMILY_VALUES.filter((family) => family !== "spark");
