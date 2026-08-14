export const CELL_SELECTOR = ".ag-cell";
export const ROW_SELECTOR = ".ag-row";
export const HEADER_SELECTOR = ".ag-header";
export const HEADER_CELL_SELECTOR = ".ag-header-cell";
export const VIEWPORT_SELECTOR = ".ag-grid-viewport, .ag-body-viewport";
export const PAGING_PANEL_SELECTOR = ".ag-paging-panel";
export const CANVAS_SELECTOR =
  ".ag-center-cols-viewport, .ag-center-cols-container, .ag-full-width-container, .ag-grid-scrolling-rows, .ag-grid-scrolling-container";
export const PINNED_ROW_CONTAINER_SELECTOR = ".ag-floating-top, .ag-floating-bottom";
export const COL_ID_ATTR = "col-id";
export const ROW_INDEX_ATTR = "row-index";
export const THEME_ROOT_SELECTOR = '.ag-styled-root[class*="ag-theme-params"]';
export const THEME_CLASS_PREFIX = "ag-theme-params";

export function cellQuery(displayIndex: number, colId: string): string {
  return `${ROW_SELECTOR}[${ROW_INDEX_ATTR}="${displayIndex}"] ${CELL_SELECTOR}[${COL_ID_ATTR}="${CSS.escape(colId)}"]`;
}

export function headerCellQuery(colId: string): string {
  return `${HEADER_CELL_SELECTOR}[${COL_ID_ATTR}="${CSS.escape(colId)}"]`;
}
