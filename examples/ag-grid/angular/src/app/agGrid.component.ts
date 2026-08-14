import { Component, type ElementRef, type OnDestroy, type OnInit, ViewChild } from "@angular/core";
import { AgGridAngular } from "ag-grid-angular";
import {
  AllCommunityModule,
  type CellFocusedEvent,
  type GridOptions,
  type ICellRendererComp,
  ModuleRegistry,
  themeQuartz,
} from "ag-grid-community";
import { withFormulaBuilder } from "../../../adapter/src";
import { cellQuery } from "../../../adapter/src/agSelectors";
import { type ColorSchemeWatcher, watchColorScheme } from "./colorScheme";
import { SHEET_NAME, buildHyperFormula } from "./data";
import { createDatasetTaggingRenderer } from "./datasetTaggingRenderer";

ModuleRegistry.registerModules([AllCommunityModule]);

interface DemoRow {
  hfRow: number;
}

@Component({
  selector: "app-root",
  standalone: true,
  imports: [AgGridAngular],
  template: `
    <main class="app">
      <h1>AG Grid (Angular)</h1>
      <p class="app__hint">
        <strong>Double-click</strong> any cell to edit it inline. Inside the inline editor
        click/drag cells to insert refs. <kbd>Enter</kbd> commits, <kbd>Esc</kbd> cancels.
        Column A's header sorts the sheet.
      </p>
      <section class="grid-wrap">
        <div class="hfe-ag-formula-bar-host" #barHost></div>
        <div class="ag-grid-angular-host" #gridHost>
          <ag-grid-angular class="ag-grid-angular-inner" [gridOptions]="gridOptions" />
        </div>
      </section>
    </main>
  `,
})
export class AgGridComponent implements OnInit, OnDestroy {
  @ViewChild("barHost", { static: true })
  private readonly barHostRef!: ElementRef<HTMLElement>;

  @ViewChild("gridHost", { static: true })
  private readonly gridHostRef!: ElementRef<HTMLElement>;

  gridOptions!: GridOptions<DemoRow>;
  private watcher: ColorSchemeWatcher | null = null;
  private activeCellEl: HTMLElement | null = null;

  ngOnInit(): void {
    const engine = buildHyperFormula();
    const handle = withFormulaBuilder({
      hyperformula: engine,
      sheetName: SHEET_NAME,
      container: this.gridHostRef.nativeElement,
      formulaBar: this.barHostRef.nativeElement,
    });

    const gridOptions = handle.gridOptions<DemoRow>({
      theme: themeQuartz,
      suppressColumnVirtualisation: true,
      defaultColDef: { sortable: true },
      onCellFocused: (event: CellFocusedEvent<DemoRow>) => {
        const colId = typeof event.column === "string" ? undefined : event.column?.getColId();

        this.markActiveCell(event.rowIndex, colId);
      },
    });

    gridOptions.defaultColDef = {
      ...gridOptions.defaultColDef,
      cellRenderer: createDatasetTaggingRenderer(
        gridOptions.defaultColDef?.cellRenderer as new () => ICellRendererComp,
      ),
    };
    this.gridOptions = gridOptions;

    this.watcher = watchColorScheme(window.matchMedia("(prefers-color-scheme: dark)"), (mode) => {
      document.documentElement.dataset.agThemeMode = mode;
    });
  }

  ngOnDestroy(): void {
    this.watcher?.dispose();
  }

  private markActiveCell(rowIndex: number | null | undefined, colId: string | undefined): void {
    this.activeCellEl?.removeAttribute("aria-selected");
    this.activeCellEl = null;

    if (rowIndex === null || rowIndex === undefined || colId === undefined) {
      return;
    }

    const cellEl = this.gridHostRef.nativeElement.querySelector<HTMLElement>(
      cellQuery(rowIndex, colId),
    );

    if (cellEl) {
      cellEl.setAttribute("aria-selected", "true");
      this.activeCellEl = cellEl;
    }
  }
}
