// ---------------------------------------------------------------------------
// A text field's selection carried across a rewrite of its value.
//
// The I button (components/creator/markup-button.tsx, and the rules
// toolbar's Italic through pip-text-editor.tsx) acts on the words the maker
// selected. A keyboard reaches the button with Tab, and the field's BLUR runs
// first: print typography (lib/validation/print-typography.ts — the form's
// own blur, a field's, the Types field's tidy) rewrites the value, the
// element's selection collapses, and the press would add `**` at the end
// instead of wrapping the words (the #910 check). So each field remembers its
// selection with the value it was made in, and the toggle reads it through
// the rewrite: every character the rewrite kept keeps its place; a selection
// edge on a character it replaced (a quote curled, `--` set as a dash) moves
// to that replacement's edge, the start before it and the end after it.
// ---------------------------------------------------------------------------

export type SavedSelection = { value: string; start: number; end: number };

/** The largest table the alignment builds (the middle the two values do not
 *  share): past it, the shared head and tail alone. */
const MAX_CELLS = 4_000_000;

/** `saved`'s selection on `current` — the same value rewritten. */
export function selectionAfterRewrite(saved: SavedSelection, current: string): { start: number; end: number } {
  const a = saved.value;
  const b = current;
  const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));
  const start0 = clamp(Math.min(saved.start, saved.end), a.length);
  const end0 = clamp(Math.max(saved.start, saved.end), a.length);
  if (a === b) return { start: start0, end: end0 };

  // The shared head and tail.
  let head = 0;
  const shorter = Math.min(a.length, b.length);
  while (head < shorter && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < shorter - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const aMid = a.slice(head, a.length - tail);
  const bMid = b.slice(head, b.length - tail);

  const n = aMid.length;
  const m = bMid.length;
  const shift = b.length - a.length;
  // Outside the middle the two values are the same text.
  const outside = (at: number): number | null => (at <= head ? at : at >= a.length - tail ? at + shift : null);
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    // Too big to align: what the head and tail say, the middle as one piece.
    const start = outside(start0) ?? head;
    const end = outside(end0) ?? b.length - tail;
    return { start: clamp(start, b.length), end: clamp(Math.max(start, end), b.length) };
  }

  // Longest common subsequence of the middles, from their ends; then one
  // walk that keeps every shared character, a replaced character's removal
  // before what replaces it. For each boundary of the middle: where the walk
  // first and last stands on `b` there, and whether the character after it
  // was removed.
  const width = m + 1;
  const lcs = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i * width + j] =
        aMid[i] === bMid[j] ? lcs[(i + 1) * width + j + 1] + 1 : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
    }
  }
  const first = new Int32Array(n + 1);
  const last = new Int32Array(n + 1);
  const removed = new Uint8Array(n);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && aMid[i] === bMid[j]) {
      i += 1;
      j += 1;
      first[i] = j;
    } else if (i < n && (j >= m || lcs[(i + 1) * width + j] >= lcs[i * width + j + 1])) {
      removed[i] = 1;
      i += 1;
      first[i] = j;
    } else {
      j += 1;
    }
    last[i] = j;
  }

  // A selection's START stands after whatever replaced the character before
  // it (that one is not selected); its END after what replaced its own last
  // character, or right after that character when it was kept.
  const startAt = outside(start0) ?? head + last[start0 - head];
  const inEnd = end0 - head;
  const endAt = outside(end0) ?? head + (removed[inEnd - 1] ? last[inEnd] : first[inEnd]);
  return { start: clamp(startAt, b.length), end: clamp(Math.max(startAt, endAt), b.length) };
}
