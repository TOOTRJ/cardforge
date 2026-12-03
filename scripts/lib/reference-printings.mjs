// ---------------------------------------------------------------------------
// The trimmer of tests/unit/cards/fixtures/reference-printings.json: a
// frame reference printing's Scryfall record cut down to what the frame
// signature registry, the import mapper and the reference validator read
// (tests/unit/cards/frame-reference-signatures.test.ts), keyed by Scryfall
// id, one record per line. Pure and dependency-free;
// scripts/add-reference-printings.mjs writes records through it (new
// references only — the older records were trimmed before it and are left
// as they are).
//
// `flavor_name` is KEPT (TODO 4.36, the re-check of #855): a flavour-name
// printing imports with its own gap (a source-material printing's italic
// real-name line, 4.36b; a nickname, 6.3), and a reference must be SEEN to
// have none — a trimmer that dropped it would let a flavour-name printing
// pass as a plain one. So is a face's, on a multi-face record.
// ---------------------------------------------------------------------------

/** A record's fields, in the order they are written. */
export const REFERENCE_PRINTING_FIELDS = [
  "id",
  "name",
  "flavor_name",
  "layout",
  "lang",
  "set",
  "set_name",
  "set_type",
  "collector_number",
  "rarity",
  "released_at",
  "frame",
  "frame_effects",
  "border_color",
  "full_art",
  "textless",
  "security_stamp",
  "promo_types",
  "finishes",
  "keywords",
  "type_line",
  "mana_cost",
  "colors",
  "color_identity",
  "oracle_text",
  "flavor_text",
  "power",
  "toughness",
  "loyalty",
  "produced_mana",
  "artist",
  "card_faces",
];

/** A face's fields (`card_faces[n]`), in the order they are written. */
export const REFERENCE_FACE_FIELDS = ["name", "flavor_name", "mana_cost", "type_line", "oracle_text", "colors", "power", "toughness", "loyalty"];

const pick = (source, fields) => Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));

/**
 * One Scryfall card as the fixture keeps it.
 * @param {Record<string, unknown>} card
 * @returns {Record<string, unknown>}
 */
export function trimReferencePrinting(card) {
  if (!card || typeof card !== "object" || typeof card.id !== "string") throw new Error("a Scryfall card object with an id");
  const record = pick(card, REFERENCE_PRINTING_FIELDS);
  if (Array.isArray(card.card_faces)) record.card_faces = card.card_faces.map((face) => pick(face ?? {}, REFERENCE_FACE_FIELDS));
  return record;
}

/**
 * The fixture's text with `cards` written in: a record already there is
 * replaced on its own line, a new one appended; every other line is left
 * byte for byte (the file is one `  "<id>": {…}` line per record).
 * @param {string} text the fixture as it is
 * @param {Record<string, unknown>[]} cards full Scryfall cards
 */
export function withReferencePrintings(text, cards) {
  const fresh = new Map(cards.map((card) => [card.id, trimReferencePrinting(card)]));
  const line = (record) => `  ${JSON.stringify(record.id)}: ${JSON.stringify(record)}`;
  const lines = text.replace(/\n+$/, "").split("\n");
  const close = lines.pop();
  if (lines[0] !== "{" || close !== "}") throw new Error("not the fixture's shape: one record per line between { and }");
  const body = lines.slice(1).map((text) => {
    const id = /^ {2}"([^"]+)": /.exec(text)?.[1];
    if (!id) throw new Error(`not a record line: ${text.slice(0, 60)}`);
    const record = fresh.get(id);
    if (!record) return text.replace(/,$/, "");
    fresh.delete(id);
    return line(record);
  });
  body.push(...[...fresh.values()].map(line));
  const out = `{\n${body.join(",\n")}\n}\n`;
  JSON.parse(out);
  return out;
}
