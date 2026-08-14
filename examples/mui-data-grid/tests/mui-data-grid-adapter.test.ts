import { describe, expect, it } from "vitest";
import { makeAdapter } from "./helpers";
import { createFakeSelectionController } from "./helpers/fakeSelectionController";

describe("navigation surface", () => {
  it("getGridSize reflects the visual page", () => {
    const { adapter, seed } = makeAdapter();

    seed.expandedSortedRowIds = [2, 0];
    expect(adapter.getGridSize()).toEqual({ rows: 2, cols: 3 });
  });

  it("setActiveCell translates sheet coords to grid ids", () => {
    const { adapter, calls, seed } = makeAdapter();

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.setActiveCell({ sheet: "", row: 0, col: 1 });
    expect(calls).toContainEqual({ method: "setCellFocus", args: [0, "b"] });
  });

  it("selectFirstCell targets sheet A1 even when sorting reorders rows", () => {
    const { adapter, calls, seed } = makeAdapter();

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.selectFirstCell();
    expect(calls).toContainEqual({ method: "setCellFocus", args: [0, "a"] });
  });

  it("selectFirstCell pushes the selection into the host controller", () => {
    const selection = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection });

    adapter.selectFirstCell();
    expect(selection.setSelectionCalls).toContainEqual({
      anchor: { id: 0, field: "a" },
      focus: { id: 0, field: "a" },
    });
  });

  it("stepCell steps visually under sort and returns sheet coords", () => {
    const { adapter, seed } = makeAdapter();

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    const next = adapter.stepCell({ sheet: "", row: 3, col: 0 }, "down");

    expect(next).toEqual({ sheet: "", row: 2, col: 0 });
  });

  it("getCellAddressAt hit-tests through geometry and sort mapping", () => {
    const { adapter, seed } = makeAdapter({ scrollerRect: { x: 0, y: 0 } });

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    expect(adapter.getCellAddressAt(150, 50)).toEqual({ sheet: "", row: 2, col: 1 });
  });

  it("scrollCellIntoView targets visual indexes", () => {
    const { adapter, calls, seed } = makeAdapter();

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.scrollCellIntoView({ sheet: "", row: 3, col: 2 });
    expect(calls).toContainEqual({
      method: "scrollToIndexes",
      args: [{ rowIndex: 0, colIndex: 2 }],
    });
  });

  it("scrollCellIntoView passes dataset-wide row indexes on later pages", () => {
    const { adapter, calls } = makeAdapter({
      seed: {
        expandedSortedRowIds: [3, 2, 1, 0],
        paginationRange: { firstRowIndex: 2, lastRowIndex: 3 },
      },
    });

    adapter.scrollCellIntoView({ sheet: "", row: 0, col: 1 });
    expect(calls).toContainEqual({
      method: "scrollToIndexes",
      args: [{ rowIndex: 3, colIndex: 1 }],
    });
  });
});

describe("coordinate cache invalidation", () => {
  it("sortedRowsSet forces the cached coordinate reader to rebuild", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
    seed.expandedSortedRowIds = [0, 1];
    publish("sortedRowsSet", {});
    expect(adapter.getGridSize()).toEqual({ rows: 2, cols: 3 });
  });

  it("filteredRowsSet forces the cached coordinate reader to rebuild", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
    seed.expandedSortedRowIds = [0, 1, 2];
    publish("filteredRowsSet", {});
    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });
  });

  it("rowsSet forces the cached coordinate reader to pick up new row ids", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.hfRowOf(3)).toBe(3);
    seed.dataRowIds = [3, 9];
    seed.expandedSortedRowIds = [3, 9];
    publish("rowsSet", {});
    expect(adapter.hfRowOf(9)).toBe(1);
  });

  it("paginationModelChange forces the cached coordinate reader to reflect the new page window", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
    seed.paginationRange = { firstRowIndex: 0, lastRowIndex: 1 };
    publish("paginationModelChange", {});
    expect(adapter.getGridSize()).toEqual({ rows: 2, cols: 3 });
  });

  it("columnVisibilityModelChange forces the cached coordinate reader to reflect new visible columns", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
    seed.visibleFields = ["a", "b"];
    publish("columnVisibilityModelChange", {});
    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 2 });
  });

  it("columnOrderChange forces the cached coordinate reader to reflect the new column order", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "right")).toEqual({
      sheet: "",
      row: 0,
      col: 1,
    });
    seed.visibleFields = ["b", "a", "c"];
    publish("columnOrderChange", {});
    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "right")).toEqual({
      sheet: "",
      row: 0,
      col: 2,
    });
  });

  it("columnIndexChange forces the cached coordinate reader to reflect the new column order", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "right")).toEqual({
      sheet: "",
      row: 0,
      col: 1,
    });
    seed.visibleFields = ["b", "a", "c"];
    publish("columnIndexChange", {});
    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "right")).toEqual({
      sheet: "",
      row: 0,
      col: 2,
    });
  });

  it("does not invalidate the cache for viewport-only events like scrollPositionChange", () => {
    const { adapter, seed, publish } = makeAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
    seed.expandedSortedRowIds = [0, 1];
    publish("scrollPositionChange", {});
    expect(adapter.getGridSize()).toEqual({ rows: 4, cols: 3 });
  });
});

describe("formatRef sheet qualification", () => {
  it("formats refs on the adapter's own sheet bare", () => {
    const { adapter } = makeAdapter({ sheetName: "Portfolio" });

    expect(adapter.formatRef({ sheet: "Portfolio", row: 2, col: 1 })).toBe("B3");
    expect(
      adapter.formatRef({
        start: { sheet: "Portfolio", row: 0, col: 0 },
        end: { sheet: "Portfolio", row: 1, col: 1 },
      }),
    ).toBe("A1:B2");
  });

  it("keeps the qualifier for refs on another sheet", () => {
    const { adapter } = makeAdapter({ sheetName: "Portfolio" });

    expect(adapter.formatRef({ sheet: "Other", row: 2, col: 1 })).toBe("Other!B3");
  });
});

describe("ref-selection lifecycle", () => {
  it("destroy mid ref-selection removes the ref-mode class from the container", () => {
    const { adapter, container } = makeAdapter();

    adapter.enterRefSelectionMode();
    expect(container.classList.contains("hfe-ref-mode")).toBe(true);
    adapter.destroy();
    expect(container.classList.contains("hfe-ref-mode")).toBe(false);
  });
});

describe("row-height css var", () => {
  it("mirrors the grid row height onto the container and tracks density changes", () => {
    const { container, seed, publish } = makeAdapter();

    expect(container.style.getPropertyValue("--hfe-mui-row-height")).toBe("40px");
    seed.rowHeight = 67;
    publish("densityChange", {});
    expect(container.style.getPropertyValue("--hfe-mui-row-height")).toBe("67px");
  });

  it("destroy clears the row-height var from the container", () => {
    const { adapter, container } = makeAdapter();

    expect(container.style.getPropertyValue("--hfe-mui-row-height")).toBe("40px");
    adapter.destroy();
    expect(container.style.getPropertyValue("--hfe-mui-row-height")).toBe("");
  });

  it("keeps the last value when the grid reports a zero row height", () => {
    const { container, seed, publish } = makeAdapter();

    seed.rowHeight = 0;
    publish("rowsSet", {});
    expect(container.style.getPropertyValue("--hfe-mui-row-height")).toBe("40px");
  });
});

describe("overlay class name", () => {
  it("setOverlayClassName tags the container and null removes it", () => {
    const { adapter, container } = makeAdapter();

    adapter.setOverlayClassName("hfe-mui-portal-9");
    expect(container.classList.contains("hfe-mui-portal-9")).toBe(true);
    adapter.setOverlayClassName(null);
    expect(container.classList.contains("hfe-mui-portal-9")).toBe(false);
  });
});
