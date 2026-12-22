// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { dynamicReady } from "@/tests/stubs/next-dynamic";

// ---------------------------------------------------------------------------
// Owner 2026-11-30: a LANDSCAPE card (split, battle) stands UPRIGHT on every
// tile surface — turned 90° anticlockwise, as print turns it — so every grid
// and deck reads as one shape; the READING surfaces keep it sideways and
// whole (the deck pop-up, the preview pane, the creator), and the card page
// opens sideways with a Rotate toggle. A pure display change: the same
// stored thumb, the same alt text, never viewer-dependent.
//
// CardTile's wrappers are held in tests/unit/components/card-tile-structure;
// here: BakedCardThumbnail itself, the deck's views (Stacks with its name
// label, Grid, List), the sample hand, the fan, the preview pane, the card
// page's toggle, and the list rows' small picture.
// ---------------------------------------------------------------------------

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deck/fire-and-ice",
  useSearchParams: () => search.params,
}));
const search = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt, sizes }: { src: string; alt: string; sizes?: string }) => <img data-next-image src={src} alt={alt} data-sizes={sizes} />,
}));
const featured = vi.hoisted(() => ({ creators: [] as unknown[] }));
vi.mock("@/lib/featured/queries", () => ({ listFeaturedCreators: async () => featured.creators }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/creator/card-glossary", () => ({ CardGlossary: () => null }));
vi.mock("@/lib/decks/card-actions", () => ({
  linkDeckCardAction: vi.fn(),
  listMyCardsLiteAction: vi.fn(async () => ({ ok: true, cards: [] })),
  removeDeckCardAction: vi.fn(),
  unlinkDeckCardAction: vi.fn(),
  updateDeckCardAction: vi.fn(),
}));
// The live preview: a stand-in that says which face it shows, with the
// corner flip where the page hands it one.
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: ({
    face,
    onFaceChange,
    className,
  }: {
    face?: "front" | "back";
    onFaceChange?: (face: "front" | "back") => void;
    className?: string;
  }) => (
    <div data-testid="live-preview" data-face={face ?? "front"} className={className}>
      {onFaceChange ? (
        <button type="button" onClick={() => onFaceChange(face === "back" ? "front" : "back")}>
          Flip
        </button>
      ) : null}
    </div>
  ),
}));

import { BakedCardThumbnail } from "@/components/cards/baked-card-thumbnail";
import { CardHeroPreview } from "@/components/cards/card-hero-preview";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { RowCardImage, uprightRect, uprightSizes } from "@/components/cards/upright-card";
import { FrameMasterPlaceholder } from "@/components/frames/frame-master-placeholder";
import { FeaturedCreators } from "@/components/marketing/featured-creators";
import { MarketingHero } from "@/components/marketing/marketing-hero";
import { artLayersFor, getFrameProfile } from "@/lib/cards/template-layout";
import { WINDOW_GRID_SIZES } from "@/components/cards/card-grid";
import { DeckCardFan } from "@/components/decks/deck-card-fan";
import { DeckCardList } from "@/components/decks/deck-card-list";
import { createPreviewStore, DeckPreviewPane } from "@/components/decks/deck-preview-pane";
import type { ViewRow } from "@/components/decks/deck-row-ui";
import { DeckSampleHand } from "@/components/decks/deck-sample-hand";
import { deckRowOf } from "@/lib/decks/deck-view";
import type { FeaturedCard } from "@/lib/decks/featured";
import type { DeckItem } from "@/lib/decks/queries";
import type { Card } from "@/types/card";

const HOST = "https://auth.pipglyph.com";
const OWNER = "11111111-1111-4111-8111-111111111111";
const RENDERS = `${HOST}/storage/v1/object/public/card-renders/${OWNER}`;

beforeAll(() => dynamicReady());
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", HOST);
  search.params = new URLSearchParams();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

let n = 0;
/** A PipGlyph card with a stored bake on `template`. */
function bakedCard(title: string, template: string, over: Record<string, unknown> = {}) {
  n += 1;
  const id = `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;
  return {
    id,
    owner_id: OWNER,
    slug: title.toLowerCase().replace(/\W+/g, "-"),
    title,
    visibility: "public",
    card_type: "instant",
    rarity: "uncommon",
    cost: "{1}{R}",
    color_identity: ["red", "blue"],
    subtypes: [],
    art_position: {},
    frame_style: { template },
    parent_card_id: null,
    source_scryfall_id: null,
    rendered_image_url: `${RENDERS}/${id}.png?v=1`,
    rendered_thumb_url: `${RENDERS}/${id}.thumb.webp?v=1`,
    rendered_back_image_url: null,
    rendered_back_thumb_url: null,
    ...over,
  };
}
/** The owner's own card in the deck (a card-brought entry). */
function item(card: ReturnType<typeof bakedCard>, quantity = 1): DeckItem {
  n += 1;
  return {
    entry: {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      deck_id: "d",
      board: "main",
      quantity,
      position: n,
      card_id: card.id,
      scryfall_id: null,
      source: "link",
      name: card.title,
      set_code: null,
      collector_number: null,
      type_line: "Instant",
      mana_cost: card.cost,
      mana_value: 2,
      color_identity: ["R", "U"],
      rarity: "uncommon",
      image_url: null,
      featured_rank: null,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
    card,
    cardOwner: null,
  } as unknown as DeckItem;
}

const turnedIn = (el: Element) => el.querySelector("[data-card-upright]");

describe("BakedCardThumbnail `upright`", () => {
  const thumbnail = (template: string, over: { png?: string | null; thumb?: string | null; upright?: boolean } = {}) => {
    const card = bakedCard("Fire // Ice", template);
    const { container } = render(
      <BakedCardThumbnail
        renderedImageUrl={over.png === undefined ? card.rendered_image_url : over.png}
        renderedThumbUrl={over.thumb === undefined ? card.rendered_thumb_url : over.thumb}
        title="Fire // Ice"
        previewData={{ title: "Fire // Ice", frameStyle: { template } } as CardPreviewData}
        upright={over.upright ?? true}
      />,
    );
    return container.firstElementChild as HTMLElement;
  };

  it.each(["split", "battle"])("%s: the thumb is turned to fill the 5:7 tile, on the card's own colour, its alt unchanged", (template) => {
    const tile = thumbnail(template);
    expect(tile.classList.contains("aspect-[5/7]")).toBe(true);
    expect(tile.classList.contains("card-corners")).toBe(true);
    // The card's colour behind it, never the page's; never a letterbox.
    expect(tile.classList.contains("bg-[#101015]")).toBe(true);
    expect(tile.classList.contains("bg-background")).toBe(false);
    expect(tile.classList.contains("flex")).toBe(false);
    const turned = turnedIn(tile)!;
    expect(turned.parentElement).toBe(tile);
    for (const cls of ["card-upright", "overflow-hidden", "card-corners-landscape"]) {
      expect(turned.classList.contains(cls), cls).toBe(true);
    }
    const img = turned.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("Fire // Ice");
    expect(img.getAttribute("src")).toContain(".thumb.webp");
    expect(img.classList.contains("object-cover")).toBe(true);
  });

  it("a bake older than thumbnails turns its PNG (next/image) the same way, its `sizes` 1.4× (the picture is drawn that much wider)", () => {
    const tile = thumbnail("split", { thumb: null });
    const png = turnedIn(tile)?.querySelector("img[data-next-image]");
    expect(png).toBeTruthy();
    expect(png!.getAttribute("data-sizes")).toBe(uprightSizes(WINDOW_GRID_SIZES));
    cleanup();
    // A portrait card's keeps the tile's own.
    const portrait = thumbnail("m15", { thumb: null });
    expect(portrait.querySelector("img[data-next-image]")!.getAttribute("data-sizes")).toBe(WINDOW_GRID_SIZES);
  });

  it("no bake yet: the live preview is turned in the tile", () => {
    const tile = thumbnail("battle", { png: null, thumb: null });
    expect(tile.classList.contains("aspect-[5/7]")).toBe(true);
    const preview = turnedIn(tile)?.querySelector("[data-testid=live-preview]");
    expect(preview).toBeTruthy();
    // The preview's own shadow and lift would point sideways once turned.
    expect(preview!.className).toContain("shadow-none");
  });

  it("a portrait card is untouched by it; without it a landscape card stays sideways and whole (letterboxed)", () => {
    const portrait = thumbnail("m15");
    expect(turnedIn(portrait)).toBeNull();
    expect(portrait.classList.contains("bg-background")).toBe(true);
    cleanup();
    const sideways = thumbnail("split", { upright: false });
    expect(turnedIn(sideways)).toBeNull();
    expect(sideways.classList.contains("flex")).toBe(true);
    expect(sideways.querySelector(".aspect-\\[7\\/5\\].card-corners-landscape img")).toBeTruthy();
  });
});

describe("the deck page's views (owner 2026-11-30)", () => {
  const split = () => bakedCard("Fire // Ice", "split");
  const portrait = () => bakedCard("Lightning Bolt", "m15");
  const view = (v: "stacks" | "grid" | "list", items: DeckItem[]) =>
    render(<DeckCardList items={items} ownerUsername="kesh" canManage={false} initialPrefs={{ view: v, group: "type", sort: "name" }} />);

  it("Stacks: a split stands upright with its NAME on the pile's strip — a picture-only label (aria-hidden)", () => {
    const { container } = view("stacks", [item(split()), item(portrait())]);
    const opener = screen.getByRole("button", { name: /^Fire \/\/ Ice, 1 copy/ });
    expect(turnedIn(opener)?.querySelector("img")).toBeTruthy();
    const pile = opener.closest("li")!;
    const label = pile.querySelector("[data-stack-name]")!;
    expect(label.textContent).toBe("Fire // Ice");
    expect(label.getAttribute("aria-hidden")).toBe("true");
    expect(label.classList.contains("pointer-events-none")).toBe(true);
    // Read once — the opener's name — never twice.
    expect(opener.contains(label)).toBe(false);
    // A portrait card shows its own title bar: no label, no turn.
    const bolt = screen.getByRole("button", { name: /^Lightning Bolt, 1 copy/ });
    expect(turnedIn(bolt)).toBeNull();
    expect(bolt.closest("li")!.querySelector("[data-stack-name]")).toBeNull();
    expect(container.querySelectorAll("[data-stack-name]")).toHaveLength(1);
  });

  it("Grid: upright, whole, and no label (the whole card is on show)", () => {
    const { container } = view("grid", [item(split())]);
    const opener = screen.getByRole("button", { name: /^Fire \/\/ Ice, 1 copy/ });
    expect(turnedIn(opener)?.querySelector("img")).toBeTruthy();
    expect(container.querySelector("[data-stack-name]")).toBeNull();
  });

  it("List: the row's small picture of a split stands upright; a portrait card's is the plain picture", () => {
    view("list", [item(split()), item(portrait())]);
    const splitRow = screen.getByRole("button", { name: /^Fire \/\/ Ice, 1 copy/ });
    const turned = turnedIn(splitRow)!;
    expect(turned.querySelector("img")?.getAttribute("src")).toContain(".thumb.webp");
    const box = turned.parentElement!;
    for (const cls of ["h-11", "w-8", "overflow-hidden"]) expect(box.classList.contains(cls), cls).toBe(true);
    const boltRow = screen.getByRole("button", { name: /^Lightning Bolt, 1 copy/ });
    expect(turnedIn(boltRow)).toBeNull();
    expect(boltRow.querySelector("img.h-11.w-8.object-cover")).toBeTruthy();
  });

  it("the sample hand stands a split upright", () => {
    render(<DeckSampleHand items={[item(split(), 8)]} canManage seed={5} />);
    fireEvent.click(screen.getByRole("button", { name: "Draw a hand" }));
    const hand = screen.getByRole("list", { name: "Hand, 7 cards" });
    const pictures = within(hand).getAllByRole("img");
    expect(pictures).toHaveLength(7);
    for (const img of pictures) expect(img.closest("[data-card-upright]")).toBeTruthy();
  });

  it("the deck's fan (the hero, the tiles' covers) stands a split upright", () => {
    const card = split();
    const featured: FeaturedCard<Card> = { kind: "custom", key: `card:${card.id}`, title: card.title, card: card as unknown as Card };
    render(<DeckCardFan cards={[featured]} />);
    const img = screen.getByRole("img", { name: "Fire // Ice" });
    expect(img.closest("[data-card-upright]")).toBeTruthy();
  });

  it("the preview pane (a reading surface) shows a split WHOLE and sideways — its own 7:5 box, never cropped, never turned", () => {
    const row = deckRowOf(item(split()) as never, true) as unknown as ViewRow;
    render(<DeckPreviewPane store={createPreviewStore()} rows={[row]} showProxies actions={null} onDetails={() => {}} />);
    const img = screen.getByRole("img", { name: "Fire // Ice" });
    expect(img.closest("[data-card-upright]")).toBeNull();
    const box = img.parentElement!;
    for (const cls of ["aspect-[7/5]", "w-full", "overflow-hidden", "card-corners-landscape"]) {
      expect(box.classList.contains(cls), cls).toBe(true);
    }
    // The pane keeps its 5:7 height; the card sits in the middle of it.
    const frame = screen.getByTestId("deck-preview-landscape");
    expect(frame.classList.contains("aspect-[5/7]")).toBe(true);
    expect(frame.classList.contains("items-center")).toBe(true);
    cleanup();
    // A portrait card: the pane's 5:7 card box, as before.
    const bolt = deckRowOf(item(portrait()) as never, true) as unknown as ViewRow;
    render(<DeckPreviewPane store={createPreviewStore()} rows={[bolt]} showProxies actions={null} onDetails={() => {}} />);
    expect(screen.queryByTestId("deck-preview-landscape")).toBeNull();
    expect(screen.getByRole("img", { name: "Lightning Bolt" }).parentElement!.classList.contains("aspect-[5/7]")).toBe(true);
  });
});

describe("RowCardImage — a list row's small card picture", () => {
  it("upright: the picture turned in the row's box, decorative; otherwise the plain picture", () => {
    const { container } = render(<RowCardImage src="/render-cdn/a.thumb.webp" upright className="h-10 w-7 rounded-sm" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.classList.contains("h-10")).toBe(true);
    expect(box.classList.contains("overflow-hidden")).toBe(true);
    const img = box.querySelector("[data-card-upright] img")!;
    expect(img.getAttribute("alt")).toBe("");
    cleanup();
    const plain = render(<RowCardImage src="/render-cdn/b.thumb.webp" upright={false} className="h-10 w-7 rounded-sm" />);
    const only = plain.container.firstElementChild as HTMLElement;
    expect(only.tagName).toBe("IMG");
    expect(only.classList.contains("object-cover")).toBe(true);
    expect(only.classList.contains("h-10")).toBe(true);
  });
});

describe("the card page's Rotate toggle (owner 2026-11-30)", () => {
  const props = (template: string, over: Partial<CardPreviewData> = {}) =>
    ({ title: "Fire // Ice", cardType: "instant", frameStyle: { template }, ...over }) as CardPreviewData;

  it("a split opens SIDEWAYS; Rotate (a real toggle, aria-pressed) turns it upright as printed, and back", async () => {
    const { container } = render(<CardHeroPreview {...props("split")} />);
    const toggle = screen.getByRole("button", { name: "Rotate upright, as printed" });
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.textContent).toContain("Rotate");
    expect(turnedIn(container)).toBeNull();
    expect(container.querySelector("[data-card-hero-upright]")).toBeNull();

    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    const box = container.querySelector("[data-card-hero-upright]")!;
    expect(box.classList.contains("aspect-[5/7]")).toBe(true);
    const turned = box.querySelector(".card-upright")!;
    expect(turned.querySelector("[data-testid=live-preview]")).toBeTruthy();
    // The turn animates only where motion is allowed (the class's own
    // media query, app/globals.css).
    expect(turned.classList.contains("card-hero-turn")).toBe(true);
    // Same button, same name, the focus where it was.
    expect(screen.getByRole("button", { name: "Rotate upright, as printed" })).toBe(toggle);

    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector("[data-card-hero-upright]")).toBeNull();
    expect(container.querySelector(".card-upright")).toBeNull();
  });

  it("the turn's motion is behind prefers-reduced-motion: no-preference", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const gated = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference) {\n  .card-hero-turn"));
    expect(gated.length).toBeGreaterThan(0);
    expect(gated).toMatch(/^@media \(prefers-reduced-motion: no-preference\) \{\s*\.card-hero-turn \{\s*animation:/);
    // Nowhere else does a rule animate the turn.
    expect(css.match(/animation: card-hero-(un)?turn/g)).toHaveLength(2);
  });

  it("a battle's portrait BACK has nothing to rotate: no toggle while it shows; the flip stays the corner button's", async () => {
    const battle = props("battle", {
      backFace: { title: "Sieged", frame_style: { template: "m15dfcback" } },
    } as Partial<CardPreviewData>);
    render(<CardHeroPreview {...battle} />);
    const toggle = screen.getByRole("button", { name: "Rotate upright, as printed" });
    await act(async () => {
      fireEvent.click(toggle);
    });
    // Turned upright, then flipped to the back: shown as it is, unturned.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    });
    expect(screen.getByTestId("live-preview").getAttribute("data-face")).toBe("back");
    expect(screen.queryByRole("button", { name: "Rotate upright, as printed" })).toBeNull();
    expect(document.querySelector(".card-upright")).toBeNull();
    cleanup();
    // Opened on the back (?face=back): no toggle either.
    search.params = new URLSearchParams("face=back");
    render(<CardHeroPreview {...battle} />);
    expect(screen.queryByRole("button", { name: "Rotate upright, as printed" })).toBeNull();
  });

  it("the toggle follows the face SHOWN, not the URL: `?face=back` on a card with no back to flip to shows the front — and the toggle", async () => {
    search.params = new URLSearchParams("face=back");
    // A split: a two-part frame never flips.
    const { container } = render(<CardHeroPreview {...props("split")} />);
    const toggle = screen.getByRole("button", { name: "Rotate upright, as printed" });
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("[data-card-hero-upright] .card-upright [data-testid=live-preview]")).toBeTruthy();
    cleanup();
    // A battle with no back at all.
    render(<CardHeroPreview {...props("battle")} />);
    expect(screen.getByRole("button", { name: "Rotate upright, as printed" })).toBeTruthy();
    cleanup();
    // A battle with a LEGACY back (no body): the back is drawn in the
    // front's landscape box, so it rotates too.
    render(<CardHeroPreview {...props("battle", { backFace: { title: "Old back" } } as Partial<CardPreviewData>)} />);
    expect(screen.getByTestId("live-preview").getAttribute("data-face")).toBe("back");
    expect(screen.getByRole("button", { name: "Rotate upright, as printed" })).toBeTruthy();
  });

  it("a portrait card has no toggle and no wrapper: the bare preview, as before", () => {
    const { container } = render(<CardHeroPreview {...props("m15")} />);
    expect(screen.queryByRole("button", { name: /Rotate/ })).toBeNull();
    expect(container.firstElementChild?.getAttribute("data-testid")).toBe("live-preview");
  });

  it("the turn's keyframes shrink the card on its way round, so its corners never pass the column (no sideways scroll mid-turn at 320 px)", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const frames = (name: string) => {
      const start = css.indexOf(`@keyframes ${name} {`);
      const body = css.slice(start, css.indexOf("\n}\n", start));
      return [...body.matchAll(/rotate\((-?[\d.]+)deg\) scale\(([\d.]+)\)|rotate: (-?[\d.]+)deg;\s*scale: ([\d.]+);/g)].map((m) => ({
        angle: Math.abs(Number(m[1] ?? m[3])),
        scale: Number(m[2] ?? m[4]),
      }));
    };
    for (const name of ["card-hero-turn", "card-hero-unturn"]) {
      const steps = frames(name);
      expect(steps.length, name).toBeGreaterThanOrEqual(7);
      // The bounding width of a 7:5 card as wide as the column, turned θ
      // and scaled s, is s (cos θ + sin θ / 1.4) columns — between the
      // keyframes too (both move linearly together).
      const ordered = [...steps].sort((a, b) => a.angle - b.angle);
      for (let i = 0; i + 1 < ordered.length; i += 1) {
        for (let k = 0; k <= 20; k += 1) {
          const f = k / 20;
          const angle = ordered[i].angle + (ordered[i + 1].angle - ordered[i].angle) * f;
          const scale = ordered[i].scale + (ordered[i + 1].scale - ordered[i].scale) * f;
          const rad = (angle * Math.PI) / 180;
          expect(scale * (Math.cos(rad) + Math.sin(rad) / 1.4), `${name} at ${angle.toFixed(1)}°`).toBeLessThanOrEqual(1);
        }
      }
      // Whole again at rest.
      expect(steps.find((s) => s.angle === 0)?.scale).toBe(1);
      expect(steps.find((s) => s.angle === 90)?.scale).toBe(1);
    }
  });
});

describe("the home page's hero pair and the featured creators' fan stand a split upright (owner 2026-11-30)", () => {
  const owner = { username: "kesh", displayName: "Kesh" };
  const hero = (landscape: boolean, slug: string, title: string) => ({
    slug,
    title,
    imageUrl: `${RENDERS}/${slug}.png?v=1`,
    landscape,
    owner,
  });

  it("the hero pair: the split's picture turned in its 5:7 box (sizes ×1.4), the portrait card as before", () => {
    render(<MarketingHero featured={[hero(true, "fire-ice", "Fire // Ice"), hero(false, "bolt", "Lightning Bolt")]} />);
    const split = screen.getByRole("img", { name: "Fire // Ice" });
    const turned = split.closest("[data-card-upright]")!;
    expect(turned).toBeTruthy();
    const box = turned.parentElement!;
    for (const cls of ["aspect-[5/7]", "w-full", "overflow-hidden", "card-corners"]) expect(box.classList.contains(cls), cls).toBe(true);
    expect(split.getAttribute("data-sizes")).toBe(uprightSizes("(max-width: 640px) 45vw, 280px"));
    const bolt = screen.getByRole("img", { name: "Lightning Bolt" });
    expect(bolt.closest("[data-card-upright]")).toBeNull();
    expect(bolt.getAttribute("data-sizes")).toBe("(max-width: 640px) 45vw, 280px");
  });

  it("the featured creators' fan: the split turned in a 5:7 box the fan's height", async () => {
    featured.creators = [
      {
        username: "kesh",
        displayName: "Kesh",
        avatarUrl: null,
        bannerUrl: null,
        accentColor: null,
        bio: null,
        socials: [],
        cards: [
          { slug: "fire-ice", title: "Fire // Ice", imageUrl: `${RENDERS}/fire.thumb.webp?v=1`, landscape: true },
          { slug: "bolt", title: "Lightning Bolt", imageUrl: `${RENDERS}/bolt.thumb.webp?v=1`, landscape: false },
        ],
      },
    ];
    render(await FeaturedCreators());
    const split = screen.getByRole("img", { name: "Fire // Ice" });
    const box = split.closest("[data-card-upright]")!.parentElement!;
    for (const cls of ["h-40", "w-[7.1429rem]", "sm:h-48", "sm:w-[8.5714rem]", "card-corners", "overflow-hidden"]) {
      expect(box.classList.contains(cls), cls).toBe(true);
    }
    // 7.1429rem : 10rem and 8.5714rem : 12rem are 5:7.
    expect(7.1429 / 10).toBeCloseTo(5 / 7, 4);
    expect(8.5714 / 12).toBeCloseTo(5 / 7, 4);
    expect(screen.getByRole("img", { name: "Lightning Bolt" }).closest("[data-card-upright]")).toBeNull();
  });
});

describe("the /frames placeholder of a landscape frame", () => {
  it("stands upright, its words LEVEL and inside the art window's place on the turned card", () => {
    const { container } = render(<FrameMasterPlaceholder template="split" colorKey="r" label="No example yet" />);
    const turned = container.querySelector("[data-frame-placeholder=split]")!;
    expect(turned.classList.contains("card-upright")).toBe(true);
    const label = container.querySelector("[data-window-label]") as HTMLElement;
    // Outside the turned box (not turned with it), never rotated.
    expect(turned.contains(label)).toBe(false);
    expect(label.querySelector("span")!.className).not.toMatch(/rotate|whitespace-nowrap/);
    const slot = artLayersFor(getFrameProfile("split"), "r", true).slot;
    const want = uprightRect(slot);
    expect(label.style.left).toBe(`${want.leftPct}%`);
    expect(label.style.top).toBe(`${want.topPct}%`);
    expect(label.style.width).toBe(`${want.widthPct}%`);
    expect(label.style.height).toBe(`${want.heightPct}%`);
    for (const edge of [want.leftPct, want.topPct, want.leftPct + want.widthPct, want.topPct + want.heightPct]) {
      expect(edge).toBeGreaterThanOrEqual(0);
      expect(edge).toBeLessThanOrEqual(100);
    }
  });
});

describe("the turn's arithmetic", () => {
  it("uprightRect: the card's top-left corner lands at the box's bottom-left (anticlockwise)", () => {
    // A rect hugging the card's top-left corner…
    expect(uprightRect({ leftPct: 0, topPct: 0, widthPct: 10, heightPct: 20 })).toEqual({
      leftPct: 0,
      topPct: 90,
      widthPct: 20,
      heightPct: 10,
    });
    // …and one hugging its top-right corner lands at the top-left.
    expect(uprightRect({ leftPct: 90, topPct: 0, widthPct: 10, heightPct: 20 })).toEqual({
      leftPct: 0,
      topPct: 0,
      widthPct: 20,
      heightPct: 10,
    });
  });

  it("uprightSizes scales every length by 1.4", () => {
    expect(uprightSizes("192px")).toBe("269px");
    expect(uprightSizes("(min-width: 640px) 120px, 30vw")).toBe("(min-width: 640px) 168px, 42vw");
    expect(uprightSizes("(min-width: 1594px) calc((100vw - 206px) / 8), 25vw")).toBe(
      "(min-width: 1594px) calc((100vw - 206px) / 8 * 1.4), 35vw",
    );
  });
});

describe("the turn itself (app/globals.css)", () => {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const rule = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf("}", start) + 1);
  };

  it("`.card-upright` turns ANTICLOCKWISE, as print does: rotate(-90deg) on a centred 7:5 box 140 % of the tile's width", () => {
    const upright = rule(".card-upright");
    expect(upright).toMatch(/transform: translate\(-50%, -50%\) rotate\(-90deg\);/);
    // A clockwise turn (rotate(90deg)) would put the title down the right
    // edge and a split's first half at the top — never.
    expect(upright).not.toMatch(/rotate\((?!-90deg)/);
    expect(upright).toMatch(/position: absolute;/);
    expect(upright).toMatch(/left: 50%;/);
    expect(upright).toMatch(/top: 50%;/);
    expect(upright).toMatch(/width: 140%;/);
    expect(upright).toMatch(/aspect-ratio: 7 \/ 5;/);
    // ONE definition.
    expect(css.match(/\n\.card-upright \{/g)).toHaveLength(1);
    // Its corner: the landscape pair on the 7:5 box (circular), landing on
    // the tile's portrait pair.
    expect(rule(".card-corners-landscape")).toMatch(/border-radius: 3\.0714% \/ 4\.3%;/);
    expect(rule(".card-corners")).toMatch(/border-radius: 4\.3% \/ 3\.0714%;/);
  });

  it("the card page's turn ends where `.card-upright` stands (rotate(-90deg)), and its unturn starts there", () => {
    const turn = css.slice(css.indexOf("@keyframes card-hero-turn {"), css.indexOf("@keyframes card-hero-unturn {"));
    expect(turn).toMatch(/100% \{\s*transform: translate\(-50%, -50%\) rotate\(-90deg\) scale\(1\);/);
    expect(turn).toMatch(/0% \{\s*transform: translate\(-50%, -50%\) rotate\(0deg\) scale\(1\);/);
    const unturn = css.slice(css.indexOf("@keyframes card-hero-unturn {"));
    expect(unturn).toMatch(/0% \{\s*rotate: -90deg;/);
  });
});

// Every place in app/ and components/ that draws a PipGlyph card's stored
// picture (its bake, its thumb), each with its answer to the owner's rule
// (2026-11-30): UPRIGHT where it is not a reading surface; SIDEWAYS and
// whole on a reading surface; nothing to turn where nothing is drawn; and
// the explicit exceptions. A new file that draws one fails until it is
// listed here; a listed file that stops matching fails too.
describe("every caller that draws a card's picture is accounted for (source scan)", () => {
  const ROOT = process.cwd();
  const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
  const DRAWS =
    /rendered_thumb_url|renderedThumbUrl|rendered_back_thumb_url|toRenderCdnUrl\(|entryRowPictures|featuredImageOf|<BakedCardThumbnail|<CardTile\b|HeroFeaturedCard|FeaturedCardImage|RowCardImage|UprightCard/;
  const TURNS = /\bupright\b|UprightCard|RowCardImage|<CardTile\b/;

  type Verdict =
    | { kind: "upright"; proof?: RegExp }
    | { kind: "reading"; proof: RegExp }
    | { kind: "component" }
    | { kind: "data"; why: string }
    | { kind: "exception"; why: string };

  const SURFACES: Record<string, Verdict> = {
    // Tiles, through CardTile (always upright).
    "app/(marketing)/profile/[username]/page.tsx": { kind: "upright" },
    "components/admin/profile-unlisted-cards.tsx": { kind: "upright" },
    "components/cards/gallery-card-tile.tsx": { kind: "upright" },
    "components/creator/dashboard-card-tile.tsx": { kind: "upright" },
    "components/creator/liked-card-tile.tsx": { kind: "upright" },
    "components/decks/commander-row.tsx": { kind: "upright" },
    "components/decks/deck-entry-tile.tsx": { kind: "upright" },
    "components/frames/frame-gallery-tile.tsx": { kind: "upright" },
    "components/gallery/trending-cards-section.tsx": { kind: "upright" },
    "components/tools/re-art/reart-card-grid.tsx": { kind: "upright" },
    // Tiles outside CardTile.
    "components/auth/pinned-cards-picker.tsx": { kind: "upright" },
    "components/creator/my-cards-list-row.tsx": { kind: "upright" },
    "components/creators/creator-card.tsx": { kind: "upright" },
    "components/decks/deck-card-fan.tsx": { kind: "upright" },
    "components/decks/deck-sample-hand.tsx": { kind: "upright" },
    "components/decks/deck-card-views.tsx": { kind: "upright", proof: /upright=\{thumb === pictures\.proxy && pictures\.proxyLandscape\}/ },
    "components/decks/deck-add-box.tsx": { kind: "upright", proof: /upright=\{Boolean\(option\.pictureLandscape\)\}/ },
    "components/marketing/featured-creators.tsx": { kind: "upright", proof: /card\.landscape \?[\s\S]*<UprightCard>/ },
    "components/marketing/marketing-hero.tsx": { kind: "upright", proof: /if \(card\.landscape\)[\s\S]*<UprightCard>/ },
    "app/(marketing)/deck/[slug]/opengraph-image.tsx": { kind: "upright", proof: /fetchImageAsDataUri\([^)]*\{ portrait: true \}\)/ },
    // The pop-up: the card whole and sideways; its link picker's tiles upright.
    "components/decks/deck-card-modal.tsx": {
      kind: "reading",
      proof: /<span className="block aspect-\[7\/5\] w-full overflow-hidden card-corners-landscape">[\s\S]*<RowCardImage src=\{thumb\} upright/,
    },
    // Reading surfaces: sideways and whole.
    "components/decks/deck-preview-pane.tsx": { kind: "reading", proof: /isLandscapeFrame\(card\?\.frame_style\)/ },
    "components/cards/card-detail-content.tsx": { kind: "reading", proof: /<CardHeroPreview/ },
    // The pieces themselves.
    "components/cards/upright-card.tsx": { kind: "component" },
    "components/cards/baked-card-thumbnail.tsx": { kind: "component" },
    "components/cards/baked-card-flip.tsx": { kind: "component" },
    "components/cards/card-tile.tsx": { kind: "component" },
    // Reads a picture's address, draws nothing.
    "app/sitemaps/sitemap.ts": { kind: "data", why: "the image sitemap lists the stored picture's URL" },
    // Exceptions.
    "app/(app)/admin/moderation/page.tsx": { kind: "exception", why: "the moderation queue reviews a card as it is drawn" },
    "app/(app)/admin/featured/page.tsx": { kind: "exception", why: "the admin hero pool's 40 px suggestion rows (hero-pool-manager.tsx)" },
  };

  const files = (dir: string): string[] =>
    readdirSync(join(ROOT, dir)).flatMap((name) => {
      const rel = `${dir}/${name}`;
      if (statSync(join(ROOT, rel)).isDirectory()) return files(rel);
      return /\.tsx?$/.test(name) ? [rel] : [];
    });
  const drawing = [...files("app"), ...files("components")].filter((rel) => DRAWS.test(read(rel))).sort();

  it("every file that draws a card's picture is listed, and every listed file still draws one", () => {
    expect(drawing).toEqual(Object.keys(SURFACES).sort());
  });

  it.each(Object.entries(SURFACES))("%s", (rel, verdict) => {
    const src = read(rel);
    if (verdict.kind === "upright") {
      expect(src, rel).toMatch(TURNS);
      if (verdict.proof) expect(src, rel).toMatch(verdict.proof);
    } else if (verdict.kind === "reading") {
      expect(src, rel).toMatch(verdict.proof);
    } else if (verdict.kind === "exception" || verdict.kind === "data") {
      expect(src, rel).not.toMatch(/\bupright\b|UprightCard|RowCardImage/);
    }
  });

  it("every <BakedCardThumbnail> passes `upright` — but the exceptions' (moderation)", () => {
    const seen: string[] = [];
    for (const rel of drawing) {
      const src = read(rel);
      // An element with props (a comment's `<BakedCardThumbnail/>` is none).
      for (const match of src.matchAll(/<BakedCardThumbnail\s[\s\S]*?\/>/g)) {
        const element = match[0];
        seen.push(rel);
        if (SURFACES[rel]?.kind === "exception") {
          expect(element, rel).not.toMatch(/\bupright\b/);
        } else {
          expect(element, `${rel}: ${element.slice(0, 80)}…`).toMatch(/\bupright\b/);
        }
      }
    }
    // The scan saw the callers (CardTile twice, moderation twice, the rest).
    expect(seen.filter((rel) => rel === "app/(app)/admin/moderation/page.tsx")).toHaveLength(2);
    expect(seen.filter((rel) => rel === "components/cards/card-tile.tsx")).toHaveLength(2);
    expect([...new Set(seen)].sort()).toEqual([
      "app/(app)/admin/moderation/page.tsx",
      "components/auth/pinned-cards-picker.tsx",
      "components/cards/card-tile.tsx",
      "components/creator/my-cards-list-row.tsx",
      "components/creators/creator-card.tsx",
      "components/decks/deck-card-fan.tsx",
      "components/decks/deck-sample-hand.tsx",
    ]);
  });

  it("the reading surfaces never turn the card: the pop-up's picture, the preview pane, the creator", () => {
    const modal = read("components/decks/deck-card-modal.tsx");
    expect(modal).toContain('<span className="block aspect-[7/5] w-full overflow-hidden card-corners-landscape">');
    expect(read("components/decks/deck-preview-pane.tsx")).not.toMatch(/UprightCard|card-upright|upright=/);
    for (const file of ["components/creator/card-creator-form.tsx", "components/cards/card-preview.tsx"]) {
      expect(read(file), file).not.toMatch(/UprightCard|card-upright|\bupright\b/);
    }
  });

  it("the link picker reads the template alone, not the whole frame_style", () => {
    expect(read("lib/decks/card-actions.ts")).toContain(
      '.select("id, title, slug, rendered_image_url, rendered_thumb_url, template:frame_style->>template")',
    );
    expect(read("components/decks/deck-card-modal.tsx")).toContain("const upright = isLandscapeFrame({ template: card.template });");
  });
});
