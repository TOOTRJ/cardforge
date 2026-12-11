import { describe, expect, it } from "vitest";
import { nameFieldText, printedSubtypesOut, subtypesFieldText, titleMarkupOut, typedName, typedSubtypes } from "@/lib/creator/markup-fields";
import { parseSubtypes, subtypesMarkupFromStored } from "@/lib/creator/card-fields";

// ---------------------------------------------------------------------------
// The creator's display twins (italic text, migration 0219): the Name and
// Subtypes fields are VIEWS of the plain words and their styled twin. What a
// field shows, what a keystroke writes, what a save sends.
// ---------------------------------------------------------------------------

describe("the Name field", () => {
  it("shows the twin while it is the name's words — as typed, a space being typed kept", () => {
    expect(nameFieldText("Black Lotus", "*Black* Lotus")).toBe("*Black* Lotus");
    expect(nameFieldText("Black ", "*Black* ")).toBe("*Black* ");
    // Stale (an import, an AI fill or a remix renamed the card): the words.
    expect(nameFieldText("White Lotus", "*Black* Lotus")).toBe("White Lotus");
    expect(nameFieldText("Black Lotus", "")).toBe("Black Lotus");
    expect(nameFieldText("Black Lotus", undefined)).toBe("Black Lotus");
  });

  it("a keystroke writes the words and the twin (empty without a span)", () => {
    expect(typedName("*Black* Lotus")).toEqual({ text: "Black Lotus", twin: "*Black* Lotus" });
    expect(typedName("Black Lotus")).toEqual({ text: "Black Lotus", twin: "" });
    expect(typedName("Black * Lotus")).toEqual({ text: "Black * Lotus", twin: "" });
  });

  it("a save sends the twin only while live", () => {
    expect(titleMarkupOut("Black Lotus", "*Black* Lotus")).toBe("*Black* Lotus");
    expect(titleMarkupOut("Black Lotus ", "*Black* Lotus ")).toBe("*Black* Lotus");
    expect(titleMarkupOut("White Lotus", "*Black* Lotus")).toBe(null);
    expect(titleMarkupOut("Black Lotus", "")).toBe(null);
  });
});

describe("the Subtypes field (comma-separated)", () => {
  it("the twin a save sends is the subtypes' styled words joined with spaces", () => {
    const subtypes = parseSubtypes("Human, Time Lord");
    expect(printedSubtypesOut("Human, *Time Lord*", subtypes)).toBe("Human *Time Lord*");
    // A span across the comma is one span across the joined words.
    expect(printedSubtypesOut("*Human, Time* Lord", subtypes)).toBe("*Human Time* Lord");
    expect(printedSubtypesOut("Human, *Elf*", subtypes)).toBe(null);
    expect(printedSubtypesOut("Human, Time Lord", subtypes)).toBe(null);
    expect(typedSubtypes("Goblin, *Wizard*")).toEqual({ text: "Goblin, Wizard", twin: "Goblin, *Wizard*" });
    expect(subtypesFieldText("Goblin, Wizard", "Goblin, *Wizard*")).toBe("Goblin, *Wizard*");
  });

  it("a stored twin opens as the field's comma text, each subtype styled as stored", () => {
    expect(subtypesMarkupFromStored("Human *Time Lord*", ["Human", "Time Lord"])).toBe("Human, *Time Lord*");
    expect(subtypesMarkupFromStored("*Human Time* Lord", ["Human", "Time Lord"])).toBe("*Human*, *Time* Lord");
    expect(subtypesMarkupFromStored("*Elf*", ["Human"])).toBe("");
    expect(subtypesMarkupFromStored(null, ["Human"])).toBe("");
    // …and saves back to a twin that draws the same.
    const opened = subtypesMarkupFromStored("Human *Time Lord*", ["Human", "Time Lord"]);
    expect(printedSubtypesOut(opened, ["Human", "Time Lord"])).toBe("Human *Time Lord*");
  });
});
