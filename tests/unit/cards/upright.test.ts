import { describe, expect, it } from "vitest";
import { isLandscapeFrame } from "@/lib/cards/card-orientation";
import { allRenderObjectNames, renderObjectNames } from "@/lib/cards/bake-core";
import {
  bakeObjectCardId,
  isCanonicalUprightQuery,
  isFrontBakeObject,
  isStoredRenderUrl,
  RENDER_NAME_SUFFIXES,
  toRenderCdnUrl,
  uprightRenderCdnUrl,
} from "@/lib/cards/render-cdn";
import { isLandscapeTemplateName, LANDSCAPE_TEMPLATES, UPRIGHT_TURN_DEGREES } from "@/lib/cards/upright";
import { UPRIGHT_TURN_DEGREES as DOWNLOAD_TURN_DEGREES } from "@/lib/render/portrait-download";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, RETIRED_FRAME_TEMPLATES } from "@/types/card";
import { renderCardId } from "@/scripts/lib/storage-orphans.mjs";

// ---------------------------------------------------------------------------
// Upright (owner 2026-11-30): the LIGHT answer to "is this frame landscape"
// (lib/cards/upright.ts — what /render-cdn and the play exports read, never
// the frame profiles) held to the profiles; the one turn shared with every
// download; and /render-cdn's `turn=upright` copy, which stores NOTHING — so
// the list of render names every reader derives from stays the four stored
// ones.
// ---------------------------------------------------------------------------

const OWNER = "11111111-1111-4111-8111-111111111111";
const CARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORAGE = "https://zkwkisxoqdhdchqyjwdc.supabase.co/storage/v1/object/public/card-renders";

describe("the landscape set is the profiles' answer", () => {
  it("every template: in the set exactly when its profile is landscape", () => {
    const fromProfiles = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).orientation === "landscape");
    expect(new Set(fromProfiles)).toEqual(new Set(LANDSCAPE_TEMPLATES));
    for (const t of FRAME_TEMPLATE_VALUES) {
      expect(isLandscapeTemplateName(t), t).toBe(isLandscapeFrame({ template: t }));
    }
  });

  it("a retired name never reads as a landscape frame (the light check reads the stored name as is)", () => {
    for (const retired of RETIRED_FRAME_TEMPLATES.keys()) {
      expect(isLandscapeFrame({ template: retired }), retired).toBe(false);
      expect(isLandscapeTemplateName(retired), retired).toBe(false);
    }
    for (const value of [undefined, null, 7, "", "Battle"]) expect(isLandscapeTemplateName(value)).toBe(false);
  });

  it("one turn for downloads and play-export pictures: a quarter turn anticlockwise (sharp's 270)", () => {
    expect(UPRIGHT_TURN_DEGREES).toBe(270);
    expect(DOWNLOAD_TURN_DEGREES).toBe(UPRIGHT_TURN_DEGREES);
  });
});

describe("uprightRenderCdnUrl", () => {
  it("is the stored FRONT bake on /render-cdn, its ?v= verbatim, then &turn=upright", () => {
    expect(uprightRenderCdnUrl(`${STORAGE}/${OWNER}/${CARD}.png?v=1764567890123`)).toBe(
      `/render-cdn/${OWNER}/${CARD}.png?v=1764567890123&turn=upright`,
    );
    expect(uprightRenderCdnUrl(`${STORAGE}/${OWNER}/${CARD}.thumb.webp?v=1`)).toBe(`/render-cdn/${OWNER}/${CARD}.thumb.webp?v=1&turn=upright`);
    expect(uprightRenderCdnUrl(`${STORAGE}/${OWNER}/${CARD}.png`)).toBe(`/render-cdn/${OWNER}/${CARD}.png?turn=upright`);
    // The plain copy is another URL (the CDN keys on the query too).
    expect(toRenderCdnUrl(`${STORAGE}/${OWNER}/${CARD}.png?v=1`)).toBe(`/render-cdn/${OWNER}/${CARD}.png?v=1`);
  });

  it("builds exactly the one query /render-cdn accepts for an upright copy (isCanonicalUprightQuery), with the bake's real stamps", () => {
    for (const url of [`${STORAGE}/${OWNER}/${CARD}.png?v=1764567890123`, `${STORAGE}/${OWNER}/${CARD}.thumb.webp?v=1764567890123`, `${STORAGE}/${OWNER}/${CARD}.png`]) {
      const upright = uprightRenderCdnUrl(url)!;
      expect(isCanonicalUprightQuery(upright.slice(upright.indexOf("?"))), upright).toBe(true);
    }
    for (const search of ["", "?v=1", "?v=1&turn=upright&", "?v=1&&turn=upright", "?v=%31&turn=upright", "?v=1&tur%6E=upright", "?turn=upright&v=1", "?v=&turn=upright", "?v=1&turn=Upright"]) {
      expect(isCanonicalUprightQuery(search), search).toBe(false);
    }
  });

  it("is null for a back face, another bucket or host, or anything else", () => {
    for (const url of [
      `${STORAGE}/${OWNER}/${CARD}.back.png?v=1`,
      `${STORAGE}/${OWNER}/${CARD}.back.thumb.webp?v=1`,
      `${STORAGE}/${OWNER}/poster.png`,
      `https://evil.example/storage/v1/object/public/card-renders/${OWNER}/${CARD}.png`,
      "https://zkwkisxoqdhdchqyjwdc.supabase.co/storage/v1/object/public/card-art/x.png",
      null,
      undefined,
      "",
    ]) {
      expect(uprightRenderCdnUrl(url), String(url)).toBeNull();
    }
  });

  it("only a front bake's key may be turned", () => {
    expect(isFrontBakeObject(`${OWNER}/${CARD}.png`)).toBe(true);
    expect(isFrontBakeObject(`${OWNER}/${CARD}.thumb.webp`)).toBe(true);
    expect(isFrontBakeObject(`${OWNER.toUpperCase()}/${CARD.toUpperCase()}.PNG`)).toBe(true);
    for (const key of [`${OWNER}/${CARD}.back.png`, `${OWNER}/${CARD}.back.thumb.webp`, `${OWNER}/${CARD}.jpg`, `${CARD}.png`, `${OWNER}/x/${CARD}.png`]) {
      expect(isFrontBakeObject(key), key).toBe(false);
    }
  });
});

describe("nothing new is stored: the render names stay the four a bake writes", () => {
  it("renderObjectNames, RENDER_NAME_SUFFIXES and the removal list are unchanged", () => {
    expect(renderObjectNames(CARD)).toEqual({
      png: `${CARD}.png`,
      thumb: `${CARD}.thumb.webp`,
      backPng: `${CARD}.back.png`,
      backThumb: `${CARD}.back.thumb.webp`,
    });
    expect(allRenderObjectNames(CARD)).toEqual([`${CARD}.png`, `${CARD}.thumb.webp`, `${CARD}.back.png`, `${CARD}.back.thumb.webp`]);
    expect([...RENDER_NAME_SUFFIXES]).toEqual([".png", ".thumb.webp", ".back.png", ".back.thumb.webp"]);
  });

  it("an upright URL is never a stored render pointer, and the orphan sweep knows no upright name", () => {
    const upright = uprightRenderCdnUrl(`${STORAGE}/${OWNER}/${CARD}.png?v=1`)!;
    expect(isStoredRenderUrl(upright)).toBe(false);
    expect(isStoredRenderUrl(`https://pipglyph.com${upright}`)).toBe(false);
    // The served name is the stored one: the gate and the sweep read it as
    // the bake it is — no other name exists.
    expect(bakeObjectCardId(`${OWNER}/${CARD}.png`)).toBe(CARD);
    expect(renderCardId(`${OWNER}/${CARD}.png`)).toBe(CARD);
    for (const name of [`${CARD}.upright.png`, `${CARD}.upright.thumb.webp`]) {
      expect(bakeObjectCardId(`${OWNER}/${name}`), name).toBeNull();
      expect(renderCardId(`${OWNER}/${name}`), name).toBeNull();
    }
  });
});
