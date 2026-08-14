import { describe, expect, it, vi } from "vitest";
import { GridStateReader } from "../../src/adapter/bridge/gridStateReader";
import type { MuiApiRef, MuiGridStateLike } from "../../src/adapter/types";
import { createFakeApiRef } from "../helpers";

function makeApiRef(overrides: Partial<MuiGridStateLike> = {}): MuiApiRef {
  return createFakeApiRef(overrides).apiRef;
}

describe("grid state reader", () => {
  it("derives visible fields and cumulative column positions with a total-width sentinel", () => {
    const reader = new GridStateReader(makeApiRef());

    expect(reader.visibleFields()).toEqual(["a", "b"]);
    expect(reader.columnPositions()).toEqual([0, 100, 250]);
  });

  it("mirrors the expanded-sorted selector: sorted order filtered by the visible-rows lookup", () => {
    const unfiltered = new GridStateReader(makeApiRef({ sorting: { sortedRows: [3, 1, 0, 2] } }));

    expect(unfiltered.expandedSortedRowIds()).toEqual([3, 1, 0, 2]);

    const filtered = new GridStateReader(
      makeApiRef({
        sorting: { sortedRows: [3, 1, 0, 2] },
        visibleRowsLookup: { 1: false, 3: true },
      }),
    );

    expect(filtered.expandedSortedRowIds()).toEqual([3, 0, 2]);
  });

  it("derives the inclusive pagination window from the pagination model", () => {
    const paged = new GridStateReader(
      makeApiRef({ pagination: { paginationModel: { page: 1, pageSize: 2 } } }),
    );

    expect(paged.paginationRange()).toEqual({ firstRowIndex: 2, lastRowIndex: 3 });

    const overflowing = new GridStateReader(
      makeApiRef({ pagination: { paginationModel: { page: 1, pageSize: 3 } } }),
    );

    expect(overflowing.paginationRange()).toEqual({ firstRowIndex: 3, lastRowIndex: 3 });
  });

  it("appends the content height as a row-positions sentinel", () => {
    const reader = new GridStateReader(makeApiRef());

    expect(reader.rowPositions()).toEqual([0, 40, 80, 120, 160]);
    expect(reader.contentHeight()).toBe(160);
    expect(reader.rowHeight()).toBe(40);
  });

  it("takes a precomputed row count instead of re-filtering the sorted rows", () => {
    const reader = new GridStateReader(
      makeApiRef({ pagination: { paginationModel: { page: 1, pageSize: 2 } } }),
    );
    const expandedSortedRowIdsSpy = vi.spyOn(reader, "expandedSortedRowIds");

    expect(reader.paginationRange(4)).toEqual({ firstRowIndex: 2, lastRowIndex: 3 });
    expect(expandedSortedRowIdsSpy).not.toHaveBeenCalled();
  });

  it("returns empty state when the api ref is not populated", () => {
    const reader = new GridStateReader({ current: null });

    expect(reader.visibleFields()).toEqual([]);
    expect(reader.expandedSortedRowIds()).toEqual([]);
    expect(reader.paginationRange()).toBeNull();
    expect(reader.focusedCell()).toBeNull();
  });
});
