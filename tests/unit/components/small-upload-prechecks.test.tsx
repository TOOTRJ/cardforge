// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";

// ---------------------------------------------------------------------------
// The small uploads that still ride a server action as FormData — a custom
// pip (4 MB), a design watermark / land icon (2 MB), a New mana symbol's
// picture (4 MB). Their caps fit a Vercel Function's 4.5 MB request body,
// but a bigger file is refused by Vercel BEFORE the action runs, which the
// browser sees as a thrown action. So each client:
//
//   * checks the action's own rule first (ONE constant, shared with the
//     server: lib/pips/pip-upload-limits.ts, lib/cards/watermark-upload-
//     limits.ts, lib/symbols/picture-upload-limits.ts) and says the server's
//     words without calling it;
//   * catches a thrown action and says so — never an error boundary (a
//     transition hands a throw to one), and the pip's optimistic preview
//     goes back to the icon it replaced.
// ---------------------------------------------------------------------------

const MIB = 1024 * 1024;

const m = vi.hoisted(() => ({
  savePip: vi.fn(),
  deletePip: vi.fn(),
  uploadWatermark: vi.fn(),
  createSymbol: vi.fn(),
  replacePicture: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/pips/actions", () => ({ saveCustomPipAction: m.savePip, deleteCustomPipAction: m.deletePip }));
vi.mock("@/lib/cards/upload-watermark-server", () => ({ uploadWatermarkServerAction: m.uploadWatermark }));
vi.mock("@/lib/symbols/actions", () => ({
  createSymbolAction: m.createSymbol,
  createSymbolFromForgedPipAction: vi.fn(),
  removeSymbolAction: vi.fn(),
  replaceSymbolPictureAction: m.replacePicture,
  restoreSymbolAction: vi.fn(),
  updateSymbolAction: vi.fn(),
}));
vi.mock("@/components/tools/set-symbol-studio/studio-symbol-picker", () => ({ StudioWatermarkPicker: () => null }));
vi.mock("sonner", () => ({ toast: { error: m.toastError, success: m.toastSuccess, info: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a>,
}));

import { CustomPipsManager } from "@/components/creator/custom-pips-manager";
import { WatermarkPicker } from "@/components/creator/panels/watermark-picker";
import { LandIconPanel } from "@/components/creator/panels/land-icon-panel";
import { SymbolsManager } from "@/components/tools/custom-symbols/symbols-manager";
import type { CustomSymbol } from "@/lib/symbols/symbols";

const USER = "11111111-1111-4111-8111-111111111111";
const file = (size: number, type: string) => new File([new Uint8Array(size)], "picture", { type });
const pick = (input: HTMLElement, f: File) => fireEvent.change(input, { target: { files: [f] } });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("custom pips", () => {
  const input = () => screen.getByLabelText("Upload custom green mana pip", { selector: "input" });
  const icon = () => screen.queryByRole("img", { name: "Custom green pip" });

  it("refuses a file over 4 MB — and a type the action refuses — with the action's words, without calling it", () => {
    render(<CustomPipsManager overrides={{}} />);
    pick(input(), file(4 * MIB + 1, "image/png"));
    expect(m.toastError).toHaveBeenLastCalledWith("Image must be 4 MB or smaller.");
    pick(input(), file(1000, "image/gif"));
    expect(m.toastError).toHaveBeenLastCalledWith("Only PNG, JPEG, and WebP images are allowed.");
    expect(m.savePip).not.toHaveBeenCalled();
    // No optimistic preview for a file that was never sent.
    expect(icon()).toBeNull();
  });

  it("a thrown action is a message and the slot goes back to its icon — no error boundary", async () => {
    m.savePip.mockRejectedValue(new Error("Body exceeded the limit"));
    render(<CustomPipsManager overrides={{}} />);
    await act(async () => {
      pick(input(), file(1000, "image/png"));
    });
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("The pip didn't upload — check your connection and try again."));
    expect(m.savePip).toHaveBeenCalledTimes(1);
    expect(icon()).toBeNull();
    expect(screen.getAllByText("Standard").length).toBeGreaterThan(0);
  });

  it("a thrown reset is a message too — never the error boundary", async () => {
    m.deletePip.mockRejectedValue(new Error("fetch failed"));
    render(<CustomPipsManager overrides={{ G: "https://storage.test/custom-pips/g.png" }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove custom green mana pip" }));
    });
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("The pip couldn't be reset — check your connection and try again."),
    );
    expect(m.deletePip).toHaveBeenCalledTimes(1);
  });
});

function FormHarness({ children, watermark }: { children: ReactNode; watermark?: Record<string, unknown> }) {
  const methods = useForm({
    defaultValues: {
      watermark: watermark ?? { kind: "", key: "", url: "", size: "normal", opacity: null },
      frame_style: { template: "m15" },
    },
  });
  return <FormProvider {...methods}>{children}</FormProvider>;
}

describe.each([
  {
    label: "design watermark",
    ui: () => <WatermarkPicker userId={USER} />,
    input: () => screen.getByLabelText("Upload a custom watermark"),
  },
  {
    label: "land icon",
    ui: () => <LandIconPanel userId={USER} autoKey="g" />,
    input: () => screen.getByLabelText("Upload a custom land icon"),
  },
])("$label (signed in)", ({ ui, input }) => {
  it("refuses a file over 2 MB — and an opaque type — with the action's words, without calling it", () => {
    render(<FormHarness>{ui()}</FormHarness>);
    pick(input(), file(2 * MIB + 1, "image/png"));
    expect(m.toastError).toHaveBeenLastCalledWith("Watermark images must be 2 MB or smaller.");
    pick(input(), file(1000, "image/jpeg"));
    expect(m.toastError).toHaveBeenLastCalledWith("Watermarks must be PNG or WebP (transparency required).");
    expect(m.uploadWatermark).not.toHaveBeenCalled();
  });

  it("a file the browser gives no type goes on to the action, whose byte check decides (as before)", async () => {
    m.uploadWatermark.mockResolvedValue({ ok: false, error: "That doesn't look like a valid image." });
    render(<FormHarness>{ui()}</FormHarness>);
    await act(async () => {
      pick(input(), file(1000, ""));
    });
    await waitFor(() => expect(m.uploadWatermark).toHaveBeenCalledTimes(1));
  });

  it("a thrown action is a message, never an unhandled rejection", async () => {
    m.uploadWatermark.mockRejectedValue(new Error("Body exceeded the limit"));
    render(<FormHarness>{ui()}</FormHarness>);
    await act(async () => {
      pick(input(), file(1000, "image/png"));
    });
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("The upload didn't go through — check your connection and try again."),
    );
    expect(m.uploadWatermark).toHaveBeenCalledTimes(1);
  });
});

const SYMBOL: CustomSymbol = {
  id: "33333333-3333-4333-8333-333333333333",
  code: "ABC",
  name: "Arcane",
  manaValue: 1,
  baseColor: null,
  imageUrl: `https://storage.test/custom-pips/${USER}/abc.png`,
  source: "upload",
  deletedAt: null,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
};

describe("New mana symbols", () => {
  // The hidden file input sits just before its "New picture" button.
  const replaceInput = () => screen.getByRole("button", { name: /Replace the picture of/ }).previousElementSibling as HTMLElement;

  it("a new picture over 4 MB — or of a type the action refuses — is refused with its words, without calling it", () => {
    render(<SymbolsManager initialSymbols={[SYMBOL]} forgedPips={[]} />);
    pick(replaceInput(), file(4 * MIB + 1, "image/png"));
    expect(m.toastError).toHaveBeenLastCalledWith("Pictures can be up to 4 MB.");
    pick(replaceInput(), file(1000, "image/gif"));
    expect(m.toastError).toHaveBeenLastCalledWith("Use a PNG, JPEG or WebP picture.");
    expect(m.replacePicture).not.toHaveBeenCalled();
  });

  it("a thrown replace is a message about the connection", async () => {
    m.replacePicture.mockRejectedValue(new Error("Body exceeded the limit"));
    render(<SymbolsManager initialSymbols={[SYMBOL]} forgedPips={[]} />);
    await act(async () => {
      pick(replaceInput(), file(1000, "image/png"));
    });
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("The picture didn't upload — check your connection and try again."),
    );
  });

  it("a new symbol whose picture is over 4 MB is refused on its field, without calling the action", () => {
    const { container } = render(<SymbolsManager initialSymbols={[]} forgedPips={[]} />);
    const form = container.querySelector("form")!;
    const fileInput = form.querySelector<HTMLInputElement>('input[type="file"]')!;
    const big = file(4 * MIB + 1, "image/png");
    // The form reads its fields through FormData: hand it the picked file.
    const RealFormData = globalThis.FormData;
    vi.spyOn(globalThis, "FormData").mockImplementation(function (this: FormData, f?: HTMLFormElement) {
      const data = new RealFormData(f);
      if (f === form) data.set("file", big);
      return data;
    } as unknown as () => FormData);
    pick(fileInput, big);
    fireEvent.change(form.querySelector('input[name="code"]')!, { target: { value: "ABC" } });
    fireEvent.change(form.querySelector('input[name="name"]')!, { target: { value: "Arcane" } });
    fireEvent.submit(form);
    expect(m.createSymbol).not.toHaveBeenCalled();
    expect(m.toastError).toHaveBeenLastCalledWith("Pictures can be up to 4 MB.");
    expect(screen.getByText("Pictures can be up to 4 MB.", { selector: "p" })).toBeTruthy();
  });

  it("a new symbol whose action throws says the picture didn't upload", async () => {
    m.createSymbol.mockRejectedValue(new Error("Body exceeded the limit"));
    const { container } = render(<SymbolsManager initialSymbols={[]} forgedPips={[]} />);
    const form = container.querySelector("form")!;
    const small = file(1000, "image/png");
    const RealFormData = globalThis.FormData;
    vi.spyOn(globalThis, "FormData").mockImplementation(function (this: FormData, f?: HTMLFormElement) {
      const data = new RealFormData(f);
      if (f === form) data.set("file", small);
      return data;
    } as unknown as () => FormData);
    fireEvent.change(form.querySelector('input[name="code"]')!, { target: { value: "ABC" } });
    fireEvent.change(form.querySelector('input[name="name"]')!, { target: { value: "Arcane" } });
    await act(async () => {
      fireEvent.submit(form);
    });
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith("The picture didn't upload — check your connection and try again."),
    );
    expect(m.createSymbol).toHaveBeenCalledTimes(1);
  });
});
