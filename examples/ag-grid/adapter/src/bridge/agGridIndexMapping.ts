import type { GridApi, IRowNode } from "ag-grid-community";
import {
  COL_ID_ATTR,
  PINNED_ROW_CONTAINER_SELECTOR,
  ROW_INDEX_ATTR,
  ROW_SELECTOR,
} from "../agSelectors";

export interface AgIndexMappingOptions {
  gridApi: GridApi;
  hfColForColId: (colId: string) => number | null;
  colIdForHfCol: (hfCol: number) => string;
  rowIdForHfRow: (hfRow: number) => string;
  hfRowOfNode: (node: IRowNode) => number | null;
}

export interface GridCell {
  row: number;
  col: number;
}

export class AgIndexMapping {
  private readonly gridApi: GridApi;
  private readonly hfColForColId: (colId: string) => number | null;
  private readonly colIdForHfColFn: (hfCol: number) => string;
  private readonly rowIdForHfRowFn: (hfRow: number) => string;
  private readonly hfRowOfNode: (node: IRowNode) => number | null;

  constructor(opts: AgIndexMappingOptions) {
    this.gridApi = opts.gridApi;
    this.hfColForColId = opts.hfColForColId;
    this.colIdForHfColFn = opts.colIdForHfCol;
    this.rowIdForHfRowFn = opts.rowIdForHfRow;
    this.hfRowOfNode = opts.hfRowOfNode;
  }

  private resolveCellWithRowCache(
    cellEl: HTMLElement,
    rowCache: Map<number, number | null>,
  ): GridCell | null {
    const colId = cellEl.getAttribute(COL_ID_ATTR);

    if (colId === null) {
      return null;
    }

    const hfCol = this.hfColForColId(colId);

    if (hfCol === null) {
      return null;
    }

    const rowEl = cellEl.closest<HTMLElement>(ROW_SELECTOR);

    if (rowEl?.closest(PINNED_ROW_CONTAINER_SELECTOR)) {
      return null;
    }

    const rowIndexAttr = rowEl?.getAttribute(ROW_INDEX_ATTR);

    if (rowIndexAttr === null || rowIndexAttr === undefined) {
      return null;
    }

    const displayIndex = Number.parseInt(rowIndexAttr, 10);

    if (Number.isNaN(displayIndex)) {
      return null;
    }

    let hfRow = rowCache.get(displayIndex);

    if (hfRow === undefined) {
      hfRow = this.hfRowForDisplayIndex(displayIndex);
      rowCache.set(displayIndex, hfRow);
    }

    if (hfRow === null) {
      return null;
    }

    return { row: hfRow, col: hfCol };
  }

  columnCount(): number {
    const columns = this.gridApi.getColumns() ?? [];
    let max = -1;

    for (const column of columns) {
      const hfCol = this.hfColForColId(column.getColId());

      if (hfCol !== null && hfCol > max) {
        max = hfCol;
      }
    }

    return max + 1;
  }

  colIdForHfCol(hfCol: number): string {
    return this.colIdForHfColFn(hfCol);
  }

  hfColFor(colId: string): number | null {
    return this.hfColForColId(colId);
  }

  rowIdForHfRow(hfRow: number): string {
    return this.rowIdForHfRowFn(hfRow);
  }

  displayIndexForHfRow(hfRow: number): number | null {
    const node = this.gridApi.getRowNode(this.rowIdForHfRowFn(hfRow));

    return node?.rowIndex ?? null;
  }

  hfRowForDisplayIndex(displayIndex: number): number | null {
    const node = this.gridApi.getDisplayedRowAtIndex(displayIndex);

    return node ? this.hfRowOfNode(node) : null;
  }

  resolveCell(cellEl: HTMLElement): GridCell | null {
    return this.resolveCellWithRowCache(cellEl, new Map());
  }

  resolveCells(cellEls: Iterable<HTMLElement>): Map<HTMLElement, GridCell | null> {
    const rowCache = new Map<number, number | null>();
    const resolved = new Map<HTMLElement, GridCell | null>();

    for (const cellEl of cellEls) {
      resolved.set(cellEl, this.resolveCellWithRowCache(cellEl, rowCache));
    }

    return resolved;
  }
}
