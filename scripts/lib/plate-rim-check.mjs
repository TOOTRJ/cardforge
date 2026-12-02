// ---------------------------------------------------------------------------
// plate-rim-check.mjs — does a cleared plate bite its own OUTLINE? (TODO 4.67,
// the MH2 sketch plates' rims.) Pure, no I/O, and on purpose independent of
// the tracer (scripts/lib/plate-rim.mjs): it reads only pixels — the plate
// as published and, where known, its source's alpha — so a traced outline
// is never graded against itself.
//
// The rule, row by row along the paper side (the left, rows `rows`) and
// column by column along the top (columns `cols`): find where the pixels kept
// WHOLE (alpha as the source's, and drawn) end, coming out from inside the
// plate; walk on outward over pixels that aren't paper (paper: luma ≥ PAPER,
// or less than half opaque in the source). If paper is reached within REACH
// px, those pixels are ONE dark run touching the kept rim — the outline and
// whatever runs into it with no paper between — and it must be kept: two or
// more of them losing alpha, one at least core-dark (luma < CORE), is a
// BITE. (A hatch stroke beyond a paper gap, or a run longer than REACH — the
// box foot, the frame column — is not the outline and is never judged.)
//
// The one way past it is an explicit ALLOW-LIST (`allow`: regions, each with
// its reason — for the MH2 plates the trace input's `overFrameDark`): a bite
// is let go only when EVERY pixel it lost lies inside one region; a bite
// that reaches past it is reported whole. Never a threshold.
// ---------------------------------------------------------------------------

export const PAPER = 200;
export const CORE = 60;
export const REACH = 6;

/**
 * The bites (strings, empty when none) of a cleared plate `out` (RGBA) —
 * against `srcAlpha(x, y)`, the source's alpha; for a plate whose source
 * isn't at hand, `publishedSourceAlpha` reads it back from the published
 * file (see there).
 *
 * @param {Uint8Array} out
 * @param {number} width
 * @param {number} height
 * @param {(x: number, y: number) => number} srcAlpha
 * @param {{ rows?: number[], cols?: number[], fromX?: number, fromY?: number, paper?: number, core?: number, reach?: number, minLost?: number, lostBelow?: number | null, allow?: readonly { x: readonly number[], y: readonly number[], reason: string }[] }} [options]
 * @returns {string[]}
 */
export function outlineBites(out, width, height, srcAlpha, { rows = [14, 101], cols = [60, 282], fromX = 100, fromY = 40, paper = PAPER, core = CORE, reach = REACH, minLost = 2, lostBelow = null, allow = [] } = {}) {
  for (const r of allow) if (!r.reason) throw new Error("outlineBites: an allowed region names its reason");
  /** @param {number[][]} lost */
  const allowed = (lost) => allow.some((r) => lost.every(([x, y]) => x >= r.x[0] && x <= r.x[1] && y >= r.y[0] && y <= r.y[1]));
  const lum = (x, y) => {
    const o = (y * width + x) * 4;
    return 0.299 * out[o] + 0.587 * out[o + 1] + 0.114 * out[o + 2];
  };
  const a = (x, y) => out[(y * width + x) * 4 + 3];
  const whole = (x, y) => srcAlpha(x, y) > 0 && a(x, y) === srcAlpha(x, y);
  const paperPx = (x, y) => srcAlpha(x, y) < 128 || lum(x, y) >= paper;
  const bites = [];
  const scan = (label, at, from) => {
    let k = from;
    while (k > 0 && whole(...at(k - 1))) k -= 1;
    const run = [];
    let i = k - 1;
    while (i >= 0 && run.length <= reach && !paperPx(...at(i))) {
      run.push(at(i));
      i -= 1;
    }
    if (i < 0 || run.length > reach || run.length < minLost) return;
    // Lost: any alpha taken — or, judging a file whose source alpha is read
    // back (`lostBelow`), cleared below that alpha.
    const lost = run.filter(([x, y]) => (lostBelow === null ? a(x, y) < srcAlpha(x, y) : srcAlpha(x, y) >= 128 && a(x, y) < lostBelow));
    if (lost.length >= minLost && lost.some(([x, y]) => lum(x, y) < core) && !allowed(lost)) {
      bites.push(`${label}: kept from ${k}, paper at ${i}; ${run.map(([x, y]) => `(${x},${y}) luma ${Math.round(lum(x, y))} α ${srcAlpha(x, y)}→${a(x, y)}`).join(", ")}`);
    }
  };
  for (let y = rows[0]; y <= rows[1]; y += 1) scan(`row ${y}`, (x) => [x, y], fromX);
  for (let x = cols[0]; x <= cols[1]; x += 1) scan(`column ${x}`, (y) => [x, y], fromY);
  return bites;
}

/**
 * A published plate's source alpha, read back from the file itself. The
 * clear only multiplies alpha by the recorded outline's coverage `cov`
 * (scripts/lib/plate-rim.mjs rimCoverage — the importer's own arithmetic;
 * the tracer is never asked where the rim is): a plate whose pack file is
 * opaque everywhere (`opaqueSource`: w u b r g) was 255; the gold and
 * silver plates, clear on the paper in their pack files, had alpha ÷
 * coverage where any coverage is left, and are read as clear beyond it (so
 * judge them with `minLost: 1, lostBelow: 128`: a cut into their outline
 * leaves the margin pixel opaque and dark in the source and less than half
 * drawn, with nothing kept past it — a margin pixel only shaded by the
 * coverage is no cut).
 *
 * @param {Uint8Array} out
 * @param {number} width
 * @param {Float32Array} cov
 * @param {{ opaqueSource: boolean }} options
 * @returns {(x: number, y: number) => number}
 */
export function publishedSourceAlpha(out, width, cov, { opaqueSource }) {
  return (x, y) => {
    if (opaqueSource) return 255;
    const c = cov[y * width + x];
    if (c <= 0) return 0;
    return Math.min(255, Math.round(out[(y * width + x) * 4 + 3] / c));
  };
}


// ---------------------------------------------------------------------------
// keptEdges / edgeCuts — the guard against DEEP cuts and LIGHT rims, which
// outlineBites can't see (it judges a dark run reaching paper within REACH:
// a cut that takes a whole band leaves no dark run near paper, and a light
// rim is never dark), and against the black side losing a pixel. Pixels
// only, never the tracer: every line's KEPT EDGE — the farthest half-opaque
// pixel out from a start inside the plate — is read off a plate and held to
// the edge recorded for it (tests/unit/frames/fixtures/
// mh2-plate-kept-edges.json, printed by `node scripts/trace-plate-rims.mjs
// --edges`; what was reviewed, checked against the pack's files where the
// source cache is). A line kept short of its record — more than
// PAPER_SIDE_SLACK px on the paper side (the left above the box foot, the
// top), at all on the black side (the right, the bottom, the left below the
// box foot) — or not kept at all is a CUT. Hatch is the record's: a stroke
// or stub cut by design is a line short in the record already, and a
// stroke kept is kept there too; outlineBites judges the record's outline
// against the pack's pixels.
// ---------------------------------------------------------------------------

/** The sides a plate's kept edge is read on: lines, the start inside the
 *  plate, which way is out, and whether the side borders paper or black. */
export const EDGE_SIDES = Object.freeze({
  left: Object.freeze({ lines: [14, 101], from: 100, axis: "x", step: -1, paper: true }),
  top: Object.freeze({ lines: [53, 283], from: 40, axis: "y", step: -1, paper: true }),
  lowerLeft: Object.freeze({ lines: [102, 150], from: 100, axis: "x", step: -1, paper: false }),
  right: Object.freeze({ lines: [0, 150], from: 200, axis: "x", step: 1, paper: false }),
  bottom: Object.freeze({ lines: [40, 300], from: 60, axis: "y", step: 1, paper: false }),
});
export const PAPER_SIDE_SLACK = 2;

/**
 * Every line's kept edge on each side: `{ [side]: (number | null)[] }`,
 * index = line − the side's first line; null where the start isn't kept.
 *
 * @param {Uint8Array} out
 * @param {number} width
 * @param {number} height
 * @returns {Record<string, (number | null)[]>}
 */
export function keptEdges(out, width, height) {
  const kept = (x, y) => out[(y * width + x) * 4 + 3] >= 128;
  /** @type {Record<string, (number | null)[]>} */
  const edges = {};
  for (const [name, s] of Object.entries(EDGE_SIDES)) {
    const size = s.axis === "x" ? width : height;
    const row = [];
    for (let t = s.lines[0]; t <= s.lines[1]; t += 1) {
      const at = s.axis === "x" ? (i) => kept(i, t) : (i) => kept(t, i);
      if (!at(s.from)) {
        row.push(null);
        continue;
      }
      let k = s.from;
      for (let i = s.from; i >= 0 && i < size; i += s.step) if (at(i)) k = i;
      row.push(k);
    }
    edges[name] = row;
  }
  return edges;
}

/**
 * The cuts (strings, empty when none) of plate `out` against its recorded
 * kept edges `ref` (keptEdges' shape).
 *
 * @param {Uint8Array} out
 * @param {number} width
 * @param {number} height
 * @param {Record<string, (number | null)[]>} ref
 * @param {{ slack?: number }} [options]
 * @returns {string[]}
 */
export function edgeCuts(out, width, height, ref, { slack = PAPER_SIDE_SLACK } = {}) {
  const now = keptEdges(out, width, height);
  const cuts = [];
  for (const [name, s] of Object.entries(EDGE_SIDES)) {
    const allowed = s.paper ? slack : 0;
    for (let i = 0; i < ref[name].length; i += 1) {
      const was = ref[name][i];
      if (was === null) continue;
      const is = now[name][i];
      const line = s.lines[0] + i;
      if (is === null) cuts.push(`${name} ${line}: nothing kept (recorded to ${was})`);
      else if ((is - was) * -s.step > allowed) cuts.push(`${name} ${line}: kept to ${is}, recorded to ${was} (${Math.abs(is - was)} px in)`);
    }
  }
  return cuts;
}
