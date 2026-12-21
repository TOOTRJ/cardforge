import { describe, expect, it } from "vitest";
import { parseLoyaltyAbilities } from "@/lib/cards/card-display";
import { layoutProfileLoyaltyRows, loyaltyRowLines } from "@/lib/cards/loyalty-rows";
import { RULES_TARGETS, rectPx } from "@/lib/cards/rules-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 4.5b b2 — the extended-art walker's ability rows against its shield
// (4.19's rule on the new frame): the shield is cut from the frame's own
// masters (extendedartpw/loyalty/*) at m15pw's box, the rows are the
// borderless walker's stripes over m15pw's rules box, so the last ability
// wraps short of the shield and no line's ink reaches under it — at both
// targets — whatever the walker's rows. With no tall twin a walker of four
// rows or more stays on this box, its rows set smaller (never clipped while
// m15pw's regular box holds the same text).
// ---------------------------------------------------------------------------

const XPW = getFrameProfile("extendedartpw");
const PW = getFrameProfile("m15pw");
const ASPECT = 7 / 5;
const rows = (template: typeof XPW, rules: string) => layoutProfileLoyaltyRows(template, parseLoyaltyAbilities(rules), ASPECT);

const WALKER_115 =
  "+1: Scry 1.\n−2: Draw a card.\n−8: You get an emblem with \"At the beginning of your upkeep, exile the top three cards of your library. Until end of turn, you may play those cards, and you may spend mana as though it were mana of any color to cast them.\"";
const REACHES =
  "+1: Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.\n−3: Return target creature card from your graveyard to your hand.\n−7: Search your library for up to three creature cards, reveal them, put them into your hand, then shuffle. You gain 1 life for each card.";
const CAPS =
  "+1: CREATURES YOU CONTROL GET +2/+2 AND GAIN TRAMPLE UNTIL END OF TURN.\n−3: DESTROY TARGET CREATURE OR PLANESWALKER WITH MANA VALUE 4 OR GREATER. ITS CONTROLLER CREATES A TREASURE TOKEN AND A CLUE TOKEN.\n−8: YOU GET AN EMBLEM WITH \"WHENEVER A CREATURE YOU CONTROL ATTACKS, DRAW A CARD.\"";
// The two prints' own texts (PUMA #U2, #U10).
const KARN =
  "+4: Target player exiles a card from their hand.\n−3: Exile target permanent.\n−14: Restart the game, leaving in exile all non-Aura permanent cards exiled with Karn Liberated. Then put those cards onto the battlefield under your control.";
const LILIANA =
  "+1: Each player discards a card.\n−2: Target player sacrifices a creature.\n−6: Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.";
const FOUR =
  "Creatures you control have ward 1.\n+1: Scry 2.\n−3: Return target creature card from your graveyard to your hand.\n−8: You get an emblem with \"Whenever you cast a spell, copy it. You may choose new targets for the copy.\"";
const FIVE =
  "Spells you cast cost {1} less to cast.\n+2: Draw a card.\n+1: Tap target creature.\n−2: Return target nonland permanent to its owner's hand.\n−9: Take an extra turn after this one.";
const WALKERS = { WALKER_115, REACHES, CAPS, KARN, LILIANA, FOUR, FIVE };

describe("the extended-art walker's rows and its shield (4.19)", () => {
  it("sits the shield where m15pw's sits, over the same rules box", () => {
    expect(XPW.loyalty!.plateRect).toEqual(PW.loyalty!.plateRect);
    expect(XPW.rules.rect).toEqual(PW.rules.rect);
  });

  it("never lets a line's ink under the shield, at either target", () => {
    const plate = XPW.loyalty!.plateRect!;
    for (const [name, rules] of Object.entries(WALKERS)) {
      const l = rows(XPW, rules);
      for (const t of RULES_TARGETS) {
        const s = rectPx(plate, "portrait", ASPECT, t);
        l.text.forEach((_, i) => {
          for (const line of loyaltyRowLines(l, i, t).lines) {
            const under = line.left + line.width > s.left && line.inkBottom > s.top;
            expect(under, `${name} row ${i} ${t}`).toBe(false);
          }
        });
      }
    }
  });

  it("lays every walker out as m15pw does — the same sizes and breaks — and clips none m15pw holds", () => {
    for (const [name, rules] of Object.entries(WALKERS)) {
      const ours = rows(XPW, rules);
      const theirs = rows(PW, rules);
      expect(ours.sizePx, name).toBe(theirs.sizePx);
      expect(ours.lastRowInsetPct, name).toBe(theirs.lastRowInsetPct);
      expect(ours.rowFractions, name).toEqual(theirs.rowFractions);
      expect(ours.clipped, name).toBe(theirs.clipped);
      expect(ours.clipped, name).toBe(false);
    }
  });

  it("wraps a last ability that would reach the shield before it", () => {
    for (const rules of [REACHES, CAPS]) expect(rows(XPW, rules).lastRowInsetPct, rules.slice(0, 20)).toBeGreaterThan(0.1);
  });
});
