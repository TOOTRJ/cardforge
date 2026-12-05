import { test, expect } from "@playwright/test";
import { e2eCredentials, signIn } from "./helpers/sign-in";

// ---------------------------------------------------------------------------
// /admin/frame-requests (TODO 1.6) through the real stack: migration 0123's
// admin_frame_request_counts() read by the seeded ADMIN e2e user, over the
// rows supabase/seeds/21_frame_requests.sql plants on every seeded database
// — both groups (D1), users-first order (D4), the "not in registry" flag
// (D6). Read-only. Needs the seeded local stack (.env.e2e); CI runs it.
// ---------------------------------------------------------------------------

test.describe("admin frame requests", () => {
  test.skip(!e2eCredentials(), "Set SUPABASE_E2E_USER_EMAIL + SUPABASE_E2E_USER_PASSWORD to run.");

  test("lists the seeded frames in two groups, with the for-good families collapsed", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/frame-requests?window=all");

    await expect(
      page.getByRole("heading", { name: "Most-requested missing frames" }),
    ).toBeVisible();

    const missing = page.getByRole("table", { name: "Missing frames" });
    // Eiganjo, Seat of the Empire NEO #413: a crowned borderless land (the
    // land masters have no crowned twin). Sheoldred DMU #435 sat here until Borderless drew its
    // crown (4.6f, wave 2a), Zilortha IKO #275 until it drew the nickname
    // plate (6.3a): both import exact now, so the seed moved to a gap no
    // frame draws.
    const eiganjo = missing.locator('tr[data-signature="borderless/land+crown"]');
    await expect(eiganjo).toContainText("Borderless land");
    await expect(eiganjo).toContainText("window-cropped");
    await expect(eiganjo.getByRole("link", { name: /NEO #413/ })).toHaveAttribute(
      "href",
      "https://scryfall.com/card/neo/413",
    );
    // Distinct users first (D4): the Japan showcase (3 users, 3 requests)
    // outranks NEO #413 (2 users, 6 requests).
    await expect(missing.locator("tbody tr").first()).toHaveAttribute("data-signature", "japan-showcase");
    // A key no registry rule has is flagged (D6).
    await expect(
      missing.locator('tr[data-signature="retired/seed-example"]').getByText("not in registry"),
    ).toBeVisible();

    // Exact frames waiting for verification sit in their own group (D1):
    // Fire // Ice DMR #215 on the split frame, which production (and so
    // supabase/seed.sql) hasn't verified in any colour.
    const unverified = page.getByRole("table", { name: "Not yet verified" });
    await expect(unverified.locator('tr[data-signature="layout/2015"]')).toBeVisible();
    await expect(unverified.locator('tr[data-signature="layout/2015"]')).toContainText("Split frame");
    await expect(missing.locator('tr[data-signature="layout/2015"]')).toHaveCount(0);
    // Aven Mindcensor FUT #18 waits on the Future Sight frame (4.15), which
    // production hasn't verified. Its row is 120 days old: all time shows
    // it, 30 days doesn't.
    await expect(unverified.locator('tr[data-signature="future"]')).toBeVisible();
    await expect(missing.locator('tr[data-signature="future"]')).toHaveCount(0);

    // The poster family sits in the collapsed "Unsupported for good" group.
    await expect(page.getByText("Artist-lettered borderless poster")).toBeHidden();
    await page.getByText(/Unsupported for good/).click();
    await expect(page.getByText("Artist-lettered borderless poster")).toBeVisible();

    await page.getByRole("link", { name: "30 days" }).click();
    await expect(page).toHaveURL(/\/admin\/frame-requests$/);
    await expect(
      page.getByRole("table", { name: "Not yet verified" }).locator('tr[data-signature="layout/2015"]'),
    ).toBeVisible();
    await expect(page.locator('tr[data-signature="future"]')).toHaveCount(0);
  });
});
