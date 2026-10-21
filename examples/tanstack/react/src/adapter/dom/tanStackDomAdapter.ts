import type {
  CellAddress,
  CellPickListener,
  CellRange,
  CellRect,
  CellRun,
  FrozenPredicate,
  GridSize,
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
import { hostOrigin } from "./hostOrigin";
import { StickyHighlightRenderer } from "./stickyHighlightRenderer";
import { STACKING_ORDER } from "./zIndexes";

export interface TanStackDomAdapterOptions {
  container: HTMLElement;
  sheet?: string;
  isRowFrozen?: FrozenPredicate;
  isColFrozen?: FrozenPredicate;
  getGridSize?: () => GridSize;
}

export interface DataCellRef {
  row: number;
  col: number;
  el: HTMLElement;
}

export function getDataCells(container: HTMLElement): DataCellRef[] {
  const cells = container.querySelectorAll<HTMLElement>("[data-row][data-col]");
  const result: DataCellRef[] = [];

  for (const cellEl of cells) {
    const row = Number.parseInt(cellEl.dataset.row ?? "", 10);
    const col = Number.parseInt(cellEl.dataset.col ?? "", 10);

    if (Number.isNaN(row) || Number.isNaN(col)) {
      continue;
    }

    result.push({ row, col, el: cellEl });
  }

  return result;
}

interface CellIndexSnapshot {
  cells: DataCellRef[];
  origin: { left: number; top: number };
  rects: Map<HTMLElement, DOMRect>;
}

export class TanStackDomAdapter {
  private readonly container: HTMLElement;
  private readonly sheet: string;
  private readonly isRowFrozen: FrozenPredicate;
  private readonly isColFrozen: FrozenPredicate;
  private readonly injectedGetGridSize: (() => GridSize) | undefined;
  private readonly viewportListeners = new ListenerSet();
  private restoreContainerPosition: (() => void) | null = null;
  private readonly layer: HighlightLayer;
  private readonly picker: DomRangePicker;
  private readonly events = new EventManager();
  private readonly onScroll = (): void => {
    this.invalidateCellIndex();
    this.notifyViewportChange();
  };
  private readonly stickyRenderer: StickyHighlightRenderer;
  private cellIndex: CellIndexSnapshot | null = null;
  private readonly observedContentElements = new Set<Element>();

  constructor(opts: TanStackDomAdapterOptions) {
    this.container = opts.container;
    this.sheet = opts.sheet ?? "";
    this.isRowFrozen = opts.isRowFrozen ?? (() => false);
    this.isColFrozen = opts.isColFrozen ?? (() => false);
    this.injectedGetGridSize = opts.getGridSize;

    this.restoreContainerPosition = ensureRelativePosition(this.container);

    this.stickyRenderer = new StickyHighlightRenderer({
      container: this.container,
      rangeRuns: (range) => this.rangeRuns(range),
      frozenColsRightEdge: () => this.frozenColsRightEdge(),
    });
    this.layer = new HighlightLayer(this.geometry(), {
      onRender: (persistent, ephemeral) => this.stickyRenderer.render(persistent, ephemeral),
    });
    this.picker = new DomRangePicker({
      root: this.container,
      cellSelector: "[data-row][data-col]",
      sheet: this.sheet,
      layer: this.layer,
      ephemeralColor: EPHEMERAL_COLOR,
      refModeClass: "hfe-ref-mode",
      scope: this.events.createScope("range-pick"),
      headerSelector: "[data-header-col], [data-header-row]",
      resolveHeader: (headerEl) => {
        const col = headerEl.dataset.headerCol;

        if (col !== undefined) {
          const index = Number(col);

          return Number.isInteger(index) && index >= 0 ? { axis: "column", index } : null;
        }

        const row = headerEl.dataset.headerRow;

        if (row === undefined) {
          return null;
        }

        const index = Number(row);

        return Number.isInteger(index) && index >= 0 ? { axis: "row", index } : null;
      },
      getGridSize: () => this.getGridSize(),
    });

    const hostScope = this.events.createScope("host-bindings");

    hostScope.listen(this.container, "scroll", this.onScroll, { passive: true });

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        this.invalidateCellIndex();
        this.notifyViewportChange();
      });

      observer.observe(this.container);
      this.syncContentObservers(observer);
      hostScope.add({ dispose: () => observer.disconnect() });

      if (typeof MutationObserver !== "undefined") {
        const contentWatcher = new MutationObserver(() => this.syncContentObservers(observer));

        contentWatcher.observe(this.container, { childList: true });
        hostScope.add({ dispose: () => contentWatcher.disconnect() });
      }
    }

    hostScope.activate();
  }

  private syncContentObservers(observer: ResizeObserver): void {
    const current = new Set(this.container.children);

    for (const child of this.observedContentElements) {
      if (!current.has(child)) {
        observer.unobserve(child);
        this.observedContentElements.delete(child);
      }
    }

    for (const child of current) {
      if (!this.observedContentElements.has(child)) {
        observer.observe(child);
        this.observedContentElements.add(child);
      }
    }
  }

  private geometry() {
    return {
      getOverlayHost: () => this.container,
      getRangeRects: (range: CellRange) => this.rangeRects(range),
      getViewportClip: () => this.getViewportClip(),
      onViewportChange: (callback: () => void) => this.viewportListeners.add(callback),
      getColHeaderEl: (col: number) =>
        this.container.querySelector<HTMLElement>(`[data-header-col="${col}"]`),
      getRowHeaderEl: (row: number) =>
        this.container.querySelector<HTMLElement>(`[data-header-row="${row}"]`),
    };
  }

  private getViewportClip(): RangeRect {
    return {
      left: this.container.scrollLeft,
      top: this.container.scrollTop,
      width: this.container.clientWidth,
      height: this.container.clientHeight,
    };
  }

  private getCellIndex(): CellIndexSnapshot {
    if (this.cellIndex) {
      return this.cellIndex;
    }

    const snapshot: CellIndexSnapshot = {
      cells: getDataCells(this.container),
      origin: hostOrigin(this.container),
      rects: new Map(),
    };

    this.cellIndex = snapshot;

    return snapshot;
  }

  private invalidateCellIndex(): void {
    this.cellIndex = null;
  }

  private cellRect(snapshot: CellIndexSnapshot, el: HTMLElement): DOMRect {
    const cached = snapshot.rects.get(el);

    if (cached) {
      return cached;
    }

    const rect = el.getBoundingClientRect();

    snapshot.rects.set(el, rect);

    return rect;
  }

  private visibleCellRects(range: CellRange): CellRect[] {
    const normalized = normalizeRange(range.start, range.end);
    const snapshot = this.getCellIndex();
    const rects: CellRect[] = [];

    for (const { row, col, el } of snapshot.cells) {
      if (
        row < normalized.start.row ||
        row > normalized.end.row ||
        col < normalized.start.col ||
        col > normalized.end.col
      ) {
        continue;
      }

      const rect = this.cellRect(snapshot, el);

      rects.push({
        row,
        col,
        left: rect.left - snapshot.origin.left,
        top: rect.top - snapshot.origin.top,
        width: rect.width,
        height: rect.height,
      });
    }

    return rects;
  }

  private domDerivedGridSize(): GridSize {
    const snapshot = this.getCellIndex();
    let rows = 0;
    let cols = 0;

    for (const { row, col } of snapshot.cells) {
      rows = Math.max(rows, row + 1);
      cols = Math.max(cols, col + 1);
    }

    return { rows, cols };
  }

  private getGridSize(): GridSize {
    return this.injectedGetGridSize ? this.injectedGetGridSize() : this.domDerivedGridSize();
  }

  private rangeRects(range: CellRange): RangeRect[] {
    return this.rangeRuns(range)
      .filter((run) => run.layer === "scroll")
      .map((run) => ({
        left: run.left + this.container.scrollLeft,
        top: run.top + this.container.scrollTop,
        width: run.width,
        height: run.height,
        zIndex: STACKING_ORDER.highlightScrollable,
      }));
  }

  rangeRuns(range: CellRange): CellRun[] {
    return groupCellsIntoRuns(this.visibleCellRects(range), this.isRowFrozen, this.isColFrozen);
  }

  frozenColsRightEdge(): number {
    const snapshot = this.getCellIndex();
    let rightEdge = 0;

    for (const { col, el } of snapshot.cells) {
      if (!this.isColFrozen(col)) {
        continue;
      }

      rightEdge = Math.max(rightEdge, this.cellRect(snapshot, el).right - snapshot.origin.left);
    }

    return rightEdge;
  }

  notifyViewportChange(): void {
    this.viewportListeners.emit();
  }

  notifyStructureChange(): void {
    this.invalidateCellIndex();
    this.notifyViewportChange();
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
    this.stickyRenderer.setClassName(className);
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
    this.observedContentElements.clear();
    this.stickyRenderer.destroy();
    this.restoreContainerPosition?.();
    this.restoreContainerPosition = null;
  }
}
