import Link from "@/components/ui/link";
import Image from "next/image";
import { FileDown, Sparkles, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateCtaLink } from "@/components/marketing/create-cta-link";
import { CompassStar } from "@/components/ui/compass-star";
import { StarfieldBackdrop } from "@/components/ui/starfield-backdrop";
import { CardPreviewPlaceholder } from "@/components/cards/card-preview-placeholder";
import { cardCornersClass } from "@/lib/cards/card-orientation";
import { UprightCard, uprightSizes } from "@/components/cards/upright-card";
import { PageContainer } from "@/components/layout/page-container";

// WUBRG pips rendered with the Mana font — the same glyphs the card pips use,
// so the strip shows real MTG mana symbols rather than plain colored dots.
const MANA_PIPS = [
  { key: "w", label: "White" },
  { key: "u", label: "Blue" },
  { key: "b", label: "Black" },
  { key: "r", label: "Red" },
  { key: "g", label: "Green" },
];

// The three precision promises under the CTAs (mockup's micro-feature row).
const MICRO_FEATURES = [
  { icon: Sparkles, label: "Pixel-perfect pips" },
  { icon: Type, label: "Advanced text tools" },
  { icon: FileDown, label: "Print-ready exports" },
];

export type HeroFeaturedCard = {
  slug: string;
  title: string;
  imageUrl: string;
  /** A 7:5 (Battle/Split) render: drawn UPRIGHT in the card's 5:7 box. */
  landscape?: boolean;
  owner: { username: string; displayName: string | null };
};

/** The phone's hero card: at most 96 px wide (24vw on a narrow phone), the
 *  first of the day's pair, tilted like the pair's second card. Its `sizes`
 *  is that width; the pair below keeps its own. Lazy, never `priority`: it is
 *  display:none from sm up, and a preload would fetch it on every desktop
 *  (a lazy image in a hidden box is never fetched). DECORATIVE: the pair
 *  below links the same card with its name, so this copy is no link, has an
 *  empty alt and is aria-hidden — never a second stop for a keyboard or a
 *  screen reader. */
function PhoneHeroCard({ card }: { card: HeroFeaturedCard }) {
  return (
    <div
      aria-hidden
      className="mt-1 w-[24vw] max-w-24 shrink-0 rotate-[4deg] sm:hidden"
    >
      <HeroCardPicture
        card={card}
        alt=""
        sizes="(max-width: 400px) 24vw, 96px"
        className="border border-gold/30 bg-[#101015] bg-clip-padding shadow-xl"
      />
    </div>
  );
}

/** A hero card's picture: its 5:7 box. A split or battle (7:5) stands
 *  UPRIGHT in it, as on every tile (owner 2026-11-30,
 *  components/cards/upright-card.tsx) — the pair is two cards of one shape;
 *  its `sizes` grows by 1.4 (the picture is drawn that much wider). */
function HeroCardPicture({
  card,
  alt,
  sizes,
  priority = false,
  className,
}: {
  card: HeroFeaturedCard;
  alt: string;
  sizes: string;
  priority?: boolean;
  /** The box's own look (border, backdrop, shadow, hover). */
  className: string;
}) {
  if (card.landscape) {
    return (
      <div className={`relative aspect-[5/7] w-full overflow-hidden ${cardCornersClass(false)} ${className}`}>
        <UprightCard>
          <Image src={card.imageUrl} alt={alt} fill priority={priority} sizes={uprightSizes(sizes)} className="object-cover" />
        </UprightCard>
      </div>
    );
  }
  return (
    <Image
      src={card.imageUrl}
      alt={alt}
      width={420}
      height={588}
      priority={priority}
      sizes={sizes}
      className={`h-auto w-full ${cardCornersClass(false)} ${className}`}
    />
  );
}

export function MarketingHero({
  featured = [],
}: {
  /** Admin-curated hero cards (0053). Empty → the placeholder pair below. */
  featured?: HeroFeaturedCard[];
}) {
  return (
    <section className="relative overflow-hidden border-b border-border/40">
      <div className="absolute inset-0 bg-radial-glow" aria-hidden />
      <StarfieldBackdrop withGlyphs />

      <PageContainer size="wide" className="relative grid gap-12 pt-8 pb-24 sm:pt-24 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-32">
        <div className="flex flex-col items-start gap-6">
          {/* Eyebrow */}
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-strong">
            <CompassStar className="h-3.5 w-3.5" />
            Built for creators. Inspired by legends.
          </p>

          {/* Headline */}
          <h1 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Create custom MTG-style cards with
            <span className="block bg-linear-to-r from-gold-strong via-primary-bright to-primary-bright bg-clip-text text-transparent">
              perfect pips, text, and frames.
            </span>
          </h1>

          {/* Sub-copy — MTG vocabulary throughout */}
          <p className="max-w-xl text-base leading-7 text-muted sm:text-lg">
            Set mana costs with precision pips, write oracle text with smart
            tools, and pick frames from three decades of card design — then
            share the result with your playgroup or the community. Free to
            start — sign up in seconds and forge your first card.
          </p>

          {/* A phone's first screen (TODO HM5): the first hero card, small,
              beside the pip strip and the CTAs — the height they already
              take, so the create button stays where it was. From sm up the
              wrappers are `contents`: the strip and the CTAs are this
              column's own items again, laid out exactly as before, and the
              pair in the right-hand column is the hero's only picture. */}
          <div className="flex w-full items-start justify-between gap-4 sm:contents">
            <div className="flex min-w-0 flex-col items-start gap-6 sm:contents">
              {/* WUBRG pip strip */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-label="Supports all five Magic colors">
                <span className="flex items-center gap-1.5 text-xl leading-none" aria-hidden>
                  {MANA_PIPS.map((pip) => (
                    <i
                      key={pip.key}
                      className={`ms ms-${pip.key} ms-cost ms-shadow`}
                      title={pip.label}
                    />
                  ))}
                </span>
                <span className="whitespace-nowrap text-xs text-subtle sm:ml-1">All five colors supported</span>
              </div>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <CreateCtaLink surface="home_hero" />
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/gallery">Explore the gallery</Link>
                </Button>
              </div>
            </div>
            {featured[0] ? <PhoneHeroCard card={featured[0]} /> : null}
          </div>

          {/* Micro-features — the precision promises */}
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {MICRO_FEATURES.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"
              >
                <Icon className="h-3.5 w-3.5 text-gold" aria-hidden />
                {label}
              </li>
            ))}
          </ul>

          {/* Legal micro-copy */}
          <p className="text-xs leading-5 text-subtle">
            Fan-made tool. Not affiliated with Wizards of the Coast.
            Original frames — no copyrighted assets used.
          </p>
        </div>

        {/* Hero card preview — admin-featured community cards when curated,
            otherwise the two tilted placeholder cards. Capped at 36rem in the
            wide frame (TODO WD10): two ~280 px cards, the size their `sizes`
            asks for, centred in the column at every width. */}
        <div className="relative mx-auto w-full max-w-xl self-center">
          <div className="absolute -inset-8 -z-10 rounded-[2rem] bg-linear-to-br from-primary/25 via-gold/10 to-transparent blur-2xl" aria-hidden />
          {featured.length > 0 ? (
            <div className="flex flex-col gap-4">
              <div
                className={
                  featured.length === 1
                    ? "mx-auto grid max-w-xs grid-cols-1"
                    : "grid grid-cols-2 gap-4 sm:gap-6"
                }
              >
                {featured.slice(0, 2).map((card, i) => (
                  <div
                    key={card.slug}
                    className={
                      featured.length === 1
                        ? ""
                        : i === 0
                          ? "rotate-[-4deg]"
                          : "mt-12 rotate-[4deg]"
                    }
                  >
                    <Link
                      href={`/card/${card.owner.username}/${card.slug}`}
                      className="group block"
                    >
                      {/* The homepage LCP element: next/image gives AVIF/WebP
                          + responsive sizing, and priority skips lazy-load so
                          the largest paint isn't queued behind the viewport
                          observer. The box is the card's 5:7 (a split or
                          battle stands upright in it), so it takes the card
                          corner over the card's #101015 behind a rounded
                          bake. */}
                      <HeroCardPicture
                        card={card}
                        alt={card.title}
                        priority
                        sizes="(max-width: 640px) 45vw, 280px"
                        className="border border-gold/30 bg-[#101015] bg-clip-padding shadow-xl transition-transform group-hover:-translate-y-1"
                      />
                    </Link>
                    <p className="mt-2 text-center text-xs text-muted">
                      by{" "}
                      <Link
                        href={`/profile/${card.owner.username}`}
                        className="font-medium text-primary-bright hover:underline"
                      >
                        {card.owner.displayName ?? `@${card.owner.username}`}
                      </Link>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-6">
              <CardPreviewPlaceholder
                className="rotate-[-4deg]"
                card={{
                  title: "Cinderclaws Drake",
                  cost: "{2}{R}{R}",
                  cardType: "creature",
                  rarity: "mythic",
                  colorIdentity: "red",
                  artistCredit: "You",
                }}
              />
              <CardPreviewPlaceholder
                className="mt-12 rotate-[4deg]"
                card={{
                  title: "Veilwarden Sage",
                  cost: "{1}{U}{U}",
                  cardType: "creature",
                  rarity: "rare",
                  colorIdentity: "blue",
                  artistCredit: "You",
                }}
              />
            </div>
          )}
        </div>
      </PageContainer>
    </section>
  );
}
