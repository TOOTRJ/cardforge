import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CARD_LAYOUT_VERSION,
  VERSION_ROLLOUT,
  isRenderStale,
  templateOfFrameStyle,
} from "@/lib/cards/layout-version";
import { costRectSharesTitleRows } from "@/lib/cards/title-band";
import { getFrameProfile, sameRect, underFrameArtRect, underFrameArtSlot } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { UNTOUCHED_SINCE_V22 } from "@/tests/stubs/layout-scope-cards";

/** classifyForSweep as it answered at layout v`current` — the v25–v28 blocks
 *  pin what those bumps did; v29 (its own block) re-bakes most of their
 *  probe cards again. */
async function sweepAt(current: number) {
  const { classifyForSweep } = await import("@/lib/cards/layout-version");
  return (row: Parameters<typeof classifyForSweep>[0], target?: number) =>
    classifyForSweep(row, target, { current });
}

/** The policy as it answered at v30. v31 (the one corner radius) is an
 *  UNSCOPED sweep: at v31 every older bake owes a correction, so the
 *  opt-in-only and nothing-pending cases below are pinned at v30. */
const AT_V30 = { current: 30 } as const;
/** …and at v31, before v32 (the M15 family's sizes) made a v31 bake on the
 *  family stale again. */
const AT_V31 = { current: 31 } as const;
/** …and at v32, before v33 (the rules layout) made a v32 bake of any card
 *  that prints text stale again. */
const AT_V32 = { current: 32 } as const;
/** …and at v33, before v34 (the token release) made every bake on the token
 *  frames stale again, text or no text. */
const AT_V33 = { current: 33 } as const;
/** …and at v34, before v35 (the art-area corrections) made every bake on the
 *  CC M15 family, nyx and fullart stale again. */
const AT_V34 = { current: 34 } as const;
/** …and at v36, before v37 (nyx's darker type bar and text box) made every
 *  bake on nyx stale again. */
const AT_V36 = { current: 36 } as const;

describe("isRenderStale — which stored renders a version bump invalidates", () => {
  it("treats unversioned or override-cleared renders as stale", () => {
    expect(isRenderStale(null, "m15")).toBe(true);
    expect(isRenderStale(undefined, "m15")).toBe(true);
  });

  it("treats the current (or a newer) version as current", () => {
    expect(isRenderStale(CARD_LAYOUT_VERSION, "m15")).toBe(false);
    expect(isRenderStale(CARD_LAYOUT_VERSION + 1, "m15")).toBe(false);
  });

  it("with no scoped bumps, every older version is stale", () => {
    expect(isRenderStale(CARD_LAYOUT_VERSION - 1, "m15", {})).toBe(true);
    expect(isRenderStale(1, "battle", {})).toBe(true);
  });

  it("a template-scoped bump leaves other templates current", () => {
    const scoped = { 20: ["m15", "m15land"], 21: ["battle"] };
    // Baked at 19, current 21: bumps 20 (m15 family) and 21 (battle).
    expect(isRenderStale(19, "m15", scoped, 21)).toBe(true);
    expect(isRenderStale(19, "battle", scoped, 21)).toBe(true);
    expect(isRenderStale(19, "saga", scoped, 21)).toBe(false);
    // Baked at 20: only bump 21 applies.
    expect(isRenderStale(20, "m15", scoped, 21)).toBe(false);
    expect(isRenderStale(20, "battle", scoped, 21)).toBe(true);
    // No template and no card to read it from = can't tell → touched
    // (lib/render/stored-render.ts: "without it every bump counts").
    expect(isRenderStale(19, null, scoped, 21)).toBe(true);
    expect(isRenderStale(20, null, scoped, 21)).toBe(true);
    // A frame_style that WAS read ({} or a retired value) draws the default
    // (m15): bump 20 touched it, 21 didn't.
    expect(isRenderStale(20, null, scoped, 21, { frame_style: {} })).toBe(false);
    expect(isRenderStale(19, null, scoped, 21, { frame_style: {} })).toBe(true);
    expect(isRenderStale(20, "regular", scoped, 21)).toBe(false);
    expect(isRenderStale(20, "regular", scoped, 21, { frame_style: { template: "regular" } })).toBe(false);
    // One unscoped bump in the range touches everything.
    expect(isRenderStale(19, "saga", { 20: ["m15"] }, 21)).toBe(true);
  });

  it("reads the template out of the frame_style jsonb", () => {
    expect(templateOfFrameStyle({ template: "m15", finish: "foil" })).toBe("m15");
    expect(templateOfFrameStyle({})).toBeNull();
    expect(templateOfFrameStyle(null)).toBeNull();
    expect(templateOfFrameStyle("m15")).toBeNull();
  });
});

describe("hasNewerLook — only an owner opt-in bump is the owner's call (TODO 0.20)", () => {
  // A card no sweep since v22 changed (UNTOUCHED_SINCE_V22): a v21 bake of
  // it has only the v22 opt-in pending.
  const base = {
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    rendered_image_url: "https://x/y.png",
  };

  it("flags a published, baked card with a pending OPT-IN bump (v22 typography)", async () => {
    const { hasNewerLook } = await import("@/lib/cards/layout-version");
    expect(hasNewerLook({ ...base, layout_version: 21 }, AT_V30)).toBe(true);
    // Private cards never carry a render; unbaked cards are "not baked".
    expect(hasNewerLook({ ...base, layout_version: 21, visibility: "private" }, AT_V30)).toBe(false);
    expect(hasNewerLook({ ...base, layout_version: 21, rendered_image_url: null }, AT_V30)).toBe(false);
    // At v31 the same card also owes the corner sweep: no badge.
    expect(hasNewerLook({ ...base, layout_version: 21 })).toBe(false);
  });

  it("never flags a card that also owes a correction — the sweep will override the choice", async () => {
    const { hasNewerLook } = await import("@/lib/cards/layout-version");
    // v21 COMMON: v22 (opt-in) and the v23 set-mark sweep are both pending.
    expect(hasNewerLook({ ...base, rarity: "common", layout_version: 21 })).toBe(false);
  });

  it("never flags a SWEEP-only pending bump — the platform re-bakes those", async () => {
    const { hasNewerLook, CARD_LAYOUT_VERSION } = await import("@/lib/cards/layout-version");
    // v22 → v23 is the sweep-policy set-mark fix for commons.
    expect(hasNewerLook({ ...base, layout_version: 22, rarity: "common" })).toBe(false);
    expect(hasNewerLook({ ...base, layout_version: CARD_LAYOUT_VERSION })).toBe(false);
    // A made-up future: v30, unscoped, sweep only vs opt-in.
    expect(
      hasNewerLook(
        { ...base, layout_version: 29 },
        { current: 30, scoped: {}, rollout: { 22: "opt-in", 30: "sweep" } },
      ),
    ).toBe(false);
    expect(
      hasNewerLook(
        { ...base, layout_version: 29 },
        { current: 30, scoped: {}, rollout: { 22: "opt-in", 30: "opt-in" } },
      ),
    ).toBe(true);
  });

  it("never flags a null stamp — a frame-geometry change marked it for a platform re-bake", async () => {
    const { hasNewerLook } = await import("@/lib/cards/layout-version");
    // 2026-09-25: one override save badged 176 of the dev DB's 189 cards.
    expect(hasNewerLook({ ...base, layout_version: null })).toBe(false);
  });
});

describe("latestOptInVersion — what owner notifications are keyed on", () => {
  it("is the newest opt-in version at or below current, or null", async () => {
    const { latestOptInVersion } = await import("@/lib/cards/layout-version");
    expect(latestOptInVersion()).toBe(22);
    expect(latestOptInVersion({ 22: "opt-in", 30: "opt-in" }, 29)).toBe(22);
    expect(latestOptInVersion({ 22: "opt-in", 30: "opt-in" }, 30)).toBe(30);
    expect(latestOptInVersion({ 20: "sweep" }, 25)).toBeNull();
  });
});

describe("latestSweepVersion — the automatic re-bake's cheap pending count", () => {
  it("is the newest sweep version at or below current (unlisted versions count as sweep)", async () => {
    const { latestSweepVersion, CARD_LAYOUT_VERSION } = await import("@/lib/cards/layout-version");
    // Today's newest bump (v32) is a sweep.
    expect(latestSweepVersion()).toBe(CARD_LAYOUT_VERSION);
    // An opt-in bump on top: cards stamped at the last sweep owe nothing.
    expect(latestSweepVersion({ 32: "sweep", 33: "opt-in" }, 33)).toBe(32);
    expect(latestSweepVersion({ 22: "opt-in" }, 22)).toBe(21);
    expect(latestSweepVersion({ 1: "opt-in" }, 1)).toBe(0);
  });

  it("a card stamped at or above it never has a pending sweep bump", async () => {
    const { latestSweepVersion, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const rollout = { 22: "opt-in", 33: "opt-in", 34: "opt-in" } as const;
    const sweep = latestSweepVersion(rollout, 34);
    expect(sweep).toBe(32);
    for (let stamp = 1; stamp <= 34; stamp += 1) {
      const owed = hasPendingCorrection(
        { ...UNTOUCHED_SINCE_V22, layout_version: stamp, frame_style: { template: "m15" } },
        { rollout, current: 34 },
      );
      if (stamp >= sweep) expect(owed, `v${stamp}`).toBe(false);
    }
  });
});

describe("hasPendingCorrection — when the platform still owes a card a re-bake", () => {
  it("is true for a null stamp or a pending SWEEP bump, false for opt-in-only", async () => {
    const { hasPendingCorrection, CARD_LAYOUT_VERSION } = await import("@/lib/cards/layout-version");
    const card = UNTOUCHED_SINCE_V22;
    expect(hasPendingCorrection({ ...card, layout_version: null })).toBe(true);
    // v22 common → v23 set-mark sweep pending.
    expect(hasPendingCorrection({ ...card, layout_version: 22, rarity: "common" })).toBe(true);
    // v22 uncommon → v23 didn't change it → nothing owed (up to v30).
    expect(hasPendingCorrection({ ...card, layout_version: 22 }, AT_V30)).toBe(false);
    // v21 uncommon → only the v22 opt-in is pending: the owner's call, not a correction.
    expect(hasPendingCorrection({ ...card, layout_version: 21 }, AT_V30)).toBe(false);
    expect(hasPendingCorrection({ ...card, layout_version: CARD_LAYOUT_VERSION })).toBe(false);
    // v31's corner cut is owed by every older bake.
    expect(hasPendingCorrection({ ...card, layout_version: 22 })).toBe(true);
    expect(hasPendingCorrection({ ...card, layout_version: 21 })).toBe(true);
    // Very old bakes owe the v20/v21 watermark sweeps.
    expect(hasPendingCorrection({ ...card, layout_version: 19 })).toBe(true);
    // v20 bakes may be clean — v21's sweep is still owed.
    expect(hasPendingCorrection({ ...card, layout_version: 20 })).toBe(true);
  });
});

describe("downloadDiffersFromGallery — the download modal's note, per viewer", () => {
  it("paid: whenever the stored look is older; free: only while a correction is pending", async () => {
    const { downloadDiffersFromGallery, CARD_LAYOUT_VERSION } = await import("@/lib/cards/layout-version");
    const card = { ...UNTOUCHED_SINCE_V22, rendered_image_url: "https://x/y.png" };
    // Opt-in pending (v21 uncommon, at v30): paid renders live → differs; free serves the bake → same.
    expect(downloadDiffersFromGallery({ ...card, layout_version: 21 }, true, AT_V30)).toBe(true);
    expect(downloadDiffersFromGallery({ ...card, layout_version: 21 }, false, AT_V30)).toBe(false);
    // At v31 the corner sweep is pending too: a free download renders live as well.
    expect(downloadDiffersFromGallery({ ...card, layout_version: 21 }, false)).toBe(true);
    // Marked by a layout change: both render live.
    expect(downloadDiffersFromGallery({ ...card, layout_version: null }, false)).toBe(true);
    expect(downloadDiffersFromGallery({ ...card, layout_version: CARD_LAYOUT_VERSION }, true)).toBe(false);
    expect(downloadDiffersFromGallery({ ...card, rendered_image_url: null, layout_version: null }, false)).toBe(false);
  });
});

describe("storedLookIsOlder — the download modal's clean-download note", () => {
  it("is true whenever a stored image predates the current renderer", async () => {
    const { storedLookIsOlder, CARD_LAYOUT_VERSION } = await import("@/lib/cards/layout-version");
    const card = { ...UNTOUCHED_SINCE_V22, rendered_image_url: "https://x/y.png" };
    expect(storedLookIsOlder({ ...card, layout_version: 21 })).toBe(true);
    expect(storedLookIsOlder({ ...card, layout_version: null })).toBe(true);
    expect(storedLookIsOlder({ ...card, layout_version: CARD_LAYOUT_VERSION })).toBe(false);
    expect(storedLookIsOlder({ ...card, layout_version: 21, rendered_image_url: null })).toBe(false);
    // v23 is card-scoped: an uncommon's v22 bake is what the v30 renderer
    // draws; a common's is not.
    expect(storedLookIsOlder({ ...card, layout_version: 22 }, AT_V30)).toBe(false);
    expect(storedLookIsOlder({ ...card, rarity: "common", layout_version: 22 }, AT_V30)).toBe(true);
    // v31 is unscoped: every older bake is older.
    expect(storedLookIsOlder({ ...card, layout_version: 22 })).toBe(true);
    expect(storedLookIsOlder({ ...card, layout_version: 30 })).toBe(true);
  });
});

describe("card-scoped bumps (VERSION_SCOPES)", () => {
  it("v23 only touches commons on the default mark; everything else is stamped current", async () => {
    const { isRenderStale, VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const scopes = { 23: VERSION_SCOPES[23] };
    const common = { rarity: "common", set_icon_url: null, set_icon_code: null };
    expect(isRenderStale(22, "m15", {}, 23, common, scopes)).toBe(true);
    expect(isRenderStale(22, "m15", {}, 23, { ...common, rarity: "uncommon" }, scopes)).toBe(false);
    expect(isRenderStale(22, "m15", {}, 23, { ...common, set_icon_code: "dom" }, scopes)).toBe(false);
    expect(isRenderStale(22, "m15", {}, 23, { ...common, set_icon_url: "https://x/icon.png" }, scopes)).toBe(false);
    // No card, or a row without rarity → conservative.
    expect(isRenderStale(22, "m15", {}, 23, undefined, scopes)).toBe(true);
    expect(isRenderStale(22, "m15", {}, 23, { set_icon_url: null, set_icon_code: null }, scopes)).toBe(true);
    // An older bake still crosses an unscoped version on the way up.
    expect(isRenderStale(21, "m15", {}, 23, { ...common, rarity: "rare" }, scopes)).toBe(true);
  });
});

describe("rollout policy + sweep classification", () => {
  it("v22 is owner opt-in; unlisted versions default to sweep", async () => {
    const { rolloutPolicy } = await import("@/lib/cards/layout-version");
    expect(rolloutPolicy(22)).toBe("opt-in");
    expect(rolloutPolicy(23)).toBe("sweep");
    expect(rolloutPolicy(7)).toBe("sweep");
  });

  it("classifies what a sweep may do to a card", async () => {
    const { classifyForSweep } = await import("@/lib/cards/layout-version");
    const rollout = { 22: "opt-in" as const, 23: "sweep" as const };
    const scopes = { 23: (c: { rarity?: string | null; set_icon_url?: string | null; set_icon_code?: string | null }) => !c.set_icon_url && !c.set_icon_code && c.rarity === "common" };
    const opts = { rollout, scopes, scoped: {}, current: 23 };
    const png = "https://x/y.png";
    const row = (over: Record<string, unknown>) => ({ layout_version: 22, rendered_image_url: png, frame_style: { template: "saga" }, rarity: "uncommon", set_icon_url: null, set_icon_code: null, ...over });

    // v22 → v23: an uncommon's bake didn't change → stamp, no render.
    expect(classifyForSweep(row({}), undefined, opts)).toBe("stamp");
    // A common on the default mark changed → re-bake.
    expect(classifyForSweep(row({ rarity: "common" }), undefined, opts)).toBe("rebake");
    expect(classifyForSweep(row({ rarity: "common" }), 23, opts)).toBe("rebake");
    // Still on v21: only the opt-in v22 is pending for an uncommon → leave it.
    expect(classifyForSweep(row({ layout_version: 21 }), undefined, opts)).toBe("opt-in");
    expect(classifyForSweep(row({ layout_version: 21 }), 23, opts)).toBe("opt-in");
    // A common on v21 has v22 (opt-in) AND v23 (sweep) pending → the v23
    // sweep re-bakes it (v22 rides along — unavoidable, documented).
    expect(classifyForSweep(row({ layout_version: 21, rarity: "common" }), 23, opts)).toBe("rebake");
    // Never baked → rebake; already current → current.
    expect(classifyForSweep(row({ rendered_image_url: null }), 23, opts)).toBe("rebake");
    expect(classifyForSweep(row({ layout_version: 23 }), 23, opts)).toBe("current");
  });
});

describe("v25 / v26 — the frame-review follow-ups (2026-09-25)", () => {
  const png = "https://x/y.png";
  const row = (template: string | undefined, over: Record<string, unknown> = {}) => ({
    layout_version: 24,
    rendered_image_url: png,
    frame_style: template === undefined ? {} : { template, finish: "regular" },
    rarity: "uncommon",
    set_icon_url: null,
    set_icon_code: null,
    ...over,
  });

  it("v25 re-bakes only the follow-up templates; v26 only etched cards, on any template", async () => {
    const classifyForSweep = await sweepAt(28);
    for (const t of [
      "agclassic", "alphaland", "retro", "retroland", "modern", "modernland", "extendedart",
      "battle", "split", "tarkirdragon",
    ]) {
      expect(classifyForSweep(row(t)), t).toBe("rebake");
    }
    // (tarkirghostfire moved to v27, and v27 also lowers the m15pw pips —
    // see the v27 / v28 block; targeted, v25 leaves m15pw alone.)
    for (const t of ["m15", "m15land", "saga", "lotr", "avatar", "tarkirdraconic"]) {
      expect(classifyForSweep(row(t)), t).toBe("stamp");
    }
    expect(classifyForSweep(row("m15pw"), 25)).toBe("opt-in");
    // Etched: any template, and only etched.
    expect(classifyForSweep(row(undefined, { frame_style: { template: "m15", finish: "etched" } }))).toBe("rebake");
    expect(classifyForSweep(row(undefined, { frame_style: { template: "saga", finish: "etched" } }))).toBe("rebake");
    // A foil card isn't owed anything by v25/v26 (its own sweep is v28).
    expect(classifyForSweep(row(undefined, { frame_style: { template: "m15", finish: "foil" } }), 26)).toBe("opt-in");
    // Targeted: v25 leaves an etched m15 card alone, v26 takes it.
    const etchedM15 = row(undefined, { frame_style: { template: "m15", finish: "etched" } });
    expect(classifyForSweep(etchedM15, 25)).toBe("opt-in");
    expect(classifyForSweep(etchedM15, 26)).toBe("rebake");
  });

  it("a card with NO template is judged as the default (m15) frame it renders on", async () => {
    const { isRenderStale } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(28);
    // 272 production cards carry frame_style = {} — v25 doesn't touch m15.
    expect(classifyForSweep(row(undefined))).toBe("stamp");
    expect(classifyForSweep(row(undefined, { frame_style: { template: "regular" } }))).toBe("stamp");
    // …but v24 (the M15 swap) does.
    expect(classifyForSweep(row(undefined, { layout_version: 23 }))).toBe("rebake");
    expect(isRenderStale(20, null, { 20: ["m15"], 21: ["battle"] }, 21, { frame_style: {} })).toBe(false);
    expect(isRenderStale(20, null, { 20: ["m15"], 21: ["m15"] }, 21, { frame_style: {} })).toBe(true);
    // Retired template strings draw m15 too (the v24 gap this closes).
    expect(isRenderStale(20, "regular", { 21: ["m15"] }, 21, { frame_style: { template: "regular" } })).toBe(true);
  });

  it("a row without frame_style can't be judged by the etched scope → conservative", async () => {
    const { isRenderStale, VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const scopes = { 26: VERSION_SCOPES[26] };
    expect(isRenderStale(25, "m15", {}, 26, { rarity: "rare" }, scopes)).toBe(true);
    expect(isRenderStale(25, "m15", {}, 26, { rarity: "rare", frame_style: {} }, scopes)).toBe(false);
    expect(isRenderStale(25, "m15", {}, 26, { rarity: "rare", frame_style: null }, scopes)).toBe(false);
    expect(isRenderStale(25, "m15", {}, 26, { frame_style: { finish: "etched" } }, scopes)).toBe(true);
  });

  it("both are sweeps: never an owner badge", async () => {
    const { rolloutPolicy, hasNewerLook, latestOptInVersion } = await import("@/lib/cards/layout-version");
    expect(rolloutPolicy(25)).toBe("sweep");
    expect(rolloutPolicy(26)).toBe("sweep");
    expect(latestOptInVersion()).toBe(22);
    expect(hasNewerLook({ ...row("modern"), visibility: "public" })).toBe(false);
  });
});

describe("v27 / v28 — the owner's follow-up decisions (2026-09-25)", () => {
  const png = "https://x/y.png";
  const row = (frameStyle: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
    layout_version: 26,
    rendered_image_url: png,
    frame_style: frameStyle,
    rarity: "uncommon",
    set_icon_url: null,
    set_icon_code: null,
    ...over,
  });

  it("v27 re-bakes only Alpha, Dragon Wing, Ghostfire and planeswalkers; v28 only foil cards, on any template", async () => {
    const classifyForSweep = await sweepAt(28);
    for (const t of ["agclassic", "alphaland", "tarkirdragon", "tarkirghostfire", "m15pw"]) {
      expect(classifyForSweep(row({ template: t, finish: "regular" })), t).toBe("rebake");
    }
    for (const t of ["m15", "modern", "retro", "saga", "tarkirdraconic", "bloomanime"]) {
      expect(classifyForSweep(row({ template: t, finish: "regular" })), t).toBe("stamp");
    }
    expect(classifyForSweep(row({ template: "m15", finish: "foil" }))).toBe("rebake");
    expect(classifyForSweep(row({ template: "m15pw", finish: "foil" }))).toBe("rebake");
    expect(classifyForSweep(row({ template: "m15", finish: "etched" }))).toBe("stamp");
    // Round 4 lowered the planeswalker pips on every finish (v27, not v28).
    expect(classifyForSweep(row({ template: "m15pw", finish: "etched" }))).toBe("rebake");
    expect(classifyForSweep(row({ template: "m15pw", finish: "regular" }), 27)).toBe("rebake");
    // Targeted: v27 leaves a foil m15 card alone, v28 takes it.
    expect(classifyForSweep(row({ template: "m15", finish: "foil" }), 27)).toBe("opt-in");
    expect(classifyForSweep(row({ template: "m15", finish: "foil" }), 28)).toBe("rebake");
  });

  it("a row without frame_style can't be judged by the foil scope → conservative", async () => {
    const { isRenderStale, VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const scopes = { 28: VERSION_SCOPES[28] };
    expect(isRenderStale(27, "m15", {}, 28, { rarity: "rare" }, scopes)).toBe(true);
    expect(isRenderStale(27, "m15", {}, 28, { frame_style: { finish: "regular" } }, scopes)).toBe(false);
    expect(isRenderStale(27, "m15", {}, 28, { frame_style: { finish: "foil" } }, scopes)).toBe(true);
  });

  it("both are sweeps: never an owner badge", async () => {
    const { rolloutPolicy, hasNewerLook, latestOptInVersion } = await import("@/lib/cards/layout-version");
    expect(rolloutPolicy(27)).toBe("sweep");
    expect(rolloutPolicy(28)).toBe("sweep");
    expect(latestOptInVersion()).toBe(22);
    expect(hasNewerLook({ ...row({ template: "agclassic", finish: "foil" }), visibility: "public" })).toBe(false);
  });
});

/** Templates added after v29 (frames plan 4.32 / 4.39): no card was ever
 *  baked on them before v30, so v29's frozen lists never name them. */
const POST_V29_TEMPLATES: readonly string[] = [
  "m15borderless", "m15borderlessartifact", "m15fullartland",
  // TODO 4.49 (b)'s text-box tokens.
  "m15tokentext", "m15tokenartifacttext",
  // TODO 4.34's borderless land.
  "m15borderlessland",
  // TODO 4.52's emblem.
  "emblem",
  // TODO 4.48 / 4.50's full-art tokens.
  "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
  // TODO 4.33's borderless planeswalkers.
  "m15borderlesspw", "m15borderlesspwtall",
  // TODO 5.1a's transform bodies and 5.1b's modal bodies.
  ...["m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback"],
  ...["m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback"],
  // TODO 4.5c's Vehicle frame and 4.25's Universes Beyond frames.
  "m15vehicle",
  // TODO 4.7's Nyx dress.
  "m15nyx",
  // The station frame (TODO 4.27a).
  "m15station", "m15stationland",
  "m15ub", "m15ubartifact", "m15ubland",
  // …and the Universes Beyond Vehicle (TODO 4.25 follow-up): new, no bump.
  "m15ubvehicle",
  // Extended art's land dress (TODO 4.7, owner Round 63; with v58).
  "extendedartland",
  // The Spacecraft's extended-art and borderless dresses (TODO 4.27a step 2).
  "extendedartstation", "m15borderlessstation",
  // TODO 4.40 / 4.41's older full-art basics.
  "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb",
  // TODO 4.25 / 4.39's Universes Beyond full-art basic.
  "m15fullartlandub",
  // TODO 5.7's borderless double-faced bodies.
  "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
  // TODO 4.51's Nyx dress of the full-art tokens.
  "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
  // TODO 5.5 (b)'s double-faced saga front and back.
  "sagadfcfront", "sagadfcback",
  // TODO 4.55's tall-box arch tokens.
  "m15tokentall", "m15tokenartifacttall",
  // TODO 4.27's Prepare frame.
  "prepare",
  // TODO 4.5d's saga creature.
  "sagacreature",
  // …and its double-faced back (TODO 4.5d, part B).
  "sagacreaturedfcback",
  // TODO 5.8's Ixalan parchment land back.
  "ixalanlandback",
  // TODO 4.5d's textured saga.
  "saganyx",
  // …and its extended-art dress (TODO 4.27b).
  "extendedartprepare",
  // TODO 4.11 wave 1's 2015 Expeditions.
  "expeditionlandbfz",
  // TODO 4.11 wave 2's New Capenna Art Deco.
  "sncartdeco",
  // TODO 4.11 wave 2's D&D Sourcebook.
  "dndsourcebook",
  // TODO 4.11 wave 2's MKM dossier.
  "dossier",
  // TODO 4.11 wave 2's Enchanting Tales.
  "enchantingtales",
  // TODO 4.11 wave 2's Dominaria United Stained Glass.
  "stainedglass",
  // TODO 4.11 wave 2's Strixhaven Mystical Archive.
  "mysticalarchive",
  // TODO 4.11 wave 2's Doctor Who TARDIS.
  "tardis",
  // TODO 4.61's Ravnica City.
  "ravnicacity",
  // TODO 4.11 wave 2's OTJ Breaking News.
  "breakingnews",
  // TODO 4.25's Universes Beyond extended-art frames.
  "extendedartub", "extendedartubland", "extendedartubvehicle",
  // TODO 4.5f's extended-art Vehicle.
  "extendedartvehicle",
  // TODO 4.72's extended-art Nyx and snow dresses.
  "extendedartnyx", "extendedartsnow",
  // TODO 5.9's Innistrad: Double Feature pair.
  "doublefeature",
  "doublefeatureland",
  // TODO 4.67's Modern Horizons 2 sketch pair.
  "mh2sketch",
  "mh2sketchartifact",
  // …and its sketch aftermath and saga (TODO 4.67 follow-ups).
  "mh2sketchaftermath",
  "mh2sketchsaga",
  // …and its sketch walker (a 4.67 follow-up).
  "mh2sketchpw",
  // TODO 4.7's tall walker (the bordered walker's tall box).
  "m15pwtall",
  // TODO 4.5b b2's extended-art walker.
  "extendedartpw",
  // TODO 4.37's borderless light box.
  "m15borderlesslight",
  // TODO 4.37's borderless textless frame.
  "m15borderlesstextless",
  // TODO 4.27's Omen frame.
  "omen",
  // TODO 4.36's source-material frame.
  "sourcematerial",
  // …and its part B, the Tarkir: Dragonstorm clan showcase.
  "tdmclan",
  // TODO 4.27's Room frame.
  "room",
  // …and its borderless dress (Room PR 2b).
  "m15borderlessroom",
  // TODO 4.86's dungeon.
  "dungeon",
  // TODO 4.5e's leveler frame.
  "m15leveler",
  // TODO 4.5e's Class and Case frames (and PR 3's textured looks).
  "class",
  "case",
  "classnyx",
  "casenyx",
  // TODO 4.7's mutate frame.
  "m15mutate",
  // TODO 4.15's futureshifted pair.
  "future",
  "futureland",
  // TODO 4.7's Prototype frame.
  "prototype",
  // TODO 4.10e's reprint look of the 1997 frame.
  "retroreprint", "retrolandreprint",
  // TODO 4.7's fuse dress of the split frame.
  "fuse",
  // TODO 4.15c's futureshifted textless body.
  "futuretextless",
  // TODO 4.15d's 2024 redrawing of the futureshifted pair.
  "futurereprint", "futurelandreprint",
  // TODO 5.13b's transform planeswalker bodies.
  "m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback",
  // TODO 5.13c's modal walker bodies.
  "m15pwmdfcfront", "m15pwmdfcback",
  // TODO 4.5b b3's ghostfire walker, both heights.
  "tarkirghostfirepw", "tarkirghostfirepwtall",
];
/** The planeswalker double-faced bodies — 5.13b's transform ones and 5.13c's
 *  modal ones: BORN on the walker's rows, cost and shadows — new templates,
 *  no stored card, no bump. */
const WALKER_DFC_BODIES: readonly string[] = ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", "m15pwmdfcfront", "m15pwmdfcback"];

/** The modal bodies added after v53 (TODO 5.7's borderless pair, 5.13c's
 *  modal walker bodies): the v49 and v53 frozen lists never name them. */
const POST_V53_FLIPSIDE: readonly string[] = ["m15borderlessmdfcfront", "m15borderlessmdfcback", "m15pwmdfcfront", "m15pwmdfcback"];

/** Templates added after v36 (TODO 5.1a's transform bodies, 5.1b's modal
 *  bodies): no card was ever baked on them before v37, so v36's frozen
 *  lists never name them. */
const POST_V36_TEMPLATES: readonly string[] = [
  "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback",
  "m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback",
  // TODO 4.5c's Vehicle frame and 4.25's Universes Beyond frames.
  "m15vehicle",
  // TODO 4.7's Nyx dress.
  "m15nyx",
  // The station frame (TODO 4.27a).
  "m15station", "m15stationland",
  "m15ub", "m15ubartifact", "m15ubland",
  // …and the Universes Beyond Vehicle (TODO 4.25 follow-up): new, no bump.
  "m15ubvehicle",
  // Extended art's land dress (TODO 4.7, owner Round 63; with v58).
  "extendedartland",
  // The Spacecraft's extended-art and borderless dresses (TODO 4.27a step 2).
  "extendedartstation", "m15borderlessstation",
  // TODO 4.40 / 4.41's older full-art basics.
  "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb",
  // TODO 4.25 / 4.39's Universes Beyond full-art basic.
  "m15fullartlandub",
  // TODO 5.7's borderless double-faced bodies.
  "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
  // TODO 4.51's Nyx dress of the full-art tokens.
  "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
  // TODO 5.5 (b)'s double-faced saga front and back.
  "sagadfcfront", "sagadfcback",
  // TODO 4.55's tall-box arch tokens.
  "m15tokentall", "m15tokenartifacttall",
  // TODO 4.27's Prepare frame.
  "prepare",
  // TODO 4.5d's saga creature.
  "sagacreature",
  // …and its double-faced back (TODO 4.5d, part B).
  "sagacreaturedfcback",
  // TODO 5.8's Ixalan parchment land back.
  "ixalanlandback",
  // TODO 4.5d's textured saga.
  "saganyx",
  // …and its extended-art dress (TODO 4.27b).
  "extendedartprepare",
  // TODO 4.11 wave 1's 2015 Expeditions.
  "expeditionlandbfz",
  // TODO 4.11 wave 2's New Capenna Art Deco.
  "sncartdeco",
  // TODO 4.11 wave 2's D&D Sourcebook.
  "dndsourcebook",
  // TODO 4.11 wave 2's MKM dossier.
  "dossier",
  // TODO 4.11 wave 2's Enchanting Tales.
  "enchantingtales",
  // TODO 4.11 wave 2's Dominaria United Stained Glass.
  "stainedglass",
  // TODO 4.11 wave 2's Strixhaven Mystical Archive.
  "mysticalarchive",
  // TODO 4.11 wave 2's Doctor Who TARDIS.
  "tardis",
  // TODO 4.61's Ravnica City.
  "ravnicacity",
  // TODO 4.11 wave 2's OTJ Breaking News.
  "breakingnews",
  // TODO 4.25's Universes Beyond extended-art frames.
  "extendedartub", "extendedartubland", "extendedartubvehicle",
  // TODO 4.5f's extended-art Vehicle.
  "extendedartvehicle",
  // TODO 4.72's extended-art Nyx and snow dresses.
  "extendedartnyx", "extendedartsnow",
  // TODO 5.9's Innistrad: Double Feature pair.
  "doublefeature",
  "doublefeatureland",
  // TODO 4.67's Modern Horizons 2 sketch pair.
  "mh2sketch",
  "mh2sketchartifact",
  // …and its sketch aftermath and saga (TODO 4.67 follow-ups).
  "mh2sketchaftermath",
  "mh2sketchsaga",
  // …and its sketch walker (a 4.67 follow-up).
  "mh2sketchpw",
  // TODO 4.7's tall walker (the bordered walker's tall box).
  "m15pwtall",
  // TODO 4.5b b2's extended-art walker.
  "extendedartpw",
  // TODO 4.37's borderless light box.
  "m15borderlesslight",
  // TODO 4.37's borderless textless frame.
  "m15borderlesstextless",
  // TODO 4.27's Omen frame.
  "omen",
  // TODO 4.36's source-material frame.
  "sourcematerial",
  // …and its part B, the Tarkir: Dragonstorm clan showcase.
  "tdmclan",
  // TODO 4.27's Room frame.
  "room",
  // …and its borderless dress (Room PR 2b).
  "m15borderlessroom",
  // TODO 4.86's dungeon.
  "dungeon",
  // TODO 4.5e's leveler frame.
  "m15leveler",
  // TODO 4.5e's Class and Case frames (and PR 3's textured looks).
  "class",
  "case",
  "classnyx",
  "casenyx",
  // TODO 4.7's mutate frame.
  "m15mutate",
  // TODO 4.7's Prototype frame.
  "prototype",
  // TODO 4.7's fuse dress of the split frame.
  "fuse",
  // TODO 4.15c's futureshifted textless body.
  "futuretextless",
  // TODO 4.15d's 2024 redrawing of the futureshifted pair.
  "futurereprint", "futurelandreprint",
  // TODO 5.13b's transform planeswalker bodies.
  "m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback",
  // TODO 5.13c's modal walker bodies.
  "m15pwmdfcfront", "m15pwmdfcback",
  // TODO 4.5b b3's ghostfire walker, both heights.
  "tarkirghostfirepw", "tarkirghostfirepwtall",
];

describe("v29 — the round-5 leftovers, one sweep (2026-09-25)", () => {
  const png = "https://x/y.png";
  /** A v28 bake. Its columns default to a card v29 left alone
   *  (UNTOUCHED_SINCE_V22: a single-word lotr sorcery). */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 28,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const creature = (power: string, toughness: string) => ({ card_type: "creature", power, toughness });

  it("is a sweep keyed on one card predicate, with no template list to AND it with", async () => {
    const { CARD_LAYOUT_VERSION, VERSION_SCOPES, rolloutPolicy, latestOptInVersion, isRenderStale } = await import(
      "@/lib/cards/layout-version"
    );
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(29);
    expect(rolloutPolicy(29)).toBe("sweep");
    expect(latestOptInVersion()).toBe(22);
    expect(typeof VERSION_SCOPES[29]).toBe("function");
    // The default maps: a flip card (a template no bump before v29 listed)
    // is stale exactly when the predicate says so — no template list gates it.
    expect(isRenderStale(28, "flip", undefined, 29, at("flip", { title: "Two Words" }))).toBe(true);
    expect(isRenderStale(28, "flip", undefined, 29, at("flip"))).toBe(false);
  });

  // Templates that gained a display footer AFTER v29 (flip and aftermath:
  // the artist credit, layout v38 / TODO 4.21a; battle and split: the same
  // credit turned down their left border, layout v43 / TODO 4.21b): v29's
  // frozen list never held them, so its word-spacing track judges them as
  // "other" templates. (The Lord of the Rings scroll took M15's footer with
  // its Card Conjurer re-source, layout v62 / TODO 4.11, the ring with
  // its own, layout v65, and the MUL Tarkir dragon wings with theirs, v67,
  // and the Tarkir draconic with its own, v68 / TODO 4.11 — and the
  // ghostfire, which had no footer at all, with the same bump; the Avatar
  // elemental and Bloomburrow woodland took M15's with v69.)
  const FOOTER_SINCE_V29 = [
    "flip", "aftermath", "battle", "split", "lotrscroll", "lotr", "tarkirdragon", "tarkirdraconic", "tarkirghostfire",
    "avatar", "bloomburrow",
    // …and the Bloomburrow anime with its own, v70.
    "bloomanime",
  ];
  // The 1997 pair's footer was a display-face "ART: …" line at v29 and is in
  // v29's frozen list; since TODO 4.10a (layout v46) it is the prints'
  // `Illus.` line in MPlantin.
  // (The 1993 pair's likewise since TODO 4.10c, layout v48.)
  const BODY_FOOTER_SINCE_V46 = ["retro", "retroland", "agclassic", "alphaland"];

  it("word spacing: every card on the 24 display-footer templates (25 with the retired Alpha token)", async () => {
    const classifyForSweep = await sweepAt(29);
    const displayFooter = FRAME_TEMPLATE_VALUES.filter(
      (t) =>
        (getFrameProfile(t).footer?.font === "display" || BODY_FOOTER_SINCE_V46.includes(t)) &&
        !POST_V29_TEMPLATES.includes(t) &&
        !FOOTER_SINCE_V29.includes(t),
    );
    // The frozen v29 list is these 24 (their footer prints "ART: …") and
    // the since-retired alphatoken (TODO 4.54), inert there.
    expect(displayFooter).toHaveLength(24);
    for (const t of displayFooter) {
      // Even a one-word name and type line: the footer's T + colon kerns.
      expect(classifyForSweep(at(t)), t).toBe("rebake");
    }
    // A plain M15 creature, and a card with no template (it draws m15).
    expect(classifyForSweep(at("m15", { title: "Grizzly Bears", subtypes: ["Bear"], ...creature("2", "2") }))).toBe(
      "rebake",
    );
    expect(classifyForSweep(at("m15", { frame_style: {} }))).toBe("rebake");
    // modernland (hideCost: the pw-rows track leaves it byte-identical) is a
    // display-footer template, so word spacing still re-bakes it.
    expect(classifyForSweep(at("modernland", { title: "Island", card_type: "land", supertype: "Basic" }))).toBe(
      "rebake",
    );
  });

  it("word spacing on the other 12 templates: only a name or type line with a space in it", async () => {
    const classifyForSweep = await sweepAt(29);
    const others = FRAME_TEMPLATE_VALUES.filter(
      (t) =>
        (getFrameProfile(t).footer?.font !== "display" || FOOTER_SINCE_V29.includes(t)) &&
        !BODY_FOOTER_SINCE_V46.includes(t) &&
        !POST_V29_TEMPLATES.includes(t),
    );
    expect([...others].sort()).toEqual(
      ["aftermath", "avatar", "battle", "bloomanime", "bloomburrow", "flip", "lotr", "lotrscroll", "split",
        "tarkirdraconic", "tarkirdragon", "tarkirghostfire"].sort(),
    );
    for (const t of others.filter((x) => x !== "aftermath")) {
      expect(classifyForSweep(at(t)), t).toBe("stamp");
      expect(classifyForSweep(at(t, { title: "Red Worm" })), t).toBe("rebake");
    }
    // The type line as the bake builds it: supertype, type, " — " subtypes.
    expect(classifyForSweep(at("lotr", { supertype: "Legendary" }))).toBe("rebake");
    expect(classifyForSweep(at("lotr", { card_type: "creature", subtypes: ["Wurm"] }))).toBe("rebake");
    // An empty name prints the two-word placeholder "Untitled Card".
    expect(classifyForSweep(at("lotr", { title: "  " }))).toBe("rebake");
    // Production's two one-word Dragon Wing cards (Bar, Worm) bake byte-identical.
    expect(classifyForSweep(at("tarkirdragon", { title: "Worm", ...creature("1", "1") }))).toBe("stamp");
    // A flip / split BACK face's name and type line are display lines too…
    const back = { title: "Side", card_type: "sorcery" };
    for (const t of ["flip", "split"]) {
      expect(classifyForSweep(at(t, { back_face: back })), t).toBe("stamp");
      expect(classifyForSweep(at(t, { back_face: { ...back, title: "Other Side" } })), t).toBe("rebake");
      expect(classifyForSweep(at(t, { back_face: { ...back, supertype: "Legendary" } })), t).toBe("rebake");
    }
    // …but a template without a second face never draws one.
    expect(classifyForSweep(at("lotr", { back_face: { ...back, title: "Other Side" } }))).toBe("stamp");
  });

  it("planeswalker rows + names, Alpha ink: inside the display-footer templates, every card", async () => {
    const classifyForSweep = await sweepAt(29);
    const walker = { card_type: "planeswalker", loyalty: "4", title: "Kikyo Zoldyck" };
    expect(classifyForSweep(at("m15pw", walker))).toBe("rebake");
    expect(classifyForSweep(at("m15pw", { ...walker, frame_style: { template: "m15pw", finish: "etched" } }))).toBe(
      "rebake",
    );
    expect(classifyForSweep(at("modern", { title: "Miner the Miner, Damned Delver" }))).toBe("rebake");
    // agclassic: the Alpha track's own scope is the black frame (key b) and
    // colourless ARTIFACTS; word spacing takes every other agclassic card.
    const agclassic = (over: Record<string, unknown>) => at("agclassic", over);
    expect(classifyForSweep(agclassic({ color_identity: ["black"], title: "Sengir Vampire" }))).toBe("rebake");
    expect(classifyForSweep(agclassic({ color_identity: [], card_type: "artifact", title: "Jester's Mask" }))).toBe(
      "rebake",
    );
    // A white creature and a colourless creature (Dawn Treader): not the
    // Alpha track's, still word spacing's.
    expect(classifyForSweep(agclassic({ color_identity: ["white"], ...creature("2", "2") }))).toBe("rebake");
    expect(classifyForSweep(agclassic({ color_identity: [], title: "Dawn Treader", ...creature("3", "3") }))).toBe(
      "rebake",
    );
  });

  it("stat values: statLayoutChanged on any template (a Draconic P/T, a value that no longer fits)", async () => {
    const classifyForSweep = await sweepAt(29);
    // Draconic's new plate: any card that prints a P/T.
    expect(classifyForSweep(at("tarkirdraconic", creature("3", "3")))).toBe("rebake");
    expect(classifyForSweep(at("tarkirdraconic"))).toBe("stamp");
    // Dragon Wing: 20/20 reaches the plate's outline and shrinks; 1/1 fits.
    expect(classifyForSweep(at("tarkirdragon", creature("20", "20")))).toBe("rebake");
    expect(classifyForSweep(at("tarkirdragon", creature("1", "1")))).toBe("stamp");
    // A battle's defense, and a flip card's back-face P/T (drawn upside down).
    expect(classifyForSweep(at("battle", { card_type: "battle", defense: "1000" }))).toBe("rebake");
    expect(classifyForSweep(at("battle", { card_type: "battle", defense: "5" }))).toBe("stamp");
    const back = { title: "Side", card_type: "creature" };
    expect(classifyForSweep(at("flip", { back_face: { ...back, power: "100", toughness: "100" } }))).toBe("rebake");
    expect(classifyForSweep(at("flip", { back_face: { ...back, power: "2", toughness: "2" } }))).toBe("stamp");
  });

  it("foil through rules backdrops: foil cards on the six backdrop templates", async () => {
    const classifyForSweep = await sweepAt(29);
    const foil = (t: string) => at(t, { frame_style: { template: t, finish: "foil" } });
    // bloomanime is the one backdrop template outside the display-footer list.
    expect(classifyForSweep(foil("bloomanime"))).toBe("rebake");
    expect(classifyForSweep(at("bloomanime"))).toBe("stamp");
    for (const t of ["m15pw", "m15token", "m15tokenartifact", "expeditionland"]) {
      expect(classifyForSweep(foil(t)), t).toBe("rebake");
    }
    // A foil card on a template with no backdrop change.
    expect(classifyForSweep(foil("avatar"))).toBe("stamp");
  });

  it("aftermath: every card on the template", async () => {
    const classifyForSweep = await sweepAt(29);
    expect(classifyForSweep(at("aftermath"))).toBe("rebake");
    expect(classifyForSweep(at("aftermath", { back_face: { title: "Ribbons", card_type: "sorcery" } }))).toBe("rebake");
    expect(classifyForSweep(at("aftermath", { frame_style: { template: "aftermath", finish: "foil" } }))).toBe(
      "rebake",
    );
  });

  it("a row missing a column the predicate needs is judged affected", async () => {
    const { isRenderStale, VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const scopes = { 29: VERSION_SCOPES[29] };
    const lotr = at("lotr");
    expect(isRenderStale(28, "lotr", {}, 29, lotr, scopes)).toBe(false);
    // No frame_style, no card at all, or a missing stat / type-line column.
    const noFrameStyle: Record<string, unknown> = { ...lotr };
    delete noFrameStyle.frame_style;
    expect(isRenderStale(28, "lotr", {}, 29, noFrameStyle, scopes)).toBe(true);
    expect(isRenderStale(28, "lotr", {}, 29, undefined, scopes)).toBe(true);
    for (const column of ["title", "supertype", "card_type", "subtypes", "power", "toughness", "loyalty", "defense", "back_face"]) {
      const partial: Record<string, unknown> = { ...lotr };
      delete partial[column];
      expect(isRenderStale(28, "lotr", {}, 29, partial, scopes), column).toBe(true);
    }
    // frame-verification-state passes only the combo's frame_style: stale
    // (conservative) on every template.
    expect(isRenderStale(28, "lotr", undefined, 29, { frame_style: { template: "lotr", finish: "regular" } })).toBe(true);
  });

  it("owners: never a badge — and a card that owes it keeps no pending opt-in badge either", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(29);
    expect(hasNewerLook({ ...at("m15pw"), visibility: "public" })).toBe(false);
    expect(hasPendingCorrection(at("m15pw"))).toBe(true);
    expect(hasPendingCorrection(at("lotr"), AT_V30)).toBe(false);
    // A v21 card v29 left alone keeps its v22 opt-in badge (until v31's
    // unscoped sweep); one v29 changed gets the sweep's re-bake (opt-in look
    // included) instead.
    expect(hasNewerLook({ ...at("lotr"), layout_version: 21, visibility: "public" }, AT_V30)).toBe(true);
    expect(hasNewerLook({ ...at("lotr", { title: "Red Worm" }), layout_version: 21, visibility: "public" })).toBe(false);
    // Targeting v29 alone: in scope → re-bake, out of scope → stamped.
    expect(classifyForSweep(at("saga"), 29)).toBe("rebake");
    expect(classifyForSweep(at("lotr"), 29)).toBe("stamp");
    // A v27 foil m15 card owes v28 and v29; a v28-only sweep still takes it.
    expect(classifyForSweep(at("m15", { layout_version: 27, frame_style: { template: "m15", finish: "foil" } }), 28)).toBe(
      "rebake",
    );
  });
});

describe("v30 — fullartland re-sourced from Card Conjurer (frames plan 4.39)", () => {
  const png = "https://x/y.png";
  /** A v29 bake (every production card is stamped 29). */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 29,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });

  it("is a template-scoped sweep: only fullartland is stale, and never an owner badge", async () => {
    const { rolloutPolicy, latestOptInVersion, hasNewerLook, hasPendingCorrection } = await import(
      "@/lib/cards/layout-version"
    );
    const classifyForSweep = await sweepAt(30);
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(30);
    expect(rolloutPolicy(30)).toBe("sweep");
    expect(latestOptInVersion()).toBe(22);
    expect(classifyForSweep(at("fullartland"))).toBe("rebake");
    expect(classifyForSweep(at("fullartland", { frame_style: { template: "fullartland", finish: "foil" } }))).toBe(
      "rebake",
    );
    expect(hasNewerLook({ ...at("fullartland"), visibility: "public" }, AT_V30)).toBe(false);
    expect(hasPendingCorrection(at("fullartland"), AT_V30)).toBe(true);
    // Every other template — including the full-art frames that share its
    // profile family and the default m15 a {} frame_style draws — keeps its
    // v29 bake: the sweep stamps it without a render.
    for (const t of FRAME_TEMPLATE_VALUES.filter((v) => v !== "fullartland")) {
      expect(isRenderStale(29, t, undefined, 30), t).toBe(false);
      expect(classifyForSweep(at(t)), t).toBe("stamp");
    }
    expect(classifyForSweep({ ...at("m15"), frame_style: {} })).toBe("stamp");
  });
});

describe("v31 — one corner radius (TODO 3.26)", () => {
  const png = "https://x/y.png";
  /** A bake at `version` of a card no scoped bump since v22 touched. */
  const at = (template: string, version: number, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: version,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });

  it("is an unscoped sweep: every v30 / v29 bake on every template is stale, a correction, never a badge", async () => {
    const {
      CARD_LAYOUT_VERSION,
      VERSION_SCOPES,
      classifyForSweep,
      hasNewerLook,
      hasPendingCorrection,
      latestOptInVersion,
      rolloutPolicy,
    } = await import("@/lib/cards/layout-version");
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(31);
    expect(rolloutPolicy(31)).toBe("sweep");
    expect(VERSION_SCOPES[31]).toBeUndefined();
    expect(latestOptInVersion()).toBe(22);
    for (const version of [30, 29]) {
      for (const t of [...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES]) {
        const row = at(t, version);
        expect(isRenderStale(version, t), `${t}@${version}`).toBe(true);
        expect(isRenderStale(version, t, undefined, 31, row), `${t}@${version}`).toBe(true);
        expect(hasPendingCorrection(row), `${t}@${version}`).toBe(true);
        expect(hasNewerLook({ ...row, visibility: "public" }), `${t}@${version}`).toBe(false);
        expect(classifyForSweep(row), `${t}@${version}`).toBe("rebake");
        expect(classifyForSweep(row, 31), `${t}@${version}`).toBe("rebake");
      }
    }
    // The default frame a {} frame_style draws, and a foil card, too.
    expect(isRenderStale(30, null, undefined, 31, { frame_style: {} })).toBe(true);
    expect(classifyForSweep({ ...at("m15", 30), frame_style: {} }, 31)).toBe("rebake");
    expect(classifyForSweep(at("modern", 30, { frame_style: { template: "modern", finish: "foil" } }), 31)).toBe("rebake");
    // A v31 bake was current at v31 (v32 re-bakes the M15 family's).
    expect(classifyForSweep(at("m15", 31), undefined, AT_V31)).toBe("current");
    expect(hasPendingCorrection(at("m15", 31), AT_V31)).toBe(false);
  });

  it("takes an opt-in-only card along: a v21 bake owes v31, so the sweep re-bakes it (v22 rides along)", async () => {
    const { classifyForSweep, hasNewerLook } = await import("@/lib/cards/layout-version");
    // At v30 this card had only the v22 opt-in pending and kept its badge.
    expect(hasNewerLook({ ...at("lotr", 21), visibility: "public" }, AT_V30)).toBe(true);
    expect(classifyForSweep(at("lotr", 21), undefined, AT_V30)).toBe("opt-in");
    // At v31 the corner sweep takes it: no badge, re-baked.
    expect(hasNewerLook({ ...at("lotr", 21), visibility: "public" })).toBe(false);
    expect(classifyForSweep(at("lotr", 21), 31)).toBe("rebake");
  });

  it("is verification-neutral: a frame_reviews tick from v29 / v30 stays fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(31);
    expect(VERIFICATION_SCOPED_VERSIONS[31]).toEqual([]);
    // Every other bump keeps its real template scope.
    expect(VERIFICATION_SCOPED_VERSIONS[30]).toEqual(["fullartland"]);
    expect(VERIFICATION_SCOPED_VERSIONS[24]).toContain("m15");
    expect(VERIFICATION_SCOPED_VERSIONS[29]).toBeUndefined();
    for (const t of [...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES]) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(30, t, VERIFICATION_SCOPED_VERSIONS, 31, regular), t).toBe(false);
    }
    // …while the stored bakes still owe it.
    expect(isRenderStale(30, "m15", undefined, 31, { frame_style: { template: "m15", finish: "regular" } })).toBe(true);
  });
});

describe("v32 — one M15-era title / type size (TODO 4.20)", () => {
  const png = "https://x/y.png";
  /** A bake at `version` of a card no scoped bump since v22 touched. */
  const at = (template: string, version: number, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: version,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });

  it("freezes its scope as a literal: the M15 family as it stood at v32, split and battle left out (the battle joined with v43)", async () => {
    const { V32_M15_FAMILY_TEMPLATES } = await import("@/lib/cards/layout-version");
    const { M15_FAMILY_TEMPLATES } = await import("@/lib/cards/m15-family");
    // The family changed? Don't edit the frozen v32 list: ship the change in
    // its own bump, and record it here (the family = v32's list ± it).
    // + 4.49 (b)'s text-box tokens, 4.34's borderless land, 4.48 / 4.50's
    // full-art tokens, 4.33's borderless planeswalkers and 4.52's emblem: NEW
    // templates, no card ever baked on them before, so they joined without a
    // bump.
    const joinedLater = [
      "m15tokentext", "m15tokenartifacttext",
      "m15borderlessland",
      "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      "m15borderlesspw", "m15borderlesspwtall",
      "emblem",
      // …and 5.1a's transform bodies and 5.1b's modal bodies, the same way.
      "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback",
      "m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback",
      // …and 4.5c's Vehicle frame and 4.25's Universes Beyond frames.
      "m15vehicle",
      // …and 4.7's Nyx dress.
      "m15nyx",
      // …and the station frame (TODO 4.27a).
      "m15station", "m15stationland",
      "m15ub", "m15ubartifact", "m15ubland",
      // …and the Universes Beyond Vehicle (TODO 4.25 follow-up): new, no bump.
      "m15ubvehicle",
      // Extended art's land dress (TODO 4.7, owner Round 63; with v58).
      "extendedartland",
      // The Spacecraft's extended-art and borderless dresses (TODO 4.27a
      // step 2): new templates, no stored card — no bump.
      "extendedartstation", "m15borderlessstation",
      // …and 4.40 / 4.41's older full-art basics.
      "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb",
      // …and 4.25 / 4.39's Universes Beyond full-art basic.
      "m15fullartlandub",
      // …and TODO 5.7's borderless double-faced bodies.
      "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
      // …and TODO 4.51's Nyx dress of the full-art tokens.
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
      // …and TODO 5.5 (b)'s double-faced saga front and back.
      "sagadfcfront", "sagadfcback",
      // …and TODO 4.55's tall-box arch tokens.
      "m15tokentall", "m15tokenartifacttall",
      // …and TODO 4.27's Prepare frame: a new template, no stored card — no bump.
      "prepare",
      // …and TODO 4.5d's saga creature: the same, no bump.
      "sagacreature",
      // …and its double-faced back (TODO 4.5d, part B): the same, no bump.
      "sagacreaturedfcback",
      // …and TODO 5.8's Ixalan parchment land back: the same, no bump.
      "ixalanlandback",
      // …and TODO 4.5d's textured saga: the same, no bump.
      "saganyx",
      // …and TODO 4.27b's extended-art Prepare dress: the same, no bump.
      "extendedartprepare",
      // …and TODO 4.11 wave 1's 2015 Expeditions: the same, no bump.
      "expeditionlandbfz",
      // …and TODO 4.11 wave 2's New Capenna Art Deco: the same, no bump.
      "sncartdeco",
      // …and TODO 4.11 wave 2's D&D Sourcebook: the same, no bump.
      "dndsourcebook",
      // …and TODO 4.11 wave 2's MKM dossier: the same, no bump.
      "dossier",
      // …and TODO 4.11 wave 2's Enchanting Tales: the same, no bump.
      "enchantingtales",
      // …and TODO 4.11 wave 2's Dominaria United Stained Glass: the same, no bump.
      "stainedglass",
      // …and TODO 4.11 wave 2's Strixhaven Mystical Archive: the same, no bump.
      "mysticalarchive",
      // …and TODO 4.11 wave 2's Doctor Who TARDIS: the same, no bump.
      "tardis",
      // …and TODO 4.61's Ravnica City: the same, no bump.
      "ravnicacity",
      // …and TODO 4.11 wave 2's OTJ Breaking News: the same, no bump.
      "breakingnews",
      // …and TODO 4.25's Universes Beyond extended-art frames: the same, no bump.
      "extendedartub", "extendedartubland", "extendedartubvehicle",
      // …and TODO 4.5f's extended-art Vehicle: the same, no bump.
      "extendedartvehicle",
      // …and TODO 4.72's extended-art Nyx and snow dresses: the same, no bump.
      "extendedartnyx", "extendedartsnow",
      // …and TODO 5.9's Innistrad: Double Feature pair: the same, no bump.
      "doublefeature",
      "doublefeatureland",
      // …and TODO 4.67's Modern Horizons 2 sketch pair: the same, no bump.
      "mh2sketch",
      "mh2sketchartifact",
      // …and its sketch aftermath and saga (TODO 4.67 follow-ups): the same.
      "mh2sketchaftermath",
      "mh2sketchsaga",
      // …and its walker (a 4.67 follow-up): the same.
      "mh2sketchpw",
      // …and TODO 4.7's tall walker: the same, no bump.
      "m15pwtall",
      // …and TODO 4.5b b2's extended-art walker: the same, no bump.
      "extendedartpw",
      // …and TODO 4.37's borderless light box: the same, no bump.
      "m15borderlesslight",
      // …and TODO 4.37's borderless textless frame: the same, no bump.
      "m15borderlesstextless",
      // …and TODO 4.27's Omen frame: a new template, no stored card — no bump.
      "omen",
      // …and TODO 5.13c's modal walker bodies: the same, no bump.
      "m15pwmdfcfront", "m15pwmdfcback",
      // …and TODO 4.36's source-material frame: the same, no bump.
      "sourcematerial",
      // …and its part B, the Tarkir: Dragonstorm clan showcase: the same, no bump.
      "tdmclan",
      // …and TODO 4.5e's leveler frame: the same, no bump.
      "m15leveler",
      // …and TODO 4.5e's Class and Case frames: the same, no bump (PR 3's
      // textured looks too).
      "class",
      "case",
      "classnyx",
      "casenyx",
      // …and TODO 4.7's mutate frame: the same, no bump.
      "m15mutate",
      // …and TODO 4.7's Prototype frame: the same, no bump.
      "prototype",
      // …and TODO 5.13b's transform planeswalker bodies: the same, no bump.
      "m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback",
      // …and TODO 4.5b b3's ghostfire walker, both heights: the same, no bump.
      "tarkirghostfirepw", "tarkirghostfirepwtall",
    ];
    // An EXISTING template that joined brought its own bump: the battle
    // (TODO 4.21b), with layout v43 — its Card Conjurer master and the
    // family's sizes; a v31 battle bake never owed v32.
    // …and the Lord of the Rings scroll (TODO 4.11), with layout v62 — its
    // Card Conjurer masters and the family's sizes.
    // …and the ring (TODO 4.11), with layout v65, the same way.
    // …and the MUL Tarkir dragon wings (TODO 4.11), with layout v67.
    // …and the Tarkir: Dragonstorm draconic and ghostfire (TODO 4.11), with
    // layout v68.
    // …and the Avatar elemental and Bloomburrow woodland (TODO 4.11), with
    // layout v69.
    const joinedWithBump: Record<string, number> = {
      battle: 43, lotrscroll: 62, lotr: 65, tarkirdragon: 67, tarkirdraconic: 68, tarkirghostfire: 68, avatar: 69, bloomburrow: 69,
      // …and the Bloomburrow anime (TODO 4.11 / 4.35), with layout v70.
      bloomanime: 70,
    };
    expect([...V32_M15_FAMILY_TEMPLATES, ...joinedLater, ...Object.keys(joinedWithBump)].sort()).toEqual(
      [...M15_FAMILY_TEMPLATES].sort(),
    );
    for (const t of [...joinedLater, ...Object.keys(joinedWithBump)]) expect(V32_M15_FAMILY_TEMPLATES, t).not.toContain(t);
    const { V43_LANDSCAPE_LAYOUT_TEMPLATES } = await import("@/lib/cards/layout-version");
    const { LOTR_SCROLL_LAYOUT_VERSION, LOTR_SCROLL_TEMPLATES, LOTR_RING_LAYOUT_VERSION, LOTR_RING_TEMPLATES, TARKIR_DRAGON_LAYOUT_VERSION, TARKIR_DRAGON_TEMPLATES, TARKIR_MSE_LAYOUT_VERSION, TARKIR_MSE_TEMPLATES, AVATAR_BLOOMBURROW_LAYOUT_VERSION, AVATAR_BLOOMBURROW_TEMPLATES, ANIME_LAYOUT_VERSION, ANIME_TEMPLATES } = await import("@/lib/cards/layout-version");
    for (const [t, version] of Object.entries(joinedWithBump)) {
      if (t === "lotrscroll") {
        expect(version).toBe(LOTR_SCROLL_LAYOUT_VERSION);
        expect(LOTR_SCROLL_TEMPLATES, t).toContain(t);
        continue;
      }
      if (t === "lotr") {
        expect(version).toBe(LOTR_RING_LAYOUT_VERSION);
        expect(LOTR_RING_TEMPLATES, t).toContain(t);
        continue;
      }
      if (t === "tarkirdragon") {
        expect(version).toBe(TARKIR_DRAGON_LAYOUT_VERSION);
        expect(TARKIR_DRAGON_TEMPLATES, t).toContain(t);
        continue;
      }
      if (t === "tarkirdraconic" || t === "tarkirghostfire") {
        expect(version).toBe(TARKIR_MSE_LAYOUT_VERSION);
        expect(TARKIR_MSE_TEMPLATES, t).toContain(t);
        continue;
      }
      if (t === "avatar" || t === "bloomburrow") {
        expect(version).toBe(AVATAR_BLOOMBURROW_LAYOUT_VERSION);
        expect(AVATAR_BLOOMBURROW_TEMPLATES, t).toContain(t);
        continue;
      }
      if (t === "bloomanime") {
        expect(version).toBe(ANIME_LAYOUT_VERSION);
        expect(ANIME_TEMPLATES, t).toContain(t);
        continue;
      }
      expect(version).toBe(43);
      expect(V43_LANDSCAPE_LAYOUT_TEMPLATES, t).toContain(t);
    }
    expect(new Set(V32_M15_FAMILY_TEMPLATES).size).toBe(V32_M15_FAMILY_TEMPLATES.length);
    expect(V32_M15_FAMILY_TEMPLATES).toHaveLength(23);
    for (const t of V32_M15_FAMILY_TEMPLATES) expect(FRAME_TEMPLATE_VALUES, t).toContain(t);
    // Their slots sat off the MSE masters' bars at v32: their sizes shipped
    // with 4.21b (v43) — the battle joining the family, split keeping the
    // prints' own smaller sizes outside it.
    expect(V32_M15_FAMILY_TEMPLATES).not.toContain("split");
    expect(V32_M15_FAMILY_TEMPLATES).not.toContain("battle");
    expect(M15_FAMILY_TEMPLATES).not.toContain("split");
  });

  it("is a template-scoped sweep: every v31 bake on the family re-bakes, every other template's is stamped", async () => {
    const {
      CARD_LAYOUT_VERSION,
      V32_M15_FAMILY_TEMPLATES,
      VERSION_SCOPES,
      classifyForSweep,
      hasNewerLook,
      hasPendingCorrection,
      latestOptInVersion,
      rolloutPolicy,
    } = await import("@/lib/cards/layout-version");
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(32);
    expect(rolloutPolicy(32)).toBe("sweep");
    // Every name on the family grows: no card predicate narrows it.
    expect(VERSION_SCOPES[32]).toBeUndefined();
    expect(latestOptInVersion()).toBe(22);
    // Pinned at v32: v33 (the rules layout) re-bakes these text cards again.
    const classifyAtV32 = await sweepAt(32);
    for (const t of FRAME_TEMPLATE_VALUES) {
      const row = at(t, 31);
      const family = V32_M15_FAMILY_TEMPLATES.includes(t);
      expect(isRenderStale(31, t, undefined, 32), t).toBe(family);
      expect(isRenderStale(31, t, undefined, 32, row), t).toBe(family);
      expect(hasPendingCorrection(row, AT_V32), t).toBe(family);
      expect(hasNewerLook({ ...row, visibility: "public" }), t).toBe(false);
      expect(classifyAtV32(row), t).toBe(family ? "rebake" : "stamp");
      expect(classifyAtV32(row, 32), t).toBe(family ? "rebake" : "stamp");
    }
    expect(classifyAtV32(at("split", 31))).toBe("stamp");
    expect(classifyAtV32(at("battle", 31))).toBe("stamp");
    // The default frame a {} frame_style draws is m15: re-baked.
    expect(isRenderStale(31, null, undefined, 32, { frame_style: {} })).toBe(true);
    expect(classifyForSweep({ ...at("m15", 31), frame_style: {} }, 32)).toBe("rebake");
    // Whatever the card: a finish, a rarity, a Keyrune or an uploaded set
    // icon, a full-art basic on a Keyrune glyph (no predicate spares it).
    for (const row of [
      at("m15", 31, { frame_style: { template: "m15", finish: "foil" } }),
      at("m15pw", 31, { rarity: "mythic", set_icon_code: "dom" }),
      at("saga", 31, { set_icon_url: "https://x/icon.png" }),
      at("fullartland", 31, { title: "Mountain", supertype: "Basic Snow", card_type: "land", set_icon_code: "khm" }),
      at("m15fullartland", 31, { title: "Plains", supertype: "Basic", card_type: "land", set_icon_code: "one" }),
    ]) {
      expect(classifyForSweep(row, 32), JSON.stringify(row.frame_style)).toBe("rebake");
    }
    // A v32 bake was current at v32.
    expect(classifyAtV32(at("m15", 32))).toBe("current");
    expect(hasPendingCorrection(at("m15", 32), AT_V32)).toBe(false);
  });

  it("is verification-neutral: a v31 / v30 frame_reviews tick on the family stays fresh", async () => {
    const { V32_M15_FAMILY_TEMPLATES, VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import(
      "@/lib/cards/layout-version"
    );
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(32);
    expect(VERIFICATION_SCOPED_VERSIONS[32]).toEqual([]);
    for (const t of V32_M15_FAMILY_TEMPLATES) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(31, t, VERIFICATION_SCOPED_VERSIONS, 32, regular), t).toBe(false);
      expect(isRenderStale(30, t, VERIFICATION_SCOPED_VERSIONS, 32, regular), t).toBe(false);
      // …while the stored bakes still owe it.
      expect(isRenderStale(31, t, undefined, 32, regular), t).toBe(true);
    }
  });
});

describe("v33 — rules text laid out by its real lines (TODO 3.29)", () => {
  const png = "https://x/y.png";
  /** A v32 bake of a card that prints no text (UNTOUCHED_SINCE_V22 has none). */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 32,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const scope = async () => (await import("@/lib/cards/layout-version")).VERSION_SCOPES[33];

  it("is an unscoped-by-template sweep narrowed by what the card prints — never a badge", async () => {
    const { CARD_LAYOUT_VERSION, VERSION_SCOPES, hasNewerLook, hasPendingCorrection, latestOptInVersion, rolloutPolicy } =
      await import("@/lib/cards/layout-version");
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(33);
    expect(rolloutPolicy(33)).toBe("sweep");
    expect(latestOptInVersion()).toBe(22);
    expect(VERSION_SCOPES[33]).toBeTypeOf("function");
    // Pinned at v33: v34 (the token release) re-bakes every card on the token
    // frames again, text or no text.
    const classifyForSweep = await sweepAt(33);
    for (const t of [...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES]) {
      // No card to judge by → every template is touched (no template list).
      expect(isRenderStale(32, t), t).toBe(true);
      // Every frame prints text at v33 — the "M15 Textless" ones on the art.
      const printed = at(t, { rules_text: "Flying" });
      expect(isRenderStale(32, t, undefined, 33, printed), t).toBe(true);
      expect(classifyForSweep(printed), t).toBe("rebake");
      expect(classifyForSweep(printed, 33), t).toBe("rebake");
      expect(hasPendingCorrection(printed, AT_V33), t).toBe(true);
      expect(hasNewerLook({ ...printed, visibility: "public" }), t).toBe(false);
      // A card that prints no text bakes as before: stamped, never re-rendered.
      expect(classifyForSweep(at(t)), t).toBe("stamp");
      expect(hasPendingCorrection(at(t), AT_V33), t).toBe(false);
    }
    // A v33 bake is current; the default frame a {} frame_style draws is m15.
    expect(classifyForSweep(at("m15", { layout_version: 33, rules_text: "Flying" }))).toBe("current");
    expect(classifyForSweep(at("m15", { frame_style: {}, flavor_text: "Hm." }), 33)).toBe("rebake");
    // An older bake owes v33 along with what it owed before.
    expect(classifyForSweep(at("lotr", { layout_version: 31, rules_text: "Flying" }))).toBe("rebake");
    expect(classifyForSweep(at("m15", { layout_version: 31 }))).toBe("rebake"); // v32, the family's sizes
    expect(classifyForSweep(at("lotr", { layout_version: 31 }))).toBe("stamp");
  });

  it("covers every text the bake prints: rules, flavor, loyalty rows, saga chapters and intro, a back face", async () => {
    const v33 = await scope();
    const card = (over: Record<string, unknown>, template = "m15") => ({ ...at(template), ...over });
    expect(v33(card({ rules_text: "Flying" }))).toBe(true);
    expect(v33(card({ flavor_text: "“Hm.”\n—Someone" }))).toBe(true);
    // Whitespace prints nothing.
    expect(v33(card({ rules_text: "  \n ", flavor_text: "" }))).toBe(false);
    // A walker's structured rows — even a row with only a cost: its badge and
    // row are sized by the rules text size.
    const walker = { card_type: "planeswalker" };
    expect(v33(card({ ...walker, face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Scry 1." }] } } }, "m15pw"))).toBe(true);
    expect(v33(card({ ...walker, face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "" }] } } }, "m15pw"))).toBe(true);
    expect(v33(card({ ...walker, face_content: { v: 1, loyalty: { abilities: [] } } }, "m15pw"))).toBe(false);
    // A saga's chapters and its intro; a chapter with no text keeps today's row.
    const saga = (s: Record<string, unknown>) => card({ face_content: { v: 1, saga: s } }, "saga");
    expect(v33(saga({ chapters: [{ numerals: [1], text: "Draw a card." }] }))).toBe(true);
    expect(v33(saga({ intro: "(As this Saga enters…)", chapters: [] }))).toBe(true);
    expect(v33(saga({ intro: null, chapters: [{ numerals: [1], text: " " }] }))).toBe(false);
    // A back face's text: the adventure page, a flip / split / aftermath half.
    expect(v33(card({ back_face: { title: "Tale", rules_text: "Draw two cards." } }, "adventure"))).toBe(true);
    expect(v33(card({ back_face: { title: "Tale", flavor_text: "Once." } }, "flip"))).toBe(true);
    expect(v33(card({ back_face: { title: "Tale" } }, "split"))).toBe(false);
  });

  it("leaves out what prints no text: a basic land (no frame prints no text box at v33)", async () => {
    const v33 = await scope();
    const { V33_SCOPE_TEMPLATES } = await import("@/lib/cards/layout-version");
    const card = (over: Record<string, unknown>, template = "m15") => ({ ...at(template), ...over });
    // FrameProfile.textless was set on no profile at v33: the "M15 Textless"
    // frames printed their text straight on the art then, so their cards
    // owe v33 (the frozen list; they became textless at v58, its own bump).
    expect(V33_SCOPE_TEMPLATES.textless).toEqual([]);
    for (const t of ["m15textless", "m15textlessland"]) {
      expect(getFrameProfile(t).textless, t).toBe(true);
      expect(v33(card({ rules_text: "Flying", flavor_text: "Hm." }, t)), t).toBe(true);
    }
    const forest = { title: "Forest", card_type: "land", supertype: "Basic", subtypes: ["Forest"] };
    expect(v33(card({ ...forest, flavor_text: "Deep roots." }, "fullartland"))).toBe(false);
    expect(v33(card({ ...forest, rules_text: "({T}: Add {G}.)" }, "m15land"))).toBe(false);
    // The legacy shape: one basic land type, no supertype, no rules text.
    expect(v33(card({ title: "Island", card_type: "land", supertype: null, subtypes: ["Island"], flavor_text: "Wet." }, "m15land"))).toBe(false);
    // A nonbasic land prints its text…
    expect(v33(card({ title: "Temple", card_type: "land", subtypes: ["Forest", "Island"], rules_text: "Scry 1." }, "m15land"))).toBe(true);
    // …and a saga's chapter rail draws whatever the card is.
    expect(v33(card({ ...forest, rules_text: "I — Draw a card." }, "saga"))).toBe(true);
  });

  it("answers conservatively (affected) for a row missing a column it reads", async () => {
    const v33 = await scope();
    expect(v33({ ...at("m15"), frame_style: undefined })).toBe(true);
    for (const column of ["rules_text", "flavor_text", "face_content", "back_face"]) {
      expect(v33({ ...at("m15"), [column]: undefined }), column).toBe(true);
    }
    // The basic-land test needs the type columns once there is text.
    for (const column of ["card_type", "supertype", "subtypes", "title"]) {
      expect(v33({ ...at("m15"), rules_text: "Flying", [column]: undefined }), column).toBe(true);
    }
  });

  it("freezes its template lists as literals, pinned to the profiles as they stand at v33", async () => {
    const { V33_SCOPE_TEMPLATES } = await import("@/lib/cards/layout-version");
    const all = [...FRAME_TEMPLATE_VALUES];
    // A template that becomes textless or gains a chapter rail later brings
    // its own bump: record it here, never in the frozen lists. A NEW
    // textless template no card was ever baked on needs none: 4.48's
    // full-art token's textless height (and its artifact template). The
    // textless promo pair became textless at v58, with its own bump.
    // (…and 4.37's borderless textless frame, a NEW textless template: none.)
    // (…and 4.15c's futureshifted textless body, a NEW textless template: none.)
    const newTextless = ["m20token", "m20tokenartifact", "m20tokennyx", "m20tokenartifactnyx", "m15textless", "m15textlessland", "m15borderlesstextless", "futuretextless"];
    expect([...V33_SCOPE_TEMPLATES.textless, ...newTextless].sort()).toEqual(all.filter((t) => getFrameProfile(t).textless).sort());
    for (const t of newTextless) expect(V33_SCOPE_TEMPLATES.textless, t).not.toContain(t);
    // A NEW chapter-rail template no card was ever baked on needs none
    // either: TODO 5.5 (b)'s double-faced saga front and back.
    // …nor TODO 4.5d's saga creature.
    // …nor its double-faced back (part B).
    // …nor its textured look (TODO 4.5d, saganyx).
    // …nor its Modern Horizons 2 sketch look (TODO 4.67 follow-up).
    const newChapters = ["sagadfcfront", "sagadfcback", "sagacreature", "sagacreaturedfcback", "saganyx", "mh2sketchsaga"];
    expect([...V33_SCOPE_TEMPLATES.chapters, ...newChapters].sort()).toEqual(all.filter((t) => getFrameProfile(t).chapters).sort());
    for (const t of newChapters) expect(V33_SCOPE_TEMPLATES.chapters, t).not.toContain(t);
  });

  it("is verification-neutral: a v32 / v31 / v30 frame_reviews tick stays fresh on every template", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toEqual(expect.arrayContaining([31, 32, 33]));
    expect(VERIFICATION_SCOPED_VERSIONS[33]).toEqual([]);
    for (const t of [...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES]) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(32, t, VERIFICATION_SCOPED_VERSIONS, 33, regular), t).toBe(false);
      // …while a stored bake of a card that prints text still owes it.
      expect(isRenderStale(32, t, undefined, 33, { ...at(t), ...regular, rules_text: "Flying" }), t).toBe(true);
    }
  });
});

describe("v34 — the token release: 4.49's token frame + 3b.15's wording (one bump)", () => {
  const png = "https://x/y.png";
  /** A v33 bake. Its columns default to UNTOUCHED_SINCE_V22 (a one-word
   *  sorcery that prints no text) with the text it prints, so only v34 can be
   *  pending on it. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 33,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    rules_text: "Flying",
    ...over,
  });
  const token = (over: Record<string, unknown> = {}) => ({ card_type: "token", title: "Soldier", ...over });
  const ALL = [...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES];

  it("is a sweep, never a badge, with the token frames frozen as a literal", async () => {
    const { CARD_LAYOUT_VERSION, V34_TOKEN_FRAME_TEMPLATES, VERSION_SCOPES, latestOptInVersion, latestSweepVersion, rolloutPolicy } =
      await import("@/lib/cards/layout-version");
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(34);
    expect(rolloutPolicy(34)).toBe("sweep");
    expect(latestSweepVersion(undefined, 34)).toBe(34);
    expect(latestOptInVersion()).toBe(22);
    expect(VERSION_SCOPES[34]).toBeTypeOf("function");
    expect(V34_TOKEN_FRAME_TEMPLATES).toEqual(["m15token", "m15tokenartifact"]);
    // The two frames 4.49 re-measured: the type band from 8.54 %W, the set
    // symbol in its own box, the P/T on an M15 plate.
    for (const t of V34_TOKEN_FRAME_TEMPLATES) {
      const profile = getFrameProfile(t);
      expect(profile.type.rect.leftPct, t).toBe(8.54);
      expect(profile.symbolRect, t).toEqual({ topPct: 82.34 + (8 / 2100) * 100, leftPct: 80.13, widthPct: 12, heightPct: 4.1 });
      expect(profile.pt?.plateAssetPathTemplate, t).toMatch(/^\/frames\/m15(artifact)?\/pt\/\{color\}\.png$/);
    }
  });

  it("re-bakes EVERY card on the two token frames, and no non-token card on any other template", async () => {
    // Pinned at v34: v35 (the art-area corrections) re-bakes the CC M15
    // family, nyx and fullart again.
    const { V34_TOKEN_FRAME_TEMPLATES, hasNewerLook, hasPendingCorrection: pending } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(34);
    const hasPendingCorrection = (row: Parameters<typeof pending>[0]) => pending(row, AT_V34);
    for (const t of ALL) {
      const frame = V34_TOKEN_FRAME_TEMPLATES.includes(t);
      // Whatever the card prints: text or none, a non-token or a bare token.
      for (const row of [at(t), at(t, { rules_text: null }), at(t, token()), at(t, { ...token(), rules_text: null })]) {
        const label = `${t} ${row.card_type} ${row.rules_text}`;
        expect(isRenderStale(33, t, undefined, 34, row), label).toBe(frame);
        expect(classifyForSweep(row), label).toBe(frame ? "rebake" : "stamp");
        expect(classifyForSweep(row, 34), label).toBe(frame ? "rebake" : "stamp");
        expect(hasPendingCorrection(row), label).toBe(frame);
        expect(hasNewerLook({ ...row, visibility: "public" }), label).toBe(false);
      }
      // A creature with a P/T, a Vehicle, a legendary artifact: untouched off the token frames.
      for (const over of [
        { card_type: "creature", power: "2", toughness: "2" },
        { card_type: "artifact", subtypes: ["Vehicle"], power: "3", toughness: "3" },
        { card_type: "artifact", supertype: "Legendary" },
      ]) {
        expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe(frame ? "rebake" : "stamp");
      }
    }
    // A {} frame_style draws m15: stamped.
    expect(classifyForSweep(at("m15", { frame_style: {} }))).toBe("stamp");
    // A v34 bake is current.
    expect(classifyForSweep(at("m15token", { layout_version: 34 }))).toBe("current");
  });

  it("re-bakes a token whose printed line changes on ANY template (a showcase, flip's Roles)", async () => {
    const classifyForSweep = await sweepAt(34);
    for (const t of ALL) {
      // "Basic Token — Wastes" → "Token Basic — Wastes".
      expect(classifyForSweep(at(t, token({ supertype: "Basic", subtypes: ["Wastes"] }))), t).toBe("rebake");
      // "Token — Soldier" + 1/1 → "Token Creature — Soldier" (0128's word), before and after the migration.
      expect(classifyForSweep(at(t, token({ subtypes: ["Soldier"], power: "1", toughness: "1" }))), t).toBe("rebake");
      expect(classifyForSweep(at(t, token({ supertype: "Creature", subtypes: ["Soldier"], power: "1", toughness: "1" }))), t).toBe("rebake");
      // A Treasure loses its stray P/T and prints "Token Artifact — Treasure".
      expect(classifyForSweep(at(t, token({ supertype: "Artifact", subtypes: ["Treasure"], power: "1", toughness: "1" }))), t).toBe("rebake");
      // A back face typed as a token with a word.
      expect(classifyForSweep(at(t, { back_face: { card_type: "token", supertype: "Enchantment", subtypes: ["Aura", "Role"] } })), t).toBe(
        "rebake",
      );
    }
  });

  it("answers conservatively (affected) for a row missing a column it reads", async () => {
    const { VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const v34 = VERSION_SCOPES[34];
    expect(v34({ ...at("m15"), frame_style: undefined })).toBe(true);
    for (const column of ["card_type", "supertype", "power", "toughness", "back_face"]) {
      expect(v34({ ...at("m15"), [column]: undefined }), column).toBe(true);
    }
    // On the token frames it needs nothing but the template.
    expect(v34({ frame_style: { template: "m15tokenartifact" } })).toBe(true);
  });

  it("is NOT verification-neutral: it stales the token frames' ticks and no other template's", async () => {
    const { V34_TOKEN_FRAME_TEMPLATES, VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import(
      "@/lib/cards/layout-version"
    );
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(34);
    expect(VERIFICATION_SCOPED_VERSIONS[34]).toEqual(V34_TOKEN_FRAME_TEMPLATES);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(33, t, VERIFICATION_SCOPED_VERSIONS, 34, regular), t).toBe(V34_TOKEN_FRAME_TEMPLATES.includes(t));
    }
  });
});

describe("v35 — the art-area corrections: CC M15 art slot, under-frame art, nyx / fullart / m15pw-c (one bump)", () => {
  const png = "https://x/y.png";
  const art = "https://x/art.png";
  /** A v34 bake. Its columns default to UNTOUCHED_SINCE_V22 (a blue one-word
   *  sorcery with no art), so only v35 can be pending on it. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 34,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  /** The sweep / badge rules as they stood at v35 (v36 moves the walkers
   *  on its own). */
  const AT_V35 = { current: 35 } as const;
  const UNDER = { topPct: 2.7, leftPct: 3.7, widthPct: 92.6, heightPct: 93.3 };

  it("is a sweep, never a badge, with its template lists frozen as literals and pinned to the profiles", async () => {
    const { CARD_LAYOUT_VERSION, V35_ART_SLOT_TEMPLATES, V35_SEE_THROUGH_C_TEMPLATES, VERSION_SCOPES, latestOptInVersion, latestSweepVersion, rolloutPolicy } =
      await import("@/lib/cards/layout-version");
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(35);
    expect(rolloutPolicy(35)).toBe("sweep");
    expect(latestSweepVersion(undefined, 35)).toBe(35);
    expect(latestOptInVersion()).toBe(22);
    expect(VERSION_SCOPES[35]).toBeTypeOf("function");
    expect(V35_ART_SLOT_TEMPLATES).toEqual(["m15", "m15artifact", "m15land", "m15snow", "m15snowland", "m15devoid", "nyx", "fullart"]);
    expect(V35_SEE_THROUGH_C_TEMPLATES).toEqual(["m15token", "m15tokentext", "m15pw"]);
    // What moved: the CC M15 family's slot (4.4 (2)) …
    const cc = { topPct: 11.25, leftPct: 7.67, widthPct: 84.76, heightPct: 44.33 };
    for (const t of ["m15", "m15artifact", "m15land", "m15snow", "m15snowland", "m15devoid"]) expect(getFrameProfile(t).artSlot, t).toEqual(cc);
    // … nyx and fullart's slots, now to 93 % under the whole text box (4.17b) …
    expect(getFrameProfile("nyx").artSlot).toEqual({ topPct: 11.2, leftPct: 6, widthPct: 88, heightPct: 81.8 });
    // (fullart's also out to whole pixels past its hedron ring's rim — until
    // v63, TODO 4.11: Card Conjurer's art bounds since.)
    if (CARD_LAYOUT_VERSION < 63) expect(getFrameProfile("fullart").artSlot).toEqual({ topPct: 2.7, leftPct: 3.8, widthPct: 92.4, heightPct: 90.3 });
    // … and the under-frame art, from the border's inner edge (4.17a), on every
    // see-through master — m15pw's colourless one new (4.17b).
    for (const t of ["m15", "m15token", "m15tokentext", "m15pw"]) {
      expect(underFrameArtRect(getFrameProfile(t), "c"), t).toEqual(UNDER);
      expect(underFrameArtRect(getFrameProfile(t), "w"), t).toBeNull();
    }
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) expect(underFrameArtRect(getFrameProfile("m15devoid"), key), key).toEqual(UNDER);
    // m15pw/c draws ONE picture — its window in the under-frame rect too
    // (only under art, like the layer: the scope's "colourless with art");
    // no other v35 see-through master has its own window slot. (Since v59,
    // TODO 4.53 (e), the arch tokens' `c` has one: its window, 4 px wider
    // each side than the opaque masters' — never the under-frame rect.)
    expect(underFrameArtSlot(getFrameProfile("m15pw"), "c")).toEqual(UNDER);
    for (const t of ["m15", "m15devoid"]) expect(underFrameArtSlot(getFrameProfile(t), "c"), t).toBeNull();
    for (const t of ["m15token", "m15tokentext"]) expect(underFrameArtSlot(getFrameProfile(t), "c"), t).not.toEqual(UNDER);
    // Every template that draws v35's under-frame rect is in the scope (one
    // with a rect of its own — an emblem's — is not v35's business), and the
    // three see-through-c templates paint the colour key itself (the
    // scope's pickFrameColorKey).
    // (flip/c took the rect with its own bump, layout v38 — TODO 4.21a's
    // see-through Card Conjurer master: not v35's business either.)
    // (The station frame, TODO 4.27a, draws ONE picture in a rect of its OWN —
    // STATION_ART_RECT, 3 px wider — so it never reaches this check: no list.)
    // (m15ub/c — the see-through Universes Beyond colourless spell master,
    // TODO 4.25 follow-up — joined later as an addition on a frame no card
    // could be on: not v35's business either.)
    // (…nor the arch's tall box, TODO 4.55: the text box's see-through c
    // cut shorter — a new template, no stored card.)
    // (…nor the modal spell bodies' see-through `c`, TODO 5.11a: STX #6
    // Wandering Archaic's frame, an addition on a key no save could store —
    // the gate refused a colourless non-artifact face there.)
    // (…nor the see-through Case, TODO 4.5e PR 3: MKM #1's frame on a key no
    // save could store — `case/c` was never verified.)
    // (…nor the modal walker bodies' `c`, TODO 5.13c: m15pw's one picture on
    // new templates, no stored card — nor the tall walker's see-through c,
    // TODO 4.7's tall walker: a new template, no stored card.)
    const SEE_THROUGH_SINCE_V35 = ["flip", "m15ub", "m15tokentall", "m15mdfcfront", "m15mdfcback", "case", "m15pwmdfcfront", "m15pwmdfcback", "m15pwtall"];
    for (const t of ALL) {
      const u = getFrameProfile(t).underFrameArt;
      if (u && (sameRect(u.rect, UNDER) || (u.artSlot && sameRect(u.artSlot, UNDER)))) {
        expect(["m15", "m15devoid", ...V35_SEE_THROUGH_C_TEMPLATES, ...SEE_THROUGH_SINCE_V35], t).toContain(t);
      }
    }
    for (const t of V35_SEE_THROUGH_C_TEMPLATES) {
      expect(getFrameProfile(t).artifactMasterKeys, t).toBeUndefined();
      expect(getFrameProfile(t).twoColorSplit, t).toBeUndefined();
    }
    // Adventure was not in the bump (then MSE-framed, on M15's slot); its
    // own slot came with layout v38 (4.21a, pinned — the v38 block).
    expect(V35_ART_SLOT_TEMPLATES).not.toContain("adventure");
  });

  it("re-bakes EVERY card on the art-slot templates, with or without art, and nothing on the templates it didn't touch", async () => {
    const { V35_ART_SLOT_TEMPLATES, V35_SEE_THROUGH_C_TEMPLATES, classifyForSweep, hasNewerLook, hasPendingCorrection } = await import(
      "@/lib/cards/layout-version"
    );
    for (const t of ALL) {
      const whole = V35_ART_SLOT_TEMPLATES.includes(t);
      const seeThrough = V35_SEE_THROUGH_C_TEMPLATES.includes(t);
      for (const row of [
        at(t),
        at(t, { art_url: art }),
        at(t, { color_identity: ["colorless"] }),
        at(t, { color_identity: ["white", "blue"], art_url: art }),
      ]) {
        const label = `${t} ${JSON.stringify(row.color_identity)} ${row.art_url}`;
        expect(isRenderStale(34, t, undefined, 35, row), label).toBe(whole);
        // (Pinned at v35: v36 moves the walkers on its own.)
        expect(classifyForSweep(row, undefined, AT_V35), label).toBe(whole ? "rebake" : "stamp");
        expect(classifyForSweep(row, 35, AT_V35), label).toBe(whole ? "rebake" : "stamp");
        expect(hasPendingCorrection(row, AT_V35), label).toBe(whole);
        expect(hasNewerLook({ ...row, visibility: "public" }, AT_V35), label).toBe(false);
      }
      // A colourless card with art: the see-through master's under-frame art.
      const c = at(t, { color_identity: ["colorless"], art_url: art });
      expect(classifyForSweep(c, undefined, AT_V35), `${t} colourless + art`).toBe(whole || seeThrough ? "rebake" : "stamp");
    }
    // A {} frame_style (and a retired template) draws m15: every card re-bakes.
    expect(classifyForSweep(at("m15", { frame_style: {} }), undefined, AT_V35)).toBe("rebake");
    expect(classifyForSweep(at("regular"), undefined, AT_V35)).toBe("rebake");
    // A v35 bake is current (at v35).
    expect(classifyForSweep(at("m15", { layout_version: 35 }), undefined, AT_V35)).toBe("current");
  });

  it("on m15token / m15tokentext / m15pw re-bakes exactly the colourless cards with art (the see-through master's under-frame art)", async () => {
    const { V35_SEE_THROUGH_C_TEMPLATES, classifyForSweep } = await import("@/lib/cards/layout-version");
    for (const t of V35_SEE_THROUGH_C_TEMPLATES) {
      // The bake's pick: no identity, "colorless", or only unknown values paint "c".
      for (const colours of [[], ["colorless"], ["purple"], null]) {
        expect(classifyForSweep(at(t, { color_identity: colours, art_url: art }), undefined, AT_V35), `${t} ${JSON.stringify(colours)}`).toBe("rebake");
        expect(classifyForSweep(at(t, { color_identity: colours, art_url: null }), undefined, AT_V35), `${t} ${JSON.stringify(colours)} no art`).toBe("stamp");
        expect(classifyForSweep(at(t, { color_identity: colours, art_url: "" }), undefined, AT_V35), `${t} ${JSON.stringify(colours)} empty art`).toBe("stamp");
      }
      // A coloured or gold card paints an opaque master: stamped.
      for (const colours of [["blue"], ["white", "blue"], ["multicolor"], ["colorless", "red"]]) {
        expect(classifyForSweep(at(t, { color_identity: colours, art_url: art }), undefined, AT_V35), `${t} ${JSON.stringify(colours)}`).toBe("stamp");
      }
    }
  });

  it("answers conservatively (affected) for a row missing a column it reads", async () => {
    const { VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const v35 = VERSION_SCOPES[35];
    expect(v35({ ...at("lotr"), frame_style: undefined })).toBe(true);
    for (const column of ["color_identity", "art_url"]) {
      expect(v35({ ...at("m15token"), [column]: undefined }), column).toBe(true);
      // Off the see-through-c templates it needs nothing but the template.
      expect(v35({ ...at("lotr"), [column]: undefined }), column).toBe(false);
    }
    expect(v35({ frame_style: { template: "nyx" } })).toBe(true);
  });

  it("is verification-neutral: a v34 frame_reviews tick stays fresh on every template", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(35);
    expect(VERIFICATION_SCOPED_VERSIONS[35]).toEqual([]);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(34, t, VERIFICATION_SCOPED_VERSIONS, 35, regular), t).toBe(false);
    }
  });

  it("takes the frame colour pick from the leaf module, not the frame layer (API routes import this file)", () => {
    const src = readFileSync(join(process.cwd(), "lib/cards/layout-version.ts"), "utf8");
    expect(src).not.toMatch(/from "@\/components\//);
    expect(src).toContain('import { pickFrameColorKey } from "@/lib/cards/frame-color-key";');
  });
});

describe("v36 — the second correction round: inline pips, printed set symbols, the walker symbol (one bump)", () => {
  const png = "https://x/y.png";
  /** A v35 bake. Its columns default to UNTOUCHED_SINCE_V22 (a blue one-word
   *  sorcery with no text, set icon or code), so only v36 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 35,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];

  it("is a sweep, never a badge, with its lists frozen as literals and pinned to the profiles and the table", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const { SET_SYMBOL_PRINTED_PX } = await import("@/lib/cards/set-symbol-prints");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(36);
    expect(lv.rolloutPolicy(36)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 36)).toBe(36);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[36]).toBeTypeOf("function");
    // Every template that draws ability rows (the walkers) — and nothing
    // else: v36 changes no frame master (nyx's darker bar and box are v37's).
    // (The MH2 sketch walker, a 4.67 follow-up, joined after v36: no bump.)
    const rows = ALL.filter((t) => getFrameProfile(t).loyaltyRows && !POST_V36_TEMPLATES.includes(t));
    expect(lv.V36_EVERY_CARD_TEMPLATES).toEqual(rows);
    expect(lv.V36_EVERY_CARD_TEMPLATES).not.toContain("nyx");
    // The printed-size templates: the profiles with setSymbolFit "ink" — as
    // they stood at v36. The battle took the family's ink fit with its own
    // bump (layout v43, TODO 4.21b), which re-bakes every battle card: v36's
    // frozen list never names it.
    // (…and the Lord of the Rings scroll with its Card Conjurer re-source,
    // layout v62 / TODO 4.11.)
    // (…and the ring with its own, layout v65, the MUL Tarkir dragon
    // wings with theirs, v67, and the Tarkir: Dragonstorm pair with
    // theirs, v68, and the Avatar elemental and Bloomburrow woodland with
    // theirs, v69.)
    // (…and the Bloomburrow anime with its own, v70.)
    const INK_FIT_SINCE_V36 = ["battle", "lotrscroll", "lotr", "tarkirdragon", "tarkirdraconic", "tarkirghostfire", "avatar", "bloomburrow", "bloomanime"];
    expect(getFrameProfile("battle").setSymbolFit).toBe("ink");
    expect(lv.V36_PRINTED_SYMBOL_TEMPLATES).not.toContain("battle");
    expect([...lv.V36_PRINTED_SYMBOL_TEMPLATES].sort()).toEqual(
      ALL.filter(
        (t) => getFrameProfile(t).setSymbolFit === "ink" && !POST_V36_TEMPLATES.includes(t) && !INK_FIT_SINCE_V36.includes(t),
      ).sort(),
    );
    expect(lv.V36_PRINTED_SYMBOL_SETS).toEqual(Object.keys(SET_SYMBOL_PRINTED_PX).sort());
    // The codes: exactly those whose glyph (as the renderers look it up) the
    // table sizes — the sets and the aliases keyrune draws with their glyphs.
    const { KEYRUNE_CODEPOINTS } = await import("@/lib/cards/keyrune-metrics");
    const { keyruneCodepointFor } = await import("@/lib/cards/set-symbol-size");
    const { printedSetSymbolPx } = await import("@/lib/cards/set-symbol-prints");
    const sized = Object.keys(KEYRUNE_CODEPOINTS)
      .filter((code) => printedSetSymbolPx(keyruneCodepointFor(code)) !== null)
      .sort();
    expect(lv.V36_PRINTED_SYMBOL_CODES).toEqual(sized);
    for (const code of Object.keys(KEYRUNE_CODEPOINTS)) {
      expect(lv.v36PrintedSymbolCode(code), code).toBe(sized.includes(code));
      expect(lv.v36PrintedSymbolCode(`SS-${code.toUpperCase()}`), code).toBe(sized.includes(code));
    }
    // An unknown code draws the default glyph, which the table doesn't size.
    expect(printedSetSymbolPx(keyruneCodepointFor("zzz9"))).toBeNull();
    expect(lv.v36PrintedSymbolCode("zzz9")).toBe(false);
    // (The textless promo pair joined the profiles' list at v58, its own bump.)
    expect(lv.V36_TEXTLESS_TEMPLATES).toEqual(ALL.filter((t) => getFrameProfile(t).textless && !lv.CC_RESOURCE_TEMPLATES.includes(t) && !POST_V36_TEMPLATES.includes(t)));
    // (The Prepare frame, TODO 4.27, paints a page too — it came after v36.)
    expect(lv.V36_BACK_FACE_TEXT_TEMPLATES).toEqual(
      ALL.filter((t) => (getFrameProfile(t).adventure || getFrameProfile(t).secondFace) && !POST_V36_TEMPLATES.includes(t)),
    );
    // What moved on the walkers (4.47): the symbolRect, onto M15's right edge.
    for (const t of rows) expect(getFrameProfile(t).symbolRect?.leftPct, t).toBe(80.2);
  });

  it("re-bakes every walker card, and a text-free card nowhere else", async () => {
    const { V36_EVERY_CARD_TEMPLATES, hasNewerLook, hasPendingCorrection } = await import(
      "@/lib/cards/layout-version"
    );
    // (Pinned at v36: v37 re-bakes every nyx card on its own.)
    const classifyForSweep = await sweepAt(36);
    for (const t of ALL) {
      const whole = V36_EVERY_CARD_TEMPLATES.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(whole ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V36), t).toBe(whole);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V36), t).toBe(false);
    }
    expect(classifyForSweep(at("m15", { layout_version: 36 }))).toBe("current");
  });

  it("treats nyx like any other printed-size template: a pip or a listed set's glyph, nothing else", async () => {
    const { classifyForSweep } = await import("@/lib/cards/layout-version");
    // (Pinned at v36: v37 re-bakes every nyx card on its own.)
    expect(classifyForSweep(at("nyx"), undefined, AT_V36)).toBe("stamp");
    expect(classifyForSweep(at("nyx", { art_url: "https://x/a.png", rules_text: "Flying" }), undefined, AT_V36)).toBe("stamp");
    expect(classifyForSweep(at("nyx", { rules_text: "{T}: Add {G}." }), undefined, AT_V36)).toBe("rebake");
    expect(classifyForSweep(at("nyx", { set_icon_code: "thb" }), undefined, AT_V36)).toBe("rebake");
    expect(classifyForSweep(at("nyx", { set_icon_code: "war" }), undefined, AT_V36)).toBe("stamp");
  });

  it("re-bakes a card whose printed text draws an inline pip (3.31), on any template that prints it", async () => {
    // (Pinned at v36: v37 re-bakes every nyx card on its own.)
    const classifyForSweep = await sweepAt(36);
    const pip = "{T}: Add {G}.";
    for (const t of ["m15", "lotr", "retro", "adventure", "flip", "m15tokentext", "emblem", "saga", "battle"]) {
      expect(classifyForSweep(at(t, { rules_text: pip })), t).toBe("rebake");
      expect(classifyForSweep(at(t, { rules_text: "Flying" })), `${t} no pip`).toBe("stamp");
    }
    // A {} frame_style draws m15.
    expect(classifyForSweep(at("m15", { frame_style: {}, rules_text: pip }))).toBe("rebake");
    // In reminder text too; "{ }" draws nothing; flavor draws no pips.
    expect(classifyForSweep(at("m15", { rules_text: "Mana (({T}: Add {C}.))" }))).toBe("rebake");
    expect(classifyForSweep(at("m15", { rules_text: "Odd { } braces" }))).toBe("stamp");
    expect(classifyForSweep(at("m15", { flavor_text: "{T}", rules_text: null }))).toBe("stamp");
    // A basic land's text is never drawn; the full-art token's textless
    // height prints no text.
    expect(classifyForSweep(at("m15land", { card_type: "land", supertype: "Basic", subtypes: ["Forest"], title: "Forest", rules_text: pip }))).toBe("stamp");
    expect(classifyForSweep(at("m15land", { card_type: "land", title: "Grove", rules_text: pip }))).toBe("rebake");
    for (const t of ["m20token", "m20tokenartifact"]) expect(classifyForSweep(at(t, { rules_text: pip })), t).toBe("stamp");
    // A back face's text only where the adventure page or a second face draws it.
    const back = { title: "B", rules_text: "{1}: Scry 1." };
    expect(classifyForSweep(at("adventure", { back_face: back }))).toBe("rebake");
    expect(classifyForSweep(at("split", { back_face: back }))).toBe("rebake");
    expect(classifyForSweep(at("m15", { back_face: back }))).toBe("stamp");
    // A saga's chapters (face_content) on the saga rail only.
    const saga = { saga: { chapters: [{ text: "Add {R}." }] } };
    expect(classifyForSweep(at("saga", { face_content: saga }))).toBe("rebake");
    expect(classifyForSweep(at("m15", { face_content: saga }))).toBe("stamp");
  });

  it("re-bakes a listed set's Keyrune glyph on a printed-size template (4.46), and nothing else of the symbol", async () => {
    const { V36_PRINTED_SYMBOL_TEMPLATES } = await import("@/lib/cards/layout-version");
    // (Pinned at v36: v37 re-bakes every nyx card on its own.)
    const classifyForSweep = await sweepAt(36);
    for (const t of ALL) {
      const printed = V36_PRINTED_SYMBOL_TEMPLATES.includes(t);
      const whole = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"].includes(t);
      expect(classifyForSweep(at(t, { set_icon_code: "neo" })), `${t} neo`).toBe(printed || whole ? "rebake" : "stamp");
      // Case and the "ss-" prefix resolve as the renderers do.
      expect(classifyForSweep(at(t, { set_icon_code: "SS-DOM" })), `${t} dom`).toBe(printed || whole ? "rebake" : "stamp");
      // WAR / ZNR / BFZ stay on v32's fit (their print's size is its px).
      for (const code of ["war", "znr", "bfz", "xln", "zzz9"]) {
        expect(classifyForSweep(at(t, { set_icon_code: code })), `${t} ${code}`).toBe(whole ? "rebake" : "stamp");
      }
      // An alias keyrune draws with a listed set's glyph (GK1 = GRN's).
      expect(classifyForSweep(at(t, { set_icon_code: "gk1" })), `${t} gk1`).toBe(printed || whole ? "rebake" : "stamp");
      // An uploaded icon never rules the code's glyph out: the renderers drop
      // an icon they may not draw (an outside host here) and draw the glyph.
      expect(classifyForSweep(at(t, { set_icon_code: "neo", set_icon_url: "https://x/i.png" })), `${t} icon`).toBe(
        printed || whole ? "rebake" : "stamp",
      );
      // …and a drawable one (it wins; the re-bake draws the same pixels) is
      // judged the same way — which host is drawable is the deployment's.
      const stored = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/set-covers/00000000-0000-4000-8000-000000000000/icon.png";
      expect(classifyForSweep(at(t, { set_icon_code: "neo", set_icon_url: stored })), `${t} stored icon`).toBe(
        printed || whole ? "rebake" : "stamp",
      );
      // An icon with an unlisted code, or none, draws no listed glyph.
      expect(classifyForSweep(at(t, { set_icon_code: "war", set_icon_url: stored })), `${t} icon war`).toBe(
        whole ? "rebake" : "stamp",
      );
      expect(classifyForSweep(at(t, { set_icon_code: null, set_icon_url: stored })), `${t} icon only`).toBe(
        whole ? "rebake" : "stamp",
      );
    }
    // The full-art basics keep 4.39's glyph size.
    for (const t of ["m15fullartland", "fullartland"]) expect(V36_PRINTED_SYMBOL_TEMPLATES).not.toContain(t);
  });

  it("answers conservatively (affected) for a row missing a column it reads", async () => {
    const { VERSION_SCOPES } = await import("@/lib/cards/layout-version");
    const v36 = VERSION_SCOPES[36];
    expect(v36({ ...at("lotr"), frame_style: undefined })).toBe(true);
    for (const column of ["set_icon_code", "rules_text", "face_content", "back_face"]) {
      expect(v36({ ...at("lotr"), [column]: undefined }), column).toBe(true);
    }
    // The icon column is never read (an icon never rules the glyph out).
    expect(v36({ ...at("lotr"), set_icon_url: undefined })).toBe(false);
    for (const column of ["card_type", "supertype", "subtypes", "title"]) {
      expect(v36({ ...at("m15", { rules_text: "{T}: Draw." }), [column]: undefined }), column).toBe(true);
      expect(v36({ ...at("m15"), [column]: undefined }), `${column} no pip`).toBe(false);
    }
    expect(v36({ frame_style: { template: "m15pw" } })).toBe(true);
  });

  it("keeps the keyrune tables out of the module (client code imports it)", () => {
    const source = readFileSync(join(process.cwd(), "lib/cards/layout-version.ts"), "utf8");
    expect(source).not.toMatch(/from "@\/lib\/cards\/(set-symbol-size|set-symbol-prints|keyrune-metrics)"/);
  });

  it("finds a pip exactly where the rules tokenizer draws one", async () => {
    const { v36HasPip } = await import("@/lib/cards/layout-version");
    const { tokenizeRulesText } = await import("@/lib/cards/rules-text");
    const texts = [
      "{T}: Add {G}.",
      "Flying",
      "Kicker {2}{R}",
      "Equip {1}",
      "({T}: Add {C}.)",
      "Odd { } braces",
      "{",
      "}{",
      "{W/U}",
      "{2/B} and {G/P}",
      "{E}{E}",
      "{Q}, untap",
      "{x}",
      "Landfall — {T}: Draw.",
      "no {braces here",
      "",
      "{ T }",
    ];
    for (const text of texts) {
      const drawn = tokenizeRulesText(text).some((p) => p.some((item) => item.t === "m"));
      expect(v36HasPip(text), text).toBe(drawn);
    }
    expect(v36HasPip(null)).toBe(false);
  });

  it("is verification-neutral: no frame tick goes stale, the walkers' included (owner round 18)", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    // The owner signed 4.47's walker symbolRect move off on the round-18
    // sheet, as v32's m15pw costRect move: no re-tick.
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(36);
    expect(VERIFICATION_SCOPED_VERSIONS[36]).toEqual([]);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(35, t, VERIFICATION_SCOPED_VERSIONS, 36, regular), t).toBe(false);
    }
    // …while every walker card still owes the bake (the sweep).
    const classifyForSweep = await sweepAt(36);
    for (const t of ["m15pw", "m15borderlesspw", "m15borderlesspwtall"]) {
      expect(classifyForSweep(at(t)), t).toBe("rebake");
    }
  });
});

describe("v37 — nyx's darker type bar and text box (TODO 4.17e)", () => {
  const png = "https://x/y.png";
  /** A v36 bake. Its columns default to UNTOUCHED_SINCE_V22 (a blue one-word
   *  sorcery with no text, set icon or code), so only v37 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 36,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V37 = { current: 37 } as const;

  it("is a sweep, never a badge, scoped to the nyx template", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(37);
    expect(lv.rolloutPolicy(37)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 37)).toBe(37);
    expect(lv.latestOptInVersion()).toBe(22);
    // A master replacement: template-scoped (as v30's fullartland), no card
    // predicate — a template-only caller gets the same answer.
    expect(lv.VERSION_SCOPES[37]).toBeUndefined();
    expect(ALL).toContain("nyx");
    for (const t of ALL) expect(isRenderStale(36, t, undefined, 37), t).toBe(t === "nyx");
  });

  it("re-bakes every nyx card — art or none, any finish, any text — and stamps every other template", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(37);
    for (const t of ALL) {
      const nyx = t === "nyx";
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(nyx ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V37), t).toBe(nyx);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V37), t).toBe(false);
    }
    // The bar and box draw over the ground too, so a card without art re-bakes.
    for (const over of [
      { art_url: null },
      { art_url: "https://x/a.png", rules_text: "Flying" },
      { frame_style: { template: "nyx", finish: "foil" } },
      { set_icon_code: "war" },
    ]) {
      expect(classifyForSweep(at("nyx", over)), JSON.stringify(over)).toBe("rebake");
    }
    // A {} frame_style draws m15, which v37 leaves alone.
    expect(classifyForSweep({ ...at("m15"), frame_style: {} })).toBe("stamp");
    expect(classifyForSweep(at("nyx", { layout_version: 37 }))).toBe("current");
  });

  it("is verification-neutral: nyx's black moves no slot, and no tick goes stale", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(37);
    expect(VERIFICATION_SCOPED_VERSIONS[37]).toEqual([]);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(36, t, VERIFICATION_SCOPED_VERSIONS, 37, regular), t).toBe(false);
    }
    // The profile is v35's: only the masters changed.
    expect(getFrameProfile("nyx").artSlot).toEqual({ topPct: 11.2, leftPct: 6, widthPct: 88, heightPct: 81.8 });
  });
});

describe("v38 — the portrait layouts re-sourced from Card Conjurer (TODO 4.21a)", () => {
  const png = "https://x/y.png";
  /** A v37 bake. Its columns default to UNTOUCHED_SINCE_V22 (a blue one-word
   *  sorcery with no text, set icon or code), so only v38 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 37,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V38 = { current: 38 } as const;
  const TRIO = ["adventure", "aftermath", "flip"];

  it("is a sweep, never a badge, scoped to adventure, aftermath and flip — frozen as a literal", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(38);
    expect(lv.rolloutPolicy(38)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 38)).toBe(38);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V38_PORTRAIT_LAYOUT_TEMPLATES].sort()).toEqual(TRIO);
    // A master and slot replacement: template-scoped (as v30's fullartland
    // and v37's nyx), no card predicate — a template-only caller gets the
    // same answer.
    expect(lv.VERSION_SCOPES[38]).toBeUndefined();
    for (const t of TRIO) expect(ALL).toContain(t);
    for (const t of ALL) expect(isRenderStale(37, t, undefined, 38), t).toBe(TRIO.includes(t));
  });

  it("re-bakes every card on the three — art or none, any finish, a half with or without a P/T — and stamps every other template", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(38);
    for (const t of ALL) {
      const trio = TRIO.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(trio ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V38), t).toBe(trio);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V38), t).toBe(false);
    }
    // The masters and every slot move, so a card without art re-bakes, and
    // so does one whose halves print no P/T.
    for (const [t, over] of [
      ["flip", { art_url: null }],
      ["flip", { back_face: { title: "Dokai", card_type: "creature", power: "3", toughness: "3" } }],
      ["flip", { back_face: { title: "Essence", card_type: "enchantment" } }],
      ["adventure", { art_url: "https://x/a.png", back_face: { title: "Stomp", card_type: "instant", rules_text: "Stomp deals 2 damage to any target." } }],
      ["aftermath", { frame_style: { template: "aftermath", finish: "foil" } }],
      ["adventure", { set_icon_code: "eld" }],
    ] as const) {
      expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe("rebake");
    }
    // A {} frame_style draws m15, which v38 leaves alone; 4.21b / 4.21c's
    // templates (split, battle, saga) wait for their own bumps.
    expect(classifyForSweep({ ...at("m15"), frame_style: {} })).toBe("stamp");
    for (const t of ["split", "battle", "saga"]) expect(classifyForSweep(at(t)), t).toBe("stamp");
    expect(classifyForSweep(at("flip", { layout_version: 38 }))).toBe("current");
  });

  it("is NOT verification-neutral: the three templates' slots move (no tick exists to stale today), every other template's ticks stay fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(38);
    expect([...VERIFICATION_SCOPED_VERSIONS[38]].sort()).toEqual(TRIO);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(37, t, VERIFICATION_SCOPED_VERSIONS, 38, regular), t).toBe(TRIO.includes(t));
    }
    // The profiles moved onto Card Conjurer's packs: flip's art slot is
    // packFlip.js's window + 0.1 % (its bottom 7 px higher since v39's
    // re-cut: 33.25 → 32.91 %H), adventure's pinned (design D4),
    // aftermath's windows + 0.1 %.
    expect(getFrameProfile("flip").artSlot).toEqual({ topPct: 29.57, leftPct: 7.57, widthPct: 84.87, heightPct: 32.91 });
    expect(getFrameProfile("adventure").artSlot).toEqual({ topPct: 11.19, leftPct: 7.57, widthPct: 84.87, heightPct: 44.44 });
    expect(getFrameProfile("aftermath").artSlot).toEqual({ topPct: 11.19, leftPct: 7.57, widthPct: 84.87, heightPct: 22.44 });
    expect(getFrameProfile("aftermath").secondFace?.artSlot).toEqual({ topPct: 63.62, leftPct: 44.63, widthPct: 49.41, heightPct: 20.33 });
  });
});

// TODO 3.26 review: the share composite keeps its old clip over a bake from
// before v31 (a square bake with the frame's own corner) until the sweep.
describe("isRoundBake", () => {
  it("is true from v31 on; an older or a null stamp may be a square bake", async () => {
    const { ROUND_BAKE_LAYOUT_VERSION, isRoundBake } = await import("@/lib/cards/layout-version");
    expect(ROUND_BAKE_LAYOUT_VERSION).toBe(31);
    expect(isRoundBake(31)).toBe(true);
    expect(isRoundBake(32)).toBe(true);
    expect(isRoundBake(30)).toBe(false);
    expect(isRoundBake(null)).toBe(false);
    expect(isRoundBake(undefined)).toBe(false);
  });
});

describe("v39 — flip's lower half and aftermath's cost onto the prints (TODO 4.21a follow-up)", () => {
  const png = "https://x/y.png";
  /** A v38 bake. Its columns default to UNTOUCHED_SINCE_V22, so only v39 can
   *  be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 38,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V39 = { current: 39 } as const;
  const PAIR = ["aftermath", "flip"];

  it("is a sweep, never a badge, scoped to aftermath and flip — frozen as a literal", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(39);
    expect(lv.VERSION_ROLLOUT[39]).toBe("sweep");
    expect(lv.rolloutPolicy(39)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 39)).toBe(39);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V39_FLIP_AFTERMATH_TEMPLATES].sort()).toEqual(PAIR);
    // A master re-cut and a slot move: template-scoped, no card predicate.
    expect(lv.VERSION_SCOPES[39]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(38, t, undefined, 39), t).toBe(PAIR.includes(t));
    // Adventure (v38's third) is untouched: its cards stamp, never re-bake.
    expect(isRenderStale(38, "adventure", undefined, 39)).toBe(false);
  });

  it("re-bakes every card on the two — art or none, any finish, a half with or without a P/T — and stamps every other template", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(39);
    for (const t of ALL) {
      const pair = PAIR.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(pair ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V39), t).toBe(pair);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V39), t).toBe(false);
    }
    for (const [t, over] of [
      ["flip", { art_url: null }],
      ["flip", { back_face: { title: "Dokai", card_type: "creature", power: "3", toughness: "3" } }],
      ["flip", { back_face: { title: "Essence", card_type: "enchantment" } }],
      ["flip", { frame_style: { template: "flip", finish: "foil" } }],
      ["aftermath", { cost: "" }],
      ["aftermath", { frame_style: { template: "aftermath", finish: "etched" } }],
    ] as const) {
      expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe("rebake");
    }
    expect(classifyForSweep(at("adventure"))).toBe("stamp");
    expect(classifyForSweep(at("flip", { layout_version: 39 }))).toBe("current");
  });

  it("is NOT verification-neutral (a master and slots move); no tick exists on either to stale, every other template's ticks stay fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(39);
    expect([...VERIFICATION_SCOPED_VERSIONS[39]].sort()).toEqual(PAIR);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(38, t, VERIFICATION_SCOPED_VERSIONS, 39, regular), t).toBe(PAIR.includes(t));
    }
    // What moved: flip's art slot ends at the re-cut window (1312.1 px) and
    // its upside-down rules rect follows the text box's top edge; aftermath's
    // cost runs to 92.3 %W, 8.6 px higher. Adventure's profile is v38's.
    expect(getFrameProfile("flip").artSlot).toEqual({ topPct: 29.57, leftPct: 7.57, widthPct: 84.87, heightPct: 32.91 });
    expect(getFrameProfile("flip").secondFace?.rules.rect).toEqual({ topPct: 69.86, leftPct: 8.6, widthPct: 82.8, heightPct: 12.24 });
    expect(getFrameProfile("aftermath").title.rect).toEqual({ topPct: 5.7, leftPct: 8.5, widthPct: 83.8, heightPct: 4.4 });
    expect(getFrameProfile("aftermath").costDy).toBeCloseTo(-8.6 / 1500, 9);
    expect(getFrameProfile("adventure").artSlot).toEqual({ topPct: 11.19, leftPct: 7.57, widthPct: 84.87, heightPct: 44.44 });
  });
});

describe("v40 — the modal backs' flipside strip toned onto the prints (TODO 5.1d)", () => {
  const png = "https://x/y.png";
  /** A v39 bake. Its columns default to UNTOUCHED_SINCE_V22, so only v40 can
   *  be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 39,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V40 = { current: 40 } as const;
  /** The four modal faces (the toned strips) and the two transform FRONT
   *  bodies with the reverse-P/T tab (its digits a rules float since 5.1d). */
  const FACES = ["m15dfcfront", "m15dfclandfront", "m15mdfcback", "m15mdfcfront", "m15mdfclandback", "m15mdfclandfront"];
  /** …of which the two modal BACK bodies' masters and the two transform
   *  fronts' rules layout change (a tick there would stale). */
  const VERIFIED = ["m15dfcfront", "m15dfclandfront", "m15mdfcback", "m15mdfclandback"];

  it("is a sweep, never a badge, scoped to the four modal faces and the two transform fronts — frozen as a literal", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(40);
    expect(lv.VERSION_ROLLOUT[40]).toBe("sweep");
    expect(lv.rolloutPolicy(40)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 40)).toBe(40);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V40_TEMPLATES].sort()).toEqual(FACES);
    expect([...lv.V40_VERIFICATION_TEMPLATES].sort()).toEqual(VERIFIED);
    // A master re-cut (the strip's tone) and a layout correction (the
    // float): template-scoped, no card predicate.
    expect(lv.VERSION_SCOPES[40]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(39, t, undefined, 40), t).toBe(FACES.includes(t));
    // The transform BACK bodies and v39's pair are untouched: their cards stamp.
    for (const t of ["m15dfcback", "m15dfcbackleft", "m15dfclandback", "flip", "aftermath", "m15"]) expect(isRenderStale(39, t, undefined, 40), t).toBe(false);
  });

  it("re-bakes every card on the modal faces and the transform fronts — art or none, any finish, a back with or without a cost — and stamps every other template", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(40);
    for (const t of ALL) {
      const face = FACES.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(face ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V40), t).toBe(face);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V40), t).toBe(false);
    }
    for (const [t, over] of [
      ["m15mdfcfront", { art_url: null }],
      ["m15mdfcfront", { back_face: { title: "Echoing Equation", cost: "{3}{U}{U}", card_type: "sorcery", frame_style: { template: "m15mdfcback" }, color_identity: ["blue"] } }],
      ["m15mdfclandfront", { back_face: { title: "Grimclimb Pathway", card_type: "land", frame_style: { template: "m15mdfclandback" }, color_identity: ["black"] } }],
      ["m15mdfcfront", { frame_style: { template: "m15mdfcfront", finish: "foil" } }],
    ] as const) {
      expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe("rebake");
    }
    expect(classifyForSweep(at("m15dfcback"))).toBe("stamp");
    expect(classifyForSweep(at("m15dfcfront", { back_face: { title: "Ormendahl", card_type: "creature", power: "9", toughness: "7", frame_style: { template: "m15dfcback" }, color_identity: ["black"] } }))).toBe("rebake");
    expect(classifyForSweep(at("m15mdfcfront", { layout_version: 40 }))).toBe("current");
  });

  it("is NOT verification-neutral on the two modal back bodies (their masters change) and the two transform fronts (their rules layout does); the modal fronts' ticks and every other template's stay fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(40);
    expect([...VERIFICATION_SCOPED_VERSIONS[40]].sort()).toEqual(VERIFIED);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(39, t, VERIFICATION_SCOPED_VERSIONS, 40, regular), t).toBe(VERIFIED.includes(t));
    }
    // No slot moves: the modal profiles' strip slots are 5.1b's.
    expect(getFrameProfile("m15mdfcback").flipside?.word.rect).toEqual({ leftPct: 6.8, topPct: 89.2, widthPct: 36.4, heightPct: 3.91 });
    expect(getFrameProfile("m15mdfcback").flipside?.keepOut).toEqual({ leftPct: 3.0, topPct: 88.67, widthPct: 43.8, heightPct: 4.43 });
  });
});

describe("v41 — the modal flipside strip rider (TODO 5.1c)", () => {
  const png = "https://x/y.png";
  /** A v40 bake: only v41 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 40,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V41 = { current: 41 } as const;
  /** The four modal faces: the rider is declared on them alone. */
  const FACES = ["m15mdfcback", "m15mdfcfront", "m15mdfclandback", "m15mdfclandfront"];

  it("is a sweep, never a badge, scoped to the four modal faces — frozen as a literal; every other v40 card stamps", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(41);
    expect(lv.VERSION_ROLLOUT[41]).toBe("sweep");
    expect(lv.rolloutPolicy(41)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 41)).toBe(41);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V41_TEMPLATES].sort()).toEqual(FACES);
    expect(lv.VERSION_SCOPES[41]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(40, t, undefined, 41), t).toBe(FACES.includes(t));
    const { hasNewerLook, hasPendingCorrection } = lv;
    const classifyForSweep = await sweepAt(41);
    for (const t of ALL) {
      const face = FACES.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(face ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V41), t).toBe(face);
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V41), t).toBe(false);
    }
    expect(classifyForSweep(at("m15mdfcfront", { layout_version: 41 }))).toBe("current");
  });

  it("is NOT verification-neutral: every one of the four faces has references whose compare render gains the rider (the spell backs' STX cards, the land fronts' pathways, the front's MH3 `m`, the land back's pathway alternates), so a tick made on a modal face before v41 is kept but stale; every other template's stays fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(41);
    expect([...VERIFICATION_SCOPED_VERSIONS[41]].sort()).toEqual(FACES);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(40, t, VERIFICATION_SCOPED_VERSIONS, 41, regular), t).toBe(FACES.includes(t));
    }
    const tick = { verified: true, verifiedLayoutVersion: 40, verifiedOverrideHash: "h" } as const;
    expect(verificationState(tick, "m15mdfcback", "h", 41).stale).toBe(true);
    expect(verificationState(tick, "m15mdfclandfront", "h", 41).stale).toBe(true);
    expect(verificationState(tick, "m15", "h", 41).stale).toBe(false);
    expect(verificationState(tick, "m15dfcfront", "h", 41).stale).toBe(false);
    expect(verificationState({ ...tick, verifiedLayoutVersion: 41 }, "m15mdfcback", "h", 41).stale).toBe(false);
    // Flagged, never dropped: the row stays verified (what the creator's
    // picker reads), with the reason the checklist prints.
    const stale = verificationState(tick, "m15mdfcfront", "h", 41);
    expect(stale).toMatchObject({ verified: true, stale: true, legacy: false });
    expect(stale.reasons).toEqual(["the renderer changed since layout v40 (now v41)"]);
    expect(verificationState(tick, "m15mdfclandback", "h", 41)).toMatchObject({ verified: true, stale: true });
    // No slot moves: the modal profiles' strip slots are 5.1b's; the rider's
    // slot is the piece's box, inside the painted strip's keep-out.
    expect(getFrameProfile("m15mdfcback").flipside?.keepOut).toEqual({ leftPct: 3.0, topPct: 88.67, widthPct: 43.8, heightPct: 4.43 });
    expect(getFrameProfile("m15mdfcback").overlays?.find((o) => o.anatomy === "mdfcStrip")?.rect).toEqual({ leftPct: 44 / 15, topPct: 1866 / 21, widthPct: 658 / 15, heightPct: 90 / 21 });
  });
});

// The saga's bump is addressed by its constant, never by its number: it was
// built as 42 beside 4.21b's split and battle, and whichever merges second
// takes the next number (lib/cards/layout-version.ts SAGA_RAIL_LAYOUT_VERSION).
describe("the saga rebuilt from Card Conjurer (TODO 4.21c) — its bump", () => {
  const png = "https://x/y.png";
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];

  it("is ONE version in one constant: a sweep, never a badge, scoped to `saga` alone — every other card stamps", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const V = lv.SAGA_RAIL_LAYOUT_VERSION;
    expect(Number.isInteger(V)).toBe(true);
    expect(V).toBeGreaterThan(41);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    // Frozen as a literal, and nothing but the template list scopes it: a
    // saga with no art, no text or no chapters re-bakes too (its master and
    // its type line change).
    expect([...lv.SAGA_RAIL_TEMPLATES]).toEqual(["saga"]);
    expect(lv.VERSION_SCOPES[V]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(t === "saga");

    /** A bake stamped just before the bump: only it can be pending. */
    const at = (template: string, over: Record<string, unknown> = {}) => ({
      ...UNTOUCHED_SINCE_V22,
      layout_version: V - 1,
      rendered_image_url: png,
      frame_style: { template, finish: "regular" },
      ...over,
    });
    const classifyForSweep = await sweepAt(V);
    for (const t of ALL) {
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(t === "saga" ? "rebake" : "stamp");
      expect(lv.hasPendingCorrection(row, { current: V }), t).toBe(t === "saga");
      // Never a badge: no owner is asked to accept a correction.
      expect(lv.hasNewerLook({ ...row, visibility: "public" }, { current: V }), t).toBe(false);
    }
    // Every stored saga owes it, whatever it holds: production's four (no
    // reminder, gold and blue), one with no art, one with no text, a foil.
    for (const over of [
      { art_url: null },
      { rules_text: null, face_content: null },
      { face_content: { saga: { intro: null, chapters: [{ marker: "I", text: "Draw a card." }] } } },
      { frame_style: { template: "saga", finish: "foil" } },
      { color_identity: ["blue"] },
    ]) {
      expect(classifyForSweep(at("saga", over)), JSON.stringify(over)).toBe("rebake");
    }
    expect(classifyForSweep(at("saga", { layout_version: V }))).toBe("current");
    // A saga baked at production's v41 owes it as well.
    expect(classifyForSweep(at("saga", { layout_version: 41 }))).toBe("rebake");
    expect(classifyForSweep(at("m15pw", { layout_version: 41 }))).not.toBe("rebake");
  });

  it("is NOT verification-neutral: the masters, the art slot, the type line and the rail move — a saga tick made before it is kept and flagged, every other template's stays fresh", async () => {
    const { SAGA_RAIL_LAYOUT_VERSION: V, VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect([...VERIFICATION_SCOPED_VERSIONS[V]]).toEqual(["saga"]);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(V - 1, t, VERIFICATION_SCOPED_VERSIONS, V, regular), t).toBe(t === "saga");
    }
    // Production's seven saga ticks were made at v33–v41.
    const tick = { verified: true, verifiedLayoutVersion: 41, verifiedOverrideHash: "h" } as const;
    const stale = verificationState(tick, "saga", "h", V);
    // Flagged, never dropped: the row stays verified (what the creator's
    // picker reads), with the reason the checklist prints.
    expect(stale).toMatchObject({ verified: true, stale: true, legacy: false });
    expect(stale.reasons).toEqual([`the renderer changed since layout v41 (now v${V})`]);
    expect(verificationState({ ...tick, verifiedLayoutVersion: V }, "saga", "h", V).stale).toBe(false);
    for (const t of ["m15", "m15pw", "adventure", "flip", "aftermath", "m15mdfcback"]) {
      expect(verificationState(tick, t, "h", V).stale, t).toBe(false);
    }
    // What moved, on the profile: the art slot onto the CC masters' window,
    // the type line's left edge, the rail's column.
    const saga = getFrameProfile("saga");
    expect(saga.artSlot).toEqual({ topPct: 11.19, leftPct: 50.03, widthPct: 42.4, heightPct: 72.68 });
    expect(saga.type.rect.leftPct).toBe(8.5);
    expect(saga.chapters?.rect).toEqual({ topPct: 11.29, leftPct: 13.53, widthPct: 35, heightPct: 72.47 });
    expect(saga.chapters?.rowsTopPct).toBe(29.57);
  });
});

describe("v43 — the landscape layouts re-sourced from Card Conjurer (TODO 4.21b)", () => {
  const png = "https://x/y.png";
  /** A v42 bake: only v43 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 42,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V43 = { current: 43 } as const;
  const PAIR = ["battle", "split"];

  it("is a sweep, never a badge, scoped to battle and split — frozen as a literal", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(43);
    expect(lv.VERSION_ROLLOUT[43]).toBe("sweep");
    expect(lv.rolloutPolicy(43)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 43)).toBe(43);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V43_LANDSCAPE_LAYOUT_TEMPLATES].sort()).toEqual(PAIR);
    // New masters, art slots and text slots: template-scoped, no card
    // predicate — a battle with no defense and a split with no second half
    // change too.
    expect(lv.VERSION_SCOPES[43]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(42, t, undefined, 43), t).toBe(PAIR.includes(t));
    // The saga (4.21c) and the portrait layouts (v38 / v39) are untouched.
    for (const t of ["saga", "adventure", "aftermath", "flip", "m15"]) expect(isRenderStale(42, t, undefined, 43), t).toBe(false);
  });

  it("re-bakes every card on the two — art or none, any finish, a defense or none, a right half or none — and stamps every other template", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(43);
    for (const t of ALL) {
      const pair = PAIR.includes(t);
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(pair ? "rebake" : "stamp");
      expect(hasPendingCorrection(row, AT_V43), t).toBe(pair);
      // A correction: an owner never sees a badge for it.
      expect(hasNewerLook({ ...row, visibility: "public" }, AT_V43), t).toBe(false);
    }
    for (const [t, over] of [
      ["battle", { art_url: null }],
      ["battle", { card_type: "battle", defense: "5" }],
      ["battle", { card_type: "battle", defense: null }],
      ["battle", { frame_style: { template: "battle", finish: "foil" } }],
      ["battle", { color_identity: [] }],
      ["split", { art_url: null }],
      ["split", { back_face: { title: "Furious", card_type: "sorcery", cost: "{3}{R}{R}" } }],
      ["split", { back_face: null }],
      ["split", { frame_style: { template: "split", finish: "etched" } }],
    ] as const) {
      expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe("rebake");
    }
    expect(classifyForSweep(at("saga"))).toBe("stamp");
    expect(classifyForSweep(at("battle", { layout_version: 43 }))).toBe("current");
    expect(classifyForSweep(at("split", { layout_version: 43 }))).toBe("current");
  });

  it("is NOT verification-neutral (masters and every slot move); neither template has a tick to stale, every other template's ticks stay fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(43);
    expect([...VERIFICATION_SCOPED_VERSIONS[43]].sort()).toEqual(PAIR);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(42, t, VERIFICATION_SCOPED_VERSIONS, 43, regular), t).toBe(PAIR.includes(t));
    }
    // A tick made on either before v43 (production has none: 0 of 7 each)
    // would be kept and flagged; one made on another template stays fresh.
    const tick = { verified: true, verifiedLayoutVersion: 42, verifiedOverrideHash: "h" } as const;
    expect(verificationState(tick, "battle", "h", 43).stale).toBe(true);
    expect(verificationState(tick, "split", "h", 43).stale).toBe(true);
    expect(verificationState(tick, "m15", "h", 43).stale).toBe(false);
    expect(verificationState(tick, "saga", "h", 43).stale).toBe(false);
    expect(verificationState(tick, "flip", "h", 43).stale).toBe(false);
    expect(verificationState({ ...tick, verifiedLayoutVersion: 43 }, "battle", "h", 43).stale).toBe(false);
    // What moved, in HD px of the 2100 × 1500 card. The battle's name starts
    // right of its icon (the MSE rect began 269 px in, under it — TODO 3.28)…
    const battle = getFrameProfile("battle");
    expect(battle.title.rect.leftPct * 21).toBeCloseTo(388, 9); // v43's 392, 4 px left onto the prints with the re-cut (TODO 4.21d)
    // (Its top rides the top block 2 px up since TODO 4.21d; the rest is v43's.)
    expect(battle.artSlot).toMatchObject({ leftPct: 7.85, widthPct: 89.4 });
    expect(battle.artSlot.topPct + battle.artSlot.heightPct).toBeCloseTo(3.88 + 91.91, 9);
    // …its defense is the value alone in the shield the master paints…
    expect(battle.defense?.paintedRect).toBeDefined();
    expect(battle.defense).not.toHaveProperty("badgeColorHex");
    expect(battle.defense?.shadowCss).toBeUndefined();
    // …and both carry the artist credit turned down the left border.
    for (const t of PAIR) {
      const p = getFrameProfile(t);
      expect(p.footerTurn, t).toBe(90);
      expect(p.footer?.rect.leftPct, t).toBeLessThan(6);
      expect(p.footer!.rect.heightPct, t).toBeGreaterThan(p.footer!.rect.widthPct * 10);
    }
    // Split's two windows are the masters' own, one half apart.
    const split = getFrameProfile("split");
    expect((split.secondFace!.artSlot!.leftPct - split.artSlot.leftPct) * 21).toBeCloseTo(967, 9);
    expect(split.artSlot.topPct).toBe(split.secondFace!.artSlot!.topPct);
  });
});

describe("v44 — the 2003 frame's artist line in the prints' ink (TODO 4.23a)", () => {
  const png = "https://x/y.png";
  /** A v43 bake: only v44 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: 43,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT_V44 = { current: 44 } as const;
  const PAIR = ["modern", "modernland"];
  /** One identity list per frame colour key. */
  const IDENTITY: Record<string, string[]> = {
    w: ["white"],
    u: ["blue"],
    b: ["black"],
    r: ["red"],
    g: ["green"],
    c: ["colorless"],
    m: ["white", "blue"],
  };

  it("is a sweep, never a badge, scoped to the 2003 pair — frozen as a literal — with a card predicate", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(44);
    expect(lv.VERSION_ROLLOUT[44]).toBe("sweep");
    expect(lv.rolloutPolicy(44)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, 44)).toBe(44);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.V44_FOOTER_INK_TEMPLATES].sort()).toEqual(PAIR);
    expect(lv.VERSION_SCOPES[44]).toBeTypeOf("function");
    // Without a card to judge by: conservative on the pair, nothing elsewhere.
    for (const t of ALL) expect(isRenderStale(43, t, undefined, 44), t).toBe(PAIR.includes(t));
  });

  it("re-bakes a `modern` card on the black master and every `modernland` card; every other card is stamped", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(44);
    for (const [key, color_identity] of Object.entries(IDENTITY)) {
      const modern = at("modern", { color_identity });
      expect(classifyForSweep(modern), `modern ${key}`).toBe(key === "b" ? "rebake" : "stamp");
      expect(hasPendingCorrection(modern, AT_V44), `modern ${key}`).toBe(key === "b");
      expect(isRenderStale(43, "modern", undefined, 44, modern), `modern ${key}`).toBe(key === "b");
      const land = at("modernland", { color_identity, card_type: "land" });
      expect(classifyForSweep(land), `modernland ${key}`).toBe("rebake");
      expect(hasPendingCorrection(land, AT_V44), `modernland ${key}`).toBe(true);
      // A correction: an owner never sees a badge for it.
      for (const row of [modern, land]) expect(hasNewerLook({ ...row, visibility: "public" }, AT_V44)).toBe(false);
    }
    // Production's stored 2003 cards (2026-10-07: gold ×4, the artifact `c`
    // ×2, green ×1) are stamped, never re-baked — with art or none, any finish.
    for (const over of [
      { color_identity: ["white", "blue"] },
      { color_identity: ["black", "red"] },
      { color_identity: ["colorless"], supertype: "Artifact" },
      { color_identity: [] },
      { color_identity: ["green"], art_url: null },
      { color_identity: ["green"], frame_style: { template: "modern", finish: "foil" } },
    ]) {
      expect(classifyForSweep(at("modern", over)), JSON.stringify(over)).toBe("stamp");
    }
    // A black card on any finish is in scope; a row that can't be judged is too.
    expect(classifyForSweep(at("modern", { color_identity: ["black"], frame_style: { template: "modern", finish: "etched" } }))).toBe("rebake");
    expect(classifyForSweep(at("modern", { color_identity: undefined }))).toBe("rebake");
    expect(classifyForSweep(at("modern", { color_identity: ["black"], frame_style: undefined }))).toBe("rebake");
    // Every other template is stamped, black cards included.
    for (const t of ALL.filter((t) => !PAIR.includes(t))) {
      expect(classifyForSweep(at(t, { color_identity: ["black"] })), t).toBe("stamp");
    }
    expect(classifyForSweep(at("modern", { color_identity: ["black"], layout_version: 44 }))).toBe("current");
    expect(classifyForSweep(at("modernland", { layout_version: 44 }))).toBe("current");
  });

  it("is verification-neutral: no slot moves, so the fourteen 2003 ticks stay fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(44);
    expect(VERIFICATION_SCOPED_VERSIONS[44]).toEqual([]);
    for (const t of ALL) {
      const black = { frame_style: { template: t, finish: "regular" }, color_identity: ["black"] };
      expect(isRenderStale(43, t, VERIFICATION_SCOPED_VERSIONS, 44, black), t).toBe(false);
    }
    // Production's 2003 ticks: `modern`/w is a legacy tick, the rest were
    // made at v33–v43.
    for (const t of PAIR) {
      for (const verifiedLayoutVersion of [33, 41, 43]) {
        const tick = { verified: true, verifiedLayoutVersion, verifiedOverrideHash: "h" } as const;
        expect(verificationState(tick, t, "h", 44), `${t} v${verifiedLayoutVersion}`).toMatchObject({ verified: true, stale: false });
      }
      // The legacy tick itself (no stamp, no hash: judged at v33).
      const legacy = { verified: true, verifiedLayoutVersion: null, verifiedOverrideHash: null } as const;
      expect(verificationState(legacy, t, "h", 44), `${t} legacy`).toMatchObject({ verified: true, stale: false, legacy: true });
    }
    // Only the footer's ink map is new on the two profiles: every rect and
    // size is where it was (the fixture test holds the rest).
    const modern = getFrameProfile("modern");
    const land = getFrameProfile("modernland");
    expect(land.footer!.rect).toEqual(modern.footer!.rect);
    expect(land.footer!.sizePct).toBe(modern.footer!.sizePct);
    expect(Object.keys(modern.footer!.inkByColorKey ?? {})).toEqual(["b"]);
    // …and, since the land's ten pair masters (TODO 4.6h), their keys too:
    // the same white, on the same brown land frame.
    const pairs = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];
    expect(Object.keys(land.footer!.inkByColorKey ?? {}).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w", ...pairs].sort());
  });
});

// The battle's re-cut is addressed by its constant, never by its number: it
// was built as 44 beside another bump (the 2003 footer ink, which merged
// first) and took the next number, 45, by changing its constant
// (lib/cards/layout-version.ts BATTLE_RECUT_LAYOUT_VERSION).
describe("the battle re-cut onto the prints (TODO 4.21d) — its bump", () => {
  const png = "https://x/y.png";
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];

  it("is ONE version in one constant: a sweep, never a badge, scoped to `battle` alone — every other card stamps", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const V = lv.BATTLE_RECUT_LAYOUT_VERSION;
    expect(Number.isInteger(V)).toBe(true);
    expect(V).toBeGreaterThan(43);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.BATTLE_RECUT_TEMPLATES]).toEqual(["battle"]);
    // Nothing but the template list scopes it: a battle with no art, no
    // text or no defense re-bakes too (its master changes).
    expect(lv.VERSION_SCOPES[V]).toBeUndefined();
    for (const t of ALL) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(t === "battle");

    /** A bake stamped just before the bump: only it can be pending. */
    const at = (template: string, over: Record<string, unknown> = {}) => ({
      ...UNTOUCHED_SINCE_V22,
      layout_version: V - 1,
      rendered_image_url: png,
      frame_style: { template, finish: "regular" },
      ...over,
    });
    const classifyForSweep = await sweepAt(V);
    for (const t of ALL) {
      const row = at(t);
      expect(classifyForSweep(row), t).toBe(t === "battle" ? "rebake" : "stamp");
      expect(lv.hasPendingCorrection(row, { current: V }), t).toBe(t === "battle");
      // Never a badge: no owner is asked to accept a correction.
      expect(lv.hasNewerLook({ ...row, visibility: "public" }, { current: V }), t).toBe(false);
    }
    for (const over of [
      { art_url: null },
      { card_type: "battle", defense: "5" },
      { card_type: "battle", defense: null },
      { rules_text: null },
      { frame_style: { template: "battle", finish: "foil" } },
      { color_identity: [] },
    ]) {
      expect(classifyForSweep(at("battle", over)), JSON.stringify(over)).toBe("rebake");
    }
    expect(classifyForSweep(at("battle", { layout_version: V }))).toBe("current");
    // Split shared v43 with the battle; this bump is not its.
    expect(classifyForSweep(at("split"))).toBe("stamp");
    expect(classifyForSweep(at("saga"))).toBe("stamp");
  });

  it("is NOT verification-neutral: the masters and every slot on the right move — a battle tick made before it would be kept and flagged, every other template's stays fresh", async () => {
    const { BATTLE_RECUT_LAYOUT_VERSION: V, VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect([...VERIFICATION_SCOPED_VERSIONS[V]]).toEqual(["battle"]);
    for (const t of ALL) {
      const regular = { frame_style: { template: t, finish: "regular" } };
      expect(isRenderStale(V - 1, t, VERIFICATION_SCOPED_VERSIONS, V, regular), t).toBe(t === "battle");
    }
    // Production has no battle tick (0 of 7: the first ticks waited for this
    // bump); one made at v43 would be kept and flagged.
    const tick = { verified: true, verifiedLayoutVersion: V - 1, verifiedOverrideHash: "h" } as const;
    const stale = verificationState(tick, "battle", "h", V);
    expect(stale).toMatchObject({ verified: true, stale: true });
    expect(stale.reasons).toEqual([`the renderer changed since layout v${V - 1} (now v${V})`]);
    expect(verificationState({ ...tick, verifiedLayoutVersion: V }, "battle", "h", V).stale).toBe(false);
    for (const t of ["split", "saga", "m15", "m15pw", "flip", "aftermath"]) expect(verificationState(tick, t, "h", V).stale, t).toBe(false);
    // What moved on the profile, HD px of the 2100 × 1500 card: the name 2 px
    // up and its cost's end 10 px right, the type line's rect and the
    // symbol 8 px right, the shield and its value 12 px right, the art
    // rect's top 2 px up.
    const battle = getFrameProfile("battle");
    expect(battle.title.rect.topPct * 15).toBeCloseTo(74, 9);
    expect((battle.title.rect.leftPct + battle.title.rect.widthPct) * 21).toBeCloseTo(1952.3, 9);
    expect((battle.type.rect.leftPct + battle.type.rect.widthPct) * 21).toBeCloseTo(1943, 9);
    expect((battle.symbolRect!.leftPct + battle.symbolRect!.widthPct) * 21).toBeCloseTo(1950, 9);
    // (The rules box keeps the pack's column.)
    expect((battle.rules.rect.leftPct + battle.rules.rect.widthPct) * 21).toBeCloseTo(1933, 9);
    expect(battle.defense!.paintedRect!.leftPct * 21).toBeCloseTo(1893, 9);
    expect(battle.artSlot.topPct * 15).toBeCloseTo(56.2, 9);
  });
});

describe("v49 — the symbols as printed: five redrawn symbols and flat rules-text pips (TODO 6.16b)", () => {
  const png = "https://x/y.png";
  const V = 49;
  /** A v48 bake (the 1993 frame's bump is behind it): only v49 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    card_type: "creature",
    title: "Probe",
    cost: "{2}{G}{G}",
    ...over,
  });
  const ALL = [...new Set([...FRAME_TEMPLATE_VALUES, ...POST_V29_TEMPLATES])];
  const AT = { current: V } as const;
  const FLAT = ["retro", "retroland", "modern", "modernland", "agclassic", "alphaland"];
  const MODAL = ["m15mdfcfront", "m15mdfclandfront", "m15mdfcback", "m15mdfclandback"];
  const REDRAWN = ["{Q}", "{S}", "{E}", "{W/P}", "{u/p}", "{G/U/P}", "{ g/w/p }", "{b/P}"];
  const PLAIN = ["{T}", "{2}", "{G}", "{X}", "{C}", "{W/U}", "{2/W}", "{20}"];

  it("is a sweep, never a badge, on ANY template — a card scope alone", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.SYMBOLS_PRINT_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    // No template list: without a card to judge by, every template is touched.
    for (const t of ALL) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(true);
  });

  it("the frozen lists are the profiles': the templates that already set a text pip flat, and the modal bodies", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect([...lv.V49_FLAT_INLINE_TEMPLATES].sort()).toEqual([...FLAT].sort());
    expect([...lv.V49_FLIPSIDE_TEMPLATES].sort()).toEqual([...MODAL].sort());
    // At the base of this bump (v48) a template drew M15's style — a shadow
    // under every text pip — unless it named a style of its own, and each
    // of those ("1997", "2003", "original") was flat already.
    // (…the 1997 frame's reprint look, TODO 4.10e, joined after with the
    // 1997 style — NEW templates, no card baked on them before v49: named
    // here, never a whole list, so a later template with an old style is
    // still checked.)
    const POST_V49_OLD_STYLED = ["retroreprint", "retrolandreprint"];
    expect(FRAME_TEMPLATE_VALUES.filter((t) => ["1997", "2003", "original"].includes(getFrameProfile(t).symbolStyle ?? "") && !POST_V49_OLD_STYLED.includes(t)).sort()).toEqual([...FLAT].sort());
    // (…the source-material frame, TODO 4.36, joined after with a style
    // of its own, "flat": M15's symbols, flat in the cost as well — a NEW
    // template, no card baked on it before v49.)
    // (…and the futureshifted pair, TODO 4.15, with "future": socketed cost
    // pips, its rules pips M15's flat ones — new templates, no card baked.)
    // (…and its textless body, TODO 4.15c.)
    const POST_V49_STYLED = ["sourcematerial", "future", "futureland", "futuretextless", "futurereprint", "futurelandreprint"];
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).symbolStyle !== undefined && !POST_V49_STYLED.includes(t) && !POST_V49_OLD_STYLED.includes(t)).sort()).toEqual([...FLAT].sort());
    // (…the borderless modal pair, TODO 5.7, joined after: no card on it.)
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).flipside && !POST_V53_FLIPSIDE.includes(t)).sort()).toEqual([...MODAL].sort());
  });

  it("the redrawn-symbol test is the renderers' own answer: exactly the symbols whose pip changed", async () => {
    const { v49HasRedrawnSymbol } = await import("@/lib/cards/layout-version");
    const { tokenize, tokenSuffix } = await import("@/components/cards/mana-cost-glyphs");
    const { manaGemSpec } = await import("@/lib/cards/mana-gem");
    const { symbolStyle, manaGlyphPx } = await import("@/lib/cards/symbol-style");
    /** The pip is anything but the plain one: a v47 disc with the font's glyph at mana-font's share, or a plain hybrid. */
    const changed = (text: string) => {
      const suffix = tokenSuffix(tokenize(text)[0])!;
      const gem = manaGemSpec(suffix, 60, symbolStyle("modern"));
      // v49's larger disc was the Phyrexian symbols' alone (frozen: v53 made the hybrids large too).
      if (/^[wubrg]p$/.test(suffix) || (/^[wubrg]{2}p$/.test(suffix) && suffix[0] !== suffix[1])) return true;
      if (gem.kind !== "solid") return false;
      return gem.bg === null || gem.flake !== undefined || gem.ink !== "#150d08" || gem.glyphPx !== manaGlyphPx(60);
    };
    for (const text of REDRAWN) {
      expect(v49HasRedrawnSymbol(text), text).toBe(true);
      expect(changed(text), text).toBe(true);
      expect(v49HasRedrawnSymbol(`Pay ${text}: Draw a card.`), text).toBe(true);
    }
    for (const text of [...PLAIN, "{C/P}", "{2/W/P}", "{21}", "{1/2}", "{CHAOS}", "Q", "{QQ}", "", "No symbols."]) {
      expect(v49HasRedrawnSymbol(text), text).toBe(false);
    }
    // Wider than the drawing in one harmless case: "{W/W/P}" (one colour
    // twice) is no symbol and draws nothing — a card holding it re-bakes to
    // the same pixels.
    expect(v49HasRedrawnSymbol("{W/W/P}")).toBe(true);
    for (const text of PLAIN) expect(changed(text), text).toBe(false);
    for (const value of [null, undefined, 7, {}]) expect(v49HasRedrawnSymbol(value)).toBe(false);
  });

  it("a redrawn symbol re-bakes the card on any template — in the cost, the text, the rows, the rail or the second face", async () => {
    const { hasNewerLook, hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(V);
    for (const t of ["m15", "lotr", "retro", "modern", "modernland", "m15pw", "saga", "m15token", "agclassic", "alphaland"]) {
      for (const symbol of REDRAWN) {
        const rows = [
          at(t, { cost: `{2}${symbol}` }),
          at(t, { rules_text: `${symbol}: Draw a card.` }),
          at(t, { back_face: { cost: symbol } }),
          at(t, { back_face: { rules_text: `Pay ${symbol}.` } }),
          at(t, { face_content: { loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }, { cost: "-2", text: `Add ${symbol}.` }] } } }),
          at(t, { face_content: { saga: { intro: `(${symbol})`, chapters: [] } } }),
          at(t, { face_content: { saga: { intro: "", chapters: [{ numerals: [1], text: `Add ${symbol}.` }] } } }),
        ];
        for (const row of rows) {
          expect(classifyForSweep(row), `${t} ${symbol}`).toBe("rebake");
          expect(hasPendingCorrection(row, AT), `${t} ${symbol}`).toBe(true);
          expect(hasNewerLook({ ...row, visibility: "public" }, AT), `${t} ${symbol}`).toBe(false);
        }
      }
    }
  });

  it("an inline pip re-bakes the card where it was shadowed, and is stamped on the templates that set it flat already", async () => {
    const classifyForSweep = await sweepAt(V);
    const texts = [
      { rules_text: "{T}: Add {G}." },
      { rules_text: "Flying\n{2}{W/U}: Scry 1." },
      { back_face: { rules_text: "{X}: Draw a card." } },
      { face_content: { loyalty: { abilities: [{ cost: "+1", text: "Add {B}{B}." }] } } },
      { face_content: { saga: { intro: "", chapters: [{ numerals: [1], text: "Add {G}." }] } } },
    ];
    for (const t of ALL) {
      for (const over of texts) {
        const want = FLAT.includes(t) && !MODAL.includes(t) ? "stamp" : "rebake";
        expect(classifyForSweep(at(t, over)), `${t} ${JSON.stringify(over)}`).toBe(want);
      }
    }
  });

  it("a card with no pip in its text is stamped: a cost of plain symbols changes nothing (the cost row keeps its shadow)", async () => {
    const { hasPendingCorrection } = await import("@/lib/cards/layout-version");
    const classifyForSweep = await sweepAt(V);
    for (const t of ALL.filter((t) => !MODAL.includes(t))) {
      for (const over of [
        {},
        { cost: "{X}{2}{W/U}{2/G}{C}{G}", rules_text: "Trample, haste" },
        { cost: null, rules_text: null },
        { rules_text: "Flying\nWhen this creature enters, draw a card.", flavor_text: "A {Q} in flavor text prints as typed." },
        { back_face: { title: "Back", cost: "{1}{G}", rules_text: "Reach" } },
        { face_content: { loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }] } } },
      ]) {
        const row = at(t, over);
        expect(classifyForSweep(row), `${t} ${JSON.stringify(over)}`).toBe("stamp");
        expect(hasPendingCorrection(row, AT), t).toBe(false);
      }
    }
    // A basic land's text is never drawn (the renderers' isBasicLand)…
    const forest = { card_type: "land", supertype: "Basic", subtypes: ["Forest"], title: "Forest", cost: null, rules_text: "{T}: Add {G}." };
    expect(classifyForSweep(at("m15land", forest))).toBe("stamp");
    // …a nonbasic land's is.
    expect(classifyForSweep(at("m15land", { ...forest, supertype: null, subtypes: [], title: "Thicket" }))).toBe("rebake");
    // Already at v49.
    expect(classifyForSweep(at("m15", { rules_text: "{T}: Add {G}.", layout_version: V }))).toBe("current");
  });

  it("every card on a modal double-faced body re-bakes (its strip sets the other face's cost as text pips)", async () => {
    const classifyForSweep = await sweepAt(V);
    for (const t of MODAL) expect(classifyForSweep(at(t, { rules_text: "Reach" })), t).toBe("rebake");
  });

  it("a row that can't be judged is affected", async () => {
    const classifyForSweep = await sweepAt(V);
    for (const column of ["frame_style", "cost", "rules_text", "face_content", "back_face"]) {
      expect(classifyForSweep(at("m15", { [column]: undefined })), column).toBe("rebake");
    }
    // The basic-land columns only matter once the text has a pip.
    expect(classifyForSweep(at("m15", { rules_text: "{T}: Add {G}.", subtypes: undefined }))).toBe("rebake");
    expect(classifyForSweep(at("m15", { rules_text: "Reach", subtypes: undefined }))).toBe("stamp");
  });

  it("is verification-neutral: no slot moves, so every tick stays fresh", async () => {
    const { VERIFICATION_NEUTRAL_VERSIONS, VERIFICATION_SCOPED_VERSIONS } = await import("@/lib/cards/layout-version");
    const { verificationState } = await import("@/lib/cards/frame-verification-state");
    expect(VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    for (const t of ALL) {
      const card = { frame_style: { template: t, finish: "regular" }, cost: "{G/P}", rules_text: "{Q}: Add {S}{E}." };
      expect(isRenderStale(V - 1, t, VERIFICATION_SCOPED_VERSIONS, V, card), t).toBe(false);
      const tick = { verified: true, verifiedLayoutVersion: V - 1, verifiedOverrideHash: "h" } as const;
      expect(verificationState(tick, t, "h", V), t).toMatchObject({ verified: true, stale: false });
    }
  });
});

describe("v51 — the art's zoom about a focal point of exactly 0 (Satori dropped a zero transform-origin)", () => {
  const png = "https://x/y.png";
  const art = "https://x/art.png";
  const V = 51;
  /** A v50 bake: only v51 can be pending. */
  const at = (over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    art_url: art,
    ...over,
  });
  const AT = { current: V } as const;

  it("is a sweep, never a badge, on ANY template — a card scope alone, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.ART_FOCAL_ZERO_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by, every template is touched.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(true);
  });

  it("re-bakes a card with art, a zoom other than 100 % and a focal point of exactly 0 across OR down — on any template", async () => {
    const sweep = await sweepAt(V);
    for (const art_position of [
      { focalX: 0, focalY: 0.5, scale: 1.3 },
      { focalX: 0.8164473684210526, focalY: 0, scale: 1.1 },
      { focalX: 0, focalY: 0, scale: 0.5 },
      { focalX: 0, focalY: 0.14473316254764385, scale: 1.0500000000000005 },
      // The renderer clamps: a focal below 0 IS 0, a zoom past 4 is 4.
      { focalX: -0.2, focalY: 0.5, scale: 9 },
      // A missing focal on the other axis is the centre.
      { focalX: 0, scale: 2 },
    ]) {
      for (const template of ["m15", "saga", "split", "retro", "m15borderless", "lotr"]) {
        const row = at({ art_position, frame_style: { template } });
        expect(sweep(row), `${template} ${JSON.stringify(art_position)}`).toBe("rebake");
        expect(sweep(row, V)).toBe("rebake");
        expect(isRenderStale(V - 1, template, undefined, V, row)).toBe(true);
      }
    }
  });

  it("stamps every other card: no zoom, no zero, no art", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const over of [
      { art_position: { focalX: 0, focalY: 0, scale: 1 } }, // a zero with no zoom: the crop was right
      { art_position: { focalX: 0.01, focalY: 0.5, scale: 1.3 } }, // near 0 is not 0
      { art_position: { focalX: 1, focalY: 1, scale: 2 } }, // 100 % was never wrong
      { art_position: { focalX: 0.5, focalY: 0.5, scale: 1.3 } },
      { art_position: {} }, // the defaults: centre, 100 %
      { art_position: null },
      { art_position: { focalX: 0, focalY: 0.5, scale: 0.2 }, art_url: null }, // no art, nothing to crop
      { art_position: { focalX: 0, focalY: 0.5 } }, // no scale = 100 %
      { art_position: { focalX: 0, focalY: 0.5, scale: "2" } }, // not a number: the renderer's default
    ]) {
      const row = at(over);
      expect(sweep(row), JSON.stringify(over)).toBe("stamp");
      expect(isRenderStale(V - 1, "lotr", undefined, V, row)).toBe(false);
      expect(lv.hasPendingCorrection(row, AT), JSON.stringify(over)).toBe(false);
      expect(lv.hasNewerLook(row, AT)).toBe(false);
    }
  });

  it("reads a BACK face's art the same way (the split's second window, a double-faced back body's bake)", async () => {
    const sweep = await sweepAt(V);
    const fine = { focalX: 0.5, focalY: 0.5, scale: 1 };
    const hit = { focalX: 0.5, focalY: 0, scale: 1.3 };
    expect(sweep(at({ art_position: fine, back_face: { art_url: art, art_position: hit } }))).toBe("rebake");
    // …with no front art at all:
    expect(sweep(at({ art_url: null, art_position: null, back_face: { art_url: art, art_position: hit } }))).toBe("rebake");
    expect(sweep(at({ art_position: fine, back_face: { art_url: art, art_position: fine } }))).toBe("stamp");
    expect(sweep(at({ art_position: fine, back_face: { art_url: null, art_position: hit } }))).toBe("stamp");
    expect(sweep(at({ art_position: fine, back_face: { title: "No art" } }))).toBe("stamp");
  });

  it("a row that doesn't carry the columns can't be judged: affected", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const missing of ["art_url", "art_position", "back_face"] as const) {
      const row = at({ art_position: { focalX: 0.5, focalY: 0.5, scale: 1 } }) as Record<string, unknown>;
      delete row[missing];
      expect(sweep(row as never), missing).toBe("rebake");
      expect(lv.hasPendingCorrection(row as never, AT), missing).toBe(true);
    }
  });

  it("is a correction of the bake only: a pending card owes the sweep and is never badged", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const row = at({ art_position: { focalX: 0, focalY: 0.5, scale: 1.3 } });
    expect(lv.hasPendingCorrection(row, AT)).toBe(true);
    expect(lv.hasNewerLook(row, AT)).toBe(false);
  });
});

describe("v52 — a name's room before a detached cost of Phyrexian symbols (TODO 6.16d)", () => {
  const png = "https://x/y.png";
  const V = 52;
  const DETACHED = ["modern", "m15pw", "m15borderlesspw", "m15borderlesspwtall"];
  /** A v51 bake: only v52 can be pending. */
  const at = (template: string, cost: string | null, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    card_type: template === "modern" ? "creature" : "planeswalker",
    title: "Elesh Norn, Grand Cenobite of the Machine Orthodoxy",
    cost,
    ...over,
  });
  const AT = { current: V } as const;
  const LARGER = ["{W/P}", "{u/p}", "{G/U/P}", "{ r/p }", "{b/G/p}", "{2}{R/P}{R/P}", "{X}{G/W/P}", "{WP}", "{1}{ rp }{R}", "{GPx}"];
  const PLAIN = ["{2}{R}{R}", "{W/U}{2/W}", "{X}{C}{S}", "{Q}{E}{T}", "{C/P}", "{G/G/P}", "{P}", "{W / P}", "{PW}", "{CP}", "{GUP}", "WP", "2RR", "", null];

  it("is a sweep, never a badge, scoped to the detached-cost templates AND to the card, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by: the four templates are touched, no other.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(DETACHED.includes(t));
  });

  it("the frozen list is the profiles': every template that draws its cost in a box of its own", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect([...lv.V52_DETACHED_COST_TEMPLATES].sort()).toEqual([...DETACHED].sort());
    expect(
      FRAME_TEMPLATE_VALUES.filter((t) => {
        const p = getFrameProfile(t);
        // (A cost box off the name's rows takes none of its room — the
        // OTJ Breaking News masthead, TODO 4.11 wave 2: costRectSharesTitleRows.)
        // (The MH2 sketch walker, a 4.67 follow-up, was BORN with the
        // walker's box — a new template, no bump.)
        // (…and the walker double-faced bodies, TODO 5.13b / 5.13c, the
        // tall walker, TODO 4.7's, and the extended-art walker, TODO 4.5b
        // b2: born with it too.)
        return Boolean(p.costRect) && !p.hideCost && costRectSharesTitleRows(p) && t !== "mh2sketchpw" && !WALKER_DFC_BODIES.includes(t) && t !== "m15pwtall" && t !== "extendedartpw";
      }).sort(),
    ).toEqual([...DETACHED].sort());
    // No second face draws its cost in a detached box: the front's cost alone is read.
    for (const t of FRAME_TEMPLATE_VALUES) expect(getFrameProfile(t).secondFace && "costRect" in getFrameProfile(t).secondFace!, t).toBeFalsy();
  });

  it("the frozen symbol test is pipScale's as it stood at v52: a Phyrexian symbol's larger disc, as the tokenizer reads the cost", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const { tokenize, tokenSuffix } = await import("@/components/cards/mana-cost-glyphs");
    // v52's pipScale ≠ 1: the Phyrexian symbols, one colour or two (v53 made every split disc large).
    const v52Larger = (suffix: string) => /^[wubrg]p$/.test(suffix) || (/^[wubrg]{2}p$/.test(suffix) && suffix[0] !== suffix[1]);
    const larger = (cost: string) => tokenize(cost).some((t) => v52Larger(tokenSuffix(t) ?? ""));
    const letters = ["W", "U", "B", "R", "G", "C", "P", "X", "2", "S", "Q", "E", "T"];
    const inners = [...letters];
    for (const a of letters) for (const b of letters) inners.push(`${a}/${b}`);
    for (const a of ["W", "U", "G", "C", "2"]) for (const b of ["W", "U", "G", "C"]) inners.push(`${a}/${b}/P`);
    // A cost typed by hand without the slash: an unknown symbol keeps its
    // first two letters, and "wp" IS the Phyrexian symbol's suffix — the
    // larger disc ({WP}, {WPX}, {WP/U}); {PW}, {GUP}, {W P} are plain.
    for (const a of letters) for (const b of letters) inners.push(`${a}${b}`, `${a}${b}X`, `${a}${b}/U`, `${a} ${b}`, `${a}${b} 3`);
    inners.push("GUP", "WUP", "W/P/U", "P/W", "W/ P", "W /P", "WP/P", "2/W/P");
    for (const inner of inners) {
      for (const cost of [`{${inner}}`, `{${inner.toLowerCase()}}`, `{ ${inner} }`, `{1}{${inner}}{R}`, inner]) {
        expect(lv.v52HasLargerDisc(cost), cost).toBe(larger(cost));
      }
    }
    for (const cost of LARGER) expect(lv.v52HasLargerDisc(cost), cost).toBe(true);
    for (const cost of PLAIN) expect(lv.v52HasLargerDisc(cost), String(cost)).toBe(false);
  });

  it("re-bakes a card on a detached-cost template whose cost holds a Phyrexian symbol", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const template of DETACHED) {
      for (const cost of LARGER) {
        const row = at(template, cost);
        expect(sweep(row), `${template} ${cost}`).toBe("rebake");
        expect(sweep(row, V)).toBe("rebake");
        expect(isRenderStale(V - 1, template, undefined, V, row)).toBe(true);
        expect(lv.hasPendingCorrection(row, AT)).toBe(true);
        expect(lv.hasNewerLook(row, AT)).toBe(false);
      }
    }
  });

  it("stamps every other card: a plain cost on the four, any cost on every other template", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const template of DETACHED) {
      for (const cost of PLAIN) {
        const row = at(template, cost);
        expect(sweep(row), `${template} ${cost}`).toBe("stamp");
        expect(lv.hasPendingCorrection(row, AT)).toBe(false);
        expect(lv.hasNewerLook(row, AT)).toBe(false);
      }
      // A Phyrexian symbol in the TEXT, or in a back face's cost, moves no name.
      expect(sweep(at(template, "{2}{R}", { rules_text: "{R/P}: Draw a card.", back_face: { title: "Back", cost: "{R/P}{R/P}" } }))).toBe("stamp");
    }
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (DETACHED.includes(template)) continue;
      for (const cost of LARGER) {
        const row = at(template, cost, { card_type: "creature" });
        expect(sweep(row), `${template} ${cost}`).toBe("stamp");
        expect(isRenderStale(V - 1, template, undefined, V, row), template).toBe(false);
      }
    }
    // `modernland` shares the box but hides its cost; a {} frame_style draws m15.
    expect(sweep(at("modernland", "{R/P}{R/P}{R/P}", { card_type: "land" }))).toBe("stamp");
    expect(sweep(at("m15", "{R/P}", { frame_style: {} }))).toBe("stamp");
  });

  it("a row that doesn't carry the cost can't be judged: affected on the four, stamped elsewhere", async () => {
    const sweep = await sweepAt(V);
    for (const template of [...DETACHED, "m15", "lotr"]) {
      const row = at(template, "{2}{R}") as Record<string, unknown>;
      delete row.cost;
      expect(sweep(row as never), template).toBe(DETACHED.includes(template) ? "rebake" : "stamp");
    }
  });

  it("an older bake owes v52 only on the four: a v50 card with a plain cost and centred art is stamped", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const plain = at(template, "{2}{R}", { layout_version: 50, card_type: "creature", title: "Worm", art_position: null });
      expect(sweep(plain), template).toBe("stamp");
      expect(lv.hasPendingCorrection(plain, AT), template).toBe(false);
    }
    expect(sweep(at("m15pw", "{1}{R/P}", { layout_version: 50, art_position: null }))).toBe("rebake");
  });
});

describe("v53 — the large pips as printed (TODO 3.21, owner round 49)", () => {
  const png = "https://x/y.png";
  const V = 53;
  /** A v52 bake: only v53 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    card_type: "creature",
    title: "Worm",
    cost: "{2}{R}",
    rules_text: "Trample",
    face_content: null,
    back_face: null,
    ...over,
  });
  const AT = { current: V } as const;
  const SPLIT = ["{W/U}", "{u/w}", "{2/W}", "{ 2/g }", "{B/R}{B/R}", "{WU}", "{2W}", "{cw}", "{WUP}", "{1}{G/W}{W}"];
  const PHYREXIAN = ["{W/P}", "{u/p}", "{G/U/P}", "{ r/p }", "{WP}", "{2}{R/P}{R/P}"];
  const PLAIN = ["{2}{R}{R}", "{X}{C}{S}", "{Q}{E}{T}", "{C/P}", "{W/W}", "{3/W}", "{C/W}", "{P}", "{W / U}", "{PW}", "WU", "2/W", "", null];
  const MODAL = ["m15mdfcfront", "m15mdfclandfront", "m15mdfcback", "m15mdfclandback"];

  it("is a sweep, never a badge, card-scoped on every template, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.LARGE_PIPS_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by, every template is touched (a card scope).
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(true);
  });

  it("the frozen list is the styles': only the 2003 frame's pair draws a large COST pip at another factor than 1.2, and text is 1.28 everywhere", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const { SYMBOL_STYLES, inlineSymbolStyle, LARGE_PIP_COST_SCALE, LARGE_PIP_TEXT_SCALE } = await import("@/lib/cards/symbol-style");
    expect([LARGE_PIP_COST_SCALE, LARGE_PIP_TEXT_SCALE]).toEqual([1.2, 1.28]);
    const other = Object.values(SYMBOL_STYLES).filter((s) => s.largePipScale !== 1.2);
    // (…and the futureshifted style, TODO 4.15: a large cost pip sits in its
    // socket at the socket's size, as every pip on the arc — a style born
    // after v53, no card baked with it.)
    expect(other.map((s) => [s.id, s.largePipScale])).toEqual([["2003", 85 / 66], ["future", 1]]);
    for (const s of Object.values(SYMBOL_STYLES)) {
      expect(s.inlineLargePipScale, s.id).toBe(1.28);
      expect(inlineSymbolStyle(s).largePipScale, s.id).toBe(1.28);
      const inline = inlineSymbolStyle(s);
      expect(inlineSymbolStyle(inline), s.id).toBe(inline);
    }
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).symbolStyle === "2003").sort()).toEqual([...lv.V53_LARGER_COST_TEMPLATES].sort());
    // (…the borderless modal pair, TODO 5.7, joined after: no card on it.)
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).flipside && !POST_V53_FLIPSIDE.includes(t)).sort()).toEqual([...MODAL].sort());
  });

  it("the frozen symbol tests are isLargePip's, as the tokenizer reads a text", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const { tokenize, tokenSuffix } = await import("@/components/cards/mana-cost-glyphs");
    const { isLargePip } = await import("@/lib/cards/mana-gem");
    const phyrexian = (suffix: string) => /^[wubrg]p$/.test(suffix) || (/^[wubrg]{2}p$/.test(suffix) && suffix[0] !== suffix[1]);
    const suffixes = (text: string) => tokenize(text).map((t) => tokenSuffix(t) ?? "");
    const letters = ["W", "U", "B", "R", "G", "C", "P", "X", "2", "3", "S", "Q", "E", "T"];
    const inners = [...letters, "10", "20"];
    for (const a of letters) for (const b of letters) inners.push(`${a}/${b}`, `${a}${b}`, `${a}${b}X`, `${a}${b}/U`, `${a} ${b}`, `${a}${b} 3`, `${a}/${b}/P`, `${a}/${b}/U`);
    inners.push("GUP", "WUP", "W/P/U", "P/W", "W/ U", "W /U", "WP/P", "2/W/P", "02/W", "22/W", "2/WU");
    for (const inner of inners) {
      for (const text of [`{${inner}}`, `{${inner.toLowerCase()}}`, `{ ${inner} }`, `{1}{${inner}}{R}`, `Pay {${inner}}: Draw a card.`, inner]) {
        const large = suffixes(text).filter(isLargePip);
        expect(lv.v53HasPhyrexianDisc(text), text).toBe(large.some(phyrexian));
        expect(lv.v53HasSplitDisc(text), text).toBe(large.some((s) => !phyrexian(s)));
      }
    }
    for (const text of SPLIT) expect(lv.v53HasSplitDisc(text), text).toBe(true);
    for (const text of PHYREXIAN) expect(lv.v53HasPhyrexianDisc(text), text).toBe(true);
    for (const text of PLAIN) {
      expect(lv.v53HasSplitDisc(text), String(text)).toBe(false);
      expect(lv.v53HasPhyrexianDisc(text), String(text)).toBe(false);
    }
  });

  it("a hybrid or twobrid symbol re-bakes the card on any template — in the cost, the text, the rows, the rail or the second face", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const t of ["m15", "lotr", "retro", "modern", "modernland", "m15pw", "saga", "m15token", "agclassic", "m15mdfcfront"]) {
      for (const symbol of SPLIT) {
        const rows = [
          at(t, { cost: symbol }),
          at(t, { rules_text: `${symbol}: Draw a card.` }),
          at(t, { back_face: { title: "Back", cost: symbol } }),
          at(t, { back_face: { title: "Back", rules_text: `Pay ${symbol}.` } }),
          at(t, { face_content: { loyalty: { abilities: [{ cost: "+1", text: `Add ${symbol}.` }] } } }),
          at(t, { face_content: { saga: { intro: null, chapters: [{ text: `Add ${symbol}.` }] } } }),
          at(t, { face_content: { saga: { intro: `Pay ${symbol}.`, chapters: [] } } }),
        ];
        for (const row of rows) {
          expect(sweep(row), `${t} ${symbol}`).toBe("rebake");
          expect(isRenderStale(V - 1, t, undefined, V, row), t).toBe(true);
          expect(lv.hasPendingCorrection(row, AT)).toBe(true);
          expect(lv.hasNewerLook(row, AT)).toBe(false);
        }
      }
    }
  });

  it("a Phyrexian symbol re-bakes in a text everywhere, in a cost only on the 2003 pair and the modal bodies", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const t of FRAME_TEMPLATE_VALUES) {
      const larger = lv.V53_LARGER_COST_TEMPLATES.includes(t) || MODAL.includes(t);
      for (const symbol of PHYREXIAN) {
        expect(sweep(at(t, { rules_text: `${symbol}: Draw a card.` })), `${t} text ${symbol}`).toBe("rebake");
        expect(sweep(at(t, { back_face: { title: "Back", rules_text: `Pay ${symbol}.` } })), t).toBe("rebake");
        expect(sweep(at(t, { face_content: { loyalty: { abilities: [{ cost: "−2", text: `Pay ${symbol}.` }] } } })), t).toBe("rebake");
        expect(sweep(at(t, { cost: symbol })), `${t} cost ${symbol}`).toBe(larger ? "rebake" : "stamp");
        expect(sweep(at(t, { back_face: { title: "Back", cost: symbol } })), `${t} back cost ${symbol}`).toBe(larger ? "rebake" : "stamp");
      }
    }
    // A {} frame_style draws m15: its cost keeps ×1.2.
    expect(sweep(at("m15", { frame_style: {}, cost: "{R/P}" }))).toBe("stamp");
    expect(sweep(at("m15", { frame_style: {}, cost: "{R/W}" }))).toBe("rebake");
  });

  it("stamps every card without a large pip", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const t of FRAME_TEMPLATE_VALUES) {
      for (const text of PLAIN) {
        const row = at(t, { cost: text, rules_text: text, back_face: { title: "Back", cost: text, rules_text: text } });
        expect(sweep(row), `${t} ${text}`).toBe("stamp");
        expect(isRenderStale(V - 1, t, undefined, V, row), t).toBe(false);
        expect(lv.hasPendingCorrection(row, AT)).toBe(false);
      }
    }
  });

  it("a row that doesn't carry what it reads can't be judged: affected", async () => {
    const sweep = await sweepAt(V);
    for (const missing of ["frame_style", "cost", "rules_text", "face_content", "back_face"] as const) {
      const row = at("m15") as Record<string, unknown>;
      delete row[missing];
      expect(sweep(row as never), missing).toBe("rebake");
    }
  });
});

describe("v55 — the Nyx Constellation frame's rim on its prints (owner Rounds 59 / 61)", () => {
  const V = 55;
  it("is a sweep, never a badge, scoped to `nyx` alone, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.NYX_PRINT_TONES_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.NYX_PRINT_TONES_TEMPLATES]).toEqual(["nyx"]);
    // The masters a tick would judge change: the tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["nyx"]);
    // A v54 bake on `nyx` owes it; on every other template nothing is owed.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(t === "nyx");
  });
});

describe("v56 — the Universes Beyond triangle as printed (TODO 4.25 follow-up, owner Round 57)", () => {
  const png = "https://x/y.png";
  const V = 56;
  const UB = ["m15ub", "m15ubartifact", "m15ubland"];
  /** A v55 bake: only v56 can be pending. */
  const at = (template: string, stamp: unknown, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: stamp === undefined ? { template, finish: "regular" } : { template, finish: "regular", stamp },
    card_type: template === "m15ubland" ? "land" : template === "m15ubartifact" ? "artifact" : "creature",
    rarity: "common",
    ...over,
  });

  it("is a sweep, never a badge, scoped to the three frames AND to the card, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.UB_STAMP_TONES_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    expect([...lv.UB_STAMP_TONES_TEMPLATES].sort()).toEqual([...UB].sort());
    // Without a card to judge by: the three templates are touched, no other.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(UB.includes(t));
  });

  it("the frozen list is the profiles': every template whose stamp is the triangle", async () => {
    const lv = await import("@/lib/cards/layout-version");
    // The Lord of the Rings scroll's triangle notch came with its own bump
    // (layout v62, TODO 4.11): no stored card names a stamp on it.
    // …and the ring's with its own (layout v65).
    // The Doctor Who TARDIS (TODO 4.11 wave 2) was BORN with its triangle: a
    // new template, no stored card, no bump — and so was the saga creature
    // (TODO 4.5d), and the Universes Beyond extended-art frames (TODO 4.25),
    // and the Universes Beyond full-art basic (TODO 4.25 / 4.39).
    // The source-material frame's SECOND slot, FCA's triangle (TODO 4.36a),
    // is an addition beside its oval: drawn only when a card names it
    // (`namedOnly` — never under "auto"), and no stored card named a
    // triangle on the frame (it drew nothing there before): no bump.
    const later = ["lotrscroll", "lotr", "tardis", "sagacreature", "extendedartub", "extendedartubland", "m15fullartlandub", "m15ubvehicle", "extendedartubvehicle", "sourcematerial"];
    expect(
      FRAME_TEMPLATE_VALUES.filter((t) => !later.includes(t) && (getFrameProfile(t).overlays ?? []).some((o) => o.anatomy === "holoStamp" && o.stamp.shape === "triangle")).sort(),
    ).toEqual([...lv.UB_STAMP_TONES_TEMPLATES].sort());
    for (const t of later) expect(lv.UB_STAMP_TONES_TEMPLATES, t).not.toContain(t);
  });

  it("only a card whose switch asks for a stamp re-bakes: auto / oval / triangle, never none, an absent key, a token or an emblem", () => {
    for (const t of UB) {
      for (const rarity of ["common", "uncommon", "rare", "mythic"]) {
        for (const stamp of ["auto", "oval", "triangle"]) expect(isRenderStale(V - 1, t, undefined, V, at(t, stamp, { rarity })), `${t} ${stamp} ${rarity}`).toBe(true);
        expect(isRenderStale(V - 1, t, undefined, V, at(t, "none", { rarity }))).toBe(false);
        expect(isRenderStale(V - 1, t, undefined, V, at(t, undefined, { rarity }))).toBe(false);
        expect(isRenderStale(V - 1, t, undefined, V, at(t, "acorn", { rarity }))).toBe(false);
      }
      expect(isRenderStale(V - 1, t, undefined, V, at(t, "auto", { card_type: "token" }))).toBe(false);
      expect(isRenderStale(V - 1, t, undefined, V, at(t, "triangle", { card_type: "emblem" }))).toBe(false);
      // A row that can't be judged is conservative.
      expect(isRenderStale(V - 1, t, undefined, V, at(t, "auto", { card_type: undefined }))).toBe(true);
      expect(isRenderStale(V - 1, t, undefined, V, { ...at(t, "auto"), frame_style: undefined })).toBe(true);
    }
    // Off the three frames nothing is owed, whatever the switch.
    for (const t of ["m15", "m15artifact", "m15land", "m15pw", "m15vehicle", "m15nyx", "m15station"]) {
      for (const stamp of ["auto", "oval", "triangle", "none", undefined]) expect(isRenderStale(V - 1, t, undefined, V, at(t, stamp, { rarity: "mythic" })), `${t} ${stamp}`).toBe(false);
    }
  });
});

describe("v57 — the see-through colourless Universes Beyond spell frame (TODO 4.25 follow-up, owner Round 57)", () => {
  const png = "https://x/y.png";
  const V = 57;
  const at = (template: string, colors: string[] | undefined, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    card_type: "creature",
    color_identity: colors,
    ...over,
  });

  it("is a sweep, never a badge, scoped to m15ub AND to its colourless master, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.UB_SEE_THROUGH_C_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    expect([...lv.UB_SEE_THROUGH_C_TEMPLATES]).toEqual(["m15ub"]);
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(t === "m15ub");
  });

  it("only a colourless m15ub card re-bakes; every other colour, and the artifact and land frames, are stamped", () => {
    expect(isRenderStale(V - 1, "m15ub", undefined, V, at("m15ub", ["colorless"]))).toBe(true);
    expect(isRenderStale(V - 1, "m15ub", undefined, V, at("m15ub", []))).toBe(true);
    expect(isRenderStale(V - 1, "m15ub", undefined, V, at("m15ub", undefined))).toBe(true);
    for (const colors of [["white"], ["blue"], ["black"], ["red"], ["green"], ["white", "blue"], ["white", "blue", "black"]]) {
      expect(isRenderStale(V - 1, "m15ub", undefined, V, at("m15ub", colors)), colors.join()).toBe(false);
    }
    for (const t of ["m15ubartifact", "m15ubland", "m15"]) expect(isRenderStale(V - 1, t, undefined, V, at(t, ["colorless"])), t).toBe(false);
  });
});

describe("v58 — the extended-art and textless frames re-sourced from Card Conjurer (TODO 4.7 / 4.35 / 4.42)", () => {
  it("is a sweep, never a badge, scoped to the three templates, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const V = 58;
    expect(lv.CC_RESOURCE_LAYOUT_VERSION).toBe(V);
    const SCOPE = ["extendedart", "m15textless", "m15textlessland"];
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.CC_RESOURCE_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the three; nothing else is owed.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });
});

describe("v59 — the 2014–19 arch token on its prints (TODO 4.53)", () => {
  // Renumbered with TOKEN_ARCH_PRINT_LAYOUT_VERSION if another bump merges
  // first.
  const V = 59;
  const ARCH = ["m15token", "m15tokentext", "m15tokenartifact", "m15tokenartifacttext"];
  it("is a sweep, never a badge, scoped to the four arch token frames, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.TOKEN_ARCH_PRINT_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.TOKEN_ARCH_PRINT_TEMPLATES]).toEqual(ARCH);
    // The name and the art slot a tick judges move: the arch ticks re-open.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(ARCH);
    // A bake from before it on an arch frame owes it; on every other
    // template nothing is owed.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(ARCH.includes(t));
  });

  it("puts the arch name in gold small caps and its art slot on the window (7.6's overscan)", () => {
    for (const t of ARCH) {
      const p = getFrameProfile(t);
      expect(p.title.colorHex, t).toBe("#fde367");
      expect(p.title.smallCaps, t).toBe(0.78);
      expect(Math.round(p.title.sizePct * 1500), t).toBe(90);
      // The slot's edges on whole HD px.
      const px = { left: (p.artSlot.leftPct / 100) * 1500, top: (p.artSlot.topPct / 100) * 2100 };
      expect(px.left, t).toBeCloseTo(Math.round(px.left), 6);
      expect(px.top, t).toBeCloseTo(Math.round(px.top), 6);
    }
    // No other frame sets its name in small caps — but the arch's tall box
    // (TODO 4.55), added after v59 on the same slots: an addition, no card
    // on it owes v59.
    const TALL = ["m15tokentall", "m15tokenartifacttall"];
    for (const t of TALL) {
      expect(getFrameProfile(t).title, t).toEqual(getFrameProfile("m15tokentext").title);
      expect(isRenderStale(V - 1, t, undefined, V), t).toBe(false);
    }
    // …and the Ixalan parchment land back (TODO 5.8): its own small caps
    // (0.75 — the parchment's prints), a new template, no card owes v59.
    expect(getFrameProfile("ixalanlandback").title.smallCaps).toBe(0.75);
    expect(isRenderStale(V - 1, "ixalanlandback", undefined, V)).toBe(false);
    // …and the dungeon's name (TODO 4.86): print's own small caps (0.77 —
    // CLB #20), a new template, no card owes v59.
    expect(getFrameProfile("dungeon").title.smallCaps).toBe(0.77);
    expect(isRenderStale(V - 1, "dungeon", undefined, V)).toBe(false);
    for (const t of FRAME_TEMPLATE_VALUES) if (!ARCH.includes(t) && !TALL.includes(t) && t !== "ixalanlandback" && t !== "dungeon") expect(getFrameProfile(t).title.smallCaps, t).toBeUndefined();
  });
});

describe("v60 — the planeswalker's cost row and name on its prints", () => {
  // Renumbered with WALKER_COST_ROW_LAYOUT_VERSION if another bump merges
  // first.
  const V = 60;
  const WALKERS = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];
  it("is a sweep, never a badge, scoped to the three walker frames, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.WALKER_COST_ROW_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.WALKER_COST_ROW_TEMPLATES]).toEqual(WALKERS);
    // The owner's m15pw ticks stay fresh (as v32 / v36 on the same frame).
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // A bake from before it on a walker frame owes it; on every other
    // template nothing is owed.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(WALKERS.includes(t));
  });

  it("the frozen list is the profiles': every template with the walker's cost lift and name nudge", () => {
    const pw = getFrameProfile("m15pw");
    expect(pw.costDy).toBe(2 / 1500);
    expect(pw.title.dy).toBe(-4 / 1500);
    // Whole px in both bakes (1500 and 750 wide): the preview draws the same.
    for (const w of [1500, 750]) {
      expect(pw.costDy! * w).toBeCloseTo(Math.round(pw.costDy! * w), 9);
      expect(pw.title.dy! * w).toBeCloseTo(Math.round(pw.title.dy! * w), 9);
    }
    expect(
      FRAME_TEMPLATE_VALUES.filter((t) => {
        const p = getFrameProfile(t);
        // (The MH2 sketch walker, a 4.67 follow-up, was BORN on the
        // walker's rows — a new template, no bump.)
        // (…and the walker double-faced bodies, TODO 5.13b / 5.13c, the
        // tall walker, TODO 4.7's, and the extended-art walker, TODO 4.5b
        // b2: born on them too.)
        return p.costDy === pw.costDy && p.title.dy === pw.title.dy && t !== "mh2sketchpw" && !WALKER_DFC_BODIES.includes(t) && t !== "m15pwtall" && t !== "extendedartpw";
      }),
    ).toEqual(WALKERS);
  });
});

describe("v61 — the cost row as current print draws it (the 2023 pip move + TODO 3.34)", () => {
  // Renumbered with COST_ROW_PRINT_LAYOUT_VERSION if another bump merges
  // first.
  const V = 61;
  const png = "https://x/y.png";
  /** A v60 bake: only v61 can be pending. */
  const at = (template: string, over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    frame_style: { template, finish: "regular" },
    card_type: "creature",
    title: "Worm",
    cost: "{2}{R}",
    back_face: null,
    ...over,
  });

  const WALKERS = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];

  it("is a sweep, never a badge, scoped to the 36 CC-framed M15 templates and the three walkers, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.COST_ROW_PRINT_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.COST_ROW_PRINT_TEMPLATES).toHaveLength(39);
    for (const t of WALKERS) expect(lv.COST_ROW_PRINT_TEMPLATES, t).toContain(t);
    expect(lv.VERSION_SCOPES[V]).toBeTypeOf("function");
    // Verification-neutral (owner 2026-10-22): the discs move inside the
    // band / box a tick verified; the before / after sheet is the sign-off.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by, the 39 owe it; nothing else does.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(lv.COST_ROW_PRINT_TEMPLATES.includes(t));
  });

  it("the frozen list is every profile that draws the 70 px cost row but those that took it with a bump of their own", async () => {
    const lv = await import("@/lib/cards/layout-version");
    // The Lord of the Rings scroll took the CC M15 row with its Card
    // Conjurer re-source (TODO 4.11, v62), its own bump. The Zendikar Rising
    // hedron took a 70 px disc on its own prints' row with its rebuild
    // (TODO 4.11, v63): 3 px higher, 2 px further right.
    // …and the LOTR ring with its own (v65), centred on its pack's bar.
    // The Theros constellation took one on its prints' row with its text
    // correction (TODO 4.11, v66): 12 px up, 6 px right. The MUL Tarkir
    // dragon wings took the CC M15 row with theirs (v67), on their pack's bar.
    // The Tarkir: Dragonstorm pair took the 70 px disc with theirs (v68): the
    // draconic the CC M15 row whole, the ghostfire centred in its own band.
    // The Avatar elemental and Bloomburrow woodland took the CC M15 row whole
    // with theirs (v69): print's rows lie within its known offsets.
    // The Bloomburrow anime took the 70 px disc on its own prints' row
    // (v70): 8 px under the CC M15 lift, its name band 25 px up.
    // The New Capenna Art Deco (TODO 4.11 wave 2) was BORN on its run's own
    // row: a new template, no bump (8 px lower, 1.5 px further right than
    // the family's).
    // The D&D Sourcebook (TODO 4.11 wave 2) was BORN on its run's own row: a
    // new template, no bump (3 px higher, 10 px further right than the
    // family's).
    // The MKM dossier (TODO 4.11 wave 2) was BORN on its run's own row too: a
    // new template, no bump (the CC M15 row 19 px lower, ending 38 px further
    // left with its name band).
    // The Enchanting Tales (TODO 4.11 wave 2) was BORN on its run's own row:
    // a new template, no bump (the CC M15 row 3 px further right) — and so was the Dominaria United
    // Stained Glass (1 px higher against its bar, 9.5 px further right) and
    // the Strixhaven Mystical Archive (6 px higher, 4 px further right), and
    // the Doctor Who TARDIS (the CC M15 row 4 px lower), and the OTJ Breaking
    // News (the 70 px disc in a box of its own in the masthead: costRect).
    // The saga creature (TODO 4.5d) was BORN on the saga's row (a new
    // template, no bump).
    // (…and the extended-art Prepare dress, TODO 4.27b: a new template BORN
    // on the Prepare frame's CC M15 row — no bump.)
    // (…and the Universes Beyond extended-art frames, TODO 4.25: new
    // templates BORN on the extended frames' CC M15 row — no bump; and the
    // Innistrad: Double Feature, TODO 5.9: a new template BORN on the CC M15
    // row — no bump; and the Modern Horizons 2 sketch pair, TODO 4.67: new
    // templates BORN on the CC M15 row — no bump.)
    const later = ["mh2sketchpw", "m15pwtall", "extendedartpw", "lotrscroll", "fullart", "lotr", "nyx", "tarkirdragon", "tarkirdraconic", "tarkirghostfire", "avatar", "bloomburrow", "bloomanime", "sncartdeco", "dndsourcebook", "dossier", "enchantingtales", "stainedglass", "mysticalarchive", "tardis", "breakingnews", "sagacreature", "sagacreaturedfcback", "ixalanlandback", "extendedartprepare", "extendedartub", "extendedartubland", "extendedartubvehicle", "extendedartvehicle", "doublefeature", "saganyx", "extendedartnyx", "extendedartsnow", "m15borderlesstextless", "m15borderlesslight", "ravnicacity", "sourcematerial", "tdmclan", "mh2sketch", "mh2sketchartifact", "mh2sketchsaga", "omen", "m15leveler", "m15mutate", "class", "case", "classnyx", "casenyx", "prototype", "m15ubvehicle", ...WALKER_DFC_BODIES, "tarkirghostfirepw", "tarkirghostfirepwtall"];
    // (…and the ghostfire walker, TODO 4.5b b3: new templates BORN on the
    // ghostfire's own row — no bump.)
    // (…and the Modern Horizons 2 sketch saga, TODO 4.67 follow-up: a new
    // template BORN on the saga's row — no bump.)
    // (…and the borderless textless frame, TODO 4.37: a new template BORN on
    // the dark borderless frame's CC M15 row — no bump.)
    // (…and the borderless light box, TODO 4.37, on the dark borderless
    // frame's — no bump.)
    // (…and the Ravnica City, TODO 4.61, on the CC M15 row — no bump; and
    // the Omen frame, TODO 4.27, a new template BORN on it — no bump.)
    // (…and the source-material frame, TODO 4.36, on the dark borderless
    // frame's — no bump; and its part B, the Tarkir: Dragonstorm clan
    // showcase, the same.)
    const ownRow = ["fullart", "nyx", "tarkirghostfire", "tarkirghostfirepw", "tarkirghostfirepwtall", "bloomanime", "sncartdeco", "dndsourcebook", "dossier", "enchantingtales", "stainedglass", "mysticalarchive", "tardis", "breakingnews"];
    const drawn = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).costSizePct === 70 / 1500);
    expect([...drawn].filter((t) => !later.includes(t)).sort()).toEqual([...lv.COST_ROW_PRINT_TEMPLATES].sort());
    for (const t of later) expect(drawn, t).toContain(t);
    for (const t of drawn.filter((d) => !ownRow.includes(d))) {
      const p = getFrameProfile(t);
      if (t === "lotr") {
        expect([p.costSizePct, p.costDy, p.costDx], t).toEqual([70 / 1500, -2 / 1500, 2 / 1500]);
        continue;
      }
      if (t === "tarkirdragon") {
        expect([p.costSizePct, p.costDy, p.costDx], t).toEqual([70 / 1500, -1.7 / 1500, 2 / 1500]);
        continue;
      }
      // The family: 5 px down and 2 px right; the walkers: #597's place, 4 px right.
      // (…and the MH2 sketch walker, a 4.67 follow-up, born on the walkers' —
      // and the walker double-faced bodies, TODO 5.13b / 5.13c, the tall
      // walker and the extended-art walker, TODO 4.5b b2.)
      expect([p.costSizePct, p.costDy, p.costDx], t).toEqual(
        WALKERS.includes(t) || t === "mh2sketchpw" || WALKER_DFC_BODIES.includes(t) || t === "m15pwtall" || t === "extendedartpw" ? [70 / 1500, 2 / 1500, 4 / 1500] : [70 / 1500, -6.6 / 1500, 2 / 1500],
      );
    }
    // The portrait layouts and the MSE-framed showcases keep their rows
    // (their own items; the showcases wait for TODO 4.11 — the Tarkir
    // draconic took the CC M15 row with its own bump, v68, the Avatar
    // elemental and Bloomburrow woodland with theirs, v69, above).
    for (const t of ["flip", "aftermath", "expeditionland"]) {
      expect(lv.COST_ROW_PRINT_TEMPLATES, t).not.toContain(t);
      expect(getFrameProfile(t).costDx, t).toBeUndefined();
    }
  });

  it("re-bakes a card that draws a cost on the 39 — its own, or a double-faced back's — and stamps one with none", () => {
    for (const t of ["m15", "m15artifact", "saga", "m15borderless", "m15mdfcfront", "adventure", "m15pw", "m15borderlesspwtall"]) {
      expect(isRenderStale(V - 1, t, undefined, V, at(t)), t).toBe(true);
      expect(isRenderStale(V - 1, t, undefined, V, at(t, { cost: "" })), t).toBe(false);
      expect(isRenderStale(V - 1, t, undefined, V, at(t, { cost: null })), t).toBe(false);
      expect(isRenderStale(V - 1, t, undefined, V, at(t, { cost: "  " })), t).toBe(false);
    }
    // A {} frame_style draws m15.
    expect(isRenderStale(V - 1, null, undefined, V, at("m15", { frame_style: {} }))).toBe(true);
    // A modal land front with no cost whose back prints one: its back bake moves.
    const back = { cost: "{1}{G}", title: "Back" };
    expect(isRenderStale(V - 1, "m15mdfclandfront", undefined, V, at("m15mdfclandfront", { cost: null, back_face: back }))).toBe(true);
    expect(isRenderStale(V - 1, "m15mdfclandfront", undefined, V, at("m15mdfclandfront", { cost: null, back_face: { title: "Back" } }))).toBe(false);
    // An adventure's panel cost is not this row: no front cost, no re-bake.
    expect(isRenderStale(V - 1, "adventure", undefined, V, at("adventure", { cost: null, back_face: back }))).toBe(false);
    // A row that doesn't carry the cost can't be judged → affected.
    const noCost: Record<string, unknown> = at("m15");
    delete noCost.cost;
    expect(isRenderStale(V - 1, "m15", undefined, V, noCost)).toBe(true);
    // Off the 39, a cost owes nothing.
    for (const t of ["m15land", "nyx", "flip", "m15token"]) expect(isRenderStale(V - 1, t, undefined, V, at(t)), t).toBe(false);
  });
});

describe("v62 — the Lord of the Rings scroll re-sourced from Card Conjurer (TODO 4.11)", () => {
  it("is a sweep, never a badge, scoped to lotrscroll, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    // Renumbered with the constant if another bump merges first.
    const V = lv.LOTR_SCROLL_LAYOUT_VERSION;
    expect(V).toBe(62);
    const SCOPE = ["lotrscroll"];
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.LOTR_SCROLL_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the scroll; nothing else is owed.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });
});

describe("v63 — the Zendikar Rising hedron showcase re-sourced from Card Conjurer (TODO 4.11, wave 1)", () => {
  // Renumbered with ZNR_HEDRON_LAYOUT_VERSION if another bump merges first
  // (v62 went to the Lord of the Rings scroll, #604; the Expedition lands'
  // #602 takes v64 after this one).
  const V = 63;
  it("is a sweep, never a badge, scoped to `fullart`, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.ZNR_HEDRON_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.ZNR_HEDRON_TEMPLATES]).toEqual(["fullart"]);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["fullart"]);
    // A bake one version older owes it on `fullart` alone, whatever the card.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(t === "fullart");
  });
});

describe("v64 — the Zendikar Expeditions re-sourced from Card Conjurer (TODO 4.11 wave 1)", () => {
  // Renumbered with EXPEDITION_CC_LAYOUT_VERSION if another bump merges
  // first (taken as v61 in the PR; #598's cost row, #604's scroll (v62) and
  // #603's Zendikar Rising (v63) were numbered first).
  const V = 64;
  const SCOPE = ["expeditionland"];
  it("is a sweep, never a badge, scoped to expeditionland — never the new 2015 look — and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.EXPEDITION_CC_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.EXPEDITION_CC_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change (none is ticked yet).
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on expeditionland alone; the new
    // expeditionlandbfz (an addition: no card sits on it) owes nothing.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v63 is #603's (Zendikar Rising, merged first). A version with no rollout
  // and no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's default, an
  // unscoped version), so v64 never ships over a gap.
  it("ships only after v63 (#603): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v63 (#603) has no rollout yet: merge #603 first").toBeDefined();
    // (#603 is scoped to its own frames: a plain m15 card owes v63 nothing.)
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v63 reads as a sweep of every card").toBe(false);
  });
});

describe("v65 — the Lord of the Rings ring re-sourced from Card Conjurer (TODO 4.11)", () => {
  it("is a sweep, never a badge, scoped to lotr, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    // v63 is the Zendikar Rising hedron (#603), v64 the Expedition lands
    // (#602, merged before this one); renumbered with the constant if
    // another bump merges first.
    const V = lv.LOTR_RING_LAYOUT_VERSION;
    expect(V).toBe(65);
    const SCOPE = ["lotr"];
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.LOTR_RING_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the ring; nothing else is owed —
    // and the scroll's bake (v62) and the hedron's (v63) owe it nothing.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
    expect(lv.VERSION_ROLLOUT[lv.ZNR_HEDRON_LAYOUT_VERSION]).toBe("sweep");
  });
});

describe("v66 — the Theros constellation showcase's text on its prints (TODO 4.11)", () => {
  // Renumbered with NYX_GEOMETRY_LAYOUT_VERSION if another bump merges
  // first (taken as v66 at PR time: v65 is the Lord of the Rings ring's,
  // #607).
  const V = 66;
  const SCOPE = ["nyx"];
  it("is a sweep, never a badge, scoped to `nyx`, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.NYX_GEOMETRY_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.NYX_GEOMETRY_TEMPLATES]).toEqual(SCOPE);
    // The type slot a tick would judge moves (no colour is ticked yet).
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on `nyx` alone, whatever the card.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v65 is #607's (the Lord of the Rings ring). A version with no rollout
  // and no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's default, an
  // unscoped version), so v66 never ships over a gap: merge #607 first, or
  // renumber this bump v65 if #607 does not land.
  it("ships only after v65 (#607): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v65 (#607) has no rollout yet: merge #607 first, or renumber this bump").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v65 reads as a sweep of every card").toBe(false);
  });
});

describe("v67 — the MUL Tarkir dragon-wing showcase re-sourced from Card Conjurer (TODO 4.11)", () => {
  // Renumbered with TARKIR_DRAGON_LAYOUT_VERSION if another bump merges
  // first (taken as v67 at PR time: v65 is the Lord of the Rings ring's,
  // #607, and v66 the Theros constellation's text, #609).
  const V = 67;
  const SCOPE = ["tarkirdragon"];
  it("is a sweep, never a badge, scoped to tarkirdragon, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.TARKIR_DRAGON_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.TARKIR_DRAGON_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the dragon wings alone.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v66 is #609's (the Theros constellation's text). A version with no
  // rollout and no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's
  // default, an unscoped version), so v67 never ships over a gap: merge #609
  // first, or renumber this bump v66 if #609 does not land.
  it("ships only after v66 (#609): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v66 (#609) has no rollout yet: merge #609 first, or renumber this bump").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v66 reads as a sweep of every card").toBe(false);
  });
});
describe("v68 — the Tarkir: Dragonstorm draconic and ghostfire showcases on their MSE masters (TODO 4.11 / 4.35)", () => {
  // Renumbered with TARKIR_MSE_LAYOUT_VERSION if another bump merges first
  // (taken as v68 at PR time: v67 is the MUL Tarkir dragon wings', #610).
  const V = 68;
  const SCOPE = ["tarkirdraconic", "tarkirghostfire"];
  it("is a sweep, never a badge, scoped to the two frames, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.TARKIR_MSE_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.TARKIR_MSE_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the two frames alone.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v67 is #610's (the MUL Tarkir dragon wings). A version with no rollout
  // and no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's default, an
  // unscoped version), so v68 never ships over a gap: merge #610 first, or
  // renumber this bump v67 if #610 does not land.
  it("ships only after v67 (#610): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v67 (#610) has no rollout yet: merge #610 first, or renumber this bump").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v67 reads as a sweep of every card").toBe(false);
  });
});

describe("v69 — the Avatar elemental and Bloomburrow woodland showcases on their MSE masters (TODO 4.11 / 4.35)", () => {
  // Renumbered with AVATAR_BLOOMBURROW_LAYOUT_VERSION if another bump merges
  // first (taken as v69 at PR time: v68 is the Tarkir: Dragonstorm pair's,
  // #613).
  const V = 69;
  const SCOPE = ["avatar", "bloomburrow"];
  it("is a sweep, never a badge, scoped to the two frames, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.AVATAR_BLOOMBURROW_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.AVATAR_BLOOMBURROW_TEMPLATES]).toEqual(SCOPE);
    // The masters a tick would judge change: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the two frames alone.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v68 is #613's (the Tarkir: Dragonstorm pair). A version with no rollout
  // and no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's default, an
  // unscoped version), so v69 never ships over a gap: merge #613 first, or
  // renumber this bump v68 if #613 does not land.
  it("ships only after v68 (#613): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v68 (#613) has no rollout yet: merge #613 first, or renumber this bump").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v68 reads as a sweep of every card").toBe(false);
  });
});
describe("v70 — the Bloomburrow anime showcase on one MSE master in print's look (TODO 4.11 / 4.35)", () => {
  // Renumbered with ANIME_LAYOUT_VERSION if another bump merges first (taken
  // as v70 at PR time: v69 is the Avatar / woodland pair's, #615).
  const V = 70;
  const SCOPE = ["bloomanime"];
  it("is a sweep, never a badge, scoped to the one frame, and not verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.ANIME_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.ANIME_TEMPLATES]).toEqual(SCOPE);
    // The master a tick would judge changes: a tick (none yet) re-opens.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(SCOPE);
    // A bake one version older owes it on the one frame alone.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
  });

  // v69 is #615's (the Avatar / woodland pair). A version with no rollout and
  // no scope reads as a SWEEP OF EVERY CARD (rolloutPolicy's default, an
  // unscoped version), so v70 never ships over a gap: merge #615 first, or
  // renumber this bump v69 if #615 does not land.
  it("ships only after v69 (#615): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v69 (#615) has no rollout yet: merge #615 first, or renumber this bump").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v69 reads as a sweep of every card").toBe(false);
  });
});
describe("v71 — flavour text's upright `*…*` spans (owner 2026-10-28)", () => {
  // Renumbered with FLAVOR_MARKUP_LAYOUT_VERSION if another bump merges
  // first (taken as v71 at PR time: v70 is the Bloomburrow anime's, #616).
  const V = 71;
  const png = "https://x/y.png";
  /** A v70 bake: only v71 can be pending. */
  const at = (over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    flavor_text: null,
    back_face: null,
    ...over,
  });
  const AT = { current: V } as const;

  it("is a sweep, never a badge, on ANY template — a card scope alone, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.FLAVOR_MARKUP_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBe(lv.flavorMarkupChanged);
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by, every template is touched.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(true);
  });

  it("re-bakes a card whose flavour — or its back face's — holds a balanced pair, on any template", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const flavor of [
      "“Her quest began with one small step.”\n—*The Explorer’s Testament*",
      "Sometimes the closet *is* the monster.",
      "—Oracle *en*-Vec",
      "*I*",
    ]) {
      for (const template of ["m15", "saga", "split", "retro", "m15borderless", "lotr"]) {
        const row = at({ flavor_text: flavor, frame_style: { template } });
        expect(sweep(row), `${template} ${flavor}`).toBe("rebake");
        expect(isRenderStale(V - 1, template, undefined, V, row)).toBe(true);
        expect(lv.hasPendingCorrection(row, AT)).toBe(true);
        expect(lv.hasNewerLook(row, AT)).toBe(false);
      }
    }
    expect(sweep(at({ back_face: { title: "Back", flavor_text: "—*Song of All*, canto 2" } }))).toBe("rebake");
  });

  it("stamps every other card: no flavour, stars that are not a pair, a pair in the RULES text", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const over of [
      {},
      { flavor_text: "Plain italic flavour." },
      { flavor_text: "A lone * star." },
      { flavor_text: "2 * 3 * 4" },
      { flavor_text: "** nothing **" },
      { flavor_text: "*open\nclose*" },
      { flavor_text: "* spaced *" },
      { rules_text: "*Not* markup in rules.", flavor_text: null },
      { back_face: { title: "Back", flavor_text: "A * star" } },
      { back_face: { title: "Back" } },
    ]) {
      const row = at(over);
      expect(sweep(row), JSON.stringify(over)).toBe("stamp");
      expect(isRenderStale(V - 1, "m15", undefined, V, row)).toBe(false);
      expect(lv.hasPendingCorrection(row, AT), JSON.stringify(over)).toBe(false);
    }
  });

  it("can't judge a row without its flavour or back face → affected", async () => {
    const { flavorMarkupChanged } = await import("@/lib/cards/layout-version");
    expect(flavorMarkupChanged({ back_face: null })).toBe(true);
    expect(flavorMarkupChanged({ flavor_text: null })).toBe(true);
    expect(flavorMarkupChanged({ flavor_text: null, back_face: null })).toBe(false);
  });

  // v70 is #616's (the Bloomburrow anime). A version with no rollout and no
  // scope reads as a SWEEP OF EVERY CARD, so v71 never ships over a gap.
  it("ships only after v70 (#616): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v70 has no rollout yet").toBeDefined();
    expect(isRenderStale(V - 2, "m15", undefined, V - 1), "v70 reads as a sweep of every card").toBe(false);
  });
});
describe("v72 — the display face's collision-guard kerns at 0", () => {
  // Renumbered with DISPLAY_KERNING_LAYOUT_VERSION if another bump merges
  // first (taken as v72 at PR time: v71 is flavour's upright spans, #625).
  const V = 72;
  const png = "https://x/y.png";
  /** A v71 bake: only v72 can be pending. */
  const at = (over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    ...over,
  });
  const AT = { current: V } as const;

  it("is a sweep, never a badge, on ANY template — a card scope alone, and verification-neutral", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.DISPLAY_KERNING_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBe(lv.kerningGuardsChanged);
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual([]);
    // Without a card to judge by, every template is touched.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(true);
  });

  it("re-bakes a card whose name, nickname, type words or credit — or its back face's — holds a pair, on any template", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const over of [
      { title: "Kylox, Visionary Inventor" },
      { title: "Magnetic Snuffler" },
      { title: "Ryusei, the Falling Star" },
      { title: "Skyfisher Spider" },
      { title: "Elfhame Druid" },
      { title: "Grifín" }, // fí: the one accented form the font kerned as fi (+180), zeroed with it
      { nickname: "Kytheon's Herald" },
      { supertype: "Legendary Kyrian" },
      { subtypes: ["Halfling", "Rogue"] },
      { printed_types: "Creature Reflection" },
      { artist_credit: "Kyle Ferrin" },
      { back_face: { title: "Ryusei" } },
      { back_face: { title: "Back", subtypes: ["Tiefling"] } },
      { back_face: { title: "Back", artist_credit: "Rj Ky" } },
    ]) {
      for (const template of ["m15", "saga", "split", "retro", "m15borderless", "lotr"]) {
        const row = at({ ...over, frame_style: { template } });
        expect(sweep(row), `${template} ${JSON.stringify(over)}`).toBe("rebake");
        expect(isRenderStale(V - 1, template, undefined, V, row)).toBe(true);
        expect(lv.hasPendingCorrection(row, AT)).toBe(true);
        expect(lv.hasNewerLook(row, AT)).toBe(false);
      }
    }
  });

  it("stamps every other card: no pair, a pair in rules or flavour, pairs the font still kerns", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const over of [
      {},
      { title: "Serra Angel", subtypes: ["Angel"], artist_credit: "Douglas Shuler" },
      // Kerned pairs v72 leaves alone: AV, To, Ty, R→A, K→A, r→y, f→u, f→’.
      { title: "AVATAR of the Tyrant" },
      { title: "Aardwolf's Advantage" },
      { title: "Fury of the Very Fabric", supertype: "Legendary" },
      // Capital K then capital Y: a different pair from K→y.
      { title: "KYLOX" },
      // fì / fî / fï keep the font's wider kerns (lib/cards/display-kerning.ts).
      { title: "Grifìn" },
      { title: "Elfîr", nickname: "Grifïn" },
      // Text the display face never sets.
      { rules_text: "Kylox gets +1/+1. Draw a card if a Skyfisher died." },
      { flavor_text: "“Snuffle, snuffle.” —Kytheon" },
      { back_face: { title: "Back", rules_text: "Fly." } },
    ]) {
      const row = at(over);
      expect(sweep(row), JSON.stringify(over)).toBe("stamp");
      expect(isRenderStale(V - 1, "m15", undefined, V, row)).toBe(false);
      expect(lv.hasPendingCorrection(row, AT), JSON.stringify(over)).toBe(false);
    }
  });

  it("can't judge a row without one of the texts or the back face → affected", async () => {
    const { kerningGuardsChanged } = await import("@/lib/cards/layout-version");
    const full = { title: "Worm", nickname: null, supertype: null, printed_types: null, artist_credit: null, subtypes: [], back_face: null };
    expect(kerningGuardsChanged(full)).toBe(false);
    for (const column of Object.keys(full)) {
      const row: Record<string, unknown> = { ...full };
      delete row[column];
      expect(kerningGuardsChanged(row), column).toBe(true);
    }
  });

  // v71 is #625's (flavour's upright spans). A version with no rollout and
  // no scope reads as a SWEEP OF EVERY CARD, so v72 never ships over a gap.
  it("ships only after v71 (#625): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v71 has no rollout yet").toBeDefined();
  });
});

describe("v73 — the adventure's left-page paper and the Nyx Constellation's lower half on their prints (TODO 4.26a + 4.17f)", () => {
  // Renumbered with ADVENTURE_NYX_LAYOUT_VERSION if another bump merges
  // first (taken as v73 at merge time: v72 is #626's).
  const V = 73;
  const SCOPE = ["adventure", "nyx"];
  it("is a sweep, never a badge, scoped to `adventure` and `nyx`; verification stales `nyx` alone", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.ADVENTURE_NYX_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect([...lv.ADVENTURE_NYX_TEMPLATES]).toEqual(SCOPE);
    // The adventure's masters change their paper only (no slot moves: its
    // ticks stay fresh); the nyx type band moves (a tick — none yet — re-opens).
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["nyx"]);
    // A bake one version older owes it on the two templates alone, whatever the card.
    for (const t of FRAME_TEMPLATE_VALUES) expect(isRenderStale(V - 1, t, undefined, V), t).toBe(SCOPE.includes(t));
    // Prepare reads the adventure masters' BARS, which do not change: not in scope.
    expect(isRenderStale(V - 1, "prepare", undefined, V)).toBe(false);
  });

  // v72 is #626's (the display face's collision-guard kerns). A version with
  // no rollout and no scope reads as a SWEEP OF EVERY CARD, so v73 never
  // ships over a gap. (v72 is card-scoped, so a card-less isRenderStale
  // across it is true by design: only its rollout is checked.)
  it("ships only after v72 (#626): no gap below it", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.VERSION_ROLLOUT[V - 1], "v72 has no rollout yet").toBeDefined();
  });
});

describe("v74 — rendering corrections, round 1 (TODO 3.5 / 3.16 / 3.19 / 3.22 / 3.25)", () => {
  // Renumbered with RENDERING_CORRECTIONS_1_LAYOUT_VERSION if another bump
  // merges first (taken as v74 at PR time: v72 is #626's, Beleren's kerns; v73 is #631's).
  const V = 74;
  const png = "https://x/y.png";
  /** A v73 bake: only v74 can be pending. */
  const at = (over: Record<string, unknown> = {}) => ({
    ...UNTOUCHED_SINCE_V22,
    visibility: "public",
    layout_version: V - 1,
    rendered_image_url: png,
    nickname: null,
    ...over,
  });
  const AT = { current: V } as const;

  it("is a sweep, never a badge — a card scope, the land title band its only verified slot", async () => {
    const lv = await import("@/lib/cards/layout-version");
    expect(lv.RENDERING_CORRECTIONS_1_LAYOUT_VERSION).toBe(V);
    expect(lv.CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(V);
    expect(lv.VERSION_ROLLOUT[V]).toBe("sweep");
    expect(lv.rolloutPolicy(V)).toBe("sweep");
    expect(lv.latestSweepVersion(undefined, V)).toBe(V);
    expect(lv.latestOptInVersion()).toBe(22);
    expect(lv.VERSION_SCOPES[V]).toBe(lv.v74Changed);
    // The band (3.22) is a slot: those five templates' ticks are re-verified;
    // the rest of v74 is text and ink inside the slots a tick verified.
    expect(lv.VERIFICATION_NEUTRAL_VERSIONS).not.toContain(V);
    expect(lv.VERIFICATION_SCOPED_VERSIONS[V]).toEqual(["m15land", "m15snowland", "extendedartland", "m15stationland", "m15ubland"]);
  });

  it("3.19 — the flavour bar: a card that draws rules and flavour, front or back, on any template", async () => {
    const { v74FlavorBarChanged } = await import("@/lib/cards/layout-version");
    expect(v74FlavorBarChanged(at({ rules_text: "Flying", flavor_text: "Up." }))).toBe(true);
    expect(v74FlavorBarChanged(at({ back_face: { title: "Back", rules_text: "Flying", flavor_text: "Up." } }))).toBe(true);
    // Structured rows and a flavour (a station's top band) — read wider.
    expect(v74FlavorBarChanged(at({ face_content: { station: [] }, flavor_text: "Up." }))).toBe(true);
    // No bar: flavour alone, rules alone, a blank flavour.
    expect(v74FlavorBarChanged(at({ flavor_text: "Up." }))).toBe(false);
    expect(v74FlavorBarChanged(at({ rules_text: "Flying" }))).toBe(false);
    expect(v74FlavorBarChanged(at({ rules_text: "Flying", flavor_text: "  " }))).toBe(false);
    expect(v74FlavorBarChanged(at({ back_face: { title: "Back", flavor_text: "Up." } }))).toBe(false);
    // Can't tell → affected.
    expect(v74FlavorBarChanged({ rules_text: null, back_face: null, face_content: null })).toBe(true);
  });

  it("3.16 — modal bullets: a '•' mode in the rules, a back face's or the rows'; never spree's '+' or a loyalty cost", async () => {
    const { v74BulletModesChanged } = await import("@/lib/cards/layout-version");
    const command = "Choose two —\n• Return target creature card from your graveyard to your hand.\n• Target player discards a card.";
    expect(v74BulletModesChanged(at({ rules_text: command }))).toBe(true);
    expect(v74BulletModesChanged(at({ back_face: { title: "Back", rules_text: command } }))).toBe(true);
    expect(v74BulletModesChanged(at({ face_content: { loyalty: [{ cost: "+1", text: "Choose one —\n• Draw a card." }] } }))).toBe(true);
    for (const rules of [
      "Spree (Choose one or more additional costs.)\n+ {1} — Draw a card.",
      "+1: Draw a card.\n−2: Scry 2.",
      "•Glued to its word.",
      "A • in the middle.",
      "•",
      "Flying",
    ]) {
      expect(v74BulletModesChanged(at({ rules_text: rules })), rules).toBe(false);
    }
    expect(v74BulletModesChanged({ back_face: null, face_content: null })).toBe(true);
  });

  it("3.22 — the land title band: a card on the five M15LAND bands whose name the old band shrank, or with a nickname", async () => {
    const { v74TitleBandChanged, V74_TITLE_BAND_TEMPLATES } = await import("@/lib/cards/layout-version");
    for (const t of V74_TITLE_BAND_TEMPLATES) {
      const p = getFrameProfile(t);
      // Every band ends at M15's 92.2 %W.
      expect(p.title.rect.leftPct + p.title.rect.widthPct, t).toBeCloseTo(92.2, 9);
      expect(v74TitleBandChanged(at({ frame_style: { template: t }, title: "Training Ground: Waterfall Basin" })), t).toBe(true);
      expect(v74TitleBandChanged(at({ frame_style: { template: t }, title: "Forest" })), t).toBe(false);
      expect(v74TitleBandChanged(at({ frame_style: { template: t }, title: "Forest", nickname: "The Long Way Home" })), t).toBe(true);
    }
    // Any other band: never.
    expect(v74TitleBandChanged(at({ frame_style: { template: "m15" }, title: "Training Ground: Waterfall Basin" }))).toBe(false);
    expect(v74TitleBandChanged({ frame_style: { template: "m15land" } })).toBe(true);
  });

  it("3.25 / 3.5 — the shadows: a card on a frame that declared a px shadow; on a walker frame, one that prints its starting loyalty", async () => {
    const { v74ShadowsChanged, V74_SHADOW_TEMPLATES } = await import("@/lib/cards/layout-version");
    for (const t of ["tarkirghostfire", "adventure", "prepare", "fullart", "nyx"]) {
      expect(v74ShadowsChanged(at({ frame_style: { template: t } })), t).toBe(true);
    }
    for (const t of ["m15pw", "m15borderlesspw", "m15borderlesspwtall"]) {
      expect(v74ShadowsChanged(at({ frame_style: { template: t }, loyalty: "4" })), t).toBe(true);
      expect(v74ShadowsChanged(at({ frame_style: { template: t }, loyalty: null })), t).toBe(false);
    }
    expect(v74ShadowsChanged(at({ frame_style: { template: "m15" } }))).toBe(false);
    // The list is every template whose profile declares a shadow in
    // card-width px today (cardPx's `cqw`).
    // (A template born after v74 — the extended-art Prepare dress, TODO
    // 4.27b, the Prepare page's ADV_SHADOW — has no card a v74 sweep could
    // re-bake: the frozen list never names it.)
    // (…and the Omen frame, TODO 4.27: its page's ADV_SHADOW, no stored card.)
    // (…and the walker double-faced bodies, TODO 5.13b / 5.13c: M15PW's
    // shadows, no stored card — and the tall walker, TODO 4.7's, and the
    // extended-art walker, TODO 4.5b b2: the same.)
    // (…and the ghostfire walker, TODO 4.5b b3: the ghostfire's and M15PW's
    // shadows, no stored card.)
    // (…and the Tarkir: Dragonstorm clan showcase, TODO 4.36 part B: its
    // name's drop shadow, no stored card.)
    const BORN_AFTER_V74 = ["extendedartprepare", "omen", ...WALKER_DFC_BODIES, "m15pwtall", "extendedartpw", "tarkirghostfirepw", "tarkirghostfirepwtall", "tdmclan"];
    const declared = FRAME_TEMPLATE_VALUES.filter((t) => JSON.stringify(getFrameProfile(t)).includes("cqw") && !BORN_AFTER_V74.includes(t));
    expect([...V74_SHADOW_TEMPLATES].sort()).toEqual([...declared].sort());
  });

  it("re-bakes a card in a part's scope and stamps every other", async () => {
    const lv = await import("@/lib/cards/layout-version");
    const sweep = await sweepAt(V);
    for (const over of [
      { rules_text: "Flying", flavor_text: "Up." },
      { rules_text: "Choose one —\n• Draw a card.\n• Scry 2." },
      { frame_style: { template: "m15land" }, title: "Training Ground: Waterfall Basin" },
      { frame_style: { template: "nyx" } },
    ]) {
      const row = at(over);
      expect(lv.v74Changed(row), JSON.stringify(over)).toBe(true);
      expect(sweep(row), JSON.stringify(over)).toBe("rebake");
      expect(lv.hasPendingCorrection(row, AT)).toBe(true);
      expect(lv.hasNewerLook(row, AT)).toBe(false);
    }
    for (const over of [{}, { rules_text: "Flying" }, { frame_style: { template: "m15land" }, title: "Forest" }, { frame_style: { template: "m15pw" } }]) {
      const row = at(over);
      expect(lv.v74Changed(row), JSON.stringify(over)).toBe(false);
      expect(sweep(row), JSON.stringify(over)).toBe("stamp");
    }
  });

  // v73 is #631's (the adventure / Nyx draft). A version with no rollout
  // and no scope reads as a SWEEP OF EVERY CARD, so v74 never ships over a
  // gap: merge #631 first, or renumber.
  it("ships only after v73 (#631): no gap below it", () => {
    expect(VERSION_ROLLOUT[V - 1], "v73 has no rollout yet").toBeDefined();
  });
});
