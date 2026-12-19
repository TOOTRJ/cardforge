import { stripTextMarkup } from "@/lib/cards/text-markup";
import { typedForMatching } from "@/lib/validation/typed-forms";

// ---------------------------------------------------------------------------
// The DUNGEON card's text and its map (TODO 4.86; owner decisions
// 2026-12-16, Q1–Q12). Pure and isomorphic: the ONE grammar and the ONE map
// that both renderers (through lib/cards/dungeon-layout.ts), the creator's
// checks and — PR 2 — its room editor read. No renderer, form or database
// import. "Room" is Duskmourn's kind (lib/cards/room.ts): everything here is
// a DUNGEON room (`DungeonRoom`).
//
// DATA (owner decision Q2, the Class / Case precedent): the card's ONE
// `rules_text`, in Scryfall's Oracle shape — no `face_content`, no
// migration beyond the card type. One line per room, in READING ORDER:
//
//     Cave Entrance — Scry 1. (Leads to: Goblin Lair, Mine Tunnels)
//     Goblin Lair — Create a 1/1 red Goblin creature token. (Leads to: …)
//     …
//     Temple of Dumathoin — Draw a card.
//
// A line is the room's NAME, a spaced dash (print typography's em dash; a
// typed " - " or " -- " reads the same), its EFFECT (what happens when the
// venture marker moves into it, CR 309.4c), then "(Leads to: A, B)" — the
// rooms an arrow leads to, by name. The LAST room has no "Leads to" (CR
// 309.6: the bottommost room). Blank lines are nothing. The map is COMPUTED
// from the text (lib/cards/dungeon-layout.ts draws it): nothing about where
// a room sits is stored.
//
// THE RULES a text must keep (decision Q4; each is a typed DungeonProblem
// the creator words — dungeonProblemMessage — and a new or edited save
// waits for, never an untouched edit):
//   • the FIRST room is the start and every other room has a way in (CR
//     309.4a: one topmost room; every room reachable);
//   • the LAST room is the end and every other room has a way out (CR
//     309.5a / 309.6: one bottommost room);
//   • "Leads to" names a room listed LATER (paths only go down — no loops),
//     by its name (unique, case and print's quotes aside);
//   • a link goes down ONE level, or skips ONE — the room it leaves then
//     stretches down a row, as Tomb of Annihilation's Oubliette does — never
//     both from one room, never further, never sideways;
//   • two rooms a link joins share at least DUNGEON.minOverlapCells of wall
//     (the door rule: the doorway and its ▽ must fit between the walls);
//   • at most DUNGEON.maxRoomsPerLevel rooms on a level, DUNGEON.maxLevels
//     levels and DUNGEON.maxRooms rooms in all (the caps measured at the
//     rules layout's floor — lib/cards/dungeon-layout.ts, and TODO 4.86).
//
// THE ENTRY LINE (TODO 4.86 PR 4, owner decision Q11; CR 701.49d): a
// dungeon may open with a line that is no room — Undercity's Oracle text
// does: `You can't enter this dungeon unless you "venture into Undercity."`
// — printed between the name and the map (lib/cards/dungeon-layout.ts). It
// is the text's FIRST non-blank line when that line reads as no room — no
// spaced dash (a separator, or one that opens or closes the line) and no
// "(Leads to: …)" — and another non-blank line follows it: a lone line is
// still a room, as it always was. Stored as typed (an import keeps Oracle's
// words); print typography sets it as rules text, a box of its own. A
// writer that puts a dash-less FIRST room before others (the room editor,
// serializeDungeonText) writes it with its closing dash ("Gate —",
// dungeonFirstRoomLine), so a room never reads back as the entry line.
//
// The text's `~` / CARDNAME and print typography are the rules text's (the
// renderers draw the text withSelfNames has read; the save's typography pass
// converts it). The `*…*` italic markup works in an EFFECT (the ONE rules
// layout reads its spans); a NAME is drawn upright in the display face, its
// stars dropped (stripTextMarkup) — the name is a label, as print's.
// ---------------------------------------------------------------------------

/** The map's geometry and the caps, HD px of the 1500 × 2100 card (measured
 *  on the prints and Card Conjurer's dungeon pack, 2026-12-16; TODO 4.86
 *  research): a 16 × 19 grid of 80 px cells over 110–1390 × 289–1809. */
export const DUNGEON = {
  cols: 16,
  rows: 19,
  cellPx: 80,
  map: { x0: 110, y0: 289, x1: 1390, y1: 1809 },
  /** An interior wall, centred on a grid line: 3 px keylines round a 20 px
   *  body (print: 26–28 px, AFR #20–22). */
  wallPx: 26,
  /** The outer wall, centred on the map's edge (print: 92–131 px on AFR
   *  #21, a black band outside the stone wall). */
  outerWallPx: 40,
  /** A doorway: print's gap (154–157 px on AFR #21 / #22, the outer wall's
   *  entry gap 157), narrowed to what an overlap holds — a wall end of at
   *  least `minStubPx` beside it, never under `minGapPx` (the ▽ and 20 px
   *  of floor either side). */
  door: { gapPx: 156, minGapPx: 96, minStubPx: 10 },
  /** The ▽ in a doorway: white inside a 3 px black keyline, 56 × 30 overall
   *  (print: 57 × 30 on AFR #21; Card Conjurer's arrow.png 56 × 32), its
   *  top on the wall's top edge. */
  arrow: { w: 56, h: 30, keylinePx: 3 },
  /** The door rule: two rooms on consecutive rows need this many cells of
   *  wall in common for a doorway (2 cells = 160 px: the minimum gap, the
   *  two half walls at the overlap's ends and a wall end each side). */
  minOverlapCells: 2,
  /** The caps (owner decision Q3: more than 3 rooms a level, the text
   *  shrinking as rooms are added), MEASURED at the rules layout's floor
   *  (42 px, 5 pt) with print's own room text — the 30 effects and names of
   *  the four official dungeons, cycled (median 39 characters a room) —
   *  over every shape of a size (tests/unit/cards/dungeon-layout.test.ts):
   *    • 4 rooms a level: a 4-room level's rooms are 4 cells, a 262 px
   *      column (≈ 14 characters a line at the floor; "deathtouch." is
   *      218 px) — 1-4-1 sets at 54 px, 1-4-4-1 at 44; a 5-room level's
   *      3-cell rooms (182 px) can't hold "battlefield." (195 px) or
   *      "graveyard." (189) at the floor, and 1-5-1 clips;
   *    • 12 rooms in all: every 12-room shape of up to 8 levels sets at
   *      42–46 px (1-4-4-2-1, 1-3-4-3-1, 1-2-2-2-2-2-1 …); 14 (1-4-4-4-1,
   *      1-2-2-2-2-2-2-1) clip;
   *    • 8 levels: a level is at least a 160 px row; 9 one-room levels set
   *      at 46 px but 12 rooms over 9 levels clip.
   *  Past a cap the map is still drawn (as well as it can be) and the save
   *  waits, with the cap's words. */
  maxRoomsPerLevel: 4,
  maxLevels: 8,
  maxRooms: 12,
} as const;

/** The words of a room's link list, as Oracle prints them. */
export const DUNGEON_LEADS_TO = "Leads to";

/** One room as the text holds it. */
export type DungeonRoom = {
  /** Its name as typed (trimmed), the markup's stars kept — drawn upright
   *  with them dropped (dungeonRoomLabel). */
  name: string;
  /** What happens when you enter it ("" when the line has none). */
  effect: string;
  /** The names its "Leads to" lists, as typed. */
  leadsTo: string[];
  /** Its line in the text (0-based, blank lines counted) — the editor's and
   *  the messages' anchor. */
  line: number;
};

const LINE_BREAK = /\r\n|\r|\n/;
/** The name / effect separator: a spaced em dash, en dash or one or two
 *  hyphens (print typography makes them the em dash on the save). */
const SEPARATOR = /\s+(?:—|–|-{1,2})\s+/;
/** The link list at the end of a line: "(Leads to: A, B)". */
const LEADS_TO = /\s*\(\s*leads\s+to\s*:\s*([^()]*)\)\s*$/i;

/** A name as the links compare it: its stars dropped, print's quotes and
 *  dashes as typed, its spacing and case folded. */
export function dungeonNameKey(name: string): string {
  return typedForMatching(stripTextMarkup(name) ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The name a room is drawn with: upright, its stars dropped. */
export function dungeonRoomLabel(name: string): string {
  return (stripTextMarkup(name) ?? "").replace(/\s+/g, " ").trim();
}

/** The entry line (Undercity's first line): its words as typed (trimmed)
 *  and its line in the text (0-based, blank lines counted). */
export type DungeonEntry = { text: string; line: number };

const OPENING_DASH = /^(?:—|–|-{1,2})\s+/;
const CLOSING_DASH = /\s+(?:—|–|-{1,2})$/;

/** Whether a line reads as NO room — the shape an entry line has: no spaced
 *  dash (between two words, opening or closing the line) and no "(Leads to:
 *  …)". False for a blank line. */
export function isDungeonEntryShaped(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return !LEADS_TO.test(trimmed) && !SEPARATOR.test(trimmed) && !OPENING_DASH.test(trimmed) && !CLOSING_DASH.test(trimmed);
}

/** The entry line's index among `lines` (the text split at its line
 *  breaks, the breaks dropped), or -1: the first non-blank line, when it is
 *  entry-shaped and another non-blank line follows it. */
function entryIndexOf(lines: readonly string[]): number {
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first < 0 || !isDungeonEntryShaped(lines[first]!)) return -1;
  return lines.some((line, i) => i > first && line.trim() !== "") ? first : -1;
}

/** A text's entry line, or null (the grammar: the header). */
export function dungeonEntryOf(rulesText: string | null | undefined): DungeonEntry | null {
  const lines = (rulesText ?? "").split(LINE_BREAK);
  const at = entryIndexOf(lines);
  return at < 0 ? null : { text: lines[at]!.trim(), line: at };
}

/** One line → a room (null for a blank line). */
export function parseDungeonLine(text: string, line: number): DungeonRoom | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const leads = LEADS_TO.exec(trimmed);
  const body = leads ? trimmed.slice(0, leads.index).trim() : trimmed;
  const leadsTo = leads
    ? leads[1]!
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "")
    : [];
  const sep = SEPARATOR.exec(body);
  if (sep) return { name: body.slice(0, sep.index).trim(), effect: body.slice(sep.index + sep[0].length).trim(), leadsTo, line };
  // A line that opens with its dash has no name ("— Scry 1."); one that
  // ends with it has no effect yet ("Cave Entrance —").
  const opening = OPENING_DASH.exec(body);
  if (opening) return { name: "", effect: body.slice(opening[0].length).trim(), leadsTo, line };
  return { name: body.replace(CLOSING_DASH, "").trim(), effect: "", leadsTo, line };
}

/** Rules text → its rooms, in the text's order (its entry line is no room:
 *  dungeonEntryOf). */
export function parseDungeonText(rulesText: string | null | undefined): DungeonRoom[] {
  const out: DungeonRoom[] = [];
  const lines = (rulesText ?? "").split(LINE_BREAK);
  const entry = entryIndexOf(lines);
  lines.forEach((text, line) => {
    if (line === entry) return;
    const room = parseDungeonLine(text, line);
    if (room) out.push(room);
  });
  return out;
}

/** One room as the canonical text writes it (Oracle's shape). */
export function dungeonRoomLine(room: Pick<DungeonRoom, "name" | "effect" | "leadsTo">): string {
  const head = room.effect.trim() ? `${room.name.trim()} — ${room.effect.trim()}` : room.name.trim();
  const links = room.leadsTo.map((name) => name.trim()).filter((name) => name !== "");
  return links.length > 0 ? `${head} (${DUNGEON_LEADS_TO}: ${links.join(", ")})` : head;
}

/** A FIRST room's line as a writer puts it before other lines with no entry
 *  line above it: a line that would read as the entry line (a name with no
 *  effect and no links) closes with its dash — "Gate —" — so it reads back
 *  as the room it is. Any other line as it is. */
export function dungeonFirstRoomLine(line: string): string {
  return isDungeonEntryShaped(line) ? `${line.replace(/\s+$/, "")} —` : line;
}

/** A room's line without its "(Leads to: …)" — its name, dash and effect as
 *  typed. The room editor (PR 2, lib/creator/dungeon-rooms.ts) rewrites a
 *  room's links and keeps the rest of its line's characters. */
export function dungeonLineHead(text: string): string {
  const leads = LEADS_TO.exec(text);
  return (leads ? text.slice(0, leads.index) : text).replace(/\s+$/, "");
}

/**
 * Each room's NAME and EFFECT through `set` — the ONE pass print typography
 * makes over a dungeon's text (lib/validation/print-typography.ts
 * dungeonRulesTypography: the room editor's blur, the plain text box's and
 * the server's). Everything else keeps its characters: blank lines, the
 * spacing round a room's words, and every "(Leads to: …)" — but for this:
 * a link that named a room whose name `set` changed (named as the map reads
 * a name, dungeonNameKey) now names it as it is set, on EVERY line, so a
 * name's typography never leaves a link pointing at nothing. A room's dash
 * is print's em dash once its words are set. `set` returns null for a room
 * it leaves whole, and may leave either box as it is (an edit sets only the
 * boxes the maker changed: lib/validation/print-typography.ts) — a link
 * follows a name only when that name was set. The ENTRY LINE is a box of
 * its own (`setEntry`: its words, trimmed, set or null to leave it; the
 * space round them kept) — never a room's.
 */
export function mapDungeonRooms(
  text: string,
  set: (room: { head: string; name: string; effect: string }) => { name: string; effect: string } | null,
  setEntry: (entry: string) => string | null = () => null,
): string {
  type Line = { raw: string; carriage: string; parts: ReturnType<typeof dungeonLineParts> };
  const split = text.split("\n").map((raw) => {
    const carriage = raw.endsWith("\r") ? "\r" : "";
    return { raw: carriage ? raw.slice(0, -1) : raw, carriage };
  });
  const entry = entryIndexOf(split.map((line) => line.raw));
  const lines: Line[] = split.map(({ raw, carriage }, i) => {
    if (i !== entry) return { raw, carriage, parts: dungeonLineParts(raw) };
    const words = raw.trim();
    const setWords = setEntry(words);
    if (setWords === null || setWords === words) return { raw, carriage, parts: null };
    const lead = /^\s*/.exec(raw)![0];
    const trail = /\s*$/.exec(raw.slice(lead.length))![0];
    return { raw: lead + setWords + trail, carriage, parts: null };
  });
  // The names a pass changed, by the key the map reads them with — the
  // FIRST room with a name is the one a link to it means.
  const renamed = new Map<string, string>();
  const seen = new Set<string>();
  const out = lines.map((line) => {
    const parts = line.parts;
    if (!parts) return line;
    const was = dungeonNameKey(parts.name);
    const first = was !== "" && !seen.has(was);
    if (was) seen.add(was);
    const words = set({ head: parts.lead + parts.name + parts.dash + parts.effect + parts.trail, name: parts.name, effect: parts.effect });
    if (!words) return line;
    const now = words.name.trim();
    if (first && now && now !== parts.name.trim()) renamed.set(was, now);
    return { ...line, parts: { ...parts, name: words.name, effect: words.effect, dash: parts.dash.replace(/-{1,2}/, "—") } };
  });
  return out
    .map((line) => {
      const parts = line.parts;
      if (!parts) return line.raw + line.carriage;
      const links =
        renamed.size === 0
          ? parts.links
          : parts.links.replace(/^(\s*\(\s*leads\s+to\s*:)([^()]*)(\)[^]*)$/i, (_, open: string, list: string, close: string) =>
              open +
              list.replace(/[^,]+/g, (item) => {
                const name = item.trim();
                const to = name ? renamed.get(dungeonNameKey(name)) : undefined;
                return to ? item.replace(name, () => to) : item;
              }) +
              close,
            );
      return parts.lead + parts.name + parts.dash + parts.effect + parts.trail + links + line.carriage;
    })
    .join("\n");
}

/** A room line in its pieces, every character kept (they join back to the
 *  line): the space before it, its name, its dash (with the space round it;
 *  "" when it has none), its effect, the space after them, and its "(Leads
 *  to: …)" with the space before it ("" when it has none). Null for a blank
 *  line. Read as parseDungeonLine reads a line. */
function dungeonLineParts(line: string): {
  lead: string;
  name: string;
  dash: string;
  effect: string;
  trail: string;
  links: string;
} | null {
  if (!line.trim()) return null;
  const leads = LEADS_TO.exec(line);
  const head = leads ? line.slice(0, leads.index) : line;
  const links = leads ? line.slice(leads.index) : "";
  const lead = /^\s*/.exec(head)![0];
  const trail = /\s*$/.exec(head.slice(lead.length))![0];
  const body = head.slice(lead.length, head.length - trail.length);
  const sep = SEPARATOR.exec(body);
  if (sep) return { lead, name: body.slice(0, sep.index), dash: sep[0], effect: body.slice(sep.index + sep[0].length), trail, links };
  const opening = /^(?:—|–|-{1,2})\s+/.exec(body);
  if (opening) return { lead, name: "", dash: opening[0], effect: body.slice(opening[0].length), trail, links };
  const closing = /\s+(?:—|–|-{1,2})$/.exec(body);
  if (closing) return { lead, name: body.slice(0, closing.index), dash: closing[0], effect: "", trail, links };
  return { lead, name: body, dash: "", effect: "", trail, links };
}

/** Rooms → the canonical rules text (one line per room, no blank lines),
 *  after the entry line when there is one (trimmed). parseDungeonText's and
 *  dungeonEntryOf's inverse for the rooms, and for an `entry` that is
 *  entry-shaped (isDungeonEntryShaped) — NOT for one that isn't: an entry
 *  holding a spaced dash or a "(Leads to: …)" is written all the same, as
 *  typed, and READ BACK AS A ROOM (the room editor's box says so,
 *  DUNGEON_ENTRY_SHAPE_NOTE, and the save waits on it). An entry with no
 *  room is dropped (an entry line needs a line after it). With no entry, a
 *  dash-less first room closes with its dash (dungeonFirstRoomLine), so it
 *  is never read back as an entry line. */
export function serializeDungeonText(rooms: readonly Pick<DungeonRoom, "name" | "effect" | "leadsTo">[], entry: string | null = null): string {
  const lines = rooms.map(dungeonRoomLine);
  const head = entry?.trim() ?? "";
  if (head && lines.length > 0) return [head, ...lines].join("\n");
  if (lines.length > 1) lines[0] = dungeonFirstRoomLine(lines[0]!);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// The map (in cells) and its problems
// ---------------------------------------------------------------------------

/** What keeps a text from being a dungeon the creator saves (Q4) — every
 *  one has words (dungeonProblemMessage). Rooms are named as typed. */
export type DungeonProblem =
  | { kind: "empty" }
  | { kind: "missing_name"; line: number }
  | { kind: "missing_effect"; room: string }
  | { kind: "duplicate_name"; room: string }
  | { kind: "unknown_room"; from: string; to: string }
  | { kind: "leads_up"; from: string; to: string }
  | { kind: "no_way_in"; room: string }
  | { kind: "no_way_out"; room: string }
  | { kind: "skips_too_far"; from: string; to: string }
  | { kind: "mixed_skip"; from: string; to: string }
  | { kind: "no_door"; from: string; to: string }
  | { kind: "level_too_wide"; level: number; count: number }
  | { kind: "too_many_levels"; count: number }
  | { kind: "too_many_rooms"; count: number };

/** A room on the map: its row (level) and, for a room that stretches down
 *  (every way out skips a level), the last row it covers; its columns as
 *  [first cell, end cell). */
export type DungeonMapRoom = {
  index: number;
  name: string;
  effect: string;
  line: number;
  level: number;
  lastRow: number;
  span: readonly [number, number];
};

/** A link the map draws: the wall it crosses (under row `row`) and its door
 *  — centred on the two rooms' common columns, in cells. */
export type DungeonMapDoor = {
  from: number;
  to: number;
  row: number;
  overlap: readonly [number, number];
  centre: number;
};

export type DungeonMap = {
  /** The entry line, printed between the name and the map (null: none). */
  entry: DungeonEntry | null;
  rooms: DungeonMapRoom[];
  /** Rows (levels) the map has: the last room's level + 1. */
  levels: number;
  doors: DungeonMapDoor[];
  problems: DungeonProblem[];
};

/** `cells` shared by `count` rooms side by side, whole cells, the odd ones
 *  to the middle rooms first (16 cells: 16; 8 + 8; 5 + 6 + 5; 4 × 4;
 *  3 + 3 + 4 + 3 + 3 — Lost Mine's 5 + 6 + 5, owner decision Q3). */
export function dungeonSplitCells(cells: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(cells / count);
  const widths = Array.from({ length: count }, () => base);
  let rest = cells - base * count;
  const centre = (count - 1) / 2;
  const order = [...widths.keys()].sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre) || a - b);
  for (const i of order) {
    if (rest <= 0) break;
    widths[i]! += 1;
    rest -= 1;
  }
  return widths;
}

/** The free intervals of a row of `cols` cells round the spans taken. */
function freeIntervals(cols: number, taken: readonly (readonly [number, number])[]): [number, number][] {
  const sorted = [...taken].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = 0;
  for (const [a, b] of sorted) {
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (at < cols) out.push([at, cols]);
  return out;
}

/** `count` rooms over the free intervals, left to right in text order: each
 *  interval takes rooms in proportion to its width (largest remainder),
 *  then splits its cells among them. */
function spansOver(free: readonly [number, number][], count: number): [number, number][] {
  if (count === 0) return [];
  if (free.length === 0) return Array.from({ length: count }, () => [0, 0] as [number, number]);
  const total = free.reduce((s, [a, b]) => s + (b - a), 0);
  const shares = free.map(([a, b]) => ((b - a) / Math.max(1, total)) * count);
  const counts = shares.map(Math.floor);
  let left = count - counts.reduce((s, n) => s + n, 0);
  const byRest = [...shares.keys()].sort((a, b) => shares[b]! - counts[b]! - (shares[a]! - counts[a]!) || a - b);
  for (const i of byRest) {
    if (left <= 0) break;
    counts[i]! += 1;
    left -= 1;
  }
  const out: [number, number][] = [];
  free.forEach(([a, b], i) => {
    let x = a;
    for (const w of dungeonSplitCells(b - a, counts[i]!)) {
      out.push([x, x + w]);
      x += w;
    }
  });
  return out;
}

/**
 * The map a text draws, in cells, and the problems it has (decision Q4). ONE
 * reading for the renderers and the creator. Always a map — a text with
 * problems is drawn as well as it can be (a link that can't be drawn is left
 * out; a room with no way in sits on the top row) — so the preview follows
 * the maker's typing.
 *
 *   level  = the longest path from the start (the first room 0): the rooms
 *            are in reading order and every link leads to a LATER room, so
 *            one pass in text order is a topological order;
 *   stretch = a room every way out of which skips a level runs down to the
 *            row above its nearest child (Oubliette);
 *   spans  = a row's own rooms, in text order, share its free cells (a room
 *            stretching down into it keeps its columns): 16, 8 + 8,
 *            5 + 6 + 5, 4 × 4 (dungeonSplitCells);
 *   doors  = one per drawable link, on the wall under the parent's last row,
 *            centred on the common columns (print's rule, research §2).
 */
export function dungeonMap(rulesText: string | null | undefined): DungeonMap {
  const parsed = parseDungeonText(rulesText);
  const entry = dungeonEntryOf(rulesText);
  const problems: DungeonProblem[] = [];
  if (parsed.length === 0) return { entry, rooms: [], levels: 0, doors: [], problems: [{ kind: "empty" }] };

  const keys = parsed.map((room) => dungeonNameKey(room.name));
  const firstOf = new Map<string, number>();
  parsed.forEach((room, i) => {
    if (!room.name.trim()) {
      problems.push({ kind: "missing_name", line: room.line });
      return;
    }
    const key = keys[i]!;
    if (firstOf.has(key)) problems.push({ kind: "duplicate_name", room: room.name });
    else firstOf.set(key, i);
  });
  parsed.forEach((room) => {
    if (room.name.trim() && !room.effect.trim()) problems.push({ kind: "missing_effect", room: room.name });
  });

  // Links: to a room listed later, by name.
  const children: number[][] = parsed.map(() => []);
  const parents: number[][] = parsed.map(() => []);
  parsed.forEach((room, i) => {
    for (const name of room.leadsTo) {
      const j = firstOf.get(dungeonNameKey(name));
      if (j === undefined) {
        problems.push({ kind: "unknown_room", from: room.name, to: name });
        continue;
      }
      if (j <= i) {
        problems.push({ kind: "leads_up", from: room.name, to: parsed[j]!.name });
        continue;
      }
      if (children[i]!.includes(j)) continue;
      children[i]!.push(j);
      parents[j]!.push(i);
    }
  });
  const last = parsed.length - 1;
  parsed.forEach((room, i) => {
    if (i > 0 && parents[i]!.length === 0) problems.push({ kind: "no_way_in", room: room.name });
    if (i < last && children[i]!.length === 0) problems.push({ kind: "no_way_out", room: room.name });
  });

  // Levels: the longest path from the start (text order is topological).
  const level = parsed.map(() => 0);
  parsed.forEach((_, i) => {
    for (const p of parents[i]!) level[i] = Math.max(level[i]!, level[p]! + 1);
  });
  // Stretch: a room whose every way out skips a level runs down to the row
  // above its nearest child; one with ways out both one and two levels down
  // can't draw the far ones (they'd cross the near child's row).
  const lastRow = parsed.map((_, i) => level[i]!);
  const drawn = parsed.map(() => new Set<number>());
  parsed.forEach((room, i) => {
    const kids = children[i]!;
    if (kids.length === 0) return;
    const nearest = Math.min(...kids.map((c) => level[c]!));
    if (nearest - level[i]! >= 2) lastRow[i] = nearest - 1;
    for (const c of kids) {
      const skips = level[c]! - level[i]! > 2;
      if (level[c]! - lastRow[i]! === 1) {
        drawn[i]!.add(c);
        // (Drawn — the room stretches — but past print's one level.)
        if (skips) problems.push({ kind: "skips_too_far", from: room.name, to: parsed[c]!.name });
      } else {
        problems.push({ kind: skips ? "skips_too_far" : "mixed_skip", from: room.name, to: parsed[c]!.name });
      }
    }
  });
  const levels = Math.max(...level, ...lastRow) + 1;

  // Spans, row by row.
  const span: [number, number][] = parsed.map(() => [0, DUNGEON.cols]);
  for (let row = 0; row < levels; row++) {
    const own = parsed.flatMap((_, i) => (level[i] === row ? [i] : []));
    const passing = parsed.flatMap((_, i) => (level[i]! < row && lastRow[i]! >= row ? [i] : []));
    const spans = spansOver(freeIntervals(DUNGEON.cols, passing.map((i) => span[i]!)), own.length);
    own.forEach((i, k) => {
      span[i] = spans[k]!;
    });
    if (own.length + passing.length > DUNGEON.maxRoomsPerLevel) {
      problems.push({ kind: "level_too_wide", level: row + 1, count: own.length + passing.length });
    }
  }
  if (levels > DUNGEON.maxLevels) problems.push({ kind: "too_many_levels", count: levels });
  if (parsed.length > DUNGEON.maxRooms) problems.push({ kind: "too_many_rooms", count: parsed.length });

  // Doors: one per drawn link whose rooms share enough wall.
  const doors: DungeonMapDoor[] = [];
  parsed.forEach((room, i) => {
    for (const c of children[i]!) {
      if (!drawn[i]!.has(c)) continue;
      const a = Math.max(span[i]![0], span[c]![0]);
      const b = Math.min(span[i]![1], span[c]![1]);
      if (b - a < DUNGEON.minOverlapCells) {
        problems.push({ kind: "no_door", from: room.name, to: parsed[c]!.name });
        continue;
      }
      doors.push({ from: i, to: c, row: lastRow[i]!, overlap: [a, b], centre: (a + b) / 2 });
    }
  });

  return {
    entry,
    rooms: parsed.map((room, i) => ({
      index: i,
      name: room.name,
      effect: room.effect,
      line: room.line,
      level: level[i]!,
      lastRow: lastRow[i]!,
      span: span[i]!,
    })),
    levels,
    doors,
    problems,
  };
}

/** The problems a text has (dungeonMap's). */
export function dungeonProblems(rulesText: string | null | undefined): DungeonProblem[] {
  return dungeonMap(rulesText).problems;
}

const q = (name: string) => `“${dungeonRoomLabel(name) || name.trim()}”`;

/** A problem in the maker's words — the creator's field message (ONE
 *  wording, held by the dungeon's tests). */
export function dungeonProblemMessage(problem: DungeonProblem): string {
  switch (problem.kind) {
    case "empty":
      return "Write the rooms, one per line: “Room name — what happens (Leads to: Next room, Other room)”. The last room has no “Leads to”.";
    case "missing_name":
      return `Line ${problem.line + 1} has no room name before its dash.`;
    case "missing_effect":
      return `${q(problem.room)} needs an effect after its name: “${dungeonRoomLabel(problem.room)} — what happens”.`;
    case "duplicate_name":
      return `Two rooms are called ${q(problem.room)}: room names must be different.`;
    case "unknown_room":
      return `${q(problem.from)} leads to ${q(problem.to)}, but no room has that name.`;
    case "leads_up":
      return `${q(problem.from)} leads to ${q(problem.to)}, which is listed above it: paths only go down, so list ${q(problem.to)} after ${q(problem.from)}.`;
    case "no_way_in":
      return `${q(problem.room)} can’t be reached: add it to a “Leads to” of a room above it. Only the first room is the start.`;
    case "no_way_out":
      return `${q(problem.room)} has no way out: give it a “Leads to”. Only the last room is the end.`;
    case "skips_too_far":
      return `${q(problem.from)} leads to ${q(problem.to)} more than one level down: a path may skip one level at most.`;
    case "mixed_skip":
      return `${q(problem.from)} leads to ${q(problem.to)} two levels down and to a room just below it: a room that skips a level stretches down, so all its ways out must skip.`;
    case "no_door":
      return `${q(problem.from)} and ${q(problem.to)} don’t share enough wall for a door on the map: link rooms that sit above one another.`;
    case "level_too_wide":
      return `Level ${problem.level} has ${problem.count} rooms: a level holds at most ${DUNGEON.maxRoomsPerLevel}.`;
    case "too_many_levels":
      return `The map has ${problem.count} levels: a dungeon holds at most ${DUNGEON.maxLevels}.`;
    case "too_many_rooms":
      return `The dungeon has ${problem.count} rooms: it holds at most ${DUNGEON.maxRooms}.`;
  }
}

/** A problem as a plain FACT — no instruction to write anything — for a
 *  surface where nothing can be edited (a remix or Bulk Customize skip,
 *  TODO 4.86 PR 3). Lower-case start, no closing stop: the caller frames it
 *  ("PipGlyph can't draw this dungeon's map: …."). */
export function dungeonProblemFact(problem: DungeonProblem): string {
  switch (problem.kind) {
    case "empty":
      return "it has no rooms";
    case "missing_name":
      return `line ${problem.line + 1} has no room name`;
    case "missing_effect":
      return `${q(problem.room)} has no effect`;
    case "duplicate_name":
      return `two rooms are called ${q(problem.room)}`;
    case "unknown_room":
      return `${q(problem.from)} leads to ${q(problem.to)}, but no room has that name`;
    case "leads_up":
      return `${q(problem.from)} leads up to ${q(problem.to)}, and paths only go down`;
    case "no_way_in":
      return `${q(problem.room)} can’t be reached`;
    case "no_way_out":
      return `${q(problem.room)} has no way out`;
    case "skips_too_far":
      return `${q(problem.from)} leads to ${q(problem.to)} more than one level down`;
    case "mixed_skip":
      return `${q(problem.from)} leads both two levels down, to ${q(problem.to)}, and to a room just below it`;
    case "no_door":
      return `${q(problem.from)} and ${q(problem.to)} don’t share enough wall for a door`;
    case "level_too_wide":
      return `level ${problem.level} has ${problem.count} rooms, and a level holds at most ${DUNGEON.maxRoomsPerLevel}`;
    case "too_many_levels":
      return `its map has ${problem.count} levels, and a dungeon holds at most ${DUNGEON.maxLevels}`;
    case "too_many_rooms":
      return `it has ${problem.count} rooms, and a dungeon holds at most ${DUNGEON.maxRooms}`;
  }
}

/** The map's messages as patterns (dungeonProblemMessage's own words, a
 *  room's name and a number standing anywhere) — built once, when asked. */
let problemPatterns: RegExp[] | null = null;

/** Whether `message` is one of the map's problems (dungeonProblemMessage),
 *  for any rooms and numbers — a message the creator can tell from every
 *  other error a rules text can have (its length, a symbol), so a problem
 *  of a text that is no longer the form's is never shown as another kind
 *  (lib/creator/dungeon-rooms.ts dungeonErrorField). */
export function isDungeonProblemMessage(message: string): boolean {
  if (!problemPatterns) {
    const NAME = "\u0001";
    const NUMBER = 7_654_321;
    const samples: DungeonProblem[] = [
      { kind: "empty" },
      { kind: "missing_name", line: NUMBER },
      { kind: "missing_effect", room: NAME },
      { kind: "duplicate_name", room: NAME },
      { kind: "unknown_room", from: NAME, to: NAME },
      { kind: "leads_up", from: NAME, to: NAME },
      { kind: "no_way_in", room: NAME },
      { kind: "no_way_out", room: NAME },
      { kind: "skips_too_far", from: NAME, to: NAME },
      { kind: "mixed_skip", from: NAME, to: NAME },
      { kind: "no_door", from: NAME, to: NAME },
      { kind: "level_too_wide", level: NUMBER, count: NUMBER },
      { kind: "too_many_levels", count: NUMBER },
      { kind: "too_many_rooms", count: NUMBER },
    ];
    problemPatterns = samples.map(
      (problem) =>
        new RegExp(
          `^${dungeonProblemMessage(problem)
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
            .replace(/\u0001/g, "[^]*?")
            .replace(/7654322|7654321/g, "\\d+")}$`,
        ),
    );
  }
  return problemPatterns.some((pattern) => pattern.test(message));
}

// ---------------------------------------------------------------------------
// The stone tones (owner decision Q5)
// ---------------------------------------------------------------------------

/** The four stone tones, from print: Lost Mine of Phandelver's grey-brown,
 *  Dungeon of the Mad Mage's blue-grey, Tomb of Annihilation's green and
 *  Undercity's purple. */
export const DUNGEON_TONE_VALUES = ["stone", "slate", "moss", "amethyst"] as const;
export type DungeonTone = (typeof DUNGEON_TONE_VALUES)[number];

export const DUNGEON_TONE_LABELS: Readonly<Record<DungeonTone, string>> = {
  stone: "Stone",
  slate: "Slate",
  moss: "Moss",
  amethyst: "Amethyst",
};

/**
 * The frame colour key each tone's master is published under — the dungeon
 * template's masters are `dungeon/<key>`, and `frame_reviews` ticks them per
 * key, so the owner ticks per tone with the keys the table already allows
 * (its CHECK is w u b r g c m). STONE is `c`, the key a colourless card
 * resolves to on its own — a dungeon is colourless (CR 202.1b, as an
 * emblem: withEmblemShape), so the default tone needs no stored key at all —
 * and the others the mana colour of their stone's hue: slate `u` (blue-grey),
 * moss `g` (green), amethyst `b` (Undercity's purple-black, the Dead
 * Three's). The tone itself is frame data, `frame_style.dungeonTone`
 * (absent = stone), never the card's colour.
 */
export const DUNGEON_TONE_KEY: Readonly<Record<DungeonTone, "c" | "u" | "g" | "b">> = {
  stone: "c",
  slate: "u",
  moss: "g",
  amethyst: "b",
};

/** The default tone (no stored key). */
export const DEFAULT_DUNGEON_TONE: DungeonTone = "stone";

export function isDungeonTone(value: unknown): value is DungeonTone {
  return typeof value === "string" && (DUNGEON_TONE_VALUES as readonly string[]).includes(value);
}

/** The tone a frame_style names (absent or unknown = stone). */
export function dungeonToneOf(frameStyle: { dungeonTone?: unknown } | null | undefined): DungeonTone {
  return isDungeonTone(frameStyle?.dungeonTone) ? frameStyle.dungeonTone : DEFAULT_DUNGEON_TONE;
}

/** The tone a master key stands for (null for a key no tone uses). */
export function dungeonToneForKey(key: string): DungeonTone | null {
  return DUNGEON_TONE_VALUES.find((tone) => DUNGEON_TONE_KEY[tone] === key) ?? null;
}

/** The first problem a NEW or CHANGED dungeon text has, in the maker's
 *  words — null when the map can draw it. ONE rule for the creator's save
 *  (lib/creator/dungeon-notes.ts dungeonSaveProblem) and both card actions
 *  (lib/cards/actions.ts: a crafted save of 600 rooms would bake for
 *  seconds and draw outside the map). An untouched edit is never asked. */
export function dungeonTextError(rulesText: string | null | undefined): string | null {
  const problems = dungeonMap(rulesText).problems;
  return problems.length > 0 ? dungeonProblemMessage(problems[0]!) : null;
}
