import "./styles.css";
import {
  AllCommunityModule,
  type ColDef,
  type GridOptions,
  ModuleRegistry,
  createGrid,
  themeQuartz,
} from "ag-grid-community";
import { FormulaBuilder, formatCellValue } from "hyperformula-ui";
import {
  AgGridAdapter,
  type FormulaCellRendererHost,
  columnLetter,
  createFormulaCellEditor,
  createFormulaCellRenderer,
} from "../../adapter/src";
import { cellQuery } from "../../adapter/src/agSelectors";
import { COLS, ROWS, buildHyperFormula } from "./data";
import { requireEl } from "./dom";

ModuleRegistry.registerModules([AllCommunityModule]);

interface DemoRow {
  hfRow: number;
}

function applyColorScheme(): void {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  document.documentElement.dataset.agThemeMode = prefersDark ? "dark" : "light";
}

applyColorScheme();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyColorScheme);

const gridHost = requireEl<HTMLDivElement>("grid-host");
const formulaBarEl = requireEl<HTMLDivElement>("formula-bar");

const engine = buildHyperFormula();

let adapter: AgGridAdapter | null = null;
let builder: FormulaBuilder | null = null;
let activeCellEl: HTMLElement | null = null;

function markActiveCell(rowIndex: number | null | undefined, colId: string | undefined): void {
  activeCellEl?.removeAttribute("aria-selected");
  activeCellEl = null;

  if (rowIndex === null || rowIndex === undefined || colId === undefined) {
    return;
  }

  const cellEl = gridHost.querySelector<HTMLElement>(cellQuery(rowIndex, colId));

  if (cellEl) {
    cellEl.setAttribute("aria-selected", "true");
    activeCellEl = cellEl;
  }
}

const rendererHost: FormulaCellRendererHost = {
  resolveHfRow: (params) => {
    const hfRow = (params.data as DemoRow | undefined)?.hfRow ?? null;

    if (hfRow !== null && params.column) {
      const colIndex = Number.parseInt(params.column.getColId().slice(1), 10);

      params.eGridCell.dataset.row = String(hfRow);
      params.eGridCell.dataset.col = String(colIndex);
    }

    return hfRow;
  },
  markCell: (cell, rawValue) => builder?.markCell(cell, rawValue),
};

const cellEditorClass = createFormulaCellEditor(() => adapter);
const cellRendererClass = createFormulaCellRenderer(() => rendererHost);

function columnDefs(): ColDef<DemoRow>[] {
  return Array.from({ length: COLS }, (_, colIndex) => ({
    colId: `c${colIndex}`,
    headerName: columnLetter(colIndex),
    editable: true,
    valueGetter: (params) => {
      const hfRow = (params.data as DemoRow | undefined)?.hfRow;

      return hfRow === undefined
        ? ""
        : engine.getCellValue({ sheet: 0, row: hfRow, col: colIndex });
    },
    valueFormatter: (params) => formatCellValue(params.value),
    cellRenderer: cellRendererClass,
    cellEditor: cellEditorClass,
    sortable: true,
    resizable: true,
  }));
}

function rowData(): DemoRow[] {
  return Array.from({ length: ROWS }, (_, hfRow) => ({ hfRow }));
}

const gridOptions: GridOptions<DemoRow> = {
  theme: themeQuartz,
  suppressColumnVirtualisation: true,
  columnDefs: columnDefs(),
  rowData: rowData(),
  readOnlyEdit: true,
  getRowId: (params) => String(params.data.hfRow),
  onCellFocused: (event) => {
    const colId = typeof event.column === "string" ? undefined : event.column?.getColId();

    markActiveCell(event.rowIndex, colId);
  },
  onGridReady: (event) => {
    adapter = new AgGridAdapter({
      gridApi: event.api,
      container: gridHost,
      hyperformula: engine,
    });

    builder = new FormulaBuilder({
      rootEl: gridHost,
      adapter,
      hyperformula: engine,
      formulaBarContainer: formulaBarEl,
      ...(adapter.themeClassName !== undefined && { className: adapter.themeClassName }),
    });

    event.api.refreshCells({ force: true });
  },
  onGridPreDestroyed: () => {
    builder?.destroy();
    builder = null;
    adapter?.destroy();
    adapter = null;
  },
};

createGrid<DemoRow>(gridHost, gridOptions);
