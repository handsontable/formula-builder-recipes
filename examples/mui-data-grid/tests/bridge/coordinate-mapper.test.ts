import { describe, expect, it, vi } from "vitest";
import { CoordinateMapper } from "../../src/adapter/bridge/coordinateMapper";
import { createFakeGridState } from "../helpers";

describe("CoordinateMapper caching", () => {
  it("reuses the same reader and builds the row maps once across repeated reads", () => {
    const { reader } = createFakeGridState();
    const buildSpy = vi.spyOn(reader, "expandedSortedRowIds");
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");

    const first = mapper.read();
    const second = mapper.read();

    expect(second).toBe(first);
    expect(buildSpy).toHaveBeenCalledTimes(1);
  });

  it("rebuilds exactly once per invalidate() call, not per read()", () => {
    const { reader } = createFakeGridState();
    const buildSpy = vi.spyOn(reader, "expandedSortedRowIds");
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");

    mapper.read();
    mapper.read();
    mapper.invalidate();
    mapper.read();
    mapper.read();

    expect(buildSpy).toHaveBeenCalledTimes(2);
  });

  it("picks up a changed sort order only after invalidate()", () => {
    const { reader, seed } = createFakeGridState({ expandedSortedRowIds: [0, 1, 2, 3] });
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");

    expect(mapper.read().sheetToVisual({ sheet: "", row: 0, col: 0 })).toEqual({
      rowIndex: 0,
      colIndex: 0,
    });

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    expect(mapper.read().sheetToVisual({ sheet: "", row: 0, col: 0 })).toEqual({
      rowIndex: 0,
      colIndex: 0,
    });

    mapper.invalidate();
    expect(mapper.read().sheetToVisual({ sheet: "", row: 0, col: 0 })).toEqual({
      rowIndex: 3,
      colIndex: 0,
    });
  });
});

describe("CoordinateMapper scroll indexes", () => {
  it("returns the dataset-wide row index, not the page-relative one", () => {
    const { reader } = createFakeGridState({
      dataRowIds: [0, 1, 2, 3],
      expandedSortedRowIds: [3, 2, 1, 0],
      paginationRange: { firstRowIndex: 2, lastRowIndex: 3 },
    });
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");

    expect(mapper.read().sheetToScrollIndexes({ sheet: "", row: 0, col: 1 })).toEqual({
      rowIndex: 3,
      colIndex: 1,
    });
  });

  it("returns null for a filtered-out row", () => {
    const { reader } = createFakeGridState({
      dataRowIds: [0, 1, 2, 3],
      expandedSortedRowIds: [0, 1, 2],
    });
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");

    expect(mapper.read().sheetToScrollIndexes({ sheet: "", row: 3, col: 0 })).toBeNull();
  });
});

describe("CoordinateMapper cross-page clamping", () => {
  it("clamps a range endpoint before the current page to the page's first visual row", () => {
    const { reader } = createFakeGridState({
      dataRowIds: [0, 1, 2, 3],
      expandedSortedRowIds: [3, 2, 1, 0],
      paginationRange: { firstRowIndex: 1, lastRowIndex: 2 },
    });
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");
    const read = mapper.read();

    expect(read.rangeSpansPage({ sheet: "", row: 3, col: 0 }, { sheet: "", row: 0, col: 0 })).toBe(
      true,
    );
    expect(read.clampToPage({ sheet: "", row: 3, col: 0 })).toEqual({ rowIndex: 0, colIndex: 0 });
    expect(read.clampToPage({ sheet: "", row: 0, col: 0 })).toEqual({ rowIndex: 1, colIndex: 0 });
  });

  it("does not report a page-spanning range when both endpoints are on the current page", () => {
    const { reader } = createFakeGridState({
      dataRowIds: [0, 1, 2, 3],
      expandedSortedRowIds: [3, 2, 1, 0],
      paginationRange: { firstRowIndex: 1, lastRowIndex: 2 },
    });
    const mapper = new CoordinateMapper(reader, ["a", "b", "c"], "");
    const read = mapper.read();

    expect(read.rangeSpansPage({ sheet: "", row: 2, col: 0 }, { sheet: "", row: 1, col: 0 })).toBe(
      false,
    );
  });
});
