import type {
  CellAddress,
  CellPickListener,
  CellRange,
  EventScope,
  GridSize,
  HeaderPick,
  HeaderPickListener,
  OutsideCellClickListener,
  RangePickListener,
  RefSelectionColorResolver,
  Unsubscribe,
} from "hyperformula-ui";
import {
  CN,
  EPHEMERAL_COLOR,
  EventManager,
  HeaderDragTracker,
  PickEmitter,
  RangeDragTracker,
  armTrailingClickSwallow,
  expandHeaderSpan,
} from "hyperformula-ui";
import { asColumnHeaderParams, asGridCellParams, asMouseLikeEvent } from "./gridEventGuards";
import type { MuiCellId } from "./types";

const REF_MODE_CLASS = "hfe-ref-mode";
const OUTSIDE_CELL_SELECTOR = ".MuiDataGrid-cell";
const FORMULA_UI_SELECTOR = `.${CN.editor}, .${CN.popupPortal}`;
const COLUMN_HEADER_SELECTOR = ".MuiDataGrid-columnHeader";

function targetsFormulaUi(event: unknown): boolean {
  const target = (event as { target?: unknown } | null)?.target;

  return target instanceof Element && target.closest(FORMULA_UI_SELECTOR) !== null;
}

export interface RefPickDelegate {
  scroller(): HTMLElement | null;
  getCellAddressAt(x: number, y: number): CellAddress | null;
  cellToAddress(cell: MuiCellId): CellAddress | null;
  focusedCellAddress(): CellAddress | null;
  setEphemeralHighlight(range: CellRange | null, color?: string): void;
  isBarDrivenCell(cell: MuiCellId): boolean;
  requestSwitchToInline(): void;
  setGestureGuard(active: boolean): void;
  hfColForField(field: string): number | null;
  getGridSize(): GridSize;
}

export class RefPickController {
  private readonly picks = new PickEmitter();
  private readonly events = new EventManager();
  private readonly tracker: RangeDragTracker;
  private readonly headerTracker: HeaderDragTracker;
  private readonly refScope: EventScope;
  private readonly headerScope: EventScope;
  private readonly outsideClickScope: EventScope;
  private readonly barSwitchScope: EventScope;
  private active = false;
  private headerClickSwallowCleanup: (() => void) | null = null;
  private colorResolver: RefSelectionColorResolver | null = null;
  private isPickEligibleFn: (() => boolean) | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly delegate: RefPickDelegate,
    sheet = "",
  ) {
    this.tracker = new RangeDragTracker({
      getScrollElement: () => this.delegate.scroller(),
      getCellAddressAt: (x, y) => this.delegate.getCellAddressAt(x, y),
      onPreview: (range, append) =>
        this.delegate.setEphemeralHighlight(
          range,
          this.colorResolver?.(range, append) ?? EPHEMERAL_COLOR,
        ),
      onDragEnd: () => this.delegate.setEphemeralHighlight(null),
      onDropCell: (pick) => this.picks.emitCell(pick),
      onDropRange: (pick) => this.picks.emitRange(pick),
    });

    this.headerTracker = new HeaderDragTracker({
      sheet,
      onPreview: (pick) => this.previewHeader(pick),
      onDrop: (pick) => this.picks.emitHeader(pick),
      onDragEnd: () => this.delegate.setEphemeralHighlight(null),
    });

    this.refScope = this.events.createScope("ref-mode");
    this.refScope.listen(window, "mousemove", (event) => this.handleWindowMouseMove(event));
    this.refScope.listen(window, "mouseup", () => this.finishDrags());
    this.refScope.listen(window, "blur", () => this.finishDrags());

    this.headerScope = this.events.createScope("header-mode");
    this.headerScope.listen(this.container, "mousedown", (event) =>
      this.handleHeaderMouseDown(event),
    );

    this.outsideClickScope = this.events.createScope("outside-click");
    this.outsideClickScope.listen(
      this.container.ownerDocument,
      "mousedown",
      (event) => this.handleDocumentMouseDown(event),
      { capture: true },
    );

    this.barSwitchScope = this.events.createScope("bar-switch-mouseup");
    this.barSwitchScope.listen(this.container.ownerDocument, "mouseup", this.onBarSwitchMouseUp);
  }

  private finishDrags(): void {
    this.tracker.finish();
    this.headerTracker.finish();
  }

  private handleWindowMouseMove(event: MouseEvent): void {
    if (event.buttons === 0 && (this.tracker.isActive() || this.headerTracker.isActive())) {
      this.finishDrags();

      return;
    }

    this.tracker.updateAutoScroll(event.clientX, event.clientY);
  }

  private previewHeader(pick: HeaderPick): void {
    const expanded = expandHeaderSpan(pick, this.delegate.getGridSize());

    this.delegate.setEphemeralHighlight(
      expanded,
      this.colorResolver?.(expanded, pick.append, pick.axis) ?? EPHEMERAL_COLOR,
    );
  }

  private handleHeaderMouseDown(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const headerEl = target?.closest<HTMLElement>(COLUMN_HEADER_SELECTOR);

    if (!headerEl || !this.active) {
      return;
    }

    if (this.isPickEligibleFn && !this.isPickEligibleFn()) {
      return;
    }

    const field = headerEl.dataset.field;
    const col = field === undefined ? null : this.delegate.hfColForField(field);

    if (col === null || col < 0) {
      return;
    }

    event.preventDefault();
    this.tracker.cancel();
    this.headerTracker.begin("column", col, event.ctrlKey || event.metaKey);
    this.armHeaderClickSwallow();
  }

  private armHeaderClickSwallow(): void {
    this.disarmHeaderClickSwallow();
    this.headerClickSwallowCleanup = armTrailingClickSwallow(
      this.container.ownerDocument,
      (clickTarget) => Boolean(clickTarget.closest(COLUMN_HEADER_SELECTOR)),
    );
  }

  private disarmHeaderClickSwallow(): void {
    this.headerClickSwallowCleanup?.();
    this.headerClickSwallowCleanup = null;
  }

  private readonly onBarSwitchMouseUp = (): void => {
    this.barSwitchScope.deactivate();
    this.delegate.requestSwitchToInline();
  };

  private handleDocumentMouseDown(event: MouseEvent): void {
    if (!this.active || !this.isPickEligibleFn || this.isPickEligibleFn()) {
      return;
    }

    const target = event.target;

    if (
      target instanceof Element &&
      target.closest(`${OUTSIDE_CELL_SELECTOR}, ${FORMULA_UI_SELECTOR}, ${COLUMN_HEADER_SELECTOR}`)
    ) {
      return;
    }

    const address = this.delegate.focusedCellAddress();

    if (address) {
      this.picks.emitOutsideCellClick(address);
    }
  }

  handleCellMouseDown(params: unknown, event: unknown): void {
    if (!this.active || targetsFormulaUi(event)) {
      return;
    }

    const cell = asGridCellParams(params);

    if (!cell) {
      return;
    }

    if (this.delegate.isBarDrivenCell(cell)) {
      asMouseLikeEvent(event)?.preventDefault();
      this.barSwitchScope.activate();

      return;
    }

    const address = this.delegate.cellToAddress(cell);

    if (!address) {
      return;
    }

    if (this.isPickEligibleFn && !this.isPickEligibleFn()) {
      this.picks.emitOutsideCellClick(address);

      return;
    }

    const domEvent = asMouseLikeEvent(event);

    if (!domEvent) {
      return;
    }

    domEvent.preventDefault();
    this.headerTracker.cancel();
    this.tracker.begin(address, domEvent.ctrlKey || domEvent.metaKey);
  }

  handleCellMouseOver(params: unknown): void {
    if (this.headerTracker.isActive()) {
      const cell = asGridCellParams(params);
      const address = cell ? this.delegate.cellToAddress(cell) : null;

      if (address) {
        this.headerTracker.extendTo("column", address.col);
      }

      return;
    }

    if (!this.tracker.isActive()) {
      return;
    }

    const cell = asGridCellParams(params);

    if (!cell) {
      return;
    }

    const address = this.delegate.cellToAddress(cell);

    if (address) {
      this.tracker.extendTo(address);
    }
  }

  handleColumnHeaderOver(params: unknown): void {
    if (!this.headerTracker.isActive()) {
      return;
    }

    const field = asColumnHeaderParams(params)?.field;
    const col = field === undefined ? null : this.delegate.hfColForField(field);

    if (col === null || col < 0) {
      return;
    }

    this.headerTracker.extendTo("column", col);
  }

  enter(resolveColor?: RefSelectionColorResolver, isPickEligible?: () => boolean): void {
    this.active = true;
    this.colorResolver = resolveColor ?? null;
    this.isPickEligibleFn = isPickEligible ?? null;
    this.container.classList.add(REF_MODE_CLASS);
    this.refScope.activate();
    this.headerScope.activate();
    this.outsideClickScope.activate();
    this.delegate.setGestureGuard(true);
  }

  exit(): void {
    this.active = false;
    this.colorResolver = null;
    this.isPickEligibleFn = null;
    this.tracker.cancel();
    this.headerTracker.cancel();
    this.disarmHeaderClickSwallow();
    this.container.classList.remove(REF_MODE_CLASS);
    this.refScope.deactivate();
    this.headerScope.deactivate();
    this.outsideClickScope.deactivate();
    this.barSwitchScope.deactivate();
    this.delegate.setEphemeralHighlight(null);
    this.delegate.setGestureGuard(false);
  }

  isActive(): boolean {
    return this.active;
  }

  onCellPick(callback: CellPickListener): Unsubscribe {
    return this.picks.onCellPick(callback);
  }

  onRangePick(callback: RangePickListener): Unsubscribe {
    return this.picks.onRangePick(callback);
  }

  onOutsideCellClick(callback: OutsideCellClickListener): Unsubscribe {
    return this.picks.onOutsideCellClick(callback);
  }

  onHeaderPick(callback: HeaderPickListener): Unsubscribe {
    return this.picks.onHeaderPick(callback);
  }

  destroy(): void {
    if (this.active) {
      this.exit();
    }

    this.tracker.cancel();
    this.headerTracker.cancel();
    this.events.disposeAll();
    this.picks.clear();
  }
}
