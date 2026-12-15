import { describe, expect, it } from "vitest";

import { APPRECIATION_CANVAS, appreciationLineBreaks } from "@/lib/certificates/appreciation-render";

describe("Appreciation exact artwork and overlay helpers", () => {
  it("uses the approved A4 canvas size and centered signature gap", () => {
    expect([APPRECIATION_CANVAS.width, APPRECIATION_CANVAS.height]).toEqual([2000, 1414]);
    // Midpoint of the two fixed signature lines, outside their drawing areas.
    expect(APPRECIATION_CANVAS.qrCenter).toBe((566 + 1464) / 2);
  });

  it("wraps bilingual reasons without dropping text or splitting a shaped glyph", () => {
    expect(appreciationLineBreaks("One two three Paragraph\n\nبا سپاس از شما", (s) => s.length <= 10))
      .toEqual(["One two", "three", "Paragraph", "", "با سپاس از", "شما"]);
    expect(appreciationLineBreaks("A👩‍👩‍👧‍👦B", (s) => [...new Intl.Segmenter().segment(s)].length <= 1))
      .toEqual(["A", "👩‍👩‍👧‍👦", "B"]);
  });
});
