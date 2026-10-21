import type { CellFocusedEvent, GridApi, IRowNode } from "ag-grid-community";
import type {
  CellAddress,
  CellPickListener,
  CellRange,
  Direction,
  GridSelection,
  GridSize,
  HeaderAxis,
  HeaderPickListener,
  IGridAdapter,
  OutsideCellClickListener,
  OutsideClickCommitMode,
  RangeHighlight,
  RangePickListener,
  RefSelectionColorResolver,
  Unsubscribe,
} from "hyperformula-ui";
import {
  EPHEMERAL_COLOR,
  EventManager,
  HeaderDragTracker,
  ListenerSet,
  PickEmitter,
  RangeDragTracker,
  expandHeaderSpan,
  findDataEdge,
  parseCellInput,
  readCellText,
  stepCell,
} from "hyperformula-ui";
import {
  CELL_SELECTOR,
  COL_ID_ATTR,
  HEADER_CELL_SELECTOR,
  THEME_CLASS_PREFIX,
  THEME_ROOT_SELECTOR,
  VIEWPORT_SELECTOR,
  cellQuery,
} from "./agSelectors";
import { AgIndexMapping, resolveSheetId } from "./bridge";
import {
  AgGridDomAdapter,
  classifyGridTarget,
  createEditorOverlay,
  positionEditorOverlay,
} from "./dom";
import type { FormulaEditorHost } from "./formulaCellEditor";
import type { AgGridAdapterOptions, HyperFormulaForAg } from "./types";

interface EditingSession {
  row: number;
  col: number;
  overlay: HTMLDivElement;
  inlineVisible: boolean;
  nativeStopped: boolean;
}

export function defaultHfColForColId(colId: string): number | null {
  const match = /^c(\d+)$/.exec(colId);

  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

export function defaultHfRowOfNode(node: IRowNode): number | null {
  const data = node.data as { hfRow?: number } | undefined;

  return data?.hfRow ?? null;
}

export class AgGridAdapter implements IGridAdapter, FormulaEditorHost {
  readonly outsideClickCommitMode: OutsideClickCommitMode = "emitted";

  private readonly gridApi: GridApi;
  private readonly container: HTMLElement;
  private readonly engine: HyperFormulaForAg;
  private readonly sheetId: number;
  private readonly mapping: AgIndexMapping;
  private readonly domAdapter: AgGridDomAdapter;
  private readonly events = new EventManager();
  private readonly isReadOnly: () => boolean;
  private readonly onMappingMiss: (context: string) => void;

  private selectedCell: { row: number; col: number } | null = null;
  private editing: EditingSession | null = null;
  private suppressCloseOnDestroy = false;
  private destroyed = false;
  private cachedRowCount: number | null = null;

  private refColorResolver: RefSelectionColorResolver | null = null;
  private refPickEligible: (() => boolean) | null = null;
  private savedSuppressCellFocus: boolean | null = null;

  private readonly pickEmitter = new PickEmitter();
  private readonly dragScope = this.events.createScope("drag-tracking");
  private readonly pickTracker = new RangeDragTracker({
    getScrollElement: () => this.scrollElement(),
    getCellAddressAt: (x, y) => this.getCellAddressAt(x, y),
    onPreview: (range, append) =>
      this.domAdapter.highlightRange(
        range,
        this.refColorResolver?.(range, append) ?? EPHEMERAL_COLOR,
      ),
    onDragEnd: () => {
      this.domAdapter.clearEphemeralHighlight();
      this.dragScope.deactivate();
    },
    onDropCell: (pick) => this.pickEmitter.emitCell(pick),
    onDropRange: (pick) => this.pickEmitter.emitRange(pick),
  });

  private readonly headerTracker = new HeaderDragTracker({
    sheet: "",
    onPreview: (pick) => {
      const expanded = expandHeaderSpan(pick, this.getGridSize());

      this.domAdapter.highlightRange(
        expanded,
        this.refColorResolver?.(expanded, pick.append, pick.axis) ?? EPHEMERAL_COLOR,
      );
    },
    onDrop: (pick) => this.pickEmitter.emitHeader(pick),
    onDragEnd: () => {
      this.domAdapter.clearEphemeralHighlight();
      this.dragScope.deactivate();
    },
  });

  private readonly selectionListeners = new ListenerSet<[GridSelection]>();
  private readonly editorStartListeners = new ListenerSet<[{ mount: HTMLElement; seed: string }]>();
  private readonly editorCloseListeners = new ListenerSet();
  private readonly switchToInlineListeners = new ListenerSet();

  private readonly onCellFocused = (event: CellFocusedEvent): void => this.handleCellFocused(event);
  private readonly onBodyScroll = (): void => this.repositionEditor();
  private readonly onRowModelChanged = (): void => {
    this.cachedRowCount = null;
  };
  private readonly onEditorKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
  };

  private pointerRouted = false;
  private outsideEmittedOnPointerDown = false;

  private readonly onGridPointerDownCapture = (event: PointerEvent): void => {
    this.outsideEmittedOnPointerDown = false;
    this.pointerRouted = this.routeGridPointerDown(event, true, true);
  };

  private readonly onGridMouseDownCapture = (event: MouseEvent): void => {
    if (this.pointerRouted) {
      this.pointerRouted = false;
      event.preventDefault();
      event.stopImmediatePropagation();

      return;
    }

    if (this.outsideEmittedOnPointerDown) {
      this.outsideEmittedOnPointerDown = false;

      return;
    }

    this.routeGridPointerDown(event, true);
  };

  private readonly onGridClickCapture = (event: MouseEvent): void => {
    if (!this.editing) {
      return;
    }

    const target = classifyGridTarget(event.target, this.container);

    if (target.kind === "cell" || target.kind === "header" || target.kind === "canvas") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  private readonly onDocMouseMove = (event: MouseEvent): void => this.handleDocMouseMove(event);
  private readonly onDocMouseUp = (): void => {
    if (this.headerTracker.isActive()) {
      this.headerTracker.finish();

      return;
    }

    this.pickTracker.finish();
  };
  private readonly onWindowBlur = (): void => {
    if (this.headerTracker.isActive()) {
      this.headerTracker.finish();
    }

    if (this.pickTracker.isActive()) {
      this.pickTracker.finish();
    }
  };

  constructor(opts: AgGridAdapterOptions) {
    this.gridApi = opts.gridApi;
    this.container = opts.container;
    this.engine = opts.hyperformula;
    this.sheetId = resolveSheetId(opts.hyperformula, opts.sheetName);
    this.isReadOnly = opts.readOnly ?? (() => false);
    this.onMappingMiss =
      opts.onMappingMiss ??
      ((context: string): void => console.warn("[hfe-ag] mapping miss:", context));

    const rowIdForHfRow = opts.rowIdForHfRow ?? ((hfRow: number): string => String(hfRow));

    this.mapping = new AgIndexMapping({
      gridApi: this.gridApi,
      hfColForColId: opts.hfColForColId ?? defaultHfColForColId,
      colIdForHfCol: opts.colIdForHfCol ?? ((hfCol: number): string => `c${hfCol}`),
      rowIdForHfRow,
      hfRowOfNode: opts.hfRowOfNode ?? defaultHfRowOfNode,
    });

    this.domAdapter = new AgGridDomAdapter({
      container: this.container,
      sheet: "",
      resolveCell: (cellEl) => this.mapping.resolveCell(cellEl),
      resolveCells: (cellEls) => this.mapping.resolveCells(cellEls),
      getScrollElement: () => this.scrollElement(),
      getViewportElement: () => this.scrollElement(),
      resolveHeader: (headerEl) => this.resolveHeader(headerEl),
      getGridSize: () => this.getGridSize(),
      colIdForHfCol: (col) => this.mapping.colIdForHfCol(col),
    });

    this.gridApi.addEventListener("cellFocused", this.onCellFocused);
    this.gridApi.addEventListener("bodyScroll", this.onBodyScroll);
    this.gridApi.addEventListener("modelUpdated", this.onRowModelChanged);
    this.gridApi.addEventListener("rowDataUpdated", this.onRowModelChanged);

    const interceptScope = this.events.createScope("host-bindings");

    interceptScope.listen(document, "pointerdown", this.onGridPointerDownCapture, {
      capture: true,
    });
    interceptScope.listen(document, "mousedown", this.onGridMouseDownCapture, {
      capture: true,
    });
    interceptScope.listen(document, "click", this.onGridClickCapture, { capture: true });
    interceptScope.listen(document, "dblclick", this.onGridClickCapture, { capture: true });
    interceptScope.listen(window, "blur", this.onWindowBlur);
    interceptScope.add({ dispose: () => this.pickTracker.cancel() });
    interceptScope.add({ dispose: () => this.headerTracker.cancel() });
    interceptScope.activate();

    this.dragScope.listen(document, "mousemove", this.onDocMouseMove);
    this.dragScope.listen(document, "mouseup", this.onDocMouseUp);
    this.dragScope.listen(document, "pointermove", this.onDocMouseMove);
    this.dragScope.listen(document, "pointerup", this.onDocMouseUp);
  }

  private scrollElement(): HTMLElement | null {
    return this.container.querySelector<HTMLElement>(VIEWPORT_SELECTOR);
  }

  private resolveHeader(headerEl: HTMLElement): { axis: HeaderAxis; index: number } | null {
    const colId = headerEl.getAttribute(COL_ID_ATTR);

    if (!colId) {
      return null;
    }

    const col = this.mapping.hfColFor(colId);

    return col === null || col < 0 ? null : { axis: "column", index: col };
  }

  get themeClassName(): string | undefined {
    const scoped =
      this.container.closest(THEME_ROOT_SELECTOR) ??
      this.container.querySelector(THEME_ROOT_SELECTOR);

    return scoped
      ? [...scoped.classList].find((name) => name.startsWith(THEME_CLASS_PREFIX))
      : undefined;
  }

  private handleCellFocused(event: CellFocusedEvent): void {
    if (
      this.editing ||
      event.rowIndex === null ||
      event.rowIndex === undefined ||
      event.rowPinned
    ) {
      return;
    }

    const column = event.column;

    if (!column || typeof column === "string") {
      return;
    }

    const hfCol = this.mapping.hfColFor(column.getColId());
    const hfRow = this.mapping.hfRowForDisplayIndex(event.rowIndex);

    if (hfCol === null || hfRow === null) {
      return;
    }

    this.setSelected(hfRow, hfCol);
  }

  private routeGridPointerDown(
    event: MouseEvent,
    allowPreventDefault: boolean,
    latchOutsideEmit = false,
  ): boolean {
    if (!this.editing) {
      return false;
    }

    const target = classifyGridTarget(event.target, this.container);

    if (target.kind === "outside" || target.kind === "editor") {
      return false;
    }

    const swallow = (): void => {
      if (allowPreventDefault) {
        event.preventDefault();
      }

      event.stopImmediatePropagation();
    };

    if (target.kind === "header") {
      swallow();

      const headerEl =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(HEADER_CELL_SELECTOR)
          : null;
      const header = headerEl ? this.resolveHeader(headerEl) : null;
      const eligible = this.refPickEligible ? this.refPickEligible() : true;

      if (header && this.domAdapter.isRefSelectionActive() && eligible) {
        this.headerTracker.begin(header.axis, header.index, event.metaKey || event.ctrlKey);
        this.dragScope.activate();
      }

      return true;
    }

    if (target.kind === "canvas") {
      swallow();
      this.pickEmitter.emitOutsideCellClick({
        sheet: "",
        row: this.editing.row,
        col: this.editing.col,
      });

      return true;
    }

    if (target.kind === "paging") {
      this.outsideEmittedOnPointerDown = latchOutsideEmit;
      this.pickEmitter.emitOutsideCellClick({
        sheet: "",
        row: this.editing.row,
        col: this.editing.col,
      });

      return false;
    }

    if (target.kind === "chrome") {
      return false;
    }

    const cell = target.cellEl ? this.mapping.resolveCell(target.cellEl) : null;

    if (!cell) {
      this.outsideEmittedOnPointerDown = latchOutsideEmit;
      this.pickEmitter.emitOutsideCellClick({
        sheet: "",
        row: this.editing.row,
        col: this.editing.col,
      });

      return false;
    }

    swallow();

    if (cell.row === this.editing.row && cell.col === this.editing.col) {
      this.switchToInlineListeners.emit();

      return true;
    }

    const address: CellAddress = { sheet: "", row: cell.row, col: cell.col };
    const eligible = this.refPickEligible ? this.refPickEligible() : true;

    if (this.domAdapter.isRefSelectionActive() && eligible) {
      this.pickTracker.begin(address, event.metaKey || event.ctrlKey);
      this.dragScope.activate();

      return true;
    }

    this.pickEmitter.emitOutsideCellClick(address);

    return true;
  }

  private handleDocMouseMove(event: MouseEvent): void {
    if (this.headerTracker.isActive()) {
      this.handleHeaderDocMouseMove(event);

      return;
    }

    if (!this.pickTracker.isActive()) {
      return;
    }

    if (event.buttons === 0) {
      this.pickTracker.finish();

      return;
    }

    this.pickTracker.updateAutoScroll(event.clientX, event.clientY);

    const address = this.getCellAddressAt(event.clientX, event.clientY);

    if (address) {
      this.pickTracker.extendTo(address);
    }
  }

  private handleHeaderDocMouseMove(event: MouseEvent): void {
    if (event.buttons === 0) {
      this.headerTracker.finish();

      return;
    }

    const target = document.elementFromPoint(event.clientX, event.clientY);
    const headerEl =
      target instanceof Element ? target.closest<HTMLElement>(HEADER_CELL_SELECTOR) : null;

    if (headerEl) {
      const header = this.resolveHeader(headerEl);

      if (header) {
        this.headerTracker.extendTo(header.axis, header.index);
      }

      return;
    }

    const cellEl = target instanceof Element ? target.closest<HTMLElement>(CELL_SELECTOR) : null;
    const cell = cellEl ? this.mapping.resolveCell(cellEl) : null;

    if (cell) {
      this.headerTracker.extendTo("column", cell.col);
    }
  }

  private setSelected(row: number, col: number): void {
    if (this.selectedCell?.row === row && this.selectedCell.col === col) {
      return;
    }

    this.selectedCell = { row, col };

    const active: CellAddress = { sheet: "", col, row };

    this.selectionListeners.emit({ active, range: { start: active, end: active } });
  }

  private focusCell(address: CellAddress): void {
    const displayIndex = this.mapping.displayIndexForHfRow(address.row);

    if (displayIndex !== null) {
      this.gridApi.setFocusedCell(displayIndex, this.mapping.colIdForHfCol(address.col));
    }
  }

  isEditingBlocked(): boolean {
    return this.isReadOnly();
  }

  handleEditorStarted(
    cell: HTMLElement,
    eventKey: string | null,
    displayRowIndex: number | null,
    colId: string,
  ): void {
    if (this.editing) {
      this.teardownEditing();
    }

    const hfCol = this.mapping.hfColFor(colId);
    const hfRow =
      displayRowIndex === null ? null : this.mapping.hfRowForDisplayIndex(displayRowIndex);

    if (hfCol === null || hfRow === null) {
      this.onMappingMiss(`handleEditorStarted: colId=${colId} displayRowIndex=${displayRowIndex}`);
      this.gridApi.stopEditing(true);

      return;
    }

    const overlay = createEditorOverlay(this.domAdapter.editorLayer(), cell);

    overlay.addEventListener("keydown", this.onEditorKeyDown);
    this.editing = { row: hfRow, col: hfCol, overlay, inlineVisible: true, nativeStopped: false };
    this.setSelected(hfRow, hfCol);

    const seed = this.resolveSeed(eventKey, hfRow, hfCol);

    this.editorStartListeners.emit({ mount: overlay, seed });
    this.centerEditorText(overlay);
    this.focusEditor(overlay);
  }

  private centerEditorText(overlay: HTMLElement): void {
    const editorEl = overlay.querySelector<HTMLElement>(".hfe-editor");
    const line = overlay.querySelector<HTMLElement>(".hfe-overlay");

    if (!editorEl || !line) {
      return;
    }

    const style = getComputedStyle(editorEl);
    const border =
      Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
    const lineStyle = getComputedStyle(line);
    const linePadding =
      (Number.parseFloat(lineStyle.paddingTop) || 0) +
      (Number.parseFloat(lineStyle.paddingBottom) || 0);
    const lineContentHeight = line.offsetHeight - linePadding;
    const pad = Math.max(0, (overlay.offsetHeight - border - lineContentHeight) / 2);

    overlay.style.setProperty("--hfe-ag-pad-y", `${pad}px`);
  }

  private focusEditor(overlay: HTMLElement): void {
    const input = overlay.querySelector<HTMLTextAreaElement>("textarea");

    if (input && typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (this.editing?.overlay === overlay) {
          input.focus();
        }
      });
    }
  }

  private findCellElement(row: number, col: number): HTMLElement | null {
    const displayIndex = this.mapping.displayIndexForHfRow(row);

    if (displayIndex === null) {
      return null;
    }

    const colId = this.mapping.colIdForHfCol(col);

    return this.container.querySelector<HTMLElement>(cellQuery(displayIndex, colId));
  }

  private repositionEditor(): void {
    if (!this.editing?.inlineVisible) {
      return;
    }

    const cell = this.findCellElement(this.editing.row, this.editing.col);

    if (cell) {
      this.editing.overlay.hidden = false;
      positionEditorOverlay(this.editing.overlay, this.domAdapter.editorLayer(), cell);

      return;
    }

    this.editing.overlay.hidden = true;
  }

  handleEditorDestroyed(): void {
    if (this.suppressCloseOnDestroy) {
      this.suppressCloseOnDestroy = false;

      return;
    }

    this.teardownEditing();
  }

  private teardownEditing(): void {
    if (!this.editing) {
      return;
    }

    this.editing.overlay.removeEventListener("keydown", this.onEditorKeyDown);
    this.editing.overlay.remove();
    this.editing = null;
    this.editorCloseListeners.emit();
    this.exitRefSelectionMode();
    this.domAdapter.setHighlights([]);
  }

  private stopNativeEditor(): void {
    const session = this.editing;

    if (!session || session.nativeStopped) {
      return;
    }

    this.suppressCloseOnDestroy = true;

    try {
      this.gridApi.stopEditing(true);
    } catch (error) {
      this.suppressCloseOnDestroy = false;

      throw error;
    }

    session.nativeStopped = true;
  }

  private exitRefSelectionModeSafely(): void {
    try {
      this.exitRefSelectionMode();
    } catch (error) {
      console.warn("[hfe-ag] exitRefSelectionMode during destroy failed:", error);
    }
  }

  private endNativeEdit(): void {
    if (this.editing?.nativeStopped) {
      this.teardownEditing();
    } else {
      this.gridApi.stopEditing(true);
    }
  }

  private refreshForChanges(changes: unknown): void {
    const rowNodes = this.rowNodesForChanges(changes);

    if (rowNodes === null) {
      this.gridApi.refreshCells({ force: true });

      return;
    }

    if (rowNodes.length > 0) {
      this.gridApi.refreshCells({ force: true, rowNodes });
    }
  }

  private rowNodesForChanges(changes: unknown): IRowNode[] | null {
    if (!Array.isArray(changes)) {
      return null;
    }

    const rowNodes: IRowNode[] = [];
    const seenRows = new Set<number>();

    for (const change of changes) {
      const address = (change as { address?: { sheet?: number; row?: number } }).address;

      if (!address || typeof address.sheet !== "number" || typeof address.row !== "number") {
        return null;
      }

      if (address.sheet !== this.sheetId || seenRows.has(address.row)) {
        continue;
      }

      seenRows.add(address.row);

      const node = this.gridApi.getRowNode(this.mapping.rowIdForHfRow(address.row));

      if (!node) {
        return null;
      }

      rowNodes.push(node);
    }

    return rowNodes;
  }

  private resolveSeed(eventKey: string | null, row: number, col: number): string {
    if (eventKey === "Backspace" || eventKey === "Delete") {
      return "";
    }

    if (eventKey !== null && eventKey.length === 1) {
      return eventKey;
    }

    return readCellText(this.engine, { sheet: this.sheetId, row, col });
  }

  getCellAddressAt(x: number, y: number): CellAddress | null {
    return this.domAdapter.getCellAddressAt(x, y);
  }

  formatRef(ref: CellAddress | CellRange): string {
    return this.domAdapter.formatRef(ref);
  }

  setHighlights(items: RangeHighlight[]): void {
    this.domAdapter.setHighlights(items);
  }

  highlightRange(range: CellRange, color: string): void {
    this.domAdapter.highlightRange(range, color);
  }

  clearEphemeralHighlight(): void {
    this.domAdapter.clearEphemeralHighlight();
  }

  clearHighlights(): void {
    this.domAdapter.clearHighlights();
  }

  setOverlayClassName(className: string | null): void {
    this.domAdapter.setOverlayClassName(className);
  }

  onCellPick(callback: CellPickListener): Unsubscribe {
    const fromPicker = this.domAdapter.onCellPick(callback);
    const fromTracker = this.pickEmitter.onCellPick(callback);

    return () => {
      fromPicker();
      fromTracker();
    };
  }

  onRangePick(callback: RangePickListener): Unsubscribe {
    const fromPicker = this.domAdapter.onRangePick(callback);
    const fromTracker = this.pickEmitter.onRangePick(callback);

    return () => {
      fromPicker();
      fromTracker();
    };
  }

  onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    const fromPicker = this.domAdapter.onOutsideCellClick(callback);
    const fromTracker = this.pickEmitter.onOutsideCellClick(callback);

    return () => {
      fromPicker();
      fromTracker();
    };
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    const fromPicker = this.domAdapter.onHeaderPick(callback);
    const fromTracker = this.pickEmitter.onHeaderPick(callback);

    return () => {
      fromPicker();
      fromTracker();
    };
  }

  enterRefSelectionMode(
    resolveColor?: RefSelectionColorResolver,
    isPickEligible?: () => boolean,
  ): void {
    this.refColorResolver = resolveColor ?? null;
    this.refPickEligible = isPickEligible ?? null;

    if (this.savedSuppressCellFocus === null) {
      this.savedSuppressCellFocus = this.gridApi.getGridOption("suppressCellFocus") ?? false;
    }

    this.gridApi.setGridOption("suppressCellFocus", true);
    this.domAdapter.enterRefSelectionMode(resolveColor, isPickEligible);
  }

  exitRefSelectionMode(): void {
    this.refColorResolver = null;
    this.refPickEligible = null;
    this.pickTracker.cancel();
    this.headerTracker.cancel();

    if (this.savedSuppressCellFocus !== null) {
      this.gridApi.setGridOption("suppressCellFocus", this.savedSuppressCellFocus);
      this.savedSuppressCellFocus = null;
    }

    this.domAdapter.exitRefSelectionMode();
  }

  getGridSize(): GridSize {
    if (this.cachedRowCount === null) {
      let rows = 0;

      this.gridApi.forEachNode(() => {
        rows += 1;
      });

      this.cachedRowCount = rows;
    }

    return { rows: this.cachedRowCount, cols: this.mapping.columnCount() };
  }

  getDataEdge(from: CellAddress, direction: Direction): CellAddress {
    return findDataEdge(from, direction, this.getGridSize(), (row, col) => {
      const value = this.engine.getCellValue({ sheet: this.sheetId, row, col });

      return value !== null && value !== "" && value !== undefined;
    });
  }

  stepCell(from: CellAddress, direction: Direction): CellAddress {
    return stepCell(from, direction, this.getGridSize());
  }

  scrollCellIntoView(address: CellAddress): void {
    const displayIndex = this.mapping.displayIndexForHfRow(address.row);

    if (displayIndex !== null) {
      this.gridApi.ensureIndexVisible(displayIndex, null);
    }

    this.gridApi.ensureColumnVisible(this.mapping.colIdForHfCol(address.col), "auto");
  }

  setActiveCell(address: CellAddress): void {
    this.setSelected(address.row, address.col);
    this.focusCell(address);
  }

  setSelection(range: CellRange): void {
    const active = range.start;

    this.selectedCell = { row: active.row, col: active.col };
    this.selectionListeners.emit({ active, range });
    this.focusCell(active);
  }

  getActiveCell(): CellAddress | null {
    return this.selectedCell
      ? { sheet: "", col: this.selectedCell.col, row: this.selectedCell.row }
      : null;
  }

  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    return this.selectionListeners.add(callback);
  }

  getCellFormula(address: CellAddress): string {
    return readCellText(this.engine, { sheet: this.sheetId, row: address.row, col: address.col });
  }

  beginEdit(address: CellAddress, seed?: string): boolean {
    if (this.isReadOnly()) {
      return false;
    }

    if (this.editing && this.editing.row === address.row && this.editing.col === address.col) {
      return true;
    }

    const displayIndex = this.mapping.displayIndexForHfRow(address.row);

    if (displayIndex === null) {
      this.onMappingMiss(`beginEdit: row=${address.row}`);

      return false;
    }

    this.gridApi.startEditingCell({
      rowIndex: displayIndex,
      colKey: this.mapping.colIdForHfCol(address.col),
      ...(seed !== undefined && { key: seed }),
    });

    return true;
  }

  selectFirstCell(): void {
    this.setActiveCell({ sheet: "", row: 0, col: 0 });
  }

  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    return this.editorStartListeners.add(({ mount, seed }) => callback(mount, seed));
  }

  onInlineEditClose(callback: () => void): Unsubscribe {
    return this.editorCloseListeners.add(callback);
  }

  onSwitchToInline(callback: () => void): Unsubscribe {
    return this.switchToInlineListeners.add(callback);
  }

  commit(value: string, direction?: Direction): void {
    if (!this.editing) {
      return;
    }

    const { row, col } = this.editing;

    const changes = this.engine.setCellContents({ sheet: this.sheetId, row, col }, [
      [parseCellInput(value)],
    ]);

    this.refreshForChanges(changes);
    this.endNativeEdit();

    if (direction) {
      const next = stepCell({ sheet: "", row, col }, direction, this.getGridSize());

      this.setActiveCell(next);
      this.scrollCellIntoView(next);
    }
  }

  cancel(): void {
    if (!this.editing) {
      return;
    }

    this.endNativeEdit();
  }

  setInlineEditorVisible(visible: boolean): void {
    if (!this.editing) {
      return;
    }

    this.editing.inlineVisible = visible;

    if (visible) {
      this.repositionEditor();
      this.centerEditorText(this.editing.overlay);

      return;
    }

    this.editing.overlay.hidden = true;
    this.stopNativeEditor();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    try {
      if (this.editing) {
        this.endNativeEdit();
      }
    } finally {
      this.exitRefSelectionModeSafely();
      this.gridApi.removeEventListener("cellFocused", this.onCellFocused);
      this.gridApi.removeEventListener("bodyScroll", this.onBodyScroll);
      this.gridApi.removeEventListener("modelUpdated", this.onRowModelChanged);
      this.gridApi.removeEventListener("rowDataUpdated", this.onRowModelChanged);
      this.events.disposeAll();
      this.pickEmitter.clear();
      this.selectionListeners.clear();
      this.editorStartListeners.clear();
      this.editorCloseListeners.clear();
      this.switchToInlineListeners.clear();
      this.domAdapter.destroy();
    }
  }
}
