import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { IMPORT_FINGERPRINT_FIELDS } from "@/lib/cards/import-fingerprint";
import { isExactCopyOfImport, type ExactCopyCard } from "@/lib/cards/exact-copy";

// ---------------------------------------------------------------------------
// The read behind "which of these cards are still exactly the real card"
// (lib/cards/exact-copy.ts) for a surface that holds only ids: My Cards'
// bulk publish and the hourly sweep. Only rows with a stored fingerprint can
// be one, so the read asks for those alone, with every column the
// fingerprint covers. Works with the session client (RLS: the caller's own
// cards) or the service role.
// ---------------------------------------------------------------------------

/** The columns the exact-copy judgment reads, besides what a caller adds. */
export const EXACT_COPY_COLUMNS: readonly string[] = [
  "id",
  "import_scryfall_id",
  "import_fingerprint",
  ...IMPORT_FINGERPRINT_FIELDS,
];

/**
 * Runs a read of EXACT_COPY_COLUMNS (and `extra`): `run` is given the
 * columns and, only while the database answers that one of LATE_COLUMNS
 * does not exist (42703: italic text's twins on a database migration 0219
 * has not reached yet — the bake's reads do the same, lib/cards/
 * bake-select.ts), is run again without it, each at most once. An absent
 * column is NOTHING to the judgment (the fingerprint reads it as null —
 * what such a database holds): without this every such read failed, the
 * bulk publish let an exact copy go public and the hourly sweep threw.
 */
/** The fingerprinted columns a database may not have yet (migration 0219's
 *  twins); remove them once 0219 is on production and dev. */
const LATE_COLUMNS = ["title_markup", "printed_subtypes"] as const;

function missingLateColumn(error: { code?: string | null; message?: string | null } | null): string | null {
  if (error?.code !== "42703") return null;
  return LATE_COLUMNS.find((column) => (error.message ?? "").includes(column)) ?? null;
}

export async function selectExactCopyColumns<R extends { error: { code?: string | null; message?: string | null } | null }>(
  extra: readonly string[],
  run: (columns: string) => PromiseLike<R>,
): Promise<R> {
  const dropped: string[] = [];
  const columns = () => [...EXACT_COPY_COLUMNS, ...extra].filter((column) => !dropped.includes(column)).join(", ");
  let result = await run(columns());
  for (;;) {
    const missing = missingLateColumn(result.error);
    if (!missing || dropped.includes(missing)) return result;
    dropped.push(missing);
    result = await run(columns());
  }
}

/**
 * The ids among `ids` that are exact copies. A read that fails answers an
 * empty set and logs: a publish is never blocked by it, and the hourly sweep
 * moves any public exact copy that slipped through to unlisted.
 */
export async function readExactCopyIds(
  supabase: Pick<SupabaseClient<Database>, "from">,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data, error } = await selectExactCopyColumns([], (columns) =>
    supabase.from("cards").select(columns).in("id", [...ids]).not("import_fingerprint", "is", null),
  );
  if (error) {
    console.warn("[exact-copy] read failed; nothing held back:", error.message);
    return new Set();
  }
  return new Set(
    ((data ?? []) as unknown as Array<ExactCopyCard & { id: string }>).filter(isExactCopyOfImport).map((row) => row.id),
  );
}
