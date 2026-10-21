import type { CellAddress, CellRange, GridSelection, Unsubscribe } from "hyperformula-ui";
import { ListenerSet, normalizeRange } from "hyperformula-ui";
import type { CoordinateMapper } from "./bridge";
import { asGridCellParams } from "./gridEventGuards";
import type { MuiCellId, MuiGridSelection, MuiSelectionController } from "./types";

export interface SelectionBridgeDeps {
  mapper: CoordinateMapper;
  focusedCell(): MuiCellId | null;
  focusCell(cell: MuiCellId): void;
  isRefPickActive(): boolean;
}

export class SelectionBridge {
  private readonly changeListeners = new ListenerSet<[GridSelection | null]>();
  private controller: MuiSelectionController | null = null;
  private controllerUnsubscribe: Unsubscribe | null = null;

  constructor(private readonly deps: SelectionBridgeDeps) {}

  private emitControllerSelection(selection: MuiGridSelection | null): void {
    if (!selection) {
      this.changeListeners.emit(null);

      return;
    }

    const read = this.deps.mapper.read();
    const anchor = read.gridCellToSheet(selection.anchor);
    const focus = read.gridCellToSheet(selection.focus);

    this.changeListeners.emit(
      anchor && focus ? { active: anchor, range: normalizeRange(anchor, focus) } : null,
    );
  }

  private controllerActiveAddress(): CellAddress | null {
    const selection = this.controller?.getSelection() ?? null;

    return selection ? this.deps.mapper.read().gridCellToSheet(selection.anchor) : null;
  }

  setController(controller: MuiSelectionController | null): void {
    if (controller === this.controller) {
      return;
    }

    this.controllerUnsubscribe?.();
    this.controllerUnsubscribe = null;

    if (this.deps.isRefPickActive()) {
      this.controller?.setGestureGuard?.(false);
    }

    this.controller = controller;

    if (controller) {
      this.controllerUnsubscribe = controller.onSelectionChange((selection) =>
        this.emitControllerSelection(selection),
      );

      if (this.deps.isRefPickActive()) {
        controller.setGestureGuard?.(true);
      }
    }
  }

  handleCellFocusIn(params: unknown): void {
    if (this.controller) {
      return;
    }

    const cell = asGridCellParams(params);

    if (!cell) {
      return;
    }

    const address = this.deps.mapper.read().gridCellToSheet(cell);

    this.changeListeners.emit(
      address ? { active: address, range: { start: address, end: address } } : null,
    );
  }

  setActiveCell(address: CellAddress): void {
    const cell = this.deps.mapper.read().sheetToGridCell(address);

    if (!cell) {
      return;
    }

    this.controller?.setSelection({ anchor: cell, focus: cell });
    this.deps.focusCell(cell);
  }

  setSelection(range: CellRange): void {
    if (this.controller) {
      const read = this.deps.mapper.read();
      const anchor = read.sheetToGridCell(range.start);
      const focus = read.sheetToGridCell(range.end);

      if (!anchor || !focus) {
        return;
      }

      this.controller.setSelection({ anchor, focus });
      this.deps.focusCell(anchor);

      return;
    }

    this.setActiveCell(range.start);
  }

  focusedAddress(): CellAddress | null {
    const focused = this.deps.focusedCell();

    return focused ? this.deps.mapper.read().gridCellToSheet(focused) : null;
  }

  activeAddress(): CellAddress | null {
    return this.focusedAddress() ?? this.controllerActiveAddress();
  }

  setGestureGuard(active: boolean): void {
    this.controller?.setGestureGuard?.(active);
  }

  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    return this.changeListeners.add(callback);
  }

  destroy(): void {
    this.controllerUnsubscribe?.();
    this.controllerUnsubscribe = null;
    this.controller = null;
    this.changeListeners.clear();
  }
}
