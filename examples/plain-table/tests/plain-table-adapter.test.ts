import { FormulaBuilder } from "hyperformula-ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlainTableAdapter } from "../src/adapter";
import type { PlainTableHost } from "../src/adapter";

function buildTable(rows: number, cols: number): HTMLTableElement {
  const table = document.createElement("table");

  for (let i = 0; i < rows; i++) {
    const tableRow = document.createElement("tr");

    for (let j = 0; j < cols; j++) {
      const cell = document.createElement("td");
      cell.dataset.row = String(i);
      cell.dataset.col = String(j);
      tableRow.appendChild(cell);
    }

    table.appendChild(tableRow);
  }

  document.body.appendChild(table);

  return table;
}

function buildStructuredTable(rows: number, cols: number): HTMLTableElement {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");

  headRow.appendChild(document.createElement("th"));

  for (let j = 0; j < cols; j++) {
    headRow.appendChild(document.createElement("th"));
  }

  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  for (let i = 0; i < rows; i++) {
    const tableRow = document.createElement("tr");
    const rowHead = document.createElement("th");

    tableRow.appendChild(rowHead);

    for (let j = 0; j < cols; j++) {
      tableRow.appendChild(document.createElement("td"));
    }

    tbody.appendChild(tableRow);
  }

  table.appendChild(tbody);
  document.body.appendChild(table);

  return table;
}

function pick(cell: HTMLTableCellElement): void {
  cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, ctrlKey: true }));
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
}

function pickHeader(cell: HTMLTableCellElement): MouseEvent {
  const mousedown = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
  });

  cell.dispatchEvent(mousedown);
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

  return mousedown;
}

async function flushMutations(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("PlainTableAdapter", () => {
  it("formats a cell address in A1 notation", () => {
    const adapter = new PlainTableAdapter({ table: buildTable(2, 2) });

    expect(adapter.formatRef({ sheet: "", row: 0, col: 0 })).toBe("A1");

    adapter.destroy();
  });

  it("formats a range with a sheet prefix", () => {
    const adapter = new PlainTableAdapter({ table: buildTable(2, 2), sheetName: "Sheet1" });
    const range = {
      start: { sheet: "Sheet1", row: 0, col: 0 },
      end: { sheet: "Sheet1", row: 1, col: 1 },
    };

    expect(adapter.formatRef(range)).toBe("Sheet1!A1:B2");

    adapter.destroy();
  });

  it("getActiveCell returns the wired active cell, or null without a provider", () => {
    const withProvider = new PlainTableAdapter({
      table: buildTable(3, 3),
      sheetName: "S",
      getActiveCell: () => ({ row: 2, col: 1 }),
    });

    expect(withProvider.getActiveCell()).toEqual({ sheet: "S", col: 1, row: 2 });
    withProvider.destroy();

    const without = new PlainTableAdapter({ table: buildTable(3, 3) });

    expect(without.getActiveCell()).toBeNull();
    without.destroy();
  });

  it("toggles the ref-selection-mode class on the table", () => {
    const table = buildTable(1, 1);
    const adapter = new PlainTableAdapter({ table });

    adapter.enterRefSelectionMode();
    expect(table.classList.contains("hfe-ref-mode")).toBe(true);

    adapter.exitRefSelectionMode();
    expect(table.classList.contains("hfe-ref-mode")).toBe(false);

    adapter.destroy();
  });

  it("maps a native cell position to an address without data attributes", () => {
    const table = buildTable(3, 3);

    for (const cell of table.querySelectorAll("td")) {
      cell.removeAttribute("data-row");
      cell.removeAttribute("data-col");
    }

    const adapter = new PlainTableAdapter({ table });
    const picked: { row: number; col: number }[] = [];

    adapter.onCellPick((pick) => picked.push({ row: pick.ref.row, col: pick.ref.col }));
    const targetCell = table.rows[2]?.cells[1];

    if (!targetCell) {
      throw new Error("expected cell at row 2, col 1");
    }

    pick(targetCell);

    expect(picked).toEqual([{ row: 2, col: 1 }]);

    adapter.destroy();
  });

  it("offsets for a thead and leading row-header cells", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });
    const picked: { row: number; col: number }[] = [];

    adapter.onCellPick((pick) => picked.push({ row: pick.ref.row, col: pick.ref.col }));
    const bodyRow = table.querySelectorAll("tbody tr")[1] as HTMLTableRowElement;
    const dataCell = bodyRow.querySelectorAll("td")[1] as HTMLTableCellElement;
    pick(dataCell);

    expect(picked).toEqual([{ row: 1, col: 1 }]);

    adapter.destroy();
  });

  it("queries the header rows once per adapter instance, not once per getGridSize call", () => {
    const table = buildStructuredTable(3, 3);
    const querySelectorAllSpy = vi.spyOn(table, "querySelectorAll");
    const adapter = new PlainTableAdapter({ table });

    adapter.getGridSize();
    adapter.getGridSize();
    adapter.getGridSize();

    const headerRowQueries = querySelectorAllSpy.mock.calls.filter(
      ([selector]) => selector === "thead > tr",
    );

    expect(headerRowQueries).toHaveLength(1);

    adapter.destroy();
  });

  it("invalidates the cached header-row count when the thead structure mutates", async () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });

    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });

    const thead = table.querySelector("thead");

    if (!thead) {
      throw new Error("expected a thead");
    }

    const extraHeaderRow = document.createElement("tr");

    extraHeaderRow.appendChild(document.createElement("th"));
    thead.appendChild(extraHeaderRow);

    await flushMutations();

    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });

    adapter.destroy();
  });

  it("invalidates the cached header-row count synchronously on a same-turn read after a thead mutation", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });

    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });

    const thead = table.querySelector("thead");

    if (!thead) {
      throw new Error("expected a thead");
    }

    const extraHeaderRow = document.createElement("tr");

    extraHeaderRow.appendChild(document.createElement("th"));
    thead.appendChild(extraHeaderRow);

    expect(adapter.getGridSize()).toEqual({ rows: 3, cols: 3 });

    adapter.destroy();
  });

  it("emits a column header pick when a column header is clicked in ref mode", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();

    const headRow = table.querySelector("thead tr") as HTMLTableRowElement;
    const columnHeader = headRow.cells[2] as HTMLTableCellElement;

    pickHeader(columnHeader);

    expect(picked).toEqual([{ axis: "column", index: 1 }]);

    adapter.destroy();
  });

  it("resolves column headers without an offset when the table has no row headers", () => {
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");

    for (let j = 0; j < 3; j++) {
      headRow.appendChild(document.createElement("th"));
    }

    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    for (let i = 0; i < 3; i++) {
      const tableRow = document.createElement("tr");

      for (let j = 0; j < 3; j++) {
        tableRow.appendChild(document.createElement("td"));
      }

      tbody.appendChild(tableRow);
    }

    table.appendChild(tbody);
    document.body.appendChild(table);

    const adapter = new PlainTableAdapter({ table });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();
    pickHeader(headRow.cells[0] as HTMLTableCellElement);
    pickHeader(headRow.cells[2] as HTMLTableCellElement);

    expect(picked).toEqual([
      { axis: "column", index: 0 },
      { axis: "column", index: 2 },
    ]);

    adapter.destroy();
    table.remove();
  });

  it("emits a row header pick when a row header is clicked in ref mode", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });
    const picked: { axis: string; index: number }[] = [];

    adapter.onHeaderPick((headerPick) =>
      picked.push({ axis: headerPick.axis, index: headerPick.start }),
    );
    adapter.enterRefSelectionMode();

    const bodyRow = table.querySelectorAll("tbody tr")[1] as HTMLTableRowElement;
    const rowHeader = bodyRow.cells[0] as HTMLTableCellElement;

    pickHeader(rowHeader);

    expect(picked).toEqual([{ axis: "row", index: 1 }]);

    adapter.destroy();
  });

  it("emits nothing when the corner header is clicked in ref mode", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });
    const picked: unknown[] = [];

    adapter.onHeaderPick((headerPick) => picked.push(headerPick));
    adapter.enterRefSelectionMode();

    const headRow = table.querySelector("thead tr") as HTMLTableRowElement;
    const cornerHeader = headRow.cells[0] as HTMLTableCellElement;

    pickHeader(cornerHeader);

    expect(picked).toEqual([]);

    adapter.destroy();
  });

  it("emits nothing and does not preventDefault when the click is ineligible", () => {
    const table = buildStructuredTable(3, 3);
    const adapter = new PlainTableAdapter({ table });
    const picked: unknown[] = [];

    adapter.onHeaderPick((headerPick) => picked.push(headerPick));
    adapter.enterRefSelectionMode(undefined, () => false);

    const headRow = table.querySelector("thead tr") as HTMLTableRowElement;
    const columnHeader = headRow.cells[2] as HTMLTableCellElement;

    const mousedown = pickHeader(columnHeader);

    expect(picked).toEqual([]);
    expect(mousedown.defaultPrevented).toBe(false);

    adapter.destroy();
  });

  it("getDataEdge returns from unchanged when grid is empty", () => {
    const table = buildTable(0, 0);
    const adapter = new PlainTableAdapter({ table });
    const from = { sheet: "", row: 0, col: 0 };

    for (const direction of ["up", "down", "left", "right"] as const) {
      expect(adapter.getDataEdge(from, direction)).toBe(from);
    }

    adapter.destroy();
  });

  it("applies an overlay class to highlight layer groups", () => {
    const adapter = new PlainTableAdapter({ table: buildTable(2, 2) });

    adapter.setOverlayClassName("my-theme");
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 0, col: 0 } },
        color: "red",
      },
    ]);

    const group = document.querySelector(".hfe-highlight");

    expect(group?.classList.contains("my-theme")).toBe(true);

    adapter.destroy();
  });

  it("uses the post-delete ref count for the next drag, not the pre-delete count", () => {
    function makeHost(): PlainTableHost & {
      fireInlineStart: (mount: HTMLElement, seed: string) => void;
    } {
      let startCb: ((mount: HTMLElement, seed: string) => void) | null = null;

      return {
        getActiveCell: () => ({ sheet: "", col: 0, row: 5 }),
        onSelectionChange: () => () => {},
        getCellFormula: () => "=(D1-C1)*B1",
        beginEdit: () => true,
        selectFirstCell: () => {},
        onInlineEditStart: (callback) => {
          startCb = callback;

          return () => {
            startCb = null;
          };
        },
        onInlineEditClose: () => () => {},
        onSwitchToInline: () => () => {},
        commit: () => {},
        cancel: () => {},
        setInlineEditorVisible: () => {},
        setActiveCell: () => {},
        setSelection: () => {},
        fireInlineStart: (mount, seed) => startCb?.(mount, seed),
      };
    }

    const table = buildTable(10, 10);
    const host = makeHost();
    const adapter = new PlainTableAdapter({ table, host });
    const rootEl = document.createElement("div");
    const barContainer = document.createElement("div");

    document.body.append(rootEl, barContainer);

    const builder = new FormulaBuilder({ rootEl, adapter, formulaBarContainer: barContainer });
    const mount = document.createElement("div");

    document.body.appendChild(mount);
    host.fireInlineStart(mount, "=(D1-C1)*B1");

    const textarea = mount.querySelector("textarea") as HTMLTextAreaElement;
    const nextText = "=(D1-C1)*";

    textarea.value = nextText;
    textarea.selectionStart = nextText.length;
    textarea.selectionEnd = nextText.length;
    textarea.dispatchEvent(new Event("input"));

    const targetCell = table.querySelector('td[data-row="2"][data-col="2"]') as HTMLElement;

    targetCell.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, metaKey: true }),
    );

    const layer = (adapter as unknown as { layer: { ephemeral: { color: string } | null } }).layer;

    expect(layer.ephemeral?.color).toBe("var(--hfe-ref-3)");

    builder.destroy();
  });

  describe("PlainTableAdapter.getDataEdge", () => {
    function makeFilledTable(cellsText: string[][]): HTMLTableElement {
      const table = document.createElement("table");
      const tbody = document.createElement("tbody");

      for (const rowText of cellsText) {
        const tr = document.createElement("tr");

        for (const text of rowText) {
          const td = document.createElement("td");

          td.textContent = text;
          tr.appendChild(td);
        }

        tbody.appendChild(tr);
      }

      table.appendChild(tbody);
      document.body.appendChild(table);

      return table;
    }

    it("extends down to the end of a contiguous data run", () => {
      const table = makeFilledTable([["a"], ["b"], ["c"], [""], ["e"]]);
      const adapter = new PlainTableAdapter({ table });

      const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down");

      expect(edge).toEqual({ sheet: "", row: 2, col: 0 });
      adapter.destroy();
      table.remove();
    });

    it("steps a single cell when the adjacent cell is empty", () => {
      const table = makeFilledTable([["a"], [""], ["c"]]);
      const adapter = new PlainTableAdapter({ table });

      const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "down");

      expect(edge).toEqual({ sheet: "", row: 1, col: 0 });
      adapter.destroy();
      table.remove();
    });

    it("extends right along a data run", () => {
      const table = makeFilledTable([["a", "b", "c", ""]]);
      const adapter = new PlainTableAdapter({ table });

      const edge = adapter.getDataEdge({ sheet: "", row: 0, col: 0 }, "right");

      expect(edge).toEqual({ sheet: "", row: 0, col: 2 });
      adapter.destroy();
      table.remove();
    });
  });
});
