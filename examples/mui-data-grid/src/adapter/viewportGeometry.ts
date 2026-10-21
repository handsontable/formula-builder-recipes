import type { CellAddress, CellRange, GridGeometry, RangeRect } from "hyperformula-ui";
import { ListenerSet } from "hyperformula-ui";
import type { CoordinateMapper, GeometrySnapshot, GridStateReader } from "./bridge";
import { pointToCell, visualRangeRect } from "./bridge";

const VIRTUAL_SCROLLER_CONTENT_SELECTOR = ".MuiDataGrid-virtualScrollerContent";
const COLUMN_HEADER_SELECTOR = ".MuiDataGrid-columnHeader";
const EDIT_OVERLAY_CLASS = "hfe-mui-edit-overlay";
const ROW_HEIGHT_VAR = "--hfe-mui-row-height";

function stopKeyboardPropagation(event: KeyboardEvent): void {
  event.stopPropagation();
}

export class ViewportGeometry {
  private readonly viewportListeners = new ListenerSet();
  private lastRowHeightValue = "";

  constructor(
    private readonly state: GridStateReader,
    private readonly container: HTMLElement,
    private readonly mapper: CoordinateMapper,
  ) {}

  private snapshot(): GeometrySnapshot | null {
    const scroller = this.state.scroller();

    if (!scroller) {
      return null;
    }

    const rect = scroller.getBoundingClientRect();

    return {
      columnPositions: this.state.columnPositions(),
      rowPositions: this.state.rowPositions(),
      contentHeight: this.state.contentHeight(),
      scrollLeft: scroller.scrollLeft,
      scrollTop: scroller.scrollTop,
      originX: rect.left,
      originY: rect.top,
    };
  }

  private overlayHost(): HTMLElement {
    const scroller = this.state.scroller();
    const content = scroller?.querySelector<HTMLElement>(VIRTUAL_SCROLLER_CONTENT_SELECTOR);

    return content ?? this.container;
  }

  private rangeRects(range: CellRange): RangeRect[] {
    const snapshot = this.snapshot();

    if (!snapshot) {
      return [];
    }

    const read = this.mapper.read();
    const startDirect = read.sheetToVisual(range.start);
    const endDirect = read.sheetToVisual(range.end);

    if (!startDirect && !endDirect && !read.rangeSpansPage(range.start, range.end)) {
      const start = read.clampToNearestVisible(range.start, range.end.row);
      const end = read.clampToNearestVisible(range.end, range.start.row);

      return start && end ? [visualRangeRect(snapshot, start, end)] : [];
    }

    const start =
      startDirect ??
      read.clampToPage(range.start) ??
      read.clampToNearestVisible(range.start, range.end.row);
    const end =
      endDirect ??
      read.clampToPage(range.end) ??
      read.clampToNearestVisible(range.end, range.start.row);

    if (!start || !end) {
      return [];
    }

    return [visualRangeRect(snapshot, start, end)];
  }

  private colHeaderEl(col: number): HTMLElement | null {
    const field = this.mapper.read().fieldOfHfCol(col);

    return field === undefined
      ? null
      : this.container.querySelector<HTMLElement>(
          `${COLUMN_HEADER_SELECTOR}[data-field="${CSS.escape(field)}"]`,
        );
  }

  geometry(): GridGeometry {
    return {
      getOverlayHost: () => this.overlayHost(),
      getRangeRects: (range) => this.rangeRects(range),
      onViewportChange: (callback) => this.viewportListeners.add(callback),
      getColHeaderEl: (col) => this.colHeaderEl(col),
    };
  }

  cellAddressAt(x: number, y: number): CellAddress | null {
    const snapshot = this.snapshot();

    if (!snapshot) {
      return null;
    }

    const visual = pointToCell(snapshot, x, y);

    return visual ? this.mapper.read().visualToSheet(visual) : null;
  }

  createEditOverlay(address: CellAddress): HTMLElement | null {
    const visual = this.mapper.read().sheetToVisual(address);

    if (!visual) {
      return null;
    }

    const rect = visualRangeRect(
      {
        columnPositions: this.state.columnPositions(),
        rowPositions: this.state.rowPositions(),
        contentHeight: this.state.contentHeight(),
      },
      visual,
      visual,
    );
    const overlay = document.createElement("div");

    overlay.className = EDIT_OVERLAY_CLASS;
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.addEventListener("keydown", stopKeyboardPropagation);
    overlay.addEventListener("keyup", stopKeyboardPropagation);
    this.overlayHost().appendChild(overlay);

    return overlay;
  }

  syncRowHeightVar(): void {
    const rowHeight = this.state.rowHeight();

    if (rowHeight <= 0) {
      return;
    }

    const cssValue = `${rowHeight}px`;

    if (cssValue === this.lastRowHeightValue) {
      return;
    }

    this.lastRowHeightValue = cssValue;
    this.container.style.setProperty(ROW_HEIGHT_VAR, cssValue);
  }

  notifyViewportChange(): void {
    this.syncRowHeightVar();
    this.viewportListeners.emit();
  }

  destroy(): void {
    this.viewportListeners.clear();
    this.container.style.removeProperty(ROW_HEIGHT_VAR);
    this.lastRowHeightValue = "";
  }
}
