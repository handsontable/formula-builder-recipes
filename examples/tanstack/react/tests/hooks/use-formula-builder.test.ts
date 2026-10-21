import type { ColumnPinningState, Table } from "@tanstack/react-table";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/adapter/tanStackTableAdapter", () => ({
  TanStackTableAdapter: vi.fn().mockImplementation(() => ({
    onChange: vi.fn().mockReturnValue(() => {}),
    getSelected: vi.fn(() => ({ row: 0, col: 0 })),
    getSelectedRange: vi.fn(() => ({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } })),
    setSelectedRange: vi.fn(),
    setActiveWithinRange: vi.fn(),
    isEditing: vi.fn(() => false),
    isRefSelectionActive: vi.fn(() => false),
    setSelected: vi.fn(),
    focusSelectedCell: vi.fn(),
    openEditor: vi.fn(),
    commit: vi.fn(),
    stepCell: vi.fn(),
    getDataEdge: vi.fn(),
    scrollCellIntoView: vi.fn(),
    notifyStructureChange: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock("hyperformula-ui", async (importOriginal) => {
  const mod = await importOriginal<typeof import("hyperformula-ui")>();

  return {
    ...mod,
    FormulaBuilder: vi.fn().mockImplementation(() => ({
      destroy: vi.fn(),
      editor: {
        getValue: vi.fn(() => ""),
        isRefSelectionActive: vi.fn(() => false),
        closeUnbalancedParens: vi.fn(),
      },
    })),
  };
});

import { FormulaBuilder } from "hyperformula-ui";
import type { HyperFormulaForTanStack } from "../../src/adapter/tanStackTableAdapter";
import { TanStackTableAdapter } from "../../src/adapter/tanStackTableAdapter";
import type {
  FormulaBuilderConnectors,
  UseFormulaBuilderOptions,
} from "../../src/hooks/useFormulaBuilder";
import { useFormulaBuilder } from "../../src/hooks/useFormulaBuilder";
import type { TanStackCellLike, TanStackTableLike } from "../../src/types";
import type { RowData } from "../helpers";
import { columns, data, makeHyperformulaMock } from "../helpers";

interface MockAdapter {
  onChange: ReturnType<typeof vi.fn>;
  getSelected: ReturnType<typeof vi.fn>;
  getSelectedRange: ReturnType<typeof vi.fn>;
  setSelectedRange: ReturnType<typeof vi.fn>;
  setActiveWithinRange: ReturnType<typeof vi.fn>;
  isEditing: ReturnType<typeof vi.fn>;
  isRefSelectionActive: ReturnType<typeof vi.fn>;
  setSelected: ReturnType<typeof vi.fn>;
  focusSelectedCell: ReturnType<typeof vi.fn>;
  openEditor: ReturnType<typeof vi.fn>;
  commit: ReturnType<typeof vi.fn>;
  stepCell: ReturnType<typeof vi.fn>;
  getDataEdge: ReturnType<typeof vi.fn>;
  scrollCellIntoView: ReturnType<typeof vi.fn>;
  notifyStructureChange: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

interface MockBuilder {
  destroy: ReturnType<typeof vi.fn>;
  editor: {
    getValue: ReturnType<typeof vi.fn>;
    isRefSelectionActive: ReturnType<typeof vi.fn>;
    closeUnbalancedParens: ReturnType<typeof vi.fn>;
  };
}

describe("useFormulaBuilder", () => {
  let mountPoint: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);
    root = createRoot(mountPoint);
    vi.mocked(TanStackTableAdapter).mockClear();
    vi.mocked(FormulaBuilder).mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    mountPoint.remove();
  });

  async function mountWithContainer(
    hyperformula: HyperFormulaForTanStack,
    extraOptions: Partial<UseFormulaBuilderOptions> = {},
  ): Promise<{ instance: FormulaBuilderConnectors; adapter: MockAdapter; builder: MockBuilder }> {
    let instance: FormulaBuilderConnectors | null = null;

    function Probe(): ReturnType<typeof createElement> {
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });

      instance = useFormulaBuilder({ table, hyperformula, ...extraOptions });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    if (!instance) {
      throw new Error("instance not captured");
    }

    const adapter = vi.mocked(TanStackTableAdapter).mock.results[0]?.value as MockAdapter;
    const builder = vi.mocked(FormulaBuilder).mock.results[0]?.value as MockBuilder;

    return { instance, adapter, builder };
  }

  it("creates no builder until containerRef receives an element", async () => {
    function Probe(): null {
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });

      useFormulaBuilder({ table, hyperformula: makeHyperformulaMock() });

      return null;
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    expect(vi.mocked(TanStackTableAdapter)).not.toHaveBeenCalled();
    expect(vi.mocked(FormulaBuilder)).not.toHaveBeenCalled();
  });

  it("creates adapter and builder when containerRef attaches", async () => {
    await mountWithContainer(makeHyperformulaMock());

    expect(vi.mocked(TanStackTableAdapter)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);
  });

  it("passes a table-derived getGridSize accessor to the adapter", async () => {
    await mountWithContainer(makeHyperformulaMock());

    const adapterOptions = vi.mocked(TanStackTableAdapter).mock.calls[0]?.[0];

    expect(adapterOptions?.getGridSize?.()).toEqual({ rows: 3, cols: 3 });
  });

  it("destroys adapter and builder when containerRef detaches", async () => {
    const hyperformula = makeHyperformulaMock();
    let setShow: (show: boolean) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [show, updateShow] = useState(true);
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });
      const instance = useFormulaBuilder({ table, hyperformula });

      setShow = updateShow;

      return createElement(
        "div",
        null,
        show ? createElement("div", { ref: instance.containerRef }) : null,
      );
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const adapter = vi.mocked(TanStackTableAdapter).mock.results[0]?.value as MockAdapter;
    const builder = vi.mocked(FormulaBuilder).mock.results[0]?.value as MockBuilder;

    await act(async () => {
      setShow(false);
    });

    expect(adapter.destroy).toHaveBeenCalledTimes(1);
    expect(builder.destroy).toHaveBeenCalledTimes(1);
  });

  it("returns an identity-stable instance across rerenders", async () => {
    const seen: FormulaBuilderConnectors[] = [];
    let forceRerender: () => void = () => {};

    function Probe(): null {
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });

      seen.push(useFormulaBuilder({ table, hyperformula: makeHyperformulaMock() }));

      return null;
    }

    function Host(): ReturnType<typeof createElement> {
      const [, setTick] = useState(0);

      forceRerender = () => setTick((count) => count + 1);

      return createElement(Probe);
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    await act(async () => {
      forceRerender();
    });

    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
  });

  it("recreates the builder when column pinning changes", async () => {
    const hyperformula = makeHyperformulaMock();
    let updatePinning: (pinning: ColumnPinningState) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [pinning, setPinning] = useState<ColumnPinningState>({});
      const table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnPinning: pinning },
      });
      const instance = useFormulaBuilder({ table, hyperformula });

      updatePinning = setPinning;

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    await act(async () => {
      updatePinning({ left: ["1"] });
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(2);
  });

  it("does not recreate on unrelated rerenders with equal popups", async () => {
    const hyperformula = makeHyperformulaMock();
    let forceRerender: () => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [, setTick] = useState(0);
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });
      const instance = useFormulaBuilder({
        table,
        hyperformula,
        popups: { suggestions: { showClose: true } },
      });

      forceRerender = () => setTick((count) => count + 1);

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    await act(async () => {
      forceRerender();
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);
  });

  it("passes pinning-derived predicates to the adapter", async () => {
    const hyperformula = makeHyperformulaMock();

    function Probe(): ReturnType<typeof createElement> {
      const table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnPinning: { left: ["1"] } },
      });
      const instance = useFormulaBuilder({ table, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const adapterOptions = vi.mocked(TanStackTableAdapter).mock.calls[0]?.[0];

    expect(adapterOptions?.isColFrozen?.(1)).toBe(true);
    expect(adapterOptions?.isColFrozen?.(0)).toBe(false);
  });

  it("does not recreate the builder when only column order changes, and cell coords follow the new position", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, updateOrder] = useState<string[]>(["0", "1", "2"]);

      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: updateOrder,
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    const cellBefore = captured.table?.getRowModel().rows[0]?.getVisibleCells()[2];

    if (!cellBefore) {
      throw new Error("cell not found");
    }

    expect(captured.instance?.getCellProps(cellBefore)["data-col"]).toBe(2);

    const table = captured.table;

    if (!table) {
      throw new Error("table not captured");
    }

    await act(async () => {
      table.setColumnOrder(["2", "0", "1"]);
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    const cellAfter = captured.table?.getRowModel().rows[0]?.getVisibleCells()[0];

    if (!cellAfter) {
      throw new Error("cell not found");
    }

    expect(cellAfter.column.id).toBe("2");
    expect(captured.instance?.getCellProps(cellAfter)["data-col"]).toBe(0);
  });

  it("getCellProps carries gridcell a11y state for the selected cell", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): ReturnType<typeof createElement> {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const rowCells = captured.table?.getRowModel().rows[0]?.getVisibleCells();
    const selectedCell = rowCells?.[0];
    const otherCell = rowCells?.[1];

    if (!selectedCell || !otherCell) {
      throw new Error("cells not found");
    }

    const selectedProps = captured.instance?.getCellProps(selectedCell);
    const otherProps = captured.instance?.getCellProps(otherCell);

    expect(selectedProps?.tabIndex).toBe(0);
    expect(selectedProps?.["aria-selected"]).toBe(true);
    expect(otherProps?.tabIndex).toBe(-1);
    expect(otherProps?.["aria-selected"]).toBe(false);
  });

  it("getCellProps marks an error cell invalid for assistive technology", async () => {
    const hyperformula = makeHyperformulaMock();

    vi.mocked(hyperformula.getCellValue).mockReturnValue({
      type: "REF",
      value: "#REF!",
    } as never);
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): ReturnType<typeof createElement> {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const cell = captured.table?.getRowModel().rows[0]?.getVisibleCells()[0];

    if (!cell) {
      throw new Error("cell not found");
    }

    const props = captured.instance?.getCellProps(cell);

    expect(props?.["data-hfe-error"]).toBe("#REF!");
    expect(props?.["aria-invalid"]).toBe(true);
  });

  it("resolves the sheet id once per render regardless of cell count", async () => {
    const hyperformula = makeHyperformulaMock();
    const { instance } = await mountWithContainer(hyperformula);
    const getSheetId = hyperformula.getSheetId;

    if (!getSheetId) {
      throw new Error("getSheetId not mocked");
    }

    vi.mocked(getSheetId).mockClear();

    for (let cellIndex = 0; cellIndex < 100; cellIndex += 1) {
      instance.getCellProps(fakeCell(String(cellIndex), "0"));
    }

    expect(vi.mocked(getSheetId)).not.toHaveBeenCalled();
  });

  it("shares one engine read across getCellProps and getCellValue for the same cell", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): ReturnType<typeof createElement> {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const cell = captured.table?.getRowModel().rows[0]?.getVisibleCells()[0];

    if (!cell) {
      throw new Error("cell not found");
    }

    const getCellValue = vi.mocked(hyperformula.getCellValue);

    getCellValue.mockClear();
    captured.instance?.getCellProps(cell);
    captured.instance?.getCellValue(cell);

    expect(getCellValue).toHaveBeenCalledTimes(1);
  });

  it("clears the cached error read after an engine change so a fixed cell shows fresh state", async () => {
    const hyperformula = makeHyperformulaMock();
    const { instance, adapter } = await mountWithContainer(hyperformula);
    const cell = fakeCell("0", "0");

    vi.mocked(hyperformula.getCellValue).mockReturnValue({
      type: "REF",
      value: "#REF!",
    } as never);

    expect(instance.getCellProps(cell)["data-hfe-error"]).toBe("#REF!");

    vi.mocked(hyperformula.getCellValue).mockReturnValue(null);

    expect(instance.getCellProps(cell)["data-hfe-error"]).toBe("#REF!");

    const notifyEngineChange = adapter.onChange.mock.calls[0]?.[0] as (() => void) | undefined;

    if (!notifyEngineChange) {
      throw new Error("onChange listener not captured");
    }

    await act(async () => {
      notifyEngineChange();
    });

    expect(instance.getCellProps(cell)["data-hfe-error"]).toBeUndefined();
  });

  it("bumps the change version and clears the cell value cache when the engine emits valuesUpdated, with no adapter interaction", async () => {
    const hyperformula = makeHyperformulaMock();
    const { instance } = await mountWithContainer(hyperformula);
    const cell = fakeCell("0", "0");

    vi.mocked(hyperformula.getCellValue).mockReturnValue("before" as never);
    expect(instance.getCellValue(cell)).toBe("before");

    vi.mocked(hyperformula.getCellValue).mockReturnValue("after" as never);

    const registerValuesUpdated = hyperformula.on;

    if (!registerValuesUpdated) {
      throw new Error("hyperformula.on not mocked");
    }

    const calls = vi.mocked(registerValuesUpdated).mock.calls as Array<
      [string, (...args: unknown[]) => void]
    >;
    const onValuesUpdated = calls.find(([event]) => event === "valuesUpdated")?.[1] as
      | (() => void)
      | undefined;

    if (!onValuesUpdated) {
      throw new Error("valuesUpdated listener not registered");
    }

    await act(async () => {
      onValuesUpdated();
    });

    expect(instance.getCellValue(cell)).toBe("after");
  });

  it("clears the cached cell value when the resolved sheet id changes within a render, e.g. after a rename", async () => {
    const hyperformula = makeHyperformulaMock();
    const getSheetId = hyperformula.getSheetId;

    if (!getSheetId) {
      throw new Error("getSheetId not mocked");
    }

    vi.mocked(getSheetId).mockReturnValue(0);
    vi.mocked(hyperformula.getCellValue).mockImplementation(
      ({ sheet }: { sheet: number }) => (sheet === 0 ? "sheet-a-value" : "sheet-b-value") as never,
    );

    const captured: { instance: FormulaBuilderConnectors | null; rerender: (() => void) | null } = {
      instance: null,
      rerender: null,
    };

    function Probe(): ReturnType<typeof createElement> {
      const [, forceRerender] = useState(0);
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });

      captured.instance = useFormulaBuilder({ table, hyperformula });
      captured.rerender = () => forceRerender((value) => value + 1);

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const cell = fakeCell("0", "0");

    expect(captured.instance?.getCellValue(cell)).toBe("sheet-a-value");

    vi.mocked(getSheetId).mockReturnValue(1);

    await act(async () => {
      captured.rerender?.();
    });

    expect(captured.instance?.getCellValue(cell)).toBe("sheet-b-value");
  });

  it("getCellProps keeps cell 0,0 as the tab stop when nothing is selected", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): ReturnType<typeof createElement> {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const adapter = vi.mocked(TanStackTableAdapter).mock.results[0]?.value as MockAdapter;

    adapter.getSelected.mockReturnValue(null);

    const rowCells = captured.table?.getRowModel().rows[0]?.getVisibleCells();
    const firstCell = rowCells?.[0];
    const otherCell = rowCells?.[1];

    if (!firstCell || !otherCell) {
      throw new Error("cells not found");
    }

    const firstProps = captured.instance?.getCellProps(firstCell);
    const otherProps = captured.instance?.getCellProps(otherCell);

    expect(firstProps?.tabIndex).toBe(0);
    expect(firstProps?.["aria-selected"]).toBe(false);
    expect(otherProps?.tabIndex).toBe(-1);
    expect(otherProps?.["aria-selected"]).toBe(false);
  });

  it("getRowHeaderProps and getColHeaderProps resolve HF indexes matching current position", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): null {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return null;
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const row = captured.table?.getRowModel().rows[1];
    const header = captured.table?.getHeaderGroups()[0]?.headers[2];

    if (!row || !header) {
      throw new Error("row or header not found");
    }

    expect(captured.instance?.getRowHeaderProps(row)["data-header-row"]).toBe(1);
    expect(captured.instance?.getColHeaderProps(header)["data-header-col"]).toBe(2);
  });

  it("getColHeaderProps follows the column's new position after a column reorder", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, updateOrder] = useState<string[]>(["0", "1", "2"]);

      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: updateOrder,
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: captured.instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const headerBefore = captured.table?.getHeaderGroups()[0]?.headers[2];

    if (!headerBefore) {
      throw new Error("header not found");
    }

    expect(headerBefore.column.id).toBe("2");
    expect(captured.instance?.getColHeaderProps(headerBefore)["data-header-col"]).toBe(2);

    const table = captured.table;

    if (!table) {
      throw new Error("table not captured");
    }

    await act(async () => {
      table.setColumnOrder(["2", "0", "1"]);
    });

    const headerAfter = captured.table?.getHeaderGroups()[0]?.headers[0];

    if (!headerAfter) {
      throw new Error("header not found");
    }

    expect(headerAfter.column.id).toBe("2");
    expect(captured.instance?.getColHeaderProps(headerAfter)["data-header-col"]).toBe(0);
  });

  it("getCellProps maps a TanStack cell to HF coords via row.index and leaf index", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: {
      instance: FormulaBuilderConnectors | null;
      table: Table<RowData> | null;
    } = { instance: null, table: null };

    function Probe(): null {
      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
      });
      captured.instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return null;
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const cell = captured.table?.getRowModel().rows[1]?.getVisibleCells()[2];

    if (!cell) {
      throw new Error("cell not found");
    }

    const props = captured.instance?.getCellProps(cell);

    expect(props?.["data-row"]).toBe(1);
    expect(props?.["data-col"]).toBe(2);
  });

  function fakeCell(rowId: string, columnId: string): TanStackCellLike {
    return { row: { id: rowId, index: Number(rowId) }, column: { id: columnId } };
  }

  function fakeMouseEvent(overrides: Partial<ReactMouseEvent> = {}): ReactMouseEvent {
    return {
      shiftKey: false,
      metaKey: false,
      ctrlKey: false,
      button: 0,
      ...overrides,
    } as ReactMouseEvent;
  }

  it("cell onClick selects directly when not editing", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);

    instance.getCellProps(fakeCell("2", "1")).onClick(fakeMouseEvent());

    expect(adapter.setSelected).toHaveBeenCalledWith(2, 1);
    expect(adapter.commit).not.toHaveBeenCalled();
  });

  it("cell onClick closes parens and commits the editor value first when editing outside ref-selection", async () => {
    const { instance, adapter, builder } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(true);
    builder.editor.isRefSelectionActive.mockReturnValue(false);
    builder.editor.getValue.mockReturnValue("=A1+1");

    instance.getCellProps(fakeCell("1", "2")).onClick(fakeMouseEvent());

    expect(builder.editor.closeUnbalancedParens).toHaveBeenCalledTimes(1);
    expect(adapter.commit).toHaveBeenCalledWith("=A1+1");
    expect(adapter.setSelected).toHaveBeenCalledWith(1, 2);
  });

  it("cell onClick is a no-op while the caret can still take a reference", async () => {
    const { instance, adapter, builder } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(true);
    builder.editor.isRefSelectionActive.mockReturnValue(true);

    instance.getCellProps(fakeCell("1", "1")).onClick(fakeMouseEvent());

    expect(adapter.commit).not.toHaveBeenCalled();
    expect(adapter.setSelected).not.toHaveBeenCalled();
  });

  it("cell onClick is a no-op when shift-clicking (mousedown already extended the range)", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);

    instance.getCellProps(fakeCell("2", "1")).onClick(fakeMouseEvent({ shiftKey: true }));

    expect(adapter.setSelected).not.toHaveBeenCalled();
  });

  it("getCellProps marks a cell in-range when the selection spans multiple cells", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 1 },
    });

    expect(instance.getCellProps(fakeCell("1", "1"))["data-hfe-in-range"]).toBe("");
    expect(instance.getCellProps(fakeCell("2", "2"))["data-hfe-in-range"]).toBeUndefined();
  });

  it("getCellProps marks which range edges a cell touches", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 2, col: 1 },
      focus: { row: 0, col: 0 },
    });

    expect(instance.getCellProps(fakeCell("0", "0"))["data-hfe-range-edge"]).toBe("top left");
    expect(instance.getCellProps(fakeCell("2", "1"))["data-hfe-range-edge"]).toBe("bottom right");
    expect(instance.getCellProps(fakeCell("1", "0"))["data-hfe-range-edge"]).toBe("left");
    expect(instance.getCellProps(fakeCell("1", "1"))["data-hfe-range-edge"]).toBe("right");
  });

  it("getCellProps has no in-range attribute for a single-cell selection", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });

    expect(instance.getCellProps(fakeCell("0", "0"))["data-hfe-in-range"]).toBeUndefined();
  });

  it("onMouseDown with shiftKey extends the range from the current anchor", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });

    instance.getCellProps(fakeCell("2", "1")).onMouseDown(fakeMouseEvent({ shiftKey: true }));

    expect(adapter.setSelectedRange).toHaveBeenCalledWith({ row: 0, col: 0 }, { row: 2, col: 1 });
  });

  it("onMouseDown without shiftKey starts a fresh single-cell selection", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);

    instance.getCellProps(fakeCell("2", "1")).onMouseDown(fakeMouseEvent());

    expect(adapter.setSelectedRange).toHaveBeenCalledWith({ row: 2, col: 1 }, { row: 2, col: 1 });
  });

  it("onMouseDown is inert while the adapter is editing", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(true);

    instance.getCellProps(fakeCell("2", "1")).onMouseDown(fakeMouseEvent());

    expect(adapter.setSelectedRange).not.toHaveBeenCalled();
  });

  it("onMouseDown and shift+ArrowDown are inert while ref-picking is active", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.isRefSelectionActive.mockReturnValue(true);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });

    const cellProps = instance.getCellProps(fakeCell("2", "1"));

    cellProps.onMouseDown(fakeMouseEvent());

    expect(adapter.setSelectedRange).not.toHaveBeenCalled();

    cellProps.onKeyDown({
      key: "ArrowDown",
      shiftKey: true,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.stepCell).not.toHaveBeenCalled();
    expect(adapter.setSelectedRange).not.toHaveBeenCalled();
  });

  it("onKeyDown shift+ArrowDown extends the focus without moving the anchor", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 0 });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: true,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(adapter.stepCell).toHaveBeenCalledWith({ sheet: "", row: 0, col: 0 }, "down");
    expect(adapter.setSelectedRange).toHaveBeenCalledWith({ row: 0, col: 0 }, { row: 1, col: 0 });
    expect(preventDefault).toHaveBeenCalled();
  });

  it("onKeyDown plain ArrowDown collapses the selection to a single cell", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 1 },
    });
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 0 });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(adapter.stepCell).toHaveBeenCalledWith({ sheet: "", row: 0, col: 0 }, "down");
    expect(adapter.setSelected).toHaveBeenCalledWith(1, 0);
    expect(adapter.setSelectedRange).not.toHaveBeenCalled();
  });

  it("onKeyDown meta+ArrowDown jumps the selection to the data edge", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });
    adapter.getDataEdge.mockReturnValue({ sheet: "", row: 7, col: 0 });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      metaKey: true,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(adapter.getDataEdge).toHaveBeenCalledWith({ sheet: "", row: 0, col: 0 }, "down");
    expect(adapter.stepCell).not.toHaveBeenCalled();
    expect(adapter.setSelected).toHaveBeenCalledWith(7, 0);
    expect(adapter.scrollCellIntoView).toHaveBeenCalledWith({ sheet: "", row: 7, col: 0 });
    expect(preventDefault).toHaveBeenCalled();
  });

  it("onKeyDown ctrl+ArrowRight jumps the selection to the data edge", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 2, col: 1 },
      focus: { row: 2, col: 1 },
    });
    adapter.getSelected.mockReturnValue({ row: 2, col: 1 });
    adapter.getDataEdge.mockReturnValue({ sheet: "", row: 2, col: 5 });

    instance.getCellProps(fakeCell("2", "1")).onKeyDown({
      key: "ArrowRight",
      shiftKey: false,
      ctrlKey: true,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.getDataEdge).toHaveBeenCalledWith({ sheet: "", row: 2, col: 1 }, "right");
    expect(adapter.setSelected).toHaveBeenCalledWith(2, 5);
  });

  it("onKeyDown shift+meta+ArrowDown extends the range to the data edge", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 1, col: 0 },
    });
    adapter.getDataEdge.mockReturnValue({ sheet: "", row: 7, col: 0 });

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: true,
      metaKey: true,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.getDataEdge).toHaveBeenCalledWith({ sheet: "", row: 1, col: 0 }, "down");
    expect(adapter.setSelectedRange).toHaveBeenCalledWith({ row: 0, col: 0 }, { row: 7, col: 0 });
    expect(adapter.setSelected).not.toHaveBeenCalled();
    expect(adapter.scrollCellIntoView).toHaveBeenCalledWith({ sheet: "", row: 7, col: 0 });
  });

  it("onKeyDown plain arrow moves DOM focus to the newly selected cell", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 0 });

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.focusSelectedCell).toHaveBeenCalledTimes(1);
  });

  it("onKeyDown arrow navigation is inert while the adapter is editing", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(true);

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(adapter.stepCell).not.toHaveBeenCalled();
    expect(adapter.setSelected).not.toHaveBeenCalled();
    expect(adapter.setSelectedRange).not.toHaveBeenCalled();
  });

  it("onKeyDown plain arrow collapses to the active cell (not the anchor) and steps from it", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 2 },
    });
    adapter.getSelected.mockReturnValue({ row: 1, col: 2 });
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 1 });

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowLeft",
      shiftKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.stepCell).toHaveBeenCalledWith({ sheet: "", row: 1, col: 2 }, "left");
    expect(adapter.setSelected).toHaveBeenCalledWith(1, 1);
  });

  it("onKeyDown Tab moves the active cell row-major within an unchanged multi-cell range", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 2 },
    });
    adapter.getSelected.mockReturnValue({ row: 0, col: 0 });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "Tab",
      shiftKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(preventDefault).toHaveBeenCalled();
    expect(adapter.setActiveWithinRange).toHaveBeenCalledWith({ row: 0, col: 1 });
    expect(adapter.setSelectedRange).not.toHaveBeenCalled();
    expect(adapter.focusSelectedCell).toHaveBeenCalledTimes(1);
  });

  it("onKeyDown Tab traps focus by wrapping from the last cell back to the first", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 2 },
    });
    adapter.getSelected.mockReturnValue({ row: 2, col: 2 });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("2", "2")).onKeyDown({
      key: "Tab",
      shiftKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(preventDefault).toHaveBeenCalled();
    expect(adapter.setActiveWithinRange).toHaveBeenCalledWith({ row: 0, col: 0 });
  });

  it("onKeyDown Shift+Tab reverses the row-major walk", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 2, col: 2 },
    });
    adapter.getSelected.mockReturnValue({ row: 0, col: 0 });

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "Tab",
      shiftKey: true,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.setActiveWithinRange).toHaveBeenCalledWith({ row: 2, col: 2 });
  });

  it("onKeyDown Tab is native (no trap) for a single-cell selection", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "Tab",
      shiftKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(adapter.setActiveWithinRange).not.toHaveBeenCalled();
  });

  it("cell onDoubleClick opens the editor at the cell", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    instance.getCellProps(fakeCell("2", "0")).onDoubleClick();

    expect(adapter.openEditor).toHaveBeenCalledWith(2, 0, undefined);
  });

  it("onKeyDown printable key opens the editor seeded with the char", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    const preventDefault = vi.fn();

    instance.getCellProps(fakeCell("1", "2")).onKeyDown({
      key: "a",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault,
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).toHaveBeenCalledWith(1, 2, "a");
    expect(preventDefault).toHaveBeenCalled();
  });

  it("onKeyDown Enter opens the editor without a seed", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "Enter",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).toHaveBeenCalledWith(0, 0, undefined);
  });

  it("onKeyDown ctrl+letter does not open the editor", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "c",
      shiftKey: false,
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).not.toHaveBeenCalled();
  });

  it("a custom shouldStartEdit predicate replaces the default", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock(), {
      shouldStartEdit: (event) => (event.key === "q" ? { seed: "Q!" } : null),
    });

    const cellProps = instance.getCellProps(fakeCell("0", "1"));

    cellProps.onKeyDown({
      key: "Enter",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).not.toHaveBeenCalled();

    cellProps.onKeyDown({
      key: "q",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).toHaveBeenCalledWith(0, 1, "Q!");
  });

  it("shouldStartEdit returning null everywhere disables keyboard edit-start but keeps navigation", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock(), {
      shouldStartEdit: () => null,
    });

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 0 });

    const cellProps = instance.getCellProps(fakeCell("0", "0"));

    cellProps.onKeyDown({
      key: "a",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).not.toHaveBeenCalled();

    cellProps.onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.setSelected).toHaveBeenCalledWith(1, 0);
  });

  it("onKeyDown arrow keys with the default predicate still navigate", async () => {
    const { instance, adapter } = await mountWithContainer(makeHyperformulaMock());

    adapter.isEditing.mockReturnValue(false);
    adapter.getSelectedRange.mockReturnValue({
      anchor: { row: 0, col: 0 },
      focus: { row: 0, col: 0 },
    });
    adapter.stepCell.mockReturnValue({ sheet: "", row: 1, col: 0 });

    instance.getCellProps(fakeCell("0", "0")).onKeyDown({
      key: "ArrowDown",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: vi.fn(),
    } as unknown as ReactKeyboardEvent);

    expect(adapter.openEditor).not.toHaveBeenCalled();
    expect(adapter.setSelected).toHaveBeenCalledWith(1, 0);
  });

  it("throws when table or hyperformula is missing", async () => {
    function ProbeMissingTable(): null {
      useFormulaBuilder({
        table: undefined as unknown as TanStackTableLike,
        hyperformula: makeHyperformulaMock(),
      });

      return null;
    }

    function ProbeMissingHyperformula(): null {
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });

      useFormulaBuilder({
        table,
        hyperformula: undefined as unknown as HyperFormulaForTanStack,
      });

      return null;
    }

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      act(async () => {
        root.render(createElement(ProbeMissingTable));
      }),
    ).rejects.toThrow(/requires a TanStack Table instance/);

    await expect(
      act(async () => {
        root.render(createElement(ProbeMissingHyperformula));
      }),
    ).rejects.toThrow(/requires a HyperFormula instance/);

    consoleError.mockRestore();
  });

  it("detects a column reorder via table state and mirrors it into HyperFormula", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: { table: Table<RowData> | null } = { table: null };

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, updateOrder] = useState<string[]>(["0", "1", "2"]);

      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: updateOrder,
      });
      const instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(hyperformula.moveColumns).not.toHaveBeenCalled();

    await act(async () => {
      captured.table?.setColumnOrder(["2", "0", "1"]);
    });

    expect(hyperformula.isItPossibleToMoveColumns).toHaveBeenCalledWith(0, 2, 1, 0);
    expect(hyperformula.moveColumns).toHaveBeenCalledWith(0, 2, 1, 0);
  });

  it("invalidates the DOM adapter's cell index when a column reorder is detected, since the host replaces cell nodes in place without a scroll or resize", async () => {
    const hyperformula = makeHyperformulaMock();
    const captured: { table: Table<RowData> | null } = { table: null };

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, updateOrder] = useState<string[]>(["0", "1", "2"]);

      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: updateOrder,
      });
      const instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const adapter = vi.mocked(TanStackTableAdapter).mock.results[0]?.value as MockAdapter;

    expect(adapter.notifyStructureChange).not.toHaveBeenCalled();

    await act(async () => {
      captured.table?.setColumnOrder(["2", "0", "1"]);
    });

    expect(adapter.notifyStructureChange).toHaveBeenCalled();
  });

  it("skips the HyperFormula mutation when it rejects a detected column reorder", async () => {
    const hyperformula = makeHyperformulaMock();

    vi.mocked(hyperformula.isItPossibleToMoveColumns).mockReturnValue(false);

    const captured: { table: Table<RowData> | null } = { table: null };

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, updateOrder] = useState<string[]>(["0", "1", "2"]);

      captured.table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: updateOrder,
      });
      const instance = useFormulaBuilder({ table: captured.table, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    await act(async () => {
      captured.table?.setColumnOrder(["2", "0", "1"]);
    });

    expect(hyperformula.moveColumns).not.toHaveBeenCalled();
  });

  it("detects a row reorder via table state and mirrors it into HyperFormula", async () => {
    const hyperformula = makeHyperformulaMock();
    let setRows: (rows: RowData[]) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [rows, updateRows] = useState<RowData[]>(data);

      setRows = updateRows;

      const table = useReactTable<RowData>({
        data: rows,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getRowId: (rowData) => String(rowData.row),
      });
      const instance = useFormulaBuilder({ table, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(hyperformula.moveRows).not.toHaveBeenCalled();

    await act(async () => {
      setRows([data[2] as RowData, data[0] as RowData, data[1] as RowData]);
    });

    expect(hyperformula.isItPossibleToMoveRows).toHaveBeenCalledWith(0, 2, 1, 0);
    expect(hyperformula.moveRows).toHaveBeenCalledWith(0, 2, 1, 0);
  });

  it("threads scrollToCell into the adapter and calls the latest host callback", async () => {
    const scrollToCell = vi.fn();

    await mountWithContainer(makeHyperformulaMock(), { scrollToCell });

    const constructorOptions = vi.mocked(TanStackTableAdapter).mock.calls[0]?.[0];

    if (!constructorOptions?.scrollToCell) {
      throw new Error("expected scrollToCell in adapter options");
    }

    constructorOptions.scrollToCell({ sheet: "", row: 500, col: 3 });

    expect(scrollToCell).toHaveBeenCalledWith({ sheet: "", row: 500, col: 3 });
  });

  it("omits scrollToCell from adapter options when the host does not pass one", async () => {
    await mountWithContainer(makeHyperformulaMock());

    const constructorOptions = vi.mocked(TanStackTableAdapter).mock.calls[0]?.[0];

    expect(constructorOptions?.scrollToCell).toBeUndefined();
  });
});
