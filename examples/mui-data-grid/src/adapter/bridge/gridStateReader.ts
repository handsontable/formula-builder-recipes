import type { MuiApiRef, MuiRowId, PageRange } from "../types";

const VIRTUAL_SCROLLER_SELECTOR = ".MuiDataGrid-virtualScroller";

function hasEntries(lookup: Record<MuiRowId, boolean>): boolean {
  for (const _key in lookup) {
    return true;
  }

  return false;
}

export class GridStateReader {
  private cachedScroller: HTMLElement | null = null;

  constructor(private readonly apiRef: MuiApiRef) {}

  visibleFields(): string[] {
    return this.apiRef.current?.getVisibleColumns().map((column) => column.field) ?? [];
  }

  dataRowIds(): MuiRowId[] {
    return this.apiRef.current?.getAllRowIds() ?? [];
  }

  expandedSortedRowIds(): MuiRowId[] {
    const api = this.apiRef.current;

    if (!api) {
      return [];
    }

    const sorted = api.state.sorting.sortedRows;
    const lookup = api.state.visibleRowsLookup;

    return hasEntries(lookup) ? sorted.filter((id) => lookup[id] !== false) : [...sorted];
  }

  paginationRange(rowCount?: number): PageRange | null {
    const api = this.apiRef.current;

    if (!api) {
      return null;
    }

    const count = rowCount ?? this.expandedSortedRowIds().length;

    if (count === 0) {
      return null;
    }

    const { page, pageSize } = api.state.pagination.paginationModel;
    const firstRowIndex = page * pageSize;
    const lastRowIndex = Math.min(firstRowIndex + pageSize, count) - 1;

    return firstRowIndex > lastRowIndex ? null : { firstRowIndex, lastRowIndex };
  }

  columnPositions(): number[] {
    const columns = this.apiRef.current?.getVisibleColumns() ?? [];
    const positions: number[] = [];
    let currentPosition = 0;

    for (const column of columns) {
      positions.push(currentPosition);
      currentPosition += column.computedWidth;
    }

    positions.push(currentPosition);

    return positions;
  }

  rowPositions(): number[] {
    const rowsMeta = this.apiRef.current?.state.rowsMeta;

    if (!rowsMeta) {
      return [];
    }

    return [...rowsMeta.positions, rowsMeta.currentPageTotalHeight];
  }

  contentHeight(): number {
    return this.apiRef.current?.state.rowsMeta.currentPageTotalHeight ?? 0;
  }

  rowHeight(): number {
    return this.apiRef.current?.state.dimensions.rowHeight ?? 0;
  }

  focusedCell(): { id: MuiRowId; field: string } | null {
    return this.apiRef.current?.state.focus.cell ?? null;
  }

  scroller(): HTMLElement | null {
    if (this.cachedScroller?.isConnected) {
      return this.cachedScroller;
    }

    this.cachedScroller =
      this.apiRef.current?.rootElementRef?.current?.querySelector<HTMLElement>(
        VIRTUAL_SCROLLER_SELECTOR,
      ) ?? null;

    return this.cachedScroller;
  }
}
