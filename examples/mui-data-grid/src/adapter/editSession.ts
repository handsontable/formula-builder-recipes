import type { CellAddress, Unsubscribe } from "hyperformula-ui";
import { ListenerSet } from "hyperformula-ui";
import type { MuiCellId } from "./types";

const EDIT_HIDDEN_CLASS = "hfe-mui-edit-hidden";

type EditSession =
  | { kind: "overlay"; cell: MuiCellId; address: CellAddress; host: HTMLElement }
  | {
      kind: "native";
      cell: MuiCellId;
      address: CellAddress;
      host: HTMLElement | null;
      cellOverlay: HTMLElement | null;
    };

export interface EditSessionDelegate {
  cellToAddress(cell: MuiCellId): CellAddress | null;
  addressToCell(address: CellAddress): MuiCellId | null;
  focusedCellAddress(): CellAddress | null;
  createOverlay(address: CellAddress): HTMLElement | null;
  isColumnEditable(field: string): boolean;
  getCellFormula(address: CellAddress): string;
  stopNativeEdit(cell: MuiCellId): void;
}

export class EditSessionController {
  private session: EditSession | null = null;
  private pendingSeed: string | null = null;
  private barDriven = false;
  private readonly startListeners = new ListenerSet<[HTMLElement, string]>();
  private readonly closeListeners = new ListenerSet();
  private readonly switchToInlineListeners = new ListenerSet();

  constructor(private readonly delegate: EditSessionDelegate) {}

  setPendingSeed(seed: string | null): void {
    this.pendingSeed = seed;
  }

  registerEditStart(cell: MuiCellId): void {
    const address = this.delegate.cellToAddress(cell);

    if (address) {
      this.session = { kind: "native", cell, address, host: null, cellOverlay: null };
    }
  }

  isOverlayEditing(): boolean {
    return this.session?.kind === "overlay";
  }

  notifyEditMount(mount: HTMLElement): void {
    if (!this.session) {
      const address = this.delegate.focusedCellAddress();
      const cell = address && this.delegate.addressToCell(address);

      if (!address || !cell) {
        return;
      }

      this.session = { kind: "native", cell, address, host: null, cellOverlay: null };
    }

    if (this.session.kind !== "native") {
      return;
    }

    const seed = this.pendingSeed ?? this.delegate.getCellFormula(this.session.address);
    const overlay = this.delegate.createOverlay(this.session.address);
    const host = overlay ?? mount;

    this.pendingSeed = null;
    this.session.host = host;
    this.session.cellOverlay = overlay;
    this.startListeners.emit(host, seed);
  }

  notifyEditUnmount(): void {
    if (this.session?.kind === "native") {
      this.session.cellOverlay?.remove();
    }

    this.session = null;
    this.closeListeners.emit();
  }

  beginEdit(address: CellAddress, seed?: string): boolean {
    const cell = this.delegate.addressToCell(address);

    if (!cell || !this.delegate.isColumnEditable(cell.field)) {
      return false;
    }

    const overlay = this.delegate.createOverlay(address);

    if (!overlay) {
      return false;
    }

    this.pendingSeed = null;
    this.session = { kind: "overlay", cell, address, host: overlay };
    this.startListeners.emit(overlay, seed ?? this.delegate.getCellFormula(address));

    return true;
  }

  matchesBarDrivenCell(cell: MuiCellId): boolean {
    return (
      this.barDriven && this.session?.cell.id === cell.id && this.session.cell.field === cell.field
    );
  }

  handleCellDoubleClick(cell: MuiCellId): void {
    if (this.matchesBarDrivenCell(cell)) {
      this.switchToInlineListeners.emit();
    }
  }

  emitSwitchToInline(): void {
    this.switchToInlineListeners.emit();
  }

  sessionAddress(): CellAddress | null {
    return this.session?.address ?? null;
  }

  endSession(): void {
    if (!this.session) {
      return;
    }

    if (this.session.kind === "overlay") {
      this.session.host.remove();
      this.session = null;
      this.closeListeners.emit();

      return;
    }

    this.delegate.stopNativeEdit(this.session.cell);
  }

  setInlineEditorVisible(visible: boolean): void {
    this.session?.host?.classList.toggle(EDIT_HIDDEN_CLASS, !visible);
    this.barDriven = !visible;
  }

  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    return this.startListeners.add(callback);
  }

  onInlineEditClose(callback: () => void): Unsubscribe {
    return this.closeListeners.add(callback);
  }

  onSwitchToInline(callback: () => void): Unsubscribe {
    return this.switchToInlineListeners.add(callback);
  }

  destroy(): void {
    if (this.session) {
      if (this.session.kind === "overlay") {
        this.session.host.remove();
      } else {
        this.session.cellOverlay?.remove();
        this.delegate.stopNativeEdit(this.session.cell);
      }
    }

    this.session = null;
    this.startListeners.clear();
    this.closeListeners.clear();
    this.switchToInlineListeners.clear();
  }
}
