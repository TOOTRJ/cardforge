import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { PICK_ONLY_FRAMES, firstAvailableFrame, kindHasAvailableFrame } from "@/lib/creator/card-kinds";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// The MH2 sketch walker (`mh2sketchpw`, TODO 4.67 follow-up; the #866
// round-2 check) is a one-set showcase on the TALL walker: a pick, never
// another walker's stand-in and never a random frame.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const WALKER_FRAMES = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];

describe("the MH2 sketch walker is never a stand-in", () => {
  it("a walker whose own frames aren't verified in its colour never falls back onto the sketch walker", () => {
    // Every frame verified but the walker frames in white — the sketch
    // walker ticked there.
    const verified = new Set([...EVERY].filter((key) => !WALKER_FRAMES.some((t) => key === frameComboKey(t as never, "w"))));
    expect(verified.has(frameComboKey("mh2sketchpw", "w"))).toBe(true);
    for (const prefer of ["frame", "colour"] as const) {
      const got = resolvePublishedFrame({ kind: "planeswalker", candidates: ["m15pw"], colorKey: "w", verifiedKeys: verified, prefer });
      expect("template" in got ? got.template : null, prefer).not.toBe("mh2sketchpw");
    }
  });
});

describe("the MH2 sketch walker is never the kind's first frame", () => {
  it("the sketch walker alone verified: no first frame, and the Planeswalker chip stays dark", () => {
    const only = new Set(KEYS.map((k) => frameComboKey("mh2sketchpw", k)));
    expect(firstAvailableFrame("planeswalker", only)).toBeNull();
    expect(kindHasAvailableFrame("planeswalker", only)).toBe(false);
  });

  it("…and beside a verified walker frame, that frame is the first", () => {
    const both = new Set([...KEYS.map((k) => frameComboKey("mh2sketchpw", k)), frameComboKey("m15borderlesspw", "w")]);
    expect(firstAvailableFrame("planeswalker", both)?.template).toBe("m15borderlesspw");
    expect(kindHasAvailableFrame("planeswalker", both)).toBe(true);
  });
});

describe("the MH2 sketch walker is never a random frame", () => {
  it("is a frame that is a pick only (PICK_ONLY_FRAMES)", () => {
    // (…beside the 1997 frame's reprint look, TODO 4.10e:
    // tests/unit/cards/retro-reprint-profile.test.ts.)
    // (…and the futureshifted textless body, TODO 4.15c:
    // tests/unit/frames/future-followups.test.ts.)
    expect([...PICK_ONLY_FRAMES]).toEqual(["mh2sketchpw", "retroreprint", "retrolandreprint", "futuretextless", "futurereprint", "futurelandreprint"]);
  });

  it("a random planeswalker never lands on it — every draw, every colour, three rows or four", () => {
    const colours: ColorIdentity[][] = [["white"], ["blue"], ["black"], ["red"], ["green"], ["white", "blue", "black"], ["black", "green"]];
    const rows = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? "A static ability." : `+${i}: Draw a card.`)).join("\n");
    for (const colorIdentity of colours) {
      for (const n of [3, 4]) {
        for (let i = 0; i < 40; i += 1) {
          const got = resolveGeneratedFrame({
            cardType: "planeswalker",
            requested: "random",
            colorIdentity,
            verifiedKeys: EVERY,
            face: { rulesText: rows(n) } as never,
            random: () => i / 40,
          });
          expect(got, `${colorIdentity.join("+")} ${n} rows ${i}`).not.toBe("mh2sketchpw");
        }
      }
    }
  });

  it("…but is still the frame of a card that asks for it by name", () => {
    const got = resolveGeneratedFrame({
      cardType: "planeswalker",
      requested: "mh2sketchpw",
      colorIdentity: ["white", "blue", "black"],
      verifiedKeys: EVERY,
      face: { rulesText: "A static ability.\n+1: Draw a card.\n-3: Exile target creature.\n-6: You win." } as never,
      random: () => 0,
    });
    expect(got).toBe("mh2sketchpw");
  });
});

describe("the MH2 sketch walker's art slot", () => {
  it("is m15pw's — from the window's top, never under the title bar — and the art-window check is told where the window is", () => {
    const pw = getFrameProfile("m15pw");
    const sketch = getFrameProfile("mh2sketchpw");
    expect(sketch.artSlot).toEqual(pw.artSlot);
    // The seed sits in the window (212–1021 px), above the tall type bar.
    const seedY = (sketch.artWindowSeed!.topPct / 100) * 2100;
    expect(seedY).toBeGreaterThan(212);
    expect(seedY).toBeLessThan(1021);
    // No other profile names a seed but the Case (TODO 4.5e PR 3: its
    // see-through `c` is one picture centred on the opaque divider, so the
    // check is told the window is the column —
    // tests/unit/frames/class-nyx-and-see-through.test.ts) and the bordered
    // tall walker (TODO 4.7's tall walker: the same seed, the same reason)
    // and the dungeon (TODO 4.86: the slot's centre is on a grid line of the
    // floor's window, so the check is told a cell's middle) and the ghostfire
    // walker (TODO 4.5b b3: the window's middle, clear of the tall body's
    // type bar — both heights).
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).artWindowSeed).sort()).toEqual(["case", "dungeon", "m15pwtall", "mh2sketchpw", "tarkirghostfirepw", "tarkirghostfirepwtall"]);
    expect(getFrameProfile("m15pwtall").artWindowSeed).toEqual(sketch.artWindowSeed);
  });
});
