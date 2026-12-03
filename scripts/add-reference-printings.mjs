#!/usr/bin/env node
// ---------------------------------------------------------------------------
// add-reference-printings.mjs — write frame reference printings into
// tests/unit/cards/fixtures/reference-printings.json, trimmed by
// scripts/lib/reference-printings.mjs (`flavor_name` kept: TODO 4.36).
//
//   node scripts/add-reference-printings.mjs <cards.json>
//
// <cards.json>: what Scryfall's POST /cards/collection answers (`{ data: […] }`)
// or a plain array of Scryfall cards — fetched by hand, so the test fixture
// is read with no network. A record already in the fixture is replaced on
// its line; a new one is appended; nothing else changes.
// ---------------------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withReferencePrintings } from "./lib/reference-printings.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE = path.join(ROOT, "tests/unit/cards/fixtures/reference-printings.json");

const input = process.argv[2];
if (!input) {
  console.error("usage: node scripts/add-reference-printings.mjs <cards.json>");
  process.exit(2);
}
const parsed = JSON.parse(fs.readFileSync(input, "utf8"));
const cards = Array.isArray(parsed) ? parsed : parsed?.data;
if (!Array.isArray(cards) || cards.length === 0) throw new Error(`${input}: no cards (an array, or a /cards/collection answer)`);
fs.writeFileSync(FIXTURE, withReferencePrintings(fs.readFileSync(FIXTURE, "utf8"), cards));
console.log(`${cards.length} record(s) written to ${path.relative(ROOT, FIXTURE)}`);
