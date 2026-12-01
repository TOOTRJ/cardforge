// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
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
  default: ({ src, alt }: { src: string; alt: string }) => <img data-next-image src={src} alt={alt} />,
}));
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
import { RowCardImage } from "@/components/cards/upright-card";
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

  it("a bake older than thumbnails turns its PNG (next/image) the same way", () => {
    const tile = thumbnail("split", { thumb: null });
    expect(turnedIn(tile)?.querySelector("img[data-next-image]")).toBeTruthy();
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

  it("a portrait card has no toggle and no wrapper: the bare preview, as before", () => {
    const { container } = render(<CardHeroPreview {...props("m15")} />);
    expect(screen.queryByRole("button", { name: /Rotate/ })).toBeNull();
    expect(container.firstElementChild?.getAttribute("data-testid")).toBe("live-preview");
  });
});

describe("every tile surface asks for `upright`; the reading surfaces never do (source scan)", () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

  it("the tiles outside CardTile pass it; the list rows' pictures go through RowCardImage", () => {
    for (const file of [
      "components/decks/deck-card-fan.tsx",
      "components/decks/deck-sample-hand.tsx",
      "components/creator/my-cards-list-row.tsx",
      "components/creators/creator-card.tsx",
      "components/auth/pinned-cards-picker.tsx",
    ]) {
      expect(read(file), file).toMatch(/<BakedCardThumbnail[^>]*\n(?:[^>]*\n)*?\s*upright\n/);
    }
    // CardTile: every tile, both nestings.
    expect(read("components/cards/card-tile.tsx").match(/\bupright\b(?=\s*(?:\/>|\n))/g)?.length).toBeGreaterThanOrEqual(2);
    // The add box's results and the pop-up's link picker.
    const addBox = read("components/decks/deck-add-box.tsx");
    expect(addBox).toContain("upright={Boolean(option.pictureLandscape)}");
    expect(addBox).toContain("isLandscapeFrame(card.frame_style) ? { pictureLandscape: true as const } : {}");
    const modal = read("components/decks/deck-card-modal.tsx");
    expect(modal).toContain("const upright = isLandscapeFrame(card.frame_style);");
    expect(modal).toContain("<RowCardImage src={thumb} upright");
    expect(read("lib/decks/card-actions.ts")).toContain('.select("id, title, slug, rendered_image_url, rendered_thumb_url, frame_style")');
  });

  it("the reading surfaces stay sideways: the pop-up's picture and the creator's preview are never turned", () => {
    const modal = read("components/decks/deck-card-modal.tsx");
    // The pop-up's card: whole in its own 7:5 box (TODO 3.26 review).
    expect(modal).toContain('<span className="block aspect-[7/5] w-full overflow-hidden card-corners-landscape">');
    expect(read("components/decks/deck-preview-pane.tsx")).not.toMatch(/UprightCard|card-upright|upright=/);
    for (const file of ["components/creator/card-creator-form.tsx", "components/cards/card-preview.tsx"]) {
      expect(read(file), file).not.toMatch(/UprightCard|card-upright|\bupright\b/);
    }
  });
});
