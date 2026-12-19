import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "@/components/ui/link";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getFrameProfileOverrides } from "@/lib/cards/frame-profile-overrides";
import { PageHeader } from "@/components/layout/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { ProfileForm } from "@/components/auth/profile-form";
import { ProfileMediaField } from "@/components/profile/profile-media-field";
import { EmailPreferencesPanel } from "@/components/settings/email-preferences-panel";
import { getMyEmailPreferences } from "@/lib/email/preferences";
import { isGeneratedUsername } from "@/lib/auth/usernames";
import { PinnedCardsPicker } from "@/components/auth/pinned-cards-picker";
import { UsagePanel } from "@/components/settings/usage-panel";
import { CUSTOM_PIPS_HREF } from "@/lib/pips/href";
import { ThemePreference } from "@/components/settings/theme-preference";
import { DeleteAccountDialog } from "@/components/settings/delete-account-dialog";
import { BillingPanel } from "@/components/settings/billing-panel";
import { LocalDate } from "@/components/ui/local-date";
import { ExportWatermarkPanel } from "@/components/settings/export-watermark-panel";
import { SecurityPanel } from "@/components/settings/security-panel";
import { BillingReturnToast } from "@/components/billing/billing-return-toast";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getEntitlements } from "@/lib/billing/entitlements";
import { planEndingOf } from "@/lib/billing/plan-ending";
import { isBillingEnabled } from "@/lib/billing/flags";
import { listPublicCardsByOwner } from "@/lib/cards/queries";
import { drawableMediaUrl } from "@/lib/media/media-urls";
import { listProfileLinks, listProfileStores } from "@/lib/profile/links-queries";
import {
  ProfileLinksEditor,
  ProfileStoresEditor,
} from "@/components/settings/profile-links-editor";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your PipGlyph profile and preferences.",
  robots: { index: false, follow: false },
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const user = await getCurrentUser();
  const profile = await getCurrentProfile();
  const entitlements = await getEntitlements();
  // The viewer's own calendar day (Stripe's portal shows the same one).
  const renewLabel = entitlements.currentPeriodEnd ? (
    <LocalDate iso={entitlements.currentPeriodEnd} />
  ) : null;

  const emailPreferences = await getMyEmailPreferences();
  const [profileLinks, profileStores] = profile
    ? await Promise.all([listProfileLinks(profile.id), listProfileStores(profile.id)])
    : [[], []];
  // "Incomplete" = still on the handle the signup trigger minted.
  const profileIncomplete = isGeneratedUsername(profile?.username);

  return (
    <DashboardShell readable>
      {isBillingEnabled() ? (
        <Suspense fallback={null}>
          <BillingReturnToast />
        </Suspense>
      ) : null}
      <PageHeader
        eyebrow="Account"
        title="Settings"
        description="Manage your public profile and account."
        actions={
          profileIncomplete ? (
            <Badge variant="accent">Profile incomplete</Badge>
          ) : (
            <Badge variant="primary">Profile complete</Badge>
          )
        }
      />

      <div className="mt-10 grid gap-4">
        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Avatar & banner
            </h3>
            <p className="text-sm leading-6 text-muted">
              The imagery on your public profile. Upload your own (PNG, JPEG,
              WebP or GIF, up to 8 MB) or pick from the built-in set.
            </p>
          </div>
          <div className="flex flex-col gap-8">
            <ProfileMediaField
              kind="avatar"
              currentUrl={drawableMediaUrl("avatar", profile?.avatar_url, profile?.id)}
              label="Avatar"
              hint="Square crops look best — 256×256 or larger."
            />
            <ProfileMediaField
              kind="banner"
              currentUrl={drawableMediaUrl("banner", profile?.banner_url, profile?.id)}
              label="Banner"
              hint="Wide aspect (≈ 4:1). Renders at the top of your profile."
            />
          </div>
        </SurfaceCard>

        <SurfaceCard as="section" aria-labelledby="settings-pips" className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 id="settings-pips" className="font-display text-sm font-semibold tracking-wide text-foreground">
              Custom pips
            </h2>
            <p className="text-xs leading-5 text-muted">
              Your own mana symbol art now lives with the other tools.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0 self-start sm:self-auto">
            <Link href={CUSTOM_PIPS_HREF}>Manage custom pips</Link>
          </Button>
        </SurfaceCard>

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Public profile
            </h3>
            <p className="text-sm leading-6 text-muted">
              Your identity, bio, accent color, and social links appear on
              your profile page and next to every card you publish.
            </p>
            {profileIncomplete ? (
              <p className="mt-2 text-xs leading-5 text-accent">
                You&apos;re still on the handle we minted at signup — claim one
                that&apos;s yours.
              </p>
            ) : null}
          </div>
          <ProfileForm
            email={user?.email ?? ""}
            defaultValues={{
              username: profile?.username ?? "",
              display_name: profile?.display_name ?? "",
              bio: profile?.bio ?? "",
              website_url: profile?.website_url ?? "",
              accent_color: profile?.accent_color ?? "",
              twitter_url: profile?.twitter_url ?? "",
              bluesky_url: profile?.bluesky_url ?? "",
              instagram_url: profile?.instagram_url ?? "",
              youtube_url: profile?.youtube_url ?? "",
              tiktok_url: profile?.tiktok_url ?? "",
              discord_url: profile?.discord_url ?? "",
              github_url: profile?.github_url ?? "",
            }}
          />
        </SurfaceCard>

        <SurfaceCard
          id="links"
          className="grid scroll-mt-24 gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              More links
            </h3>
            <p className="text-sm leading-6 text-muted">
              Your decks on Moxfield or Archidekt, your stream, your Patreon —
              up to 12 links, shown with their icons on your profile. Each is
              checked against its site&apos;s address; &ldquo;Other link&rdquo;
              takes any https:// page.
            </p>
          </div>
          <ProfileLinksEditor
            initialRows={profileLinks.map((link) => ({
              choice: link.kind,
              url: link.url,
              text: link.label ?? "",
            }))}
          />
        </SurfaceCard>

        <SurfaceCard
          id="stores"
          className="grid scroll-mt-24 gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Store cards
            </h3>
            <p className="text-sm leading-6 text-muted">
              Sell cards on TCGplayer, eBay, Whatnot or Cardmarket? Add up to
              4 stores and your profile shows a &ldquo;Visit store&rdquo; card
              for each. Titles are public: keep them free of strong language.
            </p>
            <p className="mt-2 text-xs leading-5 text-subtle">
              Link your real shop. Wizards of the Coast&apos;s Fan Content
              Policy doesn&apos;t allow selling proxies of real Magic cards,
              so don&apos;t present your PipGlyph designs as ones for sale.
            </p>
          </div>
          <ProfileStoresEditor
            initialRows={profileStores.map((store) => ({
              choice: store.platform,
              url: store.url,
              text: store.title ?? "",
            }))}
          />
        </SurfaceCard>

        <SurfaceCard
          id="security"
          className="grid scroll-mt-24 gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Sign-in &amp; security
            </h3>
            <p className="text-sm leading-6 text-muted">
              The email address and password you sign in with, and the devices
              that are signed in.
            </p>
          </div>
          <SecurityPanel
            email={user?.email ?? ""}
            providers={Array.from(
              new Set((user?.identities ?? []).map((identity) => identity.provider)),
            )}
            emailJustChanged={notice === "email-changed"}
          />
        </SurfaceCard>

        <SurfaceCard
          id="email"
          className="grid scroll-mt-24 gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Email
            </h3>
            <p className="text-sm leading-6 text-muted">
              What we send to {user?.email ?? "your address"}. Security emails
              about your account are always sent.
            </p>
          </div>
          <EmailPreferencesPanel
            initial={{
              account: emailPreferences.account,
              activity: emailPreferences.activity,
              newsletter: emailPreferences.newsletter,
            }}
            suppressed={emailPreferences.suppressed}
          />
        </SurfaceCard>

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Pinned cards
            </h3>
            <p className="text-sm leading-6 text-muted">
              Pin up to three public cards to the top of your profile. New
              visitors see these first.
            </p>
          </div>
          <Suspense fallback={<PinnedSkeleton />}>
            <PinnedCardsSection
              userId={user?.id ?? null}
              initialPinned={profile?.pinned_card_ids ?? []}
            />
          </Suspense>
        </SurfaceCard>

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Preferences
            </h3>
            <p className="text-sm leading-6 text-muted">
              Editor defaults applied to new cards. These aren&apos;t
              editable yet — customizable preferences are on the roadmap.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {/* Mirrors defaultValuesFor() in lib/creator/card-fields.ts —
                new cards start Public (art-less saves are demoted to draft). */}
            <Row label="Default visibility" value="Public" />
            <Row label="Default rarity" value="Common" />
            <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-background/40 px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Theme
              </span>
              <ThemePreference />
            </div>
          </div>
        </SurfaceCard>

        {isBillingEnabled() ? (
          <SurfaceCard
            id="billing"
            className="grid scroll-mt-24 gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <div className="flex flex-col gap-1">
              <h3 className="font-display text-lg font-semibold text-foreground">
                Subscription &amp; billing
              </h3>
              <p className="text-sm leading-6 text-muted">
                Your plan, renewal, and AI credit balance. Manage or cancel any
                time through the secure Stripe portal.
              </p>
            </div>
            <BillingPanel
              tier={entitlements.tier}
              isPaid={entitlements.isPaid}
              // A paying plan under a free-days hold reads `trialing` on
              // Stripe (0181): the panel's words are a plan's — "Renews on",
              // never "Your free trial ends on".
              status={profile?.subscription_held_from === "active" ? "active" : entitlements.status}
              credits={entitlements.credits}
              renewLabel={renewLabel}
              cancelAtPeriodEnd={entitlements.cancelAtPeriodEnd}
              planEnding={planEndingOf(profile)}
              hasBillingAccount={Boolean(profile?.stripe_customer_id)}
            />
          </SurfaceCard>
        ) : null}

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Card watermark
            </h3>
            <p className="text-sm leading-6 text-muted">
              Paid plans can print a short custom mark in the footer of every
              card you download. Previews, gallery images and shared links
              always carry the PipGlyph mark instead.
            </p>
          </div>
          <ExportWatermarkPanel
            initialText={profile?.export_watermark_text ?? null}
            canCustomize={entitlements.removeWatermark}
          />
        </SurfaceCard>

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Usage
            </h3>
            <p className="text-sm leading-6 text-muted">
              Live counters and a 30-day trend for AI assistant calls and
              Scryfall lookups. Quotas reset on a rolling basis — there&apos;s
              no calendar-day cut-off.
            </p>
          </div>
          <Suspense fallback={<UsagePanelSkeleton />}>
            <UsagePanel />
          </Suspense>
        </SurfaceCard>

        <SurfaceCard className="grid gap-6 p-6 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-lg font-semibold text-foreground">
              Your data &amp; account
            </h3>
            <p className="text-sm leading-6 text-muted">
              Export everything you&apos;ve created, or permanently delete your
              account.
            </p>
          </div>
          <div className="flex flex-col divide-y divide-border/60">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium text-foreground">
                  Export your data
                </p>
                <p className="text-xs text-muted">
                  Download your profile, cards, decks, and comments as a JSON file.
                </p>
              </div>
              <Button asChild variant="secondary">
                <a href="/api/account/export">
                  <Download className="h-4 w-4" aria-hidden /> Download
                </a>
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium text-foreground">
                  Delete account
                </p>
                <p className="text-xs text-muted">
                  Permanently remove your account and everything you&apos;ve made.
                  This can&apos;t be undone.
                </p>
              </div>
              <DeleteAccountDialog />
            </div>
          </div>
        </SurfaceCard>
      </div>
    </DashboardShell>
  );
}

async function PinnedCardsSection({
  userId,
  initialPinned,
}: {
  userId: string | null;
  initialPinned: string[];
}) {
  if (!userId) {
    return (
      <p className="text-sm text-muted">Sign in to pin cards to your profile.</p>
    );
  }
  const cards = await listPublicCardsByOwner(userId, { limit: 48 });
  return (
    <PinnedCardsPicker
      cards={cards}
      initialPinned={initialPinned}
      profileOverrides={await getFrameProfileOverrides()}
    />
  );
}

function PinnedSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="aspect-[3/4] w-full rounded-md" />
      ))}
    </div>
  );
}

function UsagePanelSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      {[0, 1].map((i) => (
        <SurfaceCard key={i} className="flex flex-col gap-4 p-6">
          <div className="flex items-center gap-3">
            <Skeleton shape="circle" className="h-9 w-9" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-2.5 w-3/4" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
          <Skeleton className="h-16" />
        </SurfaceCard>
      ))}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-background/40 px-4 py-3">
      <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
        {label}
      </span>
      <span className="text-sm text-foreground">{value}</span>
    </div>
  );
}
