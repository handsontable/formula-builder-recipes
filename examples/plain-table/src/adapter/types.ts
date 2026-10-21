import type {
  CellAddress,
  CellRange,
  Direction,
  GridSelection,
  Unsubscribe,
} from "hyperformula-ui";

export interface PlainTableHost {
  getActiveCell(): CellAddress | null;
  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe;
  getCellFormula(address: CellAddress): string;
  beginEdit(address: CellAddress, seed?: string): boolean;
  selectFirstCell(): void;
  setActiveCell(address: CellAddress): void;
  setSelection(range: CellRange): void;
  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe;
  onInlineEditClose(callback: () => void): Unsubscribe;
  onSwitchToInline(callback: () => void): Unsubscribe;
  commit(value: string, direction?: Direction): void;
  cancel(): void;
  setInlineEditorVisible(visible: boolean): void;
}

export interface PlainTableAdapterOptions {
  table: HTMLTableElement;
  sheetName?: string;
  getActiveCell?: () => { row: number; col: number } | null;
  host?: PlainTableHost;
}
