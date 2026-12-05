// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { usePrototypeColorFollow } from "@/components/creator/panels/prototype-editor";
import type { FormValues } from "@/lib/creator/form-types";

// ---------------------------------------------------------------------------
// TODO 4.7, owner decision 4 — a NEW card's colour follows its prototype's
// cost on the Prototype frame (the band's colour is the card's: one colour,
// gold for two or more) until the colour changes under anything else; an
// edit never follows.
// ---------------------------------------------------------------------------

let form: UseFormReturn<FormValues> | null = null;
const keep = (methods: UseFormReturn<FormValues>) => {
  form = methods;
};
function Harness({ enabled, template }: { enabled: boolean; template: string }) {
  const methods = useForm<FormValues>({
    defaultValues: { rules_text: "", color_identity: ["colorless"], frame_style: { template } } as unknown as FormValues,
  });
  useEffect(() => keep(methods), [methods]);
  usePrototypeColorFollow(methods, enabled);
  return null;
}
afterEach(() => {
  cleanup();
  form = null;
});
const set = async (name: "rules_text" | "color_identity" | "frame_style.template", value: unknown) => {
  await act(async () => {
    form!.setValue(name as never, value as never);
  });
};
const colours = () => form!.getValues("color_identity");

describe("the prototype colour follow (owner decision 4)", () => {
  it("a new card takes its prototype cost's colour, gold for two or more", async () => {
    render(<Harness enabled template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2\nVigilance");
    expect(colours()).toEqual(["white"]);
    await set("rules_text", "Prototype {1}{U}{U} — 2/2\nVigilance");
    expect(colours()).toEqual(["blue"]);
    await set("rules_text", "Prototype {1}{W}{U} — 2/2\nVigilance");
    expect(colours()).toEqual(["multicolor"]);
    // A cost of generic mana names no colour: the card keeps the last.
    await set("rules_text", "Prototype {3} — 2/2");
    expect(colours()).toEqual(["multicolor"]);
  });

  it("stops once the colour is picked by hand", async () => {
    render(<Harness enabled template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["white"]);
    await set("color_identity", ["red"]);
    await set("rules_text", "Prototype {1}{G} — 2/2");
    expect(colours()).toEqual(["red"]);
  });

  it("never follows on another frame, nor on an edit", async () => {
    render(<Harness enabled template="m15artifact" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["colorless"]);
    cleanup();
    render(<Harness enabled={false} template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["colorless"]);
  });
});
