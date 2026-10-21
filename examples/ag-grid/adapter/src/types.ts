import type { GridApi, IRowNode } from "ag-grid-community";
import type { HyperFormulaLike } from "hyperformula-ui";

export interface HyperFormulaForAg extends HyperFormulaLike {
  getCellValue(addr: { sheet: number; row: number; col: number }): unknown;
  getCellSerialized?(addr: { sheet: number; row: number; col: number }): unknown;
  getCellFormula?(addr: { sheet: number; row: number; col: number }): string | undefined;
  setCellContents(addr: { sheet: number; row: number; col: number }, contents: unknown): unknown;
}

export interface AgGridAdapterOptions {
  gridApi: GridApi;
  container: HTMLElement;
  hyperformula: HyperFormulaForAg;
  sheetName?: string;
  hfColForColId?: (colId: string) => number | null;
  colIdForHfCol?: (hfCol: number) => string;
  rowIdForHfRow?: (hfRow: number) => string;
  hfRowOfNode?: (node: IRowNode) => number | null;
  readOnly?: () => boolean;
  onMappingMiss?: (context: string) => void;
}
