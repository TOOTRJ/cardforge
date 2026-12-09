// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// The avatar / banner field (components/profile/profile-media-field.tsx). A
// 4.5–8 MB picture used to fail SILENTLY: its FormData body was refused by
// Vercel before the action ran, the action threw, and `run` had no catch.
// Now the file goes start → PUT → finish (lib/profile/media-upload-client.ts,
// which never throws), an oversized one is refused in the browser with the
// server's words, and a throw from the built-in pick is said too.
// ---------------------------------------------------------------------------

const MIB = 1024 * 1024;

const m = vi.hoisted(() => ({ start: vi.fn(), finish: vi.fn(), choose: vi.fn() }));

vi.mock("@/lib/profile/upload-server", () => ({
  startProfileMediaUploadAction: m.start,
  finishProfileMediaUploadAction: m.finish,
  chooseDefaultProfileMediaAction: m.choose,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: { from: () => ({ uploadToSignedUrl: async () => ({ data: {}, error: null }) }) },
  }),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { ProfileMediaField } from "@/components/profile/profile-media-field";

const USER = "11111111-1111-4111-8111-111111111111";
const NAME = "22222222-2222-4222-8222-222222222222.profile.upload";

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
});
afterEach(cleanup);

const fileInput = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[type="file"]')!;
const pick = (input: HTMLElement, size: number, type = "image/png") =>
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(size)], "me.png", { type })] } });

describe("ProfileMediaField uploads", () => {
  it("a picture over 8 MB is refused in the browser, in the server's words — no action is called", async () => {
    const { container } = render(<ProfileMediaField kind="avatar" currentUrl={null} label="Avatar" />);
    await act(async () => {
      pick(fileInput(container), 8 * MIB + 1);
    });
    expect((await screen.findByRole("alert")).textContent).toBe("Image must be 8 MB or smaller.");
    expect(m.start).not.toHaveBeenCalled();
  });

  it("a 6 MB picture (past a Function's 4.5 MB body) goes start → PUT → finish and is shown", async () => {
    m.start.mockResolvedValue({ ok: true, name: NAME, path: `${USER}/${NAME}`, token: "t" });
    m.finish.mockResolvedValue({ ok: true, publicUrl: `https://storage.test/profile-media/${USER}/avatar-new.png` });
    const { container } = render(<ProfileMediaField kind="avatar" currentUrl={null} label="Avatar" />);
    await act(async () => {
      pick(fileInput(container), 6 * MIB);
    });
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Your avatar" }).getAttribute("src")).toBe(
        `https://storage.test/profile-media/${USER}/avatar-new.png`,
      ),
    );
    expect(m.start).toHaveBeenCalledWith({ kind: "avatar", size: 6 * MIB, type: "image/png" });
    expect(m.finish).toHaveBeenCalledWith("avatar", NAME);
  });

  it("a dropped connection is a message, never silence", async () => {
    m.start.mockRejectedValue(new Error("network"));
    const { container } = render(<ProfileMediaField kind="banner" currentUrl={null} label="Banner" />);
    await act(async () => {
      pick(fileInput(container), 1000);
    });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The upload didn't go through — check your connection and try again.",
    );
  });

  it("a built-in pick whose action throws is said too", async () => {
    m.choose.mockRejectedValue(new Error("network"));
    render(<ProfileMediaField kind="avatar" currentUrl={null} label="Avatar" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Shuffle/ }));
    });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "That didn't go through — check your connection and try again.",
    );
  });
});
