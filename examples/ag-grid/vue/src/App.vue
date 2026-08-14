<script setup lang="ts">
import {
  AllCommunityModule,
  type ColDef,
  type GridOptions,
  ModuleRegistry,
  themeQuartz,
} from "ag-grid-community";
import { AgGridVue } from "ag-grid-vue3";
import type { ComponentPublicInstance } from "vue";
import {
  type FormulaCellRendererHost,
  type WithFormulaBuilderOptions,
  columnLetter,
  createFormulaCellRenderer,
  withFormulaBuilder,
} from "../../adapter/src";
import { useAgThemeMode } from "./composables/useAgThemeMode";
import { COLS, ROWS, buildHyperFormula } from "./data";
import "./styles.css";

ModuleRegistry.registerModules([AllCommunityModule]);

interface DemoRow {
  hfRow: number;
}

useAgThemeMode();

const engine = buildHyperFormula();

function columnDefs(): ColDef<DemoRow>[] {
  return Array.from({ length: COLS }, (_, colIndex) => ({
    colId: `c${colIndex}`,
    headerName: columnLetter(colIndex),
    sortable: true,
    resizable: true,
  }));
}

function rowData(): DemoRow[] {
  return Array.from({ length: ROWS }, (_, hfRow) => ({ hfRow }));
}

const builderOptions: WithFormulaBuilderOptions = {
  hyperformula: engine,
  formulaBar: "auto",
};

const handle = withFormulaBuilder(builderOptions);

function setGridHost(el: Element | ComponentPublicInstance | null): void {
  if (el instanceof HTMLElement) {
    builderOptions.container = el;
  }
}

const rendererHost: FormulaCellRendererHost = {
  resolveHfRow(params) {
    const hfRow = (params.data as DemoRow | undefined)?.hfRow ?? null;

    if (hfRow !== null && params.column) {
      const colIndex = Number.parseInt(params.column.getColId().slice(1), 10);

      params.eGridCell.dataset.row = String(hfRow);
      params.eGridCell.dataset.col = String(colIndex);
    }

    return hfRow;
  },
  markCell(cell, rawValue) {
    handle.builder?.markCell(cell, rawValue);
  },
};

const cellRendererClass = createFormulaCellRenderer(() => rendererHost);

const gridOptions: GridOptions<DemoRow> = handle.gridOptions<DemoRow>({
  theme: themeQuartz,
  suppressColumnVirtualisation: true,
  columnDefs: columnDefs(),
  rowData: rowData(),
  defaultColDef: { cellRenderer: cellRendererClass },
});
</script>

<template>
  <main class="app">
    <h1>AG Grid (Vue)</h1>

    <p class="app__hint">
      <strong>Double-click</strong> any cell to edit it inline. Inside the inline editor
      click/drag cells to insert refs. <kbd>Enter</kbd> commits, <kbd>Esc</kbd> cancels. Column
      headers sort the sheet.
    </p>

    <section class="grid-wrap">
      <div class="ag-grid-host" :ref="setGridHost">
        <AgGridVue class="ag-grid-vue-host" :gridOptions="gridOptions" />
      </div>
    </section>
  </main>
</template>
