import { describe, expect, it } from "vitest";
import { unmaskStrokedText } from "@/lib/render/satori-png";

// ---------------------------------------------------------------------------
// renderPng's one edit of Satori's SVG (TODO 4.36): an overflow-hidden box's
// stroked text keeps its clip PATH and loses the overflow MASK, whose
// region (the group's fill box ± 10 %) cut the on-art outline's stroke
// square round every word. Every other group stays byte for byte.
// ---------------------------------------------------------------------------

const STROKED = '<g mask="url(#satori_om-id-0)" clip-path="url(#satori_cp-id-0)"><path fill="#000" d="M0 0L10 10" stroke-width="10px" stroke="#000" stroke-linejoin="round" paint-order="stroke"/></g>';
const FILLED = '<g mask="url(#satori_om-id-1)" clip-path="url(#satori_cp-id-1)"><path fill="#fff" d="M0 0L10 10"/></g>';
const SHADOW = '<g mask="url(#satori_ms-id-0-0-0)" filter="url(#satori_s-id-0-0-0)" opacity="1"><path x="15" y="15" width="30" height="30" fill="#fff" stroke="#fff" stroke-width="16" d="M0 0" clip-path="url(#satori_cp-id-0)" mask="url(#satori_om-id-0)"/></g>';

describe("unmaskStrokedText", () => {
  it("drops the overflow mask from a group that holds a stroked text, keeping its clip path", () => {
    expect(unmaskStrokedText(STROKED)).toBe(
      '<g clip-path="url(#satori_cp-id-0)"><path fill="#000" d="M0 0L10 10" stroke-width="10px" stroke="#000" stroke-linejoin="round" paint-order="stroke"/></g>',
    );
  });

  it("leaves a filled text, a box-shadow's stroke and the rest of the document byte for byte", () => {
    const doc = `<svg>${FILLED}${SHADOW}<rect x="0" y="0" width="1" height="1"/></svg>`;
    expect(unmaskStrokedText(doc)).toBe(doc);
    expect(unmaskStrokedText(`<svg>${FILLED}${STROKED}${SHADOW}</svg>`)).toBe(
      `<svg>${FILLED}<g clip-path="url(#satori_cp-id-0)">${STROKED.slice(STROKED.indexOf("<path"))}${SHADOW}</svg>`,
    );
  });
});
