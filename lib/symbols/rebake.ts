import "server-only";

import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { bakeAndPersistCardRender } from "@/lib/cards/bake-render";
import { coalesceSweep } from "@/lib/cards/sweep-coalesce";
import { customSymbolCodesIn } from "@/lib/symbols/symbol-token";
import { expireProfileEmbeds } from "@/lib/cache/card-page-embeds";
import { expireRebakedCardPages } from "@/lib/cards/revalidate";

// ---------------------------------------------------------------------------
// The stored bakes a symbol's change leaves behind (layout v76): a card's
// stored PNG draws the picture its owner's symbol had when it was baked — the
// placeholder disc before the symbol existed, the old picture before a new
// one. After a symbol is MADE or its picture REPLACED, the owner's cards
// that name its code are re-baked after the response (next/server `after`),
// the way a custom pip's change re-bakes (lib/pips/remove-pip.ts
// finishPipChange). Renaming it, changing its meaning, removing it (it keeps
// drawing on the cards that name it) and restoring it draw nothing new.
//
// Capped and best-effort, newest first: detail pages and downloads render
// live; a long tail catches up on its next save. ONE sweep at a time per
// owner and code (lib/cards/sweep-coalesce.ts): a second change while one
// runs makes it go once more when it is done — it never starts another
// over the same cards.
// ---------------------------------------------------------------------------

const REBAKE_SWEEP_CAP = 40;
const SCANNED = 400;

/** True when a card row's drawn text names `{*code}` (any case): its cost,
 *  rules text, rows and back face, and its name and nickname (a `~` in the
 *  rules draws them as text — lib/cards/self-name.ts) — layout v76's scope
 *  (customSymbolsChanged) — and the delete guard's in-use check, which
 *  reads the name and nickname too since 0195. */
export function cardNamesSymbol(
  row: {
    cost?: string | null;
    rules_text?: string | null;
    face_content?: unknown;
    back_face?: unknown;
    title?: string | null;
    nickname?: string | null;
  },
  code: string,
): boolean {
  const upper = code.toUpperCase();
  const texts = [
    row.title,
    row.nickname,
    row.cost,
    row.rules_text,
    JSON.stringify(row.face_content ?? null),
    JSON.stringify(row.back_face ?? null),
  ];
  return texts.some((text) => customSymbolCodesIn(text).includes(upper));
}

/**
 * The owner's cards' static pages read their symbols (the card as text, a
 * card not yet baked) and live a day for a signed-out visitor
 * (lib/cache/card-page-embeds.ts): expired AFTER the response — the symbols
 * manager follows each action's answer and must not be refreshed under it.
 */
export function refreshSymbolOwnerPagesLater(ownerId: string): void {
  after(() => expireProfileEmbeds([ownerId]));
}

/** Schedule the re-bake of the owner's cards that name `code`. The owner's
 *  session reads their own cards (every visibility: RLS). The owner's card
 *  pages are expired once it is over, with the new bakes or without. */
export function rebakeCardsNamingSymbol(ownerId: string, code: string): void {
  after(async () => {
    const rebaked: string[] = [];
    try {
      const supabase = await createClient();
      await coalesceSweep(`symbol:${ownerId}:${code.toUpperCase()}`, async () => {
        const { data, error } = await supabase
          .from("cards")
          .select("id, title, nickname, cost, rules_text, face_content, back_face")
          .eq("owner_id", ownerId)
          .order("updated_at", { ascending: false })
          .limit(SCANNED);
        if (error || !data) return;
        const affected = data.filter((row) => cardNamesSymbol(row, code)).slice(0, REBAKE_SWEEP_CAP);
        for (const row of affected) {
          await bakeAndPersistCardRender(row.id, ownerId);
          rebaked.push(row.id);
        }
      });
    } catch (error) {
      console.error("[custom-symbols] rebake sweep failed", error);
    }
    expireProfileEmbeds([ownerId]);
    // …and the re-baked cards' tiles on OTHER people's card pages — the
    // pages that only list them too (`listings`): a symbol replaced or
    // removed, by its owner or by moderation, must not stay on a tile.
    expireRebakedCardPages(rebaked, { listings: true });
  });
}
