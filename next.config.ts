import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

// Pull the origin pieces out of NEXT_PUBLIC_SUPABASE_URL so we don't
// hard-code a project ref; this works on every deploy AND against the local
// `supabase start` stack (http + port 54321) without further config.
const supabaseOrigin = (() => {
  if (!supabaseUrl) return null;
  try {
    const url = new URL(supabaseUrl);
    return {
      protocol: url.protocol === "http:" ? ("http" as const) : ("https" as const),
      hostname: url.hostname,
      // "" in production (default port); "54321" on the local stack.
      port: url.port,
    };
  } catch {
    return null;
  }
})();

// The public buckets we own (created by checked-in migrations). Scoped per
// bucket instead of the broad `/storage/v1/object/public/**` so a bucket
// created ad hoc via Studio doesn't silently become an allowed pattern.
const SUPABASE_PUBLIC_BUCKETS = [
  "card-art",
  "card-exports",
  "card-renders",
  "set-covers",
  "profile-media",
  "custom-pips",
];

// NEXT_PUBLIC_SUPABASE_URL moved to the custom domain (auth.pipglyph.com)
// in 2026-07, but every storage URL minted before then is stored in the
// database as an absolute URL on the project's original hostname — which
// Supabase keeps serving forever. next/image must accept both origins or
// every pre-migration card image 400s.
const LEGACY_SUPABASE_HOSTNAME = "zkwkisxoqdhdchqyjwdc.supabase.co";

const supabaseImageOrigins = (() => {
  if (!supabaseOrigin) return [];
  const origins = [supabaseOrigin];
  if (supabaseOrigin.hostname !== LEGACY_SUPABASE_HOSTNAME) {
    origins.push({
      protocol: "https" as const,
      hostname: LEGACY_SUPABASE_HOSTNAME,
      port: "",
    });
  }
  return origins;
})();

// Identity of THIS build, baked into the client bundle and served by
// /api/version so an open tab can notice when production moved on
// (components/updates/update-prompt.tsx). Vercel's deployment id is unique
// per deployment (a redeploy of the same commit counts); local dev is "dev"
// so the prompt never fires there.
const BUILD_ID =
  process.env.VERCEL_DEPLOYMENT_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  "dev";

// The preview ⇄ bake parity harness (TODO 3.11, tests/parity): its page is
// app/dev/parity/page.parity.tsx — a ROUTE only for the harness's own dev
// server, which asks for the extra page extension below
// (PARITY_HARNESS=1, scripts/parity.mjs). Every other server — production,
// a preview, `npm run dev`, `next build` whatever its env — knows no
// ".parity.tsx" pages, so the file is never compiled and /dev/parity does
// not exist there (tests/unit/devops/parity-harness-route.test.ts; the page
// also answers 404 by itself outside the harness).
export function parityHarnessEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PARITY_HARNESS === "1" && env.NODE_ENV === "development";
}
export const PARITY_PAGE_EXTENSIONS = ["tsx", "ts", "jsx", "js", "parity.tsx"];

// Type-checking inside `next build` is skipped on VERCEL only (owner
// 2026-11-02, docs/research/vercel-build-cost-2026-11.md §3.6: 49–51 s of
// every Vercel build, about a quarter of all build time). CI already
// type-checks every commit: its "Typecheck, lint, build" job runs
// `npm run typecheck` and then `npm run build` with no VERCEL in its env —
// so that build still type-checks Next's generated route types, which a
// bare `tsc --noEmit` on a fresh checkout does not see — and the required
// "Typecheck, lint, unit" check gates every merge on it. A local
// `npm run build` keeps the check too. Vercel sets VERCEL=1 in every build
// it runs (tests/unit/devops/vercel-build-typecheck.test.ts).
export function skipBuildTypeCheck(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL === "1";
}

// Baseline security headers on every response. No full Content-Security-
// Policy yet (Next's inline runtime, Stripe.js and GA would each need
// allow-listing and a nonce pipeline); these four carry no such risk:
//   - frame-ancestors 'none' + X-Frame-Options: nothing here is meant to be
//     framed (oEmbed is type "photo", an image URL) — the signed-in pages
//     were clickjackable.
//   - nosniff: uploaded images are served under our origin via /render-cdn.
//   - Referrer-Policy: card URLs carry usernames + slugs; don't leak them in
//     full to third-party image hosts.
//   - Permissions-Policy: the app uses none of these device APIs.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_ID: BUILD_ID,
  },
  ...(parityHarnessEnabled() ? { pageExtensions: PARITY_PAGE_EXTENSIONS } : {}),
  // Vercel builds only: see skipBuildTypeCheck() above. Everywhere else
  // (CI's build, a local build) `next build` type-checks as before.
  typescript: {
    ignoreBuildErrors: skipBuildTypeCheck(),
  },
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  // Server-action body limit (default 1 MB) — the upload actions that still
  // take a FormData file (watermarks, pips, custom symbols, the Set Symbol
  // Studio: caps ≤ 4 MB) need more. Card art, profile pictures and covers no
  // longer ride a server action at all: they go to a private staging bucket
  // through a signed URL (TODO 6.10, lib/media/staged-upload.ts), because on
  // Vercel a Function's request body is capped at 4.5 MB whatever this says
  // (413 FUNCTION_PAYLOAD_TOO_LARGE) — raising it would change nothing there
  // and only let every server action accept a bigger unauthenticated body.
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
    // The harness server compiles from the sources every time, as CI's does:
    // no cached route table from a server started without its extension.
    ...(parityHarnessEnabled() ? { turbopackFileSystemCacheForDev: false } : {}),
  },
  // public/frames (~163 MB of PNG masters) must NOT be traced into function
  // bundles. The bake reads frames through lib/render/card-frames.ts, which
  // fetches them from this deployment's own static CDN when they are not on
  // disk. Tracing them in put ~1.5 GB of functions into EVERY deployment
  // (save-time bake → nearly every page function) and blew Vercel's
  // Functions Storage quota. Fonts + watermarks (< 2 MB) stay traced.
  // public/defaults/deck-covers (the 16 default deck backgrounds, ~1.1 MB)
  // likewise: the CDN serves them, and the one server reader — the deck
  // share image, lib/og/deck-share-image.tsx — fetches them from it when
  // they are not on disk. Every function that traces public/ (the card
  // renderer's readers) would otherwise carry them.
  // The composer's "Import drafts" reads content/article-drafts/ at run time
  // (lib/content/article-drafts.ts) — not a static import, so trace it in.
  outputFileTracingIncludes: {
    "/admin/articles": ["./content/article-drafts/**/*"],
  },
  outputFileTracingExcludes: {
    "*": ["./public/frames/**", "./public/defaults/deck-covers/**"],
  },
  // Allow next/image to optimize user-uploaded card art + set covers from
  // our Supabase Storage origin (per-bucket, see SUPABASE_PUBLIC_BUCKETS).
  images: {
    // Every optimized source is content-addressed (`?v=` on baked renders,
    // random object names on uploads): a variant never changes under its
    // URL, so keep it for 31 days instead of re-writing it every few hours.
    // (Image Optimization cache writes sat at the plan quota.)
    minimumCacheTTL: 2678400,
    // Fewer candidate widths = fewer variants written per image. Card tiles
    // span 25–100vw; three device widths cover 1×/2× phones to desktop.
    deviceSizes: [640, 1080, 1920],
    imageSizes: [64, 128, 256, 384],
    remotePatterns: supabaseImageOrigins.flatMap((origin) =>
      SUPABASE_PUBLIC_BUCKETS.map((bucket) => ({
        protocol: origin.protocol,
        hostname: origin.hostname,
        ...(origin.port ? { port: origin.port } : {}),
        pathname: `/storage/v1/object/public/${bucket}/**`,
      })),
    ),
  },
};

export default nextConfig;
