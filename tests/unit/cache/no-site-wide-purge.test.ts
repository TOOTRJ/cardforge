import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------
// No user's action expires every cached page of the site.
//
// `revalidatePath("/", "layout")` expires the root layout's tag, which every
// page carries: every static page, list page and card page is rendered again
// on its next visit. The sign-in, sign-up, sign-out and onboarding actions
// did it on each call — about a hundred site-wide purges a day (2026-12
// Vercel cost audit) — for the sake of its side effect in the BROWSER (the
// router drops its cache). They now send that signal alone
// (lib/cache/viewer-pages.ts).
//
// The two callers left really do change every card's picture: the re-bake
// SWEEP (a run of more than a handful of cards — the everyday run, one card
// whose own save was still baking, refreshes that card's pages alone:
// tests/unit/cards/auto-rebake.test.ts) and the admin's re-bake of marked
// cards.
// ---------------------------------------------------------------------------

const spies = vi.hoisted(() => ({ updateTag: vi.fn(), revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/cache", () => spies);

import { refreshViewerPages, VIEWER_PAGES_TAG } from "@/lib/cache/viewer-pages";

const ROOT = path.resolve(__dirname, "../../..");
const SCANNED = ["app", "lib", "components", "proxy.ts"];
/** The callers that change what EVERY page draws. */
const SITE_WIDE_PURGE_ALLOWED = ["app/api/admin/rebake-marked/route.ts", "lib/cards/auto-rebake.ts"];

function sourceFiles(target: string): string[] {
  const full = path.join(ROOT, target);
  if (/\.(tsx?|mjs)$/.test(target)) return [target];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) return sourceFiles(child);
    return /\.(tsx?|mjs)$/.test(entry.name) ? [child] : [];
  });
}

/** The code of a file: its comment lines dropped (a comment may name the call). */
const codeOf = (source: string) =>
  source
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
    .join("\n");

const files = SCANNED.flatMap(sourceFiles).map((file) => ({ file, source: codeOf(readFileSync(path.join(ROOT, file), "utf8")) }));
/** `revalidatePath("/", "layout")`, however it is quoted or spaced. */
const SITE_WIDE_PURGE = /revalidatePath\(\s*["'`]\/["'`]\s*,\s*["'`]layout["'`]\s*\)/;
const count = (source: string, needle: string) => source.split(needle).length - 1;
const read = (file: string) => files.find((entry) => entry.file === file)!.source;

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockClear();
});

describe("refreshViewerPages", () => {
  it("expires the viewer tag and no path", () => {
    refreshViewerPages();
    expect(spies.updateTag.mock.calls).toEqual([[VIEWER_PAGES_TAG]]);
    expect(spies.revalidatePath).not.toHaveBeenCalled();
    expect(spies.revalidateTag).not.toHaveBeenCalled();
  });

  it("no cached read or page carries the viewer tag", () => {
    const users = files
      .filter(({ file, source }) => file !== "lib/cache/viewer-pages.ts" && /VIEWER_PAGES_TAG|["'`]viewer-pages["'`]/.test(source))
      .map(({ file }) => file);
    expect(users, "the tag is a signal for the browser: tagging a cached entry with it would expire that entry on every sign-in").toEqual([]);
  });
});

describe("a site-wide purge", () => {
  it("the scan reads the action files", () => {
    expect(files.length).toBeGreaterThan(500);
    for (const file of ["app/(auth)/actions.ts", "lib/onboarding/actions.ts", "lib/account/security-actions.ts"]) {
      expect(files.some((entry) => entry.file === file), file).toBe(true);
    }
  });

  it("is made only by the re-bake sweeps", () => {
    const callers = files.filter(({ source }) => SITE_WIDE_PURGE.test(source)).map(({ file }) => file);
    expect(
      callers.sort(),
      'revalidatePath("/", "layout") expires EVERY cached page — to refresh the browser after the viewer changed, call refreshViewerPages(); to refresh one surface, name it',
    ).toEqual([...SITE_WIDE_PURGE_ALLOWED].sort());
  });

  it("every sign-in, sign-out and onboarding step refreshes the browser instead", () => {
    // Each place that purged the site now sends the browser's signal: a count
    // that drops means a path lost it and shows the page as it was.
    expect(count(read("app/(auth)/actions.ts"), "refreshViewerPages();")).toBe(5);
    expect(count(read("lib/account/security-actions.ts"), "refreshViewerPages();")).toBe(1);
    expect(count(read("lib/onboarding/actions.ts"), "refreshViewerPages();")).toBe(2);
  });

  it("an onboarding rename of an account with cards expires the card pages, as the Settings rename does", () => {
    const onboarding = read("lib/onboarding/actions.ts");
    expect(onboarding).toMatch(/before\.username !== parsed\.data\.username/);
    expect(onboarding).toMatch(/if \(count !== 0\) revalidateEveryCardPage\(\);/);
  });
});
