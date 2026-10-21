import type { IRowNode } from "ag-grid-community";
import type { HyperFormula } from "hyperformula";
import type { HeaderPick } from "hyperformula-ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgGridAdapter, defaultHfRowOfNode } from "../src/agGridAdapter";
import { createFormulaCellEditor } from "../src/formulaCellEditor";
import type { HyperFormulaForAg } from "../src/types";
import {
  type FakeGridApi,
  STAMP_ROW_HEIGHT,
  buildEngine,
  buildGridDom,
  buildHeaderDom,
  makeFakeGridApi,
  stampGridGeometry,
} from "./helpers";

const SHEET = "Test";

function makeAdapter(
  fake: FakeGridApi,
  container: HTMLElement,
  engine: HyperFormula,
  readOnly?: () => boolean,
): AgGridAdapter {
  const adapter = new AgGridAdapter({
    gridApi: fake.api,
    container,
    hyperformula: engine as unknown as HyperFormulaForAg,
    sheetName: SHEET,
    ...(readOnly && { readOnly }),
  });

  fake.cellEditorClass = createFormulaCellEditor(() => adapter);

  return adapter;
}

describe("AgGridAdapter", () => {
  let engine: HyperFormula;
  let fake: FakeGridApi;
  let container: HTMLElement;
  let adapter: AgGridAdapter;

  beforeEach(() => {
    engine = buildEngine(
      [
        ["=1+2", 10, 20],
        [5, 6, 7],
        [8, 9, 10],
      ],
      SHEET,
    );
    fake = makeFakeGridApi(3, 3);
    container = buildGridDom(3, 3);
    adapter = makeAdapter(fake, container, engine);
  });

  afterEach(() => {
    adapter.destroy();
    document.body.innerHTML = "";
  });

  it("reports grid size from the api and column mapping", () => {
    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });
  });

  it("reports the model row count even when a filter shrinks the displayed rows", () => {
    fake.displayedRowCount = 1;

    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });
  });

  it("caches the model row count across repeated getGridSize calls", () => {
    const forEachNodeSpy = vi.spyOn(fake.api, "forEachNode");

    adapter.getGridSize();
    adapter.getGridSize();

    expect(forEachNodeSpy).toHaveBeenCalledTimes(1);
  });

  it("rescans the model row count after a modelUpdated event", () => {
    const forEachNodeSpy = vi.spyOn(fake.api, "forEachNode");

    adapter.getGridSize();
    fake.emit("modelUpdated", {});
    adapter.getGridSize();

    expect(forEachNodeSpy).toHaveBeenCalledTimes(2);
  });

  it("rescans the model row count after a rowDataUpdated event", () => {
    const forEachNodeSpy = vi.spyOn(fake.api, "forEachNode");

    adapter.getGridSize();
    fake.emit("rowDataUpdated", {});
    adapter.getGridSize();

    expect(forEachNodeSpy).toHaveBeenCalledTimes(2);
  });

  it("splits a contiguous model range into separate rects when sorting scatters it", () => {
    fake.displayOrder = [0, 2, 1];
    stampGridGeometry(container);
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 1, col: 2 } },
        color: "#ff0000",
      },
    ]);

    const items = [...container.querySelectorAll<HTMLElement>(".hfe-highlight__item")];
    const tops = items.map((item) => item.style.top).sort();

    expect(items).toHaveLength(2);
    expect(tops).toEqual(["0px", "40px"]);
  });

  it("merges a contiguous displayed range into a single rect", () => {
    stampGridGeometry(container);
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 1, col: 2 } },
        color: "#ff0000",
      },
    ]);

    const items = [...container.querySelectorAll<HTMLElement>(".hfe-highlight__item")];
    const item = items[0];

    if (!item) {
      throw new Error("expected a highlight rect");
    }

    expect(items).toHaveLength(1);
    expect(item.style.top).toBe("0px");
    expect(item.style.height).toBe("40px");
  });

  it("scans rendered cells once per render pass regardless of highlight count", () => {
    stampGridGeometry(container);

    const scanSpy = vi.spyOn(container, "querySelectorAll");

    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 0, col: 0 } },
        color: "#ff0000",
      },
      {
        range: { start: { sheet: "", row: 1, col: 1 }, end: { sheet: "", row: 1, col: 1 } },
        color: "#00ff00",
      },
      {
        range: { start: { sheet: "", row: 2, col: 2 }, end: { sheet: "", row: 2, col: 2 } },
        color: "#0000ff",
      },
    ]);

    const cellScans = scanSpy.mock.calls.filter(([selector]) => selector === ".ag-cell");

    expect(cellScans).toHaveLength(1);
  });

  it("resolves each row's display index once per pass, shared across every cell in that row", () => {
    stampGridGeometry(container);

    const displayIndexSpy = vi.spyOn(fake.api, "getDisplayedRowAtIndex");

    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 2, col: 2 } },
        color: "#ff0000",
      },
    ]);

    expect(displayIndexSpy).toHaveBeenCalledTimes(3);
  });

  it("rebuilds the rendered-cell index on the next render pass after a sort with no scroll", () => {
    stampGridGeometry(container);

    const targetHighlight = [
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 0, col: 0 } },
        color: "#ff0000",
      },
    ];

    adapter.setHighlights(targetHighlight);

    const beforeSort = [...container.querySelectorAll<HTMLElement>(".hfe-highlight__item")];

    expect(beforeSort[0]?.style.top).toBe("0px");

    const rowEls = [...container.querySelectorAll<HTMLElement>(".ag-row")];
    const firstRow = rowEls.find((rowEl) => rowEl.getAttribute("row-index") === "0");
    const lastRow = rowEls.find((rowEl) => rowEl.getAttribute("row-index") === "2");

    if (!firstRow || !lastRow) {
      throw new Error("expected rows at display index 0 and 2");
    }

    firstRow.setAttribute("row-index", "2");
    lastRow.setAttribute("row-index", "0");
    fake.displayOrder = [2, 1, 0];
    stampGridGeometry(container);

    adapter.setHighlights(targetHighlight);

    const afterSort = [...container.querySelectorAll<HTMLElement>(".hfe-highlight__item")];

    expect(afterSort[0]?.style.top).toBe(`${2 * STAMP_ROW_HEIGHT}px`);
  });

  it("reads a cell formula through the engine", () => {
    expect(adapter.getCellFormula({ sheet: "", row: 0, col: 0 })).toBe("=1+2");
  });

  it("walks getDataEdge to the last contiguous non-empty cell", () => {
    expect(adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down")).toEqual({
      sheet: "",
      row: 2,
      col: 0,
    });
  });

  it("clamps stepCell to grid bounds", () => {
    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "up")).toEqual({
      sheet: "",
      row: 0,
      col: 0,
    });
    expect(adapter.stepCell({ sheet: "", row: 0, col: 0 }, "right")).toEqual({
      sheet: "",
      row: 0,
      col: 1,
    });
  });

  it("focuses a cell and emits a single-cell selection on setActiveCell", () => {
    const seen: (number | null)[] = [];

    adapter.onSelectionChange((selection) => seen.push(selection?.active.row ?? null));
    adapter.setActiveCell({ sheet: "", row: 2, col: 1 });

    expect(fake.focused).toEqual({ rowIndex: 2, colId: "c1" });
    expect(seen).toContain(2);
  });

  it("emits a range selection and focuses the anchor on setSelection", () => {
    const ranges: string[] = [];

    adapter.onSelectionChange((selection) => {
      if (selection) {
        ranges.push(`${selection.range.start.row},${selection.range.end.row}`);
      }
    });
    adapter.setSelection({
      start: { sheet: "", row: 1, col: 0 },
      end: { sheet: "", row: 2, col: 1 },
    });

    expect(fake.focused).toEqual({ rowIndex: 1, colId: "c0" });
    expect(ranges).toContain("1,2");
  });

  it("starts a native AG edit on beginEdit and emits the mount with the formula seed", () => {
    const seen: { mount: HTMLElement; seed: string }[] = [];

    adapter.onInlineEditStart((mount, seed) => seen.push({ mount, seed }));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    expect(fake.editingCell).toEqual({ rowIndex: 0, colId: "c0" });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.seed).toBe("=1+2");
    expect(seen[0]?.mount.className).toBe("hfe-ag-inline-editor");
  });

  it("passes a printable seed through startEditingCell key", () => {
    const seeds: string[] = [];

    adapter.onInlineEditStart((_mount, seed) => seeds.push(seed));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 }, "7");

    expect(seeds).toEqual(["7"]);
  });

  it("maps Backspace and Delete edit-start keys to an empty seed", () => {
    const seeds: string[] = [];

    adapter.onInlineEditStart((_mount, seed) => seeds.push(seed));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 }, "Backspace");
    adapter.cancel();
    adapter.beginEdit({ sheet: "", row: 1, col: 2 }, "Delete");

    expect(seeds).toEqual(["", ""]);
  });

  it("re-centers the editor text when the inline editor becomes visible after a bar-first start", () => {
    const mounts: HTMLElement[] = [];

    adapter.onInlineEditStart((mount) => mounts.push(mount));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const mount = mounts[0];

    if (!mount) {
      throw new Error("expected an inline editor mount");
    }

    adapter.setInlineEditorVisible(false);

    const editorEl = document.createElement("div");

    editorEl.className = "hfe-editor";
    const overlayLine = document.createElement("div");

    overlayLine.className = "hfe-overlay";
    editorEl.appendChild(overlayLine);
    mount.appendChild(editorEl);
    adapter.setInlineEditorVisible(true);

    expect(mount.style.getPropertyValue("--hfe-ag-pad-y")).not.toBe("");
  });

  it("commits an edited value into the engine and stops the native edit", () => {
    adapter.beginEdit({ sheet: "", row: 1, col: 0 });
    adapter.commit("=6*7");

    expect(engine.getCellValue({ sheet: 0, row: 1, col: 0 })).toBe(42);
    expect(fake.refreshCount).toBeGreaterThan(0);
    expect(fake.editingCell).toBeNull();
    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();
  });

  it("moves the selection after a directional commit", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.commit("=2+2", "down");

    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 1, col: 0 });
  });

  it("emits inline-edit close when AG stops the edit on its own", () => {
    let closed = 0;

    adapter.onInlineEditClose(() => {
      closed += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    fake.api.stopEditing(true);

    expect(closed).toBe(1);
    expect(fake.editingCell).toBeNull();
  });

  it("closes the native AG editor when the inline editor is hidden for the formula bar", () => {
    let closed = 0;

    adapter.onInlineEditClose(() => {
      closed += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    expect(fake.editingCell).toEqual({ rowIndex: 0, colId: "c0" });

    adapter.setInlineEditorVisible(false);

    expect(fake.editingCell).toBeNull();
    expect(closed).toBe(0);
    expect(document.querySelector(".hfe-ag-inline-editor")).not.toBeNull();
  });

  it("keeps the formula-bar edit alive when AG defers the editor destroy", () => {
    let closed = 0;

    adapter.onInlineEditClose(() => {
      closed += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    (fake.api as { stopEditing: (cancel?: boolean) => void }).stopEditing = () => {
      fake.activeEditor = null;
      fake.editingCell = null;
    };

    adapter.setInlineEditorVisible(false);
    adapter.handleEditorDestroyed();

    expect(closed).toBe(0);
    expect(document.querySelector(".hfe-ag-inline-editor")).not.toBeNull();

    adapter.handleEditorDestroyed();

    expect(closed).toBe(1);
    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();
  });

  it("commits from the formula bar after the native editor was closed", () => {
    let closed = 0;

    adapter.onInlineEditClose(() => {
      closed += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.commit("=6*7");

    expect(engine.getCellValue({ sheet: 0, row: 0, col: 0 })).toBe(42);
    expect(closed).toBe(1);
    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();
  });

  it("cancels from the formula bar after the native editor was closed", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.cancel();

    expect(engine.getCellValue({ sheet: 0, row: 0, col: 0 })).toBe(3);
    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();
  });

  it("cancel stops the native edit without writing the engine", () => {
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });
    adapter.cancel();

    expect(engine.getCellValue({ sheet: 0, row: 1, col: 1 })).toBe(6);
    expect(fake.editingCell).toBeNull();
  });

  it("toggles suppressCellFocus around ref selection mode", () => {
    adapter.enterRefSelectionMode();
    expect(fake.gridOptions.suppressCellFocus).toBe(true);

    adapter.exitRefSelectionMode();
    expect(fake.gridOptions.suppressCellFocus).toBe(false);
  });

  it("emits the very first selection even when it is A1", () => {
    const seen: { row: number; col: number }[] = [];

    adapter.onSelectionChange((selection) => {
      if (selection) {
        seen.push({ row: selection.active.row, col: selection.active.col });
      }
    });
    fake.emit("cellFocused", {
      rowIndex: 0,
      column: { getColId: () => "c0" },
    });

    expect(seen).toEqual([{ row: 0, col: 0 }]);
  });

  it("ignores a cellFocused event for a pinned row", () => {
    const seen: unknown[] = [];

    adapter.onSelectionChange((selection) => {
      if (selection) {
        seen.push(selection);
      }
    });
    fake.emit("cellFocused", {
      rowIndex: 0,
      rowPinned: "top",
      column: { getColId: () => "c2" },
    });

    expect(seen).toHaveLength(0);
  });

  it("does not resolve a pinned-row cell as a body cell during a mid-edit pick", () => {
    const outside: { row: number; col: number }[] = [];
    const picks: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => outside.push({ row: address.row, col: address.col }));
    adapter.onCellPick((pick) => picks.push({ row: pick.ref.row, col: pick.ref.col }));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });
    adapter.enterRefSelectionMode(undefined, () => true);

    const pinnedContainer = document.createElement("div");

    pinnedContainer.className = "ag-floating-top";

    const pinnedRow = document.createElement("div");

    pinnedRow.className = "ag-row";
    pinnedRow.setAttribute("row-index", "0");

    const pinnedCell = document.createElement("div");

    pinnedCell.className = "ag-cell";
    pinnedCell.setAttribute("col-id", "c0");
    pinnedRow.appendChild(pinnedCell);
    pinnedContainer.appendChild(pinnedRow);
    container.appendChild(pinnedContainer);

    pinnedCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

    expect(picks).toHaveLength(0);
    expect(outside).toEqual([{ row: 1, col: 1 }]);
  });

  it("cancels an editor started on a pinned row before it opens", () => {
    const EditorClass = createFormulaCellEditor(() => adapter);
    const editor = new EditorClass();
    const cellEl = document.createElement("div");

    editor.init?.({
      eventKey: null,
      node: { rowIndex: 0, rowPinned: "top" },
      column: { getColId: () => "c0" },
      eGridCell: cellEl,
    } as never);

    expect(editor.isCancelBeforeStart?.()).toBe(true);
  });

  it("swallows a header mousedown mid-edit without committing, preserving the edit session", () => {
    buildHeaderDom(container as HTMLDivElement, 3);

    const outside: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => outside.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });
    adapter.enterRefSelectionMode(undefined, () => false);

    const headerCell = container.querySelector<HTMLElement>(
      '.ag-header-cell[col-id="c0"]',
    ) as HTMLElement;
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    headerCell.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(outside).toEqual([]);
  });

  it("syncs selection from a cellFocused grid event", () => {
    const seen: number[] = [];

    adapter.onSelectionChange((selection) => {
      if (selection) {
        seen.push(selection.active.col);
      }
    });
    fake.emit("cellFocused", {
      rowIndex: 1,
      column: { getColId: () => "c2" },
    });

    expect(seen).toContain(2);
  });

  it("swallows a mousedown on another cell while editing and emits an outside cell click", () => {
    const outside: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => outside.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode(undefined, () => false);

    const otherCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    ) as HTMLElement;
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    otherCell.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(outside).toEqual([{ row: 2, col: 1 }]);
    expect(fake.editingCell).toEqual({ rowIndex: 0, colId: "c0" });
  });

  it("restores the host's configured suppressCellFocus on ref-mode exit", () => {
    fake.gridOptions.suppressCellFocus = true;

    adapter.enterRefSelectionMode();
    adapter.exitRefSelectionMode();

    expect(fake.gridOptions.suppressCellFocus).toBe(true);
  });

  it("keeps the first-entry suppressCellFocus snapshot across nested ref-mode entries", () => {
    adapter.enterRefSelectionMode();
    adapter.enterRefSelectionMode(undefined, () => true);
    adapter.exitRefSelectionMode();

    expect(fake.gridOptions.suppressCellFocus).toBe(false);
  });

  it("commits instead of ref-picking when nothing entered ref selection mode", () => {
    const outside: { row: number; col: number }[] = [];
    const picks: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => outside.push({ row: address.row, col: address.col }));
    adapter.onCellPick((pick) => picks.push({ row: pick.ref.row, col: pick.ref.col }));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const otherCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    ) as HTMLElement;

    otherCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([]);
    expect(outside).toEqual([{ row: 2, col: 1 }]);
  });

  it("commits via outside-click when clicking empty canvas below the rows", () => {
    const received: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => received.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });

    const canvas = document.createElement("div");

    canvas.className = "ag-center-cols-viewport";
    container.appendChild(canvas);

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    canvas.dispatchEvent(event);

    expect(received).toEqual([{ row: 1, col: 1 }]);
    expect(event.defaultPrevented).toBe(true);
  });

  it("commits the in-flight edit when the pagination panel is clicked", () => {
    const received: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => received.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });

    const paging = document.createElement("div");

    paging.className = "ag-paging-panel";
    container.appendChild(paging);

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    paging.dispatchEvent(event);

    expect(received).toEqual([{ row: 1, col: 1 }]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("emits a single commit when pointerdown and mousedown fire for one paging click", () => {
    const received: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => received.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });

    const paging = document.createElement("div");

    paging.className = "ag-paging-panel";
    container.appendChild(paging);
    paging.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    paging.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

    expect(received).toEqual([{ row: 1, col: 1 }]);
  });

  it("commits the in-flight edit when an unmapped cell is clicked", () => {
    const received: { row: number; col: number }[] = [];

    adapter.onOutsideCellClick((address) => received.push({ row: address.row, col: address.col }));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const rowEl = container.querySelector<HTMLElement>('.ag-row[row-index="1"]');

    if (!rowEl) {
      throw new Error("expected a grid row");
    }

    const alienCell = document.createElement("div");

    alienCell.className = "ag-cell";
    alienCell.setAttribute("col-id", "actions");
    rowEl.appendChild(alienCell);

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    alienCell.dispatchEvent(event);

    expect(received).toEqual([{ row: 0, col: 0 }]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("begins a ref-pick drag instead when ref selection is active and eligible", () => {
    const picks: { row: number; col: number }[] = [];

    adapter.onCellPick((pick) => picks.push({ row: pick.ref.row, col: pick.ref.col }));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode(undefined, () => true);

    const otherCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    ) as HTMLElement;

    otherCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([{ row: 2, col: 1 }]);
    expect(fake.editingCell).toEqual({ rowIndex: 0, colId: "c0" });
  });

  it("attaches document move listeners only while a ref drag is active", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = makeAdapter(localFake, localContainer, engine);
    const moveAdds = () =>
      addSpy.mock.calls.filter(([type]) => type === "mousemove" || type === "pointermove").length;
    const moveRemoves = () =>
      removeSpy.mock.calls.filter(([type]) => type === "mousemove" || type === "pointermove")
        .length;

    addSpy.mockClear();
    removeSpy.mockClear();
    localAdapter.beginEdit({ sheet: "", row: 0, col: 0 });
    localAdapter.enterRefSelectionMode(undefined, () => true);

    const otherCell = localContainer.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    ) as HTMLElement;

    otherCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

    expect(moveAdds()).toBe(2);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(moveRemoves()).toBe(2);

    localAdapter.destroy();
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("swallows the trailing click on grid cells while editing so AG Grid never self-stops", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const otherCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="2"] .ag-cell[col-id="c1"]',
    ) as HTMLElement;
    const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });

    otherCell.dispatchEvent(clickEvent);

    expect(clickEvent.defaultPrevented).toBe(true);
    expect(fake.editingCell).toEqual({ rowIndex: 0, colId: "c0" });
  });

  it("emits switch-to-inline when the edited cell itself is clicked", () => {
    let switched = 0;

    adapter.onSwitchToInline(() => {
      switched += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const editedCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="0"] .ag-cell[col-id="c0"]',
    ) as HTMLElement;

    editedCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

    expect(switched).toBe(1);
  });

  it("does not open an editor when read-only", () => {
    const readOnlyEngine = buildEngine([["=1+2"]], SHEET);
    const readOnlyFake = makeFakeGridApi(1, 1);
    const readOnlyContainer = buildGridDom(1, 1);
    const readOnlyAdapter = makeAdapter(
      readOnlyFake,
      readOnlyContainer,
      readOnlyEngine,
      () => true,
    );

    readOnlyAdapter.beginEdit({ sheet: "", row: 0, col: 0 });

    expect(readOnlyFake.editingCell).toBeNull();
    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();

    readOnlyAdapter.destroy();
  });

  it("reports a mapping miss when the editor starts on an unmappable column", () => {
    const misses: string[] = [];
    const localAdapter = new AgGridAdapter({
      gridApi: fake.api,
      container,
      hyperformula: engine as unknown as HyperFormulaForAg,
      sheetName: SHEET,
      onMappingMiss: (context) => misses.push(context),
    });
    const cellEl = document.createElement("div");

    localAdapter.handleEditorStarted(cellEl, null, 0, "bogus");

    expect(misses).toHaveLength(1);
    expect(misses[0]).toContain("bogus");

    localAdapter.destroy();
  });

  it("resolves null for a node without hfRow data instead of its display index", () => {
    expect(defaultHfRowOfNode({ rowIndex: 5, data: undefined } as IRowNode)).toBeNull();
    expect(defaultHfRowOfNode({ rowIndex: 5, data: {} } as IRowNode)).toBeNull();
    expect(defaultHfRowOfNode({ rowIndex: 5, data: { hfRow: 2 } } as IRowNode)).toBe(2);
  });

  it("treats a null display row index as a mapping miss", () => {
    const misses: string[] = [];
    const localAdapter = new AgGridAdapter({
      gridApi: fake.api,
      container,
      hyperformula: engine as unknown as HyperFormulaForAg,
      sheetName: SHEET,
      onMappingMiss: (context) => misses.push(context),
    });
    const cellEl = document.createElement("div");

    localAdapter.handleEditorStarted(cellEl, null, null, "c0");

    expect(misses).toHaveLength(1);
    expect(document.querySelectorAll(".hfe-ag-inline-editor")).toHaveLength(0);

    localAdapter.destroy();
  });

  it("cancels the native edit when the editor starts on an unmappable column", () => {
    const misses: string[] = [];
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: engine as unknown as HyperFormulaForAg,
      sheetName: SHEET,
      onMappingMiss: (context) => misses.push(context),
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localFake.api.startEditingCell({ rowIndex: 0, colKey: "bogus" });

    expect(misses).toHaveLength(1);
    expect(localFake.activeEditor).toBeNull();
    expect(localFake.editingCell).toBeNull();

    localAdapter.destroy();
  });

  it("reports a mapping miss when beginEdit cannot resolve the row to a display index", () => {
    const misses: string[] = [];
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: engine as unknown as HyperFormulaForAg,
      sheetName: SHEET,
      rowIdForHfRow: () => "no-such-row",
      onMappingMiss: (context) => misses.push(context),
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localAdapter.beginEdit({ sheet: "", row: 7, col: 0 });

    expect(misses).toHaveLength(1);
    expect(misses[0]).toContain("beginEdit");
    expect(misses[0]).toContain("7");
    expect(localFake.editingCell).toBeNull();

    localAdapter.destroy();
  });

  it("removes grid event listeners on destroy", () => {
    adapter.destroy();

    expect(fake.handlers.get("cellFocused")?.size ?? 0).toBe(0);
  });

  it("completes cleanup even when stopEditing throws during destroy", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    (fake.api as { stopEditing: () => void }).stopEditing = () => {
      throw new Error("grid already gone");
    };

    expect(() => adapter.destroy()).toThrow("grid already gone");
    expect(fake.handlers.get("cellFocused")?.size ?? 0).toBe(0);
    expect(container.querySelector(".hfe-ag-editor-host")).toBeNull();
  });

  it("restores suppressCellFocus when stopEditing throws during destroy", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode();
    (fake.api as { stopEditing: () => void }).stopEditing = () => {
      throw new Error("grid already gone");
    };

    expect(() => adapter.destroy()).toThrow("grid already gone");
    expect(fake.gridOptions.suppressCellFocus).toBe(false);
  });

  it("restores suppressCellFocus on teardown when no close listener exits ref mode", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode();

    expect(fake.gridOptions.suppressCellFocus).toBe(true);

    adapter.cancel();

    expect(fake.gridOptions.suppressCellFocus).toBe(false);
  });

  it("tears down an abandoned formula-bar session when a new native edit starts", () => {
    let closed = 0;

    adapter.onInlineEditClose(() => {
      closed += 1;
    });
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);

    fake.api.startEditingCell({ rowIndex: 1, colKey: "c1" });

    expect(document.querySelectorAll(".hfe-ag-inline-editor")).toHaveLength(1);
    expect(closed).toBe(1);
  });

  it("resets inline visibility for each fresh editing session", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });

    const overlay = container.querySelector<HTMLElement>(".hfe-ag-inline-editor");

    expect(overlay).not.toBeNull();
    expect(overlay?.hidden).toBe(false);

    const editedCell = container.querySelector<HTMLElement>(
      '.ag-row[row-index="1"] .ag-cell[col-id="c1"]',
    );

    editedCell?.remove();
    fake.emit("bodyScroll", {});

    expect(overlay?.hidden).toBe(true);
  });

  it("refreshes only the changed rows on commit", () => {
    adapter.beginEdit({ sheet: "", row: 1, col: 1 });
    adapter.commit("=A1+1");

    const lastRefresh = fake.refreshCalls.at(-1);

    expect(lastRefresh?.force).toBe(true);
    expect(lastRefresh?.rowNodes).toHaveLength(1);
  });

  it("falls back to a full refresh when the engine returns no change list", () => {
    const stubEngine = {
      getCellValue: () => 1,
      setCellContents: () => undefined,
      getSheetId: () => 0,
    } as unknown as HyperFormulaForAg;
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: stubEngine,
      sheetName: SHEET,
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localAdapter.beginEdit({ sheet: "", row: 0, col: 0 });
    localAdapter.commit("5");

    const lastRefresh = localFake.refreshCalls.at(-1);

    expect(lastRefresh?.force).toBe(true);
    expect(lastRefresh?.rowNodes).toBeUndefined();

    localAdapter.destroy();
  });

  it("falls back to a full refresh for an address-less change (named expression)", () => {
    const stubEngine = {
      getCellValue: () => 1,
      setCellContents: () => [{ newValue: 5 }],
      getSheetId: () => 0,
    } as unknown as HyperFormulaForAg;
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: stubEngine,
      sheetName: SHEET,
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localAdapter.beginEdit({ sheet: "", row: 0, col: 0 });
    localAdapter.commit("5");

    const lastRefresh = localFake.refreshCalls.at(-1);

    expect(lastRefresh?.force).toBe(true);
    expect(lastRefresh?.rowNodes).toBeUndefined();

    localAdapter.destroy();
  });

  it("falls back to a full refresh when a changed row cannot be resolved to a node", () => {
    const stubEngine = {
      getCellValue: () => 1,
      setCellContents: () => [{ address: { sheet: 0, row: 1, col: 1 } }],
      getSheetId: () => 0,
    } as unknown as HyperFormulaForAg;
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: stubEngine,
      sheetName: SHEET,
      rowIdForHfRow: (hfRow: number) => (hfRow === 1 ? "no-such-row" : String(hfRow)),
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localAdapter.beginEdit({ sheet: "", row: 0, col: 0 });
    localAdapter.commit("5");

    const lastRefresh = localFake.refreshCalls.at(-1);

    expect(lastRefresh?.force).toBe(true);
    expect(lastRefresh?.rowNodes).toBeUndefined();

    localAdapter.destroy();
  });

  it("does not refresh when the change list is empty", () => {
    const stubEngine = {
      getCellValue: () => 1,
      setCellContents: () => [],
      getSheetId: () => 0,
    } as unknown as HyperFormulaForAg;
    const localFake = makeFakeGridApi(3, 3);
    const localContainer = buildGridDom(3, 3);
    const localAdapter = new AgGridAdapter({
      gridApi: localFake.api,
      container: localContainer,
      hyperformula: stubEngine,
      sheetName: SHEET,
    });

    localFake.cellEditorClass = createFormulaCellEditor(() => localAdapter);
    localAdapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const refreshCountBeforeCommit = localFake.refreshCalls.length;

    localAdapter.commit("5");

    expect(localFake.refreshCalls.length).toBe(refreshCountBeforeCommit);

    localAdapter.destroy();
  });

  it("does not latch suppressCloseOnDestroy when gridApi.stopEditing throws", () => {
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });

    const originalStopEditing = fake.api.stopEditing.bind(fake.api);
    let callCount = 0;

    fake.api.stopEditing = ((cancel?: boolean) => {
      callCount += 1;
      originalStopEditing(cancel);

      if (callCount === 1) {
        throw new Error("stopEditing boom");
      }
    }) as typeof fake.api.stopEditing;

    expect(() => adapter.setInlineEditorVisible(false)).toThrow("stopEditing boom");

    adapter.beginEdit({ sheet: "", row: 1, col: 1 });
    adapter.cancel();

    expect(document.querySelector(".hfe-ag-inline-editor")).toBeNull();
  });
});

describe("AgGridAdapter header picking", () => {
  let engine: HyperFormula;
  let fake: FakeGridApi;
  let container: HTMLElement;
  let adapter: AgGridAdapter;

  beforeEach(() => {
    engine = buildEngine(
      [
        ["=1+2", 10, 20],
        [5, 6, 7],
        [8, 9, 10],
      ],
      SHEET,
    );
    fake = makeFakeGridApi(3, 3);
    container = buildGridDom(3, 3);
    buildHeaderDom(container as HTMLDivElement, 3);
    adapter = makeAdapter(fake, container, engine);
  });

  afterEach(() => {
    adapter.destroy();
    document.body.innerHTML = "";
  });

  function headerCellAt(colId: string): HTMLElement {
    const headerCell = container.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`);

    if (!headerCell) {
      throw new Error(`expected header cell for ${colId}`);
    }

    return headerCell;
  }

  it("emits a column header pick for an eligible header click", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.enterRefSelectionMode();

    headerCellAt("c1").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([{ axis: "column", sheet: "", start: 1, end: 1, append: false }]);
  });

  it("extends the pick across headers on drag and emits the span", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.enterRefSelectionMode();

    headerCellAt("c0").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    headerCellAt("c2").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, buttons: 1 }));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([{ axis: "column", sheet: "", start: 0, end: 2, append: false }]);
  });

  it("emits nothing for an ineligible header click and leaves the event unprevented", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.enterRefSelectionMode(undefined, () => false);

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    headerCellAt("c1").dispatchEvent(event);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("tints the stamped header element for a whole-column highlight", () => {
    stampGridGeometry(container);
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 1 }, end: { sheet: "", row: 2, col: 1 } },
        color: "#ff0000",
        whole: "column",
      },
    ]);

    expect(headerCellAt("c1").style.backgroundColor).not.toBe("");
  });
});

describe("AgGridAdapter header picking during inline editing", () => {
  let engine: HyperFormula;
  let fake: FakeGridApi;
  let container: HTMLElement;
  let adapter: AgGridAdapter;

  beforeEach(() => {
    engine = buildEngine(
      [
        ["=1+2", 10, 20],
        [5, 6, 7],
        [8, 9, 10],
      ],
      SHEET,
    );
    fake = makeFakeGridApi(3, 3);
    container = buildGridDom(3, 3);
    buildHeaderDom(container as HTMLDivElement, 3);
    adapter = makeAdapter(fake, container, engine);
  });

  afterEach(() => {
    adapter.destroy();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  function headerCellAt(colId: string): HTMLElement {
    const headerCell = container.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`);

    if (!headerCell) {
      throw new Error(`expected header cell for ${colId}`);
    }

    return headerCell;
  }

  it("emits a single-column header pick for an eligible click while editing", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode();

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    headerCellAt("c1").dispatchEvent(event);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([{ axis: "column", sheet: "", start: 1, end: 1, append: false }]);
    expect(event.defaultPrevented).toBe(true);
  });

  it("drags a header pick across columns and emits the span on mouseup", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode();

    headerCellAt("c0").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    vi.spyOn(document, "elementFromPoint").mockReturnValue(headerCellAt("c2"));
    document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, buttons: 1 }));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([{ axis: "column", sheet: "", start: 0, end: 2, append: false }]);
  });

  it("cancels an in-flight header drag when ref-selection mode exits", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode();

    headerCellAt("c0").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    adapter.exitRefSelectionMode();
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([]);
  });

  it("swallows an ineligible header click while editing and emits no pick", () => {
    const picks: HeaderPick[] = [];

    adapter.onHeaderPick((pick) => picks.push(pick));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.enterRefSelectionMode(undefined, () => false);

    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });

    headerCellAt("c1").dispatchEvent(event);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

    expect(picks).toEqual([]);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("themeClassName", () => {
  let engine: HyperFormula;

  beforeEach(() => {
    engine = buildEngine([[1]], SHEET);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("reads the theme-params class from a descendant styled root (vanilla createGrid shape)", () => {
    const container = buildGridDom(1, 1);
    const styled = document.createElement("div");

    styled.className = "ag-styled-root ag-theme-params-7";
    container.appendChild(styled);

    const fake = makeFakeGridApi(1, 1);
    const adapter = makeAdapter(fake, container, engine);

    expect(adapter.themeClassName).toBe("ag-theme-params-7");
    adapter.destroy();
  });

  it("reads the theme-params class from an ancestor styled root (AgGridReact nested shape)", () => {
    const styledAncestor = document.createElement("div");

    styledAncestor.className = "ag-styled-root ag-theme-params-3";
    document.body.appendChild(styledAncestor);

    const container = buildGridDom(1, 1);

    styledAncestor.appendChild(container);

    const fake = makeFakeGridApi(1, 1);
    const adapter = makeAdapter(fake, container, engine);

    expect(adapter.themeClassName).toBe("ag-theme-params-3");
    adapter.destroy();
  });

  it("returns undefined when no styled root is present", () => {
    const container = buildGridDom(1, 1);
    const fake = makeFakeGridApi(1, 1);
    const adapter = makeAdapter(fake, container, engine);

    expect(adapter.themeClassName).toBeUndefined();
    adapter.destroy();
  });
});
