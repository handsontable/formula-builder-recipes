import {
  AllCommunityModule,
  type CellFocusedEvent,
  type ColDef,
  type FirstDataRenderedEvent,
  type GridApi,
  type GridOptions,
  ModuleRegistry,
  type ViewportChangedEvent,
  themeQuartz,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import type { ReactElement } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { columnLetter, withFormulaBuilder } from "../../adapter/src";
import { cellQuery } from "../../adapter/src/agSelectors";
import { COLS, buildHyperFormula } from "./data";

ModuleRegistry.registerModules([AllCommunityModule]);

interface DemoRow {
  hfRow: number;
}

function applyColorScheme(): void {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  document.documentElement.dataset.agThemeMode = prefersDark ? "dark" : "light";
}

function columnDefs(): ColDef<DemoRow>[] {
  return Array.from({ length: COLS }, (_unused, colIndex) => ({
    colId: `c${colIndex}`,
    headerName: columnLetter(colIndex),
    sortable: true,
    resizable: true,
  }));
}

export function App(): ReactElement {
  const engineRef = useRef<ReturnType<typeof buildHyperFormula> | null>(null);
  const activeCellRef = useRef<HTMLElement | null>(null);
  const [gridHost, setGridHost] = useState<HTMLDivElement | null>(null);

  if (engineRef.current === null) {
    engineRef.current = buildHyperFormula();
  }

  const engine = engineRef.current;

  useEffect(() => {
    applyColorScheme();

    const media = window.matchMedia("(prefers-color-scheme: dark)");

    media.addEventListener("change", applyColorScheme);

    return () => media.removeEventListener("change", applyColorScheme);
  }, []);

  const gridOptions = useMemo((): GridOptions<DemoRow> | null => {
    if (!gridHost) {
      return null;
    }

    const handle = withFormulaBuilder({
      hyperformula: engine,
      container: gridHost,
      formulaBar: "auto",
    });

    const markActiveCell = (
      rowIndex: number | null | undefined,
      colId: string | undefined,
    ): void => {
      activeCellRef.current?.removeAttribute("aria-selected");
      activeCellRef.current = null;

      if (rowIndex === null || rowIndex === undefined || colId === undefined) {
        return;
      }

      const cellEl = gridHost.querySelector<HTMLElement>(cellQuery(rowIndex, colId));

      if (cellEl) {
        cellEl.setAttribute("aria-selected", "true");
        activeCellRef.current = cellEl;
      }
    };

    const tagRenderedCells = (api: GridApi<DemoRow>): void => {
      for (const cellEl of gridHost.querySelectorAll<HTMLElement>(".ag-cell[col-id]")) {
        const colId = cellEl.getAttribute("col-id");
        const rowEl = cellEl.closest<HTMLElement>(".ag-row[row-index]");
        const displayIndex = rowEl ? Number(rowEl.getAttribute("row-index")) : Number.NaN;

        if (!colId || Number.isNaN(displayIndex)) {
          continue;
        }

        const hfRow = api.getDisplayedRowAtIndex(displayIndex)?.data?.hfRow;

        if (hfRow === undefined) {
          continue;
        }

        cellEl.dataset.row = String(hfRow);
        cellEl.dataset.col = String(Number.parseInt(colId.slice(1), 10));
      }
    };

    return handle.gridOptions<DemoRow>({
      theme: themeQuartz,
      suppressColumnVirtualisation: true,
      columnDefs: columnDefs(),
      onCellFocused: (event: CellFocusedEvent<DemoRow>) => {
        const colId = typeof event.column === "string" ? undefined : event.column?.getColId();

        markActiveCell(event.rowIndex, colId);
      },
      onFirstDataRendered: (event: FirstDataRenderedEvent<DemoRow>) => tagRenderedCells(event.api),
      onViewportChanged: (event: ViewportChangedEvent<DemoRow>) => tagRenderedCells(event.api),
    });
  }, [engine, gridHost]);

  return (
    <main className="app">
      <h1>AG Grid (React)</h1>
      <p className="app__hint">
        <strong>Double-click</strong> any cell to edit it inline. Inside the inline editor
        click/drag cells to insert refs. <kbd>Enter</kbd> commits, <kbd>Esc</kbd> cancels. Column
        headers sort the sheet.
      </p>
      <section className="grid-wrap">
        <div className="ag-grid-host" ref={setGridHost}>
          {gridOptions && <AgGridReact<DemoRow> {...gridOptions} />}
        </div>
      </section>
    </main>
  );
}
