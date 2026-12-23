import { describe, expect, it } from "vitest";
import {
  printTypographyPatch,
  typographyFieldOf,
  withPrintTypography,
  withPrintTypographyUpdate,
} from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// TODO 6.3 — the nickname is a printed NAME (CLAUDE.md "Print typography"):
// set as print sets it on blur, on a patch poured into the form, on a new
// card's save, and on an edit only when the save changes it.
// ---------------------------------------------------------------------------

describe("the nickname's print typography", () => {
  it("is a name field — the front's, and a back face's own (TODO 6.3b)", () => {
    expect(typographyFieldOf("nickname")).toBe("name");
    expect(typographyFieldOf("back_face.nickname")).toBe("name");
  });

  it("a back face's own: converted in a patch, on a new card, and on an edit only when it changes (TODO 6.3b)", () => {
    expect(printTypographyPatch({ back_face: { title: "x", nickname: `Wolf's "King"` } }).back_face?.nickname).toBe("Wolf’s “King”");
    expect(withPrintTypography({ title: "x", back_face: { title: "y", nickname: "Man - Wolf" } }).back_face?.nickname).toBe("Man — Wolf");
    const stored = { title: "x", back_face: { title: "y", nickname: "Wolf's King" } };
    expect(withPrintTypographyUpdate({ back_face: { title: "y", nickname: "Wolf's King" } }, stored).back_face?.nickname).toBe("Wolf's King");
    expect(withPrintTypographyUpdate({ back_face: { title: "y", nickname: "Wolf's Queen" } }, stored).back_face?.nickname).toBe("Wolf’s Queen");
    // A back with none sends none.
    expect(withPrintTypography({ title: "x", back_face: { title: "y" } }).back_face).not.toHaveProperty("nickname");
  });

  it("a patch (an import) is converted", () => {
    expect(printTypographyPatch({ nickname: `Summoner's "Rift"` }).nickname).toBe("Summoner’s “Rift”");
    expect(printTypographyPatch({ title: "x" })).not.toHaveProperty("nickname");
  });

  it("a new card's is converted", () => {
    expect(withPrintTypography({ title: "Kesh", nickname: "Kesh's Stand - '99" }).nickname).toBe("Kesh’s Stand — ’99");
  });

  it("an edit converts it only when it changes", () => {
    const stored = { title: "Kesh", nickname: "Kesh's Stand" };
    expect(withPrintTypographyUpdate({ nickname: "Kesh's Stand" }, stored).nickname).toBe("Kesh's Stand");
    expect(withPrintTypographyUpdate({ nickname: "Kesh's Last Stand" }, stored).nickname).toBe("Kesh’s Last Stand");
    expect(withPrintTypographyUpdate({ nickname: null }, stored).nickname).toBeNull();
  });
});
