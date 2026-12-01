import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// TODO 3.26 — the display surfaces that cut a card's corner all use the ONE
// card corner (app/globals.css .card-corners / .card-corners-landscape, the
// CSS twin of lib/cards/card-corner.ts), never a fixed or ad-hoc radius. A
// percentage radius is circular only on an exact 5:7 / 7:5 box, so every
// surface here is the card box itself (tile, focus ring, scrim, overlay).
// The DOM-level checks live in tests/unit/components/baked-card-thumbnail
// and render-update-compare; this pins the sources those can't render cheaply.
// ---------------------------------------------------------------------------

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
/** The source of one top-level function, up to the next top-level one. */
const fn = (src: string, name: string) => {
  const start = src.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const next = src.indexOf("\nfunction ", start + 1);
  const nextExport = src.indexOf("\nexport ", start + 1);
  const ends = [next, nextExport].filter((i) => i > 0);
  return src.slice(start, ends.length ? Math.min(...ends) : undefined);
};

describe("card-corner display surfaces", () => {
  it("the creator's generating overlay follows the preview's orientation", () => {
    const form = read("components/creator/card-creator-form.tsx");
    const overlay = fn(form, "CardGeneratingOverlay");
    expect(overlay).toContain("${cardCornersClass(landscape)}");
    expect(overlay).not.toContain("rounded-[5%]");
    expect(form).toContain("const previewLandscape = isLandscapeFrame(watched.frame_style);");
    expect(form.match(/landscape=\{previewLandscape\}/g)).toHaveLength(2);
  });

  it("the admin frame-compare scan is clipped at the card corner (its box is always the 5:7 scan)", () => {
    const scan = fn(read("components/admin/frame-compare.tsx"), "ScanImage");
    expect(scan).toContain('className="pointer-events-none absolute z-10 card-corners"');
    expect(scan).not.toContain("rounded-[4.5%]");
  });

  it("tile focus rings, the dashboard selection ring and its hover scrim are the tile's corner", () => {
    for (const file of [
      "components/cards/gallery-card-tile.tsx",
      "components/creator/liked-card-tile.tsx",
      "components/gallery/trending-cards-section.tsx",
      "components/creator/dashboard-card-tile.tsx",
    ]) {
      const src = read(file);
      expect(src, file).not.toContain("rounded-frame");
      // The tile's body — its corner and its focus ring — is CardTile's
      // (TODO 5.17: one component nests the link and the picture).
      expect(src, file).toMatch(/<CardTile\b/);
    }
    const profileTile = fn(read("app/(marketing)/profile/[username]/page.tsx"), "ProfileCardTile");
    expect(profileTile).toMatch(/<CardTile\b/);
    // One-faced: the body wraps the picture (`block`); two-faced: it lies
    // under it (`absolute inset-0`) — the same corner and ring on both.
    const cardTile = read("components/cards/card-tile.tsx");
    expect(cardTile).toContain('"card-corners focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60');
    expect(cardTile).toContain('cn("block", BODY_CLASS, className)');
    expect(cardTile).toContain('cn("absolute inset-0", BODY_CLASS, className)');
    expect(cardTile).not.toContain("rounded-");
    // The dashboard's selection ring and its hover scrim.
    expect(read("components/creator/dashboard-card-tile.tsx").match(/card-corners/g)).toHaveLength(2);
  });

  it("skeletons, the deck card modal, moderation and the marketing strips use the corner", () => {
    expect(read("components/cards/card-detail-skeleton.tsx")).toContain(
      '"skeleton aspect-[5/7] w-full card-corners"',
    );
    const deckModal = read("components/decks/deck-card-modal.tsx");
    expect(deckModal).toContain("relative block aspect-[5/7] w-full overflow-hidden card-corners border");
    expect(deckModal).toContain('"aspect-[5/7] w-full card-corners bg-[#101015] object-cover"');
    // Moderation draws the card's own tile (audit L6): BakedCardThumbnail
    // carries the corner, and a 7:5 render (Battle, Split) whole in its own
    // landscape box — never cropped to its middle by the 5:7 slot.
    const moderation = read("app/(app)/admin/moderation/page.tsx");
    expect(moderation).toContain("<BakedCardThumbnail");
    expect(moderation).toContain("renderedThumbUrl={item.card.rendered_thumb_url}");
    expect(moderation).not.toContain("<img");
    expect(read("components/cards/baked-card-thumbnail.tsx")).toContain(
      '<div className="relative aspect-[7/5] w-full overflow-hidden card-corners-landscape">',
    );
    expect(deckModal).toContain("isLandscapeFrame(card?.frame_style)");
    expect(deckModal).toContain('<span className="block aspect-[7/5] w-full overflow-hidden card-corners-landscape">');
    // A box that is the card itself: 5:7 always — a split or battle stands
    // upright in it (owner 2026-11-30, components/cards/upright-card.tsx).
    for (const file of ["components/marketing/featured-creators.tsx", "components/marketing/marketing-hero.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("${cardCornersClass(false)}");
      expect(src, file).not.toContain("cardCornersClass(card.landscape");
      expect(src, file).toContain("<UprightCard>");
    }
  });
});
