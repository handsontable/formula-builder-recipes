import type { GridApi, IRowNode } from "ag-grid-community";
import { describe, expect, it, vi } from "vitest";
import { AgIndexMapping } from "../src/bridge";
import { buildGridDom, makeFakeGridApi } from "./helpers";

function makeMapping(columnCount: number, rowCount: number): AgIndexMapping {
  const fake = makeFakeGridApi(columnCount, rowCount);

  return new AgIndexMapping({
    gridApi: fake.api,
    hfColForColId: (colId) => {
      const match = /^c(\d+)$/.exec(colId);

      return match?.[1] ? Number.parseInt(match[1], 10) : null;
    },
    colIdForHfCol: (hfCol) => `c${hfCol}`,
    rowIdForHfRow: (hfRow) => String(hfRow),
    hfRowOfNode: (node) => (node.data as { hfRow: number }).hfRow,
  });
}

describe("AgIndexMapping", () => {
  it("counts columns from the grid api", () => {
    expect(makeMapping(5, 3).columnCount()).toBe(5);
  });

  it("maps hf row to display index and back", () => {
    const mapping = makeMapping(3, 10);

    expect(mapping.displayIndexForHfRow(4)).toBe(4);
    expect(mapping.hfRowForDisplayIndex(4)).toBe(4);
  });

  it("returns null for out-of-range display index", () => {
    expect(makeMapping(3, 5).hfRowForDisplayIndex(99)).toBeNull();
  });

  it("resolves a cell element to hf coordinates", () => {
    const container = buildGridDom(3, 4);
    const mapping = makeMapping(4, 3);
    const cellEl = container.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    );

    expect(cellEl).not.toBeNull();
    expect(mapping.resolveCell(cellEl as HTMLElement)).toEqual({ row: 2, col: 1 });
  });

  it("returns null when the column id is unknown", () => {
    const container = buildGridDom(1, 1);
    const mapping = makeMapping(1, 1);
    const cellEl = container.querySelector<HTMLElement>(".ag-cell") as HTMLElement;

    cellEl.setAttribute("col-id", "unmapped");

    expect(mapping.resolveCell(cellEl)).toBeNull();
  });

  it("resolveCells resolves every cell and memoizes the display-index lookup per row", () => {
    const container = buildGridDom(3, 4);
    const fake = makeFakeGridApi(4, 3);
    const displayIndexSpy = vi.spyOn(fake.api, "getDisplayedRowAtIndex");
    const mapping = new AgIndexMapping({
      gridApi: fake.api,
      hfColForColId: (colId) => {
        const match = /^c(\d+)$/.exec(colId);

        return match?.[1] ? Number.parseInt(match[1], 10) : null;
      },
      colIdForHfCol: (hfCol) => `c${hfCol}`,
      rowIdForHfRow: (hfRow) => String(hfRow),
      hfRowOfNode: (node) => (node.data as { hfRow: number }).hfRow,
    });
    const cellEls = [...container.querySelectorAll<HTMLElement>(".ag-cell")];

    const resolved = mapping.resolveCells(cellEls);

    expect(resolved.size).toBe(12);
    expect(resolved.get(cellEls[0] as HTMLElement)).toEqual({ row: 0, col: 0 });
    expect(displayIndexSpy).toHaveBeenCalledTimes(3);
  });

  it("uses a custom hfRowOfNode resolver", () => {
    const fake = makeFakeGridApi(2, 4);
    const mapping = new AgIndexMapping({
      gridApi: fake.api as GridApi,
      hfColForColId: () => 0,
      colIdForHfCol: (hfCol) => `c${hfCol}`,
      rowIdForHfRow: (hfRow) => String(hfRow),
      hfRowOfNode: (node: IRowNode) => (node.data as { hfRow: number }).hfRow * 10,
    });

    expect(mapping.hfRowForDisplayIndex(2)).toBe(20);
  });
});
