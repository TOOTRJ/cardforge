// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

// What next/link is handed is the whole behaviour: `false` = it fetches
// nothing, "auto" = it fetches the page now (the link is in view).
const handed = vi.hoisted(() => ({ prefetch: [] as unknown[] }));
vi.mock("next/link", () => ({
  default: ({
    prefetch,
    href,
    children,
    ...rest
  }: {
    prefetch?: unknown;
    href: string;
    children: ReactNode;
  }) => {
    handed.prefetch.push(prefetch);
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";

const last = () => handed.prefetch.at(-1);

let mouseAt = 100;
/** A hand moving the mouse onto `el`: two places, the second on it. */
const moveOnto = (el: HTMLElement) => {
  mouseAt += 10;
  fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: mouseAt - 3, clientY: mouseAt });
  fireEvent.pointerEnter(el, { pointerType: "mouse", clientX: mouseAt, clientY: mouseAt });
  fireEvent.pointerMove(el, { pointerType: "mouse", clientX: mouseAt, clientY: mouseAt });
};

beforeEach(() => {
  handed.prefetch = [];
});
afterEach(() => cleanup());

describe("Link prefetches on intent", () => {
  it("asks for nothing just by being on the page", () => {
    render(<Link href="/about">About</Link>);
    expect(handed.prefetch).toEqual([false]);
  });

  it.each([
    ["the mouse moves onto it", moveOnto],
    ["the keyboard focuses it", (el: HTMLElement) => fireEvent.focus(el)],
    ["a finger touches it", (el: HTMLElement) => fireEvent.touchStart(el)],
  ])("fetches once %s", (_name, act) => {
    render(<Link href="/about">About</Link>);
    act(screen.getByRole("link"));
    expect(last()).toBe("auto");
  });

  // A wheel scroll slides links under a mouse nobody touched: every browser
  // enters them, and WebKit sends a pointermove at the unchanged place too.
  it("nothing when it scrolls under a resting mouse", () => {
    render(
      <>
        <p>beside</p>
        <Link href="/about">About</Link>
      </>,
    );
    moveOnto(screen.getByText("beside"));
    const link = screen.getByRole("link");
    const still = { pointerType: "mouse", clientX: mouseAt, clientY: mouseAt };
    fireEvent.pointerEnter(link, still);
    fireEvent.mouseEnter(link);
    fireEvent.pointerMove(link, still);
    expect(handed.prefetch).toEqual([false]);
    moveOnto(link);
    expect(last()).toBe("auto");
  });

  it("only the link meant, never its neighbours", () => {
    render(
      <>
        <Link href="/about">About</Link>
        <Link href="/terms">Terms</Link>
      </>,
    );
    handed.prefetch = [];
    moveOnto(screen.getByRole("link", { name: "About" }));
    expect(handed.prefetch).toEqual(["auto"]);
  });

  it.each([["auto" as const], [true], [false]])("keeps a link's own prefetch={%s}", (value) => {
    render(
      <Link href="/create" prefetch={value}>
        Create
      </Link>,
    );
    expect(last()).toBe(value);
    moveOnto(screen.getByRole("link"));
    expect(last()).toBe(value);
  });

  describe('a card tile (prefetch="tile")', () => {
    // A phone whose browser says it can hover is told by its coarse pointer.
    const device = (touch: boolean) =>
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: touch && query.includes("(hover: none)") && query.includes("(pointer: coarse)"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
    afterEach(() => vi.unstubAllGlobals());
    const tile = () =>
      render(
        <Link href="/card/a/b" prefetch="tile">
          Card
        </Link>,
      );

    it("loads when it comes into view on a touch device", () => {
      device(true);
      tile();
      expect(last()).toBe("auto");
    });

    it("waits for intent where there is a mouse", () => {
      device(false);
      tile();
      expect(handed.prefetch).toEqual([false]);
      moveOnto(screen.getByRole("link"));
      expect(last()).toBe("auto");
    });

    it("an ordinary link waits for intent on a phone too", () => {
      device(true);
      render(<Link href="/about">About</Link>);
      expect(handed.prefetch).toEqual([false]);
    });
  });

  it("still calls the caller's own handlers and passes the rest on", () => {
    const onPointerMove = vi.fn();
    const onFocus = vi.fn();
    const onTouchStart = vi.fn();
    render(
      <Link
        href="/about"
        onPointerMove={onPointerMove}
        onFocus={onFocus}
        onTouchStart={onTouchStart}
        aria-current="page"
      >
        About
      </Link>,
    );
    const link = screen.getByRole("link");
    moveOnto(link);
    fireEvent.focus(link);
    fireEvent.touchStart(link);
    expect(onPointerMove).toHaveBeenCalledOnce();
    expect(onFocus).toHaveBeenCalledOnce();
    expect(onTouchStart).toHaveBeenCalledOnce();
    expect(link.getAttribute("aria-current")).toBe("page");
  });

  it("works as a button's child", () => {
    render(
      <Button asChild className="from-button">
        <Link href="/create">Create</Link>
      </Button>,
    );
    const link = screen.getByRole("link");
    expect(link.className).toContain("from-button");
    expect(last()).toBe(false);
    moveOnto(link);
    expect(last()).toBe("auto");
  });
});
