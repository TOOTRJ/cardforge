// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { usePrototypeColorFollow, type PrototypeColorFollow } from "@/components/creator/panels/prototype-editor";
import type { FormValues } from "@/lib/creator/form-types";

// ---------------------------------------------------------------------------
// TODO 4.7, owner decision 4 (#863 round 2) — the hook alone: a NEW card's
// colour follows its prototype's cost on the Prototype frame (one colour,
// gold for two or more) when the cost changes, until the maker picks a
// colour (`markPicked`); a cost that names no colour is nothing to follow
// and never re-arms it; only into a colour the frame is verified in;
// `reset` is another card. The real form's paths (a)–(e) are
// tests/unit/components/creator-prototype-colour.test.tsx.
// ---------------------------------------------------------------------------

const ALL = new Set(["w", "u", "b", "r", "g", "m", "c"].map((k) => `prototype/${k}`));
let form: UseFormReturn<FormValues> | null = null;
let follow: PrototypeColorFollow | null = null;
const keep = (methods: UseFormReturn<FormValues>, f: PrototypeColorFollow) => {
  form = methods;
  follow = f;
};
function Harness({ enabled, template, verified = ALL }: { enabled: boolean; template: string; verified?: ReadonlySet<string> }) {
  const methods = useForm<FormValues>({
    defaultValues: { rules_text: "", color_identity: ["colorless"], frame_style: { template } } as unknown as FormValues,
  });
  const f = usePrototypeColorFollow(methods, enabled, verified);
  useEffect(() => keep(methods, f), [methods, f]);
  return null;
}
afterEach(() => {
  cleanup();
  form = null;
  follow = null;
});
const set = async (name: "rules_text" | "color_identity" | "frame_style.template", value: unknown) => {
  await act(async () => {
    form!.setValue(name as never, value as never);
  });
};
const colours = () => form!.getValues("color_identity");

describe("the prototype colour follow (owner decision 4)", () => {
  it("a new card takes its prototype cost's colour, gold for two or more; a generic-only cost keeps the colour", async () => {
    render(<Harness enabled template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2\nVigilance");
    expect(colours()).toEqual(["white"]);
    await set("rules_text", "Prototype {1}{U}{U} — 2/2\nVigilance");
    expect(colours()).toEqual(["blue"]);
    await set("rules_text", "Prototype {1}{W}{U} — 2/2\nVigilance");
    expect(colours()).toEqual(["multicolor"]);
    await set("rules_text", "Prototype {3} — 2/2");
    expect(colours()).toEqual(["multicolor"]);
  });

  it("stops once the maker picks a colour — a generic-only cost or a box typed never re-arms it", async () => {
    render(<Harness enabled template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    await act(async () => follow!.markPicked());
    await set("color_identity", ["red"]);
    await set("rules_text", "Prototype {3} — 2/2");
    await set("rules_text", "Flying");
    await set("rules_text", "Prototype {1}{G} — 2/2\nFlying");
    expect(colours()).toEqual(["red"]);
    // Another card (an import, Start over): following again.
    await act(async () => follow!.reset());
    await set("rules_text", "Prototype {1}{U} — 2/2");
    expect(colours()).toEqual(["blue"]);
  });

  it("follows only into a colour the frame is verified in", async () => {
    render(<Harness enabled template="prototype" verified={new Set(["prototype/w"])} />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["white"]);
    await set("rules_text", "Prototype {1}{U} — 2/2");
    expect(colours()).toEqual(["white"]);
  });

  it("never follows on another frame, nor when disabled (an edit, a remix), nor by itself on mount", async () => {
    render(<Harness enabled template="m15artifact" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["colorless"]);
    cleanup();
    render(<Harness enabled={false} template="prototype" />);
    await set("rules_text", "Prototype {1}{W} — 2/2");
    expect(colours()).toEqual(["colorless"]);
  });
});
