import {
  type CellAddress,
  type CellPickListener,
  type CellRange,
  type Direction,
  DomRangePicker,
  EPHEMERAL_COLOR,
  EventManager,
  type GridGeometry,
  type GridSelection,
  type GridSize,
  type HeaderAxis,
  type HeaderPickListener,
  HighlightLayer,
  NullAdapter,
  type OutsideCellClickListener,
  type RangeHighlight,
  type RangePickListener,
  type RefSelectionColorResolver,
  type Unsubscribe,
  ensureRelativePosition,
  findDataEdge,
  stepCell,
  unionRectRelativeTo,
} from "hyperformula-ui";
import type { PlainTableAdapterOptions, PlainTableHost } from "./types";

export class PlainTableAdapter extends NullAdapter {
  private readonly table: HTMLTableElement;
  private readonly sheetName: string;
  private readonly activeCellFn: (() => { row: number; col: number } | null) | undefined;
  private readonly host: PlainTableHost | null;
  private highlightHost: HTMLElement | null = null;
  private restoreHostPosition: (() => void) | null = null;
  private readonly layer: HighlightLayer;
  private readonly picker: DomRangePicker;
  private readonly events = new EventManager();
  private readonly headerObserver: MutationObserver;
  private cachedHeaderRows: HTMLTableRowElement[] | null = null;

  constructor(opts: PlainTableAdapterOptions) {
    super();
    this.table = opts.table;
    this.sheetName = opts.sheetName ?? "";
    this.activeCellFn = opts.getActiveCell;
    this.host = opts.host ?? null;
    this.layer = new HighlightLayer(this.geometry());
    this.headerObserver = new MutationObserver((mutations) => this.onTableMutated(mutations));
    this.headerObserver.observe(this.table, { childList: true, subtree: true });
    this.picker = new DomRangePicker({
      root: this.table,
      cellSelector: "td",
      sheet: this.sheetName,
      layer: this.layer,
      ephemeralColor: EPHEMERAL_COLOR,
      refModeClass: "hfe-ref-mode",
      resolveAddress: (cell) => this.addressOf(cell as HTMLTableCellElement),
      scope: this.events.createScope("range-pick"),
      headerSelector: "th",
      resolveHeader: (headerEl) => this.headerOf(headerEl as HTMLTableCellElement),
      getGridSize: () => this.getGridSize(),
    });
  }

  private headerRows(): HTMLTableRowElement[] {
    this.invalidateHeaderCacheOnPendingMutations();

    if (!this.cachedHeaderRows) {
      this.cachedHeaderRows = Array.from(
        this.table.querySelectorAll<HTMLTableRowElement>("thead > tr"),
      );
    }

    return this.cachedHeaderRows;
  }

  private headerRowCount(): number {
    return this.headerRows().length;
  }

  private invalidateHeaderCacheOnPendingMutations(): void {
    const pendingMutations = this.headerObserver.takeRecords();
    if (pendingMutations.some((mutation) => this.mutationTouchesHeaderStructure(mutation))) {
      this.cachedHeaderRows = null;
    }
  }

  private onTableMutated(mutations: MutationRecord[]): void {
    if (mutations.some((mutation) => this.mutationTouchesHeaderStructure(mutation))) {
      this.cachedHeaderRows = null;
    }
  }

  private mutationTouchesHeaderStructure(mutation: MutationRecord): boolean {
    if (mutation.type !== "childList") {
      return false;
    }

    if (mutation.target === this.table) {
      return Array.from(mutation.addedNodes)
        .concat(Array.from(mutation.removedNodes))
        .some((node) => node instanceof HTMLElement && node.tagName === "THEAD");
    }

    return mutation.target instanceof HTMLElement && mutation.target.tagName === "THEAD";
  }

  private rowHeaderOffset(tableRow: HTMLTableRowElement): number {
    return tableRow.cells[0]?.tagName === "TH" ? 1 : 0;
  }

  private bodyRowHeaderOffset(): number {
    const bodyRow = this.table.rows[this.headerRowCount()];

    return bodyRow ? this.rowHeaderOffset(bodyRow) : 0;
  }

  private addressOf(cell: HTMLTableCellElement): { row: number; col: number } | null {
    const tableRow = cell.parentElement as HTMLTableRowElement | null;

    if (!tableRow || cell.tagName !== "TD") {
      return null;
    }

    const row = tableRow.rowIndex - this.headerRowCount();
    const col = cell.cellIndex - this.rowHeaderOffset(tableRow);

    if (row < 0 || col < 0) {
      return null;
    }

    return { row, col };
  }

  private headerOf(cell: HTMLTableCellElement): { axis: HeaderAxis; index: number } | null {
    const tableRow = cell.parentElement as HTMLTableRowElement | null;

    if (!tableRow || cell.tagName !== "TH") {
      return null;
    }

    if (tableRow.parentElement?.tagName === "THEAD") {
      const col = cell.cellIndex - this.bodyRowHeaderOffset();

      return col >= 0 ? { axis: "column", index: col } : null;
    }

    const row = tableRow.rowIndex - this.headerRowCount();

    return row >= 0 ? { axis: "row", index: row } : null;
  }

  private findTd(addr: CellAddress): HTMLTableCellElement | null {
    const tableRow = this.table.rows[addr.row + this.headerRowCount()];

    if (!tableRow) {
      return null;
    }

    return (
      (tableRow.cells[addr.col + this.rowHeaderOffset(tableRow)] as HTMLTableCellElement) ?? null
    );
  }

  private geometry(): GridGeometry {
    return {
      getOverlayHost: () => this.ensureHost(),
      getRangeRects: (range) => {
        const rect = unionRectRelativeTo(
          this.ensureHost(),
          this.findTd(range.start),
          this.findTd(range.end),
        );

        return rect ? [rect] : [];
      },
      onViewportChange: (callback) => {
        const onViewportEvent = (): void => callback();
        const hostScope = this.events.createScope("host-bindings");

        hostScope.listen(window, "scroll", onViewportEvent, { capture: true });
        hostScope.listen(window, "resize", onViewportEvent);
        hostScope.activate();

        return () => hostScope.dispose();
      },
      getColHeaderEl: (col) => {
        const headerRows = this.headerRows();
        const lastHeaderRow = headerRows[headerRows.length - 1];

        if (!lastHeaderRow) {
          return null;
        }

        const offset = lastHeaderRow.cells[0]?.tagName === "TH" ? 1 : 0;

        return (lastHeaderRow.cells[col + offset] as HTMLElement) ?? null;
      },
      getRowHeaderEl: (row) => {
        const tableRow = this.table.rows[row + this.headerRowCount()];

        return tableRow?.cells[0]?.tagName === "TH" ? (tableRow.cells[0] as HTMLElement) : null;
      },
    };
  }

  private ensureHost(): HTMLElement {
    if (this.highlightHost) {
      return this.highlightHost;
    }

    const host = (this.table.parentElement ?? this.table) as HTMLElement;

    this.restoreHostPosition = ensureRelativePosition(host);
    this.highlightHost = host;

    return host;
  }

  override getCellAddressAt(x: number, y: number): CellAddress | null {
    return this.picker.getCellAddressAt(x, y);
  }

  override setHighlights(items: RangeHighlight[]): void {
    this.layer.setHighlights(items);
  }

  override highlightRange(range: CellRange, color: string): void {
    this.layer.setEphemeral(range, color);
  }

  override clearEphemeralHighlight(): void {
    this.layer.setEphemeral(null);
  }

  override clearHighlights(): void {
    this.layer.clear();
  }

  override setOverlayClassName(className: string | null): void {
    this.layer.setClassName(className);
  }

  override onCellPick(callback: CellPickListener): Unsubscribe {
    return this.picker.onCellPick(callback);
  }

  override onRangePick(callback: RangePickListener): Unsubscribe {
    return this.picker.onRangePick(callback);
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    return this.picker.onHeaderPick(callback);
  }

  override enterRefSelectionMode(
    resolveColor?: RefSelectionColorResolver,
    isPickEligible?: () => boolean,
  ): void {
    this.picker.enterRefSelectionMode(resolveColor, isPickEligible);
  }

  override exitRefSelectionMode(): void {
    this.picker.exitRefSelectionMode();
  }

  override onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    return this.picker.onOutsideCellClick(callback);
  }

  override getGridSize(): GridSize {
    const dataRows = this.table.rows.length - this.headerRowCount();
    const firstDataRow = this.table.rows[this.headerRowCount()];
    const dataCols = firstDataRow
      ? firstDataRow.cells.length - this.rowHeaderOffset(firstDataRow)
      : 0;

    return { rows: Math.max(dataRows, 0), cols: Math.max(dataCols, 0) };
  }

  override getDataEdge(from: CellAddress, direction: Direction): CellAddress {
    return findDataEdge(from, direction, this.getGridSize(), (row, col) => {
      const text = this.findTd({ sheet: this.sheetName, row, col })?.textContent ?? "";

      return text.trim() !== "";
    });
  }

  override stepCell(from: CellAddress, direction: Direction): CellAddress {
    return stepCell(from, direction, this.getGridSize());
  }

  override scrollCellIntoView(address: CellAddress): void {
    this.findTd(address)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  override getActiveCell(): CellAddress | null {
    if (this.host) {
      return this.host.getActiveCell();
    }

    const cell = this.activeCellFn?.();

    return cell ? { sheet: this.sheetName, col: cell.col, row: cell.row } : null;
  }

  override onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    return this.host?.onSelectionChange(callback) ?? (() => {});
  }

  override getCellFormula(address: CellAddress): string {
    return this.host?.getCellFormula(address) ?? "";
  }

  override beginEdit(address: CellAddress, seed?: string): boolean {
    return this.host?.beginEdit(address, seed) ?? false;
  }

  override selectFirstCell(): void {
    this.host?.selectFirstCell();
  }

  override setActiveCell(address: CellAddress): void {
    this.host?.setActiveCell(address);
  }

  override setSelection(range: CellRange): void {
    this.host?.setSelection(range);
  }

  override onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    return this.host?.onInlineEditStart(callback) ?? (() => {});
  }

  override onInlineEditClose(callback: () => void): Unsubscribe {
    return this.host?.onInlineEditClose(callback) ?? (() => {});
  }

  override onSwitchToInline(callback: () => void): Unsubscribe {
    return this.host?.onSwitchToInline(callback) ?? (() => {});
  }

  override commit(value: string, direction?: Direction): void {
    this.host?.commit(value, direction);
  }

  override cancel(): void {
    this.host?.cancel();
  }

  override setInlineEditorVisible(visible: boolean): void {
    this.host?.setInlineEditorVisible(visible);
  }

  override destroy(): void {
    this.headerObserver.disconnect();
    this.events.disposeAll();
    this.picker.destroy();
    this.layer.destroy();
    this.restoreHostPosition?.();
    this.restoreHostPosition = null;
    this.highlightHost = null;
  }
}
