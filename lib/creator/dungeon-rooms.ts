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
// a room to another level.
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

import {
  DUNGEON,
  DUNGEON_LEADS_TO,
  dungeonLineHead,
  dungeonMap,
  dungeonNameKey,
  dungeonProblemMessage,
  dungeonRoomLabel,
  dungeonRoomLine,
  mapDungeonLineHeads,
  parseDungeonLine,
  parseDungeonText,
  type DungeonMap,
  type DungeonProblem,
} from "@/lib/cards/dungeon";
import { printTypography } from "@/lib/validation/print-typography";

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
  effect: string;
  links: DungeonLink[];
  /** The line of the text it was read from, kept byte for byte while the
   *  room still says what it said; null for a room the editor added. */
  source: string | null;
  /** The blank lines before it, as the text has them. */
  gap: string[];
};

export type DungeonEditorDoc = {
  rooms: DungeonEditorRoom[];
  /** The blank lines after the last room. */
  trailing: string[];
  /** The text's line ending (its first one), kept on every rewrite. */
  eol: string;
};

const roomOf = (key: string, name = "", links: DungeonLink[] = []): DungeonEditorRoom => ({
  key,
  name,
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
  return { rooms: [roomOf("k0", "", [{ kind: "room", key: "k1" }]), roomOf("k1")], trailing: [], eol: "\n" };
}

/** A name link that names a room becomes a link to that room (its first,
 *  as the map reads a name). */
function withResolvedLinks(doc: DungeonEditorDoc): DungeonEditorDoc {
  const first = new Map<string, string>();
  for (const room of doc.rooms) {
    const name = dungeonNameKey(room.name);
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
  let gap: string[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, at) => {
    const parsed = parseDungeonLine(line, at);
    if (!parsed) {
      gap.push(line);
      return;
    }
    rooms.push({
      key: `k${rooms.length}`,
      name: parsed.name,
      effect: parsed.effect,
      links: parsed.leadsTo.map((name) => ({ kind: "name", name })),
      source: line,
      gap,
    });
    gap = [];
  });
  return withResolvedLinks({ rooms, trailing: gap, eol });
}

/** The names a room's links write: the linked rooms' names now (a room with
 *  no name yet writes none), a name link as written. */
function linkNames(room: DungeonEditorRoom, names: ReadonlyMap<string, string>): string[] {
  return room.links.flatMap((link) => {
    const name = link.kind === "room" ? names.get(link.key) : link.name;
    return name !== undefined && name.trim() ? [name.trim()] : [];
  });
}

const namesOf = (doc: DungeonEditorDoc) => new Map(doc.rooms.map((room) => [room.key, room.name]));

/** A room's line in the text: the line it was read from while it still
 *  says the same; its name and effect as typed with new links when only
 *  its links changed; else Oracle's shape (dungeonRoomLine). */
export function dungeonEditorLine(room: DungeonEditorRoom, names: ReadonlyMap<string, string>): string {
  const leadsTo = linkNames(room, names);
  if (room.source !== null) {
    const read = parseDungeonLine(room.source, 0);
    if (read && read.name === room.name.trim() && read.effect === room.effect.trim()) {
      // (Links that still name the same rooms — the map folds case and
      // print's quotes — are the same links: "(leads to: hall)" stays.)
      if (read.leadsTo.length === leadsTo.length && read.leadsTo.every((name, i) => dungeonNameKey(name) === dungeonNameKey(leadsTo[i]!))) {
        return room.source;
      }
      const head = dungeonLineHead(room.source);
      return leadsTo.length > 0 ? `${head} (${DUNGEON_LEADS_TO}: ${leadsTo.join(", ")})` : head;
    }
  }
  return dungeonRoomLine({ name: room.name, effect: room.effect, leadsTo });
}

/** The rules text of the doc: every room's line (a room not written yet
 *  left out) with the blank lines where they were. */
export function composeDungeonText(doc: DungeonEditorDoc): string {
  const names = namesOf(doc);
  const lines: string[] = [];
  for (const room of doc.rooms) {
    if (isUnwrittenRoom(room)) continue;
    lines.push(...room.gap, dungeonEditorLine(room, names));
  }
  lines.push(...doc.trailing);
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
  const names = namesOf(doc);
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

/** A room renamed: every link to it writes the new name (it is a link to
 *  the room, not to the words), and a link naming a room no room had —
 *  that this name now is — becomes a link to it. */
export function renameDungeonRoom(doc: DungeonEditorDoc, key: string, name: string): DungeonEditorDoc {
  return withResolvedLinks(withRoom(doc, key, { name: name.replace(/\s*[\r\n]+\s*/g, " ") }));
}

/** A room's effect: ONE line of the text (a line break is the next room). */
export function setDungeonRoomEffect(doc: DungeonEditorDoc, key: string, effect: string): DungeonEditorDoc {
  return withRoom(doc, key, { effect: effect.replace(/\s*[\r\n]+\s*/g, " ") });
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
  const taken = new Set(doc.rooms.map((room) => dungeonNameKey(room.name)));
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

/** What keeps an effect from reading back out of its room's line, or null. */
export function dungeonRoomEffectNote(effect: string, hasLinks: boolean): string | null {
  const trimmed = effect.trim();
  if (!trimmed) return null;
  const back = parseDungeonLine(dungeonRoomLine({ name: "x", effect: trimmed, leadsTo: hasLinks ? ["y"] : [] }), 0);
  return back?.effect === trimmed ? null : DUNGEON_EFFECT_LEADS_TO_NOTE;
}

/** A room's name and effect in print's typography (TODO 6.11): the name a
 *  name's (two hyphens an unspaced dash — a spaced one would part it from
 *  its effect), the effect rules text's. The editor applies it when a box
 *  loses focus, and only to a room whose line is not one the card opened
 *  with; the server's pass over an edited line (lib/validation/
 *  print-typography.ts) then leaves it as it is. */
export function tidiedDungeonRoom(room: Pick<DungeonEditorRoom, "name" | "effect">): { name: string; effect: string } {
  return { name: printTypography(room.name, "name"), effect: printTypography(room.effect, "rules") };
}

/** The rooms of the text the card OPENED with (an edit's stored text) —
 *  each line's head, its name and effect, as a form control hands it back:
 *  what a blur leaves as it is. */
function openedHeadsOf(opened: string | null | undefined): Set<string> {
  return new Set(
    (opened ?? "")
      .split(/\r\n|\r|\n/)
      .map((line) => dungeonLineHead(line).trim())
      .filter(Boolean),
  );
}

/** The doc with a room's name and effect in print's typography (on blur) —
 *  unless they are a room the card opened with: an edit never changes a
 *  room its maker did not touch (its links alone changing is no edit of
 *  its words). */
export function tidyDungeonRoom(doc: DungeonEditorDoc, key: string, opened: string | null | undefined): DungeonEditorDoc {
  const room = doc.rooms.find((r) => r.key === key);
  if (!room || isUnwrittenRoom(room)) return doc;
  if (openedHeadsOf(opened).has(dungeonLineHead(dungeonEditorLine(room, namesOf(doc))).trim())) return doc;
  const tidied = tidiedDungeonRoom(room);
  let next = doc;
  if (tidied.name !== room.name) next = renameDungeonRoom(next, key, tidied.name);
  if (tidied.effect !== room.effect) next = setDungeonRoomEffect(next, key, tidied.effect);
  return next;
}

/** The whole text in print's typography ROOM BY ROOM (the plain text
 *  box's blur on an edit): each line's name and effect, unless they are a
 *  room the card opened with — each room is a field of the room editor of
 *  its own — and never a "(Leads to: …)" by itself (mapDungeonLineHeads).
 *  The server reads an edited dungeon's text the same way (lib/validation/
 *  print-typography.ts). */
export function dungeonTextTypeset(text: string, opened: string | null | undefined): string {
  const kept = openedHeadsOf(opened);
  return mapDungeonLineHeads(text, (head) => (kept.has(head.trim()) ? head : printTypography(head, "rules")));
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
 *  the editor's part for the map's first problem (dungeonBlocked), else —
 *  an error the map does not make — the plain text box. The form's blocked
 *  save focuses it; the editor shows the error there. */
export function dungeonErrorField(rulesText: string | null | undefined, message: string | null | undefined): string | null {
  if (!message) return null;
  const blocked = dungeonBlocked(rulesText);
  return blocked && blocked.message === message ? blocked.field : DUNGEON_TEXT_ANCHOR;
}
