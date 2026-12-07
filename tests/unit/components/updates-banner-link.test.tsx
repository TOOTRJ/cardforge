// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

afterEach(cleanup);

// ---------------------------------------------------------------------------
// The what's-new ribbon's one link (2026-12-07): "See what's new" opens the
// headline update's entry on /news — never the update's own link, which is
// its "Try it now" button there. A post linking to /create sent the ribbon
// to the creator. With teasers alone ("Next up", no headline) it opens the
// "Coming soon" column.
// ---------------------------------------------------------------------------

const banner = vi.hoisted(() => ({ content: null as unknown }));
vi.mock("@/lib/updates/queries", () => ({
  getBannerContent: async () => banner.content,
}));
const nav = vi.hoisted(() => ({ pathname: "/gallery" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { UpdatesBanner } from "@/components/marketing/updates-banner";

const HEADLINE = {
  id: "5d29de3a-fcf3-4dbb-bb76-826daf05f6e9",
  title: "20+ new frames added!",
  summary: "A big week in the PipGlyph frame workshop",
  link_href: "/create",
};
const UPCOMING = { id: "76cabca0-78d8-49a0-8bcd-ee6ef1212e92", title: "New custom Pip tool" };

async function ribbonHref(slice: { headline: unknown; upcoming: unknown[] }, pathname: string) {
  banner.content = { enabled: true, home: slice, site: slice };
  nav.pathname = pathname;
  render((await UpdatesBanner())!);
  return screen.getByRole("link", { name: /See what.s new/ }).getAttribute("href");
}

describe("the what's-new ribbon's link", () => {
  it("opens the headline's entry on /news, not the update's own link (every page and the home page)", async () => {
    for (const pathname of ["/gallery", "/"]) {
      const href = await ribbonHref({ headline: HEADLINE, upcoming: [UPCOMING] }, pathname);
      expect(href).toBe(`/news#update-${HEADLINE.id}`);
      cleanup();
    }
  });

  it("an update with no link of its own goes to the same place", async () => {
    expect(await ribbonHref({ headline: { ...HEADLINE, link_href: null }, upcoming: [] }, "/gallery")).toBe(
      `/news#update-${HEADLINE.id}`,
    );
  });

  it("teasers alone open the Coming soon column", async () => {
    expect(await ribbonHref({ headline: null, upcoming: [UPCOMING] }, "/gallery")).toBe("/news#upcoming-heading");
  });
});
