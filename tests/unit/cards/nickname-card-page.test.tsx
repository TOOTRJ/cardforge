import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BackNicknameLine, CardDetails, NicknameLine, backNicknamePageLine, buildCardJsonLd } from "@/components/cards/card-detail-content";
import { nicknamePageLine } from "@/lib/cards/nickname";
import { getFrameProfile } from "@/lib/cards/template-layout";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/gallery",
  useSearchParams: () => new URLSearchParams(),
}));

// ---------------------------------------------------------------------------
// TODO 6.3 (owner Round 80): the card page's line under its H1 says
// "Printed as" only where the card's frame PRINTS the nickname; on a frame
// that prints none (the 2003 frame, a borderless frame) the card shows its
// name, and the nickname is "Also known as".
// ---------------------------------------------------------------------------

const text = (nickname: string | null, template: string) =>
  renderToStaticMarkup(<NicknameLine nickname={nickname} frameStyle={{ template }} />).replace(/<[^>]+>/g, "");

describe("the card page's nickname line", () => {
  it("\"Printed as\" on a frame that prints the plate", () => {
    expect(text("Wakandan War Panther", "m15")).toBe("Printed as “Wakandan War Panther”");
    expect(text("Summoner’s Rift", "m15land")).toBe("Printed as “Summoner’s Rift”");
  });

  it("\"Also known as\" on a frame that prints none", () => {
    for (const template of ["modern", "retro", "m15borderless", "m15token", "saga"]) {
      expect(text("Wakandan War Panther", template), template).toBe("Also known as “Wakandan War Panther”");
    }
  });

  it("a borderless frame (TODO 6.3a): \"Printed as\" with the card's plate switched on, \"Also known as\" without", () => {
    for (const template of ["m15borderless", "m15borderlessartifact", "m15borderlessland"]) {
      const on = renderToStaticMarkup(<NicknameLine nickname="Hadoken" frameStyle={{ template, nicknamePlate: true }} />).replace(/<[^>]+>/g, "");
      expect(on, template).toBe("Printed as “Hadoken”");
      const off = renderToStaticMarkup(<NicknameLine nickname="Hadoken" frameStyle={{ template, nicknamePlate: false }} />).replace(/<[^>]+>/g, "");
      expect(off, template).toBe("Also known as “Hadoken”");
    }
  });

  it("nothing without a nickname", () => {
    expect(text(null, "m15")).toBe("");
    expect(text("  ", "m15")).toBe("");
    expect(nicknamePageLine(null, getFrameProfile("m15"))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// TODO 6.3b — a double-faced back's OWN nickname on the page: its own line
// under the front's ("Back face printed as" where its body prints it), a
// "Back face nickname" row, and the back part's `alternateName` in the
// JSON-LD. A legacy back (no body) names none; the page's name and <title>
// keep their rule (cardPageName: the faces' names).
// ---------------------------------------------------------------------------

describe("a back face's own nickname on the card page", () => {
  const BACK = {
    title: "Ravager of the Fells",
    nickname: "Man-Wolf",
    card_type: "creature",
    subtypes: ["Werewolf"],
    rules_text: "Whenever this creature transforms into ~, it deals 2 damage to target opponent.",
    power: "4",
    toughness: "4",
    frame_style: { template: "m15borderlessdfcback" },
  };
  const STYLE = { template: "m15borderlessdfcfront", nicknamePlate: true };
  const backText = (frameStyle: unknown, backFace: unknown) =>
    renderToStaticMarkup(<BackNicknameLine frameStyle={frameStyle} backFace={backFace} />).replace(/<[^>]+>/g, "");

  it("\"Back face printed as\" where its body prints it, \"Back face also known as\" with the switch off or on a body that prints none", () => {
    expect(backText(STYLE, BACK)).toBe("Back face printed as “Man-Wolf”");
    expect(backText({ ...STYLE, nicknamePlate: false }, BACK)).toBe("Back face also known as “Man-Wolf”");
    expect(backText({ template: "m15dfcfront" }, { ...BACK, frame_style: { template: "m15dfcback" } })).toBe("Back face also known as “Man-Wolf”");
  });

  it("nothing for a legacy back, a back without one, or a one-faced card", () => {
    expect(backNicknamePageLine({ template: "m15borderless", nicknamePlate: true }, { ...BACK, frame_style: undefined })).toBeNull();
    expect(backNicknamePageLine(STYLE, { ...BACK, nickname: undefined })).toBeNull();
    expect(backNicknamePageLine(STYLE, { ...BACK, nickname: "  " })).toBeNull();
    expect(backNicknamePageLine(STYLE, null)).toBeNull();
  });

  const CARD = {
    id: "22222222-2222-4222-8222-222222222222",
    owner_id: "11111111-1111-4111-8111-111111111111",
    slug: "huntmaster-of-the-fells",
    title: "Huntmaster of the Fells",
    nickname: "Colonel John Jameson",
    cost: "{2}{R}{G}",
    card_type: "creature",
    supertype: null,
    subtypes: ["Human", "Werewolf"],
    rarity: "mythic",
    color_identity: ["red", "green"],
    power: "2",
    toughness: "2",
    loyalty: null,
    defense: null,
    set_icon_code: null,
    layout: "normal",
    artist_credit: "A. Front",
    flavor_text: null,
    rules_text: "Whenever this creature enters, you gain 2 life.",
    tags: [],
    frame_style: STYLE,
    back_face: BACK,
    created_at: "2026-12-22T00:00:00Z",
    updated_at: "2026-12-22T00:00:00Z",
    rendered_at: null,
  };

  it("the JSON-LD's back part names it as its alternateName, and the back's description reads `~` as the name its title bar prints", () => {
    const schema = buildCardJsonLd({ inDecks: [], card: CARD, username: "kesh", ownerDisplay: "Kesh", siteBase: "https://pipglyph.com" });
    expect(schema.alternateName).toBe("Colonel John Jameson");
    const [part] = schema.hasPart as Array<Record<string, unknown>>;
    expect(part.name).toBe("Ravager of the Fells");
    expect(part.alternateName).toBe("Man-Wolf");
    expect(part.description).toBe("Whenever this creature transforms into Man-Wolf, it deals 2 damage to target opponent.");
    // The page's name keeps its rule: the faces' names.
    expect(schema.name).toBe("Huntmaster of the Fells // Ravager of the Fells");
    // …and a back without one names no key.
    const plain = buildCardJsonLd({ inDecks: [], card: { ...CARD, back_face: { ...BACK, nickname: undefined } }, username: "kesh", ownerDisplay: "Kesh", siteBase: "https://pipglyph.com" });
    expect((plain.hasPart as Array<Record<string, unknown>>)[0]).not.toHaveProperty("alternateName");
  });

  it("Card details lists it as its own row, and the back's text reads `~` as it prints", () => {
    const html = renderToStaticMarkup(<CardDetails card={CARD} />);
    const facts = html.slice(html.indexOf('data-testid="card-facts"'));
    expect(facts).toContain(">Back face nickname<");
    expect(facts).toContain(">Man-Wolf<");
    const backBlock = html.slice(html.indexOf("card-back-details"), html.indexOf('data-testid="card-facts"'));
    expect(backBlock).toContain("transforms into Man-Wolf");
    const off = renderToStaticMarkup(<CardDetails card={{ ...CARD, frame_style: { ...STYLE, nicknamePlate: false } }} />);
    expect(off.slice(off.indexOf("card-back-details"))).toContain("transforms into Ravager of the Fells");
  });
});
