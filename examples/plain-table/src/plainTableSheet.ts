import {
  CN,
  type CellAddress,
  type CellRange,
  type Direction,
  FormulaBuilder,
  type GridSelection,
  type HyperFormulaLike,
  type PopupsOptions,
  type Unsubscribe,
  cellErrorMessage,
  formatCellValue,
  indexToColLetters,
  normalizeRange,
  parseCellInput,
  readCellText,
  resolveEditStartKey,
  setCellError,
  stepCell,
} from "hyperformula-ui";
import { PlainTableAdapter, type PlainTableHost } from "./adapter";

const ARROW_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

const SELECTION_CLASSES = [
  "sheet-table__cell--selected",
  "sheet-table__cell--in-range",
  "sheet-table__cell--range-top",
  "sheet-table__cell--range-bottom",
  "sheet-table__cell--range-left",
  "sheet-table__cell--range-right",
];

export interface SheetHyperFormulaLike extends HyperFormulaLike {
  getCellValue(addr: { sheet: number; row: number; col: number }): unknown;
  getCellSerialized?(addr: { sheet: number; row: number; col: number }): unknown;
  getCellFormula?(addr: { sheet: number; row: number; col: number }): string | undefined;
  setCellContents(addr: { sheet: number; row: number; col: number }, contents: unknown): void;
}

export interface PlainTableSheetOptions {
  table: HTMLTableElement;
  hyperformula: SheetHyperFormulaLike;
  rows: number;
  cols: number;
  sheetId?: number;
  sheetName?: string;
  formatValue?: (value: unknown) => string;
  withRowHeaders?: boolean;
  withColHeaders?: boolean;
  formulaBarContainer?: HTMLElement | string;
  popups?: PopupsOptions;
}

export class PlainTableSheet implements PlainTableHost {
  private readonly tableAdapter: PlainTableAdapter;
  private readonly builder: FormulaBuilder;
  private readonly table: HTMLTableElement;
  private readonly engine: SheetHyperFormulaLike;
  private readonly rows: number;
  private readonly cols: number;
  private readonly sheetId: number;
  private readonly sheetName: string;
  private readonly formatValue: (value: unknown) => string;
  private readonly wrapEl: HTMLElement;
  private editingCell: { row: number; col: number } | null = null;
  private selectionAnchor: { row: number; col: number } | null = { row: 0, col: 0 };
  private selectionFocus: { row: number; col: number } | null = { row: 0, col: 0 };
  private dragSelecting = false;
  private overlayHost: HTMLDivElement | null = null;
  private onDblClick = (event: MouseEvent): void => this.handleDblClick(event);
  private onSelectMouseDown = (event: MouseEvent): void => this.handleSelectMouseDown(event);
  private onSelectMouseOver = (event: MouseEvent): void => this.handleSelectMouseOver(event);
  private onSelectMouseUp = (): void => this.handleSelectMouseUp();
  private onSelectKeyDown = (event: KeyboardEvent): void => this.handleSelectKeyDown(event);
  private onEditedCellPointerDown = (event: MouseEvent): void =>
    this.handleEditedCellPointerDown(event);
  private selectionListeners = new Set<(selection: GridSelection | null) => void>();
  private editorStartListeners = new Set<
    (event: { mount: HTMLElement; seed: string; row: number; col: number }) => void
  >();
  private editorCloseListeners = new Set<() => void>();
  private switchToInlineListeners = new Set<() => void>();
  private readonly teardown: Array<() => void> = [];
  private destroyed = false;

  constructor(opts: PlainTableSheetOptions) {
    this.table = opts.table;
    this.engine = opts.hyperformula;
    this.rows = opts.rows;
    this.cols = opts.cols;
    this.sheetId = opts.sheetId ?? 0;
    this.sheetName = opts.sheetName ?? "";
    this.formatValue = opts.formatValue ?? formatCellValue;
    this.wrapEl = (this.table.parentElement ?? document.body) as HTMLElement;

    if (getComputedStyle(this.wrapEl).position === "static") {
      this.wrapEl.style.position = "relative";
    }

    this.renderGrid(opts.withRowHeaders ?? true, opts.withColHeaders ?? true);
    this.table.classList.add("sheet-table");
    this.table.tabIndex = 0;

    this.table.addEventListener("dblclick", this.onDblClick);
    this.table.addEventListener("mousedown", this.onSelectMouseDown);
    this.table.addEventListener("mouseover", this.onSelectMouseOver);
    this.table.addEventListener("keydown", this.onSelectKeyDown);
    this.table.addEventListener("mousedown", this.onEditedCellPointerDown, { capture: true });
    window.addEventListener("mouseup", this.onSelectMouseUp);
    this.teardown.push(() => {
      this.table.removeEventListener("dblclick", this.onDblClick);
      this.table.removeEventListener("mousedown", this.onSelectMouseDown);
      this.table.removeEventListener("mouseover", this.onSelectMouseOver);
      this.table.removeEventListener("keydown", this.onSelectKeyDown);
      this.table.removeEventListener("mousedown", this.onEditedCellPointerDown, {
        capture: true,
      });
      window.removeEventListener("mouseup", this.onSelectMouseUp);
    });
    this.applySelectionClass();

    this.tableAdapter = new PlainTableAdapter({
      table: opts.table,
      sheetName: this.sheetName,
      host: this,
      getActiveCell: () => (this.selectionAnchor ? { ...this.selectionAnchor } : null),
    });

    this.builder = new FormulaBuilder({
      rootEl: this.wrapEl,
      adapter: this.tableAdapter,
      hyperformula: opts.hyperformula,
      ...(opts.formulaBarContainer !== undefined && {
        formulaBarContainer: opts.formulaBarContainer,
      }),
      ...(opts.popups !== undefined && { popups: opts.popups }),
    });
  }

  private handleEditedCellPointerDown(event: MouseEvent): void {
    if (!this.editingCell) {
      return;
    }

    const cellEl = (event.target as HTMLElement | null)?.closest<HTMLTableCellElement>(
      "td[data-row][data-col]",
    );

    if (!cellEl) {
      return;
    }

    const row = Number.parseInt(cellEl.dataset.row ?? "0", 10);
    const col = Number.parseInt(cellEl.dataset.col ?? "0", 10);

    if (row === this.editingCell.row && col === this.editingCell.col) {
      event.preventDefault();
      event.stopPropagation();

      for (const listener of this.switchToInlineListeners) {
        listener();
      }
    }
  }

  private currentSelection(): GridSelection | null {
    if (!this.selectionAnchor || !this.selectionFocus) {
      return null;
    }

    const anchor = { sheet: this.sheetName, ...this.selectionAnchor };
    const focus = { sheet: this.sheetName, ...this.selectionFocus };

    return { active: anchor, range: normalizeRange(anchor, focus) };
  }

  private setSelectionRange(
    anchor: { row: number; col: number },
    focus: { row: number; col: number },
  ): void {
    const unchanged =
      this.selectionAnchor?.row === anchor.row &&
      this.selectionAnchor?.col === anchor.col &&
      this.selectionFocus?.row === focus.row &&
      this.selectionFocus?.col === focus.col;

    if (unchanged) {
      return;
    }

    this.selectionAnchor = { ...anchor };
    this.selectionFocus = { ...focus };
    this.applySelectionClass();

    const selection = this.currentSelection();

    for (const listener of this.selectionListeners) {
      listener(selection);
    }
  }

  private applySelectionClass(): void {
    for (const el of this.table.querySelectorAll<HTMLTableCellElement>(
      SELECTION_CLASSES.map((name) => `.${name}`).join(", "),
    )) {
      el.classList.remove(...SELECTION_CLASSES);
      el.tabIndex = -1;
      el.removeAttribute("aria-selected");
    }

    const selection = this.currentSelection();

    if (!selection) {
      return;
    }

    const { start, end } = selection.range;

    for (let row = start.row; row <= end.row; row++) {
      for (let col = start.col; col <= end.col; col++) {
        const cellEl = this.findTd(row, col);

        if (!cellEl) {
          continue;
        }

        cellEl.classList.add("sheet-table__cell--in-range");
        cellEl.classList.toggle("sheet-table__cell--range-top", row === start.row);
        cellEl.classList.toggle("sheet-table__cell--range-bottom", row === end.row);
        cellEl.classList.toggle("sheet-table__cell--range-left", col === start.col);
        cellEl.classList.toggle("sheet-table__cell--range-right", col === end.col);
      }
    }

    const activeEl = this.findTd(selection.active.row, selection.active.col);

    if (activeEl) {
      activeEl.classList.add("sheet-table__cell--selected");
      activeEl.tabIndex = 0;
      activeEl.setAttribute("aria-selected", "true");
    }
  }

  private focusSelectedCell(): void {
    const selection = this.currentSelection();

    if (selection) {
      this.findTd(selection.active.row, selection.active.col)?.focus();
    }
  }

  private findTd(row: number, col: number): HTMLTableCellElement | null {
    return this.table.querySelector<HTMLTableCellElement>(
      `td[data-row="${row}"][data-col="${col}"]`,
    );
  }

  private rawCellText(row: number, col: number): string {
    return readCellText(this.engine, { sheet: this.sheetId, row, col });
  }

  private handleDblClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest(`.${CN.editor}`)) {
      return;
    }

    const cellEl = (event.target as HTMLElement).closest<HTMLTableCellElement>(
      "td[data-row][data-col]",
    );

    if (!cellEl) {
      return;
    }

    const row = Number.parseInt(cellEl.dataset.row ?? "0", 10);
    const col = Number.parseInt(cellEl.dataset.col ?? "0", 10);

    this.openEditor(row, col);
  }

  private setCellRaw(row: number, col: number, raw: string): void {
    this.engine.setCellContents({ sheet: this.sheetId, row, col }, [[parseCellInput(raw)]]);
  }

  private renderGrid(withRowHeaders: boolean, withColHeaders: boolean): void {
    while (this.table.firstChild) {
      this.table.removeChild(this.table.firstChild);
    }

    if (withColHeaders) {
      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");

      if (withRowHeaders) {
        headerRow.appendChild(document.createElement("th"));
      }

      for (let col = 0; col < this.cols; col++) {
        const th = document.createElement("th");

        th.dataset.headerCol = String(col);
        th.textContent = indexToColLetters(col);
        th.scope = "col";
        headerRow.appendChild(th);
      }

      thead.appendChild(headerRow);
      this.table.appendChild(thead);
    }

    const tbody = document.createElement("tbody");

    for (let row = 0; row < this.rows; row++) {
      const tr = document.createElement("tr");

      if (withRowHeaders) {
        const rh = document.createElement("th");

        rh.dataset.headerRow = String(row);
        rh.textContent = String(row + 1);
        rh.className = "plain-table__rowhead";
        rh.scope = "row";
        tr.appendChild(rh);
      }

      for (let col = 0; col < this.cols; col++) {
        const td = document.createElement("td");

        td.dataset.row = String(row);
        td.dataset.col = String(col);
        td.tabIndex = -1;
        tr.appendChild(td);
      }

      tbody.appendChild(tr);
    }

    this.table.appendChild(tbody);
    this.renderAll();
  }

  private cellFromEvent(event: MouseEvent): { row: number; col: number } | null {
    if ((event.target as HTMLElement).closest(`.${CN.editor}`)) {
      return null;
    }

    const cellEl = (event.target as HTMLElement).closest<HTMLTableCellElement>(
      "td[data-row][data-col]",
    );

    if (!cellEl) {
      return null;
    }

    return {
      row: Number.parseInt(cellEl.dataset.row ?? "0", 10),
      col: Number.parseInt(cellEl.dataset.col ?? "0", 10),
    };
  }

  private handleSelectMouseDown(event: MouseEvent): void {
    if (this.editingCell || event.metaKey || event.ctrlKey || event.button !== 0) {
      return;
    }

    const cell = this.cellFromEvent(event);

    if (!cell) {
      return;
    }

    if (event.shiftKey && this.selectionAnchor) {
      this.setSelectionRange(this.selectionAnchor, cell);
    } else {
      this.setSelectionRange(cell, cell);
    }

    this.dragSelecting = true;
    this.focusSelectedCell();
  }

  private handleSelectMouseOver(event: MouseEvent): void {
    if (!this.dragSelecting || this.editingCell || !this.selectionAnchor) {
      return;
    }

    const cell = this.cellFromEvent(event);

    if (cell) {
      this.setSelectionRange(this.selectionAnchor, cell);
    }
  }

  private handleSelectMouseUp(): void {
    this.dragSelecting = false;
  }

  private handleSelectKeyDown(event: KeyboardEvent): void {
    if (this.editingCell || !this.selectionAnchor || !this.selectionFocus) {
      return;
    }

    const editStart = resolveEditStartKey(event);

    if (editStart) {
      event.preventDefault();
      this.openEditor(this.selectionAnchor.row, this.selectionAnchor.col, editStart.seed);

      return;
    }

    const direction = ARROW_DIRECTIONS[event.key];

    if (!direction) {
      return;
    }

    event.preventDefault();

    const gridSize = { rows: this.rows, cols: this.cols };
    const jumpToEdge = event.metaKey || event.ctrlKey;

    if (event.shiftKey) {
      const from = { sheet: this.sheetName, ...this.selectionFocus };
      const focus = jumpToEdge
        ? this.tableAdapter.getDataEdge(from, direction)
        : stepCell(from, direction, gridSize);

      this.setSelectionRange(this.selectionAnchor, { row: focus.row, col: focus.col });

      if (jumpToEdge) {
        this.findTd(focus.row, focus.col)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    } else {
      const from = { sheet: this.sheetName, ...this.selectionAnchor };
      const next = jumpToEdge
        ? this.tableAdapter.getDataEdge(from, direction)
        : stepCell(from, direction, gridSize);

      this.setSelected(next.row, next.col);
    }

    this.focusSelectedCell();
  }

  getCellFormula(address: CellAddress): string {
    return this.rawCellText(address.row, address.col);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    this.closeEditor(false);

    for (const dispose of this.teardown) {
      dispose();
    }

    this.teardown.length = 0;
    this.selectionListeners.clear();
    this.editorStartListeners.clear();
    this.editorCloseListeners.clear();
    this.switchToInlineListeners.clear();
    this.builder.destroy();
    this.tableAdapter.destroy();
  }

  getSelected(): { row: number; col: number } | null {
    return this.selectionAnchor ? { ...this.selectionAnchor } : null;
  }

  setSelected(row: number, col: number): void {
    this.setSelectionRange({ row, col }, { row, col });
  }

  setSelection(range: CellRange): void {
    this.setSelectionRange(
      { row: range.start.row, col: range.start.col },
      { row: range.end.row, col: range.end.col },
    );
  }

  selectFirstCell(): void {
    this.setSelected(0, 0);
  }

  setActiveCell(address: CellAddress): void {
    this.setSelected(address.row, address.col);
    this.focusSelectedCell();
  }

  onEditorClose(callback: () => void): () => void {
    this.editorCloseListeners.add(callback);

    return () => this.editorCloseListeners.delete(callback);
  }

  onInlineEditClose(callback: () => void): Unsubscribe {
    return this.onEditorClose(callback);
  }

  setInlineEditorVisible(visible: boolean): void {
    if (this.overlayHost) {
      this.overlayHost.hidden = !visible;
    }
  }

  getActiveCell(): CellAddress | null {
    if (!this.selectionAnchor) {
      return null;
    }

    const { row, col } = this.selectionAnchor;

    return { sheet: this.sheetName, row, col };
  }

  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    this.selectionListeners.add(callback);

    return () => this.selectionListeners.delete(callback);
  }

  commit(value: string, direction?: Direction): void {
    if (!this.editingCell) {
      return;
    }

    const { row, col } = this.editingCell;

    this.setCellRaw(row, col, value);
    this.closeEditor(false);
    this.renderAll();

    if (direction) {
      const next = stepCell({ sheet: this.sheetName, row, col }, direction, {
        rows: this.rows,
        cols: this.cols,
      });

      this.setSelected(next.row, next.col);
    }

    this.focusSelectedCell();
  }

  cancel(): void {
    this.closeEditor(false);
    this.focusSelectedCell();
  }

  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    const wrapped = (event: {
      mount: HTMLElement;
      seed: string;
      row: number;
      col: number;
    }): void => {
      callback(event.mount, event.seed);
    };

    this.editorStartListeners.add(wrapped);

    return () => this.editorStartListeners.delete(wrapped);
  }

  onSwitchToInline(callback: () => void): Unsubscribe {
    this.switchToInlineListeners.add(callback);

    return () => this.switchToInlineListeners.delete(callback);
  }
  renderAll(): void {
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        this.renderCell(row, col);
      }
    }
  }

  renderCell(row: number, col: number): void {
    const td = this.findTd(row, col);

    if (!td) {
      return;
    }

    if (this.editingCell && this.editingCell.row === row && this.editingCell.col === col) {
      return;
    }

    const value = this.engine.getCellValue({ sheet: this.sheetId, row, col });

    td.textContent = this.formatValue(value);
    setCellError(td, cellErrorMessage(value));
  }

  beginEdit(address: CellAddress, seed?: string): boolean {
    this.openEditor(address.row, address.col, seed);

    return this.editingCell !== null;
  }

  openEditor(row: number, col: number, seedOverride?: string): void {
    if (this.editingCell && this.editingCell.row === row && this.editingCell.col === col) {
      return;
    }

    if (this.editingCell) {
      this.closeEditor(false);
    }

    const td = this.findTd(row, col);

    if (!td) {
      return;
    }

    td.classList.add("sheet-table__cell--hidden");

    const wrapRect = this.wrapEl.getBoundingClientRect();
    const cellRect = td.getBoundingClientRect();

    this.overlayHost = document.createElement("div");
    this.overlayHost.className = "sheet-overlay";
    this.overlayHost.style.position = "absolute";
    this.overlayHost.style.left = `${cellRect.left - wrapRect.left + this.wrapEl.scrollLeft}px`;
    this.overlayHost.style.top = `${cellRect.top - wrapRect.top + this.wrapEl.scrollTop}px`;
    this.overlayHost.style.minWidth = `${cellRect.width}px`;
    this.overlayHost.style.height = `${cellRect.height}px`;
    this.overlayHost.style.zIndex = "20";
    this.wrapEl.appendChild(this.overlayHost);

    this.editingCell = { row, col };
    this.setSelected(row, col);
    this.tableAdapter.enterRefSelectionMode();

    const seed = seedOverride ?? this.rawCellText(row, col);

    for (const listener of this.editorStartListeners) {
      listener({ mount: this.overlayHost, seed, row, col });
    }
  }

  closeEditor(_commit: boolean): void {
    const cell = this.editingCell;

    for (const listener of this.editorCloseListeners) {
      listener();
    }

    this.overlayHost?.remove();
    this.overlayHost = null;
    this.tableAdapter.exitRefSelectionMode();
    this.tableAdapter.setHighlights([]);
    this.editingCell = null;

    if (cell) {
      const td = this.findTd(cell.row, cell.col);

      td?.classList.remove("sheet-table__cell--hidden");
      this.renderCell(cell.row, cell.col);
    }

    this.applySelectionClass();
  }
}
