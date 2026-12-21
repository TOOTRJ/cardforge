import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  LIST_STAMP_GLYPH_INK,
  LIST_STAMP_GLYPH_PATH,
  LIST_STAMP_LEFT_OUT,
  LIST_STAMP_M15_TEMPLATES,
  LIST_STAMP_TAB_TEMPLATES,
  LIST_STAMP_TAB_HEX,
  listStampDataUrl,
  listStampInkBox,
  listStampSvg,
  resolveListStamp,
  wantsListStamp,
  withoutListStamp,
  type ListStampSlot,
} from "@/lib/cards/list-stamp";
import { isDfcBackBody } from "@/lib/cards/dfc";
import { M15_LIST_STAMP, MODERN_LIST_STAMP, RETRO_LIST_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.76 — The List's stamp: the rules (lib/cards/list-stamp.ts), where it
// is declared, the drawing, and the masters it sits on.
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const BUCKET = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(ROOT, ".frames-cache");

describe("the glyph", () => {
  it("is mana-font's planeswalker glyph, as published (the font public/fonts/mana.ttf is)", () => {
    const svg = fs.readFileSync(path.join(ROOT, "node_modules/mana-font/svg/planeswalker.svg"), "utf8");
    const d = / d="([^"]+)"/.exec(svg)?.[1];
    expect(d).toBe(LIST_STAMP_GLYPH_PATH);
  });

  it("ships with its licence: the notice and the OFL's text beside the font, naming the glyph's copy", () => {
    const notice = fs.readFileSync(path.join(ROOT, "public/fonts/mana-OFL.txt"), "utf8");
    expect(notice).toContain("mana-font 1.18.0");
    expect(notice).toContain("lib/cards/list-stamp.ts (LIST_STAMP_GLYPH_PATH)");
    expect(notice).toContain("licensed under the SIL Open Font License, Version 1.1.");
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules/mana-font/package.json"), "utf8")) as { version: string };
    expect(pkg.version).toBe("1.18.0");
    expect(fs.readFileSync(path.join(ROOT, "lib/cards/list-stamp.ts"), "utf8")).toContain("public/fonts/mana-OFL.txt");
  });

  it("its ink box is the path's own extremes, and each look puts it where print does", () => {
    expect(LIST_STAMP_GLYPH_INK).toEqual({ left: 7.079, top: 0, right: 24.917, bottom: 32.002 });
    const box = (slot: ListStampSlot) => Object.values(listStampInkBox(slot)).map((v) => Math.round(v * 10) / 10);
    // The 2015 frame: 53.5–89.0 × 1966.7–2030.4 on the prints' mean.
    expect(box(M15_LIST_STAMP)).toEqual([53.5, 1966.7, 89, 2030.4]);
    // The 2003 frame: 56.2–100.3 × 1967.4–2046.7; the 1997 frame 59.2–103.4 × 1955.4–2034.5.
    expect(box(MODERN_LIST_STAMP)).toEqual([56.2, 1967.4, 100.4, 2046.8]);
    expect(box(RETRO_LIST_STAMP)).toEqual([59.3, 1955.4, 103.5, 2034.8]);
  });
});

describe("where it is declared", () => {
  it("every template is in exactly one list: the 2015 frame's, the old frames' or left out with its reason", () => {
    const m15 = new Set<string>(LIST_STAMP_M15_TEMPLATES);
    const tab = new Set<string>(Object.keys(LIST_STAMP_TAB_TEMPLATES));
    const out = new Set<string>(Object.keys(LIST_STAMP_LEFT_OUT));
    expect(m15.size).toBe(LIST_STAMP_M15_TEMPLATES.length);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const n = [m15.has(template), tab.has(template), out.has(template)].filter(Boolean).length;
      expect(n, template).toBe(1);
    }
    for (const t of [...m15, ...tab, ...out]) expect(FRAME_TEMPLATE_VALUES as readonly string[]).toContain(t);
    for (const reason of Object.values(LIST_STAMP_LEFT_OUT)) expect(reason?.length).toBeGreaterThan(5);
    // (94 with the transform planeswalker front, TODO 5.13b.)
    // (95 with the bordered tall walker, TODO 4.7's tall walker; 96 with the
    // extended-art Universes Beyond Vehicle, a 4.25 follow-up; 97 with the
    // regular extended-art Vehicle, TODO 4.5f; 98 with the extended-art
    // walker, TODO 4.5b b2; 100 with the ghostfire walker's two heights,
    // TODO 4.5b b3.)
    expect(m15.size).toBe(100);
    expect(tab.size).toBe(8);
  });

  it("the PROFILES entries carry exactly the lists' slots; every other template none", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const slot = getFrameProfile(template).listStamp;
      if ((LIST_STAMP_M15_TEMPLATES as readonly string[]).includes(template)) expect(slot, template).toBe(M15_LIST_STAMP);
      else if (template in LIST_STAMP_TAB_TEMPLATES) expect(slot, template).toBe(LIST_STAMP_TAB_TEMPLATES[template] === "1997" ? RETRO_LIST_STAMP : MODERN_LIST_STAMP);
      else expect(slot, template).toBeUndefined();
    }
    // The old frames' looks: 1997 (and its reprint look), 2003 and the
    // Future Sight frame (whose List printings put it on the 2003 pixels).
    expect(getFrameProfile("retro").listStamp).toBe(RETRO_LIST_STAMP);
    expect(getFrameProfile("retrolandreprint").listStamp).toBe(RETRO_LIST_STAMP);
    expect(getFrameProfile("modernland").listStamp).toBe(MODERN_LIST_STAMP);
    expect(getFrameProfile("future").listStamp).toBe(MODERN_LIST_STAMP);
  });

  it("the symbol is the frame's own white: the 2015 frame's collector / footer ink, the 2003 footer's white, the 1997 frame's white", () => {
    expect(M15_LIST_STAMP.fillHex).toBe(getFrameProfile("m15").footer!.colorHex);
    expect(MODERN_LIST_STAMP.fillHex).toBe(getFrameProfile("modernland").footer!.inkByColorKey!.c!.colorHex);
    expect(RETRO_LIST_STAMP.fillHex).toBe(getFrameProfile("retro").title.colorHex);
    expect([M15_LIST_STAMP.fillHex, MODERN_LIST_STAMP.fillHex, RETRO_LIST_STAMP.fillHex]).toEqual(["#f4eee2", "#ffffff", "#f0f3ef"]);
  });

  it("only portrait fronts of a bordered frame: no borderless frame, no landscape card, no back body", () => {
    for (const template of [...LIST_STAMP_M15_TEMPLATES, ...(Object.keys(LIST_STAMP_TAB_TEMPLATES) as FrameTemplate[])]) {
      const profile = getFrameProfile(template);
      expect(profile.orientation ?? "portrait", template).toBe("portrait");
      expect(template.includes("borderless"), template).toBe(false);
      expect(isDfcBackBody(template), template).toBe(false);
    }
  });

  it("keeps clear of the ink beside it: the collector line, the artist line, the 2003 brush and © line", () => {
    for (const template of [...LIST_STAMP_M15_TEMPLATES, ...(Object.keys(LIST_STAMP_TAB_TEMPLATES) as FrameTemplate[])]) {
      const profile = getFrameProfile(template);
      const slot = profile.listStamp!;
      const ink = listStampInkBox(slot);
      const right = slot.tab ? slot.tab.rightPx : ink.right;
      const top = slot.tab ? slot.tab.topPx : ink.top;
      // The collector line's pen (M15's 97 px; a showcase's own slot).
      if (profile.collector) expect((profile.collector.leftPct / 100) * 1500, `${template} collector`).toBeGreaterThan(ink.right + 4);
      // The artist line, wherever its box reaches the stamp's rows.
      const footer = profile.footer?.rect;
      if (footer) {
        const fTop = (footer.topPct / 100) * 2100;
        const fBottom = ((footer.topPct + footer.heightPct) / 100) * 2100;
        const fLeft = (footer.leftPct / 100) * 1500;
        if (fBottom > top && fTop < 2100) expect(fLeft, `${template} footer`).toBeGreaterThan(right);
      }
      if (profile.footerBrush && !profile.footerBrush.inline) {
        expect((profile.footerBrush.rect.leftPct / 100) * 1500, `${template} brush`).toBeGreaterThan(right);
      }
      const copyright = profile.copyrightSlot;
      if (copyright?.startPct !== undefined) expect((copyright.startPct / 100) * 1500, `${template} ©`).toBeGreaterThan(right);
    }
  });

  it("the old frames' symbol sits inside its tab, 2 px clear of its edge (every inked pixel)", async () => {
    for (const slot of [MODERN_LIST_STAMP, RETRO_LIST_STAMP]) {
      const tab = slot.tab!;
      const cx = tab.rightPx - tab.radiusPx;
      const cy = tab.topPx + tab.radiusPx;
      const inside = (x: number, y: number) =>
        x <= tab.rightPx - 2 && y >= tab.topPx + 2 && (x <= cx || y >= cy || Math.hypot(x - cx, y - cy) <= tab.radiusPx - 2);
      const glyphOnly = listStampSvg({ ...slot, tab: undefined });
      const { data } = await sharp(Buffer.from(glyphOnly)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let inked = 0;
      const outside: string[] = [];
      for (let y = 1900; y < 2100; y += 1) {
        for (let x = 0; x < 200; x += 1) {
          if (data[(y * 1500 + x) * 4 + 3]! === 0) continue;
          inked += 1;
          if (!inside(x + 0.5, y + 0.5)) outside.push(`${x},${y}`);
        }
      }
      expect(inked).toBeGreaterThan(1000);
      expect(outside).toEqual([]);
    }
  }, 60_000);
});

describe("the switch", () => {
  it("draws only for exactly `true`", () => {
    expect(wantsListStamp({ listStamp: true })).toBe(true);
    for (const value of [false, undefined, null, "true", 1, "on"]) expect(wantsListStamp({ listStamp: value }), String(value)).toBe(false);
    expect(wantsListStamp(null)).toBe(false);
  });

  it("resolves the profile's slot — never on a frame without one, never with a coloured border", () => {
    expect(resolveListStamp(getFrameProfile("m15"), { listStamp: true })).toBe(M15_LIST_STAMP);
    expect(resolveListStamp(getFrameProfile("m15"), { listStamp: false })).toBeNull();
    expect(resolveListStamp(getFrameProfile("m15"), {})).toBeNull();
    expect(resolveListStamp(getFrameProfile("m15borderless"), { listStamp: true })).toBeNull();
    expect(resolveListStamp(getFrameProfile("split"), { listStamp: true })).toBeNull();
    expect(resolveListStamp(getFrameProfile("modern"), { listStamp: true })).toBe(MODERN_LIST_STAMP);
    // The List printed no white- or gold-bordered card: the stamp waits for
    // the black border.
    for (const template of ["retro", "retroland", "modern", "modernland"] as const) {
      for (const border of ["white", "gold"]) expect(resolveListStamp(getFrameProfile(template), { listStamp: true, border }), `${template} ${border}`).toBeNull();
    }
    expect(resolveListStamp(getFrameProfile("retro"), { listStamp: true, border: "black" })).toBe(RETRO_LIST_STAMP);
    // A frame that draws no coloured border reads no border at all: the card
    // is black-bordered there, and stamped.
    for (const border of ["white", "gold"]) {
      expect(resolveListStamp(getFrameProfile("m15"), { listStamp: true, border })).toBe(M15_LIST_STAMP);
      expect(resolveListStamp(getFrameProfile("retroreprint"), { listStamp: true, border })).toBe(RETRO_LIST_STAMP);
      expect(resolveListStamp(getFrameProfile("future"), { listStamp: true, border })).toBe(MODERN_LIST_STAMP);
    }
  });

  it("a back face's style drops it, and is the same object when it names none", () => {
    const style = { template: "m15", crown: true };
    expect(withoutListStamp(style)).toBe(style);
    expect(withoutListStamp({ template: "m15", listStamp: true, crown: true })).toEqual({ template: "m15", crown: true });
    expect(withoutListStamp({ template: "m15", listStamp: false })).toEqual({ template: "m15" });
  });
});

describe("the drawing", () => {
  it("is one SVG on the HD canvas: the glyph alone on the 2015 frame, the black tab under it on the old frames", () => {
    const m15 = listStampSvg(M15_LIST_STAMP);
    expect(m15).toContain('viewBox="0 0 1500 2100"');
    expect(m15).toContain('preserveAspectRatio="none"');
    expect(m15.match(/<path /g)).toHaveLength(1);
    expect(m15).toContain('fill="#f4eee2" transform="translate(39.4 1966.7) scale(1.99)"');
    const modern = listStampSvg(MODERN_LIST_STAMP);
    expect(modern.match(/<path /g)).toHaveLength(2);
    expect(modern).toContain(`<path fill="${LIST_STAMP_TAB_HEX}" d="M0 1957H77.25A38 38 0 0 1 115.25 1995V2100H0Z"/>`);
    expect(modern.indexOf(LIST_STAMP_TAB_HEX)).toBeLessThan(modern.indexOf("#ffffff"));
    expect(listStampSvg(RETRO_LIST_STAMP)).toContain('d="M0 1943H76A42.5 42.5 0 0 1 118.5 1985.5V2100H0Z"');
  });

  it("goes to both renderers as one memoized data: URL", () => {
    const url = listStampDataUrl(MODERN_LIST_STAMP);
    expect(url.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    expect(decodeURIComponent(url.slice("data:image/svg+xml;utf8,".length))).toBe(listStampSvg(MODERN_LIST_STAMP));
    expect(listStampDataUrl(MODERN_LIST_STAMP)).toBe(url);
  });

  it("rasterises to the glyph's ink box (and the tab to its own) — nothing anywhere else", async () => {
    for (const slot of [M15_LIST_STAMP, MODERN_LIST_STAMP, RETRO_LIST_STAMP]) {
      const { data, info } = await sharp(Buffer.from(listStampSvg(slot))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([1500, 2100]);
      const ink = listStampInkBox(slot);
      let x0 = 1500, y0 = 2100, x1 = -1, y1 = -1;
      for (let y = 1800; y < 2100; y += 1) {
        for (let x = 0; x < 200; x += 1) {
          const i = (y * 1500 + x) * 4;
          // The glyph: light ink.
          if (data[i]! > 128 && data[i + 3]! > 128) {
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          }
        }
      }
      expect(Math.abs(x0 - ink.left), "left").toBeLessThan(2.5);
      expect(Math.abs(x1 + 1 - ink.right), "right").toBeLessThan(2.5);
      expect(Math.abs(y1 + 1 - ink.bottom), "bottom").toBeLessThan(4);
      // Nothing above the stamp, nothing right of it.
      let stray = 0;
      for (let y = 0; y < 2100; y += 4) {
        for (let x = 0; x < 1500; x += 4) {
          const inStamp = x < (slot.tab?.rightPx ?? ink.right) + 2 && y > (slot.tab?.topPx ?? ink.top) - 2;
          if (!inStamp && data[(y * 1500 + x) * 4 + 3]! > 0) stray += 1;
        }
      }
      expect(stray).toBe(0);
    }
  }, 60_000);
});

/** The masters of `template` the test can read: the git ones, and the
 *  bucket's when its build is on disk (FRAMES_BUILD_DIR, CI) — single-letter
 *  colour keys (a pair master's foot is its colour master's). */
function mastersOf(template: string): string[] {
  const out: string[] = [];
  for (const root of [path.join(ROOT, "public/frames"), BUCKET]) {
    const dir = path.join(root, template);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) if (/^[a-z]\.png$/.test(name)) out.push(path.join(dir, name));
  }
  return out;
}

describe("the masters under the 2015 frame's stamp", () => {
  const readable = LIST_STAMP_M15_TEMPLATES.filter((t) => mastersOf(t).length > 0);
  it.skipIf(readable.length === 0)(`are pure black there (${readable.length} templates on disk; set FRAMES_BUILD_DIR for the bucket's)`, async () => {
    const ink = listStampInkBox(M15_LIST_STAMP);
    const left = Math.floor(ink.left) - 2;
    const top = Math.floor(ink.top) - 2;
    const width = Math.ceil(ink.right) + 2 - left;
    const height = Math.ceil(ink.bottom) + 2 - top;
    const bad: string[] = [];
    for (const template of readable) {
      for (const file of mastersOf(template)) {
        const { data, info } = await sharp(file).extract({ left, top, width, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        expect(info.width).toBe(width);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! > 6 || data[i + 1]! > 6 || data[i + 2]! > 6 || data[i + 3]! < 255) {
            bad.push(`${template}/${path.basename(file)}`);
            break;
          }
        }
      }
    }
    expect(bad).toEqual([]);
  }, 600_000);
});
