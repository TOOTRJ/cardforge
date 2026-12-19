// The dungeon's ROOM EDITOR, its data (TODO 4.86, PR 2). Pure: no form, no
// React (tests/unit/creator/dungeon-rooms.test.ts).
//
// ONE source (owner decision Q2). A dungeon's rooms are the form's
// `rules_text` in the grammar both renderers read (lib/cards/dungeon.ts:
// one room a line, `Name — effect (Leads to: A, B)`) — the room editor is a
// VIEW of that one field, as the station tier editor is
// (lib/creator/station-rows.ts): it shows the rooms the text holds, grouped
// by the level the MAP puts them on (dungeonMap — never a second reading of
// the graph rules), and writes every change back into the text. Nothing is
// carried beside the text that could disagree with it.
//
// While the maker edits, the editor holds the text as a DOC: its rooms in
// the text's order, each with a key of its own, so a link follows its room
// through a rename (a link is a room's KEY, written as that room's name),
// and the map the editor groups by is read from the keys — a name typed
// half-way, left empty or for the moment the same as another's never moves
// a room to another level. Nor does a name typed ever CAPTURE a link the
// text wrote to a name no room had: such a link becomes the room's only
// when the maker leaves the box with that name (commitDungeonRoom). And the
// text never holds a name the maker emptied or made another room's: it
// keeps the room's last name of its own the maker LEFT the box with
// (`written`) until the box holds a new one — so the text, read again, still
// says where every link leads — and the save waits while it does
// (dungeonNameGaps: a card is never saved under a name its box no longer
// shows). The doc lives in the creator form (createDungeonDraftStore), so a
// visit to another step keeps what the boxes show.
//
// An EDIT never changes what its maker did not touch: nothing here writes
// on open, and a change rewrites only the lines it is about — every other
// line keeps its characters (a room keeps the line it was read from while
// its name, effect and links still read the same; a room whose links alone
// changed keeps its name and effect as typed, its "(Leads to: …)" written
// anew). Blank lines stay where they were; a removed room's go with it.
// A NEW dungeon whose text is still empty shows print's shape to fill in —
// a start and an end — and writes only what the maker types: a room with
// no name and no effect is not in the text yet (and neither is a link to
// it).
//
// The ENTRY LINE (PR 4, owner decision Q11 — Undercity's "You can't enter
// this dungeon unless you …"): a box of its own above the levels, the
// text's first line (lib/cards/dungeon.ts dungeonEntryOf). Kept byte for
// byte while it says what it said; emptied, it is gone from the text (its
// blank lines with it). With no entry line, a FIRST room that would read as
// one (a name alone) is written with its closing dash
// (dungeonFirstRoomLine) — a room never turns into the entry line.

import {
  DUNGEON,
  DUNGEON_LEADS_TO,
  dungeonLineHead,
  dungeonEntryOf,
  dungeonFirstRoomLine,
  dungeonMap,
  dungeonNameKey,
  dungeonProblemMessage,
  dungeonRoomLabel,
  dungeonRoomLine,
  isDungeonEntryShaped,
  isDungeonProblemMessage,
  parseDungeonLine,
  parseDungeonText,
  type DungeonMap,
  type DungeonProblem,
} from "@/lib/cards/dungeon";
import { dungeonEntryTypography, dungeonKeptBoxesOf, dungeonRoomTypography, dungeonRulesTypography } from "@/lib/validation/print-typography";
import { listPhrase } from "@/lib/creator/save-needs";

// ---------------------------------------------------------------------------
// The doc
// ---------------------------------------------------------------------------

/** A room's way out: another room (its key), or a name no room has (as the
 *  text writes it — the map says so, and the editor offers to untick it). */
export type DungeonLink = { kind: "room"; key: string } | { kind: "name"; name: string };

export type DungeonEditorRoom = {
  /** Its key in the doc ("k0", "k1"…): never written to the text. */
  key: string;
  /** Its name and effect as the editor shows them (as typed). */
  name: string;
  /** The last name of its own it had when the maker left its box (or the
   *  text was read): the name the TEXT holds for it while its box is empty
   *  or another room's (dungeonTextNames). */
  written: string;
  effect: string;
  links: DungeonLink[];
  /** The line of the text it was read from, kept byte for byte while the
   *  room still says what it said; null for a room the editor added. */
  source: string | null;
  /** The blank lines before it, as the text has them. */
  gap: string[];
};

/** The entry line's box (PR 4): its words as the editor shows them, the
 *  line it was read from (kept byte for byte while the words are the same;
 *  null for one the maker typed) and the blank lines before it. */
export type DungeonEditorEntry = {
  text: string;
  source: string | null;
  gap: string[];
};

export type DungeonEditorDoc = {
  /** The entry line — null: none (an emptied box is a doc with its text
   *  "", written as nothing). */
  entry: DungeonEditorEntry | null;
  rooms: DungeonEditorRoom[];
  /** The blank lines after the last room. */
  trailing: string[];
  /** The text's line ending (its first one), kept on every rewrite. */
  eol: string;
};

const roomOf = (key: string, name = "", links: DungeonLink[] = []): DungeonEditorRoom => ({
  key,
  name,
  written: name,
  effect: "",
  links,
  source: null,
  gap: [],
});

/** A room the maker has typed nothing into: not in the text yet. */
export function isUnwrittenRoom(room: DungeonEditorRoom): boolean {
  return room.source === null && !room.name.trim() && !room.effect.trim();
}

/** A new dungeon's shape: the start, leading to the end — nothing typed. */
function starterDoc(): DungeonEditorDoc {
  return { entry: null, rooms: [roomOf("k0", "", [{ kind: "room", key: "k1" }]), roomOf("k1")], trailing: [], eol: "\n" };
}

/** A name link that names a room — by the name the text holds for it —
 *  becomes a link to that room (its first, as the map reads a name). Read
 *  when the text is (dungeonDocOf) and when the maker leaves a room's box
 *  (commitDungeonRoom): never while a name is being typed. */
function withResolvedLinks(doc: DungeonEditorDoc): DungeonEditorDoc {
  const names = dungeonTextNames(doc);
  const first = new Map<string, string>();
  for (const room of doc.rooms) {
    const name = dungeonNameKey(names.get(room.key) ?? "");
    if (name && !first.has(name)) first.set(name, room.key);
  }
  let changed = false;
  const rooms = doc.rooms.map((room) => {
    if (!room.links.some((l) => l.kind === "name" && first.has(dungeonNameKey(l.name)))) return room;
    changed = true;
    return {
      ...room,
      links: room.links.map((l): DungeonLink => {
        const key = l.kind === "name" ? first.get(dungeonNameKey(l.name)) : undefined;
        return key ? { kind: "room", key } : l;
      }),
    };
  });
  return changed ? { ...doc, rooms } : doc;
}

/** The doc a rules text holds, as the editor shows it. An empty text is a
 *  new dungeon's starter shape (writing nothing). */
export function dungeonDocOf(rulesText: string | null | undefined): DungeonEditorDoc {
  const text = rulesText ?? "";
  if (!text.trim()) return starterDoc();
  const eol = /\r\n|\r|\n/.exec(text)?.[0] ?? "\n";
  const rooms: DungeonEditorRoom[] = [];
  const entryLine = dungeonEntryOf(text)?.line ?? -1;
  let entry: DungeonEditorEntry | null = null;
  let gap: string[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, at) => {
    if (at === entryLine) {
      entry = { text: line.trim(), source: line, gap };
      gap = [];
      return;
    }
    const parsed = parseDungeonLine(line, at);
    if (!parsed) {
      gap.push(line);
      return;
    }
    rooms.push({
      key: `k${rooms.length}`,
      name: parsed.name,
      written: parsed.name,
      effect: parsed.effect,
      links: parsed.leadsTo.map((name) => ({ kind: "name", name })),
      source: line,
      gap,
    });
    gap = [];
  });
  return withResolvedLinks({ entry, rooms, trailing: gap, eol });
}

/** Whether the doc's entry line is written (its box holds words). */
const writtenEntry = (doc: DungeonEditorDoc) => (doc.entry && doc.entry.text.trim() ? doc.entry : null);

/** The entry line's line in the text: the one it was read from while its
 *  words are the same, else its words (trimmed). */
export function dungeonEntryLine(entry: DungeonEditorEntry): string {
  return entry.source !== null && entry.source.trim() === entry.text.trim() ? entry.source : entry.text.trim();
}

/** The names a room's links write: the names the text holds for the linked
 *  rooms (a room not written yet writes none), a name link as written. */
function linkNames(room: DungeonEditorRoom, names: ReadonlyMap<string, string>): string[] {
  return room.links.flatMap((link) => {
    const name = link.kind === "room" ? names.get(link.key) : link.name;
    return name !== undefined && name.trim() ? [name.trim()] : [];
  });
}

/**
 * The name the TEXT holds for each room (its line, and every link to it):
 * its name, while that is one of its own — not empty, and no other room's,
 * as the map reads a name — else the last name it had that was
 * (`written`). A room's box emptied, or given another room's name for a
 * moment, never takes a link from the text: read again (another visit to
 * the step), the text still says where every link leads. ("No other
 * room's": nor the name the text keeps for another room.)
 */
export function dungeonTextNames(doc: DungeonEditorDoc): Map<string, string> {
  const count = new Map<string, number>();
  for (const room of doc.rooms) {
    const key = dungeonNameKey(room.name);
    if (key) count.set(key, (count.get(key) ?? 0) + 1);
  }
  const own = new Set(doc.rooms.filter((room) => count.get(dungeonNameKey(room.name)) === 1).map((room) => room.key));
  for (let changed = true; changed; ) {
    changed = false;
    const kept = new Set(doc.rooms.filter((room) => !own.has(room.key)).map((room) => dungeonNameKey(room.written)));
    for (const room of doc.rooms) {
      if (own.has(room.key) && kept.has(dungeonNameKey(room.name))) {
        own.delete(room.key);
        changed = true;
      }
    }
  }
  return new Map(
    doc.rooms.map((room) => {
      if (isUnwrittenRoom(room)) return [room.key, ""];
      return [room.key, own.has(room.key) || !room.written.trim() ? room.name.trim() : room.written.trim()];
    }),
  );
}

/** The doc with each room's `written` the name the text holds for it now
 *  (a box left: a name of its own is the one to keep from then on). */
function withSettledNames(doc: DungeonEditorDoc): DungeonEditorDoc {
  const names = dungeonTextNames(doc);
  let changed = false;
  const rooms = doc.rooms.map((room) => {
    const name = names.get(room.key) ?? "";
    if (!name || name === room.written) return room;
    changed = true;
    return { ...room, written: name };
  });
  return changed ? { ...doc, rooms } : doc;
}

/** A room's line in the text: the line it was read from while it still
 *  says the same; its name and effect as typed with new links when only
 *  its links changed; else Oracle's shape (dungeonRoomLine). Its name is
 *  the one the text holds for it (`names`: dungeonTextNames). */
export function dungeonEditorLine(room: DungeonEditorRoom, names: ReadonlyMap<string, string>): string {
  const leadsTo = linkNames(room, names);
  const name = names.get(room.key) ?? room.name.trim();
  if (room.source !== null) {
    const read = parseDungeonLine(room.source, 0);
    if (read && read.name === name && read.effect === room.effect.trim()) {
      // (Links that still name the same rooms — the map folds case and
      // print's quotes — are the same links: "(leads to: hall)" stays.)
      if (read.leadsTo.length === leadsTo.length && read.leadsTo.every((name, i) => dungeonNameKey(name) === dungeonNameKey(leadsTo[i]!))) {
        return room.source;
      }
      const head = dungeonLineHead(room.source);
      return leadsTo.length > 0 ? `${head} (${DUNGEON_LEADS_TO}: ${leadsTo.join(", ")})` : head;
    }
  }
  return dungeonRoomLine({ name, effect: room.effect, leadsTo });
}

/** The rules text of the doc: the entry line, then every room's line (a
 *  room not written yet left out), with the blank lines where they were. */
export function composeDungeonText(doc: DungeonEditorDoc): string {
  const names = dungeonTextNames(doc);
  const entry = writtenEntry(doc);
  const lines: string[] = entry ? [...entry.gap, dungeonEntryLine(entry)] : [];
  let first = entry ? -1 : null;
  for (const room of doc.rooms) {
    if (isUnwrittenRoom(room)) continue;
    lines.push(...room.gap, dungeonEditorLine(room, names));
    if (first === null) first = lines.length - 1;
  }
  lines.push(...doc.trailing);
  // No entry line above it: a first room that would read as one closes
  // with its dash once another line follows (a lone line is a room).
  if (first !== null && first >= 0 && lines.some((line, i) => i > first && line.trim() !== "")) {
    lines[first] = dungeonFirstRoomLine(lines[first]!);
  }
  return lines.join(doc.eol);
}

// ---------------------------------------------------------------------------
// The map the editor groups by
// ---------------------------------------------------------------------------

/** The map of the doc's SHAPE: dungeonMap read with each room named by its
 *  key (so a name being typed never moves a room) and only the links that
 *  reach a room. Its problems name rooms by KEY. */
export function dungeonStructure(doc: DungeonEditorDoc): DungeonMap {
  const keys = new Set(doc.rooms.map((room) => room.key));
  return dungeonMap(
    doc.rooms
      .map((room) =>
        dungeonRoomLine({
          name: room.key,
          effect: "x",
          leadsTo: room.links.flatMap((link) => (link.kind === "room" && keys.has(link.key) ? [link.key] : [])),
        }),
      )
      .join("\n"),
  );
}

export type DungeonRoomView = {
  key: string;
  /** Its place in the doc (the text's order). */
  index: number;
  /** Its level on the map (0 = the top) and the last row it covers (a room
   *  that skips a level stretches down). */
  level: number;
  lastRow: number;
  start: boolean;
  end: boolean;
  /** No room leads to it (and it is not the start). */
  unreached: boolean;
  /** Its place among the rooms the TEXT holds — the anchors a blocked save
   *  reads — or null while it is not written. */
  textIndex: number | null;
  /** "Room 3": its place on the editor's page, top to bottom. */
  number: number;
  /** What the editor calls it: its name as drawn, else "Room 3". */
  label: string;
};

export type DungeonLevelView = {
  level: number;
  rooms: DungeonRoomView[];
  /** Rooms of a level above stretching down through this one (they take a
   *  place of the level's DUNGEON.maxRoomsPerLevel). */
  passing: DungeonRoomView[];
  start: boolean;
  end: boolean;
};

export type DungeonEditorView = {
  levels: DungeonLevelView[];
  /** Rooms no room leads to (but the start): the map draws them on the top
   *  row; the editor lists them apart, to be linked from a room above. */
  unreached: DungeonRoomView[];
  rooms: ReadonlyMap<string, DungeonRoomView>;
  structure: DungeonMap;
};

/** The doc as the editor lays it out: levels top to bottom, each level's
 *  rooms in the text's order, then the rooms nothing reaches. */
export function dungeonEditorView(doc: DungeonEditorDoc): DungeonEditorView {
  const structure = dungeonStructure(doc);
  const unreachedKeys = new Set(structure.problems.flatMap((p) => (p.kind === "no_way_in" ? [p.room] : [])));
  const names = dungeonTextNames(doc);
  const last = doc.rooms.length - 1;
  let written = 0;
  const base = doc.rooms.map((room, index) => {
    const line = isUnwrittenRoom(room) ? null : dungeonEditorLine(room, names);
    const textIndex = line !== null && parseDungeonLine(line, 0) ? written++ : null;
    const at = structure.rooms[index];
    return {
      key: room.key,
      index,
      level: at?.level ?? 0,
      lastRow: at?.lastRow ?? 0,
      start: index === 0,
      end: index === last,
      unreached: unreachedKeys.has(room.key),
      textIndex,
      number: 0,
      label: "",
    };
  });
  const ordered: typeof base = [];
  const levels: { level: number; keys: string[]; start: boolean; end: boolean }[] = [];
  for (let level = 0; level < structure.levels; level++) {
    const own = base.filter((room) => room.level === level && !room.unreached);
    if (own.length === 0) continue;
    ordered.push(...own);
    levels.push({ level, keys: own.map((r) => r.key), start: own.some((r) => r.start), end: own.some((r) => r.end) });
  }
  const unreachedRooms = base.filter((room) => room.unreached);
  ordered.push(...unreachedRooms);
  ordered.forEach((room, i) => {
    room.number = i + 1;
    room.label = dungeonRoomLabel(doc.rooms[room.index]!.name) || `Room ${i + 1}`;
  });
  const rooms = new Map(base.map((room) => [room.key, room as DungeonRoomView]));
  return {
    levels: levels.map((level) => ({
      level: level.level,
      rooms: level.keys.map((key) => rooms.get(key)!),
      passing: base.filter((room) => !room.unreached && room.level < level.level && room.lastRow >= level.level),
      start: level.start,
      end: level.end,
    })),
    unreached: unreachedRooms,
    rooms,
    structure,
  };
}

// ---------------------------------------------------------------------------
// Changes — each one a new doc (the editor writes its text)
// ---------------------------------------------------------------------------

const indexOf = (doc: DungeonEditorDoc) => new Map(doc.rooms.map((room, i) => [room.key, i]));

function withRoom(doc: DungeonEditorDoc, key: string, patch: Partial<DungeonEditorRoom>): DungeonEditorDoc {
  return { ...doc, rooms: doc.rooms.map((room) => (room.key === key ? { ...room, ...patch } : room)) };
}

const linksTo = (room: DungeonEditorRoom, key: string) => room.links.some((l) => l.kind === "room" && l.key === key);

/** A room renamed, as the maker types: every link to it writes the new
 *  name (it is a link to the room, not to the words) — while the name is
 *  one of its own (dungeonTextNames). A link the text wrote to a name no
 *  room had stays a name, whatever is typed: it becomes this room's only
 *  when the maker leaves the box (commitDungeonRoom) — a name typed on its
 *  way to another never takes it. */
export function renameDungeonRoom(doc: DungeonEditorDoc, key: string, name: string): DungeonEditorDoc {
  return withRoom(doc, key, { name: name.replace(/\s*[\r\n]+\s*/g, " ") });
}

/** A room's effect: ONE line of the text (a line break is the next room). */
export function setDungeonRoomEffect(doc: DungeonEditorDoc, key: string, effect: string): DungeonEditorDoc {
  return withRoom(doc, key, { effect: effect.replace(/\s*[\r\n]+\s*/g, " ") });
}

/** The entry line's box typed into (PR 4): its words as typed — emptied,
 *  the line is gone from the text (composeDungeonText). */
export function setDungeonEntry(doc: DungeonEditorDoc, text: string): DungeonEditorDoc {
  if ((doc.entry?.text ?? "") === text) return doc;
  return { ...doc, entry: doc.entry ? { ...doc.entry, text } : { text, source: null, gap: [] } };
}

/** The doc in an order where every link leads to a LATER room, the rooms
 *  kept in their order wherever the links allow (the text's order is the
 *  map's reading order); null when the links loop. Only the links that
 *  lead down already, and the one being added, are read: a link a text
 *  writes upwards stays as written (the map says so). */
function orderedFor(doc: DungeonEditorDoc, from: string, to: string): DungeonEditorDoc | null {
  const index = indexOf(doc);
  const n = doc.rooms.length;
  const children: number[][] = doc.rooms.map(() => []);
  const incoming = doc.rooms.map(() => 0);
  const add = (i: number, j: number) => {
    if (children[i]!.includes(j)) return;
    children[i]!.push(j);
    incoming[j]! += 1;
  };
  doc.rooms.forEach((room, i) => {
    for (const link of room.links) {
      const j = link.kind === "room" ? index.get(link.key) : undefined;
      if (j !== undefined && j > i) add(i, j);
    }
  });
  add(index.get(from)!, index.get(to)!);
  const order: number[] = [];
  const ready = new Set(incoming.flatMap((count, i) => (count === 0 ? [i] : [])));
  while (ready.size > 0) {
    const next = Math.min(...ready);
    ready.delete(next);
    order.push(next);
    for (const j of children[next]!) {
      incoming[j]! -= 1;
      if (incoming[j] === 0) ready.add(j);
    }
  }
  return order.length === n ? { ...doc, rooms: order.map((i) => doc.rooms[i]!) } : null;
}

/** A link ticked or unticked. A new link takes its place in the list by the
 *  rooms' reading order; a link to a room listed ABOVE the one it leaves
 *  moves rooms down the text as little as the links need (paths only go
 *  down: a "Leads to" names a room listed later). */
export function setDungeonLink(doc: DungeonEditorDoc, from: string, to: string, on: boolean): DungeonEditorDoc {
  const index = indexOf(doc);
  const i = index.get(from);
  const j = index.get(to);
  if (i === undefined || j === undefined || from === to) return doc;
  const room = doc.rooms[i]!;
  if (!on) return linksTo(room, to) ? withRoom(doc, from, { links: room.links.filter((l) => !(l.kind === "room" && l.key === to)) }) : doc;
  if (linksTo(room, to)) return doc;
  const links = [...room.links];
  const at = links.findIndex((l) => l.kind === "room" && (index.get(l.key) ?? -1) > j);
  links.splice(at < 0 ? links.length : at, 0, { kind: "room", key: to });
  const next = withRoom(doc, from, { links });
  return j < i ? (orderedFor(next, from, to) ?? next) : next;
}

/** A link naming no room, unticked. */
export function removeDungeonNameLink(doc: DungeonEditorDoc, from: string, name: string): DungeonEditorDoc {
  const room = doc.rooms.find((r) => r.key === from);
  if (!room) return doc;
  return withRoom(doc, from, { links: room.links.filter((l) => !(l.kind === "name" && l.name === name)) });
}

/** The name a new room opens with (its box focused and selected, to be
 *  typed over): "New room", "New room 2"… — never one the dungeon has, so
 *  links to it can be written at once. */
export const NEW_DUNGEON_ROOM_NAME = "New room";

function freeName(doc: DungeonEditorDoc): string {
  const taken = new Set(doc.rooms.flatMap((room) => [dungeonNameKey(room.name), dungeonNameKey(room.written)]));
  for (let n = 1; ; n++) {
    const name = n === 1 ? NEW_DUNGEON_ROOM_NAME : `${NEW_DUNGEON_ROOM_NAME} ${n}`;
    if (!taken.has(dungeonNameKey(name))) return name;
  }
}

function freeKey(doc: DungeonEditorDoc): string {
  const used = doc.rooms.map((room) => Number(room.key.slice(1))).filter(Number.isFinite);
  return `k${used.length > 0 ? Math.max(...used) + 1 : 0}`;
}

/** The caps' words when a button can't add (the add buttons are off with
 *  them — aria-disabled, the reason in their name). */
export const DUNGEON_ROOMS_CAP_REASON = `a dungeon holds at most ${DUNGEON.maxRooms} rooms`;
export const DUNGEON_LEVELS_CAP_REASON = `a dungeon holds at most ${DUNGEON.maxLevels} levels`;
export const dungeonLevelCapReason = (level: number) => `level ${level + 1} holds at most ${DUNGEON.maxRoomsPerLevel} rooms`;

export type DungeonAddResult = { doc: DungeonEditorDoc; key: string } | { reason: string };

/** The map's problems that say a link can't be drawn, or a cap is passed. */
const SHAPE_KINDS = new Set<DungeonProblem["kind"]>([
  "leads_up",
  "skips_too_far",
  "mixed_skip",
  "no_door",
  "level_too_wide",
  "too_many_levels",
]);

const problemKey = (problem: DungeonProblem) => JSON.stringify(problem);

/** The shape problems `next` has that `before` (a map of the same keys)
 *  did not. */
function newShapeProblems(before: DungeonMap, next: DungeonEditorDoc): DungeonProblem[] {
  const had = new Set(before.problems.map(problemKey));
  return dungeonStructure(next).problems.filter((p) => SHAPE_KINDS.has(p.kind) && !had.has(problemKey(p)));
}

/**
 * A room added to a level (not the start's or the end's: one start, one
 * end): after that level's rooms in the text, reached from a room on the
 * level above and leading to one on the level below — the first pair (the
 * rightmost rooms first: the new room is the level's rightmost) the map
 * draws with no new problem; else the rightmost pair, the checks saying
 * what to fix. Refused (with the cap's words) on a full level or dungeon.
 */
export function addDungeonRoom(doc: DungeonEditorDoc, level: number): DungeonAddResult {
  const view = dungeonEditorView(doc);
  const row = view.levels.find((l) => l.level === level);
  if (!row || row.start || row.end) return { reason: "a room is added to a level between the start and the end" };
  if (doc.rooms.length >= DUNGEON.maxRooms) return { reason: DUNGEON_ROOMS_CAP_REASON };
  if (row.rooms.length + row.passing.length >= DUNGEON.maxRoomsPerLevel) return { reason: dungeonLevelCapReason(level) };
  const key = freeKey(doc);
  const at = doc.rooms.findIndex((room) => {
    const at = view.rooms.get(room.key)!;
    return !at.unreached && at.level > level;
  });
  const rooms = [...doc.rooms];
  rooms.splice(at < 0 ? rooms.length - 1 : at, 0, roomOf(key, freeName(doc)));
  const base: DungeonEditorDoc = { ...doc, rooms };
  const parents = [...(view.levels.find((l) => l.level === level - 1)?.rooms ?? [])].reverse();
  const children = [...(view.levels.find((l) => l.level === level + 1)?.rooms ?? [])].reverse();
  let fallback: DungeonEditorDoc | null = null;
  for (const parent of parents) {
    for (const child of children) {
      const next = setDungeonLink(setDungeonLink(base, parent.key, key, true), key, child.key, true);
      fallback ??= next;
      if (newShapeProblems(view.structure, next).length === 0) return { doc: next, key };
    }
  }
  return { doc: fallback ?? base, key };
}

/** A level added above the end: a new room takes the end's place — every
 *  way into the end now leads to it — and leads to the end, one level
 *  down. A one-room dungeon (its start is its end) gains a new end. */
export function addDungeonLevel(doc: DungeonEditorDoc): DungeonAddResult {
  if (doc.rooms.length >= DUNGEON.maxRooms) return { reason: DUNGEON_ROOMS_CAP_REASON };
  if (dungeonStructure(doc).levels >= DUNGEON.maxLevels) return { reason: DUNGEON_LEVELS_CAP_REASON };
  const key = freeKey(doc);
  const name = freeName(doc);
  if (doc.rooms.length <= 1) {
    const only = doc.rooms[0];
    if (!only) return { doc: { ...doc, rooms: [roomOf(key, name)] }, key };
    return { doc: { ...doc, rooms: [{ ...only, links: [...only.links, { kind: "room", key }] }, roomOf(key, name)] }, key };
  }
  const end = doc.rooms[doc.rooms.length - 1]!;
  const before = doc.rooms.slice(0, -1).map((room) =>
    linksTo(room, end.key)
      ? { ...room, links: room.links.map((l): DungeonLink => (l.kind === "room" && l.key === end.key ? { kind: "room", key } : l)) }
      : room,
  );
  return { doc: { ...doc, rooms: [...before, roomOf(key, name, [{ kind: "room", key: end.key }]), end] }, key };
}

/**
 * A room removed (never the start or the end). Its links go with it, and
 * the path through it is kept: a room that led only to it leads where it
 * led, and a room only it led to is reached from a room that led to it
 * (the first the map draws with no new problem; else the first, the checks
 * saying what to fix).
 */
export function removeDungeonRoom(doc: DungeonEditorDoc, key: string): DungeonEditorDoc {
  const index = indexOf(doc);
  const i = index.get(key);
  if (i === undefined || i === 0 || i === doc.rooms.length - 1) return doc;
  const gone = doc.rooms[i]!;
  const kids = [...new Set(gone.links.flatMap((l) => (l.kind === "room" && l.key !== key && index.has(l.key) ? [l.key] : [])))];
  const parents = doc.rooms.filter((room) => room.key !== key && linksTo(room, key)).map((room) => room.key);
  let next: DungeonEditorDoc = {
    ...doc,
    rooms: doc.rooms
      .filter((room) => room.key !== key)
      .map((room) => (linksTo(room, key) ? { ...room, links: room.links.filter((l) => !(l.kind === "room" && l.key === key)) } : room)),
  };
  for (const parent of parents) {
    if (next.rooms.find((room) => room.key === parent)!.links.some((l) => l.kind === "room")) continue;
    for (const kid of kids) next = setDungeonLink(next, parent, kid, true);
  }
  for (const kid of kids) {
    if (next.rooms.some((room) => linksTo(room, kid))) continue;
    const before = dungeonStructure(next);
    const from = parents.find((room) => newShapeProblems(before, setDungeonLink(next, room, kid, true)).length === 0) ?? parents[0];
    if (from) next = setDungeonLink(next, from, kid, true);
  }
  return next;
}

/** A level between the start and the end removed: each of its rooms, as
 *  removeDungeonRoom removes one. */
export function removeDungeonLevel(doc: DungeonEditorDoc, level: number): DungeonEditorDoc {
  const row = dungeonEditorView(doc).levels.find((l) => l.level === level);
  if (!row || row.start || row.end) return doc;
  return row.rooms.reduce((next, room) => removeDungeonRoom(next, room.key), doc);
}

/** Whether a room has its own Remove button: never the start or the end;
 *  a room nothing reaches always; else one of several on its level (a
 *  level's last room goes with its level — "Remove level"). */
export function canRemoveDungeonRoom(view: DungeonEditorView, key: string): boolean {
  const room = view.rooms.get(key);
  if (!room || room.start || room.end) return false;
  if (room.unreached) return true;
  return (view.levels.find((l) => l.level === room.level)?.rooms.length ?? 0) > 1;
}

/** Whether a level has a Remove button: every level between the start's
 *  and the end's. */
export function canRemoveDungeonLevel(view: DungeonEditorView, level: number): boolean {
  const row = view.levels.find((l) => l.level === level);
  return Boolean(row && !row.start && !row.end);
}

/**
 * What a removal RE-WIRED (removeDungeonRoom's path kept through the room):
 * every link one of the remaining rooms gained, compared before and after —
 * never a second re-wiring rule. In words, the rooms by what the editor now
 * calls them, in its order: the rooms that now lead somewhere new ("“Gate”
 * now leads to “Crypt”"; "now also leads to" when a room kept a way out of
 * its own), then the rooms now reached from somewhere new ("“Crypt” is now
 * reached from “Gate”"; "is now also reached from" when another room still
 * led there) — rooms with the same change named together ("“A” and “B” are
 * now reached from “Gate”"). Empty when the removal re-wired nothing (a link
 * lost with the room is no change of another room's).
 */
export function dungeonRewiring(before: DungeonEditorDoc, after: DungeonEditorDoc): string[] {
  const roomLinks = (room: DungeonEditorRoom) => new Set(room.links.flatMap((l) => (l.kind === "room" ? [l.key] : [])));
  const was = new Map(before.rooms.map((room) => [room.key, roomLinks(room)]));
  const now = new Map(after.rooms.map((room) => [room.key, roomLinks(room)]));
  const view = dungeonEditorView(after);
  // The editor's order: levels top to bottom, then the rooms nothing reaches.
  const order = [...view.levels.flatMap((level) => level.rooms), ...view.unreached].map((at) => at.key);
  const label = (key: string) => q(view.rooms.get(key)?.label ?? "");
  const gained = new Map<string, string[]>();
  const reachedFrom = new Map<string, string[]>();
  for (const from of order) {
    const old = was.get(from);
    if (!old) continue;
    for (const to of order) {
      if (!now.get(from)?.has(to) || old.has(to)) continue;
      gained.set(from, [...(gained.get(from) ?? []), to]);
      reachedFrom.set(to, [...(reachedFrom.get(to) ?? []), from]);
    }
  }
  /** Rooms with the same change, together (in the order first met). */
  const grouped = (changes: Map<string, string[]>, also: (key: string, others: string[]) => boolean) => {
    const groups = new Map<string, { rooms: string[]; others: string[]; also: boolean }>();
    for (const [key, others] of changes) {
      const isAlso = also(key, others);
      const id = `${isAlso}|${others.join(",")}`;
      const group = groups.get(id) ?? { rooms: [], others, also: isAlso };
      group.rooms.push(key);
      groups.set(id, group);
    }
    return [...groups.values()];
  };
  const leads = grouped(gained, (from, tos) => (now.get(from)?.size ?? 0) > tos.length).map((g) => {
    const one = g.rooms.length === 1;
    return `${listPhrase(g.rooms.map(label))} now ${g.also ? "also " : ""}${one ? "leads" : "lead"} to ${listPhrase(g.others.map(label))}`;
  });
  const reached = grouped(reachedFrom, (to, froms) => order.filter((key) => now.get(key)?.has(to)).length > froms.length).map((g) => {
    const one = g.rooms.length === 1;
    return `${listPhrase(g.rooms.map(label))} ${one ? "is" : "are"} now ${g.also ? "also " : ""}reached from ${listPhrase(g.others.map(label))}`;
  });
  return [...leads, ...reached];
}

/** The editor's note after a removal (`what`: "“Hall”", "level 2"), or
 *  null when it re-wired nothing (dungeonRewiring). */
export function dungeonRemovalNote(what: string, before: DungeonEditorDoc, after: DungeonEditorDoc): string | null {
  const changes = dungeonRewiring(before, after);
  return changes.length > 0 ? `Removing ${what}: ${changes.join("; ")}.` : null;
}

// ---------------------------------------------------------------------------
// The links a room offers
// ---------------------------------------------------------------------------

export type DungeonLinkChoice = {
  /** The room it leads to (its key) — null for a name no room has. */
  to: string | null;
  /** The room's name as drawn ("Room 3" before it has one), or the name. */
  label: string;
  /** Where it sits from the room it leaves: one level down, two (it skips
   *  a level: the room stretches down), or not reached yet. */
  place: "below" | "skip" | "unreached" | "other";
  ticked: boolean;
  /** Why an unticked link can't be drawn — the box is OFF with these words
   *  in its name. */
  reason: string | null;
  /** What is wrong with a ticked link (it can still be unticked). */
  problem: string | null;
};

const q = (label: string) => `“${label}”`;

/** A structure problem (rooms named by key) in the maker's words, with the
 *  rooms' labels. */
function namedProblem(problem: DungeonProblem, label: (key: string) => string): string {
  const named = { ...problem } as Record<string, unknown>;
  for (const field of ["room", "from", "to"]) {
    if (typeof named[field] === "string") named[field] = label(named[field] as string);
  }
  return dungeonProblemMessage(named as DungeonProblem);
}

/** Why ticking `from` → `to` breaks the map: the first new problem, in a
 *  link's words. */
function linkReason(problem: DungeonProblem, from: string, to: string, label: (key: string) => string): string {
  const ours = "from" in problem && problem.from === from;
  if (problem.kind === "no_door" && ours && problem.to === to) return "too far apart for a door";
  if (problem.kind === "mixed_skip" && ours && problem.to === to) return "it is two levels down, and this room already leads to the level just below it";
  if (problem.kind === "mixed_skip" && ours) return `this room skips a level to ${q(label(problem.to))}: all its ways out must skip`;
  if (problem.kind === "skips_too_far" && ours && problem.to === to) return "it is more than one level down";
  if (problem.kind === "leads_up") return `${q(label(to))} leads down to this room: a path can’t loop back up`;
  if (problem.kind === "level_too_wide") return `level ${problem.level} would hold ${problem.count} rooms (at most ${DUNGEON.maxRoomsPerLevel})`;
  if (problem.kind === "too_many_levels") return `the map would be ${problem.count} levels deep (at most ${DUNGEON.maxLevels})`;
  return `it would break the map: ${namedProblem(problem, label)}`;
}

const LINK_KINDS = new Set<DungeonProblem["kind"]>(["leads_up", "skips_too_far", "mixed_skip", "no_door"]);

/**
 * Where a room may lead, as the editor's ticks: the rooms one and two
 * levels below it and every room nothing reaches yet (the end leads
 * nowhere), plus every link it has. An unticked one the map can't draw is
 * OFF with its reason (read from the map that ticking it would make: the
 * module's rules, never a second reading); a ticked one keeps its problem
 * beside it and can be unticked; a name no room has is a ticked one to
 * untick.
 */
export function dungeonLinkChoices(doc: DungeonEditorDoc, view: DungeonEditorView, key: string): DungeonLinkChoice[] {
  const room = doc.rooms.find((r) => r.key === key);
  const at = view.rooms.get(key);
  if (!room || !at) return [];
  const label = (k: string) => view.rooms.get(k)?.label ?? k;
  const linked = new Set(room.links.flatMap((l) => (l.kind === "room" ? [l.key] : [])));
  const order = [...view.levels.flatMap((l) => l.rooms), ...view.unreached];
  const out: DungeonLinkChoice[] = [];
  for (const target of order) {
    if (target.key === key && !linked.has(key)) continue;
    const offered =
      target.key !== key && !at.end && (target.unreached ? !target.start : target.level === at.level + 1 || target.level === at.level + 2);
    if (!linked.has(target.key) && !offered) continue;
    const place = target.unreached ? "unreached" : target.level === at.level + 1 ? "below" : target.level === at.level + 2 ? "skip" : "other";
    if (linked.has(target.key)) {
      const problem = view.structure.problems.find((p) => LINK_KINDS.has(p.kind) && "from" in p && p.from === key && p.to === target.key);
      out.push({ to: target.key, label: target.label, place, ticked: true, reason: null, problem: problem ? namedProblem(problem, label) : null });
      continue;
    }
    const broken = newShapeProblems(view.structure, setDungeonLink(doc, key, target.key, true))[0];
    out.push({ to: target.key, label: target.label, place, ticked: false, reason: broken ? linkReason(broken, key, target.key, label) : null, problem: null });
  }
  for (const link of room.links) {
    if (link.kind !== "name") continue;
    out.push({
      to: null,
      label: link.name,
      place: "other",
      ticked: true,
      reason: null,
      problem: `No room is called ${q(dungeonRoomLabel(link.name) || link.name)}: untick it, or give a room that name.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// A room's own words
// ---------------------------------------------------------------------------

export const DUNGEON_NAME_DASH_NOTE =
  "A room name can’t hold a spaced dash: on the card the dash parts the name from what happens.";
export const DUNGEON_NAME_COMMA_NOTE =
  "A room name can’t hold a comma: a “Leads to” list is split at its commas, so no room could lead here.";
export const DUNGEON_NAME_BRACKETS_NOTE =
  "A room name can’t hold brackets: a “Leads to” list ends at the first one, so no room could lead here.";
export const DUNGEON_EFFECT_LEADS_TO_NOTE =
  "An effect can’t end with “(Leads to: …)” — tick the rooms this one leads to instead.";

/** What keeps a name from reading back out of the text (as a room's name,
 *  and in another room's "Leads to"), or null. */
export function dungeonRoomNameNote(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (parseDungeonLine(dungeonRoomLine({ name: trimmed, effect: "x", leadsTo: [] }), 0)?.name !== trimmed) return DUNGEON_NAME_DASH_NOTE;
  const asLink = parseDungeonLine(dungeonRoomLine({ name: "x", effect: "x", leadsTo: [trimmed] }), 0)?.leadsTo ?? [];
  if (asLink.length === 1 && asLink[0] === trimmed) return null;
  return trimmed.includes(",") ? DUNGEON_NAME_COMMA_NOTE : DUNGEON_NAME_BRACKETS_NOTE;
}

// ---------------------------------------------------------------------------
// A name box that says other than the card
// ---------------------------------------------------------------------------

/** What a room's name box says when the card still calls it by another
 *  name (dungeonTextNames) — in words of what the boxes SHOW: `kept` the
 *  name the card holds for this room, `name` what its box says. A note under
 *  the box, and — the save waits for it — the field's error. */
const NAME_GAP = {
  empty: (kept: string) => `This room needs a name: the card still calls it ${kept}, and the save waits until it has one.`,
  twin: (name: string, kept: string) =>
    `Another room is called ${name}: give this room a name of its own. Until then the card still calls it ${kept}, and the save waits.`,
  heldByEmpty: (name: string, holder: string, kept: string) =>
    `The card still calls ${holder} ${name} — its name box is empty: name ${holder}, or give this room another name. Until then the card calls this one ${kept}, and the save waits.`,
  heldBy: (name: string, holder: string, kept: string) =>
    `${name} is still the card’s name for the room whose box says ${holder}: give this room another name. Until then the card calls this one ${kept}, and the save waits.`,
};

/** What the entry line's box says while the card would not read it as one
 *  (PR 4) — a note under the box, and what the save waits for. */
export const DUNGEON_ENTRY_SHAPE_NOTE =
  "The entry line can’t hold a spaced dash or “(Leads to: …)”: the card would read it as a room. Reword it, or make it a room of its own.";
export const DUNGEON_ENTRY_ALONE_NOTE =
  "Name the start room: the entry line comes before the rooms, and on its own the card reads it as a room.";

let nameGapPatterns: RegExp[] | null = null;

/** Whether `message` is one a name box says (NAME_GAP), for any names. */
export function isDungeonNameGapMessage(message: string): boolean {
  if (message === DUNGEON_ENTRY_SHAPE_NOTE || message === DUNGEON_ENTRY_ALONE_NOTE) return true;
  if (!nameGapPatterns) {
    const ANY = "\u0001";
    nameGapPatterns = [NAME_GAP.empty(ANY), NAME_GAP.twin(ANY, ANY), NAME_GAP.heldByEmpty(ANY, ANY, ANY), NAME_GAP.heldBy(ANY, ANY, ANY)].map(
      (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\u0001/g, "[^]*?")}$`),
    );
  }
  return nameGapPatterns.some((pattern) => pattern.test(message));
}

export type DungeonNameGap = {
  key: string;
  /** Its name box's anchor (a blocked save focuses it). */
  field: string;
  message: string;
};

/**
 * Every room whose name box says other than the card — its box emptied, or
 * holding a name another room has (on its box, or in the text the card
 * keeps for it) — in the editor's order. The text keeps the room's last
 * name of its own meanwhile (dungeonTextNames: read again, nothing is
 * lost), and the SAVE waits (the creator's form schema, the first one): a
 * card is never saved under a name the maker no longer sees.
 */
export function dungeonNameGaps(doc: DungeonEditorDoc, view: DungeonEditorView = dungeonEditorView(doc)): DungeonNameGap[] {
  const names = dungeonTextNames(doc);
  const shown = (name: string) => q(dungeonRoomLabel(name) || name);
  const out: DungeonNameGap[] = [];
  // The entry line's box first (PR 4): words the card would read as a room,
  // or an entry line with no room written after it (alone, it is one).
  const entry = writtenEntry(doc);
  if (entry && !isDungeonEntryShaped(entry.text)) {
    out.push({ key: DUNGEON_ENTRY_KEY, field: DUNGEON_ENTRY_ANCHOR, message: DUNGEON_ENTRY_SHAPE_NOTE });
  } else if (entry && doc.rooms.every(isUnwrittenRoom)) {
    out.push({ key: doc.rooms[0]?.key ?? DUNGEON_ENTRY_KEY, field: dungeonRoomAnchor(0, "name"), message: DUNGEON_ENTRY_ALONE_NOTE });
  }
  for (const at of [...view.levels.flatMap((level) => level.rooms), ...view.unreached]) {
    const room = doc.rooms[at.index]!;
    const kept = names.get(room.key) ?? "";
    const box = room.name.trim();
    if (isUnwrittenRoom(room) || !kept || kept === box || at.textIndex === null) continue;
    const key = dungeonNameKey(box);
    const twin = box ? doc.rooms.find((r) => r.key !== room.key && dungeonNameKey(r.name) === key) : undefined;
    const holder = box && !twin ? doc.rooms.find((r) => r.key !== room.key && dungeonNameKey(names.get(r.key) ?? "") === key) : undefined;
    const message = !box
      ? NAME_GAP.empty(shown(kept))
      : twin
        ? NAME_GAP.twin(shown(box), shown(kept))
        : holder && !holder.name.trim()
          ? NAME_GAP.heldByEmpty(shown(box), view.rooms.get(holder.key)?.label ?? "another room", shown(kept))
          : NAME_GAP.heldBy(shown(box), shown(holder?.name.trim() || box), shown(kept));
    out.push({ key: room.key, field: dungeonRoomAnchor(at.textIndex, "name"), message });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The doc the creator form holds
// ---------------------------------------------------------------------------

/** The doc the maker is editing, while the text is still the one it wrote
 *  (else null: the text arrived another way — read it as rooms again). */
export function activeDungeonDraft(draft: DungeonEditorDoc | null | undefined, rulesText: string | null | undefined): DungeonEditorDoc | null {
  return draft && composeDungeonText(draft) === (rulesText ?? "") ? draft : null;
}

/** The room editor's doc, held by the creator form (its save reads the
 *  name boxes, dungeonNameGaps; another card — an import, Start over —
 *  empties it), so a visit to another step keeps what the boxes show. */
export type DungeonDraftStore = {
  get: () => DungeonEditorDoc | null;
  set: (draft: DungeonEditorDoc | null) => void;
  subscribe: (listener: () => void) => () => void;
};

/** A draft store (the creator form's; a bare editor makes its own). */
export function createDungeonDraftStore(): DungeonDraftStore {
  let draft: DungeonEditorDoc | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => draft,
    set: (next) => {
      if (next === draft) return;
      draft = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** What keeps an effect from reading back out of its room's line, or null. */
export function dungeonRoomEffectNote(effect: string, hasLinks: boolean): string | null {
  const trimmed = effect.trim();
  if (!trimmed) return null;
  const back = parseDungeonLine(dungeonRoomLine({ name: "x", effect: trimmed, leadsTo: hasLinks ? ["y"] : [] }), 0);
  return back?.effect === trimmed ? null : DUNGEON_EFFECT_LEADS_TO_NOTE;
}

/** The doc with a room's boxes in print's typography (on blur) — BOX BY
 *  BOX: on an edit (`opened`, the stored text) a name or an effect the card
 *  opened with is left as it is (an edit never changes a box its maker did
 *  not touch: an effect edited never sets the room's name); a new card's
 *  are set. The server's rule (dungeonKeptBoxesOf). */
export function tidyDungeonRoom(doc: DungeonEditorDoc, key: string, opened: string | null | undefined): DungeonEditorDoc {
  const room = doc.rooms.find((r) => r.key === key);
  if (!room || isUnwrittenRoom(room)) return doc;
  const keep = opened == null ? null : dungeonKeptBoxesOf(opened);
  // (Print's ONE rule for a room, the server's too: a name as a name.)
  const set = dungeonRoomTypography(room);
  const name = keep?.name(room.name) ? room.name : set.name;
  const effect = keep?.effect(room.effect) ? room.effect : set.effect;
  let next = doc;
  if (name !== room.name) next = renameDungeonRoom(next, key, name);
  if (effect !== room.effect) next = setDungeonRoomEffect(next, key, effect);
  return next;
}

/** The maker leaves a room's box (its name's or its effect's): its words in
 *  print's typography (tidyDungeonRoom), a name of its own kept from then
 *  on as the one the text holds while the box is emptied (`written`), and a
 *  link the text wrote to a name no room had becomes the link to the room
 *  that now has that name — the one moment a typed name takes a link
 *  (renameDungeonRoom never does). */
export function commitDungeonRoom(doc: DungeonEditorDoc, key: string, opened: string | null | undefined): DungeonEditorDoc {
  return withResolvedLinks(withSettledNames(tidyDungeonRoom(doc, key, opened)));
}

/** The maker leaves the entry line's box: its words in print's typography
 *  as rules text (dungeonEntryTypography) — on an edit, words the card
 *  opened with are left as they are (dungeonKeptBoxesOf: the server's
 *  rule). */
export function commitDungeonEntry(doc: DungeonEditorDoc, opened: string | null | undefined): DungeonEditorDoc {
  const entry = writtenEntry(doc);
  if (!entry) return doc;
  const keep = opened == null ? null : dungeonKeptBoxesOf(opened);
  if (keep?.entry(entry.text)) return doc;
  const set = dungeonEntryTypography(entry.text.trim());
  return set === entry.text.trim() ? doc : setDungeonEntry(doc, set);
}

/** The whole text in print's typography ROOM BY ROOM, BOX BY BOX (the
 *  plain text box's blur, a new card's or an edit's): each room's name and
 *  effect — on an edit only a box the card did not open with — a name as a
 *  name, and every link following a name that was set (lib/validation/
 *  print-typography.ts dungeonRulesTypography: the server's own pass). */
export function dungeonTextTypeset(text: string, opened: string | null | undefined): string {
  return dungeonRulesTypography(text, opened == null ? null : dungeonKeptBoxesOf(opened));
}

// ---------------------------------------------------------------------------
// A blocked save: where its first problem is fixed
// ---------------------------------------------------------------------------

/** The editor's anchors (`data-field-anchor`, lib/creator/focus-field.ts):
 *  under `rules_text`, so a blocked save opens the Text step. A room is
 *  named by its place among the TEXT's rooms. */
export const DUNGEON_EDITOR_ANCHOR = "rules_text.dungeon";
export const dungeonRoomAnchor = (textIndex: number, part?: "name" | "effect" | "links") =>
  `${DUNGEON_EDITOR_ANCHOR}.room_${textIndex}${part ? `.${part}` : ""}`;
export const dungeonLevelAnchor = (level: number) => `${DUNGEON_EDITOR_ANCHOR}.level_${level}`;
/** The entry line's box (PR 4), and the key its gap is listed under. */
export const DUNGEON_ENTRY_ANCHOR = `${DUNGEON_EDITOR_ANCHOR}.entry`;
const DUNGEON_ENTRY_KEY = "entry";
/** The plain text box under "Edit the rooms as text" — where an error no
 *  room or level holds (the text's length) is fixed. */
export const DUNGEON_TEXT_ANCHOR = `${DUNGEON_EDITOR_ANCHOR}.text`;

/**
 * The first problem a save waits for (dungeonTextError's, lib/cards/
 * dungeon.ts) and the part of the editor that fixes it: a room's name or
 * effect, the links of the room a bad link leaves, a room nothing reaches,
 * a level too wide — else the editor itself. Null when the text saves.
 */
export function dungeonBlocked(rulesText: string | null | undefined): { field: string; message: string } | null {
  const problem = dungeonMap(rulesText).problems[0];
  if (!problem) return null;
  const message = dungeonProblemMessage(problem);
  const rooms = parseDungeonText(rulesText);
  const named = (name: string) => rooms.findIndex((room) => room.name === name);
  const at = (index: number, part?: "name" | "effect" | "links") =>
    index >= 0 ? dungeonRoomAnchor(index, part) : DUNGEON_EDITOR_ANCHOR;
  switch (problem.kind) {
    case "empty":
      return { field: dungeonRoomAnchor(0, "name"), message };
    case "missing_name":
      return { field: at(rooms.findIndex((room) => room.line === problem.line), "name"), message };
    case "missing_effect":
      return { field: at(named(problem.room), "effect"), message };
    case "duplicate_name": {
      const key = dungeonNameKey(problem.room);
      const first = rooms.findIndex((room) => dungeonNameKey(room.name) === key);
      return { field: at(rooms.findIndex((room, i) => i > first && dungeonNameKey(room.name) === key), "name"), message };
    }
    case "no_way_in":
      return { field: at(named(problem.room)), message };
    case "no_way_out":
      return { field: at(named(problem.room), "links"), message };
    case "unknown_room":
    case "leads_up":
    case "skips_too_far":
    case "mixed_skip":
    case "no_door":
      return { field: at(named(problem.from), "links"), message };
    case "level_too_wide":
      return { field: dungeonLevelAnchor(problem.level - 1), message };
    case "too_many_levels":
    case "too_many_rooms":
      return { field: DUNGEON_EDITOR_ANCHOR, message };
  }
}

/** Where a blocked save's rules-text error is fixed on the dungeon frame:
 *  the name box that says other than the card (the editor's `draft`, while
 *  it is the text's: dungeonNameGaps), else the editor's part for the map's
 *  first problem (dungeonBlocked) — each while the message IS that one; an
 *  error neither makes (the text's length) — the plain text box. A message
 *  of theirs that is not this text's (the maker fixed it a moment ago, and
 *  the form has not read the text again) is routed nowhere — never to the
 *  text's fold. The form's blocked save focuses the place; the editor shows
 *  the error there. */
export function dungeonErrorField(
  rulesText: string | null | undefined,
  message: string | null | undefined,
  draft: DungeonEditorDoc | null = null,
): string | null {
  if (!message) return null;
  const gap = draft ? dungeonNameGaps(draft)[0] : undefined;
  if (gap && gap.message === message) return gap.field;
  const blocked = dungeonBlocked(rulesText);
  if (blocked && blocked.message === message) return blocked.field;
  return isDungeonProblemMessage(message) || isDungeonNameGapMessage(message) ? null : DUNGEON_TEXT_ANCHOR;
}
