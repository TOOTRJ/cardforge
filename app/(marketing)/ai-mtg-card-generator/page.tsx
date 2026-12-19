import type { Metadata } from "next";
import { serializeJsonLd } from "@/components/seo/json-ld";
import Link from "@/components/ui/link";
import { ArrowRight, CheckCircle2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { GUIDE_LINKS, GuideCrossLinks } from "@/components/marketing/guide-cross-links";
import { AI_GENERATOR_FAQ } from "@/lib/content/faq";
import { siteOpenGraph } from "@/lib/seo/share-metadata";
import { MEASURE_CLASS, PageContainer } from "@/components/layout/page-container";
import { ReadingLayout } from "@/components/layout/reading-layout";
import { cn } from "@/lib/utils";
import { LandingRail } from "@/components/marketing/rail-cta";

// ---------------------------------------------------------------------------
// SEO landing: /ai-mtg-card-generator
//
// Targets the long-tail query family "AI MTG card generator", "AI magic
// card generator", "ChatGPT custom magic card", etc. Mirrors the structure
// of /mtg-card-maker but with copy and FAQ focused on the AI features that
// actually ship: per-field "Generate with AI" in the creator (kind card_fill),
// the "Get ideas" batches and concept-to-card / random-card jobs — all on the
// card-design engine (Claude via the Vercel AI Gateway, lib/ai/provider.ts)
// with FLUX text-to-image (lib/ai/image-gen.ts). Never list a tool that
// doesn't exist: AI deck generation and the deck remix — the one live
// image-to-image restyle (Gemini) since the single-card AI remix was retired —
// are paused (TODO DK1, lib/ai/deck-ai-pause.ts), so neither is listed until
// it is back.
// ---------------------------------------------------------------------------

// Hard guarantee of static rendering: if a future change introduces a
// cookie/header read on this page, the build fails instead of silently
// losing CDN cacheability.
export const dynamic = "error";

export const metadata: Metadata = {
  title: "AI MTG Card Generator — Design Custom Magic Cards with AI",
  description:
    "PipGlyph is an AI-powered Magic: The Gathering card generator. Describe a concept and the AI drafts a balanced creature, instant, planeswalker, or land — original card, original art, ready to share.",
  alternates: { canonical: "/ai-mtg-card-generator" },
  openGraph: siteOpenGraph({
    title: "AI MTG Card Generator — Free Custom Magic Cards | PipGlyph",
    description:
      "Generate a complete MTG card from a one-sentence concept. AI drafts the rules text, mana cost, rarity, and flavor — you tweak and publish. Free, browser-based.",
    type: "article",
  }),
};

const FEATURES = [
  "One-click random card — AI picks rarity, color, type, and rules text",
  "Concept-to-card: type a theme and the AI drafts every field",
  "AI-generated original art sized for the card frame",
  "Live preview as the AI fills the editor",
  "Generate with AI on any single field — rules text, flavor, cost, stats, or the art",
  "Get ideas — three costed concepts for a theme; keep the fields you like",
  "All work stays editable — the AI seeds the form, you ship the design",
];

const FAQ = AI_GENERATOR_FAQ;

export default function AiMtgCardGeneratorPage() {
  // FAQPage structured data so the Q&A is eligible for rich results and is
  // citable by AI answer engines (the same FAQ rendered below, one source).
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
  return (
    <PageContainer size="wide" className="py-16">
      {/* The wide frame (TODO WD10): a 48rem column, each FAQ answer at the
          reading measure (WD6), and the page's action + the other guides in
          the rail beside it (phones keep the inline copies). */}
      <ReadingLayout
        railOnPhone="hidden"
        railLabel="Start here"
        rail={<LandingRail current="/ai-mtg-card-generator" links={GUIDE_LINKS} action={{ href: "/create", label: "Generate a card with AI" }} />}
      >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <div className="mb-14 flex flex-col gap-5">
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-bright">
          AI-powered · Free account · 5 credits to start
        </span>
        <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-foreground sm:text-5xl">
          The AI MTG Card Generator
        </h1>
        <p className="max-w-2xl text-lg leading-7 text-muted">
          Describe a concept — &ldquo;a Boros planeswalker that punishes
          tapping creatures&rdquo;, &ldquo;a Simic ramp instant that scales
          with snow lands&rdquo; — and PipGlyph drafts a complete,
          original Magic: The Gathering card. AI writes the rules text, AI
          paints the art, you edit and publish — or tick just the fields
          you want written and keep the rest. Every free account starts with 5
          credits — packs and plans add more.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/create">
              <Wand2 className="h-4 w-4" aria-hidden />
              Generate a card with AI
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/gallery">Browse community cards</Link>
          </Button>
        </div>
      </div>

      <section aria-labelledby="features-heading" className="mb-14">
        <h2
          id="features-heading"
          className="font-display mb-6 text-2xl font-semibold text-foreground"
        >
          What the AI does for you
        </h2>
        <SurfaceCard className="p-6">
          <ul className="grid gap-3 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm text-muted">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary-bright"
                  aria-hidden
                />
                {f}
              </li>
            ))}
          </ul>
        </SurfaceCard>
      </section>

      <section aria-labelledby="faq-heading" className="mb-14">
        <h2
          id="faq-heading"
          className="font-display mb-8 text-2xl font-semibold text-foreground"
        >
          Frequently asked questions
        </h2>
        <div className="flex flex-col gap-8">
          {FAQ.map(({ q, a }) => (
            <div key={q}>
              <h3 className="font-display mb-2 text-lg font-semibold text-foreground">
                {q}
              </h3>
              <p className={cn("text-base leading-7 text-muted", MEASURE_CLASS)}>{a}</p>
            </div>
          ))}
        </div>
      </section>

      <GuideCrossLinks current="/ai-mtg-card-generator" className="lg:hidden" />

      <section
        aria-labelledby="cta-heading"
        className="relative overflow-hidden rounded-frame border border-border bg-surface p-10"
      >
        <div className="absolute inset-0 bg-radial-glow opacity-60" aria-hidden />
        <div className="relative flex flex-col gap-4">
          <h2
            id="cta-heading"
            className="font-display text-2xl font-semibold text-foreground"
          >
            Let the AI draft the next one
          </h2>
          <p className="max-w-lg text-sm leading-6 text-muted">
            Open the card creator and click &ldquo;Generate random
            card&rdquo;. The AI fills every field, generates original
            artwork, and drops the result into the live preview. You take
            it from there.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/create">
                <Sparkles className="h-4 w-4" aria-hidden /> Open the card
                creator
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/mtg-card-maker">Manual card maker tour</Link>
            </Button>
          </div>
          <p className="text-xs text-subtle">
            Fan-made tool · Not affiliated with Wizards of the Coast · AI
            generates original card names, art, and flavor — published
            card names from Wizards&rsquo; sets are never reused verbatim.
          </p>
        </div>
      </section>
      </ReadingLayout>
    </PageContainer>
  );
}
