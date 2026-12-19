import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { cache, Suspense } from "react";
import { ArrowRight, Flame, Sparkles, Users } from "lucide-react";
import { MarketingHero } from "@/components/marketing/marketing-hero";
import { CreateCtaLink } from "@/components/marketing/create-cta-link";
import { listFeaturedHomeCards } from "@/lib/featured/queries";
import { FeatureGrid } from "@/components/marketing/feature-grid";
import { CardPreviewPlaceholder } from "@/components/cards/card-preview-placeholder";
import {
  TrendingCardsSection,
  TrendingCardsSectionSkeleton,
} from "@/components/gallery/trending-cards-section";
import { Button } from "@/components/ui/button";
import { GlyphDivider } from "@/components/ui/glyph-divider";
import { StarfieldBackdrop } from "@/components/ui/starfield-backdrop";
import { GUIDE_LINKS } from "@/components/marketing/guide-cross-links";
import { StatBadge } from "@/components/ui/stat-badge";
import { PLANS, capacityHoldsLine, savedCardsLine } from "@/lib/billing/plans";
import { isBillingEnabled } from "@/lib/billing/flags";
import { getSavedCardCounts, listTrendingCardsByRange } from "@/lib/cards/queries";
import { TRENDING_RANGE_WORDS, type TrendingRange } from "@/lib/cards/trending";
import { ROW_MAX } from "@/components/gallery/card-row";
import { countPublicDecks } from "@/lib/decks/queries";
import { countPublicCreators } from "@/lib/creators/queries";
import {
  formatStatNumber,
  homeStatBadges,
  type HomeCounts,
} from "@/lib/marketing/home-stats";
import { listPublishedArticles } from "@/lib/content/article-catalog";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { readVerifiedFrameKeysPublic } from "@/lib/cards/frame-reviews";
import { PageContainer } from "@/components/layout/page-container";
import { FeaturedDeckThemes } from "@/components/decks/featured-deck-themes";
import { CardGrid, CARD_GRID_SIZES } from "@/components/cards/card-grid";

// Self-canonical for the homepage. Other metadata (title, OG, etc.) is
// inherited from the root layout; this just pins the canonical to "/" so it
// doesn't fall through to the metadataBase root ambiguously.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// ISR: the homepage is identical for every viewer (stats + trending use
// the cookie-free public client; auth chrome is the client island), so
// it's served from the CDN and re-baked at most every 5 minutes. Card
// mutations also purge it eagerly via revalidatePath("/").
export const revalidate = 300;

const galleryPlaceholder = [
  {
    title: "Sablethorn Pact",
    cost: "{2}{B}{B}",
    cardType: "enchantment" as const,
    rarity: "rare" as const,
    colorIdentity: "black" as const,
    artistCredit: "Anya Vale",
  },
  {
    title: "Verdant Reliquary",
    cost: "{1}{G}",
    cardType: "artifact" as const,
    rarity: "uncommon" as const,
    colorIdentity: "green" as const,
    artistCredit: "K. Mori",
  },
  {
    title: "Stormbound Herald",
    cost: "{2}{U}{R}",
    cardType: "creature" as const,
    rarity: "mythic" as const,
    colorIdentity: "multicolor" as const,
    artistCredit: "Lior Zane",
  },
  {
    title: "Quiet Pilgrim",
    cost: "{W}",
    cardType: "creature" as const,
    rarity: "common" as const,
    colorIdentity: "white" as const,
    artistCredit: "P. Rook",
  },
];

const VIEW_GALLERY_LINK = (
  <Button asChild variant="outline">
    <Link href="/gallery">
      Full gallery
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  </Button>
);

export default async function HomePage() {
  // Admin-curated hero cards (public-client read — keeps this page ISR).
  const featuredCards = await listFeaturedHomeCards();
  return (
    <>
      {/* The what's-new ribbon renders in AppShell, right under the header. */}
      <MarketingHero featured={featuredCards} />

      {/* The admin's featured themed decks (migration 0167), right under
          the hero and above trending (owner 2026-11-04). Cookie-free like
          the rest of the page; no live theme: no section. */}
      {isSupabaseConfigured() ? (
        // No skeleton: the page is prerendered (ISR), and a panel that may
        // turn out to have no theme must not flash in and out.
        <Suspense fallback={null}>
          <FeaturedDeckThemes
            maxThemes={2}
            likeRedirect="/"
            frame={(section) => (
              <PageContainer size="wide" className="pb-6 pt-4">
                {section}
              </PageContainer>
            )}
            action={
              <Link href="/decks" className="inline-flex items-center gap-1 text-sm font-medium text-primary-bright underline-offset-4 hover:underline">
                All community decks
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            }
          />
        </Suspense>
      ) : null}

      {/* Proof before pitch: the trending row right under the featured
          decks — live rank badges, one row, with the pulse line (all-time
          numbers, owner 2026-11-03) and the two doors out (forge one / see
          the gallery). */}
      <PageContainer as="section" size="wide" className="pb-10 pt-4">
        {isSupabaseConfigured() ? (
          <Suspense fallback={<TrendingCardsSectionSkeleton count={ROW_MAX} />}>
            <HomeTrending />
          </Suspense>
        ) : (
          <PlaceholderGallery />
        )}
      </PageContainer>

      <FeatureGrid />

      {/* Stat strip + brand epigraph — the "engineered for precision" band. */}
      <section className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
        <GlyphDivider className="mb-10" />
        {isSupabaseConfigured() ? (
          <Suspense fallback={null}>
            <HomeStats />
          </Suspense>
        ) : null}
        <p className="mx-auto mt-10 max-w-2xl text-center font-display text-lg italic leading-8 text-muted sm:text-xl">
          &ldquo;The finest creations are born from control, intention, and
          imagination.&rdquo;
        </p>
        <GlyphDivider glyph="diamond" className="mt-10" />
      </section>

      {isBillingEnabled() ? (
      <section className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center gap-8 text-center">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-bright">
              Free to start
            </span>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Upgrade when you need more
            </h2>
            <p className="mx-auto max-w-2xl text-base leading-7 text-muted">
              {capacityHoldsLine()}{" "}The card maker is free forever — every
              frame, every card type, every AI tool, with 5 AI credits to
              start. Plans add room for more saved cards, a one-time stock of
              AI credits, watermark-free hi-res downloads, and Pro&apos;s
              deck-aware AI design.
            </p>
          </div>
          <div className="grid w-full gap-4 sm:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.tier}
                className={`flex flex-col gap-1 rounded-xl border bg-surface/80 p-5 text-left ${
                  plan.featured
                    ? "border-gold/45 ring-1 ring-gold/20"
                    : "border-border/70"
                }`}
              >
                <span className="font-display text-lg font-semibold text-foreground">
                  {plan.name}
                </span>
                <span className="font-display text-2xl font-semibold text-foreground">
                  ${plan.priceUsd}
                  <span className="text-sm font-normal text-muted">
                    {plan.priceUsd === 0 ? "" : "/mo"}
                  </span>
                </span>
                <span className="text-sm font-semibold leading-5 text-gold-strong">
                  {savedCardsLine(plan.tier)}
                </span>
                <span className="text-xs leading-5 text-muted">
                  {plan.tagline}
                </span>
              </div>
            ))}
          </div>
          <Button asChild size="lg">
            <Link href="/pricing">
              See full pricing
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
      ) : null}

      <PageContainer as="section" size="wide" className="pb-24">
        <div className="relative overflow-hidden rounded-frame border border-gold/40 bg-linear-to-br from-surface via-surface to-elevated p-8 sm:p-14">
          <div className="absolute inset-0 bg-radial-glow" aria-hidden />
          <StarfieldBackdrop withGlyphs />
          {/* The frame's full width (TODO WD10): the words on the left, the
              two doors on the right from lg — never a narrow box under a
              six-column row. */}
          <div className="relative flex flex-col items-start gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <div className="flex flex-col gap-5">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Ready to craft something legendary?
              </h2>
              <p className="max-w-xl text-base leading-7 text-muted">
                Join the creators already building worlds, one card at a time.
                You&apos;re building more than cards — you&apos;re building a
                legacy.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <CreateCtaLink surface="home_final" />
              </Button>
              <Button asChild size="lg" variant="ghost">
                <Link href="/gallery">Browse the gallery</Link>
              </Button>
            </div>
          </div>
        </div>
      </PageContainer>

      <LatestGuides />

      {/* Guide links — internal links so the SEO landing pages aren't
          orphaned (crawlers weight homepage links heavily). */}
      <PageContainer as="nav" size="wide" aria-label="Guides" className="pb-16">
        <p className="text-center text-sm text-muted">
          Guides:{" "}
          {GUIDE_LINKS.map((g, i) => (
            <span key={g.href}>
              {i > 0 ? " · " : ""}
              <Link
                href={g.href}
                className="font-medium text-primary-bright underline-offset-2 hover:underline"
              >
                {g.label}
              </Link>
            </span>
          ))}
        </p>
      </PageContainer>
    </>
  );
}

// Newest three guides — fresh internal links from the most-crawled page
// (and a freshness signal as the article library grows). The MDX guides and
// the released composer articles — a cached, cookie-free read, so it stays
// static (ISR) with the rest of the homepage.
async function LatestGuides() {
  const articles = (await listPublishedArticles()).slice(0, 3);
  if (articles.length === 0) return null;
  return (
    <PageContainer as="section" size="wide" aria-labelledby="latest-guides" className="pb-16">
      <div className="flex flex-col items-center gap-6 text-center">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-bright">
            From the guides
          </span>
          <h2
            id="latest-guides"
            className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
          >
            Learn the craft
          </h2>
          <p className="mx-auto max-w-2xl text-base leading-7 text-muted">
            Deep dives on costing, oracle text, mana symbols, and more —
            written for people who make their own cards.
          </p>
        </div>
        <ul className="grid w-full gap-4 text-left sm:grid-cols-3 2xl:gap-6">
          {articles.map((a) => (
            <li key={a.slug}>
              <Link
                href={`/articles/${a.slug}`}
                className="group flex h-full flex-col gap-2 rounded-xl border border-border/70 bg-surface/80 p-5 transition-colors hover:border-border-strong"
              >
                <span className="font-display text-base font-semibold text-foreground group-hover:text-primary-bright">
                  {a.title}
                </span>
                <span className="line-clamp-3 text-sm leading-6 text-muted">
                  {a.description}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Button asChild variant="outline">
          <Link href="/articles">
            All guides
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Button>
      </div>
    </PageContainer>
  );
}

/** Every home-page number, read once per render (the stat strip and the
 *  pulse line share it). Cookie-free — the page stays ISR. The cards are
 *  EVERY saved card (owner 2026-11-11: 0207's two totals); creators and
 *  decks are the public ones a visitor can go and see. */
const readHomeCounts = cache(async (): Promise<HomeCounts> => {
  const [saved, creators, decks, verifiedFrames] = await Promise.all([
    getSavedCardCounts(),
    countPublicCreators(),
    countPublicDecks(),
    readVerifiedFrameKeysPublic(),
  ]);
  return {
    cards: saved.cards,
    creators,
    decks,
    // Frames the creator actually offers today — the verified set, counted
    // by template. (The catalogue on disk is bigger; only published frames
    // are an honest number.) A list that couldn't be read (logged) counts
    // none, and homeStatBadges leaves the badge out — no number rather than
    // a wrong one. Not the guest creator's throw (readVerifiedFrameKeysFor-
    // StaticPage): every card save purges this page (revalidatePath("/")),
    // so a throw here could turn a frame-list blip into home-page errors for
    // one badge — the other counts degrade the same way.
    frameStyles: verifiedFrames.unavailable ? 0 : new Set(verifiedFrames.keys.map((key) => key.split("/")[0])).size,
    cardsThisWeek: saved.cardsThisWeek,
  };
});

async function HomeStats() {
  const badges = homeStatBadges(await readHomeCounts());
  return (
    <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
      {badges.map((badge) => (
        <StatBadge key={badge.label} value={badge.value} label={badge.label} />
      ))}
    </div>
  );
}

const HOME_TRENDING_RANGES: readonly TrendingRange[] = ["week", "month", "all"];

async function HomeTrending() {
  // Anonymous mode keeps this page static: no viewer lookup, no cookie
  // read. isAuthed=false just means the tile hearts render the
  // signed-out hint — QuickLikeButton re-checks the session cookie at
  // click time, so signed-in users on the cached page still like fine.
  // This week's row; a quiet week falls back to the month, then all time
  // (migration 0166 never pads a range with cards nobody engaged with), and
  // the words follow the range shown.
  const [byRange, counts] = await Promise.all([
    listTrendingCardsByRange({ ranges: HOME_TRENDING_RANGES, limit: ROW_MAX, anonymous: true }),
    readHomeCounts(),
  ]);
  const range = HOME_TRENDING_RANGES.find((r) => byRange[r].length > 0);
  if (!range) return <PlaceholderGallery />;
  const words = TRENDING_RANGE_WORDS[range];
  return (
    <TrendingCardsSection
      cards={byRange[range]}
      isAuthed={false}
      eyebrow="Trending now"
      heading={words.homeHeading}
      description={`Real cards from real creators — ${words.rankedBy}. Tap one to see it up close.`}
      variant="hero"
      action={VIEW_GALLERY_LINK}
      footer={<TrendingPulseFooter counts={counts} />}
      sizes={CARD_GRID_SIZES}
      // First card images in the viewport — preload instead of lazy-load.
      priority
    />
  );
}

/** The conversion strip under the trending row: everything the community
 *  has forged (all time — owner 2026-11-03), this week's as the small print,
 *  then the two doors — forge a card (free with an account) or browse. */
function TrendingPulseFooter({ counts }: { counts: HomeCounts }) {
  const hasCards = counts.cards > 0;
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold-strong">
          <Flame className="h-3.5 w-3.5" aria-hidden />
          Live from the forge
        </span>
        {hasCards ? (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-gold" aria-hidden />
              <span className="font-semibold tabular-nums text-foreground">{formatStatNumber(counts.cards)}</span>
              {counts.cards === 1 ? "card" : "cards"} forged
            </span>
            {counts.creators > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {/* No "by": the cards count every saved card (private
                    ones and admins' too), the creators only the real
                    creators with a public card. */}
                <Users className="h-3.5 w-3.5 text-gold" aria-hidden />
                <span className="font-semibold tabular-nums text-foreground">{formatStatNumber(counts.creators)}</span>
                {counts.creators === 1 ? "creator" : "creators"}
              </span>
            ) : null}
            {counts.cardsThisWeek > 0 ? (
              <span className="tabular-nums">+{formatStatNumber(counts.cardsThisWeek)} this week</span>
            ) : null}
          </p>
        ) : (
          <p className="text-sm text-muted">Every card here started as a blank frame. Yours can be next.</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild size="lg">
          <CreateCtaLink surface="home_pulse">
            <ArrowRight className="h-4 w-4" aria-hidden />
          </CreateCtaLink>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/gallery">See what&apos;s trending</Link>
        </Button>
      </div>
    </div>
  );
}

function PlaceholderGallery() {
  return (
    <>
      <div className="mb-10 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-bright">
            Gallery preview
          </span>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Cards from the community
          </h2>
          <p className="max-w-2xl text-base leading-7 text-muted">
            Placeholder previews showcase the layout for the public gallery.
            Trending cards will populate here once the community starts forging.
          </p>
        </div>
        {VIEW_GALLERY_LINK}
      </div>

      <CardGrid>
        {galleryPlaceholder.map((card) => (
          <CardPreviewPlaceholder key={card.title} card={card} />
        ))}
      </CardGrid>
    </>
  );
}
