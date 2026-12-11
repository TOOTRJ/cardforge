// @vitest-environment happy-dom
import { useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MARKUP_TOGGLE, PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";

// ---------------------------------------------------------------------------
// Italic text in the rules editor (components/creator/pip-text-editor.tsx):
// Ctrl / ⌘ I in the box, the toolbar's Italic routed in as MARKUP_TOGGLE,
// the Edit menu's formatItalic — all ONE toggle (lib/cards/text-markup.ts
// toggleMarkup): the selected words wrapped or unwrapped, one step of the
// editor's own history, the words still selected, the focus in the box; the
// browser's own <i> never.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<PipTextEditorHandle | null>(null);
  return (
    <>
      <PipTextEditor ref={ref} aria-label="Rules text" value={value} onChange={setValue} />
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ref.current?.insertToken(MARKUP_TOGGLE)}>
        Italic
      </button>
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

const valueOf = () => JSON.parse(screen.getByTestId("value").textContent ?? '""') as string;

function setup(initial: string) {
  render(<Harness initial={initial} />);
  const box = screen.getByRole("textbox", { name: "Rules text" });
  box.focus();
  return box;
}

/** Select [start, end) of the box's first text node. */
function selectText(box: HTMLElement, start: number, end: number) {
  const text = box.firstChild!;
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe("Ctrl / ⌘ I in the rules editor", () => {
  it("wraps the selected words, keeps them selected and the focus in the box", async () => {
    const box = setup("Flying and haste");
    selectText(box, 11, 16);
    await act(async () => {
      fireEvent.keyDown(box, { key: "i", ctrlKey: true });
    });
    expect(valueOf()).toBe("Flying and *haste*");
    expect(document.activeElement).toBe(box);
    expect(window.getSelection()!.toString()).toBe("haste");
  });

  it("⌘ I again on the same words takes the stars off", async () => {
    const box = setup("Flying and *haste*");
    selectText(box, 12, 17);
    await act(async () => {
      fireEvent.keyDown(box, { key: "i", metaKey: true });
    });
    expect(valueOf()).toBe("Flying and haste");
  });

  it("is one step of the editor's own history (Ctrl+Z undoes it)", async () => {
    const box = setup("Flying and haste");
    selectText(box, 0, 6);
    await act(async () => {
      fireEvent.keyDown(box, { key: "i", ctrlKey: true });
    });
    expect(valueOf()).toBe("*Flying* and haste");
    await act(async () => {
      fireEvent.keyDown(box, { key: "z", ctrlKey: true });
    });
    expect(valueOf()).toBe("Flying and haste");
  });

  it("the Edit menu's formatItalic is the same toggle (never the browser's <i>)", async () => {
    const box = setup("Flying and haste");
    selectText(box, 0, 6);
    const event = new InputEvent("beforeinput", { inputType: "formatItalic", bubbles: true, cancelable: true });
    await act(async () => {
      box.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(valueOf()).toBe("*Flying* and haste");
    expect(box.querySelector("i:not([aria-hidden])")).toBeNull();
  });

  it("the editor says its shortcut", () => {
    const box = setup("x");
    expect(box.getAttribute("aria-keyshortcuts")).toBe("Control+I Meta+I");
  });
});

describe("the toolbar's Italic (insertToken(MARKUP_TOGGLE))", () => {
  it("acts on the box's selection, keeping it", async () => {
    const box = setup("Draw a card.");
    selectText(box, 5, 11);
    await act(async () => {
      const button = screen.getByRole("button", { name: "Italic" });
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    });
    expect(valueOf()).toBe("Draw *a card*.");
    expect(document.activeElement).toBe(box);
  });

  it("with nothing selected, inserts ** with the caret between", async () => {
    const box = setup("Draw");
    selectText(box, 4, 4);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Italic" }));
    });
    expect(valueOf()).toBe("Draw**");
    const selection = window.getSelection()!;
    expect(selection.isCollapsed).toBe(true);
  });
});
