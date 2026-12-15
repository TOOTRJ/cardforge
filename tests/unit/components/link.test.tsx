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
    ["the pointer enters it", (el: HTMLElement) => fireEvent.mouseEnter(el)],
    ["the keyboard focuses it", (el: HTMLElement) => fireEvent.focus(el)],
    ["a finger touches it", (el: HTMLElement) => fireEvent.touchStart(el)],
  ])("fetches once %s", (_name, act) => {
    render(<Link href="/about">About</Link>);
    act(screen.getByRole("link"));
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
    fireEvent.mouseEnter(screen.getByRole("link", { name: "About" }));
    expect(handed.prefetch).toEqual(["auto"]);
  });

  it.each([["auto" as const], [true], [false]])("keeps a link's own prefetch={%s}", (value) => {
    render(
      <Link href="/create" prefetch={value}>
        Create
      </Link>,
    );
    expect(last()).toBe(value);
    fireEvent.mouseEnter(screen.getByRole("link"));
    expect(last()).toBe(value);
  });

  it("still calls the caller's own handlers and passes the rest on", () => {
    const onMouseEnter = vi.fn();
    const onFocus = vi.fn();
    const onTouchStart = vi.fn();
    render(
      <Link
        href="/about"
        onMouseEnter={onMouseEnter}
        onFocus={onFocus}
        onTouchStart={onTouchStart}
        aria-current="page"
      >
        About
      </Link>,
    );
    const link = screen.getByRole("link");
    fireEvent.mouseEnter(link);
    fireEvent.focus(link);
    fireEvent.touchStart(link);
    expect(onMouseEnter).toHaveBeenCalledOnce();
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
    fireEvent.mouseEnter(link);
    expect(last()).toBe("auto");
  });
});
