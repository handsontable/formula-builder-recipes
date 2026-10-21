import type {
  CellAddress,
  CellPickListener,
  CellRange,
  CellRect,
  GridSize,
  HeaderAxis,
  HeaderPickListener,
  OutsideCellClickListener,
  RangeHighlight,
  RangePickListener,
  RangeRect,
  RefSelectionColorResolver,
  Unsubscribe,
} from "hyperformula-ui";
import {
  DomRangePicker,
  EPHEMERAL_COLOR,
  EventManager,
  HighlightLayer,
  ListenerSet,
  ensureRelativePosition,
  formatRef,
  groupCellsIntoRuns,
  normalizeRange,
} from "hyperformula-ui";
import {
  CELL_SELECTOR,
  HEADER_CELL_SELECTOR,
  HEADER_SELECTOR,
  headerCellQuery,
} from "../agSelectors";
import type { GridCell } from "../bridge";

const NEVER_FROZEN = (): boolean => false;

export interface AgGridDomAdapterOptions {
  container: HTMLElement;
  sheet: string;
  resolveCell: (cellEl: HTMLElement) => GridCell | null;
  resolveCells: (cellEls: Iterable<HTMLElement>) => Map<HTMLElement, GridCell | null>;
  getScrollElement: () => HTMLElement | null;
  getViewportElement: () => HTMLElement | null;
  resolveHeader: (headerEl: HTMLElement) => { axis: HeaderAxis; index: number } | null;
  getGridSize: () => GridSize;
  colIdForHfCol: (col: number) => string | null;
}

interface RenderedCellEntry {
  cell: GridCell;
  rect: DOMRect;
}

interface RenderedCellIndex {
  hostRect: DOMRect;
  entries: RenderedCellEntry[];
}

export class AgGridDomAdapter {
  private readonly container: HTMLElement;
  private readonly resolveCell: (cellEl: HTMLElement) => GridCell | null;
  private readonly resolveCells: (
    cellEls: Iterable<HTMLElement>,
  ) => Map<HTMLElement, GridCell | null>;
  private readonly getViewportElement: () => HTMLElement | null;
  private readonly colIdForHfCol: (col: number) => string | null;
  private readonly viewportListeners = new ListenerSet();
  private restoreContainerPosition: (() => void) | null = null;
  private readonly overlayHost: HTMLDivElement;
  private readonly editorHost: HTMLDivElement;
  private readonly layer: HighlightLayer;
  private readonly picker: DomRangePicker;
  private readonly events = new EventManager();
  private readonly onScroll = (): void => this.notifyViewportChange();
  private renderedCellIndex: RenderedCellIndex | null = null;

  constructor(opts: AgGridDomAdapterOptions) {
    this.container = opts.container;
    this.resolveCell = opts.resolveCell;
    this.resolveCells = opts.resolveCells;
    this.getViewportElement = opts.getViewportElement;
    this.colIdForHfCol = opts.colIdForHfCol;

    this.restoreContainerPosition = ensureRelativePosition(this.container);

    this.overlayHost = document.createElement("div");
    this.overlayHost.className = "hfe-ag-overlay-host";
    this.container.appendChild(this.overlayHost);

    this.editorHost = document.createElement("div");
    this.editorHost.className = "hfe-ag-editor-host";
    this.container.appendChild(this.editorHost);

    this.layer = new HighlightLayer(this.geometry(), {
      onRender: () => this.invalidateRenderedCellIndex(),
    });
    this.picker = new DomRangePicker({
      root: this.container,
      cellSelector: CELL_SELECTOR,
      sheet: opts.sheet,
      layer: this.layer,
      ephemeralColor: EPHEMERAL_COLOR,
      refModeClass: "hfe-ref-mode",
      resolveAddress: (cell) => this.resolveCell(cell),
      getScrollElement: opts.getScrollElement,
      scope: this.events.createScope("range-pick"),
      headerSelector: HEADER_CELL_SELECTOR,
      resolveHeader: opts.resolveHeader,
      getGridSize: opts.getGridSize,
    });

    const hostScope = this.events.createScope("host-bindings");

    hostScope.listen(this.container, "scroll", this.onScroll, { capture: true, passive: true });

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => this.notifyViewportChange());

      observer.observe(this.container);
      hostScope.add({ dispose: () => observer.disconnect() });
    }

    hostScope.activate();
  }

  private geometry() {
    return {
      getOverlayHost: (): HTMLElement => this.overlayHost,
      getRangeRects: (range: CellRange): RangeRect[] => this.rangeRects(range),
      getViewportClip: (): RangeRect | null => this.viewportClip(),
      onViewportChange: (callback: () => void): Unsubscribe => this.viewportListeners.add(callback),
      getColHeaderEl: (col: number): HTMLElement | null => {
        const colId = this.colIdForHfCol(col);

        return colId ? this.container.querySelector<HTMLElement>(headerCellQuery(colId)) : null;
      },
    };
  }

  private getRenderedCellIndex(): RenderedCellIndex {
    if (this.renderedCellIndex) {
      return this.renderedCellIndex;
    }

    const hostRect = this.container.getBoundingClientRect();
    const cellEls = [...this.container.querySelectorAll<HTMLElement>(CELL_SELECTOR)];
    const resolved = this.resolveCells(cellEls);
    const entries: RenderedCellEntry[] = [];

    for (const cellEl of cellEls) {
      const cell = resolved.get(cellEl);

      if (cell) {
        entries.push({ cell, rect: cellEl.getBoundingClientRect() });
      }
    }

    const index: RenderedCellIndex = { hostRect, entries };

    this.renderedCellIndex = index;

    return index;
  }

  private invalidateRenderedCellIndex(): void {
    this.renderedCellIndex = null;
  }

  private rangeRects(range: CellRange): RangeRect[] {
    const normalized = normalizeRange(range.start, range.end);
    const index = this.getRenderedCellIndex();
    const cellRects: CellRect[] = [];

    for (const { cell, rect } of index.entries) {
      if (
        cell.row < normalized.start.row ||
        cell.row > normalized.end.row ||
        cell.col < normalized.start.col ||
        cell.col > normalized.end.col
      ) {
        continue;
      }

      cellRects.push({
        row: cell.row,
        col: cell.col,
        left: rect.left - index.hostRect.left,
        top: rect.top - index.hostRect.top,
        width: rect.width,
        height: rect.height,
      });
    }

    return groupCellsIntoRuns(cellRects, NEVER_FROZEN, NEVER_FROZEN).map(
      ({ left, top, width, height }) => ({
        left,
        top,
        width,
        height,
      }),
    );
  }

  private viewportClip(): RangeRect | null {
    const viewport = this.getViewportElement();

    if (!viewport) {
      return null;
    }

    const hostRect = this.container.getBoundingClientRect();
    const rect = viewport.getBoundingClientRect();

    return {
      left: rect.left - hostRect.left,
      top: rect.top - hostRect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  notifyViewportChange(): void {
    this.syncEditorBounds();
    this.viewportListeners.emit();
  }

  private headerBottom(): number {
    const header = this.container.querySelector<HTMLElement>(HEADER_SELECTOR);

    return header ? header.getBoundingClientRect().bottom : Number.NEGATIVE_INFINITY;
  }

  private syncEditorBounds(): void {
    const viewport = this.getViewportElement();

    if (!viewport) {
      return;
    }

    const host = this.container.getBoundingClientRect();
    const rect = viewport.getBoundingClientRect();
    const top = Math.max(rect.top, this.headerBottom());
    const height = Math.max(rect.bottom - top, 0);

    this.editorHost.style.left = `${Math.round(rect.left - host.left)}px`;
    this.editorHost.style.top = `${Math.round(top - host.top)}px`;
    this.editorHost.style.width = `${Math.round(rect.width)}px`;
    this.editorHost.style.height = `${Math.round(height)}px`;
  }

  editorLayer(): HTMLElement {
    this.syncEditorBounds();

    return this.editorHost;
  }

  getCellAddressAt(x: number, y: number): CellAddress | null {
    return this.picker.getCellAddressAt(x, y);
  }

  formatRef(ref: CellAddress | CellRange): string {
    return formatRef(ref);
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
  }

  onCellPick(callback: CellPickListener): Unsubscribe {
    return this.picker.onCellPick(callback);
  }

  onRangePick(callback: RangePickListener): Unsubscribe {
    return this.picker.onRangePick(callback);
  }

  onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    return this.picker.onOutsideCellClick(callback);
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    return this.picker.onHeaderPick(callback);
  }

  enterRefSelectionMode(
    resolveColor?: RefSelectionColorResolver,
    isPickEligible?: () => boolean,
  ): void {
    this.picker.enterRefSelectionMode(resolveColor, isPickEligible);
  }

  exitRefSelectionMode(): void {
    this.picker.exitRefSelectionMode();
  }

  isRefSelectionActive(): boolean {
    return this.picker.isRefSelectionActive();
  }

  destroy(): void {
    this.events.disposeAll();
    this.picker.destroy();
    this.layer.destroy();
    this.viewportListeners.clear();
    this.overlayHost.remove();
    this.editorHost.remove();
    this.restoreContainerPosition?.();
    this.restoreContainerPosition = null;
  }
}
