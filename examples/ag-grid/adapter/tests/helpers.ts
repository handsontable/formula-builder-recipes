import type { GridApi, ICellEditorComp } from "ag-grid-community";
import { HyperFormula } from "hyperformula";

export interface FakeColumn {
  colId: string;
}

export interface FakeGridApi {
  api: GridApi;
  handlers: Map<string, Set<(event: unknown) => void>>;
  emit(eventType: string, event: unknown): void;
  focused: { rowIndex: number; colId: string } | null;
  gridOptions: Record<string, unknown>;
  refreshCount: number;
  refreshCalls: { force?: boolean; rowNodes?: unknown[] }[];
  displayedRowCount: number;
  displayOrder: number[] | null;
  ensured: { rows: number[]; cols: string[] };
  cellEditorClass: (new () => ICellEditorComp) | null;
  activeEditor: ICellEditorComp | null;
  editingCell: { rowIndex: number; colId: string } | null;
}

export function makeFakeGridApi(columnCount: number, rowCount: number): FakeGridApi {
  const handlers = new Map<string, Set<(event: unknown) => void>>();
  const columns: FakeColumn[] = Array.from({ length: columnCount }, (_, index) => ({
    colId: `c${index}`,
  }));

  const state: FakeGridApi = {
    handlers,
    focused: null,
    gridOptions: {},
    refreshCount: 0,
    refreshCalls: [],
    displayedRowCount: rowCount,
    displayOrder: null,
    ensured: { rows: [], cols: [] },
    cellEditorClass: null,
    activeEditor: null,
    editingCell: null,
    emit(eventType, event) {
      for (const handler of handlers.get(eventType) ?? []) {
        handler(event);
      }
    },
    api: {} as GridApi,
  };

  const api = {
    addEventListener(eventType: string, listener: (event: unknown) => void): void {
      const set = handlers.get(eventType) ?? new Set();

      set.add(listener);
      handlers.set(eventType, set);
    },
    removeEventListener(eventType: string, listener: (event: unknown) => void): void {
      handlers.get(eventType)?.delete(listener);
    },
    getColumns(): { getColId(): string }[] {
      return columns.map((column) => ({ getColId: () => column.colId }));
    },
    getRowNode(id: string): { rowIndex: number; data: { hfRow: number } } | undefined {
      const hfRow = Number.parseInt(id, 10);

      if (Number.isNaN(hfRow)) {
        return undefined;
      }

      const rowIndex = state.displayOrder ? state.displayOrder.indexOf(hfRow) : hfRow;

      return rowIndex < 0 ? undefined : { rowIndex, data: { hfRow } };
    },
    getDisplayedRowAtIndex(
      index: number,
    ): { rowIndex: number; data: { hfRow: number } } | undefined {
      if (index < 0 || index >= state.displayedRowCount) {
        return undefined;
      }

      const hfRow = state.displayOrder ? state.displayOrder[index] : index;

      return hfRow === undefined ? undefined : { rowIndex: index, data: { hfRow } };
    },
    getDisplayedRowCount(): number {
      return state.displayedRowCount;
    },
    forEachNode(callback: (node: { rowIndex: number; data: { hfRow: number } }) => void): void {
      for (let index = 0; index < rowCount; index++) {
        callback({ rowIndex: index, data: { hfRow: index } });
      }
    },
    setFocusedCell(rowIndex: number, colKey: string): void {
      state.focused = { rowIndex, colId: colKey };
    },
    ensureIndexVisible(index: number): void {
      state.ensured.rows.push(index);
    },
    ensureColumnVisible(colKey: string): void {
      state.ensured.cols.push(colKey);
    },
    setGridOption(key: string, value: unknown): void {
      state.gridOptions[key] = value;
    },
    getGridOption(key: string): unknown {
      return state.gridOptions[key];
    },
    refreshCells(params?: { force?: boolean; rowNodes?: unknown[] }): void {
      state.refreshCount += 1;

      const call: { force?: boolean; rowNodes?: unknown[] } = {};

      if (params?.force !== undefined) {
        call.force = params.force;
      }

      if (params?.rowNodes !== undefined) {
        call.rowNodes = params.rowNodes;
      }

      state.refreshCalls.push(call);
    },
    startEditingCell(params: { rowIndex: number; colKey: string; key?: string }): void {
      if (!state.cellEditorClass || state.activeEditor) {
        return;
      }

      const editor = new state.cellEditorClass();
      const cellEl = document.createElement("div");

      cellEl.className = "ag-cell";
      document.body.appendChild(cellEl);
      editor.init?.({
        eventKey: params.key ?? null,
        node: { rowIndex: params.rowIndex },
        column: { getColId: () => params.colKey },
        eGridCell: cellEl,
      } as never);

      if (editor.isCancelBeforeStart?.()) {
        editor.destroy?.();
        cellEl.remove();

        return;
      }

      state.activeEditor = editor;
      state.editingCell = { rowIndex: params.rowIndex, colId: params.colKey };
      document.body.appendChild(editor.getGui());
      editor.afterGuiAttached?.();
      state.emit("cellEditingStarted", { rowIndex: params.rowIndex });
    },
    stopEditing(cancel?: boolean): void {
      const editor = state.activeEditor;

      if (!editor) {
        return;
      }

      if (!cancel) {
        editor.getValue();
        editor.isCancelAfterEnd?.();
      }

      state.activeEditor = null;
      state.editingCell = null;
      editor.getGui().remove();
      editor.destroy?.();
      state.emit("cellEditingStopped", {});
    },
    getEditingCells(): { rowIndex: number }[] {
      return state.editingCell ? [{ rowIndex: state.editingCell.rowIndex }] : [];
    },
    getGridId(): string {
      return "fake-grid";
    },
  } as unknown as GridApi;

  state.api = api;

  return state;
}

export function buildGridDom(rowCount: number, columnCount: number): HTMLDivElement {
  const container = document.createElement("div");
  const viewport = document.createElement("div");

  viewport.className = "ag-grid-viewport";
  container.appendChild(viewport);

  for (let row = 0; row < rowCount; row++) {
    const rowEl = document.createElement("div");

    rowEl.className = "ag-row";
    rowEl.setAttribute("row-index", String(row));
    rowEl.setAttribute("row-id", String(row));

    for (let col = 0; col < columnCount; col++) {
      const cellEl = document.createElement("div");

      cellEl.className = "ag-cell";
      cellEl.setAttribute("col-id", `c${col}`);
      rowEl.appendChild(cellEl);
    }

    viewport.appendChild(rowEl);
  }

  document.body.appendChild(container);

  return container;
}

export function buildHeaderDom(container: HTMLDivElement, columnCount: number): void {
  const header = document.createElement("div");
  const headerViewport = document.createElement("div");
  const headerContainer = document.createElement("div");

  header.className = "ag-header";
  headerViewport.className = "ag-header-viewport";
  headerContainer.className = "ag-header-container";

  for (let col = 0; col < columnCount; col++) {
    const headerCellEl = document.createElement("div");

    headerCellEl.className = "ag-header-cell";
    headerCellEl.setAttribute("col-id", `c${col}`);
    headerContainer.appendChild(headerCellEl);
  }

  headerViewport.appendChild(headerContainer);
  header.appendChild(headerViewport);
  container.insertBefore(header, container.firstChild);
}

export const STAMP_ROW_HEIGHT = 20;
export const STAMP_COL_WIDTH = 50;

export function stampGridGeometry(container: HTMLElement): void {
  for (const rowEl of container.querySelectorAll<HTMLElement>(".ag-row")) {
    const rowIndex = Number.parseInt(rowEl.getAttribute("row-index") ?? "0", 10);
    const top = rowIndex * STAMP_ROW_HEIGHT;

    rowEl.querySelectorAll<HTMLElement>(".ag-cell").forEach((cellEl, colIndex) => {
      const left = colIndex * STAMP_COL_WIDTH;

      cellEl.getBoundingClientRect = () =>
        ({
          left,
          top,
          right: left + STAMP_COL_WIDTH,
          bottom: top + STAMP_ROW_HEIGHT,
          width: STAMP_COL_WIDTH,
          height: STAMP_ROW_HEIGHT,
          x: left,
          y: top,
          toJSON: () => ({}),
        }) as DOMRect;
    });
  }
}

export function buildEngine(rows: (string | number)[][], sheetName: string): HyperFormula {
  return HyperFormula.buildFromSheets({ [sheetName]: rows }, { licenseKey: "gpl-v3" });
}
