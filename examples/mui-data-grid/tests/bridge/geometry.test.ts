import { describe, expect, it } from "vitest";
import { pointToCell, visualRangeRect } from "../../src/adapter/bridge/geometry";

const snapshot = {
  columnPositions: [0, 100, 250],
  rowPositions: [0, 40, 80, 120],
  contentHeight: 160,
  scrollLeft: 0,
  scrollTop: 0,
  originX: 10,
  originY: 20,
};

describe("pointToCell", () => {
  it("resolves a point inside a cell", () => {
    expect(pointToCell(snapshot, 10 + 120, 20 + 45)).toEqual({ rowIndex: 1, colIndex: 1 });
  });

  it("accounts for scroll offset", () => {
    const scrolled = { ...snapshot, scrollTop: 40, scrollLeft: 100 };

    expect(pointToCell(scrolled, 10 + 20, 20 + 5)).toEqual({ rowIndex: 1, colIndex: 1 });
  });

  it("returns null outside the grid content", () => {
    expect(pointToCell(snapshot, 10 + 999, 20 + 5)).toBeNull();
    expect(pointToCell(snapshot, 10 + 5, 20 + 500)).toBeNull();
  });
});

describe("visualRangeRect", () => {
  it("returns the union rect of a visual range in content coordinates", () => {
    const rect = visualRangeRect(
      snapshot,
      { rowIndex: 1, colIndex: 0 },
      { rowIndex: 2, colIndex: 1 },
    );

    expect(rect).toEqual({ left: 0, top: 40, width: 250, height: 80 });
  });
});
