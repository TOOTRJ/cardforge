import satori, { type Font } from "satori";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { RulesBoxBake } from "@/lib/render/card-image";
import {
  MANA_FONT_BYTES,
  MPLANTIN_FONT_BYTES,
  MPLANTIN_ITALIC_FONT_BYTES,
} from "@/lib/render/card-fonts";
import { loadLocalAdditionalAsset } from "@/lib/render/fallback-assets";
import {
  adventureRulesLayout,
  reminderBandLayout,
  mainRulesLayout,
  rulesDraw,
  secondFaceRulesLayout,
  type DrawnStats,
} from "@/lib/cards/rules-box";
import {
  RULES_TARGETS,
  RULES_TARGET_SCALE,
  layoutRulesAt,
  linePositions,
  rectPx,
  type RulesLayout,
  type RulesTarget,
} from "@/lib/cards/rules-layout";
import { sagaRail, sagaRailDrawing, type SagaRail } from "@/lib/cards/saga-rail";
import { M15_HOLO_STAMP_KEEP_OUT } from "@/lib/cards/holo-stamp";
import { STATION, parseStationText, type StationText } from "@/lib/cards/station";
import { stationLayout, type StationLayout } from "@/lib/cards/station-layout";
import { levelerLayout, type LevelerLayout } from "@/lib/cards/leveler-layout";
import { LEVELER, parseLevelerText } from "@/lib/cards/leveler";
import levelerOracle from "@/tests/unit/scryfall/fixtures/leveler-printings.json";
import { mutateLayout, type MutateLayout } from "@/lib/cards/mutate-layout";
import { MUTATE, MUTATE_REMINDER } from "@/lib/cards/mutate";
import mutateOracle from "@/tests/unit/scryfall/fixtures/mutate-printings.json";
import { prototypeLayout } from "@/lib/cards/prototype-layout";
import { PROTOTYPE, PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import prototypeOracle from "@/tests/unit/scryfall/fixtures/prototype-printings.json";
import { isFlavorBarArt } from "@/lib/cards/flavor-bar";
import stationOracle from "@/tests/unit/cards/fixtures/station-oracle.json";
import classCaseOracle from "@/tests/unit/cards/fixtures/class-case-oracle.json";
import { cardClassCase, type ClassLayout } from "@/lib/cards/class-layout";
import { CLASS_REMINDER } from "@/lib/cards/class-case";
import dungeonOracle from "@/tests/unit/cards/fixtures/dungeon-oracle.json";
import { dungeonLayout, type DungeonLayout } from "@/lib/cards/dungeon-layout";
import { DUNGEON_SAMPLES } from "@/tests/visual/matrix";
import { getFrameProfile, profileOffersRulesAlign, type FrameProfile } from "@/lib/cards/template-layout";
import { RULES_HD_WIDTH, RULES_SIZE_PX } from "@/lib/cards/typography";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { RULES_MATRIX, plainText, type RulesCase } from "@/tests/unit/cards/fixtures/rules-texts";

// ---------------------------------------------------------------------------
// The no-clip matrix (layout v33, TODO 3.29): every rules CONSUMER — the main
// box on every template, the adventure page, the flip / split / aftermath
// second faces (in their own unturned frame), a planeswalker drawn in the
// plain box — × a text matrix (1 line … 1,200 characters, pips and reminder
// text, flavor with its bar and attribution, blank lines, bullets, accented
// capitals on the FIRST line, non-Latin and emoji, level-up text, U+2212),
// drawn by the bake's own RulesBoxBake through real Satori with the box's
// clip OFF, text in a sentinel ink. Read off Satori's SVG (every glyph an
// absolute path, every pip a box), it holds:
//
//   * no ink outside the box — so the real clip never cuts a letter;
//   * no ink in a keep-out — the P/T plate's measured ink, the loyalty
//     shield, the battle's defense disc;
//   * every word inside ITS line's ink band (bands of consecutive lines don't
//     overlap) — so the drawn lines are the layout's, in its order, at its
//     positions;
//   * the first line's ink top and the last line's ink bottom within 2 px of
//     the model's.
//
// The whole matrix at 750 px (the OG image, free live downloads), a subset at
// HD. A layout the fit could only CLIP (past the 42 px floor) is an explicit
// expectation below — its lines still draw at the floor, not smaller.
//
// The saga's rail (TODO 4.21c) is the same drawing: its reminder block and
// each chapter are rules layouts in their own boxes (lib/cards/saga-rail.ts
// sagaRailDrawing), drawn by RulesBoxBake — held to the same four rules at
// both targets, each chapter inside ITS row, on the matrix's texts split
// over chapters and on the rail's own shapes (no reminder, a long reminder,
// a reminder that outgrows its box, stacks, six rows).
// ---------------------------------------------------------------------------

const SENTINEL = "#ff00ff";
let FONTS: Font[] = [];

beforeAll(() => {
  FONTS = [
    { name: "MPlantin", data: MPLANTIN_FONT_BYTES, weight: 400, style: "normal" },
    { name: "MPlantin", data: MPLANTIN_ITALIC_FONT_BYTES, weight: 400, style: "italic" },
    { name: "Mana", data: MANA_FONT_BYTES, weight: 400, style: "normal" },
  ];
});

type Box = { x0: number; y0: number; x1: number; y1: number };
/** `contours`: the ink as each glyph's own contours — a word is ONE path,
 *  so its box spans every glyph in it (a descender at its left, a raised
 *  quote at its right); the keep-out check reads each subpath's box (the
 *  hull of its points, control points included: an upper bound of its
 *  ink). A drawn box (a pip) is its own contour. */
type Svg = { words: (Box | null)[]; ink: Box[]; contours: Box[]; bars: number[] };

/** Satori's SVG, read: its glyph paths (absolute M/L/Q/C/Z — opentype's path
 *  data) in document order, every drawn box (a pip's disc and shadow carry
 *  x / y / width / height) and the flavor bar (since layout v74, TODO 3.19:
 *  its picture, flavorBarArt — an <image> of the bar's own SVG; until then
 *  a 1 px box in the ink at 44 alpha). Masks, clip paths and defs draw
 *  nothing. */
function readSvg(svg: string): Svg {
  const drawn = svg
    .replace(/<defs>[\s\S]*?<\/defs>/g, "")
    .replace(/<mask[\s\S]*?<\/mask>/g, "")
    .replace(/<clipPath[\s\S]*?<\/clipPath>/g, "");
  const out: Svg = { words: [], ink: [], contours: [], bars: [] };
  for (const m of drawn.matchAll(/<rect ([^>]*?)\/?>/g)) {
    const attrs = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    if (attrs.fill === `${SENTINEL}44`) out.bars.push(Number(attrs.y));
  }
  for (const m of drawn.matchAll(/<image ([^>]*?)\/?>/g)) {
    const attrs = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const href = (attrs.href ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    if (isFlavorBarArt(href)) out.bars.push(Number(attrs.y));
  }
  for (const m of drawn.matchAll(/<path ([^>]*?)\/?>/g)) {
    const attrs = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    if (attrs.stroke === `${SENTINEL}44`) {
      out.bars.push(Number(/M[\d.]+,([\d.]+)/.exec(attrs.d ?? "")?.[1] ?? NaN));
      continue;
    }
    if (attrs.x !== undefined && attrs.width !== undefined) {
      const [x, y, w, h] = [attrs.x, attrs.y, attrs.width, attrs.height].map(Number);
      out.ink.push({ x0: x, y0: y, x1: x + w, y1: y + h });
      out.contours.push({ x0: x, y0: y, x1: x + w, y1: y + h });
      continue;
    }
    const boxOf = (d: string): Box | null => {
      const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      let box: Box | null = null;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const [x, y] = [nums[i], nums[i + 1]];
        box = box
          ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) }
          : { x0: x, y0: y, x1: x, y1: y };
      }
      return box;
    };
    const box = boxOf(attrs.d ?? "");
    if (box) out.ink.push(box);
    // Each subpath (absolute M/L/Q/C/Z: an M opens one) on its own.
    for (const sub of (attrs.d ?? "").split(/(?=M)/)) {
      const c = boxOf(sub);
      if (c) out.contours.push(c);
    }
    if (attrs.fill === SENTINEL) out.words.push(box);
  }
  return out;
}

async function bake(layout: RulesLayout, target: RulesTarget): Promise<Svg> {
  const width = RULES_HD_WIDTH[layout.orientation] * RULES_TARGET_SCALE[target];
  const height = Math.round(width * layout.input.aspect);
  const svg = await satori(
    <div style={{ display: "flex", position: "relative", width, height }}>
      {RulesBoxBake({ layout, target, colorHex: SENTINEL, clip: false })}
    </div>,
    { width, height, fonts: [...FONTS], loadAdditionalAsset: loadLocalAdditionalAsset },
  );
  return readSvg(svg);
}

/** The layout's words in drawing order, with the index of their line in
 *  linePositions' order. */
function wordsOf(layout: RulesLayout): { v: string; line: number }[] {
  const out: { v: string; line: number }[] = [];
  let line = 0;
  for (const b of layout.blocks) {
    for (const l of b.lines) {
      for (const run of l.runs) for (const item of run) if (item.t === "w") out.push({ v: item.v, line });
      line += 1;
    }
  }
  return out;
}

// A glyph path's decimals and control points; Yoga's half-px rounding of a
// centred block (the model keeps its offset fractional).
const EPS = 0.51;
// A word against its line's modelled band: the half px above, plus the
// baseline Satori rounds to the px.
const EPS_BAND = 1.05;

async function checkDrawn(layout: RulesLayout, target: RulesTarget, label: string) {
  const placed = linePositions(layout, target);
  const { box } = placed;
  const svg = await bake(layout, target);
  const orientation = layout.orientation;
  const keepOuts = (layout.input.keepOuts ?? []).map((r) => rectPx(r, orientation, layout.input.aspect, target));
  // 1. Nothing outside the box (the clip never cuts ink).
  for (const b of svg.ink) {
    expect(b.x0, `${label}: ink left of the box`).toBeGreaterThanOrEqual(box.left - EPS);
    expect(b.x1, `${label}: ink right of the box`).toBeLessThanOrEqual(box.left + box.width + EPS);
    expect(b.y0, `${label}: ink above the box`).toBeGreaterThanOrEqual(box.top - EPS);
    expect(b.y1, `${label}: ink below the box`).toBeLessThanOrEqual(box.top + box.height + EPS);
  }
  // 2. Nothing in a keep-out — judged glyph contour by glyph contour (a
  // word's whole box would put a descender at its left and a raised quote
  // at its right into one rectangle that ink never fills: "fall.”" beside
  // the scroll plate's rolled top, TODO 4.11).
  for (const k of keepOuts) {
    for (const b of svg.contours) {
      const hit = b.x1 > k.left + EPS && b.x0 < k.right - EPS && b.y1 > k.top + EPS && b.y0 < k.bottom - EPS;
      expect(hit, `${label}: ink in a keep-out`).toBe(false);
    }
  }
  // 3. Every word inside its own line's ink band.
  const words = wordsOf(layout);
  expect(svg.words.length, `${label}: words drawn`).toBe(words.length);
  const bands = new Map<number, { top: number; bottom: number }>();
  words.forEach((w, i) => {
    const b = svg.words[i];
    if (!b) return; // a word with no outline (a stripped emoji)
    const line = placed.lines[w.line];
    expect(b.y0, `${label}: "${w.v}" above line ${w.line}`).toBeGreaterThanOrEqual(line.inkTop - EPS_BAND);
    expect(b.y1, `${label}: "${w.v}" below line ${w.line}`).toBeLessThanOrEqual(line.inkBottom + EPS_BAND);
    const band = bands.get(w.line);
    bands.set(w.line, band ? { top: Math.min(band.top, b.y0), bottom: Math.max(band.bottom, b.y1) } : { top: b.y0, bottom: b.y1 });
  });
  // 4. The first line's ink top and the last line's ink bottom, as modelled:
  //    the model's glyph table is an upper bound, tight (0.005 em) for a
  //    capital's top and a descender's foot — so a first line with a capital
  //    reaches within 2 px of the model's top, a last line with a descender
  //    within 2 px of its bottom.
  const lineText = (i: number) => words.filter((w) => w.line === i).map((w) => w.v).join(" ");
  // (A line with a pip: its disc and shadow set the modelled band, the
  // words stay inside it — checked above.)
  const pipLines = new Set<number>();
  {
    let i = 0;
    for (const b of layout.blocks) {
      for (const l of b.lines) {
        if (l.runs.some((run) => run.some((item) => item.t === "m"))) pipLines.add(i);
        i += 1;
      }
    }
  }
  const first = placed.lines[0];
  const last = placed.lines[placed.lines.length - 1];
  const firstDrawn = bands.get(0);
  const lastDrawn = bands.get(placed.lines.length - 1);
  if (firstDrawn && !pipLines.has(0) && /[A-Z]/.test(lineText(0))) {
    expect(firstDrawn.top - first.inkTop, `${label}: first ink top`).toBeLessThanOrEqual(2);
  }
  const lastIndex = placed.lines.length - 1;
  if (lastDrawn && !pipLines.has(lastIndex) && /[gjpqy]/.test(lineText(lastIndex))) {
    expect(last.inkBottom - lastDrawn.bottom, `${label}: last ink bottom`).toBeLessThanOrEqual(2);
  }
  // 5. The flavor bar where the layout puts it.
  if (placed.bar) {
    const bar = placed.bar.top;
    expect(svg.bars.some((y) => Math.abs(y - bar) <= 1), `${label}: the flavor bar at ${bar} (${svg.bars})`).toBe(true);
  }
  return { placed, svg };
}

// ---------------------------------------------------------------------------
// The consumers
// ---------------------------------------------------------------------------

type Consumer = { key: string; layout: RulesLayout };

const aspectOf = (p: FrameProfile) => (p.orientation === "landscape" ? 5 / 7 : 7 / 5);

/** Each template's consumers of one text, as the renderers build them for a
 *  creature (a battle on the battle frame) — so every drawn stat badge is a
 *  keep-out — plus the walker drawn in the plain box. */
function consumersOf(template: FrameTemplate, text: RulesCase, rulesAlign?: "center"): Consumer[] {
  const layout = getFrameProfile(template);
  const aspect = aspectOf(layout);
  const show: DrawnStats = {
    pt: Boolean(layout.pt),
    defense: Boolean(layout.defense),
    secondFacePt: Boolean(layout.secondFace?.pt),
  };
  const out: Consumer[] = [];
  // The saga's rail replaces its box; a walker with abilities draws rows; a
  // textless frame (the full-art token's textless height) draws no box.
  // (The station frame sets its text through its own tiers layout, never this box — TODO 4.27a; "the station box" below holds its bands to the same rules.)
  // (…and so does the leveler frame, through its three fixed bands — TODO 4.5e; "the leveler box" below.)
  // (…and so do the Class and Case frames, through their column's layout — TODO 4.5e; "the Class and Case columns" below.)
  // (…and the mutate frame, through its band and its box — TODO 4.7's mutate; "the mutate box" below.)
  if (!layout.chapters && !layout.textless && !layout.tiers && !layout.levels && !layout.classText && !layout.mutate) {
    out.push({ key: `${template}/main`, layout: mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect, show, rulesAlign }) });
  }
  // …but the saga CREATURE's rail has a second box beside it (TODO 4.5d:
  // ChapterSlot.creatureBox) — the plain rules box under the raised type
  // bar, clear of the P/T plate.
  if (layout.chapters?.creatureBox) {
    out.push({ key: `${template}/creature box`, layout: mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect, show, rulesAlign }) });
  }
  if (layout.loyalty) {
    // A planeswalker with no abilities: its text in the plain box, clear of
    // its loyalty shield.
    const flavor = [text.rules, text.flavor].filter(Boolean).join("\n");
    out.push({
      key: `${template}/walker`,
      layout: mainRulesLayout({ layout, rulesText: null, flavorText: flavor, aspect, show: { loyalty: true }, rulesAlign }),
    });
  }
  const adventure = adventureRulesLayout({ layout, rulesText: text.rules ?? text.flavor, aspect, show, rulesAlign });
  if (adventure) out.push({ key: `${template}/adventure`, layout: adventure });
  const second = secondFaceRulesLayout({ layout, rulesText: text.rules ?? text.flavor, aspect, show, rulesAlign });
  if (second) out.push({ key: `${template}/second face`, layout: second });
  return out;
}

/** One layout per distinct input: sibling templates that share a rules box
 *  (m15 and its skins) are baked once. */
function matrix(texts: readonly RulesCase[], templates: readonly FrameTemplate[], rulesAlign?: "center") {
  const seen = new Map<string, { keys: string[]; layout: RulesLayout; text: RulesCase }>();
  for (const template of templates) {
    for (const text of texts) {
      for (const c of consumersOf(template, text, rulesAlign)) {
        const sig = JSON.stringify([c.layout.input, c.layout.sizePx]);
        const hit = seen.get(sig);
        if (hit) hit.keys.push(`${c.key} · ${text.name}`);
        else seen.set(sig, { keys: [`${c.key} · ${text.name}`], layout: c.layout, text });
      }
    }
  }
  return [...seen.values()];
}

// The layouts that only fit by clipping at the 42 px floor — long text in a
// box that can never hold it. Each still draws its lines at the floor (the
// box's overflow clips the rest, as it always has). Consumers → the matrix
// texts they can't hold.
const EXPECTED_FLOOR_CLIPS: readonly [consumers: readonly string[], texts: readonly string[]][] = [
  // 1,200 characters fill no box at 5 pt (the widest full boxes hold ~1,000).
  [
    [
      "agclassic/main", "alphaland/main", "bloomanime/main", "extendedart/main", "extendedartland/main", "lotr/main", "lotrscroll/main", "m15/main",
      "m15artifact/main", "m15borderless/main", "m15borderlessartifact/main", "m15borderlessland/main", "m15devoid/main", "m15land/main",
      "m15pw/main", "m15pw/walker", "m15snow/main", "m15snowland/main", "modern/main", "modernland/main",
      // 4.33's borderless planeswalkers: m15pw's box, and the tall one's
      // 138 px taller still can't hold them.
      "m15borderlesspw/main", "m15borderlesspw/walker", "m15borderlesspwtall/main", "m15borderlesspwtall/walker",
      // The MH2 sketch walker (a 4.67 follow-up): the tall box again.
      "mh2sketchpw/main", "mh2sketchpw/walker",
      // …and the bordered tall walker (TODO 4.7's tall walker): the same box.
      "m15pwtall/main", "m15pwtall/walker",
      // …and the extended-art walker (TODO 4.5b b2): m15pw's box.
      "extendedartpw/main", "extendedartpw/walker",
      // …and the Tarkir ghostfire walker (TODO 4.5b b3), both heights: the
      // ghostfire's box at the walker's width.
      "tarkirghostfirepw/main", "tarkirghostfirepw/walker", "tarkirghostfirepwtall/main", "tarkirghostfirepwtall/walker",
      // 5.13b's transform planeswalker bodies: m15pw's box on every face.
      "m15pwdfcfront/main", "m15pwdfcfront/walker", "m15pwdfcbackspark/main", "m15pwdfcbackspark/walker",
      "m15pwdfcbackleft/main", "m15pwdfcbackleft/walker", "m15pwdfcback/main", "m15pwdfcback/walker",
      "nyx/main", "retro/main", "retroland/main", "tarkirdraconic/main", "tarkirdragon/main", "tarkirghostfire/main",
      // 4.10e's 1997 reprint look: retro's box.
      "retroreprint/main", "retrolandreprint/main",
      // 5.1a's transform bodies: M15's box on every face.
      "m15dfcfront/main", "m15dfcback/main", "m15dfcbackleft/main", "m15dfclandfront/main", "m15dfclandback/main",
      // 5.1b's modal bodies: the same box, the flipside strip a keep-out
      // in its last lines.
      "m15mdfcfront/main", "m15mdfcback/main", "m15mdfclandfront/main", "m15mdfclandback/main",
      // 5.13c's modal walker bodies: m15pw's box, the rows ending at the
      // strip's top (shorter still).
      "m15pwmdfcfront/main", "m15pwmdfcfront/walker", "m15pwmdfcback/main", "m15pwmdfcback/walker",
      // 4.5c's Vehicle frame: m15artifact's box, its own plate in the corner.
      "m15vehicle/main",
      // 4.7's Nyx dress: m15's box.
      "m15nyx/main",
      // 4.25's Universes Beyond frames: their M15 twins' boxes.
      "m15ub/main", "m15ubartifact/main", "m15ubland/main",
      // …and the Universes Beyond Vehicle (a 4.25 follow-up): m15ubartifact's box.
      "m15ubvehicle/main",
      // …and their extended-art dress: the extended frames' boxes.
      "extendedartub/main", "extendedartubland/main",
      // …and its Vehicle (a 4.25 follow-up): extendedartub's box.
      "extendedartubvehicle/main",
      // …and the regular extended-art Vehicle (TODO 4.5f): extendedart's box.
      "extendedartvehicle/main",
      // …and extended art's Nyx and snow dresses (4.72): the extended frame's box.
      "extendedartnyx/main", "extendedartsnow/main",
      // 4.11's Zendikar Rising hedron showcase: the CC-framed M15 box (layout v63).
      "fullart/main",
      // 5.7's borderless double-faced bodies: m15borderless's box.
      "m15borderlessdfcfront/main", "m15borderlessdfcback/main", "m15borderlessmdfcfront/main", "m15borderlessmdfcback/main",
      // 4.37's borderless light box: m15borderless's box.
      "m15borderlesslight/main",
      // 4.11's Avatar elemental and Bloomburrow woodland showcases: M15's box (layout v69).
      "avatar/main", "bloomburrow/main",
      // 4.11 wave 2's New Capenna Art Deco: M15's box in its translucent one.
      "sncartdeco/main",
      // 4.11 wave 2's D&D Sourcebook: M15's box ending above the page's
      // rounded foot (1877.5 px) — it holds the level-up card, not 1,200
      // characters.
      "dndsourcebook/main",
      // 4.11 wave 2's MKM dossier: M15's box (a new template).
      "dossier/main",
      // 4.11 wave 2's Enchanting Tales: Card Conjurer's text rect (604 px,
      // 1313–1917) — it holds the run's fullest boxes, not 1,200 characters.
      "enchantingtales/main",
      // 4.11 wave 2's Dominaria United Stained Glass: M15's box 8.5 px
      // shorter at each end (the run's own) — it holds the level-up card,
      // not 1,200 characters.
      "stainedglass/main",
      // 4.11 wave 2's Strixhaven Mystical Archive: M15's box, 3 px up.
      "mysticalarchive/main",
      // 4.11 wave 2's Doctor Who TARDIS: M15's margins on print's rows (552
      // px, 1350–1902) — it holds the run's fullest boxes, not 1,200
      // characters.
      "tardis/main",
      // TODO 4.61's Ravnica City: M15's box (a new template).
      "ravnicacity/main",
      // 4.11 wave 2's OTJ Breaking News: the page's box between its rules
      // (1371–1895 px, 64 px shorter than M15's).
      "breakingnews/main",
      // TODO 5.9's Innistrad: Double Feature frame and its land dress:
      // M15's box.
      "doublefeature/main", "doublefeatureland/main",
      // TODO 4.36's source-material frame: the prints' text column on the
      // art (1321–1904 px, the outline's room round it), the P/T and the
      // stamp's dome kept out — it holds the run's fullest texts and the
      // level-up card, not 1,200 characters.
      "sourcematerial/main",
      // …and 4.36 part B's Tarkir: Dragonstorm clan showcase: M15's column
      // on its black body (1329–1923 px), the plate-less P/T and the stamp's
      // dome kept out — it holds the level-up card, not 1,200 characters.
      "tdmclan/main",
      // TODO 4.67's Modern Horizons 2 sketch pair: M15's box.
      "mh2sketch/main", "mh2sketchartifact/main",
      // TODO 4.15's futureshifted pair: the 2007 prints' box (1318–1868 px,
      // 550 px) — it holds the level-up card, not 1,200 characters; its 2024
      // redrawing (TODO 4.15d) keeps the same box.
      "future/main", "futureland/main", "futurereprint/main", "futurelandreprint/main",
      // TODO 5.8's Ixalan parchment land back: its page (1340–1907 px, 21
      // px shorter than M15's) — a land's text is a line or four.
      "ixalanlandback/main",
    ],
    ["1200 chars"],
  ],
  // The shorter boxes: level-up's seven paragraphs too.
  // …and the emblem's box (TODO 4.52: 74.4–91.9 %H, no plate; an emblem's
  // text is a sentence or two).
  // …and the 2015 Expeditions' rules panel (TODO 4.11 wave 1: 432 px over
  // the art — a land's text is a line or four).
  // (The Lord of the Rings scroll took M15's box with its Card Conjurer
  // re-source, layout v62 / TODO 4.11: it holds the level-up card now —
  // and the Avatar elemental and Bloomburrow woodland with theirs, v69.)
  [["battle/main", "emblem/main", "expeditionlandbfz/main"], ["1200 chars", "level up"]],
  // The 2020 Expeditions' panel (layout v64: 494 px, where the MSE box was
  // 441) holds the level-up card and the typed text now; 1,200 characters
  // still don't fit.
  [["expeditionland/main"], ["1200 chars"]],
  // Split's halves on Card Conjurer's boxes (layout v43, TODO 4.21b): each
  // 780 × 499 px text column holds 400 characters, TLA #112 and the level-up
  // card at the floor again (the MSE boxes, 57 / 54 px of padding inside a
  // narrower rect, clipped all three); a full card's 1,200 characters and
  // EOE #30's three abilities still don't fit half a card.
  [["split/main", "split/second face"], ["1200 chars", "EOE #30"]],
  // The split frame's fuse dress (TODO 4.7's fuse): split's columns 96 px
  // shorter over the fuse bar (780 × 404 px) — 400 characters, TLA #112 and
  // the level-up card's paragraphs no longer fit half a card at the floor
  // (print's fuse halves hold a line to five: GK1 #45's Turn sets five), nor
  // the typed five-paragraph card on the front.
  [["fuse/main", "fuse/second face"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "level up"]],
  [["fuse/main"], ["typed, as printed"]],
  // The Room's doors (TODO 4.27): each 786 × 356 px — the prints' boxes,
  // shorter than split's halves under the shared bar and band, at 72 px.
  // A door's text is a line or five (DSK #91's five fit); the long texts,
  // the level-up card's paragraphs and the typed five-paragraph card clip
  // at the floor, as on any short box. (The borderless dress, Room PR 2b,
  // is the same doors with white ink: the same clips.)
  [["room/main", "room/second face", "m15borderlessroom/main", "m15borderlessroom/second face"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "level up", "typed, as printed"]],
  // (…and the Modern Horizons 2 sketch aftermath's, TODO 4.67 follow-up:
  // the aftermath's boxes, its top half's rules from the sketch box's paper.)
  [["aftermath/second face", "mh2sketchaftermath/second face"], ["1200 chars", "EOE #30"]],
  // The text-box tokens' box (TODO 4.49 (b): 74.5–92.5 %H, the P/T plate in
  // its corner) holds 400 characters but not a planeswalker's worth.
  [["m15tokentext/main", "m15tokenartifacttext/main"], ["1200 chars", "EOE #30", "level up"]],
  // …and the arch's TALL box (TODO 4.55: 63.1–92.5 %H, the plate in its
  // corner) holds everything but 1,200 characters, as the full-art tall box.
  [["m15tokentall/main", "m15tokenartifacttall/main"], ["1200 chars"]],
  // The full-art tokens (TODO 4.48): the regular box (73.9–92.1 %H, the
  // plate in its corner) holds what the arch's does; the tall box (62.8 %H
  // down) everything but 1,200 characters. The textless height draws no box
  // (no consumer: the renderers skip a textless frame's rules).
  // …and their Nyx dress (TODO 4.51): the same boxes.
  [["m20tokentext/main", "m20tokenartifacttext/main", "m20tokennyxtext/main", "m20tokenartifactnyxtext/main"], ["1200 chars", "EOE #30", "level up"]],
  [["m20tokentall/main", "m20tokenartifacttall/main", "m20tokennyxtall/main", "m20tokenartifactnyxtall/main"], ["1200 chars"]],
  // Adventure's pages are Card Conjurer's (layout v38, TODO 4.21a): the
  // creature's right page 65.0–88.58 %H (was 63.5–92.0) and the adventure's
  // 73.58–88.58 (was 71.6–91.9), the prints' boxes — a few more of the long
  // texts clip at the floor there, as they would on a printed page.
  [["adventure/main"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "level up"]],
  [["adventure/adventure"], ["1200 chars", "400 chars", "200 chars", "EOE #30", "TLA #112", "level up", "blank lines", "flavor only", "pips + reminder"]],
  // The Prepare frame (TODO 4.27): the creature's half of M15's box
  // (63.6–91.6 %H, 615 px wide, at the standard 76 px ceiling since owner
  // Round 79) and the spell's page (73.3–88.2 %H, 616 px from x 774: the
  // text on print's columns since Round 79, 5 px narrower than the first
  // cut — "pips + reminder" clips there now, as on the adventure's page) —
  // the prints' boxes; a full card's text clips at the floor, as on print.
  // …and its extended-art dress (TODO 4.27b): the same two boxes.
  [["prepare/main", "extendedartprepare/main"], ["1200 chars", "EOE #30", "typed, as printed"]],
  [["prepare/adventure", "extendedartprepare/adventure"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "level up", "blank lines", "flavor only", "pips + reminder", "typed, as printed"]],
  // The Omen frame (TODO 4.27): the creature's half of M15's box on the
  // right (63.6–91.6 %H, 594 px from x 778) and the Omen page on the left
  // (1541–1913 px, 612 px from x 121), both at the 64 px ceiling print sets —
  // the prints' boxes; a long text clips at the floor, as on print.
  [["omen/main"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "typed, as printed"]],
  [["omen/adventure"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "level up", "flavor only", "typed, as printed"]],
  // The Prototype frame's box under its band (TODO 4.7): M15's column from
  // 1566 to 1923.6 px (358 px, three fifths of M15's box) at print's 62 px
  // ceiling — a prototype's own abilities are a line or five (BRO #79's
  // six fit); a full card's text, EOE #30's three abilities, the level-up
  // card's seven paragraphs and the typed five-paragraph card clip at the
  // floor, as on any short box. (The band's own text is laid out by
  // lib/cards/prototype-layout.ts: its tests hold it.)
  [["prototype/main"], ["1200 chars", "EOE #30", "level up", "typed, as printed"]],
  // The saga creature's second box (TODO 4.5d): 1742–1937 px under the
  // raised type bar, the P/T plate a float in its corner — four or five
  // lines (FIN prints ONE: an ability or its flavour). An ability with its
  // flavour, 200 characters or a two-line flavour fit; the long texts and
  // the four- and five-paragraph ones clip at the floor, as on any short box.
  // …and its double-faced back (TODO 4.5d, part B): the same box.
  [
    ["sagacreature/creature box", "sagacreaturedfcback/creature box"],
    ["1200 chars", "400 chars", "EOE #30", "TLA #112", "accented first line", "blank lines", "level up", "modal bullets", "pips + reminder", "typed, as printed"],
  ],
  // The ~12 %-high boxes (tokens, flip, aftermath's top half, the ZNR
  // hedron panel): a full card's text never fits them. (The textless promo
  // pair draws no box since layout v58 — no consumer, as the full-art
  // token's textless height.) The four-mode Command fits them at the floor
  // since layout v74 (TODO 3.16): its modes sit the bullet gap apart, not an
  // ability's.
  [
    ["aftermath/main", "mh2sketchaftermath/main", "flip/main", "m15token/main", "m15tokenartifact/main"],
    ["1200 chars", "400 chars", "EOE #30", "TLA #112", "accented first line", "blank lines", "level up"],
  ],
  [["flip/second face"], ["1200 chars", "400 chars", "EOE #30", "TLA #112", "blank lines", "level up"]],
  // (fullart's box is the CC-framed M15 box since layout v63, TODO 4.11.)
  // "typed, as printed" (TODO 6.11): five paragraphs — an ability word, a
  // modal list with its bullets, quoted abilities — over a quoted flavor
  // line and its attribution. The short boxes that can't hold the level-up
  // card's paragraphs can't hold these; every full-size box draws them.
  [
    [
      "adventure/adventure", "adventure/main", "aftermath/main", "mh2sketchaftermath/main", "battle/main", "emblem/main",
      "expeditionlandbfz/main", "flip/main", "flip/second face", "m15token/main", "m15tokenartifact/main", "m15tokenartifacttext/main", "m15tokentext/main",
      "m20tokenartifacttext/main", "m20tokentext/main", "m20tokenartifactnyxtext/main", "m20tokennyxtext/main", "split/main",
    ],
    ["typed, as printed"],
  ],
];

/** The matrix texts the mutate box clips at the floor (a Mutate line in the
 *  band, the text in the 330 px box under it, its corner the leveler's rule
 *  — set from the top, else round the plate and the arch: 400 characters
 *  and TLA #112 fit that way; a printed mutate box holds two or three
 *  abilities, never a full card's). */
const EXPECTED_MUTATE_CLIPS: readonly string[] = ["1200 chars", "EOE #30", "level up", "typed, as printed"];

const expectedClips = () =>
  new Set(EXPECTED_FLOOR_CLIPS.flatMap(([consumers, texts]) => consumers.flatMap((c) => texts.map((t) => `${c} · ${t}`))));

describe("rules consumers — no clip, no keep-out ink, the layout's lines (Satori, 750 px)", () => {
  const cases = matrix(RULES_MATRIX, FRAME_TEMPLATE_VALUES);

  it("covers every template's consumers", () => {
    const keys = new Set(cases.flatMap((c) => c.keys.map((k) => k.split(" · ")[0])));
    for (const t of FRAME_TEMPLATE_VALUES) {
      const p = getFrameProfile(t);
      if (!p.chapters && !p.textless && !p.tiers && !p.levels && !p.classText && !p.mutate) expect(keys.has(`${t}/main`), t).toBe(true);
      // Neither renderer draws a Class's or a Case's text in the plain box.
      if (p.classText) expect(keys.has(`${t}/main`), t).toBe(false);
      if (p.textless) expect(keys.has(`${t}/main`), t).toBe(false);
    }
    expect(keys.has("adventure/adventure")).toBe(true);
    for (const t of ["flip", "split", "aftermath"]) expect(keys.has(`${t}/second face`), t).toBe(true);
    expect(keys.has("m15pw/walker")).toBe(true);
  });

  it("clips only where the floor can't hold the text — and says so", () => {
    const clipped = cases.filter((c) => c.layout.clipped);
    for (const c of clipped) expect(c.layout.sizePx, c.keys[0]).toBe(RULES_SIZE_PX.floor);
    const names = new Set(clipped.flatMap((c) => c.keys));
    const expected = expectedClips();
    expect([...names].filter((k) => !expected.has(k)).sort(), "clips no one expected").toEqual([]);
    expect([...expected].filter((k) => !names.has(k)).sort(), "expected clips that fit now").toEqual([]);
  });

  it("draws every other layout inside its box, clear of every keep-out, line for line", async () => {
    let n = 0;
    for (const c of cases) {
      if (c.layout.clipped) continue;
      await checkDrawn(c.layout, "default", c.keys[0]);
      n += 1;
    }
    expect(n).toBeGreaterThan(100);
  }, 120_000);
});

describe("the holofoil stamp's arch on the borderless frames (TODO 4.9d) — a keep-out never adds a clip", () => {
  // The renderers pass the profile's keep-out while the stamp is drawn
  // (DrawnStats.stamp): on the borderless frames the ARCH'S SHAPE (owner
  // Round 70: 4 px columns 2 px above the lifted bevel, keepOutShape).
  const stampedText = (template: FrameTemplate, rulesText: string | null | undefined, flavorText: string | null | undefined) => {
    const layout = getFrameProfile(template);
    const slot = (layout.overlays ?? []).find((o) => o.anatomy === "holoStamp");
    if (!slot || slot.anatomy !== "holoStamp") throw new Error(`${template} has no notch`);
    expect(slot.stamp.keepOutShape?.length, template).toBeGreaterThan(30);
    const show: DrawnStats = { pt: Boolean(layout.pt) };
    const plain = mainRulesLayout({ layout, rulesText, flavorText, aspect: aspectOf(layout), show });
    const arch = mainRulesLayout({ layout, rulesText, flavorText, aspect: aspectOf(layout), show: { ...show, stamp: slot.stamp.keepOutShape ?? slot.stamp.keepOut } });
    return { plain, arch };
  };
  const stamped = (template: FrameTemplate, text: RulesCase) => stampedText(template, text.rules, text.flavor);
  /** The owner's sweep (Round 70): a text of 1 … 95 words. */
  const SWEEP_WORDS =
    "Whenever this creature attacks each opponent loses two life and you gain two life then draw a card and discard a card unless you control an artifact Flying vigilance and trample until end of turn target creature gets plus three plus three and gains first strike when it dies return it to the battlefield under its owner's control at the beginning of your upkeep scry two then you may sacrifice a land if you do create a treasure token search your library for a basic land card reveal it put it into your hand then shuffle".split(" ");
  const sweepText = (n: number) => `${Array.from({ length: n }, (_, i) => SWEEP_WORDS[i % SWEEP_WORDS.length]).join(" ")}.`;
  const TEMPLATES = ["m15borderless", "m15borderlessartifact", "m15borderlessland"] as const;

  it("clips exactly the texts the box clips without the stamp, never sets one larger", () => {
    for (const template of TEMPLATES) {
      for (const text of RULES_MATRIX) {
        const { plain, arch } = stamped(template, text);
        expect(arch.clipped, `${template} · ${text.name}`).toBe(plain.clipped);
        expect(arch.sizePx, `${template} · ${text.name}`).toBeLessThanOrEqual(plain.sizePx);
      }
    }
  });

  it("the sweep of 1 … 95 words: no new clip, a step down only where glyphs meet the arch (2 of 95 on each frame)", () => {
    for (const template of TEMPLATES) {
      const stepped: number[] = [];
      for (let n = 1; n <= 95; n += 1) {
        const { plain, arch } = stampedText(template, sweepText(n), null);
        expect(arch.clipped, `${template} · ${n} words`).toBe(plain.clipped);
        if (arch.sizePx < plain.sizePx) stepped.push(n);
      }
      // (The same sweep on m15 with its one-rect keep-out steps 10.)
      expect(stepped, template).toEqual([68, 69]);
    }
  });

  it("draws the sweep's stamped layouts clear of the arch, glyph by glyph (750 px)", async () => {
    for (let n = 1; n <= 95; n += 1) {
      const { arch } = stampedText("m15borderless", sweepText(n), null);
      if (arch.clipped) continue;
      await checkDrawn(arch, "default", `m15borderless stamped · ${n} words`);
    }
  }, 300_000);

  it("draws every stamped layout inside its box, clear of the arch, line for line (750 px)", async () => {
    let n = 0;
    for (const text of RULES_MATRIX) {
      const { arch } = stamped("m15borderless", text);
      if (arch.clipped) continue;
      await checkDrawn(arch, "default", `m15borderless stamped · ${text.name}`);
      n += 1;
    }
    expect(n).toBeGreaterThan(10);
  }, 120_000);
});

describe("the borderless walkers' arch (TODO 4.9d, owner Round 70) — the plain box keeps out of it, never a new clip", () => {
  // A walker with no ability rows (or another card forced onto the frame)
  // draws its text in the plain box, which reads the arch's columns
  // (DrawnStats.stamp) beside the loyalty shield. The rows themselves are
  // held in tests/unit/frames/borderless-walker-holo-stamp.test.ts.
  const TEMPLATES = ["m15borderlesspw", "m15borderlesspwtall", "mh2sketchpw"] as const;
  const stamped = (template: FrameTemplate, text: RulesCase) => {
    const layout = getFrameProfile(template);
    const slot = (layout.overlays ?? []).find((o) => o.anatomy === "holoStamp");
    if (!slot || slot.anatomy !== "holoStamp") throw new Error(`${template} has no notch`);
    expect(slot.stamp.aboveRows, template).toBe(true);
    const show: DrawnStats = { loyalty: true };
    const plain = mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect: aspectOf(layout), show });
    const arch = mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect: aspectOf(layout), show: { ...show, stamp: slot.stamp.keepOutShape ?? slot.stamp.keepOut } });
    return { plain, arch };
  };

  it("clips exactly the texts the box clips without the stamp, never sets one larger", () => {
    for (const template of TEMPLATES) {
      for (const text of RULES_MATRIX) {
        const { plain, arch } = stamped(template, text);
        expect(arch.clipped, `${template} · ${text.name}`).toBe(plain.clipped);
        expect(arch.sizePx, `${template} · ${text.name}`).toBeLessThanOrEqual(plain.sizePx);
      }
    }
  });

  it("draws every stamped layout inside its box, clear of the arch and the shield, line for line (750 px)", async () => {
    let n = 0;
    for (const template of TEMPLATES) {
      for (const text of RULES_MATRIX) {
        const { arch } = stamped(template, text);
        if (arch.clipped) continue;
        await checkDrawn(arch, "default", `${template} stamped · ${text.name}`);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(20);
  }, 240_000);
});

describe("the holofoil stamp's arch on the Prepare frame (TODO 4.27b) — the arch's columns add no clip to the matrix", () => {
  // The Prepare notch lifts the creature box's foot along print's arch;
  // the renderers pass its keep-out as the ARCH'S SHAPE (4 px columns 2 px
  // above the lifted foot, keepOutShape — the borderless rule). One rect
  // over the arch's crown clipped TLA #112, which the unstamped box fits at
  // the floor. Only the creature's box reaches it; the page's ends above.
  const TEMPLATES = ["prepare", "extendedartprepare"] as const;
  /** The creature's box with and without the arch (the sweep reads these
   *  alone: the page is the matrix's business, below). */
  const stampedBox = (template: FrameTemplate, rulesText: string | null | undefined, flavorText: string | null | undefined) => {
    const layout = getFrameProfile(template);
    const slot = (layout.overlays ?? []).find((o) => o.anatomy === "holoStamp");
    if (!slot || slot.anatomy !== "holoStamp") throw new Error(`${template} has no notch`);
    expect(slot.stamp.keepOutShape?.length, template).toBeGreaterThan(40);
    const show: DrawnStats = { pt: Boolean(layout.pt) };
    const stampShow: DrawnStats = { ...show, stamp: slot.stamp.keepOutShape ?? slot.stamp.keepOut };
    const aspect = aspectOf(layout);
    const plain = mainRulesLayout({ layout, rulesText, flavorText, aspect, show });
    const arch = mainRulesLayout({ layout, rulesText, flavorText, aspect, show: stampShow });
    return { layout, aspect, show, stampShow, plain, arch };
  };
  const stamped = (template: FrameTemplate, text: RulesCase) => {
    const { layout, aspect, show, stampShow, plain, arch } = stampedBox(template, text.rules, text.flavor);
    const rulesText = text.rules ?? text.flavor;
    const pagePlain = adventureRulesLayout({ layout, rulesText, aspect, show });
    const pageArch = adventureRulesLayout({ layout, rulesText, aspect, show: stampShow });
    return { plain, arch, pagePlain, pageArch };
  };
  const SWEEP_WORDS =
    "Whenever this creature attacks each opponent loses two life and you gain two life then draw a card and discard a card unless you control an artifact Flying vigilance and trample until end of turn target creature gets plus three plus three and gains first strike when it dies return it to the battlefield under its owner's control at the beginning of your upkeep scry two then you may sacrifice a land if you do create a treasure token search your library for a basic land card reveal it put it into your hand then shuffle".split(" ");
  const sweepText = (n: number) => `${Array.from({ length: n }, (_, i) => SWEEP_WORDS[i % SWEEP_WORDS.length]).join(" ")}.`;

  it("clips exactly the texts the box clips without the stamp, never sets one larger — the creature's box and the page", () => {
    for (const template of TEMPLATES) {
      for (const text of RULES_MATRIX) {
        const { plain, arch, pagePlain, pageArch } = stamped(template, text);
        expect(arch.clipped, `${template} · ${text.name}`).toBe(plain.clipped);
        expect(arch.sizePx, `${template} · ${text.name}`).toBeLessThanOrEqual(plain.sizePx);
        // The page ends far above the arch: the stamp never touches it.
        expect(pageArch?.sizePx, `${template} page · ${text.name}`).toBe(pagePlain?.sizePx);
        expect(pageArch?.clipped, `${template} page · ${text.name}`).toBe(pagePlain?.clipped);
      }
    }
  });

  it("TLA #112 (390 characters) fits the stamped box at the floor, as it fits the unstamped one", () => {
    const tla = RULES_MATRIX.find((t) => t.name === "TLA #112")!;
    for (const template of TEMPLATES) {
      const { plain, arch } = stamped(template, tla);
      expect(plain.clipped, template).toBe(false);
      expect(arch.clipped, template).toBe(false);
    }
  });

  it("the sweep of 1 … 95 words: the one text the stamp costs runs its last line, at the floor, into the arch's high side", () => {
    // The creature's box ENDS under the arch's high side (its right edge
    // x 736, the lift 35 px there): the arch takes the bottom-right corner
    // of the unstamped box. A text the floor sets with its LAST line run to
    // the box's right edge meets it wherever the centred block puts that
    // line — the sweep's 77 words (13 lines, the last 607 of 607 px; 78
    // words break onto a 14th short line and fit again). Glyph-level
    // keep-outs only step the size, so past the floor that is a clip. The
    // arch's columns keep every other text (one rect over the crown also
    // clipped 76 words, and TLA #112 above).
    for (const template of TEMPLATES) {
      const lost: number[] = [];
      for (let n = 1; n <= 95; n += 1) {
        const { plain, arch } = stampedBox(template, sweepText(n), null);
        expect(arch.sizePx, `${template} · ${n} words`).toBeLessThanOrEqual(plain.sizePx);
        if (plain.clipped) expect(arch.clipped, `${template} · ${n} words`).toBe(true);
        if (arch.clipped && !plain.clipped) {
          expect(plain.sizePx, `${template} · ${n} words`).toBe(RULES_SIZE_PX.floor);
          lost.push(n);
        }
      }
      expect(lost, template).toEqual([77]);
    }
    // 380 layouts: its own timeout, as the borderless sweep above has —
    // under coverage on CI (main's full runs) it took 6 s and failed the
    // default 5 s (main red from 2026-10-30, issue #684).
  }, 300_000);

  /** The stamped layouts both templates draw, once per distinct input (the
   *  two share the creature's box). */
  const drawnStamped = () => {
    const seen = new Map<string, { label: string; layout: RulesLayout }>();
    for (const template of TEMPLATES) {
      for (const text of RULES_MATRIX) {
        const { arch } = stamped(template, text);
        if (arch.clipped) continue;
        const sig = JSON.stringify([arch.input, arch.sizePx]);
        if (!seen.has(sig)) seen.set(sig, { label: `${template} stamped · ${text.name}`, layout: arch });
      }
    }
    return [...seen.values()];
  };

  it("draws every stamped layout inside its box, clear of the arch and the plate, line for line (750 px)", async () => {
    const drawn = drawnStamped();
    for (const d of drawn) await checkDrawn(d.layout, "default", d.label);
    expect(drawn.length).toBeGreaterThan(15);
  }, 240_000);

  it("draws every stamped layout inside its box, clear of the arch and the plate, line for line (HD)", async () => {
    const drawn = drawnStamped();
    for (const d of drawn) await checkDrawn(d.layout, "hd", d.label);
    expect(drawn.length).toBeGreaterThan(15);
  }, 240_000);
});

describe("the holofoil stamp's arch on the Omen frame (TODO 4.27) — the arch adds no clip, on either box", () => {
  // The Omen notch lifts the page's foot (from 1915) and the creature box's
  // (from 1927) along the Prepare arch; the keep-out is the ARCH'S SHAPE from
  // each side's own foot (omenArchKeepOut). Unlike the Prepare page, the
  // Omen page runs down to the box's foot: BOTH boxes reach the arch.
  const template: FrameTemplate = "omen";
  const layout = getFrameProfile(template);
  const slot = (layout.overlays ?? []).find((o) => o.anatomy === "holoStamp");
  if (!slot || slot.anatomy !== "holoStamp") throw new Error("omen has no notch");
  const show: DrawnStats = { pt: Boolean(layout.pt) };
  const stampShow: DrawnStats = { ...show, stamp: slot.stamp.keepOutShape ?? slot.stamp.keepOut };
  const aspect = aspectOf(layout);
  const stamped = (text: RulesCase) => {
    const rulesText = text.rules ?? text.flavor;
    return {
      plain: mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect, show }),
      arch: mainRulesLayout({ layout, rulesText: text.rules, flavorText: text.flavor, aspect, show: stampShow }),
      pagePlain: adventureRulesLayout({ layout, rulesText, aspect, show })!,
      pageArch: adventureRulesLayout({ layout, rulesText, aspect, show: stampShow })!,
    };
  };

  it("clips exactly the texts each box clips without the stamp, never sets one larger", () => {
    expect(slot.stamp.keepOutShape?.length).toBeGreaterThan(40);
    for (const text of RULES_MATRIX) {
      const { plain, arch, pagePlain, pageArch } = stamped(text);
      expect(arch.clipped, `main · ${text.name}`).toBe(plain.clipped);
      expect(arch.sizePx, `main · ${text.name}`).toBeLessThanOrEqual(plain.sizePx);
      expect(pageArch.clipped, `page · ${text.name}`).toBe(pagePlain.clipped);
      expect(pageArch.sizePx, `page · ${text.name}`).toBeLessThanOrEqual(pagePlain.sizePx);
    }
  });

  it("draws every stamped layout inside its box, clear of the arch and the plate, line for line (750 px and HD)", async () => {
    let n = 0;
    for (const text of RULES_MATRIX) {
      const { arch, pageArch } = stamped(text);
      for (const [box, l] of [["main", arch], ["page", pageArch]] as const) {
        if (l.clipped) continue;
        await checkDrawn(l, "default", `omen stamped ${box} · ${text.name}`);
        await checkDrawn(l, "hd", `omen stamped ${box} · ${text.name}`);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(20);
  }, 240_000);
});

describe("rules consumers — the HD bake (subset)", () => {
  const TEMPLATES: FrameTemplate[] = ["m15", "m15pw", "m15token", "adventure", "flip", "split", "aftermath", "battle", "retro", "m15borderless"];
  // "symbols as printed" (layout v49): the Phyrexian pip's larger disc is drawn
  // at the stored bake's own px too — not only at 750.
  const TEXTS = RULES_MATRIX.filter((t) => ["400 chars", "pips + reminder", "symbols as printed", "accented first line", "blank lines", "EOE #30", "minus sign", "flavor + attribution", "flavor, upright spans", "typed, as printed"].includes(t.name));
  const cases = matrix(TEXTS, TEMPLATES);

  it("draws inside its box, clear of every keep-out, line for line", async () => {
    for (const c of cases) {
      if (c.layout.clipped) continue;
      await checkDrawn(c.layout, "hd", c.keys[0]);
    }
  }, 120_000);

  it("draws the same lines at both targets, the 750 font exactly half the HD one", () => {
    for (const c of cases) {
      const [hd, small] = [rulesDraw(c.layout, "hd"), rulesDraw(c.layout, "default")];
      expect(small.fontPx * 2, c.keys[0]).toBe(hd.fontPx);
      expect(small.blocks.map((b) => (b.kind === "blank" ? 0 : b.lines))).toEqual(hd.blocks.map((b) => (b.kind === "blank" ? 0 : b.lines)));
    }
  });
});

// ---------------------------------------------------------------------------
// The Room's reminder band (TODO 4.27, FrameProfile.reminderBand): the
// frame's own words, set through the one rules layout and drawn by the
// bake's own RulesBoxBake — held to the same rules at both targets, and
// every line centred on the band (its two lines, as print breaks them).
// ---------------------------------------------------------------------------
describe("the Room's reminder band (TODO 4.27) — the frame's own words, drawn", () => {
  const band = reminderBandLayout(getFrameProfile("room"), 5 / 7)!;

  it("fits its band unclipped, on two lines", () => {
    expect(band.clipped).toBe(false);
    expect(band.blocks.flatMap((b) => (b.kind === "blank" ? [] : b.lines))).toHaveLength(2);
  });

  for (const target of RULES_TARGETS) {
    it(`draws inside its band, line for line, each line centred (${target})`, async () => {
      const { placed, svg } = await checkDrawn(band, target, `room band @${target}`);
      const centre = placed.box.left + placed.box.width / 2;
      const words = wordsOf(band);
      for (let line = 0; line < placed.lines.length; line++) {
        const ink = svg.words.filter((b, i): b is Box => b !== null && words[i]?.line === line);
        const mid = (Math.min(...ink.map((b) => b.x0)) + Math.max(...ink.map((b) => b.x1))) / 2;
        // Within a few px: the italic line's own side bearings (6 HD px).
        expect(Math.abs(mid - centre), `line ${line} centred at ${mid} (box ${centre})`).toBeLessThanOrEqual(6 * RULES_TARGET_SCALE[target]);
      }
    }, 60_000);
  }
});

// ---------------------------------------------------------------------------
// The card's text alignment (TODO 4.21e, FrameStyle.rulesAlign): the whole
// matrix again with every consumer's lines CENTRED, held to the same four
// rules — a centred line is still inside its box, clear of every keep-out
// where it now lands, and the layout's line.
// ---------------------------------------------------------------------------
/** Matrix texts that fit their box left-aligned and clip centred: none, by
 *  the rule (a centred line that would land on a drawn badge is held short
 *  of it; the left-aligned line's own place is always free). */
const CENTRED_ONLY_CLIPS: string[] = [];

describe("rules consumers, centred (FrameStyle.rulesAlign) — no clip, no keep-out ink, the layout's lines", () => {
  const cases = matrix(RULES_MATRIX, FRAME_TEMPLATE_VALUES, "center");
  const left = matrix(RULES_MATRIX, FRAME_TEMPLATE_VALUES);

  it("centres every consumer of a frame that offers the choice, and no other", () => {
    for (const c of cases) {
      const template = c.keys[0].split("/")[0] as FrameTemplate;
      expect(c.layout.input.align, c.keys[0]).toBe(profileOffersRulesAlign(getFrameProfile(template)) ? "center" : undefined);
    }
    expect(cases.filter((c) => c.layout.input.align === "center").length).toBeGreaterThan(300);
  });

  it("sets every text at exactly the left-aligned size, and clips none the left-aligned layout fits (owner 2026-10-07: held short of a badge, never a size step)", () => {
    const leftByKey = new Map(left.flatMap((c) => c.keys.map((k) => [k, c.layout] as const)));
    let n = 0;
    for (const c of cases) {
      for (const k of c.keys) {
        const twin = leftByKey.get(k);
        expect(twin, k).toBeDefined();
        expect(c.layout.sizePx, k).toBe(twin!.sizePx);
        if (!twin!.clipped) expect(c.layout.clipped, k).toBe(false);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(800);
    const leftClips = new Set(left.filter((c) => c.layout.clipped).flatMap((c) => c.keys));
    const only = cases.filter((c) => c.layout.clipped).flatMap((c) => c.keys).filter((k) => !leftClips.has(k)).sort();
    expect(only, "centred-only clips").toEqual(CENTRED_ONLY_CLIPS);
  });

  it("draws every other layout inside its box, clear of every keep-out, line for line (750 px)", async () => {
    let n = 0;
    for (const c of cases) {
      if (c.layout.clipped || c.layout.input.align !== "center") continue;
      const { placed } = await checkDrawn(c.layout, "default", `centred ${c.keys[0]}`);
      // …and the lines are where the layout centred them: some line moved.
      if (placed.lines.some((l) => placed.interior.width - l.width > 8)) expect(placed.lines.some((l) => l.indent > 0), c.keys[0]).toBe(true);
      n += 1;
    }
    expect(n).toBeGreaterThan(100);
  }, 240_000);

  it("the HD bake (subset): inside its box, clear of every keep-out, the same lines at both targets", async () => {
    const TEMPLATES: FrameTemplate[] = ["m15", "m15token", "m15tokentext", "adventure", "flip", "split", "aftermath", "battle", "retro", "emblem", "m15dfcfront", "m15mdfcback"];
    const TEXTS = RULES_MATRIX.filter((t) => ["one line", "short + flavor", "400 chars", "pips + reminder", "accented first line", "blank lines", "EOE #30", "flavor + attribution", "flavor, upright spans", "modal bullets", "typed, as printed"].includes(t.name));
    for (const c of matrix(TEXTS, TEMPLATES, "center")) {
      const [hd, small] = [rulesDraw(c.layout, "hd"), rulesDraw(c.layout, "default")];
      expect(small.blocks.map((b) => (b.kind === "blank" ? 0 : b.lines))).toEqual(hd.blocks.map((b) => (b.kind === "blank" ? 0 : b.lines)));
      if (!c.layout.clipped) await checkDrawn(c.layout, "hd", `centred ${c.keys[0]}`);
    }
  }, 240_000);
});

// …on the saga AND on the double-faced saga front (TODO 5.5 (b)), whose
// rail ends at the reverse-P/T tab's top (SAGA_DFC_RAIL_FOOT_PX), and on its BACK
// (5.5 (b) PR 2: the saga's rail, read from a back face's plain text).
// …and on the saga CREATURE (TODO 4.5d): the reminder in its band across
// the card, the rail 173 px shorter, ending at the raised type bar — and on
// its double-faced back (part B), the same rail.
for (const template of ["saga", "sagadfcfront", "sagadfcback", "sagacreature", "sagacreaturedfcback"] as const)
describe(`the saga rail on ${template} — its reminder block and every chapter row (TODO 4.21c, 5.5 (b))`, () => {
  const SLOT = getFrameProfile(template).chapters!;
  const REMINDER = "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)";
  const NUMERALS = ["I", "II", "III", "IV", "V", "VI"];
  /** A matrix text as a saga: its paragraphs dealt over (at most six)
   *  chapters, under the standard reminder — or, for a flavor-only case,
   *  the flavor as the reminder over one chapter. */
  function sagaOf(text: RulesCase): SagaRail {
    const paragraphs = (text.rules ?? "Draw a card.").split(/\n+/).filter((p) => p.trim());
    const rows = paragraphs.slice(0, 6).map((p, i) => ({ marker: NUMERALS[i], text: i === 5 ? paragraphs.slice(5).join("\n") : p }));
    return sagaRail(SLOT, text.rules ? REMINDER : text.flavor, rows);
  }
  const SHAPES: Record<string, SagaRail> = {
    "no reminder": sagaRail(SLOT, null, [
      { marker: "I", text: "Create a 2/2 white Knight creature token with vigilance." },
      { marker: "II", text: "Knights you control get +2/+1 until end of turn." },
    ]),
    "a three-badge stack": sagaRail(SLOT, REMINDER, [
      { marker: "I,II,III", text: "Create a 3/3 black Wraith creature token with menace. The Ring tempts you." },
      { marker: "IV", text: "For each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain haste until end of turn. The Ring tempts you." },
    ]),
    "six rows": sagaRail(
      SLOT,
      REMINDER,
      NUMERALS.map((marker, i) => ({ marker, text: ["Draw a card.", "Add {G}{G}{G}.", "Éowyn's Élan — Put a −1/−1 counter on target creature.", "Scry 2.", "Create a Treasure token. (It's an artifact.)", "Destroy target artifact or enchantment."][i] })),
    ),
    "a long reminder": sagaRail(SLOT, `${REMINDER.slice(0, -1)} Whenever you cast your second spell each turn, put another lore counter on this Saga, then scry 1.)`, [
      { marker: "I", text: "Draw a card." },
      { marker: "II,III", text: "Each opponent discards a card." },
    ]),
    // 330 characters: past what the reminder's box holds at the floor — it
    // is set in the chapters' column, as tall as its text, the rows under it.
    "a reminder that outgrows its box": sagaRail(
      SLOT,
      `${REMINDER.slice(0, -1)} Whenever you cast your second spell each turn, put another lore counter on this Saga, then scry 1. If this Saga would leave the battlefield, exile it with three time counters on it instead. Skipped chapters don't trigger.)`,
      [
        { marker: "I,II", text: "Create a 2/2 white Knight creature token with vigilance." },
        { marker: "III", text: "Knights you control get +2/+1 until end of turn." },
      ],
    ),
    "a stored saga (no reminder, II–IV on one row, two paragraphs)": sagaRail(SLOT, null, [
      { marker: "I", text: "Kashimo gets reach and double strike permanently give him 2 1/1 counters Kashimo also stuns for 3 turns now" },
      { marker: "II,III,IV", text: "Give kashimo a 1/1 counter and give target creature 4 stun counters and 2 -1/-1 counters" },
      { marker: "V", text: "Tap Kashimo" },
      { marker: "VI", text: "opp picks 1 X 1/1 hexproof nurses\n/tap 1 creature a land remove buffs shuffle 3 cards from hand +1 field card into deck" },
    ]),
  };
  const sagas = (): [string, SagaRail][] => [...RULES_MATRIX.map((text): [string, SagaRail] => [text.name, sagaOf(text)]), ...Object.entries(SHAPES)];

  it("clips only the texts no rail can hold at the floor — and says so", () => {
    const clipped = sagas().filter(([, rail]) => rail.clipped || rail.intro?.clipped || rail.rows.some((row) => row.text.clipped));
    // 1,200 characters in one chapter. (A long reminder is not one of them:
    // the 260-character one outgrows its box — the chapters' column, the
    // ladder's floor, the rows under it — and so does the 330-character one.)
    expect(clipped.map(([name]) => name).sort()).toEqual(["1200 chars"]);
    for (const [name, rail] of clipped) {
      if (rail.clipped) expect(rail.sizePx, name).toBe(RULES_SIZE_PX.floor);
    }
    const grown = sagas().filter(([, rail]) => rail.introGrown);
    expect(grown.map(([name]) => name).sort()).toEqual(["a reminder that outgrows its box", "flavor only"]);
    for (const [name, rail] of grown) {
      expect(rail.intro!.sizePx, name).toBe(RULES_SIZE_PX.floor);
      expect(rail.intro!.clipped, name).toBe(false);
    }
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every fitted rail inside its boxes, line for line (${target})`, async () => {
      let boxes = 0;
      for (const [name, rail] of sagas()) {
        if (rail.clipped) continue;
        const d = sagaRailDrawing(rail, target);
        if (d.intro && !d.intro.clipped) {
          await checkDrawn(d.intro, target, `saga · ${name} · reminder`);
          boxes += 1;
        }
        let bottom = -Infinity;
        for (const [i, row] of d.rows.entries()) {
          if (row.text.blocks.every((b) => b.lines.length === 0)) continue;
          const { placed } = await checkDrawn(row.text, target, `saga · ${name} · row ${i}`);
          // …inside its OWN row: the box checkDrawn held the ink to is the
          // row's whole-px box, below the row before it.
          expect([placed.box.top, placed.box.top + placed.box.height]).toEqual([row.top, row.bottom]);
          expect(row.top).toBeGreaterThanOrEqual(bottom);
          bottom = row.bottom;
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(40);
    }, 180_000);
  }

  it("draws the same lines at both targets, the 750 font exactly half the HD one", () => {
    for (const [name, rail] of sagas()) {
      const [hd, small] = [sagaRailDrawing(rail, "hd"), sagaRailDrawing(rail, "default")];
      const layouts = (d: typeof hd) => [...(d.intro ? [d.intro] : []), ...d.rows.map((row) => row.text)];
      layouts(hd).forEach((layout, i) => {
        const [a, b] = [rulesDraw(layout, "hd"), rulesDraw(layouts(small)[i], "default")];
        expect(b.fontPx * 2, name).toBe(a.fontPx);
        expect(b.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines))).toEqual(a.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines)));
      });
    }
  });
});

describe("the station box — the top band and every tier band (TODO 4.27a)", () => {
  const PROFILE = getFrameProfile("m15station");
  const REMINDER =
    "Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 8+.)";
  /** Each layout's inputs, for its dresses' twin (below). */
  const laidInputs = new Map<StationLayout, Parameters<typeof stationLayout>[0]>();
  const lay = (text: StationText, pt: string | null, stamped: boolean, flavorText: string | null = null): StationLayout => {
    const input = { profile: PROFILE, text, flavorText, ptValue: pt, stamp: stamped ? M15_HOLO_STAMP_KEEP_OUT : null };
    const laid = stationLayout(input);
    laidInputs.set(laid, input);
    return laid;
  };
  /** A matrix text as a station card: the reminder over (at most three)
   *  tiers its paragraphs are dealt on, the plate on the last, stamped. */
  function stationOf(text: RulesCase): StationLayout {
    // (The fallback-glyph line stays a FIRST line, as it is in the matrix:
    // its ink is taller than the face's, which only a first line allows for.)
    const paragraphs = text.name === "non-Latin + emoji" ? [text.rules!] : (text.rules ?? "Flying").split(/\n+/).filter((p) => p.trim());
    const tiers = paragraphs.slice(0, 3).map((p, i, all) => ({ threshold: 3 * (i + 1), text: i === 2 ? paragraphs.slice(2).join("\n") : p, pt: i === all.length - 1 }));
    return lay({ intro: REMINDER, tiers }, "4/4", true, text.flavor);
  }
  const one = (word: string, threshold: number, pt = false) => ({ threshold, text: word, pt });
  const SHAPES: Record<string, StationLayout> = {
    // The card the independent check of #543 clipped at 42 px.
    "two keyword lines, the reminder, three one-word tiers": lay({ intro: `Flash\nWard {2}\n${REMINDER}`, tiers: [one("Flying", 2), one("Vigilance", 6), one("Trample", 10, true)] }, "5/5", true),
    "three full tiers, the plate on the middle one": lay(
      {
        intro: REMINDER,
        tiers: [
          one("Flying", 2),
          one("Whenever this Spacecraft attacks, draw a card, then discard a card.", 8, true),
          one("Other creatures you control get +2/+2 and have vigilance.", 14),
        ],
      },
      "20/20",
      true,
    ),
    "no tier": lay({ intro: `Flying\n${REMINDER}`, tiers: [] }, null, true),
    "no top text": lay({ intro: "", tiers: [one("{T}: Add {G}{G}.", 4), one("Flying, trample", 9, true)] }, "6/6", false),
    "a Planet (no plate), stamped": lay({ intro: "{T}: Add {W}.", tiers: [one("{3}{W}, {T}: Create a token that's a copy of target artifact or enchantment you control, except it's legendary. Activate only as a sorcery.", 12)] }, null, true),
    "pips beside the plate": lay({ intro: REMINDER, tiers: [one("{2}{U}{U}, {T}: Draw two cards. {W/U}{W/U}: This Spacecraft gains flying until end of turn.", 8, true)] }, "10/10", true),
  };
  const printed = (stationOracle as { name: string; oracle_text: string; power: string | null; toughness: string | null }[]).map((card): [string, StationLayout] => {
    const pt = card.power !== null && card.toughness !== null ? `${card.power}/${card.toughness}` : null;
    return [card.name, lay(parseStationText(card.oracle_text, pt !== null), pt, true)];
  });
  const stations = (): [string, StationLayout][] => [...RULES_MATRIX.map((text): [string, StationLayout] => [text.name, stationOf(text)]), ...Object.entries(SHAPES), ...printed];

  it("clips only the texts no box can hold at the floor — and says so, its bands still inside the box", () => {
    const clipped = stations().filter(([, laid]) => laid.clipped);
    // Three texts that fill an ORDINARY box to its floor, here under a whole
    // Station reminder and with tier bands to pay for: 1,200 characters, the
    // seven-paragraph level-up text, and a full card of typed rules + flavor.
    expect(clipped.map(([name]) => name).sort()).toEqual(["1200 chars", "level up", "typed, as printed"]);
    for (const [name, laid] of clipped) {
      expect(laid.sizePx, name).toBe(RULES_SIZE_PX.floor);
      expect(laid.rule, name).toBe(STATION.bandRules.length - 1);
    }
    for (const [name, laid] of stations()) {
      expect(laid.bands.top.y0, name).toBe(STATION.box.top);
      let y = laid.bands.top.y1;
      for (const band of laid.bands.tiers) {
        expect(band.y0, name).toBe(y);
        expect(band.y1, name).toBeGreaterThan(band.y0);
        y = band.y1;
      }
      expect(y, name).toBe(STATION.box.bottom);
    }
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every fitted band's text inside its band, clear of the stamp, line for line (${target})`, async () => {
      let boxes = 0;
      const scale = RULES_TARGET_SCALE[target];
      for (const [name, laid] of stations()) {
        if (laid.clipped) continue;
        // The HD bake: the shapes and the matrix; the 36 printed cards at 750 px only.
        if (target === "hd" && printed.some(([n]) => n === name)) continue;
        const bands = [laid.bands.top, ...laid.bands.tiers];
        const texts = [laid.top, ...laid.tiers.map((t) => t.text)];
        for (const [i, text] of texts.entries()) {
          if (!text || text.blocks.every((b) => b.lines.length === 0)) continue;
          const { placed } = await checkDrawn(text, target, `station · ${name} · band ${i}`);
          // …inside its OWN band: the box the ink is held to is the band's rows.
          expect(placed.box.top, `${name} band ${i}`).toBeGreaterThanOrEqual(bands[i]!.y0 * scale - EPS);
          expect(placed.box.top + placed.box.height, `${name} band ${i}`).toBeLessThanOrEqual(bands[i]!.y1 * scale + EPS);
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(target === "hd" ? 30 : 100);
    }, 300_000);
  }

  it("its Spacecraft dresses (TODO 4.27a step 2) lay out every one of these texts exactly as the bordered frame — the holds above are theirs", () => {
    for (const template of ["extendedartstation", "m15borderlessstation"] as const) {
      const dress = getFrameProfile(template);
      expect(dress.tiers, template).toEqual(PROFILE.tiers);
      for (const [name, laid] of stations()) {
        // The same inputs on the dress's profile: the layout is the same, band for band and line for line.
        const again = stationLayout({ ...laidInputs.get(laid)!, profile: dress });
        expect(again, `${template} · ${name}`).toEqual(laid);
      }
    }
  }, 30_000);

  it("draws the same lines at both targets, the 750 font exactly half the HD one", () => {
    for (const [name, laid] of stations()) {
      for (const text of [laid.top, ...laid.tiers.map((t) => t.text)]) {
        if (!text) continue;
        const [a, b] = [rulesDraw(text, "hd"), rulesDraw(text, "default")];
        expect(b.fontPx * 2, name).toBe(a.fontPx);
        expect(b.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines))).toEqual(a.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines)));
      }
    }
  });
});

describe("the leveler box — the top band and the two LEVEL bands (TODO 4.5e)", () => {
  const PROFILE = getFrameProfile("m15leveler");
  const LEVEL_UP = "Level up {2}{W} ({2}{W}: Put a level counter on this. Level up only as a sorcery.)";
  /** A matrix text as a leveler: the Level up line, then its paragraphs dealt
   *  on the two levels (the rest in the second), stamped. */
  function levelerOf(text: RulesCase): LevelerLayout {
    const paragraphs = text.name === "non-Latin + emoji" ? [text.rules!] : (text.rules ?? "Flying").split(/\n+/).filter((p) => p.trim());
    return levelerLayout({
      profile: PROFILE,
      text: {
        intro: LEVEL_UP,
        levels: [
          { from: 1, to: 4, power: "2", toughness: "2", text: paragraphs[0] ?? "" },
          { from: 5, to: null, power: "5", toughness: "5", text: paragraphs.slice(1).join("\n") },
        ],
      },
      flavorText: text.flavor,
      hasPt: true,
      stamp: M15_HOLO_STAMP_KEEP_OUT,
    });
  }
  const printed = (levelerOracle as { printings: Record<string, { name: string; oracle_text: string; type_line: string }> }).printings;
  const PRINTED: [string, LevelerLayout][] = Object.values(printed)
    .filter((card) => card.type_line.startsWith("Creature"))
    .map((card) => [card.name, levelerLayout({ profile: PROFILE, text: parseLevelerText(card.oracle_text), hasPt: true, stamp: M15_HOLO_STAMP_KEEP_OUT })]);
  const levelers = (): [string, LevelerLayout][] => [...RULES_MATRIX.map((text): [string, LevelerLayout] => [text.name, levelerOf(text)]), ...PRINTED];

  it("holds every printed leveler's text — and clips only what no fixed band can hold at the floor (owner decision 3a)", () => {
    for (const [name, laid] of PRINTED) expect(laid.clipped, name).toBe(false);
    const clipped = levelers().filter(([, laid]) => laid.clipped).map(([name]) => name).sort();
    // A fixed band is a third of a box (about 150 characters at the 42 px
    // floor): the matrix's long texts are cut there — a 200-character
    // paragraph in one level, the two multi-paragraph EOE / TLA texts dealt
    // on two levels, the long flavour in the last band — and the editor says
    // so (lib/creator/leveler-fit.ts). The longest printed band (Lord of
    // Shatterskull Pass, 95 characters) is far inside it.
    expect(clipped).toEqual(["1200 chars", "200 chars", "400 chars", "EOE #30", "TLA #112", "flavor only", "level up", "typed, as printed"]);
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every fitted band's text inside its own band, clear of the stamp, line for line (${target})`, async () => {
      let boxes = 0;
      const scale = RULES_TARGET_SCALE[target];
      const edges = [LEVELER.box.top, LEVELER.bandEdges[0], LEVELER.bandEdges[1], LEVELER.box.bottom];
      for (const [name, laid] of levelers()) {
        if (laid.clipped) continue;
        const texts = [laid.top, ...laid.levels.map((l) => l.text)];
        for (const [i, text] of texts.entries()) {
          if (!text || text.blocks.every((b) => b.lines.length === 0)) continue;
          const { placed } = await checkDrawn(text, target, `leveler · ${name} · band ${i}`);
          expect(placed.box.top, `${name} band ${i}`).toBeGreaterThanOrEqual(edges[i]! * scale - EPS);
          expect(placed.box.top + placed.box.height, `${name} band ${i}`).toBeLessThanOrEqual(edges[i + 1]! * scale + EPS);
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(60);
    }, 300_000);
  }
});

// The Class and Case frames' text column (TODO 4.5e; lib/cards/
// class-layout.ts): every printed Class and Case (their oracle text), every
// matrix text dealt into a Class's three levels and a Case's three sections,
// and the longest Class a maker can type — each block of text drawn inside
// its own box, line for line, at both bake targets. A Class's reminder is
// pinned at 58 px; its levels share one size, as a Case's sections do.
describe("the Class and Case columns (TODO 4.5e)", () => {
  const CLASS = getFrameProfile("class");
  const CASE = getFrameProfile("case");
  const sentence = "When this Class enters, search your library for a basic land card, reveal it, put it into your hand, then shuffle.";
  /** A matrix text as a Class: the reminder, then its paragraphs dealt on
   *  three levels (the last takes the rest and the flavour). */
  const classOf = (text: RulesCase): ClassLayout => {
    const paragraphs = (text.rules ?? "Flying").split(/\n+/).filter((p) => p.trim());
    const levels = [paragraphs[0] ?? "Flying", paragraphs[1] ?? "Vigilance", paragraphs.slice(2).join("\n") || "Trample"];
    return cardClassCase(CLASS, { rulesText: `${CLASS_REMINDER}\n${levels[0]}\n{1}{W}: Level 2\n${levels[1]}\n{2}{W}: Level 3\n${levels[2]}`, flavorText: text.flavor })!;
  };
  const caseOf = (text: RulesCase): ClassLayout => {
    const paragraphs = (text.rules ?? "Flying").split(/\n+/).filter((p) => p.trim());
    const rules = `${paragraphs[0] ?? "Flying"}\nTo solve — ${paragraphs[1] ?? "You control three artifacts."}\nSolved — ${paragraphs.slice(2).join("\n") || "Draw a card."}`;
    return cardClassCase(CASE, { rulesText: rules, flavorText: text.flavor })!;
  };
  const printed = (classCaseOracle as { cards: { layout: string; printing: string; oracle: string }[] }).cards.map((card): [string, ClassLayout] => [
    card.printing,
    cardClassCase(card.layout === "class" ? CLASS : CASE, { rulesText: card.oracle })!,
  ]);
  const longest: [string, ClassLayout] = [
    "four full levels",
    cardClassCase(CLASS, {
      rulesText: [CLASS_REMINDER, `${sentence} Scry 2.`, "{1}{G}: Level 2", `${sentence} Scry 2.`, "{2}{G}: Level 3", `${sentence} Scry 2.`, "{3}{G}: Level 4", `${sentence} Scry 2.`].join("\n"),
    })!,
  ];
  const columns = (): [string, ClassLayout][] => [
    ...RULES_MATRIX.map((text): [string, ClassLayout] => [`class · ${text.name}`, classOf(text)]),
    ...RULES_MATRIX.map((text): [string, ClassLayout] => [`case · ${text.name}`, caseOf(text)]),
    ...printed,
    longest,
  ];

  it("fits every printed card and the four-level Class, and clips only texts no box holds at the floor", () => {
    const clipped = columns().filter(([, laid]) => laid.clipped).map(([name]) => name);
    for (const [name] of printed) expect(clipped, name).not.toContain(name);
    expect(clipped).not.toContain("four full levels");
    expect(clipped.sort()).toEqual(["case · 1200 chars", "class · 1200 chars"]);
    for (const [name, laid] of columns()) {
      if (laid.sections !== "levels") continue;
      // The reminder pinned; the levels at one size.
      expect(laid.drawing.texts[0]!.sizePx, name).toBe(58);
      const sizes = new Set(laid.sectionTexts.filter((t) => t !== null).map((t) => t!.sizePx));
      expect(sizes.size, name).toBe(1);
    }
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every fitted block inside its box, line for line (${target})`, async () => {
      let boxes = 0;
      for (const [name, laid] of columns()) {
        if (laid.clipped) continue;
        // The HD bake: the matrix and the four-level Class; the printed cards at 750 px only.
        if (target === "hd" && printed.some(([n]) => n === name)) continue;
        for (const [i, text] of laid.drawing.texts.entries()) {
          if (text.blocks.every((b) => b.lines.length === 0)) continue;
          await checkDrawn(text, target, `${name} · block ${i}`);
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(target === "hd" ? 100 : 200);
    }, 300_000);
  }

  it("draws the same lines at both targets, the 750 font exactly half the HD one", () => {
    for (const [name, laid] of columns()) {
      for (const text of laid.drawing.texts) {
        const [a, b] = [rulesDraw(text, "hd"), rulesDraw(text, "default")];
        expect(b.fontPx * 2, name).toBe(a.fontPx);
        expect(b.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines))).toEqual(a.blocks.map((x) => (x.kind === "blank" ? 0 : x.lines)));
      }
    }
  });
});

// The dungeon's map (TODO 4.86; lib/cards/dungeon-layout.ts): the four
// official dungeons' rooms (their Oracle text), the visual matrix's sample
// maps, and every matrix text dealt into a 1-2-3-1 map's rooms — each room's
// effect drawn inside its own box, line for line, at both bake targets, at
// ONE size for every room; a map whose text no size holds says so
// (`clipped`: the creator's "too much text"), never silently. PR 4: the
// entry line's band too (Undercity's Oracle text whole, the sample entry
// line over the short map) and the one-line rooms' effects (Mad Mage, the
// one-line sample).
describe("the dungeon's rooms (TODO 4.86)", () => {
  const DUNGEON_PROFILE = getFrameProfile("dungeon");
  const official = dungeonOracle.dungeons.map((d): [string, DungeonLayout] => [
    d.name,
    dungeonLayout(DUNGEON_PROFILE, { rulesText: d.oracle_text }),
  ]);
  const samples = Object.entries(DUNGEON_SAMPLES).map(([name, text]): [string, DungeonLayout] => [
    `sample · ${name}`,
    dungeonLayout(DUNGEON_PROFILE, { rulesText: name === "entry" ? `${text}\n${DUNGEON_SAMPLES.short}` : text }),
  ]);
  /** A matrix text in each of a 1-2-3-1 map's six rooms below the start
   *  (one paragraph a room: a line break would start another room). */
  const dealt = (text: RulesCase): DungeonLayout => {
    const effect = (text.rules ?? "Draw a card.").replace(/\s*\n+\s*/g, " ").trim() || "Draw a card.";
    return dungeonLayout(DUNGEON_PROFILE, {
      rulesText: [
        "Gate — Scry 1. (Leads to: West, East)",
        `West — ${effect} (Leads to: A, B)`,
        `East — ${effect} (Leads to: B, C)`,
        `A — ${effect} (Leads to: End)`,
        `B — ${effect} (Leads to: End)`,
        `C — ${effect} (Leads to: End)`,
        `End — ${effect}`,
      ].join("\n"),
    });
  };
  const matrix = RULES_MATRIX.map((text): [string, DungeonLayout] => [`matrix · ${text.name}`, dealt(text)]);
  const maps = (): [string, DungeonLayout][] => [...official, ...samples, ...matrix];

  it("fits every official dungeon and the samples but the past-the-floor one, one size for every room", () => {
    for (const [name, laid] of [...official, ...samples]) {
      expect(laid.clipped, name).toBe(name === "sample · tooMuch");
    }
    for (const [name, laid] of maps()) {
      const sizes = new Set(laid.rooms.flatMap((r) => (r.effect ? [r.effect.sizePx] : [])));
      expect(sizes.size, name).toBeLessThanOrEqual(1);
    }
    // A matrix text too long for any size is said, never hidden.
    for (const [name, laid] of matrix) if (laid.rooms.some((r) => r.effect?.clipped)) expect(laid.clipped, name).toBe(true);
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every fitted room's effect inside its box, line for line (${target})`, async () => {
      let boxes = 0;
      for (const [name, laid] of maps()) {
        if (laid.clipped) continue;
        if (laid.entry) {
          await checkDrawn(laid.entry.text, target, `${name} · entry line`);
          boxes += 1;
        }
        for (const room of laid.rooms) {
          if (!room.effect || room.effect.blocks.every((b) => b.lines.length === 0)) continue;
          await checkDrawn(room.effect, target, `${name} · room ${room.index}`);
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(target === "hd" ? 30 : 30);
    }, 300_000);
  }
  it("Undercity's entry line and the sample's are drawn (PR 4), and Mad Mage's short rooms on one line", () => {
    const byName = new Map([...official, ...samples]);
    expect(byName.get("Undercity")!.entry).not.toBeNull();
    expect(byName.get("sample · entry")!.entry).not.toBeNull();
    expect(byName.get("Dungeon of the Mad Mage")!.rooms.filter((r) => r.inlineName)).toHaveLength(4);
    expect(byName.get("sample · oneLine")!.rooms.filter((r) => r.inlineName)).toHaveLength(4);
  });
});

describe("the mutate box — the band and the box at ONE size (TODO 4.7's mutate)", () => {
  const PROFILE = getFrameProfile("m15mutate");
  const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
  // A rare's stamp and the P/T plate: the box's keep-outs, as on M15.
  const SHOW: DrawnStats = { pt: true, stamp: M15_HOLO_STAMP_KEEP_OUT };
  /** A matrix text as a mutate card: the Mutate line in the band, the
   *  matrix's rules and flavour in the box. */
  const mutateOf = (text: RulesCase): MutateLayout =>
    mutateLayout(PROFILE, { rulesText: [LINE, text.rules].filter(Boolean).join("\n"), flavorText: text.flavor }, SHOW);
  const printed = (mutateOracle as unknown as { printings: Record<string, { name: string; oracle_text?: string }> }).printings;
  const PRINTED: [string, MutateLayout][] = [...new Map(Object.values(printed).map((card) => [card.name, card.oracle_text ?? ""])).entries()].map(
    ([name, oracle]) => [name, mutateLayout(PROFILE, { rulesText: oracle }, SHOW)],
  );
  const mutates = (): [string, MutateLayout][] => [...RULES_MATRIX.map((text): [string, MutateLayout] => [text.name, mutateOf(text)]), ...PRINTED];

  it("holds every printed mutate card's text — and clips only what the box can't hold at the floor", () => {
    expect(PRINTED.length).toBe(34);
    for (const [name, laid] of PRINTED) {
      expect(laid.clipped, name).toBe(false);
      // Every printed card opens with its Mutate line: the band is never empty.
      expect(laid.band, name).not.toBeNull();
      // …at print's size or a step or two under it (print: 56–62 px; the
      // box's corner as the leveler's — M15's step-only rule set IKO #84
      // Dirge Bat at 50 px, its last line kept off the plate's rows).
      expect(laid.sizePx, name).toBeGreaterThanOrEqual(56);
    }
    const clipped = mutates().filter(([, laid]) => laid.clipped).map(([name]) => name).sort();
    // The box under the band is 330 px (1598–1928): the matrix's long texts
    // clip at the floor there, as on any short box — and the editor says so
    // (lib/creator/mutate-fit.ts).
    expect(clipped).toEqual(EXPECTED_MUTATE_CLIPS);
  });

  it("sets the band and the box at ONE size, never past print's 62 px", () => {
    for (const [name, laid] of mutates()) {
      expect(laid.sizePx, name).toBeLessThanOrEqual(RULES_SIZE_PX.mutate);
      for (const part of [laid.band, laid.box]) if (part) expect(part.sizePx, name).toBe(laid.sizePx);
    }
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws each fitted part inside its own rect, clear of the plate and the stamp, line for line (${target})`, async () => {
      let parts = 0;
      const scale = RULES_TARGET_SCALE[target];
      const rects = MUTATE.textRects;
      for (const [name, laid] of mutates()) {
        if (laid.clipped) continue;
        for (const [i, part] of [laid.band, laid.box].entries()) {
          if (!part || part.blocks.every((b) => b.lines.length === 0)) continue;
          const { placed } = await checkDrawn(part, target, `mutate · ${name} · part ${i}`);
          expect(placed.box.top, `${name} part ${i}`).toBeGreaterThanOrEqual(rects[i]!.y0 * scale - EPS);
          expect(placed.box.top + placed.box.height, `${name} part ${i}`).toBeLessThanOrEqual(rects[i]!.y1 * scale + EPS);
          parts += 1;
        }
      }
      expect(parts).toBeGreaterThan(60);
    }, 300_000);
  }
});

describe("the prototype band — the Prototype line on its fixed band (TODO 4.7)", () => {
  const PROFILE = getFrameProfile("prototype");
  const printed = (prototypeOracle as { printings: Record<string, { name: string; set: string; collector_number: string; oracle_text: string }> }).printings;
  /** Every printing's band, and the run-on boxes' (four and five symbols,
   *  none printed: owner decision 7) with print's reminder. */
  const bands = (): [string, ReturnType<typeof prototypeLayout>][] => [
    ...Object.values(printed).map((card): [string, ReturnType<typeof prototypeLayout>] => [`${card.set} #${card.collector_number}`, prototypeLayout({ profile: PROFILE, rulesText: card.oracle_text })]),
    ...["{1}{R}{R}{R}", "{1}{G}{G}{G}{G}", "{X}{W/U}{W/U}{B/P}"].map((cost): [string, ReturnType<typeof prototypeLayout>] => [cost, prototypeLayout({ profile: PROFILE, rulesText: `Prototype ${cost} — 3/3 ${PROTOTYPE_REMINDER}` })]),
  ];

  it("holds every band's text at print's 62 px — the run-on boxes a rung lower at most", () => {
    for (const [name, laid] of bands()) {
      expect(laid.clipped, name).toBe(false);
      expect(laid.sizePx, name).toBeGreaterThanOrEqual(58);
    }
  });

  for (const target of ["default", "hd"] as const) {
    it(`draws every band's text inside the band's face, clear of its cost box, line for line (${target})`, async () => {
      const scale = RULES_TARGET_SCALE[target];
      for (const [name, laid] of bands()) {
        const { placed } = await checkDrawn(laid.band!, target, `prototype · ${name}`);
        expect(placed.box.top, name).toBeGreaterThanOrEqual(PROTOTYPE.text.y0 * scale - EPS);
        expect(placed.box.top + placed.box.height, name).toBeLessThanOrEqual(PROTOTYPE.text.y1 * scale + EPS);
      }
    }, 300_000);
  }
});

describe("the 750 bake's own whole-px gaps (s = 50 / 58 / 66 / 74)", () => {
  // Doubled, the 750 bake's word gap is a px wider than the HD one at these
  // sizes: a line the HD column would just hold must break for the 750
  // column. Lines filling the 750 column to within 10 px, drawn at 750.
  it("never draws a 750 line past its column", async () => {
    const m15 = getFrameProfile("m15");
    const vocabulary = plainText(400).split(" ").concat(["a", "of", "it", "{G}", "{T}:", "+1/+1", "(reminder)", "Trample"]);
    let tight = 0;
    for (const size of [50, 58, 66, 74]) {
      let found = false;
      for (let seed = 1; seed < 400 && !found; seed += 1) {
        // A deterministic shuffle of words, three lines' worth.
        let x = seed;
        const words = Array.from({ length: 24 }, () => {
          x = (x * 1103515245 + 12345) % 2147483648;
          return vocabulary[x % vocabulary.length];
        });
        const layout = layoutRulesAt(
          {
            rulesText: words.join(" "),
            rect: m15.rules.rect,
            aspect: 7 / 5,
            sizePct: m15.rules.sizePct,
            padPx: m15.rules.padPx,
            vAlign: "start",
          },
          size,
        );
        if (layout.clipped) continue;
        const placed = linePositions(layout, "default");
        // A line (not the last) that fills the 750 column to within 10 px.
        const full = placed.lines.slice(0, -1).some((l) => placed.interior.width - l.width <= 10);
        if (!full) continue;
        found = true;
        tight += 1;
        await checkDrawn(layout, "default", `${size} px, seed ${seed}`);
      }
    }
    expect(tight).toBe(4);
  }, 60_000);
});

describe("a bullet mode's hung lone run (layout v74 review) — never ends past its column", () => {
  // A mode's wrapped lines hang where its first word starts (TODO 3.16). A
  // run too long to wrap that lands on a hung line must still END inside
  // the column — the fit judges each line by its indent and its width, as
  // it judges an unindented over-wide run (it once judged the width alone:
  // "• Draw mmm…" ended up to 41 HD px past m15's column, unclipped, and
  // the box's padding hid it from the box check above). The main box, and
  // a narrow one: the split's halves.
  const text = (n: number) => `Choose one —\n• Draw ${"m".repeat(n)}`;
  const consumers = (n: number): [string, RulesLayout][] => {
    const m15 = getFrameProfile("m15");
    const split = getFrameProfile("split");
    return [
      ["m15/main", mainRulesLayout({ layout: m15, rulesText: text(n), flavorText: null, aspect: 7 / 5, show: { pt: true } })],
      ["split/main", mainRulesLayout({ layout: split, rulesText: text(n), flavorText: null, aspect: aspectOf(split), show: {} })],
      ["split/second face", secondFaceRulesLayout({ layout: split, rulesText: text(n), aspect: aspectOf(split), show: {} })!],
    ];
  };

  it("lays out and draws every line inside its column, at 750 px and HD", async () => {
    const hungPerConsumer = new Map<string, number>();
    for (let n = 8; n <= 30; n += 1) {
      for (const [key, layout] of consumers(n)) {
        const label = `${key} · ${n} m's`;
        if (layout.clipped) {
          // A run no step of the ladder holds where it hangs: clipped at the
          // floor, said so — as an unindented over-wide run is.
          expect(layout.sizePx, label).toBe(RULES_SIZE_PX.floor);
          expect(RULES_TARGETS.some((t) => layout.checks[t].overwideRun), label).toBe(true);
          continue;
        }
        for (const t of RULES_TARGETS) {
          const { placed, svg } = await checkDrawn(layout, t, `${label} · ${t}`);
          const right = placed.interior.left + placed.interior.width;
          for (const l of placed.lines) expect(l.left + l.width, `${label} · ${t}: a line past the column`).toBeLessThanOrEqual(right);
          // …and the bake draws each word where the layout ends its line.
          wordsOf(layout).forEach((w, i) => {
            const b = svg.words[i];
            if (b) expect(b.x1, `${label} · ${t}: "${w.v}" past its line`).toBeLessThanOrEqual(placed.lines[w.line].inkRight + EPS);
          });
          if (placed.lines.some((l) => l.indent > 0)) hungPerConsumer.set(key, (hungPerConsumer.get(key) ?? 0) + 1);
        }
      }
    }
    // Every consumer really hung the run on some of the texts.
    expect([...hungPerConsumer.keys()].sort()).toEqual(["m15/main", "split/main", "split/second face"]);
  }, 240_000);
});

describe("a layout clipped at the floor", () => {
  // Its flavor bar lands past the box. The bar is a 1 px box, never a
  // border: Satori clips a border with a clip path of its own, so a border
  // escaped the box's overflow clip and drew a line across the frame.
  it("keeps its flavor bar — and all its ink — inside the box's clip", async () => {
    const token = getFrameProfile("m15token");
    const layout = mainRulesLayout({
      layout: token,
      rulesText: plainText(800),
      flavorText: "\"The line holds.\"\n—Captain Ysolde",
      aspect: 7 / 5,
      show: {},
    });
    const placed = linePositions(layout, "default");
    const { box } = placed;
    expect(layout.clipped).toBe(true);
    expect(placed.bar && placed.bar.top > box.top + box.height).toBe(true);
    const [width, height] = [750, 1050];
    const svg = await satori(
      <div style={{ display: "flex", position: "relative", width, height }}>
        {RulesBoxBake({ layout, target: "default", colorHex: SENTINEL })}
      </div>,
      { width, height, fonts: [...FONTS], loadAdditionalAsset: loadLocalAdditionalAsset },
    );
    const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let outside = 0;
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        const inBox =
          x >= Math.floor(box.left) &&
          x < Math.ceil(box.left + box.width) &&
          y >= Math.floor(box.top) &&
          y < Math.ceil(box.top + box.height);
        if (!inBox && data[(y * info.width + x) * 4 + 3] > 0) outside += 1;
      }
    }
    expect(outside, "pixels drawn outside the box").toBe(0);
  });
});
