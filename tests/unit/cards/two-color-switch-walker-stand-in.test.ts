import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 5.13d (#905's independent check, F1), on a STAND-IN: the walker back
// body with pair masters, as #905 (TODO 5.13g) publishes them. The most
// common printed walker DFC — a mono creature front over a TWO-COLOUR walker
// back (MH3 #237 / #242 / #245 / #247 / #251, KHM #114) — offers the switch
// that dresses the back, and off the back draws its mono master. The real
// profiles' half is two-color-switch-faces.test.ts.
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/template-layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/cards/template-layout")>();
  return {
    ...real,
    getFrameProfile: (template?: string) => {
      const profile = real.getFrameProfile(template);
      return template === "m15pwdfcback" || template === "m15pwmdfcback" ? { ...profile, twoColorMasters: ["split"] } : profile;
    },
  };
});

import { resolveTwoColor, twoColorSwitchFaces } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";

describe("a mono creature front over a two-colour walker back (with the pairs of #905)", () => {
  it.each([
    ["transform (MH3 #237)", "m15dfcfront", "m15pwdfcback", ["black"], ["black", "red"]],
    ["modal (KHM #114 Valki // Tibalt)", "m15mdfcfront", "m15pwmdfcback", ["black"], ["black", "red"]],
  ] as const)("%s: the switch dresses the back; off, the back is its mono master", (_label, front, back, frontColors, backColors) => {
    const faces = twoColorSwitchFaces(
      { template: front, cardType: "creature", colors: frontColors, cost: "{1}{B}" },
      { template: back, cardType: "planeswalker", colors: backColors, cost: null },
    );
    // (Both spell fronts have pairs since 5.1d: the switch is kept at the save.)
    expect(faces).toEqual({ front: false, back: true });
    const facts = { colors: [...backColors], cost: null, cardType: "planeswalker" };
    expect(resolveTwoColor(getFrameProfile(back), { twoColor: true }, facts)).toMatchObject({ pair: "br" });
    expect(resolveTwoColor(getFrameProfile(back), { twoColor: false }, facts)).toBeNull();
  });
});
