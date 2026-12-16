import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CardDetails } from "@/components/cards/card-detail-content";
import { cardTextFacesOf } from "@/lib/cards/card-text-faces";
import { cardMetaDescription } from "@/lib/cards/card-meta";
import { cardPageRulesText } from "@/lib/cards/page-rules-text";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/gallery",
  useSearchParams: () => new URLSearchParams(),
}));

// ---------------------------------------------------------------------------
// Italic words in the card page's "Card details" text (TODO 6.31 follow-up):
// the block draws a face's `*…*` spans by the ONE grammar
// (lib/cards/text-markup.ts) as the card does — an `<em>` in upright text
// (the name and the subtypes from their live display twins, the Types
// words, the rules), upright inside reminder text — and a card migration
// 0219 flagged shows its stars as typed, as its image does. Every PLAIN
// surface stays plain: the faces' own fields (the exports), the meta
// description and the JSON-LD's rules.
// ---------------------------------------------------------------------------

const CARD = {
  title: "Kesh, Emberforge Warden",
  title_markup: null as string | null,
  cost: "{2}{R}",
  card_type: "creature",
  supertype: "Legendary",
  printed_types: null as string | null,
  subtypes: ["Dwarf", "Artificer"],
  printed_subtypes: null as string | null,
  rarity: "rare",
  color_identity: ["red"],
  power: "3",
  toughness: "4",
  loyalty: null,
  defense: null,
  set_icon_code: null,
  layout: "normal",
  artist_credit: null,
  rules_text: "Haste" as string | null,
  flavor_text: null as string | null,
  frame_style: { template: "m15" } as Record<string, unknown>,
  back_face: null as unknown,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};
type Over = Partial<Record<keyof typeof CARD, unknown>>;
const card = (over: Over = {}) => ({ ...CARD, ...over }) as typeof CARD;
const html = (over: Over = {}) => renderToStaticMarkup(<CardDetails card={card(over)} />);

/** The text block of one face (from its section to the next). */
const block = (markup: string, testId?: string) => {
  const at = testId ? markup.indexOf(`data-testid="${testId}"`) : markup.indexOf("<section aria-label=");
  const start = markup.lastIndexOf("<section", at + 1);
  return markup.slice(start, markup.indexOf("</section>", start));
};
const nameCell = (markup: string) => markup.slice(markup.indexOf('font-display text-base'), markup.indexOf("</p>", markup.indexOf("font-display text-base")));
const typeCell = (markup: string) => markup.slice(markup.indexOf('data-testid="card-text-type"'), markup.indexOf("</p>", markup.indexOf('data-testid="card-text-type"')));
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");

describe("Card details draws the italic words", () => {
  it("a rules span is an <em>; its stars are never printed", () => {
    const out = block(html({ rules_text: "Flying, *haste*" }));
    expect(out).toContain('<em class="italic"><span><span>haste</span></span></em>');
    expect(text(out)).toContain("Flying, haste");
    expect(text(out)).not.toContain("*");
  });

  it("inside reminder text (italic on the page) a span sets its words UPRIGHT; the rest of the reminder stays italic", () => {
    const out = block(html({ rules_text: "Ward {2} (Whenever this becomes the target of a *spell*, counter it.)" }));
    expect(out).toContain('<span class="not-italic text-muted"><span>spell</span></span>');
    expect(out).toContain('<span class="italic text-muted"><span>(Whenever this becomes the target of a </span></span>');
    expect(out).not.toContain("<em");
  });

  it("a span round a symbol keeps it a symbol", () => {
    const out = block(html({ rules_text: "*Add {R}.*" }));
    expect(out).toMatch(/<em class="italic"><span><span>Add <\/span><i role="img"[^>]*ms-r[^>]*><\/i><span>\.<\/span><\/span><\/em>/);
  });

  it("a line with no span draws as it always did, beside one with a span", () => {
    const styled = block(html({ rules_text: "Haste (It can attack this turn.)\n*Flying*" }));
    const plain = block(html({ rules_text: "Haste (It can attack this turn.)" }));
    const firstLine = (markup: string) => markup.slice(markup.indexOf("<p><span>Haste"), markup.indexOf("</p>", markup.indexOf("<p><span>Haste")));
    expect(firstLine(styled)).toBe(firstLine(plain));
    expect(styled).toContain('<em class="italic"><span><span>Flying</span></span></em>');
  });

  it("the NAME from its live twin; a stale twin is never drawn", () => {
    expect(nameCell(html({ title_markup: "*Kesh*, Emberforge Warden" }))).toContain('<em class="italic">Kesh</em><span>, Emberforge Warden</span>');
    const stale = nameCell(html({ title_markup: "*Kesh*, Emberforge Keeper" }));
    expect(stale).not.toContain("<em");
    expect(text(stale)).toContain("Kesh, Emberforge Warden");
  });

  it("the TYPE LINE: the Types words' spans and the subtypes' live twin", () => {
    const cell = typeCell(
      html({ printed_types: "*Legendary* Creature", printed_subtypes: "Dwarf *Artificer*" }),
    );
    expect(cell).toContain('<em class="italic">Legendary</em>');
    expect(cell).toContain('<em class="italic">Artificer</em>');
    expect(text(cell)).toContain("Legendary Creature — Dwarf Artificer");
    // A stale subtypes twin is none.
    expect(typeCell(html({ printed_subtypes: "*Elf* Artificer" }))).not.toContain("<em");
  });

  it("a card migration 0219 flagged shows its stars as typed, as its image does — rules and Types words", () => {
    const flagged = html({
      rules_text: "Flying, *haste*",
      printed_types: "*Legendary* Creature",
      frame_style: { template: "m15", markup: "literal" },
    });
    expect(block(flagged)).not.toContain("<em");
    expect(text(block(flagged))).toContain("Flying, *haste*");
    expect(text(typeCell(flagged))).toContain("*Legendary* Creature — Dwarf Artificer");
  });

  it("`~` draws the name with its OWN stars as typed (never a span of the rules), the rules' span as ever", () => {
    const out = block(html({ title: "*Bob*", rules_text: "~ wins *now*." }));
    expect(text(out)).toContain("*Bob* wins now.");
    expect(out).toContain('<em class="italic"><span><span>now</span></span></em>');
    expect(out).not.toContain("<span>Bob</span></span></em>");
  });

  it("a walker's rows (stored as rows alone) keep their spans", () => {
    const out = block(
      html({
        card_type: "planeswalker",
        supertype: "Legendary",
        subtypes: ["Ajani"],
        power: null,
        toughness: null,
        loyalty: "3",
        rules_text: null,
        frame_style: { template: "m15pw" },
        face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Gain *1* life." }] } },
      } as Over),
    );
    expect(out).toContain('<em class="italic"><span><span>1</span></span></em>');
  });

  it("a second part: its own name's twin and its rules' spans", () => {
    const out = html({
      title: "Fire",
      card_type: "instant",
      supertype: null,
      subtypes: [],
      power: null,
      toughness: null,
      rules_text: "Fire deals 2 damage.",
      frame_style: { template: "split" },
      back_face: { title: "Ice", title_markup: "*Ice*", card_type: "instant", cost: "{1}{U}", subtypes: ["Arcane"], printed_subtypes: "*Arcane*", rules_text: "Tap target *permanent*." },
    });
    const part = block(out, "card-second-part");
    expect(nameCell(part)).toContain('<em class="italic">Ice</em>');
    expect(typeCell(part)).toContain('<em class="italic">Arcane</em>');
    expect(part).toContain('<em class="italic"><span><span>permanent</span></span></em>');
  });

  it("a 0219-flagged two-part card: its second part's stars print as typed too", () => {
    const out = html({
      title: "Fire",
      card_type: "instant",
      supertype: null,
      subtypes: [],
      power: null,
      toughness: null,
      rules_text: "Fire deals 2 damage.",
      frame_style: { template: "split", markup: "literal" },
      back_face: { title: "Ice", card_type: "instant", cost: "{1}{U}", subtypes: [], rules_text: "Tap target *permanent*." },
    });
    const part = block(out, "card-second-part");
    expect(part).not.toContain("<em");
    expect(text(part)).toContain("Tap target *permanent*.");
  });

  it("a transform card's BACK face: its own name's twin, its type line and its rules' spans", () => {
    const out = html({
      title: "Village Elder",
      cost: "{1}{G}",
      subtypes: ["Human", "Werewolf"],
      supertype: null,
      color_identity: ["green"],
      frame_style: { template: "m15dfcfront", finish: "regular" },
      back_face: {
        title: "Elder Wolf",
        title_markup: "Elder *Wolf*",
        cost: null,
        card_type: "creature",
        supertype: null,
        subtypes: ["Wolf"],
        printed_subtypes: "*Wolf*",
        rules_text: "*Trample*",
        power: "4",
        toughness: "4",
        frame_style: { template: "m15dfcback" },
        color_identity: ["green"],
      },
    });
    const back = block(out, "card-back-details");
    expect(nameCell(back)).toContain('<span>Elder </span><em class="italic">Wolf</em>');
    expect(typeCell(back)).toContain('<em class="italic">Wolf</em>');
    expect(back).toContain('<em class="italic"><span><span>Trample</span></span></em>');
  });
});

describe("plain text stays plain", () => {
  const STYLED: Over = {
    title_markup: "*Kesh*, Emberforge Warden",
    printed_types: "*Legendary* Creature",
    printed_subtypes: "*Dwarf* Artificer",
    rules_text: "Flying, *haste*",
  };

  it("the faces' own fields (the exports read them) hold the words, the styled copy beside them", () => {
    const { front } = cardTextFacesOf(card(STYLED) as never);
    expect(front.name).toBe("Kesh, Emberforge Warden");
    expect(front.typeLine).toBe("Legendary Creature — Dwarf Artificer");
    expect(front.rulesText).toBe("Flying, haste");
    expect(front.styled).toEqual({
      name: "*Kesh*, Emberforge Warden",
      typeLine: "*Legendary* Creature — *Dwarf* Artificer",
      rulesText: "Flying, *haste*",
    });
  });

  it("a face without italic words has no styled copy at all (its block and its exports as before)", () => {
    const { front } = cardTextFacesOf(card() as never);
    expect(front).not.toHaveProperty("styled");
    expect(html()).not.toContain("<em");
  });

  it("the meta description and the page's rules for the JSON-LD hold no star", () => {
    const styled = card(STYLED);
    expect(cardMetaDescription(styled as never, "tester")).not.toContain("*");
    expect(cardPageRulesText(styled)).toBe("Flying, haste");
  });
});
