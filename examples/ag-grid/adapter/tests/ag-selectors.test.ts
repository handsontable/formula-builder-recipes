import { describe, expect, it } from "vitest";
import { cellQuery } from "../src/agSelectors";

describe("cellQuery", () => {
  it("builds a row-scoped cell selector", () => {
    expect(cellQuery(4, "c2")).toBe('.ag-row[row-index="4"] .ag-cell[col-id="c2"]');
  });

  it("escapes hostile custom colIds", () => {
    const query = cellQuery(0, 'x"]  .evil');
    const container = document.createElement("div");

    expect(() => container.querySelector(query)).not.toThrow();
    expect(query).not.toContain('"]  .evil"');
  });
});
