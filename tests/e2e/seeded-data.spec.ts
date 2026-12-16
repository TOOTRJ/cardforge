import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";

// ---------------------------------------------------------------------------
// The seed is only useful if the REAL app can render it: through RLS, as an
// anonymous visitor, with the structured planeswalker / saga content intact.
// supabase/seeds/10_dev_data.sql feeds every preview branch, the shared dev
// database and the local stack — so a seed row the app chokes on would break
// all three at once. These are read-only and need no sign-in.
//
// Only meaningful against the seeded local stack (see tests/README.md).
// ---------------------------------------------------------------------------

const hasLocalStack = existsSync(".env.e2e");

test.describe("seeded dev data renders", () => {
  test.skip(!hasLocalStack, "Needs the seeded local Supabase stack (.env.e2e).");

  test("gallery lists the seeded public cards — and never the private ones", async ({
    page,
  }) => {
    // Each card is looked up by NAME: a page in date order is no place to
    // find a seeded card — every new public seed moves it (4.86's dungeon
    // pushed the 60-day-old Cinderwing Matriarch onto page 2).
    await page.goto("/gallery/browse?q=cinderwing+matriarch");
    await expect(
      page.getByRole("link", { name: /cinderwing matriarch/i }).first(),
    ).toBeVisible();
    // The seeded PUBLIC dungeon (TODO 4.86): a dungeon's tile is listed too.
    await page.goto("/gallery/browse?q=the+drowned+archive");
    await expect(
      page.getByRole("link", { name: /the drowned archive/i }).first(),
    ).toBeVisible();
    // A seeded DRAFT and a seeded UNLISTED card must not leak into the
    // gallery — not even when searched for by name (search ANDs the words).
    for (const name of ["untitled dragon idea", "void tithe"]) {
      await page.goto(`/gallery/browse?q=${encodeURIComponent(name)}`);
      await expect(page.getByText("No cards match")).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(name, "i") })).toHaveCount(0);
    }
  });

  test("a seeded creator's public profile shows PUBLIC cards only", async ({ page }) => {
    await page.goto("/profile/dev_artist");
    await expect(
      page.getByRole("heading", { name: "Ari the Artificer", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /thornback behemoth/i }).first(),
    ).toBeVisible();
    // "Void Tithe" is seeded UNLISTED: reachable by link, never listed here —
    // and not counted in the cards section's "N public cards" (dev_artist has
    // 16 public cards: 14, plus Veyra's emblem since 6.23's seed, plus The
    // Drowned Archive since 4.86's — its two other dungeons are unlisted),
    // nor in the hero's "Cards" stat, which links to that section.
    await expect(page.getByRole("link", { name: /void tithe/i })).toHaveCount(0);
    await expect(page.getByText(/^16 public cards$/)).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Stats" }).getByRole("link", { name: /^16\s*cards$/i }),
    ).toBeVisible();
  });

  test("an unlisted card still opens by direct link", async ({ page }) => {
    await page.goto("/card/dev_artist/void-tithe");
    await expect(page.getByRole("heading", { name: "Void Tithe", exact: true })).toBeVisible();
  });

  test("the seeded planeswalker and saga pages open, with their comments", async ({
    page,
  }) => {
    // Not asserting the ability / chapter TEXT here: the card detail page
    // doesn't pass face_content to its live preview yet (open item in TODO.md,
    // "hand-builds the front-face <CardPreview> bag"). When that lands, add
    // `getByText(/draw a card, then discard a card/i)` — the seed has it.
    await page.goto("/card/dev_artist/veyra-stormbound");
    await expect(
      page.getByRole("heading", { name: "Veyra, Stormbound", exact: true }),
    ).toBeVisible();
    // \s+: the preview joins its type line with no-break spaces (displayLine),
    // and a regex matches the raw text.
    await expect(page.getByText(/legendary\s+planeswalker\s+—\s+veyra/i).first()).toBeVisible();
    await expect(page.getByText(/the -2 feels right at four loyalty/i)).toBeVisible();

    await page.goto("/card/dev_artist/the-sundering-of-aldmoor");
    await expect(
      page.getByRole("heading", { name: "The Sundering of Aldmoor", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/enchantment\s+—\s+saga/i).first()).toBeVisible();
  });

  test("the seeded tokens print \"Token\" first on their card pages (TODO 3b.15)", async ({ page }) => {
    // \s+: the preview joins its type line with no-break spaces.
    for (const [path, line] of [
      ["/card/dev_artist/beast-token", /token\s+creature\s+—\s+beast/i],
      ["/card/dev_pro/treasure-token", /token\s+artifact\s+—\s+treasure/i],
      ["/card/dev_pro/glimmer-token", /token\s+enchantment\s+creature\s+—\s+glimmer/i],
    ] as const) {
      await page.goto(path);
      await expect(page.getByText(line).first()).toBeVisible();
    }
    // The Copy prints a bare "Token" (its "Card details" type line, then the
    // rarity: "Token · Common").
    await page.goto("/card/dev_pro/copy-token");
    await expect(page.getByRole("heading", { name: "Copy", exact: true })).toBeVisible();
    await expect(page.getByTestId("card-text-type").locator(":scope > span").first()).toHaveText(/^Token$/);
  });

  test("the seeded public deck and challenges are browsable", async ({ page }) => {
    await page.goto("/decks");
    await expect(
      page.getByRole("link", { name: /cinderwing dragonstorm/i }).first(),
    ).toBeVisible();

    await page.goto("/challenges");
    await expect(page.getByText(/arcane frontiers/i).first()).toBeVisible();
    await expect(page.getByText(/tiny titans/i).first()).toBeVisible();
  });

  test("the un-onboarded account has no public profile content to leak", async ({
    page,
  }) => {
    const response = await page.goto("/profile/dev_new");
    // Exists (200) but owns nothing public.
    expect(response?.status()).toBeLessThan(500);
    await expect(page.getByRole("link", { name: /cinderwing/i })).toHaveCount(0);
  });
});
