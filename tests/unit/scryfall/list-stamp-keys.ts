// ---------------------------------------------------------------------------
// The List's stamp's keys (TODO 4.76) in an import / remix / plan outcome:
// `printed_list_stamp` on a `plst` printing's import patch, `listStamp` on
// the frame style it lands with. A test that holds outcomes to a recording
// made on origin/main BEFORE the stamp (the "*-main" fixtures) takes them
// out first — what they add is list-stamp-landings-main.test.ts's to hold
// (only a plst printing carries them, and nothing else moves).
// ---------------------------------------------------------------------------

export const LIST_STAMP_KEYS: ReadonlySet<string> = new Set(["printed_list_stamp", "listStamp"]);

/** A deep copy of `value` with every List-stamp key taken out. */
export function withoutListStampKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutListStampKeys) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !LIST_STAMP_KEYS.has(key))
        .map(([key, v]) => [key, withoutListStampKeys(v)]),
    ) as T;
  }
  return value;
}
