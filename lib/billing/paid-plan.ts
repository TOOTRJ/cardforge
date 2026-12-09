import "server-only";

import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { isBillingEnabled } from "@/lib/billing/flags";
import { effectiveTierForProfile } from "@/lib/billing/entitlements";

// ---------------------------------------------------------------------------
// Is THIS user on a paid plan right now? (owner 2026-12-09: the upload
// counter and the Scryfall art import give paid plans more room.)
//
// Read BY ID with the service role, so it answers the same in a request, a
// job step or a cron run — getEntitlements() reads the session's profile and
// knows nothing outside a request. The answer is getEntitlements()'s
// `isPaid`: Plus or Pro while its perks apply (trial and the dunning grace
// included, the higher of a comp — effectiveTierForProfile), an admin, and
// everyone while billing is off (the app is unlocked then). A profile that
// can't be read is FREE: a limit that fails toward the lower number, never
// toward the higher one.
// ---------------------------------------------------------------------------

const PLAN_COLUMNS =
  "is_admin, subscription_tier, subscription_status, comp_tier, comp_expires_at, payment_failed_at";

export async function hasPaidPlan(userId: string): Promise<boolean> {
  if (!isBillingEnabled()) return true;
  if (!userId || !isAdminConfigured()) return false;
  try {
    const { data, error } = await createAdminClient()
      .from("profiles")
      .select(PLAN_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return false;
    if (data.is_admin) return true;
    return effectiveTierForProfile(data) !== "free";
  } catch {
    return false;
  }
}
