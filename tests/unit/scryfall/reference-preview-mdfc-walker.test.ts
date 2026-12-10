import { describe, expect, it, vi } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";
import printingsData from "../cards/fixtures/reference-printings.json";

// ---------------------------------------------------------------------------
// TODO 5.13c on the admin compare page (buildFrameComparePayload, the REAL
// profiles): the modal walker bodies' references are walker-faced printings,
// whose walker face the import still drops (5.13e) — the page draws them all
// the same: STX #156 a Rowan on the walker FRONT body (its rows from its
// text, its strip in Will's blue), STX #153 b Lukka on the walker BACK body
// under Mila on the plain modal front (its strip in Mila's white), the
// reference printings captured in tests/unit/cards/fixtures/
// reference-printings.json.
// ---------------------------------------------------------------------------

const ROWAN_ID = "18c16872-3675-4a4d-962a-2e17ad6f3886";
const LUKKA_ID = "8e4e0f81-f92b-4a3a-bb29-adcc3de211b4";
const printings = printingsData as unknown as Record<string, ScryfallCard>;

vi.mock("@/lib/scryfall/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall/client")>();
  const { default: fixture } = await import("../cards/fixtures/reference-printings.json");
  return { ...actual, getCardById: async (id: string) => (fixture as unknown as Record<string, ScryfallCard>)[id] ?? null };
});

import { resolveFrameOverlays } from "@/lib/cards/anatomy";
import { resolveLoyaltyRows } from "@/lib/cards/face-content";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { validateReferenceForCombo } from "@/lib/cards/frame-reference-validation";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { buildFrameComparePayload } from "@/lib/scryfall/reference-preview";
import type { CardPreviewData } from "@/components/cards/card-preview";

function riderOf(data: CardPreviewData): string | null {
  const profile = getFrameProfile(data.frameStyle?.template as never);
  const rider = resolveFrameOverlays(profile, data.frameStyle, {
    colors: data.colorIdentity,
    cost: data.cost,
    cardType: data.cardType,
    supertype: data.supertype,
    rarity: data.rarity,
    dfc: data.dfc ? { role: data.dfc.role, icon: data.dfc.icon, stripKey: data.dfc.otherFace.stripKey } : null,
    colorKey: pickFrameColorKey(data.colorIdentity),
  }).find((o) => o.anatomy === "mdfcStrip");
  return rider ? rider.path : null;
}

describe("the compare page on the modal walker bodies (TODO 5.13c)", () => {
  it("STX #156 a on the walker front: Rowan's three rows, the strip naming Will in blue", async () => {
    const payload = await buildFrameComparePayload(ROWAN_ID, "m15pwmdfcfront");
    if (!payload) throw new Error("no payload");
    expect(payload.hasBackScan).toBe(true);
    const front = payload.preview;
    expect(front.frameStyle?.template).toBe("m15pwmdfcfront");
    expect(front.cardType).toBe("planeswalker");
    expect(front.colorIdentity).toEqual(["red"]);
    expect(resolveLoyaltyRows(front.faceContent ?? null, front.rulesText ?? "")).toHaveLength(3);
    expect(front.dfc?.otherFace).toMatchObject({ typeWord: "Will", stripKey: "u" });
    // (The plain modal front's pieces: the strip is its own, byte for byte.)
    expect(riderOf(front)).toBe("/frames/m15mdfcfront/strip/u.png");
  });

  it("STX #153 b on the walker back: Lukka in red under Mila on the plain modal front, the strip naming the Fox in white", async () => {
    const payload = await buildFrameComparePayload(LUKKA_ID, "m15pwmdfcback", "back");
    if (!payload) throw new Error("no payload");
    const back = payload.preview;
    expect(payload.face).toBe("back");
    expect(back.frameStyle?.template).toBe("m15pwmdfcback");
    expect(back.cardType).toBe("planeswalker");
    expect(back.colorIdentity).toEqual(["red"]);
    expect(resolveLoyaltyRows(null, back.rulesText ?? "")).toHaveLength(3);
    expect(back.dfc?.otherFace).toMatchObject({ typeWord: "Fox", stripKey: "w" });
    expect(riderOf(back)).toBe("/frames/m15mdfcback/strip/w.png");
  });

  it("the pin check: a walker body takes the walker face it dresses and no other", () => {
    const rowan = scryfallCardSchema.parse(printings[ROWAN_ID]);
    const lukka = scryfallCardSchema.parse(printings[LUKKA_ID]);
    expect(validateReferenceForCombo(rowan, "m15pwmdfcfront", "r").errors).toEqual([]);
    expect(validateReferenceForCombo(lukka, "m15pwmdfcback", "r").errors).toEqual([]);
    // Mila is a creature front: no reference for the walker FRONT.
    expect(validateReferenceForCombo(lukka, "m15pwmdfcfront", "w").errors.join(" ")).toMatch(/isn't a planeswalker/);
    // …and a walker back is still no reference for the SPELL back body.
    expect(validateReferenceForCombo(lukka, "m15mdfcback", "r").errors.join(" ")).toMatch(/double-faced planeswalker/);
    // The colour holds: Lukka's red back is no blue row.
    expect(validateReferenceForCombo(lukka, "m15pwmdfcback", "u").errors.join(" ")).toMatch(/back face is red/);
  });
});
