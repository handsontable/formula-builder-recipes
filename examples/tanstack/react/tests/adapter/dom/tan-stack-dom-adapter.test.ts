import type { CellRange, RangeRect } from "hyperformula-ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TanStackDomAdapter, getDataCells } from "../../../src/adapter/dom/tanStackDomAdapter";

interface DomAdapterInternals {
  rangeRects(range: CellRange): RangeRect[];
  geometry(): { getViewportClip(): RangeRect; onViewportChange(callback: () => void): void };
  layer: { setEphemeral: (...args: unknown[]) => void };
}

function internals(adapter: TanStackDomAdapter): DomAdapterInternals {
  return adapter as unknown as DomAdapterInternals;
}

function makeContainer(opts: {
  scrollLeft?: number;
  scrollTop?: number;
  clientWidth?: number;
  clientHeight?: number;
  cellRects?: Record<string, Partial<DOMRect>>;
}): HTMLElement {
  const {
    scrollLeft = 0,
    scrollTop = 0,
    clientWidth = 600,
    clientHeight = 400,
    cellRects = {},
  } = opts;

  const container = document.createElement("div");
  container.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: clientWidth,
      bottom: clientHeight,
      width: clientWidth,
      height: clientHeight,
    }) as DOMRect;
  Object.defineProperty(container, "scrollLeft", { value: scrollLeft, writable: true });
  Object.defineProperty(container, "scrollTop", { value: scrollTop, writable: true });
  Object.defineProperty(container, "clientWidth", { value: clientWidth, writable: true });
  Object.defineProperty(container, "clientHeight", { value: clientHeight, writable: true });

  for (const [key, rect] of Object.entries(cellRects)) {
    const [row, col] = key.split(",");
    const el = document.createElement("td");

    el.dataset.row = row;
    el.dataset.col = col;
    el.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, ...rect }) as DOMRect;
    container.appendChild(el);
  }

  return container;
}

const CELL_RECTS: Record<string, Partial<DOMRect>> = {
  "0,0": { left: 0, top: 0, right: 80, bottom: 28, width: 80, height: 28 },
  "0,1": { left: 80, top: 0, right: 160, bottom: 28, width: 80, height: 28 },
  "1,0": { left: 0, top: 28, right: 80, bottom: 56, width: 80, height: 28 },
  "1,1": { left: 80, top: 28, right: 160, bottom: 56, width: 80, height: 28 },
};

function makePiece(row: number, col: number) {
  return {
    start: { sheet: "Sheet1", row, col },
    end: { sheet: "Sheet1", row, col },
  };
}

function buildGrid(
  container: HTMLElement,
  cells: Array<{ row: number; col: number; left: number; top: number }>,
): void {
  for (const cell of cells) {
    const el = document.createElement("div");

    el.dataset.row = String(cell.row);
    el.dataset.col = String(cell.col);
    el.getBoundingClientRect = () =>
      ({
        left: cell.left,
        top: cell.top,
        right: cell.left + 100,
        bottom: cell.top + 30,
        width: 100,
        height: 30,
        x: cell.left,
        y: cell.top,
        toJSON: () => ({}),
      }) as DOMRect;
    container.appendChild(el);
  }
}

describe("TanStackDomAdapter rangeRects skips frozen cells", () => {
  const adapter = new TanStackDomAdapter({
    container: makeContainer({ cellRects: CELL_RECTS }),
    isRowFrozen: (row) => row < 1,
    isColFrozen: (col) => col < 1,
  });

  it("returns empty array for ranges entirely in frozen rows, frozen cols, or the corner", () => {
    const rangeRects = (piece: ReturnType<typeof makePiece>) =>
      internals(adapter).rangeRects(piece);

    expect(rangeRects(makePiece(0, 1))).toHaveLength(0);
    expect(rangeRects(makePiece(1, 0))).toHaveLength(0);
    expect(rangeRects(makePiece(0, 0))).toHaveLength(0);
  });

  it("returns a rect for scrollable piece", () => {
    const result = internals(adapter).rangeRects(makePiece(1, 1));

    expect(result).toHaveLength(1);
    expect(result[0]?.zIndex).toBe(0);
  });
});

describe("TanStackDomAdapter setOverlayClassName", () => {
  it("applies the class to scrollable highlight groups", () => {
    const container = makeContainer({ cellRects: CELL_RECTS });
    const adapter = new TanStackDomAdapter({
      container,
      isRowFrozen: (row) => row < 1,
      isColFrozen: (col) => col < 1,
    });

    adapter.setOverlayClassName("my-theme");
    adapter.setHighlights([{ range: makePiece(1, 1), color: "red" }]);

    const group = container.querySelector(".hfe-highlight");

    expect(group?.classList.contains("my-theme")).toBe(true);

    adapter.destroy();
  });
});

describe("per-cell highlight geometry", () => {
  it("skips cells missing from the DOM (virtualized out) without dropping the rest", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 0, col: 1, left: 100, top: 0 },
    ]);

    const adapter = new TanStackDomAdapter({ container });
    const runs = adapter.rangeRuns({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 5, col: 1 },
    });

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ layer: "scroll", left: 0, top: 0, width: 200, height: 30 });
    adapter.destroy();
    container.remove();
  });

  it("classifies a middle pinned column into the frozenCol layer", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 100, top: 0 },
      { row: 0, col: 3, left: 0, top: 0 },
    ]);

    const adapter = new TanStackDomAdapter({ container, isColFrozen: (col) => col === 3 });
    const runs = adapter.rangeRuns({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 0, col: 3 },
    });

    expect(runs.find((run) => run.layer === "frozenCol")).toMatchObject({ left: 0, width: 100 });
    expect(runs.find((run) => run.layer === "scroll")).toMatchObject({ left: 100, width: 100 });
    adapter.destroy();
    container.remove();
  });

  it("produces the same runs for a reversed range as for the ordered equivalent", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 0, col: 1, left: 100, top: 0 },
      { row: 1, col: 0, left: 0, top: 30 },
      { row: 1, col: 1, left: 100, top: 30 },
    ]);

    const adapter = new TanStackDomAdapter({ container });
    const ordered = adapter.rangeRuns({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 1, col: 1 },
    });
    const reversed = adapter.rangeRuns({
      start: { sheet: "", row: 1, col: 1 },
      end: { sheet: "", row: 0, col: 0 },
    });

    expect(ordered).toHaveLength(1);
    expect(reversed).toEqual(ordered);
    adapter.destroy();
    container.remove();
  });

  it("reports the right edge of visible frozen columns", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 0, col: 1, left: 100, top: 0 },
    ]);

    const adapter = new TanStackDomAdapter({ container, isColFrozen: (col) => col <= 1 });

    expect(adapter.frozenColsRightEdge()).toBe(200);
    adapter.destroy();
    container.remove();
  });

  it("subtracts the container's own border width so a bordered host doesn't drift the rect", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    container.getBoundingClientRect = () =>
      ({
        left: 10,
        top: 10,
        right: 610,
        bottom: 410,
        width: 600,
        height: 400,
        x: 10,
        y: 10,
        toJSON: () => ({}),
      }) as DOMRect;
    Object.defineProperty(container, "clientLeft", { value: 1, configurable: true });
    Object.defineProperty(container, "clientTop", { value: 1, configurable: true });
    buildGrid(container, [{ row: 0, col: 0, left: 11, top: 11 }]);

    const adapter = new TanStackDomAdapter({ container });
    const runs = adapter.rangeRuns({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 0, col: 0 },
    });

    expect(runs[0]).toMatchObject({ left: 0, top: 0 });
    adapter.destroy();
    container.remove();
  });
});

function stickyEphemeralWrappers(container: HTMLElement): HTMLElement[] {
  return Array.from(container.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement &&
      !child.classList.contains("hfe-highlight") &&
      child.querySelector(".hfe-highlight__item") !== null,
  );
}

describe("ref-mode drag preview over pinned cells", () => {
  it("renders a sticky ephemeral wrapper while dragging over a frozen column", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 0, col: 1, left: 100, top: 0 },
    ]);

    const adapter = new TanStackDomAdapter({ container, isColFrozen: (col) => col === 0 });

    adapter.enterRefSelectionMode();

    const frozenCell = container.querySelector<HTMLElement>('[data-col="0"]');

    frozenCell?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, buttons: 1 }),
    );

    expect(stickyEphemeralWrappers(container).length).toBeGreaterThan(0);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    adapter.destroy();
    container.remove();
  });

  it("removes the sticky ephemeral wrapper after the drag ends", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [{ row: 0, col: 0, left: 0, top: 0 }]);

    const adapter = new TanStackDomAdapter({ container, isColFrozen: () => true });

    adapter.enterRefSelectionMode();
    container
      .querySelector<HTMLElement>('[data-col="0"]')
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, buttons: 1 }));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(stickyEphemeralWrappers(container)).toHaveLength(0);

    adapter.destroy();
    container.remove();
  });
});

describe("TanStackDomAdapter getViewportClip", () => {
  it("clips to the container's own client box, in overlay-host coordinates, when unscrolled", () => {
    const container = makeContainer({ clientWidth: 600, clientHeight: 400 });
    const adapter = new TanStackDomAdapter({ container });

    const clip = internals(adapter).geometry().getViewportClip();

    expect(clip).toEqual({ left: 0, top: 0, width: 600, height: 400 });

    adapter.destroy();
  });

  it("clips in content coordinates (scrollLeft/scrollTop), not a static viewport-relative rect, because the overlay host's `.hfe-highlight` group scrolls with content", () => {
    const container = makeContainer({
      clientWidth: 600,
      clientHeight: 400,
      scrollLeft: 200,
      scrollTop: 500,
    });
    const adapter = new TanStackDomAdapter({ container });

    const clip = internals(adapter).geometry().getViewportClip();

    expect(clip).toEqual({ left: 200, top: 500, width: 600, height: 400 });

    adapter.destroy();
  });
});

function pickHeader(headerEl: HTMLElement): MouseEvent {
  const mousedown = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
  });

  headerEl.dispatchEvent(mousedown);
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

  return mousedown;
}

describe("TanStackDomAdapter header picking", () => {
  it("emits a column header pick when a column header is clicked in ref mode", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "2";
    container.appendChild(columnHeader);

    const adapter = new TanStackDomAdapter({ container });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();

    pickHeader(columnHeader);

    expect(picked).toEqual([{ axis: "column", index: 2 }]);

    adapter.destroy();
  });

  it("emits a row header pick when a row header is clicked in ref mode", () => {
    const container = document.createElement("div");
    const rowHeader = document.createElement("div");

    rowHeader.dataset.headerRow = "1";
    container.appendChild(rowHeader);

    const adapter = new TanStackDomAdapter({ container });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();

    pickHeader(rowHeader);

    expect(picked).toEqual([{ axis: "row", index: 1 }]);

    adapter.destroy();
  });

  it("emits nothing when the header dataset is malformed", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "x";
    container.appendChild(columnHeader);

    const adapter = new TanStackDomAdapter({ container });
    const picked: unknown[] = [];

    adapter.onHeaderPick((headerPick) => picked.push(headerPick));
    adapter.enterRefSelectionMode();

    pickHeader(columnHeader);

    expect(picked).toEqual([]);

    adapter.destroy();
  });

  it("emits nothing for the -1 unmapped-header fallback index", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "-1";
    container.appendChild(columnHeader);

    const adapter = new TanStackDomAdapter({ container });
    const picked: unknown[] = [];

    adapter.onHeaderPick((headerPick) => picked.push(headerPick));
    adapter.enterRefSelectionMode();

    pickHeader(columnHeader);

    expect(picked).toEqual([]);

    adapter.destroy();
  });

  it("emits nothing and does not preventDefault when the click is ineligible", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "2";
    container.appendChild(columnHeader);

    const adapter = new TanStackDomAdapter({ container });
    const picked: unknown[] = [];

    adapter.onHeaderPick((headerPick) => picked.push(headerPick));
    adapter.enterRefSelectionMode(undefined, () => false);

    const mousedown = pickHeader(columnHeader);

    expect(picked).toEqual([]);
    expect(mousedown.defaultPrevented).toBe(false);

    adapter.destroy();
  });
});

function headerMousedown(headerEl: HTMLElement): void {
  headerEl.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true }),
  );
}

describe("TanStackDomAdapter header-drag preview grid size", () => {
  it("expands the header-drag preview using the injected getGridSize, not the mounted DOM extent", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "0";
    container.appendChild(columnHeader);
    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 1, col: 0, left: 0, top: 30 },
    ]);

    const adapter = new TanStackDomAdapter({
      container,
      getGridSize: () => ({ rows: 100, cols: 26 }),
    });
    const ephemeralSpy = vi.spyOn(internals(adapter).layer, "setEphemeral");

    adapter.enterRefSelectionMode();
    headerMousedown(columnHeader);

    const [range] = ephemeralSpy.mock.calls[0] as [CellRange];

    expect(range.end.row).toBe(99);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    adapter.destroy();
    container.remove();
  });

  it("falls back to the DOM-derived grid size when no getGridSize option is given", () => {
    const container = document.createElement("div");
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "0";
    container.appendChild(columnHeader);
    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 1, col: 0, left: 0, top: 30 },
      { row: 2, col: 0, left: 0, top: 60 },
    ]);

    const adapter = new TanStackDomAdapter({ container });
    const ephemeralSpy = vi.spyOn(internals(adapter).layer, "setEphemeral");

    adapter.enterRefSelectionMode();
    headerMousedown(columnHeader);

    const [range] = ephemeralSpy.mock.calls[0] as [CellRange];

    expect(range.end.row).toBe(2);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    adapter.destroy();
    container.remove();
  });
});

describe("TanStackDomAdapter shared per-pass cell index", () => {
  it("scans mounted cells exactly once per render pass, regardless of highlight count", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [
      { row: 0, col: 0, left: 0, top: 0 },
      { row: 0, col: 1, left: 100, top: 0 },
      { row: 1, col: 0, left: 0, top: 30 },
      { row: 1, col: 1, left: 100, top: 30 },
    ]);

    const adapter = new TanStackDomAdapter({ container, isColFrozen: (col) => col === 0 });
    const scanSpy = vi.spyOn(container, "querySelectorAll");

    adapter.setHighlights([
      { range: makePiece(0, 0), color: "red" },
      { range: makePiece(0, 1), color: "blue" },
      { range: makePiece(1, 0), color: "green" },
      { range: makePiece(1, 1), color: "orange" },
    ]);

    const cellScans = scanSpy.mock.calls.filter(
      ([selector]) => selector === "[data-row][data-col]",
    );

    expect(cellScans).toHaveLength(1);

    adapter.destroy();
    container.remove();
  });

  it("rescans mounted cells after a scroll event invalidates the cached index", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [{ row: 0, col: 0, left: 0, top: 0 }]);

    const adapter = new TanStackDomAdapter({ container });

    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);

    const scanSpy = vi.spyOn(container, "querySelectorAll");

    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);
    expect(
      scanSpy.mock.calls.filter(([selector]) => selector === "[data-row][data-col]"),
    ).toHaveLength(0);

    container.dispatchEvent(new Event("scroll"));
    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);
    expect(
      scanSpy.mock.calls.filter(([selector]) => selector === "[data-row][data-col]"),
    ).toHaveLength(1);

    adapter.destroy();
    container.remove();
  });

  it("rescans and returns rects for the new cell nodes after a reorder replaces DOM elements in place, with no scroll or resize", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [{ row: 0, col: 0, left: 0, top: 0 }]);

    const adapter = new TanStackDomAdapter({ container });

    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);

    const staleCell = container.querySelector<HTMLElement>('[data-row="0"][data-col="0"]');

    if (!staleCell) {
      throw new Error("expected a mounted cell");
    }

    staleCell.remove();
    buildGrid(container, [{ row: 0, col: 0, left: 250, top: 400 }]);
    adapter.notifyStructureChange();

    const rects = internals(adapter).rangeRects(makePiece(0, 0));

    expect(rects).toEqual([
      expect.objectContaining({ left: 250, top: 400, width: 100, height: 30 }),
    ]);

    adapter.destroy();
    container.remove();
  });
});

describe("TanStackDomAdapter notifyStructureChange", () => {
  it("notifies viewport listeners in addition to invalidating the cell index, so painted highlights reposition after a reorder", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);
    buildGrid(container, [{ row: 0, col: 0, left: 0, top: 0 }]);

    const adapter = new TanStackDomAdapter({ container });
    const onViewportChange = vi.fn();

    internals(adapter).geometry().onViewportChange(onViewportChange);

    adapter.notifyStructureChange();

    expect(onViewportChange).toHaveBeenCalledTimes(1);

    adapter.destroy();
    container.remove();
  });
});

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed: Element[] = [];
  private readonly callback: () => void;

  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(target: Element): void {
    const index = this.observed.indexOf(target);

    if (index !== -1) {
      this.observed.splice(index, 1);
    }
  }

  disconnect(): void {}

  trigger(): void {
    this.callback();
  }
}

describe("TanStackDomAdapter content-element resize", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("invalidates the cached cell index when the content element (not just the container) resizes, so a column/row size change re-measures on the next pass", () => {
    FakeResizeObserver.instances = [];
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);

    const container = document.createElement("div");

    document.body.appendChild(container);

    const content = document.createElement("div");
    const cell = document.createElement("div");

    cell.dataset.row = "0";
    cell.dataset.col = "0";

    let rect = {
      left: 0,
      top: 0,
      right: 100,
      bottom: 30,
      width: 100,
      height: 30,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;

    cell.getBoundingClientRect = () => rect;
    content.appendChild(cell);
    container.appendChild(content);

    const adapter = new TanStackDomAdapter({ container });

    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);

    const [observer] = FakeResizeObserver.instances;

    if (!observer) {
      throw new Error("expected a ResizeObserver instance to be constructed");
    }

    expect(observer.observed).toContain(content);

    rect = { ...rect, width: 250, right: 250 };
    observer.trigger();

    adapter.setHighlights([{ range: makePiece(0, 0), color: "red" }]);

    const rects = internals(adapter).rangeRects(makePiece(0, 0));

    expect(rects[0]).toMatchObject({ width: 250 });

    adapter.destroy();
    container.remove();
  });
});

describe("getDataCells", () => {
  it("returns parsed row/col and the element for every data-row/data-col cell", () => {
    const container = document.createElement("div");
    const cellA = document.createElement("div");
    cellA.dataset.row = "1";
    cellA.dataset.col = "2";
    const cellB = document.createElement("div");
    cellB.dataset.row = "3";
    cellB.dataset.col = "4";
    container.append(cellA, cellB);

    const cells = getDataCells(container);

    expect(cells).toEqual([
      { row: 1, col: 2, el: cellA },
      { row: 3, col: 4, el: cellB },
    ]);
  });

  it("skips elements with a non-numeric data-row or data-col", () => {
    const container = document.createElement("div");
    const validCell = document.createElement("div");
    validCell.dataset.row = "0";
    validCell.dataset.col = "0";
    const invalidCell = document.createElement("div");
    invalidCell.dataset.row = "x";
    invalidCell.dataset.col = "0";
    container.append(validCell, invalidCell);

    const cells = getDataCells(container);

    expect(cells).toEqual([{ row: 0, col: 0, el: validCell }]);
  });

  it("returns an empty array when the container has no data cells", () => {
    const container = document.createElement("div");

    expect(getDataCells(container)).toEqual([]);
  });
});
