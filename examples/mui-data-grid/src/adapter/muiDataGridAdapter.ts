import {
  type CellAddress,
  type CellPickListener,
  type CellRange,
  type Direction,
  EPHEMERAL_COLOR,
  type GridSelection,
  type GridSize,
  type HeaderPickListener,
  HighlightLayer,
  type IGridAdapter,
  type OutsideCellClickListener,
  type OutsideClickCommitMode,
  type RangeHighlight,
  type RangePickListener,
  type RefSelectionColorResolver,
  type Unsubscribe,
  formatRef,
  parseCellInput,
  readCellText,
} from "hyperformula-ui";
import { CoordinateMapper, type GridStateReader, resolveSheetId } from "./bridge";
import { EditSessionController } from "./editSession";
import { RefPickController } from "./refPick";
import { SelectionBridge } from "./selectionBridge";
import type {
  HyperFormulaForMui,
  MuiDataGridAdapterOptions,
  MuiGridEventName,
  MuiGridMethods,
  MuiRowId,
  MuiSelectionController,
} from "./types";
import { ViewportGeometry } from "./viewportGeometry";

const VIEWPORT_INVALIDATING_EVENTS = [
  "scrollPositionChange",
  "renderedRowsIntervalChange",
  "columnResize",
  "sortedRowsSet",
  "filteredRowsSet",
  "paginationModelChange",
  "columnVisibilityModelChange",
  "rowsSet",
  "densityChange",
  "debouncedResize",
] as const;

const COORDINATE_CACHE_INVALIDATING_EVENTS = [
  "sortedRowsSet",
  "filteredRowsSet",
  "rowsSet",
  "paginationModelChange",
  "columnVisibilityModelChange",
  "columnOrderChange",
  "columnIndexChange",
] as const;

export class MuiDataGridAdapter implements IGridAdapter {
  readonly outsideClickCommitMode: OutsideClickCommitMode = "emitted";
  private readonly container: HTMLElement;
  private readonly api: { current: MuiGridMethods | null };
  private readonly state: GridStateReader;
  private readonly hyperformula: HyperFormulaForMui;
  private readonly isColumnEditable: (field: string) => boolean;
  private readonly sheetId: number;
  private readonly sheet: string;
  private readonly mapper: CoordinateMapper;
  private readonly viewport: ViewportGeometry;
  private readonly layer: HighlightLayer;
  private readonly selection: SelectionBridge;
  private readonly sessions: EditSessionController;
  private readonly refPick: RefPickController;
  private gridEventUnsubscribes: Unsubscribe[] = [];
  private appliedOverlayClassName: string | null = null;

  constructor(opts: MuiDataGridAdapterOptions) {
    this.container = opts.container;
    this.api = opts.api;
    this.state = opts.state;
    this.hyperformula = opts.hyperformula;
    this.isColumnEditable = opts.isColumnEditable;
    this.sheetId = resolveSheetId(opts.hyperformula, opts.sheetName);
    this.sheet = opts.sheetName ?? "";
    this.mapper = new CoordinateMapper(opts.state, opts.hfColumnFields, this.sheet);
    this.viewport = new ViewportGeometry(opts.state, opts.container, this.mapper);
    this.layer = new HighlightLayer(this.viewport.geometry());
    this.selection = new SelectionBridge({
      mapper: this.mapper,
      focusedCell: () => this.state.focusedCell(),
      focusCell: (cell) => this.api.current?.setCellFocus(cell.id, cell.field),
      isRefPickActive: () => this.refPick.isActive(),
    });
    this.sessions = new EditSessionController({
      cellToAddress: (cell) => this.mapper.read().gridCellToSheet(cell),
      addressToCell: (address) => this.mapper.read().sheetToGridCell(address),
      focusedCellAddress: () => this.selection.focusedAddress(),
      createOverlay: (address) => this.viewport.createEditOverlay(address),
      isColumnEditable: (field) => this.isColumnEditable(field),
      getCellFormula: (address) => this.getCellFormula(address),
      stopNativeEdit: (cell) =>
        this.api.current?.stopCellEditMode({
          id: cell.id,
          field: cell.field,
          ignoreModifications: true,
        }),
    });
    this.refPick = new RefPickController(
      opts.container,
      {
        scroller: () => this.state.scroller(),
        getCellAddressAt: (x, y) => this.viewport.cellAddressAt(x, y),
        cellToAddress: (cell) => this.mapper.read().gridCellToSheet(cell),
        focusedCellAddress: () => this.selection.focusedAddress(),
        setEphemeralHighlight: (range, color) =>
          range
            ? this.layer.setEphemeral(range, color ?? EPHEMERAL_COLOR)
            : this.layer.setEphemeral(null),
        isBarDrivenCell: (cell) => this.sessions.matchesBarDrivenCell(cell),
        requestSwitchToInline: () => this.sessions.emitSwitchToInline(),
        setGestureGuard: (active) => this.selection.setGestureGuard(active),
        hfColForField: (field) => this.mapper.read().hfColForField(field) ?? null,
        getGridSize: () => this.mapper.read().gridSize(),
      },
      this.sheet,
    );

    this.setSelectionController(opts.selection ?? null);
  }

  setSelectionController(controller: MuiSelectionController | null): void {
    this.selection.setController(controller);
  }

  connectGridEvents(): void {
    const api = this.api.current;

    if (!api) {
      return;
    }

    this.gridEventUnsubscribes.push(
      api.subscribeEvent("cellMouseDown", (params, event) =>
        this.refPick.handleCellMouseDown(params, event),
      ),
      api.subscribeEvent("cellMouseOver", (params) => this.refPick.handleCellMouseOver(params)),
      api.subscribeEvent("cellFocusIn", (params) => this.selection.handleCellFocusIn(params)),
      api.subscribeEvent("columnHeaderOver", (params) =>
        this.refPick.handleColumnHeaderOver(params),
      ),
    );

    const cacheInvalidatingEvents = new Set<string>(COORDINATE_CACHE_INVALIDATING_EVENTS);
    const viewportInvalidatingEvents = new Set<string>(VIEWPORT_INVALIDATING_EVENTS);
    const invalidatingEventNames = new Set<MuiGridEventName>([
      ...COORDINATE_CACHE_INVALIDATING_EVENTS,
      ...VIEWPORT_INVALIDATING_EVENTS,
    ]);

    for (const name of invalidatingEventNames) {
      this.gridEventUnsubscribes.push(
        api.subscribeEvent(name, () => {
          if (cacheInvalidatingEvents.has(name)) {
            this.mapper.invalidate();
          }

          if (viewportInvalidatingEvents.has(name)) {
            this.viewport.notifyViewportChange();
          }
        }),
      );
    }

    this.viewport.syncRowHeightVar();
  }

  getCellAddressAt(x: number, y: number): CellAddress | null {
    return this.viewport.cellAddressAt(x, y);
  }

  private stripOwnSheet(address: CellAddress): CellAddress {
    return address.sheet === this.sheet ? { ...address, sheet: "" } : address;
  }

  formatRef(ref: CellAddress | CellRange): string {
    if ("start" in ref) {
      return formatRef({ start: this.stripOwnSheet(ref.start), end: this.stripOwnSheet(ref.end) });
    }

    return formatRef(this.stripOwnSheet(ref));
  }

  hfRowOf(id: MuiRowId): number | undefined {
    return this.mapper.read().hfRowOf(id);
  }

  getGridSize(): GridSize {
    return this.mapper.read().gridSize();
  }

  setActiveCell(address: CellAddress): void {
    this.selection.setActiveCell(address);
  }

  setSelection(range: CellRange): void {
    this.selection.setSelection(range);
  }

  stepCell(from: CellAddress, direction: Direction): CellAddress {
    return this.mapper.read().stepCell(from, direction);
  }

  scrollCellIntoView(address: CellAddress): void {
    const target = this.mapper.read().sheetToScrollIndexes(address);

    if (target) {
      this.api.current?.scrollToIndexes(target);
    }
  }

  getDataEdge(from: CellAddress, direction: Direction): CellAddress {
    return this.mapper
      .read()
      .dataEdge(from, direction, (address) => this.getCellFormula(address) !== "");
  }

  setHighlights(items: RangeHighlight[]): void {
    this.layer.setHighlights(items);
  }

  highlightRange(range: CellRange, color: string): void {
    this.layer.setEphemeral(range, color);
  }

  clearEphemeralHighlight(): void {
    this.layer.setEphemeral(null);
  }

  clearHighlights(): void {
    this.layer.clear();
  }

  setOverlayClassName(className: string | null): void {
    this.layer.setClassName(className);

    if (this.appliedOverlayClassName !== null) {
      this.container.classList.remove(this.appliedOverlayClassName);
    }

    if (className !== null) {
      this.container.classList.add(className);
    }

    this.appliedOverlayClassName = className;
  }

  onCellPick(callback: CellPickListener): Unsubscribe {
    return this.refPick.onCellPick(callback);
  }

  onRangePick(callback: RangePickListener): Unsubscribe {
    return this.refPick.onRangePick(callback);
  }

  onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    return this.refPick.onOutsideCellClick(callback);
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    return this.refPick.onHeaderPick(callback);
  }

  enterRefSelectionMode(
    resolveColor?: RefSelectionColorResolver,
    isPickEligible?: () => boolean,
  ): void {
    this.refPick.enter(resolveColor, isPickEligible);
  }

  exitRefSelectionMode(): void {
    this.refPick.exit();
  }

  setPendingSeed(seed: string | null): void {
    this.sessions.setPendingSeed(seed);
  }

  registerEditStart(id: MuiRowId, field: string): void {
    this.sessions.registerEditStart({ id, field });
  }

  isOverlayEditing(): boolean {
    return this.sessions.isOverlayEditing();
  }

  notifyEditMount(mount: HTMLElement): void {
    this.sessions.notifyEditMount(mount);
  }

  notifyEditUnmount(): void {
    this.sessions.notifyEditUnmount();
  }

  handleCellDoubleClick(id: MuiRowId, field: string): void {
    this.sessions.handleCellDoubleClick({ id, field });
  }

  getActiveCell(): CellAddress | null {
    return this.sessions.sessionAddress() ?? this.selection.activeAddress();
  }

  onSelectionChange(callback: (selection: GridSelection | null) => void): Unsubscribe {
    return this.selection.onSelectionChange(callback);
  }

  getCellFormula(address: CellAddress): string {
    return readCellText(this.hyperformula, {
      sheet: this.sheetId,
      row: address.row,
      col: address.col,
    });
  }

  beginEdit(address: CellAddress, seed?: string): boolean {
    return this.sessions.beginEdit(address, seed);
  }

  selectFirstCell(): void {
    this.setActiveCell({ sheet: this.sheet, row: 0, col: 0 });
  }

  onInlineEditStart(callback: (mount: HTMLElement, seed: string) => void): Unsubscribe {
    return this.sessions.onInlineEditStart(callback);
  }

  onInlineEditClose(callback: () => void): Unsubscribe {
    return this.sessions.onInlineEditClose(callback);
  }

  onSwitchToInline(callback: () => void): Unsubscribe {
    return this.sessions.onSwitchToInline(callback);
  }

  commit(value: string, direction?: Direction): void {
    const address = this.sessions.sessionAddress();

    if (!address) {
      return;
    }

    this.hyperformula.setCellContents({ sheet: this.sheetId, row: address.row, col: address.col }, [
      [parseCellInput(value)],
    ]);
    this.sessions.endSession();
    this.setActiveCell(direction ? this.stepCell(address, direction) : address);
  }

  cancel(): void {
    const address = this.sessions.sessionAddress();

    this.sessions.endSession();

    if (address) {
      this.setActiveCell(address);
    }
  }

  setInlineEditorVisible(visible: boolean): void {
    this.sessions.setInlineEditorVisible(visible);
  }

  destroy(): void {
    this.refPick.destroy();

    for (const unsubscribe of this.gridEventUnsubscribes) {
      unsubscribe();
    }

    this.gridEventUnsubscribes = [];
    this.layer.destroy();
    this.viewport.destroy();
    this.selection.destroy();
    this.sessions.destroy();
  }
}
