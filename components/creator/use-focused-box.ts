"use client";

import { useCallback, useRef } from "react";
import type { PipTextEditorHandle } from "@/components/creator/pip-text-editor";

// ---------------------------------------------------------------------------
// ONE toolbar over several rules boxes (the station's top band and tiers, a
// leveler's intro and levels, a Class's levels, a Case's three boxes): its
// symbols, its words and its Italic act on the box the maker was LAST in —
// the saga and walker editors' rule — and on the first box until one has
// had the focus. Without it every press went to the first box: Italic over
// words in a level box wrapped nothing there and dropped `**` at the end of
// the intro (the #910 check).
//
//   const boxes = useFocusedBox(onInsertSymbol);
//   <RulesSymbolToolbar onInsert={boxes.insert} … />
//   <PipTextEditor {...boxes.box("intro", (h) => (rulesTextRef.current = h))} … />
//   <PipTextEditor {...boxes.box(`level-${i}`)} … />
//
// A box that unmounts (a removed tier) is forgotten, so the next press goes
// to the first box again rather than to a box that is gone.
// ---------------------------------------------------------------------------

export function useFocusedBox(fallback: (token: string) => void) {
  const handles = useRef(new Map<string, PipTextEditorHandle>());
  const focused = useRef<string | null>(null);

  const box = useCallback(
    (key: string, onHandle?: (handle: PipTextEditorHandle | null) => void) => ({
      ref: (handle: PipTextEditorHandle | null) => {
        // (A new callback each render: React hands it null, then the handle
        // again — so the focused key is kept, and only a box that stays
        // gone falls back.)
        if (handle) handles.current.set(key, handle);
        else handles.current.delete(key);
        onHandle?.(handle);
      },
      onFocus: () => {
        focused.current = key;
      },
    }),
    [],
  );

  const insert = useCallback(
    (token: string) => {
      const handle = focused.current ? handles.current.get(focused.current) : undefined;
      if (handle) handle.insertToken(token);
      else fallback(token);
    },
    [fallback],
  );

  return { box, insert };
}
