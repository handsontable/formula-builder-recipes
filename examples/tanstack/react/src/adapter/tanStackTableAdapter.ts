import type {
  CellAddress,
  CellPickListener,
  CellRange,
  Direction,
  EventScope,
  GridSelection,
  GridSize,
  HeaderPickListener,
  HyperFormulaLike,
  IGridAdapter,
  OutsideCellClickListener,
  OutsideClickCommitMode,
  RangeHighlight,
  RangePickListener,
  RefSelectionColorResolver,
  Unsubscribe,
} from "hyperformula-ui";
import {
  EventManager,
  ListenerSet,
  findDataEdge,
  formatCellValue,
  normalizeRange,
  parseCellInput,
  readCellText,
  stepCell,
} from "hyperformula-ui";
import { resolveSheetId } from "../bridge";
import type { CellCoords } from "../types";
import type { FrozenPredicate } from "./dom";
import {
  TanStackDomAdapter,
  createEditorOverlay,
  removeEditorOverlay,
  updateFrozenOverlayClip,
} from "./dom";

const SCROLL_POLL_FRAME_BUDGET = 10;
const FOCUS_POLL_FRAMES = 10;

export interface HyperFormulaForTanStack extends HyperFormulaLike {
  getCellValue(addr: { sheet: number; row: number; col: number }): unknown;
  getCellSerialized?(addr: { sheet: number; row: number; col: number }): unknown;
  getCellFormula?(addr: { sheet: number; row: number; col: number }): string | undefined;
  setCellContents(addr: { sheet: number; row: number; col: number }, contents: unknown): void;
  isItPossibleToMoveRows(
    sheet: number,
    startRow: number,
    numberOfRows: number,
    targetRow: number,
  ): boolean;
  moveRows(sheet: number, startRow: number, numberOfRows: number, targetRow: number): unknown;
  isItPossibleToMoveColumns(
    sheet: number,
    startColumn: number,
    numberOfColumns: number,
    targetColumn: number,
  ): boolean;
  moveColumns(
    sheet: number,
    startColumn: number,
    numberOfColumns: number,
    targetColumn: number,
  ): unknown;
}

export interface TanStackTableAdapterOptions {
  container: HTMLElement;
  hyperformula: HyperFormulaForTanStack;
  getGridSize: () => GridSize;
  sheetName?: string;
  isRowFrozen?: FrozenPredicate;
  isColFrozen?: FrozenPredicate;
  scrollToCell?: (address: CellAddress) => void;
}

export interface SelectionChange {
  type: "selection";
  selection: CellCoords;
}

export interface EditorOpenChange {
  type: "editorOpen";
  cell: CellCoords;
}

export interface EditorCloseChange {
  type: "editorClose";
}

export interface CellCommitChange {
  type: "cellCommit";
  cell: CellCoords;
  value: string;
}

export type AdapterChangeEvent =
  | SelectionChange
  | EditorOpenChange
  | EditorCloseChange
  | CellCommitChange;

export class TanStackTableAdapter implements IGridAdapter {
  readonly outsideClickCommitMode: OutsideClickCommitMode = "emitted";
  private readonly domAdapter: TanStackDomAdapter;
  private readonly container: HTMLElement;
  private readonly engine: HyperFormulaForTanStack;
  private readonly sheetId: number;
  private readonly events = new EventManager();

  private selection: { anchor: CellCoords; focus: CellCoords; active: CellCoords | null } | null = {
    anchor: { row: 0, col: 0 },
    focus: { row: 0, col: 0 },
    active: null,
  };
  private editing: { row: number; col: number; overlay: HTMLDivElement } | null = null;
  private editorClipScope: EventScope | null = null;
  private destroyed = false;

  private readonly scrollToCell?: (address: CellAddress) => void;
  private readonly isRowFrozen: FrozenPredicate;
  private readonly isColFrozen: FrozenPredicate;
  private scrollPollHandle: number | null = null;
  private focusPollHandle: number | null = null;

  private readonly selectionListeners = new ListenerSet<[{ row: number; col: number }]>();
  private readonly editorStartListeners = new ListenerSet<
    [{ mount: HTMLElement; seed: string; row: number; col: number }]
  >();
  private readonly editorCloseListeners = new ListenerSet();
  private readonly switchToInlineListeners = new ListenerSet();
  private readonly changeListeners = new ListenerSet<[AdapterChangeEvent]>();
  private readonly onEditedCellPointerDown = (event: MouseEvent): void => {
    if (!this.editing) {
      return;
    }

    const cellEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "[data-row][data-col]",
    );

    if (!cellEl) {
      return;
    }

    const row = Number.parseInt(cellEl.dataset.row ?? "0", 10);
    const col = Number.parseInt(cellEl.dataset.col ?? "0", 10);

    if (row === this.editing.row && col === this.editing.col) {
      event.preventDefault();
      event.stopPropagation();
      this.switchToInlineListeners.emit();
    }
  };

  readonly getGridSize: () => GridSize;

  constructor(opts: TanStackTableAdapterOptions) {
    this.container = opts.container;
    this.engine = opts.hyperformula;
    this.sheetId = resolveSheetId(opts.hyperformula, opts.sheetName);
    this.getGridSize = opts.getGridSize;
    if (opts.scrollToCell) {
      this.scrollToCell = opts.scrollToCell;
    }

    this.isRowFrozen = opts.isRowFrozen ?? (() => false);
    this.isColFrozen = opts.isColFrozen ?? (() => false);

    this.domAdapter = new TanStackDomAdapter({
      container: opts.container,
      sheet: opts.sheetName ?? "",
      getGridSize: opts.getGridSize,
      ...(opts.isRowFrozen && { isRowFrozen: opts.isRowFrozen }),
      ...(opts.isColFrozen && { isColFrozen: opts.isColFrozen }),
    });

    const interceptScope = this.events.createScope("host-bindings");

    interceptScope.listen(this.container, "mousedown", this.onEditedCellPointerDown, {
      capture: true,
    });
    interceptScope.activate();
  }

  private emitChange(event: AdapterChangeEvent): void {
    this.changeListeners.emit(event);
  }

  private setCellRaw(row: number, col: number, raw: string): void {
    this.engine.setCellContents({ sheet: this.sheetId, row, col }, [[parseCellInput(raw)]]);
  }

  private findCellElement(address: CellAddress): HTMLElement | null {
    return this.container.querySelector<HTMLElement>(
      `[data-row="${address.row}"][data-col="${address.col}"]`,
    );
  }

  focusSelectedCell(framesLeft = FOCUS_POLL_FRAMES): void {
    this.cancelFocusPoll();

    if (this.destroyed || this.editing || !this.selection) {
      return;
    }

    const { row, col } = this.selection.active ?? this.selection.anchor;
    const cellEl = this.findCellElement({ sheet: "", row, col });

    if (cellEl) {
      cellEl.focus();

      return;
    }

    if (framesLeft > 0) {
      this.focusPollHandle = requestAnimationFrame(() => this.focusSelectedCell(framesLeft - 1));
    }
  }

  private cancelFocusPoll(): void {
    if (this.focusPollHandle !== null) {
      cancelAnimationFrame(this.focusPollHandle);
      this.focusPollHandle = null;
    }
  }

  private cancelScrollPoll(): void {
    if (this.scrollPollHandle !== null) {
      cancelAnimationFrame(this.scrollPollHandle);
      this.scrollPollHandle = null;
    }
  }

  private snapFrozenAxes(address: CellAddress): void {
    if (this.isRowFrozen(address.row)) {
      this.container.scrollTop = 0;
    }

    if (this.isColFrozen(address.col)) {
      this.container.scrollLeft = 0;
    }
  }

  private pollForCellElement(address: CellAddress, framesLeft: number): void {
    const cellEl = this.findCellElement(address);

    if (cellEl) {
      this.scrollPollHandle = null;
      cellEl.scrollIntoView({ block: "nearest", inline: "nearest" });
      this.snapFrozenAxes(address);

      return;
    }

    if (framesLeft === 0) {
      this.scrollPollHandle = null;

      return;
    }

    this.scrollPollHandle = requestAnimationFrame(() => {
      this.pollForCellElement(address, framesLeft - 1);
    });
  }

  getSelected(): { row: number; col: number } | null {
    if (!this.selection) {
      return null;
    }

    return { ...(this.selection.active ?? this.selection.anchor) };
  }

  getSelectedRange(): { anchor: CellCoords; focus: CellCoords } | null {
    return this.selection
      ? { anchor: { ...this.selection.anchor }, focus: { ...this.selection.focus } }
      : null;
  }

  setSelected(row: number, col: number): void {
    this.setSelectedRange({ row, col }, { row, col });
  }

  setSelectedRange(anchor: CellCoords, focus: CellCoords): void {
    const unchanged =
      this.selection?.anchor.row === anchor.row &&
      this.selection?.anchor.col === anchor.col &&
      this.selection?.focus.row === focus.row &&
      this.selection?.focus.col === focus.col &&
      this.selection?.active === null;

    if (unchanged) {
      return;
    }

    this.selection = { anchor: { ...anchor }, focus: { ...focus }, active: null };
    this.selectionListeners.emit({ ...anchor });
    this.emitChange({ type: "selection", selection: { ...anchor } });
  }

  setActiveWithinRange(active: CellCoords): void {
    if (!this.selection) {
      return;
    }

    const { anchor, focus } = this.selection;
    const clamped: CellCoords = {
      row: Math.min(
        Math.max(active.row, Math.min(anchor.row, focus.row)),
        Math.max(anchor.row, focus.row),
      ),
      col: Math.min(
        Math.max(active.col, Math.min(anchor.col, focus.col)),
        Math.max(anchor.col, focus.col),
      ),
    };
    const current = this.selection.active ?? this.selection.anchor;
    const unchanged = current.row === clamped.row && current.col === clamped.col;

    if (unchanged) {
      return;
    }

    this.selection = { ...this.selection, active: clamped };
    this.selectionListeners.emit({ ...clamped });
    this.emitChange({ type: "selection", selection: { ...clamped } });
  }

  onSelection(callback: (selection: { row: number; col: number }) => void): () => void {
    return this.selectionListeners.add(callback);
  }

  onEditorStart(
    callback: (event: { mount: HTMLElement; seed: string; row: number; col: number }) => void,
  ): () => void {
    return this.editorStartListeners.add(callback);
  }

  isEditing(): boolean {
    return this.editing !== null;
  }

  onEditorClose(callback: () => void): () => void {
    return this.editorCloseListeners.add(callback);
  }

  onSwitchToInline(callback: () => void): Unsubscribe {
    return this.switchToInlineListeners.add(callback);
  }

  onChange(callback: (event: AdapterChangeEvent) => void): Unsubscribe {
    return this.changeListeners.add(callback);
  }

  setInlineEditorVisible(visible: boolean): void {
    if (this.editing) {
      this.editing.overlay.hidden = !visible;
    }
  }

  getCellDisplay(row: number, col: number): string {
    return formatCellValue(this.engine.getCellValue({ sheet: this.sheetId, row, col }));
  }

  getRawCellText(row: number, col: number): string {
    return readCellText(this.engine, { sheet: this.sheetId, row, col });
  }

  commitCellRaw(row: number, col: number, raw: string): void {
    this.setCellRaw(row, col, raw);
    this.emitChange({ type: "cellCommit", cell: { row, col }, value: raw });
  }

  openEditor(row: number, col: number, seed?: string): void {
    if (this.editing && this.editing.row === row && this.editing.col === col) {
      return;
    }

    this.cancelFocusPoll();

    if (this.editing) {
      this.closeEditor();
    }

    const cell = this.container.querySelector<HTMLElement>(
      `[data-row="${row}"][data-col="${col}"]`,
    );

    if (!cell) {
      return;
    }

    const frozen = { row: this.isRowFrozen(row), col: this.isColFrozen(col) };
    const overlay = createEditorOverlay(this.container, cell, frozen);

    if (frozen.row && !frozen.col) {
      this.bindEditorClip(overlay);
    }

    this.editing = { row, col, overlay };
    this.setSelected(row, col);
    this.enterRefSelectionMode();

    const resolvedSeed = seed ?? this.getRawCellText(row, col);

    this.editorStartListeners.emit({ mount: overlay, seed: resolvedSeed, row, col });
    this.emitChange({ type: "editorOpen", cell: { row, col } });
  }

  private bindEditorClip(overlay: HTMLDivElement): void {
    const applyClip = (): void =>
      updateFrozenOverlayClip(overlay, this.container, this.domAdapter.frozenColsRightEdge());
    const scope = this.events.createScope("editor-clip");

    scope.listen(this.container, "scroll", applyClip, { passive: true });
    scope.activate();
    this.editorClipScope = scope;
    applyClip();
  }

  closeEditor(): void {
    this.editorCloseListeners.emit();
    this.editorClipScope?.dispose();
    this.editorClipScope = null;

    if (this.editing) {
      removeEditorOverlay(this.editing.overlay);
    }

    this.editing = null;
    this.exitRefSelectionMode();
    this.domAdapter.setHighlights([]);
    this.emitChange({ type: "editorClose" });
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

  notifyStructureChange(): void {
    this.domAdapter.notifyStructureChange();
  }

  onCellPick(callback: CellPickListener): Unsubscribe {
    return this.domAdapter.onCellPick(callback);
  }

  onRangePick(callback: RangePickListener): Unsubscribe {
    return this.domAdapter.onRangePick(callback);
  }

  onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    return this.domAdapter.onOutsideCellClick(callback);
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    return this.domAdapter.onHeaderPick(callback);
  }

  enterRefSelectionMode(
    resolveColor?: RefSelectionColorResolver,
    isPickEligible?: () => boolean,
  ): void {
    this.domAdapter.enterRefSelectionMode(resolveColor, isPickEligible);
  }

  exitRefSelectionMode(): void {
    this.domAdapter.exitRefSelectionMode();
  }

  isRefSelectionActive(): boolean {
    return this.domAdapter.isRefSelectionActive();
  }

  getActiveCell(): CellAddress | null {
    const selected = this.getSelected();

    return selected ? { sheet: "", col: selected.col, row: selected.row } : null;
  }

  private currentGridSelection(): GridSelection | null {
    if (!this.selection) {
      return null;
    }

    const anchor = { sheet: "", ...this.selection.anchor };
    const focus = { sheet: "", ...this.selection.focus };
    const active = { sheet: "", ...(this.selection.active ?? this.selection.anchor) };

    return { active, range: normalizeRange(anchor, focus) };
  }

  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    return this.onSelection(() => callback(this.currentGridSelection()));
  }

  getCellFormula(address: CellAddress): string {
    return this.getRawCellText(address.row, address.col);
  }

  beginEdit(address: CellAddress, seed?: string): boolean {
    this.openEditor(address.row, address.col, seed);

    return this.editing?.row === address.row && this.editing?.col === address.col;
  }

  selectFirstCell(): void {
    this.setSelected(0, 0);
  }

  setActiveCell(address: CellAddress): void {
    this.setSelected(address.row, address.col);
    this.focusSelectedCell();
  }

  setSelection(range: CellRange): void {
    this.setSelectedRange(
      { row: range.start.row, col: range.start.col },
      { row: range.end.row, col: range.end.col },
    );
  }

  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    return this.onEditorStart(({ mount, seed }) => callback(mount, seed));
  }

  onInlineEditClose(callback: () => void): Unsubscribe {
    return this.onEditorClose(callback);
  }

  commit(value: string, direction?: Direction): void {
    if (!this.editing) {
      return;
    }

    const { row, col } = this.editing;

    this.commitCellRaw(row, col, value);
    this.closeEditor();

    if (direction) {
      const next = stepCell({ sheet: "", row, col }, direction, this.getGridSize());

      this.setSelected(next.row, next.col);
      this.scrollCellIntoView(next);
    }

    this.focusSelectedCell();
  }

  cancel(): void {
    this.closeEditor();
    this.focusSelectedCell();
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
    this.cancelScrollPoll();

    if (!this.scrollToCell) {
      const cellEl = this.findCellElement(address);

      if (cellEl) {
        cellEl.scrollIntoView({ block: "nearest", inline: "nearest" });
        this.snapFrozenAxes(address);
      }

      return;
    }

    this.scrollToCell(address);
    this.pollForCellElement(address, SCROLL_POLL_FRAME_BUDGET);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    this.cancelScrollPoll();
    this.cancelFocusPoll();
    this.events.disposeAll();
    this.closeEditor();
    this.selectionListeners.clear();
    this.editorStartListeners.clear();
    this.editorCloseListeners.clear();
    this.switchToInlineListeners.clear();
    this.changeListeners.clear();
    this.domAdapter.destroy();
  }
}
