import { GridStateReader } from "../../src/adapter/bridge/gridStateReader";
import type {
  MuiApiRef,
  MuiGridStateLike,
  MuiRowId,
  MuiVisibleColumnLike,
  PageRange,
} from "../../src/adapter/types";

export interface FakeGridStateSeed {
  visibleFields: string[];
  dataRowIds: MuiRowId[];
  expandedSortedRowIds: MuiRowId[];
  paginationRange: PageRange | null;
  columnPositions: number[];
  rowPositions: number[];
  contentHeight: number;
  rowHeight: number;
  focusedCell: { id: MuiRowId; field: string } | null;
  scroller: HTMLElement | null;
}

const defaults: FakeGridStateSeed = {
  visibleFields: ["a", "b", "c"],
  dataRowIds: [0, 1, 2, 3],
  expandedSortedRowIds: [0, 1, 2, 3],
  paginationRange: null,
  columnPositions: [0, 100, 200, 300],
  rowPositions: [0, 40, 80, 120, 160],
  contentHeight: 160,
  rowHeight: 40,
  focusedCell: null,
  scroller: null,
};

function visibleColumnsFor(seed: FakeGridStateSeed): MuiVisibleColumnLike[] {
  return seed.visibleFields.map((field, index) => {
    const start = seed.columnPositions[index] ?? 0;
    const end = seed.columnPositions[index + 1] ?? start;

    return { field, computedWidth: end - start };
  });
}

function paginationModelFor(seed: FakeGridStateSeed): { page: number; pageSize: number } {
  const range = seed.paginationRange;

  if (!range) {
    return { page: 0, pageSize: Number.MAX_SAFE_INTEGER };
  }

  const pageSize = range.lastRowIndex - range.firstRowIndex + 1;

  return { page: range.firstRowIndex / pageSize, pageSize };
}

function gridStateFor(seed: FakeGridStateSeed): MuiGridStateLike {
  return {
    sorting: { sortedRows: seed.expandedSortedRowIds },
    visibleRowsLookup: {},
    rowsMeta: {
      positions: seed.rowPositions.slice(0, -1),
      currentPageTotalHeight: seed.contentHeight,
    },
    dimensions: { rowHeight: seed.rowHeight },
    pagination: { paginationModel: paginationModelFor(seed) },
    focus: { cell: seed.focusedCell },
  };
}

function scrollerRootFor(seed: FakeGridStateSeed): HTMLElement | null {
  const scroller = seed.scroller;

  if (!scroller) {
    return null;
  }

  scroller.classList.add("MuiDataGrid-virtualScroller");

  if (!scroller.parentElement) {
    document.createElement("div").appendChild(scroller);
  }

  return scroller.parentElement;
}

function seedApiRef(seed: FakeGridStateSeed): MuiApiRef {
  return {
    current: {
      get state() {
        return gridStateFor(seed);
      },
      getAllRowIds: () => seed.dataRowIds,
      getVisibleColumns: () => visibleColumnsFor(seed),
      subscribeEvent: () => () => {},
      setCellFocus: () => {},
      scrollToIndexes: () => {},
      stopCellEditMode: () => {},
      rootElementRef: {
        get current() {
          return scrollerRootFor(seed);
        },
      },
    },
  };
}

export function createFakeGridState(overrides: Partial<FakeGridStateSeed> = {}): {
  reader: GridStateReader;
  seed: FakeGridStateSeed;
} {
  const seed = { ...defaults, ...overrides };

  return { reader: new GridStateReader(seedApiRef(seed)), seed };
}
