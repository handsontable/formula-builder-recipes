import { HyperFormula } from "hyperformula";
import { describe, expect, it, vi } from "vitest";
import type {
  AdapterChangeEvent,
  HyperFormulaForTanStack,
} from "../src/adapter/tanStackTableAdapter";
import { TanStackTableAdapter } from "../src/adapter/tanStackTableAdapter";

interface AdapterInternals {
  domAdapter: { layer: { setEphemeral: (...args: unknown[]) => void } };
}

function internals(adapter: TanStackTableAdapter): AdapterInternals {
  return adapter as unknown as AdapterInternals;
}

function makeContainerWithGrid(rows: number, cols: number): HTMLElement {
  const container = document.createElement("div");

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = document.createElement("div");

      cell.dataset.row = String(row);
      cell.dataset.col = String(col);
      cell.getBoundingClientRect = () =>
        ({
          left: col * 100,
          top: row * 30,
          right: col * 100 + 100,
          bottom: row * 30 + 30,
          width: 100,
          height: 30,
          x: col * 100,
          y: row * 30,
          toJSON: () => ({}),
        }) as DOMRect;
      container.appendChild(cell);
    }
  }

  return container;
}

function makeAdapter(engine: HyperFormula, sheetName = "") {
  return new TanStackTableAdapter({
    container: makeContainerWithGrid(3, 3),
    hyperformula: engine as unknown as HyperFormulaForTanStack,
    sheetName,
    getGridSize: () => ({ rows: 3, cols: 3 }),
  });
}

describe("TanStackTableAdapter.getCellDisplay", () => {
  it("returns numeric and string values as strings", () => {
    const engine = HyperFormula.buildFromArray([[42, "hello"]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);
    expect(adapter.getCellDisplay(0, 0)).toBe("42");
    expect(adapter.getCellDisplay(0, 1)).toBe("hello");
  });

  it("returns empty string for empty cell", () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: "gpl-v3" });
    engine.addSheet();
    const adapter = makeAdapter(engine);
    expect(adapter.getCellDisplay(0, 0)).toBe("");
  });

  it("returns computed formula result", () => {
    const engine = HyperFormula.buildFromArray([["=1+1"]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);
    expect(adapter.getCellDisplay(0, 0)).toBe("2");
  });

  it("reads from the correct sheet when sheetName is given", () => {
    const engine = HyperFormula.buildFromSheets(
      { Sheet1: [[1]], MySheet: [[99]] },
      { licenseKey: "gpl-v3" },
    );
    const adapter = makeAdapter(engine, "MySheet");
    expect(adapter.getCellDisplay(0, 0)).toBe("99");
  });
});

describe("TanStackTableAdapter.getDataEdge", () => {
  it("returns from unchanged for all directions when grid has no rendered cells", () => {
    const engine = HyperFormula.buildEmpty({ licenseKey: "gpl-v3" });

    engine.addSheet();
    const adapter = new TanStackTableAdapter({
      container: document.createElement("div"),
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 0, cols: 0 }),
    });
    const from = { sheet: "Sheet1", row: 0, col: 0 };

    for (const direction of ["up", "down", "left", "right"] as const) {
      expect(adapter.getDataEdge(from, direction)).toEqual(from);
    }
  });

  it("extends down to the end of a contiguous data run", () => {
    const engine = HyperFormula.buildFromArray([[1], [2], [3]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down");

    expect(edge).toEqual({ sheet: "", row: 2, col: 0 });
  });

  it("steps a single cell when the adjacent cell is empty", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down");

    expect(edge).toEqual({ sheet: "", row: 1, col: 0 });
  });

  it("extends right along a data run", () => {
    const engine = HyperFormula.buildFromArray([[1, 2, 3]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "right");

    expect(edge).toEqual({ sheet: "", row: 0, col: 2 });
  });
});

describe("TanStackTableAdapter.getGridSize from the host accessor", () => {
  it("reports the accessor's size independent of rendered DOM bounds", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = new TanStackTableAdapter({
      container: makeContainerWithGrid(3, 3),
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 100, cols: 5 }),
    });

    expect(adapter.getGridSize()).toEqual({ rows: 100, cols: 5 });
  });

  it("walks getDataEdge past the rendered window when the accessor reports more rows", () => {
    const engine = HyperFormula.buildFromArray([[1], [2], [3], [4], [5], [6]], {
      licenseKey: "gpl-v3",
    });
    const adapter = new TanStackTableAdapter({
      container: makeContainerWithGrid(3, 3),
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 6, cols: 3 }),
    });

    const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down");

    expect(edge).toEqual({ sheet: "", row: 5, col: 0 });
  });

  it("steps commit selection into a row beyond the rendered window", () => {
    const engine = HyperFormula.buildFromArray([[1], [2], [3]], { licenseKey: "gpl-v3" });
    const adapter = new TanStackTableAdapter({
      container: makeContainerWithGrid(3, 3),
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 10, cols: 3 }),
    });

    adapter.openEditor(2, 0);
    adapter.commit("5", "down");

    expect(adapter.getSelected()).toEqual({ row: 3, col: 0 });
  });
});

describe("TanStackTableAdapter default selection", () => {
  it("selects cell 0,0 on a fresh adapter", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    expect(adapter.getSelected()).toEqual({ row: 0, col: 0 });
    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 0, col: 0 });
  });
});

describe("TanStackTableAdapter.setSelectedRange", () => {
  it("stores anchor+focus and emits a GridSelection", () => {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
        [10, 11, 12],
        [13, 14, 15],
      ],
      { licenseKey: "gpl-v3" },
    );
    const adapter = makeAdapter(engine);
    const received: unknown[] = [];

    adapter.onSelectionChange((selection) => received.push(selection));
    adapter.setSelectedRange({ row: 4, col: 1 }, { row: 1, col: 2 });

    expect(adapter.getSelected()).toEqual({ row: 4, col: 1 });
    expect(received[0]).toEqual({
      active: { sheet: "", col: 1, row: 4 },
      range: {
        start: { sheet: "", col: 1, row: 1 },
        end: { sheet: "", col: 2, row: 4 },
      },
    });
  });

  it("getSelectedRange returns the default 0,0 selection on a fresh adapter", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    expect(adapter.getSelectedRange()).toEqual({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });
  });

  it("setSelection derives anchor+focus from a CellRange", () => {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2, 3],
        [4, 5, 6],
      ],
      { licenseKey: "gpl-v3" },
    );
    const adapter = makeAdapter(engine);

    adapter.setSelection({
      start: { sheet: "", row: 0, col: 1 },
      end: { sheet: "", row: 1, col: 2 },
    });

    expect(adapter.getSelectedRange()).toEqual({
      anchor: { row: 0, col: 1 },
      focus: { row: 1, col: 2 },
    });
  });
});

describe("TanStackTableAdapter.setActiveWithinRange", () => {
  function buildRangeAdapter() {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ],
      { licenseKey: "gpl-v3" },
    );

    return makeAdapter(engine);
  }

  it("emits active distinct from the anchor while the normalized range stays put", () => {
    const adapter = buildRangeAdapter();
    const received: unknown[] = [];

    adapter.onSelectionChange((selection) => received.push(selection));
    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 0, col: 1 });

    expect(adapter.getSelected()).toEqual({ row: 0, col: 1 });
    expect(received.at(-1)).toEqual({
      active: { sheet: "", row: 0, col: 1 },
      range: {
        start: { sheet: "", row: 0, col: 0 },
        end: { sheet: "", row: 2, col: 2 },
      },
    });
  });

  it("getActiveCell reflects the moved active cell", () => {
    const adapter = buildRangeAdapter();

    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 1, col: 2 });

    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 1, col: 2 });
  });

  it("focusSelectedCell focuses the active cell, not the anchor", () => {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ],
      { licenseKey: "gpl-v3" },
    );
    const container = makeContainerWithGrid(3, 3);
    const adapter = new TanStackTableAdapter({
      container,
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 3, cols: 3 }),
    });

    document.body.appendChild(container);
    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 1, col: 2 });
    adapter.focusSelectedCell();

    const focused = document.activeElement as HTMLElement | null;

    expect(focused?.dataset.row).toBe("1");
    expect(focused?.dataset.col).toBe("2");
    container.remove();
  });

  it("setActiveCell moves DOM focus to the selected cell", () => {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ],
      { licenseKey: "gpl-v3" },
    );
    const container = makeContainerWithGrid(3, 3);
    const adapter = new TanStackTableAdapter({
      container,
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 3, cols: 3 }),
    });

    document.body.appendChild(container);
    adapter.setActiveCell({ sheet: "", row: 2, col: 1 });

    const focused = document.activeElement as HTMLElement | null;

    expect(focused?.dataset.row).toBe("2");
    expect(focused?.dataset.col).toBe("1");
    container.remove();
  });

  it("setSelected resets active back to the anchor", () => {
    const adapter = buildRangeAdapter();

    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 1, col: 2 });
    adapter.setSelected(0, 0);

    expect(adapter.getSelected()).toEqual({ row: 0, col: 0 });
    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 0, col: 0 });
  });

  it("setSelectedRange resets active back to the new anchor", () => {
    const adapter = buildRangeAdapter();

    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 1, col: 2 });
    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 1, col: 1 });

    expect(adapter.getSelected()).toEqual({ row: 0, col: 0 });
  });

  it("clamps a coord outside the current range to the nearest edge instead of moving active out of it", () => {
    const adapter = buildRangeAdapter();

    adapter.setSelectedRange({ row: 0, col: 0 }, { row: 2, col: 2 });
    adapter.setActiveWithinRange({ row: 5, col: -3 });

    expect(adapter.getSelected()).toEqual({ row: 2, col: 0 });
    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 2, col: 0 });
  });
});

describe("onChange", () => {
  it("emits typed events for selection, editor open, commit, and editor close", () => {
    const engine = HyperFormula.buildFromArray([[1, 2, 3]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);
    const events: AdapterChangeEvent[] = [];

    adapter.onChange((event) => events.push(event));

    adapter.setSelected(1, 1);
    expect(events).toEqual([{ type: "selection", selection: { row: 1, col: 1 } }]);

    adapter.openEditor(1, 1);
    expect(events.some((event) => event.type === "editorOpen")).toBe(true);

    adapter.commit("=1+1");
    expect(events).toContainEqual({
      type: "cellCommit",
      cell: { row: 1, col: 1 },
      value: "=1+1",
    });
    expect(events.some((event) => event.type === "editorClose")).toBe(true);
  });

  it("stops firing after unsubscribe", () => {
    const engine = HyperFormula.buildFromArray([[1, 2, 3]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);
    const onChange = vi.fn();
    const unsubscribe = adapter.onChange(onChange);

    unsubscribe();
    adapter.setSelected(2, 2);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("TanStackTableAdapter.commit", () => {
  it("moves selection one cell in the commit direction", () => {
    const engine = HyperFormula.buildFromArray(
      [
        [1, 2],
        [3, 4],
      ],
      { licenseKey: "gpl-v3" },
    );
    const adapter = makeAdapter(engine);

    adapter.openEditor(1, 1);
    adapter.commit("5", "down");

    expect(adapter.getSelected()).toEqual({ row: 2, col: 1 });
  });

  it("clamps the post-commit move at the grid edge", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    adapter.openEditor(2, 2);
    adapter.commit("5", "down");

    expect(adapter.getSelected()).toEqual({ row: 2, col: 2 });
  });

  it("leaves selection on the committed cell when no direction is given", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    adapter.openEditor(0, 0);
    adapter.commit("5");

    expect(adapter.getSelected()).toEqual({ row: 0, col: 0 });
  });
});

describe("TanStackTableAdapter.onHeaderPick", () => {
  it("surfaces a header pick from the DOM adapter through the public adapter", () => {
    const engine = HyperFormula.buildFromArray([[1, 2, 3]], { licenseKey: "gpl-v3" });
    const container = makeContainerWithGrid(3, 3);
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "1";
    container.appendChild(columnHeader);

    const adapter = new TanStackTableAdapter({
      container,
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 3, cols: 3 }),
    });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();

    columnHeader.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true }),
    );
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picked).toEqual([{ axis: "column", index: 1 }]);

    adapter.destroy();
  });
});

describe("TanStackTableAdapter passes getGridSize into the DOM adapter", () => {
  it("expands a header-drag preview using the adapter's own getGridSize, not the mounted 3x3 DOM grid", () => {
    const engine = HyperFormula.buildFromArray([[1, 2, 3]], { licenseKey: "gpl-v3" });
    const container = makeContainerWithGrid(3, 3);
    const columnHeader = document.createElement("div");

    columnHeader.dataset.headerCol = "1";
    container.appendChild(columnHeader);

    const adapter = new TanStackTableAdapter({
      container,
      hyperformula: engine as unknown as HyperFormulaForTanStack,
      getGridSize: () => ({ rows: 100, cols: 26 }),
    });
    const ephemeralSpy = vi.spyOn(internals(adapter).domAdapter.layer, "setEphemeral");

    adapter.enterRefSelectionMode();
    columnHeader.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true }),
    );

    const [range] = ephemeralSpy.mock.calls[0] as [{ end: { row: number } }];

    expect(range.end.row).toBe(99);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    adapter.destroy();
  });
});

describe("TanStackTableAdapter.beginEdit", () => {
  it("returns true when it opens an editor on a rendered cell", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    expect(adapter.beginEdit({ sheet: "", row: 0, col: 0 })).toBe(true);
  });

  it("returns false when the target cell is not in the rendered DOM", () => {
    const engine = HyperFormula.buildFromArray([[1]], { licenseKey: "gpl-v3" });
    const adapter = makeAdapter(engine);

    expect(adapter.beginEdit({ sheet: "", row: 5, col: 0 })).toBe(false);
  });
});
