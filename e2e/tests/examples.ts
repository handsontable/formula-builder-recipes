import type { ConformanceTarget } from "./conformanceTarget";

export type { ConformanceTarget, ExampleCapabilities } from "./conformanceTarget";

export interface ExampleDescriptor extends ConformanceTarget {
  name: string;
  devCommand: string;
  port: number;
  bootTimeoutMs?: number;
}

function parseAddress(address: string): { row: number; col: number } {
  const match = address.match(/^([A-Za-z]+)(\d+)$/);

  if (!match?.[1] || !match[2]) {
    throw new Error(`invalid address ${address}`);
  }

  let col = 0;

  for (const letter of match[1].toUpperCase()) {
    col = col * 26 + (letter.charCodeAt(0) - 64);
  }

  return { row: Number(match[2]) - 1, col: col - 1 };
}

export const EXAMPLES: ExampleDescriptor[] = [
  {
    name: "plain-table",
    url: "http://localhost:5173/",
    cellSelector: ".plain-table td",
    scrollContainerSelector: ".grid-scroll",
    headerSelector: "th[data-header-col]",
    rowHeaderSelector: "th[data-header-row]",
    filledRows: 300,
    devCommand: "pnpm --filter plain-table-example dev",
    port: 5173,
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `td[data-row="${row}"][data-col="${col}"][tabindex="0"]`;
    },
  },
  {
    name: "tanstack-react",
    url: "http://localhost:5174/",
    cellSelector: ".tanstack-sheet__cell",
    scrollContainerSelector: ".tanstack-sheet",
    headerSelector: "[data-header-col]",
    rowHeaderSelector: "[data-header-row]",
    frozenPanes: {},
    totalRows: 5000,
    filledRows: 5000,
    devCommand: "pnpm --filter tanstack-react-example dev",
    port: 5174,
    capabilities: { tabTrap: true },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `[data-row="${row}"][data-col="${col}"][tabindex="0"]`;
    },
    cellAt: (row, col) => `[data-row="${row}"][data-col="${col}"]`,
  },
  {
    name: "ag-grid-js",
    url: "http://localhost:5176/",
    cellSelector: ".ag-cell",
    scrollContainerSelector: ".ag-grid-viewport, .ag-body-viewport",
    headerSelector: ".ag-header-cell",
    sortControlSelector: '.ag-header-cell[col-id="c0"]',
    totalRows: 300,
    totalCols: 20,
    filledRows: 300,
    devCommand: "pnpm --filter ag-grid-js-example dev",
    port: 5176,
    capabilities: { headerPick: "column" },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"][aria-selected="true"]`;
    },
    cellAt: (row, col) => `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"]`,
  },
  {
    name: "ag-grid-react",
    url: "http://localhost:5178/",
    cellSelector: ".ag-cell",
    scrollContainerSelector: ".ag-grid-viewport, .ag-body-viewport",
    headerSelector: ".ag-header-cell",
    sortControlSelector: '.ag-header-cell[col-id="c0"]',
    totalRows: 300,
    totalCols: 20,
    filledRows: 300,
    devCommand: "pnpm --filter ag-grid-react-example dev",
    port: 5178,
    capabilities: { headerPick: "column" },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"][aria-selected="true"]`;
    },
    cellAt: (row, col) => `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"]`,
  },
  {
    name: "ag-grid-vue",
    url: "http://localhost:5179/",
    cellSelector: ".ag-cell",
    scrollContainerSelector: ".ag-grid-viewport, .ag-body-viewport",
    headerSelector: ".ag-header-cell",
    sortControlSelector: '.ag-header-cell[col-id="c0"]',
    totalRows: 300,
    totalCols: 20,
    filledRows: 300,
    devCommand: "pnpm --filter ag-grid-vue-example dev",
    port: 5179,
    capabilities: { headerPick: "column" },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"].ag-cell-focus`;
    },
    cellAt: (row, col) => `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"]`,
  },
  {
    name: "ag-grid-angular",
    url: "http://localhost:5180/",
    cellSelector: ".ag-cell",
    scrollContainerSelector: ".ag-grid-viewport, .ag-body-viewport",
    headerSelector: ".ag-header-cell",
    sortControlSelector: '.ag-header-cell[col-id="c0"]',
    totalRows: 300,
    totalCols: 20,
    filledRows: 300,
    devCommand: "pnpm --filter ag-grid-angular-example dev",
    port: 5180,
    bootTimeoutMs: 180_000,
    capabilities: { headerPick: "column" },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"][aria-selected="true"]`;
    },
    cellAt: (row, col) => `.ag-row[row-index="${row}"] .ag-cell[col-id="c${col}"]`,
  },
  {
    name: "mui-data-grid",
    url: "http://localhost:5175/",
    cellSelector: ".MuiDataGrid-cell:not(.MuiDataGrid-cellEmpty)",
    scrollContainerSelector: ".MuiDataGrid-virtualScroller",
    headerSelector: ".MuiDataGrid-columnHeader",
    sortControlSelector: ".MuiDataGrid-columnHeader[data-field='col_0']",
    devCommand: "pnpm --filter mui-data-grid-example dev",
    port: 5175,
    capabilities: { headerPick: "column" },
    activeCellSelector: (address) => {
      const { row, col } = parseAddress(address);

      return `.MuiDataGrid-row[data-rowindex="${row}"] .MuiDataGrid-cell[data-field="col_${col}"]:focus`;
    },
    cellAt: (row, col) =>
      `.MuiDataGrid-row[data-rowindex="${row}"] .MuiDataGrid-cell[data-field="col_${col}"]`,
  },
];

export function findExample(name: string): ExampleDescriptor {
  const descriptor = EXAMPLES.find((example) => example.name === name);

  if (!descriptor) {
    throw new Error(`No example descriptor named ${name}`);
  }

  return descriptor;
}
