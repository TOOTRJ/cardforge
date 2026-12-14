import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";

// ---------------------------------------------------------------------------
// The day-long cached reads (lib/cache/lifetimes.ts).
//
// A static page lives no longer than the shortest-lived cached read in its
// render. The header's reads are in EVERY page and the frame overrides in
// every card page, so at five minutes they made the whole site five-minute
// pages. They live a day — which is only sound while each is TAGGED, keyed by
// the deployment (a new one never starts on an old copy), and every writer of
// its data expires the tag; the two that change by the clock are expired by
// the cron (lib/cache/scheduled-purges.ts).
// ---------------------------------------------------------------------------

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(child);
    return /\.tsx?$/.test(entry.name) ? [child] : [];
  });
}

/** Each day-long read: its module, its tag, and where the tag is expired. */
const READS = [
  { file: "lib/updates/queries.ts", tag: "SITE_UPDATES_TAG", reads: 2, purgedBy: ["lib/updates/actions.ts", "lib/cache/scheduled-purges.ts"] },
  { file: "lib/challenges/queries.ts", tag: "CHALLENGE_NAV_TAG", reads: 1, purgedBy: ["lib/challenges/actions.ts", "lib/cache/scheduled-purges.ts"] },
  { file: "lib/cards/frame-profile-overrides.ts", tag: "FRAME_PROFILE_OVERRIDES_TAG", reads: 1, purgedBy: ["lib/cards/frame-profile-override-actions.ts"] },
  { file: "lib/creator/lab.ts", tag: "CREATOR_LAB_TAG", reads: 1, purgedBy: ["lib/creator/lab-actions.ts"] },
] as const;

/**
 * The card page's TAGGER uses the lifetime too, and is not a read: a small
 * per-card entry whose tags and lifetime are handed to the static card page
 * (held by tests/unit/cache/card-page-embeds.test.ts, with its writers).
 */
const CARD_PAGE_TAGGER = "lib/cache/card-page-embeds.ts";

describe("the day-long cached reads", () => {
  it("is one day", () => {
    expect(TAG_PURGED_CACHE_SECONDS).toBe(86_400);
  });

  it("this list names every read that uses the lifetime", () => {
    const users = [...sourceFiles("lib"), ...sourceFiles("app"), ...sourceFiles("components")]
      .filter((file) => file !== "lib/cache/lifetimes.ts" && read(file).includes("TAG_PURGED_CACHE_SECONDS"))
      .sort();
    expect(users, "a new day-long read joins READS, with the writers that expire its tag").toEqual(
      [...READS.map((entry) => entry.file), CARD_PAGE_TAGGER].sort(),
    );
  });

  it("the card page's tagger is keyed per card and hands the page the lifetime", () => {
    const source = read(CARD_PAGE_TAGGER);
    expect(source).toContain('["card-page-embeds", embeds.cardId]');
    expect(source).toContain("revalidate: complete ? TAG_PURGED_CACHE_SECONDS : UNTAGGED_CARD_PAGE_SECONDS,");
    // The page's own number is the same day: the two are one lifetime.
    expect(read("app/(marketing)/card/[username]/[slug]/page.tsx")).toMatch(
      new RegExp(`^export const revalidate = ${TAG_PURGED_CACHE_SECONDS};$`, "m"),
    );
  });

  it.each(READS)("$file is tagged and keyed by the deployment", ({ file, tag, reads }) => {
    const source = read(file);
    const options = source.match(/\{ revalidate: TAG_PURGED_CACHE_SECONDS, tags: \[(\w+)\] \}/g) ?? [];
    expect(options).toHaveLength(reads);
    for (const option of options) expect(option).toContain(`tags: [${tag}]`);
    // The key part before the options: `[TAG, …, BUILD_ID],`.
    const keys = source.match(/\[[^\]\n]*\bBUILD_ID\],\n\s*\{ revalidate: TAG_PURGED_CACHE_SECONDS/g) ?? [];
    expect(keys, "a day-long read is keyed by BUILD_ID: a deployment reads afresh").toHaveLength(reads);
    // No five-minute read left beside it.
    expect(source).not.toMatch(/revalidate: 300\b/);
  });

  it.each(READS)("every writer of $tag's data expires the tag", ({ tag, purgedBy }) => {
    for (const file of purgedBy) {
      expect(read(file), `${file} expires ${tag}`).toMatch(new RegExp(`(?:updateTag|revalidateTag)\\(${tag}\\b`));
    }
  });

  it("the header and the card page draw no shorter-lived cached read", () => {
    // What a page of the marketing shell reads through unstable_cache, and
    // the card page on top: each is one of the day-long reads above.
    const shell = read("components/layout/app-shell.tsx") + read("components/layout/challenge-nav-badge.tsx") + read("components/marketing/updates-banner.tsx");
    expect(shell).toMatch(/getNavChallenge|ChallengeNavBadge/);
    expect(read("components/marketing/updates-banner.tsx")).toMatch(/getBannerContent\(\)/);
    expect(read("components/layout/challenge-nav-badge.tsx")).toMatch(/getNavChallenge\(\)/);
    expect(read("components/cards/card-detail-content.tsx")).toMatch(/getFrameProfileOverrides\(\)/);
  });
});
