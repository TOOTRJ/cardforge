import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { PARITY_ART_URL, PARITY_PATH, PARITY_STORAGE_ORIGIN } from "./shared";

// ---------------------------------------------------------------------------
// The on-art outline's PLACE in every engine (TODO 4.36; lib/cards/text-outline.ts).
// The parity suite holds the preview to the bake in Chromium alone; the
// outline layer's first build (an SVG filter in fractions of its box) was
// right there and ~25 CSS px off, 1.5× too big, in WebKit at DPR 2 — every
// iPhone, iPad and Retina Mac. This spec mounts an outlined card in the real
// CardPreview on the harness page, in Chromium AND WebKit (the projects
// outline-chromium / outline-webkit, tests/parity/playwright.config.ts) at
// device scales 1, 2 and 3, and holds the black outline's ink box to the
// white text's ink box grown by the outline's radius, side by side, on the
// type line, the rules box and the P/T. CI runs it with the parity suite
// (`node scripts/parity.mjs`, the "Preview parity" job, which installs
// WebKit for it).
// ---------------------------------------------------------------------------

/** The source-material frame's outline: 5.5 px of a 750 px card. */
const OUTLINE_CSS_PX = 5.5;
/** How far an ink box's side may be from where the outline puts it, device
 *  px: the rings' scallop and the anti-aliasing's half pixel either side. */
const TOLERANCE = 3;
/** A flat art no ink matches: neither white (> 235) nor black (< 40). */
const ART = { r: 96, g: 136, b: 196 };

const CARD = {
  pipOverrides: null,
  profileOverrides: null,
  title: "Outlined Text",
  cost: null,
  cardType: "creature",
  supertype: null,
  subtypes: ["Human", "Soldier"],
  rarity: "common",
  colorIdentity: ["blue"],
  rulesText: "Flying, lifelink\nWhenever this creature attacks, put a +1/+1 counter on each other creature you control.",
  flavorText: null,
  power: "3",
  toughness: "4",
  loyalty: null,
  defense: null,
  artistCredit: "Outline Check",
  artUrl: PARITY_ART_URL,
  artPosition: { focalX: 0.5, focalY: 0.5, scale: 1 },
  frameStyle: { template: "sourcematerial", finish: "regular" },
  setIconUrl: null,
  setIconCode: null,
  backFace: null,
  faceContent: null,
  watermark: null,
  setCode: null,
  collectorNumber: null,
  lang: null,
};

type Box = { left: number; top: number; right: number; bottom: number };

/** The ink boxes of white (the text) and black (its outline) inside `area`
 *  (device px) of an RGB screenshot. */
function inkBoxes(data: Buffer, width: number, area: Box): { white: Box | null; black: Box | null } {
  const grow = (b: Box | null, x: number, y: number): Box =>
    b ? { left: Math.min(b.left, x), top: Math.min(b.top, y), right: Math.max(b.right, x), bottom: Math.max(b.bottom, y) } : { left: x, top: y, right: x, bottom: y };
  let white: Box | null = null;
  let black: Box | null = null;
  for (let y = Math.max(0, area.top); y < area.bottom; y += 1) {
    for (let x = Math.max(0, area.left); x < area.right; x += 1) {
      const o = (y * width + x) * 3;
      const lo = Math.min(data[o], data[o + 1], data[o + 2]);
      const hi = Math.max(data[o], data[o + 1], data[o + 2]);
      if (lo > 235) white = grow(white, x, y);
      if (hi < 40) black = grow(black, x, y);
    }
  }
  return { white, black };
}

for (const dpr of [1, 2, 3]) {
  test(`the outline layer sits on its text at device scale ${dpr}`, async ({ browser }) => {
    const art = await sharp({ create: { width: 64, height: 64, channels: 3, background: ART } }).png().toBuffer();
    const context = await browser.newContext({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: dpr });
    const page = await context.newPage();
    // The art is one flat colour; frames and every other outside request
    // are refused (the source-material masters are a bottom bar and a dome:
    // the text needs neither).
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(`${PARITY_STORAGE_ORIGIN}/`)) return route.fulfill({ status: 200, contentType: "image/png", body: art });
      if (url.startsWith("http://localhost") || url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
      return route.abort();
    });
    await page.goto(PARITY_PATH, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("html[data-parity-ready='1']", { timeout: 120_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await page.evaluate((card) => window.__parity!.show({ key: "outline", card: card as never, face: "front", width: 750 }), CARD);
    await page.waitForSelector("#parity-card [data-outline-layer]");
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    // The layers' boxes (CSS px) — the type line, the rules box, the P/T.
    const layers = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#parity-card [data-outline-layer]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, text: (el.textContent ?? "").trim().slice(0, 24) };
      }),
    );
    expect(layers.length, "an outline layer for the name, the type line, the rules and the P/T").toBeGreaterThanOrEqual(4);
    // One slot at a time — its outline layer and its ink (the layer's next
    // sibling) — everything else hidden, so no neighbour's outline reads as
    // this one's.
    await page.addStyleTag({
      content: "#parity-card * { visibility: hidden !important; } #parity-card .pg-outline-shown, #parity-card .pg-outline-shown * { visibility: visible !important; }",
    });
    const ring = OUTLINE_CSS_PX * dpr;
    const checked: string[] = [];
    for (const [index, layer] of layers.entries()) {
      // Never the name band: its cost's grown discs reach past the name.
      if (layer.text.startsWith("Outlined")) continue;
      await page.evaluate((i) => {
        for (const el of document.querySelectorAll(".pg-outline-shown")) el.classList.remove("pg-outline-shown");
        const el = document.querySelectorAll("#parity-card [data-outline-layer]")[i];
        el.classList.add("pg-outline-shown");
        el.nextElementSibling?.classList.add("pg-outline-shown");
      }, index);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 750, height: 1050 }, scale: "device" });
      const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const area = {
        left: Math.floor((layer.left - 2 * OUTLINE_CSS_PX) * dpr),
        top: Math.floor((layer.top - 2 * OUTLINE_CSS_PX) * dpr),
        right: Math.ceil((layer.right + 2 * OUTLINE_CSS_PX) * dpr),
        bottom: Math.ceil((layer.bottom + 2 * OUTLINE_CSS_PX) * dpr),
      };
      const { white, black } = inkBoxes(data, info.width, area);
      expect(white, `${layer.text}: the text's ink`).not.toBeNull();
      expect(black, `${layer.text}: the outline's ink`).not.toBeNull();
      const want = { left: white!.left - ring, top: white!.top - ring, right: white!.right + ring, bottom: white!.bottom + ring };
      for (const side of ["left", "top", "right", "bottom"] as const) {
        expect(Math.abs(black![side] - want[side]), `${layer.text}: the outline's ${side} edge at DPR ${dpr} (${black![side]} against ${want[side].toFixed(1)})`).toBeLessThanOrEqual(TOLERANCE + 0.5 * dpr);
      }
      checked.push(layer.text);
    }
    expect(checked.length, "the type line, the rules and the P/T").toBeGreaterThanOrEqual(3);
    await context.close();
  });
}
