import { describe, expect, it } from "vitest";
import { createFakeSelectionController } from "./helpers/fakeSelectionController";
import { makeAdapter } from "./helpers/makeAdapter";

describe("setSelectionController", () => {
  it("swapped-out controller stops driving onSelectionChange, swapped-in one takes over", () => {
    const first = createFakeSelectionController();
    const second = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection: first });
    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    adapter.setSelectionController(second);
    first.emit({ anchor: { id: 0, field: "a" }, focus: { id: 0, field: "a" } });
    expect(received).toEqual([]);
    second.emit({ anchor: { id: 0, field: "a" }, focus: { id: 0, field: "a" } });
    expect(received).toHaveLength(1);
  });

  it("hands the gesture guard over when swapped mid ref-selection", () => {
    const first = createFakeSelectionController();
    const second = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection: first });

    adapter.enterRefSelectionMode();
    adapter.setSelectionController(second);
    expect(first.guardCalls).toEqual([true, false]);
    expect(second.guardCalls).toEqual([true]);
  });
});

describe("selection controller — onSelectionChange", () => {
  it("emits a normalized HF selection translated from the controller's anchor/focus", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed } = makeAdapter({ selection });

    seed.expandedSortedRowIds = [0, 1, 2, 3];

    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    selection.emit({ anchor: { id: 2, field: "b" }, focus: { id: 0, field: "a" } });

    expect(received).toEqual([
      {
        active: { sheet: "", row: 2, col: 1 },
        range: {
          start: { sheet: "", row: 0, col: 0 },
          end: { sheet: "", row: 2, col: 1 },
        },
      },
    ]);
  });

  it("emits null when the controller reports null", () => {
    const selection = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection });
    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    selection.emit({ anchor: { id: 0, field: "a" }, focus: { id: 0, field: "a" } });
    selection.emit(null);

    expect(received.at(-1)).toBeNull();
  });

  it("emits null when an endpoint has no HF coordinate (hidden column)", () => {
    const selection = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection });
    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    selection.emit({ anchor: { id: 0, field: "a" }, focus: { id: 0, field: "z" } });

    expect(received).toEqual([null]);
  });

  it("without a selection controller, cellFocusIn still drives onSelectionChange (regression)", () => {
    const { adapter, publish } = makeAdapter();
    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    publish("cellFocusIn", { id: 1, field: "b" });

    expect(received).toEqual([
      {
        active: { sheet: "", row: 1, col: 1 },
        range: { start: { sheet: "", row: 1, col: 1 }, end: { sheet: "", row: 1, col: 1 } },
      },
    ]);
  });

  it("with a selection controller, cellFocusIn no longer drives onSelectionChange", () => {
    const selection = createFakeSelectionController();
    const { adapter, publish } = makeAdapter({ selection });
    const received: unknown[] = [];

    adapter.onSelectionChange((next) => received.push(next));
    publish("cellFocusIn", { id: 1, field: "b" });

    expect(received).toEqual([]);
  });
});

describe("selection controller — getActiveCell fallback", () => {
  it("falls back to the controller selection anchor when the grid loses cell focus", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed } = makeAdapter({ selection });

    selection.emit({ anchor: { id: 2, field: "b" }, focus: { id: 2, field: "b" } });
    seed.focusedCell = null;

    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 2, col: 1 });
  });

  it("prefers the grid focus over the controller selection when both exist", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed } = makeAdapter({ selection });

    selection.emit({ anchor: { id: 2, field: "b" }, focus: { id: 2, field: "b" } });
    seed.focusedCell = { id: 1, field: "a" };

    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 1, col: 0 });
  });

  it("returns null when the controller anchor has no HF coordinate", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed } = makeAdapter({ selection });

    selection.emit({ anchor: { id: 0, field: "z" }, focus: { id: 0, field: "z" } });
    seed.focusedCell = null;

    expect(adapter.getActiveCell()).toBeNull();
  });
});

describe("selection controller — gesture guard", () => {
  it("pushes true/false through setGestureGuard on enter/exit ref-selection mode", () => {
    const selection = createFakeSelectionController();
    const { adapter } = makeAdapter({ selection });

    adapter.enterRefSelectionMode();
    adapter.exitRefSelectionMode();

    expect(selection.guardCalls).toEqual([true, false]);
  });

  it("does not throw entering/exiting ref-selection mode without a controller", () => {
    const { adapter } = makeAdapter();

    expect(() => {
      adapter.enterRefSelectionMode();
      adapter.exitRefSelectionMode();
    }).not.toThrow();
  });
});

describe("selection controller — setSelection", () => {
  it("translates the HF range and calls setSelection with anchor at range.start", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed, calls } = makeAdapter({ selection });

    seed.expandedSortedRowIds = [0, 1, 2, 3];

    adapter.setSelection({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 2, col: 1 },
    });

    expect(selection.setSelectionCalls).toEqual([
      { anchor: { id: 0, field: "a" }, focus: { id: 2, field: "b" } },
    ]);
    expect(calls).toContainEqual({ method: "setCellFocus", args: [0, "a"] });
  });

  it("no-ops when a range endpoint has no grid cell", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed } = makeAdapter({ selection });

    seed.dataRowIds = [0, 1];

    adapter.setSelection({
      start: { sheet: "", row: 0, col: 0 },
      end: { sheet: "", row: 3, col: 0 },
    });

    expect(selection.setSelectionCalls).toEqual([]);
  });

  it("setActiveCell pushes a single-cell selection into the controller", () => {
    const selection = createFakeSelectionController();
    const { adapter, seed, calls } = makeAdapter({ selection });

    seed.expandedSortedRowIds = [0, 1, 2, 3];
    adapter.setActiveCell({ sheet: "", row: 2, col: 1 });

    expect(selection.setSelectionCalls).toEqual([
      { anchor: { id: 2, field: "b" }, focus: { id: 2, field: "b" } },
    ]);
    expect(calls).toContainEqual({ method: "setCellFocus", args: [2, "b"] });
  });

  it("without a selection controller, setSelection still just sets the active cell (regression)", () => {
    const { adapter, calls, seed } = makeAdapter();

    seed.expandedSortedRowIds = [0, 1, 2, 3];
    adapter.setSelection({
      start: { sheet: "", row: 1, col: 0 },
      end: { sheet: "", row: 2, col: 1 },
    });

    expect(calls).toContainEqual({ method: "setCellFocus", args: [1, "a"] });
  });
});
