import type { MuiGridApiLike, MuiGridStateLike } from "../../src/adapter/types";

export interface FakeApiCall {
  method: string;
  args: unknown[];
}

export function createFakeApiRef(stateOverrides: Partial<MuiGridStateLike> = {}) {
  const calls: FakeApiCall[] = [];
  const handlers = new Map<string, Set<(params: unknown, event?: unknown) => void>>();
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
    };
  const state: MuiGridStateLike = {
    sorting: { sortedRows: [0, 1, 2, 3] },
    visibleRowsLookup: {},
    rowsMeta: { positions: [0, 40, 80, 120], currentPageTotalHeight: 160 },
    dimensions: { rowHeight: 40 },
    pagination: { paginationModel: { page: 0, pageSize: 100 } },
    focus: { cell: null },
    ...stateOverrides,
  };
  const current: MuiGridApiLike = {
    state,
    getAllRowIds: () => [0, 1, 2, 3],
    getVisibleColumns: () => [
      { field: "a", computedWidth: 100 },
      { field: "b", computedWidth: 150 },
    ],
    subscribeEvent: (name, handler) => {
      const set = handlers.get(name) ?? new Set();

      set.add(handler);
      handlers.set(name, set);

      return () => set.delete(handler);
    },
    setCellFocus: record("setCellFocus"),
    scrollToIndexes: record("scrollToIndexes"),
    stopCellEditMode: record("stopCellEditMode"),
    rootElementRef: { current: null as HTMLElement | null },
  };
  const apiRef: { current: MuiGridApiLike | null } = { current };

  return {
    apiRef,
    calls,
    publish: (name: string, params: unknown, event?: unknown) => {
      for (const handler of handlers.get(name) ?? []) {
        handler(params, event);
      }
    },
  };
}
