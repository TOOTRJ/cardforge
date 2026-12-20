import { describe, expect, it } from "vitest";
import printings from "./fixtures/borderless-nickname-printings.json";
import { newCardFrameStyle } from "@/lib/cards/anatomy";
import { resolveNickname } from "@/lib/cards/nickname";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { previewFromImportPatch } from "@/lib/scryfall/preview-from-patch";
import { isForGoodSignature } from "@/lib/frames/frame-requests";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 6.3a — the borderless flavour-name printings (Scryfall's own JSON,
// trimmed, captured 2026-12-02). Their frame prints the borderless nickname
// plate now, so the `nickname` gap drops where the frame draws it
// (gapDrawnBy): the import still LANDS on the bordered frame (1.18, which
// prints 6.3's plate), the match names the borderless frame — exact once
// verified — and a new card on it starts with the plate's switch on. The
// walkers and the double-faced fronts print it since 6.3c (below; the
// printings captured 2026-12-19); the one-off title designs are 4.37's
// `borderless/one-off`, never the plate.
// ---------------------------------------------------------------------------

type Key = keyof typeof printings;
const card = (key: Key) => scryfallCardSchema.parse(printings[key]);

describe("a borderless flavour-name printing on the borderless frames", () => {
  it.each([
    ["sld-675", "Lightning Bolt", "Hadoken", "m15", "m15borderless"],
    ["sld-1557", "Najeela, the Blade-Blossom", "Eivor, Raven Clan Champion", "m15", "m15borderless"],
    ["sld-2833", "Muxus, Goblin Grandee", "Jareth, Goblin King", "m15", "m15borderless"],
    ["sld-1741", "The Ozolith", "Adamantium Bonding Tank", "m15artifact", "m15borderlessartifact"],
    ["ltc-348", "The Great Henge", "The Party Tree", "m15artifact", "m15borderlessartifact"],
    ["sld-792", "Command Tower", "Croft Manor", "m15land", "m15borderlessland"],
  ] as const)("%s: lands on the bordered frame, exact on the borderless one, the plate drawn there", (key, title, nickname, landing, own) => {
    const patch = mapScryfallToFormPatch(card(key));
    expect(patch.title).toBe(title);
    expect(patch.nickname).toBe(nickname);
    expect(patch.frame_template).toBe(landing);
    expect(patch.frame_match).toMatchObject({ status: "exact", template: own });
    expect(patch.frame_match?.gaps).toBeUndefined();
    // A new card saved on its own frame starts with the switch on…
    expect(newCardFrameStyle({ template: own } as FrameStyle, patch.card_type).nicknamePlate).toBe(true);
    // …so the frame prints it: the nickname in the pill, the name on the plate.
    const drawn = resolveNickname(getFrameProfile(own), patch.nickname, title, "g", { nicknamePlate: true });
    expect(drawn?.titleText).toBe(nickname);
    expect(drawn?.line.text).toBe(title);
    // The import dialog's and the frame-compare tool's preview on that frame.
    expect(previewFromImportPatch(patch, title, own).frameStyle?.nicknamePlate).toBe(true);
    // …and on the bordered landing, 6.3's plate needs no switch.
    expect(previewFromImportPatch(patch, title, landing).frameStyle).not.toHaveProperty("nicknamePlate");
  });

  it("a reversible Secret Lair card reads its front face's flavour name (the gap drawn: exact)", () => {
    const match = frameMatchFromScryfall(card("sld-1079"));
    expect(match.status).toBe("exact");
    expect(match.gaps).toBeUndefined();
    expect(mapScryfallToFormPatch(card("sld-1079")).nickname).toBe("Megatron");
  });
});

describe("the borderless walkers and double-faced fronts (TODO 6.3c)", () => {
  it.each([
    ["sld-807", "Chandra, Flamecaller", "MEIKO, Explosive Entertainer", "m15pw", "m15borderlesspw"],
    ["sld-1598", "Freyalise, Llanowar's Fury", "Miku, Voice of Power", "m15pw", "m15borderlesspwtall"],
  ] as const)("%s: a walker — lands on m15pw, exact on its borderless frame, the plate drawn there", (key, title, nickname, landing, own) => {
    const patch = mapScryfallToFormPatch(card(key));
    expect(patch.title).toBe(title);
    expect(patch.nickname).toBe(nickname);
    expect(patch.frame_template).toBe(landing);
    expect(patch.frame_match).toMatchObject({ status: "exact", template: own, signature: "borderless/planeswalker" });
    expect(patch.frame_match?.gaps).toBeUndefined();
    expect(newCardFrameStyle({ template: own } as FrameStyle, patch.card_type).nicknamePlate).toBe(true);
    const drawn = resolveNickname(getFrameProfile(own), patch.nickname, title, "r", { nicknamePlate: true });
    expect(drawn?.titleText).toBe(nickname);
    expect(drawn?.line.text).toBe(title);
    expect(previewFromImportPatch(patch, title, own).frameStyle?.nicknamePlate).toBe(true);
  });

  it.each([
    ["lmar-3", "Huntmaster of the Fells", "Colonel John Jameson"],
    ["sld-1612", "Tovolar, Dire Overlord", "NOT A WOLF"],
  ] as const)("%s: a transform front — lands on its borderless body, exact, the plate drawn on the front", (key, title, nickname) => {
    const patch = mapScryfallToFormPatch(card(key));
    expect(patch.title).toBe(title);
    expect(patch.nickname).toBe(nickname);
    expect(patch.frame_template).toBe("m15borderlessdfcfront");
    expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15borderlessdfcfront", signature: "borderless/dfc" });
    expect(patch.frame_match?.gaps).toBeUndefined();
    expect(newCardFrameStyle({ template: "m15borderlessdfcfront" } as FrameStyle, patch.card_type).nicknamePlate).toBe(true);
    expect(previewFromImportPatch(patch, title, "m15borderlessdfcfront").frameStyle?.nicknamePlate).toBe(true);
    // The back body prints none — a back face's own nickname is 6.3b's.
    expect(getFrameProfile("m15borderlessdfcback").nickname).toBeUndefined();
  });

  it("a walker whose only gap was the nickname keeps its other gaps (SLD #1600's split pill, VOW #337's inverted frame)", () => {
    const scions = frameMatchFromScryfall(card("sld-1600"));
    expect(scions.status).toBe("nearest");
    expect(scions.gaps).toEqual(["two-colour"]);
    const dracula = frameMatchFromScryfall(card("vow-337"));
    expect(dracula.status).toBe("nearest");
    expect(dracula.gaps).toEqual(["inverted", "dark-bars"]);
  });

  it.each(["sld-1502", "vow-338"] as const)("%s: a face with no borderless body yet lands on the bordered bodies, the nickname gap kept beside it", (key) => {
    const match = frameMatchFromScryfall(card(key));
    expect(match.status).toBe("nearest");
    expect(match.template).toBe("m15dfcfront");
    expect(match.gaps).toEqual(["borderless-dfc-face", "nickname"]);
    expect(match.blockedBy).toBe("5.7");
  });

  it("a double-faced walker is 5.13's (SLD #2169): no plate on a body that doesn't exist", () => {
    const match = frameMatchFromScryfall(card("sld-2169"));
    expect(match.signature).toBe("dfc/walker");
    expect(match.status).toBe("nearest");
  });
});

describe("the one-off title designs (TODO 6.3a census)", () => {
  it.each(["sld-2368", "sld-2802"] as const)("%s: 4.37's one-off rule, for good — never exact on the borderless frame", (key) => {
    const match = frameMatchFromScryfall(card(key));
    expect(match.signature).toBe("borderless/one-off");
    expect(match.status).toBe("nearest");
    // Off the public list, with the families PipGlyph won't build.
    expect(isForGoodSignature("borderless/one-off")).toBe(true);
  });
});
