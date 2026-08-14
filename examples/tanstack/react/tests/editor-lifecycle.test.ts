import { HyperFormula } from "hyperformula";
import { describe, expect, it, vi } from "vitest";
import type { HyperFormulaForTanStack } from "../src/adapter/tanStackTableAdapter";
import { TanStackTableAdapter } from "../src/adapter/tanStackTableAdapter";

const GRID_ROWS = 3;
const GRID_COLS = 3;

function makeGridContainer(): HTMLElement {
  const container = document.createElement("div");

  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cell = document.createElement("div");

      cell.dataset.row = String(row);
      cell.dataset.col = String(col);
      container.appendChild(cell);
    }
  }

  return container;
}

function requireCell(container: HTMLElement, row: number, col: number): HTMLElement {
  const cell = container.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);

  if (!cell) {
    throw new Error(`expected cell ${row},${col} in the grid`);
  }

  return cell;
}

function makeHarness() {
  const engine = HyperFormula.buildFromArray(
    [
      ["seed", 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ],
    { licenseKey: "gpl-v3" },
  );
  const container = makeGridContainer();
  const adapter = new TanStackTableAdapter({
    container,
    hyperformula: engine as unknown as HyperFormulaForTanStack,
    getGridSize: () => ({ rows: GRID_ROWS, cols: GRID_COLS }),
  });

  return { adapter, container, engine };
}

describe("TanStackTableAdapter.openEditor", () => {
  it("mounts an overlay in the container and emits inline edit start with the cell text as seed", () => {
    const { adapter, container } = makeHarness();
    const startEvents: Array<{ mount: HTMLElement; seed: string }> = [];

    adapter.onInlineEditStart((mount, seed) => startEvents.push({ mount, seed }));
    adapter.openEditor(0, 0);

    expect(startEvents).toHaveLength(1);
    expect(startEvents[0]?.seed).toBe("seed");

    const mount = startEvents[0]?.mount;

    if (!mount) {
      throw new Error("expected a mount element");
    }

    expect(container.contains(mount)).toBe(true);
    expect(adapter.isEditing()).toBe(true);
    expect(adapter.isRefSelectionActive()).toBe(true);
  });

  it("prefers an explicit seed over the cell text", () => {
    const { adapter } = makeHarness();
    const seeds: string[] = [];

    adapter.onInlineEditStart((_mount, seed) => seeds.push(seed));
    adapter.openEditor(0, 0, "=A1");

    expect(seeds).toEqual(["=A1"]);
  });

  it("does nothing when the target cell is not rendered", () => {
    const { adapter } = makeHarness();
    const startListener = vi.fn();

    adapter.onInlineEditStart(startListener);
    adapter.openEditor(GRID_ROWS + 2, 0);

    expect(startListener).not.toHaveBeenCalled();
    expect(adapter.isEditing()).toBe(false);
  });

  it("ignores a second openEditor call for the already-edited cell", () => {
    const { adapter } = makeHarness();
    const startListener = vi.fn();

    adapter.onInlineEditStart(startListener);
    adapter.openEditor(0, 0);
    adapter.openEditor(0, 0);

    expect(startListener).toHaveBeenCalledTimes(1);
  });

  it("closes the previous editor before opening another cell", () => {
    const { adapter, container } = makeHarness();
    const mounts: HTMLElement[] = [];
    const closeListener = vi.fn();

    adapter.onInlineEditStart((mount) => mounts.push(mount));
    adapter.onInlineEditClose(closeListener);
    adapter.openEditor(0, 0);
    adapter.openEditor(1, 1);

    expect(closeListener).toHaveBeenCalledTimes(1);
    expect(mounts).toHaveLength(2);

    const firstMount = mounts[0];

    if (!firstMount) {
      throw new Error("expected a first mount element");
    }

    expect(container.contains(firstMount)).toBe(false);
  });
});

describe("TanStackTableAdapter frozen editor clip", () => {
  function stubCellRight(container: HTMLElement, col: number, right: number): void {
    for (const cell of container.querySelectorAll<HTMLElement>(`[data-col="${col}"]`)) {
      cell.getBoundingClientRect = () =>
        ({ left: 0, top: 0, right, bottom: 0, width: right, height: 0 }) as DOMRect;
    }
  }

  function makeFrozenHarness() {
    const engine = HyperFormula.buildFromArray(
      [
        ["seed", 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ],
      { licenseKey: "gpl-v3" },
    );
    const container = makeGridContainer();
    const adapter = new TanStackTableAdapter({
      container,
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: GRID_ROWS, cols: GRID_COLS }),
      isRowFrozen: (row) => row === 0,
      isColFrozen: (col) => col === 0,
    });

    return { adapter, container };
  }

  function requireWrapper(container: HTMLElement): HTMLElement {
    const wrapper = container.querySelector<HTMLElement>(".hfe-tanstack-overlay")?.parentElement;

    if (!wrapper) {
      throw new Error("expected a frozen overlay wrapper");
    }

    return wrapper;
  }

  it("clips a row-frozen editor against the frozen-col pane and re-clips on scroll", () => {
    const { adapter, container } = makeFrozenHarness();

    stubCellRight(container, 0, 100);
    adapter.openEditor(0, 1);

    const wrapper = requireWrapper(container);

    expect(wrapper.style.clipPath).toBe("inset(0 0 0 100px)");

    stubCellRight(container, 0, 60);
    container.dispatchEvent(new Event("scroll"));

    expect(wrapper.style.clipPath).toBe("inset(0 0 0 60px)");
  });

  it("stops re-clipping after the editor closes", () => {
    const { adapter, container } = makeFrozenHarness();

    stubCellRight(container, 0, 100);
    adapter.openEditor(0, 1);

    const wrapper = requireWrapper(container);

    adapter.closeEditor();
    stubCellRight(container, 0, 60);
    container.dispatchEvent(new Event("scroll"));

    expect(wrapper.style.clipPath).toBe("inset(0 0 0 100px)");
  });

  it("does not clip an editor frozen on both axes", () => {
    const { adapter, container } = makeFrozenHarness();

    stubCellRight(container, 0, 100);
    adapter.openEditor(0, 0);

    expect(requireWrapper(container).style.clipPath).toBe("");
  });
});

describe("TanStackTableAdapter.commit", () => {
  it("writes the value to the engine, emits a cellCommit change, and closes the editor", () => {
    const { adapter, container } = makeHarness();
    const closeListener = vi.fn();
    const changeListener = vi.fn();

    adapter.onInlineEditClose(closeListener);
    adapter.onChange(changeListener);
    adapter.openEditor(0, 0);
    adapter.commit("=1+1");

    expect(adapter.getCellDisplay(0, 0)).toBe("2");
    expect(changeListener).toHaveBeenCalledWith({
      type: "cellCommit",
      cell: { row: 0, col: 0 },
      value: "=1+1",
    });
    expect(closeListener).toHaveBeenCalledTimes(1);
    expect(adapter.isEditing()).toBe(false);
    expect(adapter.isRefSelectionActive()).toBe(false);
    expect(container.querySelector(".hfe-tanstack-overlay")).toBeNull();
  });

  it("does nothing when no editor is open", () => {
    const { adapter } = makeHarness();
    const closeListener = vi.fn();
    const changeListener = vi.fn();

    adapter.onInlineEditClose(closeListener);
    adapter.onChange(changeListener);
    adapter.commit("=1+1");

    expect(adapter.getCellDisplay(0, 0)).toBe("seed");
    expect(changeListener).not.toHaveBeenCalled();
    expect(closeListener).not.toHaveBeenCalled();
  });
});

describe("TanStackTableAdapter.cancel", () => {
  it("closes the editor without writing to the engine", () => {
    const { adapter, container } = makeHarness();
    const closeListener = vi.fn();
    const changeListener = vi.fn();

    adapter.onInlineEditClose(closeListener);
    adapter.onChange(changeListener);
    adapter.openEditor(0, 0);
    adapter.cancel();

    expect(adapter.getCellDisplay(0, 0)).toBe("seed");
    expect(changeListener).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "cellCommit" }),
    );
    expect(closeListener).toHaveBeenCalledTimes(1);
    expect(adapter.isEditing()).toBe(false);
    expect(container.querySelector(".hfe-tanstack-overlay")).toBeNull();
  });
});

describe("TanStackTableAdapter focus restore", () => {
  it("focuses the next selected cell after a directional commit", () => {
    const { adapter, container } = makeHarness();

    document.body.appendChild(container);
    adapter.openEditor(0, 0);
    adapter.commit("=1+1", "down");

    expect(document.activeElement).toBe(requireCell(container, 1, 0));
    container.remove();
  });

  it("focuses the edited cell after a commit without direction", () => {
    const { adapter, container } = makeHarness();

    document.body.appendChild(container);
    adapter.openEditor(1, 1);
    adapter.commit("=1+1");

    expect(document.activeElement).toBe(requireCell(container, 1, 1));
    container.remove();
  });

  it("focuses the edited cell after cancel", () => {
    const { adapter, container } = makeHarness();

    document.body.appendChild(container);
    adapter.openEditor(1, 1);
    adapter.cancel();

    expect(document.activeElement).toBe(requireCell(container, 1, 1));
    container.remove();
  });

  it("retries focusing a commit target that mounts on a later frame", () => {
    const frameQueue: FrameRequestCallback[] = [];

    vi.stubGlobal("requestAnimationFrame", (frameCallback: FrameRequestCallback) => {
      frameQueue.push(frameCallback);

      return frameQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});

    const { adapter, container } = makeHarness();

    document.body.appendChild(container);
    adapter.openEditor(0, 0);
    requireCell(container, 1, 0).remove();
    adapter.commit("=1+1", "down");

    const remounted = document.createElement("div");

    remounted.dataset.row = "1";
    remounted.dataset.col = "0";
    container.appendChild(remounted);

    for (const frameCallback of frameQueue.splice(0)) {
      frameCallback(0);
    }

    expect(document.activeElement).toBe(remounted);
    container.remove();
    vi.unstubAllGlobals();
  });

  it("does not steal focus from a reopened editor when a stale focus poll fires", () => {
    const frameQueue: FrameRequestCallback[] = [];

    vi.stubGlobal("requestAnimationFrame", (frameCallback: FrameRequestCallback) => {
      frameQueue.push(frameCallback);

      return frameQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});

    const { adapter, container } = makeHarness();

    document.body.appendChild(container);
    adapter.openEditor(0, 0);
    requireCell(container, 1, 0).remove();
    adapter.commit("=1+1", "down");

    adapter.openEditor(2, 2);
    const editorInput = document.createElement("input");
    container.querySelector<HTMLElement>(".hfe-tanstack-overlay")?.appendChild(editorInput);
    editorInput.focus();

    const remountedTarget = document.createElement("div");

    remountedTarget.dataset.row = "1";
    remountedTarget.dataset.col = "0";
    container.appendChild(remountedTarget);

    for (const frameCallback of frameQueue.splice(0)) {
      frameCallback(0);
    }

    expect(document.activeElement).toBe(editorInput);
    expect(adapter.isEditing()).toBe(true);
    container.remove();
    vi.unstubAllGlobals();
  });
});

describe("TanStackTableAdapter.closeEditor", () => {
  it("removes the overlay and exits ref selection mode", () => {
    const { adapter, container } = makeHarness();

    adapter.openEditor(1, 1);
    adapter.closeEditor();

    expect(adapter.isEditing()).toBe(false);
    expect(adapter.isRefSelectionActive()).toBe(false);
    expect(container.querySelector(".hfe-tanstack-overlay")).toBeNull();
  });
});

describe("TanStackTableAdapter switch-to-inline pointer-down", () => {
  it("emits switchToInline on mousedown on the edited cell", () => {
    const { adapter, container } = makeHarness();
    const switchListener = vi.fn();

    adapter.onSwitchToInline(switchListener);
    adapter.openEditor(1, 1);

    const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    requireCell(container, 1, 1).dispatchEvent(mousedown);

    expect(switchListener).toHaveBeenCalledTimes(1);
    expect(mousedown.defaultPrevented).toBe(true);
  });

  it("does not emit for mousedown on a different cell", () => {
    const { adapter, container } = makeHarness();
    const switchListener = vi.fn();

    adapter.onSwitchToInline(switchListener);
    adapter.openEditor(1, 1);
    requireCell(container, 0, 0).dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );

    expect(switchListener).not.toHaveBeenCalled();
  });

  it("does not emit when no editor is open", () => {
    const { adapter, container } = makeHarness();
    const switchListener = vi.fn();

    adapter.onSwitchToInline(switchListener);
    requireCell(container, 1, 1).dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );

    expect(switchListener).not.toHaveBeenCalled();
  });
});
