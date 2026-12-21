// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardPreview } from "@/components/cards/card-preview";
import { fitTitleBand } from "@/lib/cards/title-band";
import { measuredLinePreviewPct } from "@/lib/cards/render-tiers";
import { SET_SYMBOL_KEYLINE, SET_SYMBOL_KEYLINE_BLACK, getFrameProfile } from "@/lib/cards/template-layout";
import type { FrameTemplate, Rarity } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v85 (TODO 4.27, "Room follow-ups" (c) and (d)) in the LIVE PREVIEW
// — the bake's twin (tests/unit/render/room-door-names-bake.test.tsx holds
// the bake's pixels; tests/unit/render/render-parity.test.ts pins both
// renderers to the same helpers):
//   • a door's title band keeps no gap before its cost (TextSlot.bandGapPct
//     0), and its name is set at the fit's size — 76 px for a name print
//     sets at 76 that the old 2 % gap shrank;
//   • the set symbol's keyline is white round a common's, black round an
//     uncommon's, a rare's and a mythic's.
// ---------------------------------------------------------------------------

// happy-dom drops `cqw` lengths from element.style: read the server markup.
const markup = (ui: React.ReactElement) => new DOMParser().parseFromString(renderToStaticMarkup(ui), "text/html").body;
const prop = (el: Element, name: string) =>
  new RegExp(`(?:^|;)${name}:([^;]+)`).exec(el.getAttribute("style") ?? "")?.[1] ?? null;
const cqw = (pct: number) => `${(pct * 100).toFixed(3)}cqw`;

function room(template: FrameTemplate, rarity: Rarity) {
  return (
    <CardPreview
      title="Ritual Chamber"
      cost="{3}{B}{B}"
      cardType="enchantment"
      subtypes={["Room"]}
      rarity={rarity}
      colorIdentity={["black"]}
      rulesText="When you unlock this door, create a 6/6 black Demon creature token with flying."
      artistCredit="Ada Lovelace"
      frameStyle={{ template }}
      setIconCode="dsk"
      backFace={{ title: "Unholy Annex", cost: "{2}{B}", card_type: "enchantment", subtypes: ["Room"], rules_text: "Draw a card." }}
    />
  );
}

/** The band (a flex row) that holds a door's name. */
function nameBand(body: HTMLElement, name: string): Element {
  // The band draws the name's word gaps as the display face's spaces
  // (displayLine): compare its words.
  const span = [...body.querySelectorAll("span")].find((el) => el.textContent?.replace(/\s/g, " ") === name);
  expect(span, name).toBeTruthy();
  let el: Element | null = span!;
  while (el && prop(el, "display") !== "flex") el = el.parentElement;
  expect(el, `${name}'s band`).toBeTruthy();
  return el!;
}

describe("CardPreview — the Room's door names and set-symbol keyline (layout v85)", () => {
  for (const template of ["room", "m15borderlessroom"] as const) {
    it(`${template}: the door's band keeps no gap before its cost, and the name is set at the fit's size`, () => {
      const body = markup(room(template, "rare"));
      const profile = getFrameProfile(template);
      for (const name of ["Ritual Chamber", "Unholy Annex"]) {
        expect(prop(nameBand(body, name), "gap"), name).toBe("0.000cqw");
      }
      // Ritual Chamber {3}{B}{B}: 73 px with the old 2 % gap, 76 px — the
      // slot's own size, print's — now.
      const fit = fitTitleBand(profile, "Ritual Chamber", "{3}{B}{B}", "landscape")!;
      expect(fit.sizePct).toBe(profile.title.sizePct);
      expect(prop(nameBand(body, "Ritual Chamber"), "font-size")).toBe(cqw(measuredLinePreviewPct(fit.sizePct, profile.title.sizePct, "landscape")));
    });

    it(`${template}: the keyline is white round a common's symbol, black round an uncommon's, a rare's and a mythic's`, () => {
      for (const rarity of ["common", "uncommon", "rare", "mythic"] as const) {
        const glyph = markup(room(template, rarity)).querySelector("i.ss-dsk");
        expect(glyph, rarity).toBeTruthy();
        const shadow = prop(glyph!, "text-shadow");
        expect(shadow, rarity).toBe(rarity === "common" ? SET_SYMBOL_KEYLINE : SET_SYMBOL_KEYLINE_BLACK);
      }
    });
  }

  it("leaves every other frame's band gap and keyline alone", () => {
    const body = markup(
      <CardPreview
        title="Fire"
        cost="{1}{R}"
        cardType="instant"
        rarity="rare"
        colorIdentity={["red"]}
        rulesText="Fire deals 2 damage divided as you choose among one or two targets."
        frameStyle={{ template: "split" }}
        backFace={{ title: "Ice", cost: "{1}{U}", card_type: "instant", rules_text: "Tap target permanent." }}
      />,
    );
    expect(prop(nameBand(body, "Fire"), "gap")).toBe("2cqw");
  });
});
