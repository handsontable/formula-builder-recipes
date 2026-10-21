import type { HyperFormulaLike, Unsubscribe } from "hyperformula-ui";
import type { ReactNode } from "react";
import type { GridStateReader } from "./bridge/gridStateReader";

export type MuiRowId = string | number;

export interface PageRange {
  firstRowIndex: number;
  lastRowIndex: number;
}

export interface VisualCell {
  rowIndex: number;
  colIndex: number;
}

export type MuiGridEventName =
  | "cellMouseDown"
  | "cellMouseOver"
  | "cellFocusIn"
  | "columnHeaderOver"
  | "scrollPositionChange"
  | "renderedRowsIntervalChange"
  | "columnResize"
  | "sortedRowsSet"
  | "filteredRowsSet"
  | "paginationModelChange"
  | "columnVisibilityModelChange"
  | "columnOrderChange"
  | "columnIndexChange"
  | "rowsSet"
  | "densityChange"
  | "debouncedResize";

export interface MuiGridMethods {
  subscribeEvent(
    name: MuiGridEventName,
    handler: (params: unknown, event?: unknown) => void,
  ): () => void;
  setCellFocus(id: MuiRowId, field: string): void;
  scrollToIndexes(target: { rowIndex?: number; colIndex?: number }): void;
  stopCellEditMode(params: { id: MuiRowId; field: string; ignoreModifications?: boolean }): void;
  rootElementRef?: { current: HTMLElement | null };
}

export interface MuiVisibleColumnLike {
  field: string;
  computedWidth: number;
}

export interface MuiGridStateLike {
  sorting: { sortedRows: MuiRowId[] };
  visibleRowsLookup: Record<MuiRowId, boolean>;
  rowsMeta: { positions: number[]; currentPageTotalHeight: number };
  dimensions: { rowHeight: number };
  pagination: { paginationModel: { page: number; pageSize: number } };
  focus: { cell: { id: MuiRowId; field: string } | null };
}

export interface MuiGridApiLike extends MuiGridMethods {
  state: MuiGridStateLike;
  getAllRowIds(): MuiRowId[];
  getVisibleColumns(): MuiVisibleColumnLike[];
}

export interface MuiApiRef {
  current: MuiGridApiLike | null;
}

export interface MuiColDefLike {
  field: string;
  editable?: boolean;
  renderCell?: unknown;
  renderEditCell?: unknown;
}

export interface MuiCellId {
  id: MuiRowId;
  field: string;
}

export type MuiCellParamsLike = MuiCellId;

export interface MuiCellEditStartParamsLike extends MuiCellId {
  reason?: string;
}

export interface MuiEventLike {
  defaultMuiPrevented?: boolean;
  key?: unknown;
  preventDefault?: () => void;
}

export interface MuiGridProps {
  onCellEditStart: (params: MuiCellEditStartParamsLike, event: MuiEventLike) => void;
  onCellEditStop: (params: MuiCellParamsLike, event: MuiEventLike) => void;
  onCellDoubleClick: (params: MuiCellParamsLike) => void;
}

export interface MuiThemeLike {
  palette: {
    mode: "light" | "dark";
    primary: { main: string };
    text: { primary: string };
    background: { paper: string };
    DataGrid?: { bg?: string };
    divider: string;
    action: { hover: string };
    common: { black: string };
  };
  shape: { borderRadius: number | string };
  typography: { fontFamily?: string | undefined; fontSize: number };
}

export interface MuiInjectedColDef {
  editable: boolean;
  renderCell: (params: MuiCellParamsLike) => ReactNode;
  renderEditCell?: (params: MuiCellParamsLike) => ReactNode;
}

export interface HyperFormulaForMui extends HyperFormulaLike {
  getCellValue(addr: { sheet: number; row: number; col: number }): unknown;
  getCellFormula?(addr: { sheet: number; row: number; col: number }): string | undefined;
  getCellSerialized?(addr: { sheet: number; row: number; col: number }): unknown;
  setCellContents(addr: { sheet: number; row: number; col: number }, contents: unknown): void;
}

export interface MuiDataGridAdapterOptions {
  container: HTMLElement;
  api: { current: MuiGridMethods | null };
  state: GridStateReader;
  hyperformula: HyperFormulaForMui;
  hfColumnFields: string[];
  isColumnEditable: (field: string) => boolean;
  sheetName?: string;
  selection?: MuiSelectionController;
}

export interface MuiGridSelection {
  anchor: MuiCellId;
  focus: MuiCellId;
}

export interface MuiSelectionController {
  getSelection(): MuiGridSelection | null;
  setSelection(selection: MuiGridSelection): void;
  onSelectionChange(callback: (selection: MuiGridSelection | null) => void): Unsubscribe;
  setGestureGuard?(active: boolean): void;
}
