import { describe, expect, it } from "vitest";
import manifest from "@/lib/frames/frame-manifest.json";
import { getFrameProfile, underFrameArtRect } from "@/lib/cards/template-layout";
import { COLORS, OUT_H, OUT_W, SHIELD_BOX } from "@/scripts/lib/cc-frames.mjs";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Geometry that belongs to the Card Conjurer frames (swap 4.4) and must stay
// on exactly the templates that draw them. Owner review 2026-09-25: the CC
// title bar left the pips low (lifted via costDy) and our ability stripes
// washed out the shield CC paints (redrawn from the importer's cut-out).
// ---------------------------------------------------------------------------

const ccTemplates = new Set(Object.keys(manifest.files).map((key) => key.split("/")[0]));

describe("Card Conjurer frame profiles", () => {
  // The portrait layouts (TODO 4.21a, layout v38) set their pips on their
  // OWN prints: flip's on C18 #134's (the pips centred on the name's
  // capitals, −9.6 px from packFlip.js's box), aftermath's on AKH #210–214
  // / HOU #157's (the discs centred on row 159.4 where v38's bake sat on
  // 168: −8.6 px, layout v39). The landscape layouts (TODO 4.21b, layout
  // v43) need NO lift: their title rects are the bars' own faces, and the
  // prints centre the discs on them — the battle's on 128.5–129.3 px of a
  // pill face centred on 128.75 (nine MOM prints), the split's on 156.6 of
  // a bar face centred on 157.0 (MH2 #123 / #60, TSR #161 / #186). Since
  // layout v45 (TODO 4.21d) the battle's pill and name sit 2 px higher, on
  // the prints', and its cost keeps those rows: costDy gives the 2 px back.
  const OWN_PRINT_COST_DY: Record<string, number | undefined> = {
    flip: -0.0064,
    aftermath: -8.6 / 1500,
    battle: 2 / 2100,
    split: undefined,
    // The split frame's fuse dress (TODO 4.7's fuse): split's slots on the
    // same bars (FUSE_HALF_RECUT moves the halves as split's).
    fuse: undefined,
    // The Room (TODO 4.27, PipGlyph's derivation of the split masters): the
    // split's slots 32 px up with the name bar, no lift (print centres the
    // discs on 128–130 px, ours 125: the second face's lift is a follow-up).
    room: undefined,
    // …and its borderless dress (Room PR 2b): the Room's slots, its pills
    // on the Room's name-bar rows.
    m15borderlessroom: undefined,
    // The 1997 frame (TODO 4.10a): the title band is centred on the prints'
    // own disc row (137 px), so the cost needs no lift.
    retro: undefined,
    // …and its reprint look (TODO 4.10e): the 2024 reprints set their discs
    // on the same row (the name alone moved, `TextSlot.dy`, text only).
    retroreprint: undefined,
    // The ghostfire walker (TODO 4.5b b3): PipGlyph's masters in the bucket
    // from the ghostfire's MSE walker style — the ghostfire's own row (no
    // lift; the base, an MSE master in git, has none either), measured on
    // TDM #399 / #401.
    tarkirghostfirepw: undefined,
    tarkirghostfirepwtall: undefined,
  };

  it("sets the inline mana cost where CURRENT print does on every CC frame that shows one (layout v61)", () => {
    for (const template of ccTemplates) {
      const profile = getFrameProfile(template);
      // The futureshifted frame (TODO 4.15) prints its cost on sockets down
      // the art window's arc, never in the title bar (`costArc`).
      if (profile.hideCost || profile.costRect || profile.costArc) continue;
      // The Zendikar Rising hedron showcase (TODO 4.11, layout v63): its own
      // 2020 prints' row — 3 px above and 2 px further right than current
      // print's (centred 153.6 px, the last disc 1351.2 across), 70 px discs.
      if (template === "fullart") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 - 3 / 1500, 4 / 1500]);
        continue;
      }
      // The D&D Sourcebook showcase (TODO 4.11 wave 2): its own run's row —
      // the CC M15 row 3 px higher (the discs 109.5 px above the title rule,
      // median of the 127 AFR / CLB prints) and its end 10 px further right
      // (the last disc ending at 1391, on a page 3 px narrower than the
      // pack's), 70 px discs.
      if (template === "dndsourcebook") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 - 3 / 1500, 12 / 1500]);
        continue;
      }
      // The MKM dossier showcase (TODO 4.11 wave 2): its own run's row — the
      // CC M15 row 19 px lower (the discs centred on 176 px, the median of
      // the run's prints), its end 38 px further left with the name band's
      // (the folder's clip covers the band's end), 70 px discs.
      if (template === "dossier") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 + 19 / 1500, 2 / 1500]);
        continue;
      }
      // The Strixhaven Mystical Archive (TODO 4.11 wave 2): its own run's row
      // — the CC M15 row 6 px higher and 4 px further right, the 70 px disc
      // centred on the prints' outlined symbols (1352.5 / 151.5 px, the 63
      // prints' median).
      if (template === "mysticalarchive") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 - 6 / 1500, 2 / 1500 + 4 / 1500]);
        continue;
      }
      // The Enchanting Tales showcase (TODO 4.11 wave 2): the CC M15 row 3 px
      // further right (registered on all 63 WOT #1–63 prints), its lift
      // kept on the pack's title bar, 70 px discs.
      if (template === "enchantingtales") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500, 2 / 1500 + 3 / 1500]);
        continue;
      }
      // The Dominaria United stained glass (TODO 4.11 wave 2): its own run's
      // row — the CC M15 row 1 px higher against the bar and its end 9.5 px
      // further right (the last disc's ink ending at 1392–1393 on print), 70
      // px discs.
      if (template === "stainedglass") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 - 1 / 1500, 11.5 / 1500]);
        continue;
      }
      // The Doctor Who TARDIS showcase (TODO 4.11 wave 2): the CC M15 row 4 px
      // lower (the discs centred on 160.5 px on the run's 30 base prints),
      // its end and pitch print's, 70 px discs.
      if (template === "tardis") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([70 / 1500, -6.6 / 1500 + 4 / 1500, 2 / 1500]);
        continue;
      }
      // The Modern Horizons 2 sketch aftermath (TODO 4.67 follow-up): the
      // aftermath's own lift and 8 px more, its end 8 px further right — MH2
      // #376 Road // Ruin's row (the discs' ink 121–194 against our 132–198,
      // the last disc ending at 1381 against 1373), the sketch's title bar.
      if (template === "mh2sketchaftermath") {
        expect([profile.costSizePct, profile.costDy, profile.costDx]).toEqual([getFrameProfile("aftermath").costSizePct, -8.6 / 1500 - 8 / 1500, 8 / 1500]);
        continue;
      }
      if (template in OWN_PRINT_COST_DY) {
        expect(profile.costDy, template).toBe(OWN_PRINT_COST_DY[template]);
        expect(profile.costDx, template).toBeUndefined();
        continue;
      }
      if (template === "lotr") {
        // The LOTR ring (TODO 4.11): the CC M15 row centred on its pack's
        // title bar (outlines 113.5 / 231.5 px, as drawn), as its prints
        // centre theirs — 2 px above the band's centre, 172.2 px.
        expect([profile.costDy, profile.costDx, Math.round((profile.costSizePct ?? 0) * 1500)]).toEqual([-2 / 1500, 2 / 1500, 70]);
        const band = profile.title.rect;
        expect(((band.topPct + band.heightPct / 2) / 100) * 2100 + (profile.costDy ?? 0) * 1500).toBeCloseTo(172.2, 6);
        continue;
      }
      if (template === "tarkirdragon") {
        // The MUL Tarkir dragon wings (TODO 4.11): the CC M15 row on its
        // pack's title bar, where MUL #1 / #60 set theirs — the band 7 px up
        // with the name, the discs centred on 155.1 px (print's 148.75 under
        // a bar 6.55 px higher than the pack's), the bake's whole px 155.
        expect([profile.costDy, profile.costDx, Math.round((profile.costSizePct ?? 0) * 1500)]).toEqual([-1.7 / 1500, 2 / 1500, 70]);
        const band = profile.title.rect;
        expect(((band.topPct + band.heightPct / 2) / 100) * 2100 + (profile.costDy ?? 0) * 1500).toBeCloseTo(155.1, 6);
        continue;
      }
      if (template === "nyx") {
        // The Theros constellation (a Card Conjurer template since TODO
        // 4.17f): its own row on its prints (layout v66, NYX_COST) — 70 px
        // discs 12 px up and 6 px right on M15's band; the pack's title bar
        // is MSE's within 1.2 px, so the row stays.
        expect([profile.costDy, profile.costDx, Math.round((profile.costSizePct ?? 0) * 1500)]).toEqual([-12 / 1500, 6 / 1500, 70]);
        continue;
      }
      if (template === "sncartdeco") {
        // The New Capenna Art Deco (TODO 4.11 wave 2): the CC M15 row 8 px
        // lower and 1.5 px further right — the mean of its 90 printings, each
        // registered on our bake (the plain 60 set it 9.3 px lower, the 30
        // legends 5.2): the discs centred on 165.2 px, 70 px.
        expect([profile.costDy, profile.costDx, Math.round((profile.costSizePct ?? 0) * 1500)]).toEqual([-6.6 / 1500 + 8 / 1500, 2 / 1500 + 1.5 / 1500, 70]);
        const band = profile.title.rect;
        expect(((band.topPct + band.heightPct / 2) / 100) * 2100 + (profile.costDy ?? 0) * 1500).toBeCloseTo(165.2, 6);
        continue;
      }
      // v24–v60 lifted the discs 11.55 px (−0.0077 W) onto the 2014–2023
      // prints; June-2023+ prints set them 4.6 px lower (the 2023 pip move,
      // docs/FRAMES.md "The cost row as printed since 2023"): 7 px above the
      // band's centre in the bake (−6.6 px rounds to −7 there: the disc on
      // 122–192, centred on 157.0; the preview's exact −6.6 stays within
      // 0.4 px of it) — 70 px discs (TODO 3.34) and the row's end 2 px right.
      expect(profile.costDy, template).toBe(-6.6 / 1500);
      expect(Math.round((profile.costDy ?? 0) * 1500), template).toBe(-7);
      expect(profile.costDx, template).toBe(2 / 1500);
      expect(Math.round((profile.costSizePct ?? 0) * 1500), template).toBe(70);
      const band = profile.title.rect;
      expect(((band.topPct + band.heightPct / 2) / 100) * 2100 + (profile.costDy ?? 0) * 1500, template).toBeCloseTo(157.2, 6);
    }
    expect([...ccTemplates].filter((t) => getFrameProfile(t).costDy)).toEqual(
      expect.arrayContaining(["m15", "m15artifact", "m15snow", "m15devoid"]),
    );
  });

  it("lowers the planeswalker's cost and name into CC's taller title plate, the print's way", () => {
    // Owner review, round 3: "pips look a little high". CC's pw title plate
    // spans 77–192 px at HD (1500 × 2100). Printed M15 planeswalkers centre
    // their pips 47–49 % of the way down theirs and the name's capitals
    // 49–51 %, the pips ~2 px above the name. The cost box stays where the
    // compare tool tuned it (right end unchanged); costDy (a fraction of the
    // WIDTH) moves the pips 6 px down, 126 → 132 px. The name was level with
    // the old pips, so it moves too: title top 3.8 → 4.18 (8 px).
    // Layout v32 (TODO 4.20) moved the box RIGHT only, onto the print: the
    // four measured walkers end their pips at 1380–1383 px, M15's inline
    // pips at its band's right edge (92.2 %W); its rows are unchanged.
    const pw = getFrameProfile("m15pw");
    expect(pw.costRect).toEqual({ topPct: 3.8, leftPct: 52.2, widthPct: 40, heightPct: 4.4 });
    const m15Band = getFrameProfile("m15").title.rect;
    expect(pw.costRect!.leftPct + pw.costRect!.widthPct).toBeCloseTo(m15Band.leftPct + m15Band.widthPct, 9);
    expect(((pw.costRect!.leftPct + pw.costRect!.widthPct) / 100) * 1500).toBeGreaterThanOrEqual(1380);
    expect(((pw.costRect!.leftPct + pw.costRect!.widthPct) / 100) * 1500).toBeLessThanOrEqual(1384);
    // Layout v60 (the walker cost-row correction): the prints themselves
    // centre their pips at 127.3–127.7 px since 2023 — two whole px under
    // the box's centre (one at 750), 128 px.
    expect(pw.costDy).toBe(2 / 1500);
    const pipPx = ((pw.costRect!.topPct + pw.costRect!.heightPct / 2) / 100) * 2100 + pw.costDy! * 1500;
    expect(pipPx).toBeCloseTo(128, 6);
    expect(pw.costDy! * 1500).toBe(Math.round(pw.costDy! * 1500));
    expect(pw.costDy! * 750).toBe(Math.round(pw.costDy! * 750));

    // The name is centred in its rect in both renderers (flex centre); v60
    // moves its TEXT up 4 HD px (2 at 750) with the pips, the rect stays.
    expect(pw.title.rect).toEqual({ topPct: 4.18, leftPct: 8.5, widthPct: 80, heightPct: 4.4 });
    const nameShiftPx = ((pw.title.rect.topPct - 3.8) / 100) * 2100;
    expect(nameShiftPx).toBeCloseTo(8, 1);
    expect(pw.title.dy).toBe(-4 / 1500);
    const titleCentrePx = ((pw.title.rect.topPct + pw.title.rect.heightPct / 2) / 100) * 2100 + pw.title.dy! * 1500;
    // Name ~2 px below the pips, as printed.
    expect(titleCentrePx - pipPx).toBeCloseTo(2, 0);
    // The borderless pair spreads both.
    for (const t of ["m15borderlesspw", "m15borderlesspwtall"] as const) {
      expect(getFrameProfile(t).costDy, t).toBe(pw.costDy);
      expect(getFrameProfile(t).title, t).toEqual(pw.title);
      expect(getFrameProfile(t).costRect, t).toEqual(pw.costRect);
    }
  });

  it("leaves the MSE-framed templates' cost where it was", () => {
    // The Alpha pair carries its own nudge — the pip discs on the prints'
    // row (142.5 px, TODO 4.10c: a pixel under the band's middle), not the
    // CC title bar's lift.
    // The Theros constellation sets its own on its prints' row (TODO 4.11,
    // layout v66): 12 px up, whole at 750 and HD. The Tarkir draconic takes
    // the CC M15 row whole (TODO 4.11, layout v68: its MSE title bar is
    // print's, which sets the row where the regular TDM printings set
    // theirs). So do the Avatar elemental and Bloomburrow woodland
    // showcases (TODO 4.11, layout v69: print's rows sit within the CC M15
    // row's known offsets).
    const CC_ROW = getFrameProfile("m15").costDy!;
    // The Bloomburrow anime (layout v70) sets the 70 px disc on its prints'
    // row: 8 px under the CC M15 lift, its name band 25 px higher.
    const OWN_LIFT: Record<string, number> = { agclassic: 1 / 1500, alphaland: 1 / 1500, nyx: -12 / 1500, tarkirdraconic: CC_ROW, avatar: CC_ROW, bloomburrow: CC_ROW, bloomanime: CC_ROW + 8 / 1500 };
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (ccTemplates.has(template)) continue;
      expect(getFrameProfile(template).costDy, template).toBe(OWN_LIFT[template]);
    }
  });

  it("gives legacy and unknown templates the m15 frame's profile", () => {
    expect(getFrameProfile(undefined)).toBe(getFrameProfile("m15"));
    expect(getFrameProfile("regular")).toBe(getFrameProfile("m15"));
    expect(underFrameArtRect(getFrameProfile("regular"), "c")).not.toBeNull();
    expect(underFrameArtRect(getFrameProfile("m15"), "w")).toBeNull();
  });

  it("redraws the planeswalker shield from the importer's cut-out, exactly over the frame's own", () => {
    const loyalty = getFrameProfile("m15pw").loyalty!;
    expect(loyalty.plateAssetPathTemplate).toBe("/frames/m15pw/loyalty/{color}.png");
    const box = loyalty.plateRect!;
    // Within a tenth of a pixel on the 1500×2100 master.
    expect((box.leftPct / 100) * OUT_W).toBeCloseTo(SHIELD_BOX.x, 1);
    expect((box.topPct / 100) * OUT_H).toBeCloseTo(SHIELD_BOX.y, 0);
    expect((box.widthPct / 100) * OUT_W).toBeCloseTo(SHIELD_BOX.width, 1);
    expect((box.heightPct / 100) * OUT_H).toBeCloseTo(SHIELD_BOX.height, 0);
    for (const colour of COLORS) {
      expect(manifest.files, colour).toHaveProperty([`m15pw/loyalty/${colour}.png`]);
    }
  });
});
