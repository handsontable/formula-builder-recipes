import { type FormulaBuilder, formatCellValue } from "hyperformula-ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgGridAdapter } from "../src/agGridAdapter";
import { withFormulaBuilder } from "../src/withFormulaBuilder";
import { buildEngine, makeFakeGridApi } from "./helpers";

let shouldThrowOnBuild = false;

vi.mock("hyperformula-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("hyperformula-ui")>();

  return {
    ...actual,
    FormulaBuilder: class extends actual.FormulaBuilder {
      constructor(builderOptions: ConstructorParameters<typeof actual.FormulaBuilder>[0]) {
        if (shouldThrowOnBuild) {
          throw new Error("builder boom");
        }

        super(builderOptions);
      }
    },
  };
});

afterEach(() => {
  shouldThrowOnBuild = false;
  document.body.innerHTML = "";
});

function makeHandle() {
  return withFormulaBuilder({
    hyperformula: buildEngine(
      [
        [1, 2],
        ["=A1+B1", ""],
      ],
      "Sheet1",
    ),
    sheetName: "Sheet1",
  });
}

describe("gridOptions static decoration", () => {
  it("forces readOnlyEdit and suppressMovableColumns over user values", () => {
    const decorated = makeHandle().gridOptions({
      readOnlyEdit: false,
      suppressMovableColumns: false,
    });

    expect(decorated.readOnlyEdit).toBe(true);
    expect(decorated.suppressMovableColumns).toBe(true);
  });

  it("preserves unrelated user options", () => {
    const decorated = makeHandle().gridOptions({ pagination: true, animateRows: false });

    expect(decorated.pagination).toBe(true);
    expect(decorated.animateRows).toBe(false);
  });

  it("injects getRowId reading data.hfRow when user omits it", () => {
    const decorated = makeHandle().gridOptions();

    expect(decorated.getRowId?.({ data: { hfRow: 4 } } as never)).toBe("4");
  });

  it("rejects a user-supplied getRowId when the default row mapping is in use", () => {
    expect(() => makeHandle().gridOptions({ getRowId: () => "custom" })).toThrow(
      "custom getRowId requires",
    );
  });

  it("returns an empty value for rowData objects that carry no hfRow", () => {
    const decorated = makeHandle().gridOptions();
    const valueGetter = decorated.defaultColDef?.valueGetter;

    if (typeof valueGetter !== "function") {
      throw new Error("expected an injected valueGetter function");
    }

    const params = {
      node: null,
      data: { label: "not-a-formula-row" },
      column: { getColId: () => "c0" },
    };

    expect(valueGetter(params as never)).toBe("");
  });

  it("injects the formula cell editor into defaultColDef, overriding a user editor", () => {
    class UserEditor {}

    const decorated = makeHandle().gridOptions({
      defaultColDef: { cellEditor: UserEditor, width: 220 },
    });

    expect(decorated.defaultColDef?.cellEditor).not.toBe(UserEditor);
    expect(decorated.defaultColDef?.cellEditor).toBeTypeOf("function");
    expect(decorated.defaultColDef?.width).toBe(220);
  });

  it("throws when only colIdForHfCol is supplied", () => {
    expect(() =>
      withFormulaBuilder({
        hyperformula: buildEngine([[1]], "Sheet1"),
        sheetName: "Sheet1",
        mapping: { colIdForHfCol: (hfCol) => `field_${hfCol}` },
      }),
    ).toThrow("custom column mapping requires both");
  });

  it("throws when only hfColForColId is supplied", () => {
    expect(() =>
      withFormulaBuilder({
        hyperformula: buildEngine([[1]], "Sheet1"),
        sheetName: "Sheet1",
        mapping: { hfColForColId: () => 0 },
      }),
    ).toThrow("custom column mapping requires both");
  });

  it("rejects a per-column cellEditor that would override the formula editor", () => {
    class UserEditor {}

    expect(() =>
      makeHandle().gridOptions({
        columnDefs: [{ colId: "c0", cellEditor: UserEditor }],
      }),
    ).toThrow("cellEditor");
  });

  it("rejects a per-column cellEditor nested in a column group", () => {
    class UserEditor {}

    expect(() =>
      makeHandle().gridOptions({
        columnDefs: [{ headerName: "group", children: [{ colId: "c0", cellEditor: UserEditor }] }],
      }),
    ).toThrow("cellEditor");
  });

  it("exposes null adapter and builder before gridReady", () => {
    const handle = makeHandle();

    expect(handle.adapter).toBeNull();
    expect(handle.builder).toBeNull();
  });
});

function readyEvent(fake = makeFakeGridApi(2, 2)) {
  return { api: fake.api } as never;
}

function renderCell(cellRenderer: unknown, params: Record<string, unknown>): HTMLElement {
  const CellRenderer = cellRenderer as new () => {
    init(params: never): void;
    getGui(): HTMLElement;
  };
  const instance = new CellRenderer();

  instance.init(params as never);

  return instance.getGui();
}

describe("lifecycle wiring", () => {
  it("constructs adapter and builder on gridReady and refreshes cells", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
    });
    const fake = makeFakeGridApi(1, 1);
    const userOnGridReady = vi.fn();
    const decorated = handle.gridOptions({ onGridReady: userOnGridReady });

    decorated.onGridReady?.({ api: fake.api } as never);

    expect(handle.adapter).not.toBeNull();
    expect(handle.builder).not.toBeNull();
    expect(fake.refreshCount).toBe(1);
    expect(userOnGridReady).toHaveBeenCalledTimes(1);
  });

  it("resolves the container from .ag-root-wrapper[grid-id] when not provided", () => {
    const container = document.createElement("div");
    const rootWrapper = document.createElement("div");

    rootWrapper.className = "ag-root-wrapper";
    rootWrapper.setAttribute("grid-id", "fake-grid");
    container.appendChild(rootWrapper);
    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
    });

    handle.gridOptions().onGridReady?.(readyEvent());

    expect(handle.adapter).not.toBeNull();
  });

  it("throws a descriptive error when no container is resolvable", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
    });

    expect(() => handle.gridOptions().onGridReady?.(readyEvent())).toThrow(
      /pass options\.container/,
    );
  });

  it("destroys adapter and builder on gridPreDestroyed and calls the user handler", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
    });
    const userOnGridPreDestroyed = vi.fn();
    const decorated = handle.gridOptions({ onGridPreDestroyed: userOnGridPreDestroyed });

    decorated.onGridReady?.(readyEvent());

    const builderDestroy = vi.spyOn(handle.builder as FormulaBuilder, "destroy");
    const adapterDestroy = vi.spyOn(handle.adapter as AgGridAdapter, "destroy");

    decorated.onGridPreDestroyed?.({} as never);

    expect(builderDestroy).toHaveBeenCalledTimes(1);
    expect(adapterDestroy).toHaveBeenCalledTimes(1);
    expect(handle.adapter).toBeNull();
    expect(handle.builder).toBeNull();
    expect(userOnGridPreDestroyed).toHaveBeenCalledTimes(1);
  });
});

describe("handle reuse guard", () => {
  it("throws on a second gridReady without an intervening preDestroyed, leaving the first grid intact", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
    });
    const decorated = handle.gridOptions();

    decorated.onGridReady?.(readyEvent());

    const firstAdapter = handle.adapter;
    const firstBuilder = handle.builder;

    expect(() => decorated.onGridReady?.(readyEvent())).toThrow(
      /handle already attached to a grid/,
    );
    expect(handle.adapter).toBe(firstAdapter);
    expect(handle.builder).toBe(firstBuilder);
  });

  it("allows sequential reuse: ready, preDestroyed, ready again yields a fresh adapter and builder", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
    });
    const decorated = handle.gridOptions();

    decorated.onGridReady?.(readyEvent());

    const firstAdapter = handle.adapter;
    const firstBuilder = handle.builder;

    decorated.onGridPreDestroyed?.({} as never);
    decorated.onGridReady?.(readyEvent());

    expect(handle.adapter).not.toBeNull();
    expect(handle.builder).not.toBeNull();
    expect(handle.adapter).not.toBe(firstAdapter);
    expect(handle.builder).not.toBe(firstBuilder);
  });
});

describe("HyperFormula defaults", () => {
  function readyHandle(rows: (string | number)[][]) {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine(rows, "Sheet1"),
      sheetName: "Sheet1",
      container,
    });
    const decorated = handle.gridOptions();

    decorated.onGridReady?.(readyEvent());

    return { handle, decorated };
  }

  function fakeColumnParams(colId: string, hfRow: number, cellElement?: HTMLElement) {
    return {
      column: { getColId: () => colId },
      data: { hfRow },
      ...(cellElement !== undefined && { eGridCell: cellElement }),
    } as never;
  }

  it("default valueGetter reads raw computed values through HyperFormula", () => {
    const { decorated } = readyHandle([
      [1, 2],
      ["=A1+B1", ""],
    ]);
    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;

    expect(valueGetter(fakeColumnParams("c0", 1))).toBe(3);
  });

  it("default valueFormatter formats a raw engine value for display", () => {
    const { decorated } = readyHandle([[1]]);
    const valueFormatter = decorated.defaultColDef?.valueFormatter as (params: never) => string;

    expect(valueFormatter({ value: 3 } as never)).toBe("3");
  });

  it("default cellRenderer marks error cells and renders a DOM node with the formatted text", () => {
    const { decorated } = readyHandle([["=1/0"]]);
    const cellElement = document.createElement("div");
    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;
    const params = fakeColumnParams("c0", 0, cellElement);
    const rawValue = valueGetter(params);
    const rendered = renderCell(decorated.defaultColDef?.cellRenderer, {
      ...(params as Record<string, unknown>),
      value: rawValue,
    });

    expect(cellElement.hasAttribute("data-hfe-error")).toBe(true);
    expect(rendered).toBeInstanceOf(HTMLElement);
    expect(rendered.textContent).toBe(formatCellValue(rawValue));
  });

  it("cellRenderer never inserts markup through innerHTML (XSS regression)", () => {
    const maliciousText = "<img src=x onerror=window.__pwned=1>";
    const { decorated } = readyHandle([[maliciousText]]);
    const cellElement = document.createElement("div");
    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;
    const params = fakeColumnParams("c0", 0, cellElement);
    const rawValue = valueGetter(params);
    const rendered = renderCell(decorated.defaultColDef?.cellRenderer, {
      ...(params as Record<string, unknown>),
      value: rawValue,
    });

    expect(rendered).toBeInstanceOf(HTMLElement);
    expect(rendered.textContent).toBe(maliciousText);

    const host = document.createElement("div");

    host.appendChild(rendered);

    expect(host.querySelector("img")).toBeNull();
  });

  it("cellRenderer renders an empty node for data-less rows without marking errors", () => {
    const { decorated } = readyHandle([["=1/0"]]);
    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;
    const cellElement = document.createElement("div");
    const dataLessParams = {
      column: { getColId: () => "c0" },
      eGridCell: cellElement,
    } as never;

    expect(valueGetter(dataLessParams)).toBe("");

    const rendered = renderCell(
      decorated.defaultColDef?.cellRenderer,
      dataLessParams as Record<string, unknown>,
    );

    expect(rendered.textContent).toBe("");
    expect(cellElement.hasAttribute("data-hfe-error")).toBe(false);
  });

  it("generates spreadsheet columnDefs and rowData from sheet dimensions when omitted", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine(
        [
          [1, 2, 3],
          [4, 5, 6],
        ],
        "Sheet1",
      ),
      sheetName: "Sheet1",
    });
    const decorated = handle.gridOptions();
    const columnDefs = decorated.columnDefs as { colId: string; headerName: string }[];

    expect(columnDefs.map((definition) => definition.colId)).toEqual(["c0", "c1", "c2"]);
    expect(columnDefs[0]?.headerName).toBe("A");
    expect(decorated.rowData).toEqual([{ hfRow: 0 }, { hfRow: 1 }]);
  });

  it("keeps user columnDefs and rowData when provided", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
    });
    const userColumnDefs = [{ colId: "c0", headerName: "Custom" }];
    const userRowData = [{ hfRow: 0 }];
    const decorated = handle.gridOptions({ columnDefs: userColumnDefs, rowData: userRowData });

    expect(decorated.columnDefs).toBe(userColumnDefs);
    expect(decorated.rowData).toBe(userRowData);
  });

  it("auto-generates rowData when only columnDefs is supplied", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1, 2]], "Sheet1"),
      sheetName: "Sheet1",
    });
    const userColumnDefs = [{ colId: "c0" }, { colId: "c1" }];
    const decorated = handle.gridOptions({ columnDefs: userColumnDefs });

    expect(decorated.columnDefs).toBe(userColumnDefs);
    expect(decorated.rowData).toEqual([{ hfRow: 0 }]);
  });

  it("auto-generates columnDefs when only rowData is supplied", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1, 2]], "Sheet1"),
      sheetName: "Sheet1",
    });
    const userRowData = [{ hfRow: 0 }];
    const decorated = handle.gridOptions({ rowData: userRowData });
    const columnDefs = decorated.columnDefs as { colId: string }[];

    expect(decorated.rowData).toBe(userRowData);
    expect(columnDefs.map((definition) => definition.colId)).toEqual(["c0", "c1"]);
  });

  it("default editable follows the readOnly option", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      readOnly: () => true,
    });
    const editable = handle.gridOptions().defaultColDef?.editable as () => boolean;

    expect(editable()).toBe(false);
  });

  it("user defaultColDef valueGetter wins over the injected default", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
    });
    const userValueGetter = () => "user";
    const decorated = handle.gridOptions({ defaultColDef: { valueGetter: userValueGetter } });

    expect(decorated.defaultColDef?.valueGetter).toBe(userValueGetter);
  });

  it("routes the default valueGetter through a custom mapping.hfColForColId", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1, 2]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      mapping: {
        hfColForColId: (colId) => (colId === "colA" ? 0 : null),
        colIdForHfCol: (hfCol) => (hfCol === 0 ? "colA" : `c${hfCol}`),
      },
    });
    const decorated = handle.gridOptions();

    decorated.onGridReady?.(readyEvent());

    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;

    expect(valueGetter(fakeColumnParams("colA", 0))).toBe(1);
  });

  it("generates colIds through mapping.colIdForHfCol when omitted", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1, 2]], "Sheet1"),
      sheetName: "Sheet1",
      mapping: {
        colIdForHfCol: (hfCol) => `col-${hfCol}`,
        hfColForColId: (colId) => {
          const match = /^col-(\d+)$/.exec(colId);

          return match?.[1] ? Number.parseInt(match[1], 10) : null;
        },
      },
    });
    const decorated = handle.gridOptions();
    const columnDefs = decorated.columnDefs as { colId: string }[];

    expect(columnDefs.map((definition) => definition.colId)).toEqual(["col-0", "col-1"]);
  });
});

describe("row mapping honored", () => {
  function fakeMappedParams(colId: string, position: number, cellElement?: HTMLElement) {
    const node = { data: { position } };

    return {
      column: { getColId: () => colId },
      data: node.data,
      node,
      ...(cellElement !== undefined && { eGridCell: cellElement }),
    } as never;
  }

  it("valueGetter resolves the HF row through mapping.hfRowOfNode instead of data.hfRow", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1], [2]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      mapping: {
        hfRowOfNode: (node) => (node.data as { position: number }).position,
      },
    });
    const decorated = handle.gridOptions({
      getRowId: (params) => String((params.data as { position: number }).position),
    });

    decorated.onGridReady?.(readyEvent());

    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;

    expect(valueGetter(fakeMappedParams("c0", 1))).toBe(2);
  });

  it("cellRenderer resolves the HF row through mapping.hfRowOfNode instead of data.hfRow", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1], [2]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      mapping: {
        hfRowOfNode: (node) => (node.data as { position: number }).position,
      },
    });
    const decorated = handle.gridOptions({
      getRowId: (params) => String((params.data as { position: number }).position),
    });

    decorated.onGridReady?.(readyEvent());

    const valueGetter = decorated.defaultColDef?.valueGetter as (params: never) => unknown;
    const cellElement = document.createElement("div");
    const params = fakeMappedParams("c0", 1, cellElement);
    const rawValue = valueGetter(params);
    const rendered = renderCell(decorated.defaultColDef?.cellRenderer, {
      ...(params as Record<string, unknown>),
      value: rawValue,
    });

    expect(rendered).toBeInstanceOf(HTMLElement);
    expect(rendered.textContent).toBe("2");
  });

  it("throws when a custom row mapping is set without a user getRowId", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      mapping: { rowIdForHfRow: (hfRow) => `row-${hfRow}` },
    });

    expect(() => handle.gridOptions()).toThrow(
      /withFormulaBuilder: custom row mapping requires your own getRowId/,
    );
  });

  it("does not throw and keeps the user getRowId when a custom row mapping is set", () => {
    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      mapping: { rowIdForHfRow: (hfRow) => `row-${hfRow}` },
    });
    const userGetRowId = () => "custom-row";
    const decorated = handle.gridOptions({ getRowId: userGetRowId });

    expect(decorated.getRowId).toBe(userGetRowId);
  });
});

describe("foreign-grid teardown guard", () => {
  it("ignores onGridPreDestroyed events from a grid the handle isn't attached to", () => {
    const containerA = document.createElement("div");

    document.body.appendChild(containerA);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container: containerA,
    });
    const decoratedA = handle.gridOptions();
    const fakeA = makeFakeGridApi(1, 1);

    decoratedA.onGridReady?.({ api: fakeA.api } as never);

    const firstAdapter = handle.adapter;
    const firstBuilder = handle.builder;
    const decoratedB = handle.gridOptions();
    const fakeB = makeFakeGridApi(1, 1);

    expect(() => decoratedB.onGridReady?.({ api: fakeB.api } as never)).toThrow(
      /handle already attached to a grid/,
    );

    decoratedB.onGridPreDestroyed?.({ api: fakeB.api } as never);

    expect(handle.adapter).toBe(firstAdapter);
    expect(handle.builder).toBe(firstBuilder);

    decoratedB.onGridPreDestroyed?.({ api: fakeA.api } as never);

    expect(handle.adapter).toBeNull();
    expect(handle.builder).toBeNull();
  });
});

describe("formula bar option", () => {
  it("mounts the bar into a provided element", () => {
    const container = document.createElement("div");
    const barHost = document.createElement("div");

    document.body.append(container, barHost);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      formulaBar: barHost,
    });

    handle.gridOptions().onGridReady?.(readyEvent());

    expect(barHost.childElementCount).toBeGreaterThan(0);
  });

  it("auto mode inserts a bar host before the grid container and removes it on teardown", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      formulaBar: "auto",
    });
    const decorated = handle.gridOptions();

    decorated.onGridReady?.(readyEvent());

    const barHost = container.previousElementSibling as HTMLElement;

    expect(barHost.classList.contains("hfe-ag-formula-bar-host")).toBe(true);
    expect(barHost.childElementCount).toBeGreaterThan(0);

    decorated.onGridPreDestroyed?.({} as never);

    expect(container.previousElementSibling).toBeNull();
  });

  it("no bar is created when the option is omitted", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
    });

    handle.gridOptions().onGridReady?.(readyEvent());

    expect(container.previousElementSibling).toBeNull();
  });

  it("cleans up the auto bar host and adapter when FormulaBuilder construction throws", () => {
    const container = document.createElement("div");

    document.body.appendChild(container);

    const handle = withFormulaBuilder({
      hyperformula: buildEngine([[1]], "Sheet1"),
      sheetName: "Sheet1",
      container,
      formulaBar: "auto",
    });
    const decorated = handle.gridOptions();

    shouldThrowOnBuild = true;

    expect(() => decorated.onGridReady?.(readyEvent())).toThrow("builder boom");
    expect(container.previousElementSibling).toBeNull();
    expect(handle.adapter).toBeNull();
  });
});
