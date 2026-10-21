import { HyperFormula } from "hyperformula";
import type { CellAddress } from "hyperformula-ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HyperFormulaForTanStack } from "../src/adapter/tanStackTableAdapter";
import { TanStackTableAdapter } from "../src/adapter/tanStackTableAdapter";

interface HarnessOptions {
  scrollToCell?: (address: CellAddress) => void;
  isRowFrozen?: (row: number) => boolean;
  isColFrozen?: (col: number) => boolean;
}

function makeHarness(options: HarnessOptions = {}) {
  const container = document.createElement("div");
  const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
  const adapter = new TanStackTableAdapter({
    container,
    hyperformula: engine as unknown as HyperFormulaForTanStack,
    getGridSize: () => ({ rows: 1, cols: 1 }),
    ...(options.scrollToCell && { scrollToCell: options.scrollToCell }),
    ...(options.isRowFrozen && { isRowFrozen: options.isRowFrozen }),
    ...(options.isColFrozen && { isColFrozen: options.isColFrozen }),
  });

  return { container, adapter };
}

function makeRafStub() {
  const queue = new Map<number, FrameRequestCallback>();
  let nextHandle = 1;

  vi.stubGlobal("requestAnimationFrame", (frameCallback: FrameRequestCallback) => {
    const handle = nextHandle;

    nextHandle += 1;
    queue.set(handle, frameCallback);

    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
    queue.delete(handle);
  });

  return {
    flushFrame(): void {
      const callbacks = Array.from(queue.values());

      queue.clear();

      for (const frameCallback of callbacks) {
        frameCallback(0);
      }
    },
    pendingCount(): number {
      return queue.size;
    },
  };
}

function appendCell(container: HTMLElement, row: number, col: number): HTMLElement {
  const cellEl = document.createElement("div");

  cellEl.dataset.row = String(row);
  cellEl.dataset.col = String(col);
  container.appendChild(cellEl);

  return cellEl;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TanStackTableAdapter.scrollCellIntoView", () => {
  it("scrolls the rendered cell into view with nearest-edge alignment", () => {
    const { container, adapter } = makeHarness();
    const cellEl = appendCell(container, 4, 2);
    const scrollSpy = vi.fn();

    cellEl.scrollIntoView = scrollSpy;

    adapter.scrollCellIntoView({ sheet: "", row: 4, col: 2 });

    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
  });

  it("does nothing when the cell is not rendered and no scrollToCell option exists", () => {
    const raf = makeRafStub();
    const { adapter } = makeHarness();

    expect(() => adapter.scrollCellIntoView({ sheet: "", row: 99, col: 99 })).not.toThrow();
    expect(raf.pendingCount()).toBe(0);
  });

  it("invokes the scrollToCell option with the full address", () => {
    makeRafStub();

    const scrollToCell = vi.fn();
    const { adapter } = makeHarness({ scrollToCell });

    adapter.scrollCellIntoView({ sheet: "", row: 500, col: 3 });

    expect(scrollToCell).toHaveBeenCalledWith({ sheet: "", row: 500, col: 3 });
  });

  it("scrolls the cell element into view once it mounts during the poll", () => {
    const raf = makeRafStub();
    const { container, adapter } = makeHarness({ scrollToCell: vi.fn() });

    adapter.scrollCellIntoView({ sheet: "", row: 500, col: 3 });

    raf.flushFrame();

    const cellEl = appendCell(container, 500, 3);
    const scrollSpy = vi.fn();

    cellEl.scrollIntoView = scrollSpy;

    raf.flushFrame();

    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    expect(raf.pendingCount()).toBe(0);
  });

  it("stops polling after the frame budget when the cell never mounts", () => {
    const raf = makeRafStub();
    const { adapter } = makeHarness({ scrollToCell: vi.fn() });

    adapter.scrollCellIntoView({ sheet: "", row: 500, col: 3 });

    for (let i = 0; i < 20; i += 1) {
      raf.flushFrame();
    }

    expect(raf.pendingCount()).toBe(0);
  });

  it("supersedes a pending poll when a newer scroll request arrives", () => {
    const raf = makeRafStub();
    const { container, adapter } = makeHarness({ scrollToCell: vi.fn() });

    adapter.scrollCellIntoView({ sheet: "", row: 500, col: 3 });
    adapter.scrollCellIntoView({ sheet: "", row: 700, col: 1 });

    const staleCell = appendCell(container, 500, 3);
    const staleSpy = vi.fn();

    staleCell.scrollIntoView = staleSpy;

    raf.flushFrame();
    raf.flushFrame();

    expect(staleSpy).not.toHaveBeenCalled();
  });

  it("cancels a pending poll on destroy", () => {
    const raf = makeRafStub();
    const { adapter } = makeHarness({ scrollToCell: vi.fn() });

    adapter.scrollCellIntoView({ sheet: "", row: 500, col: 3 });
    adapter.destroy();

    expect(raf.pendingCount()).toBe(0);
  });

  it("snaps scrollTop to 0 for a frozen-row target via the host callback path", () => {
    const raf = makeRafStub();
    const scrollToCell = vi.fn();
    const { container, adapter } = makeHarness({
      scrollToCell,
      isRowFrozen: (row) => row === 0,
    });

    container.scrollTop = 500;

    const cellEl = appendCell(container, 0, 3);

    cellEl.scrollIntoView = vi.fn();

    adapter.scrollCellIntoView({ sheet: "", row: 0, col: 3 });
    raf.flushFrame();

    expect(scrollToCell).toHaveBeenCalledWith({ sheet: "", row: 0, col: 3 });
    expect(container.scrollTop).toBe(0);
  });

  it("snaps scrollLeft to 0 for a frozen-col target via the direct DOM path", () => {
    const { container, adapter } = makeHarness({
      isColFrozen: (col) => col === 0,
    });

    container.scrollLeft = 400;

    const cellEl = appendCell(container, 4, 0);

    cellEl.scrollIntoView = vi.fn();

    adapter.scrollCellIntoView({ sheet: "", row: 4, col: 0 });

    expect(container.scrollLeft).toBe(0);
  });

  it("leaves scroll position untouched for a non-frozen target", () => {
    const { container, adapter } = makeHarness({
      isRowFrozen: () => false,
      isColFrozen: () => false,
    });

    container.scrollTop = 500;
    container.scrollLeft = 400;

    const cellEl = appendCell(container, 4, 2);

    cellEl.scrollIntoView = vi.fn();

    adapter.scrollCellIntoView({ sheet: "", row: 4, col: 2 });

    expect(container.scrollTop).toBe(500);
    expect(container.scrollLeft).toBe(400);
  });
});

describe("TanStackTableAdapter.setActiveCell", () => {
  it("selects the given cell without editing", () => {
    const { adapter } = makeHarness();

    adapter.setActiveCell({ sheet: "", row: 2, col: 3 });

    expect(adapter.getActiveCell()).toEqual(expect.objectContaining({ row: 2, col: 3 }));
  });
});
