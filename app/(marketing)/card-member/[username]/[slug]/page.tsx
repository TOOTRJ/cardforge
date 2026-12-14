import { CardDetailContent } from "@/components/cards/card-detail-content";

// ---------------------------------------------------------------------------
// /card/[username]/[slug] for SIGNED-IN visitors — the dynamic twin of the
// static card page (TODO CP2a). Reached only through the proxy.ts rewrite (a
// session cookie on a card URL); the visible URL stays /card/…, the
// canonical and every link point there, and a direct hit on this path 308s
// to it. The same body renders here with the viewer's session: their like,
// Follow, Edit, plan and an owner's private card — per request, so it is the
// body WITHOUT `staticCopy`: nothing here is cached, and tagging it would be
// a cache read and write on every view (lib/cache/card-page-embeds.ts).
// ---------------------------------------------------------------------------

export { generateMetadata, generateViewport } from "../../../card/[username]/[slug]/page";

export const dynamic = "force-dynamic";

export default async function CardMemberPage({
  params,
}: {
  params: Promise<{ username: string; slug: string }>;
}) {
  const { username, slug } = await params;
  return <CardDetailContent username={username} slug={slug} />;
}
