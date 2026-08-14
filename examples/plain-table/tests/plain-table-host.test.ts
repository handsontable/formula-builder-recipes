import { describe, expect, it, vi } from "vitest";
import { PlainTableAdapter } from "../src/adapter";
import type { PlainTableHost } from "../src/adapter";

function buildTable(rows: number, cols: number): HTMLTableElement {
  const table = document.createElement("table");
  const body = document.createElement("tbody");

  for (let i = 0; i < rows; i++) {
    const tr = document.createElement("tr");

    for (let j = 0; j < cols; j++) {
      tr.appendChild(document.createElement("td"));
    }

    body.appendChild(tr);
  }

  table.appendChild(body);
  document.body.appendChild(table);

  return table;
}

function stubHost(): PlainTableHost {
  return {
    getActiveCell: vi.fn(() => ({ sheet: "", row: 1, col: 2 })),
    onSelectionChange: vi.fn(() => () => {}),
    getCellFormula: vi.fn(() => "=A1"),
    beginEdit: vi.fn(),
    selectFirstCell: vi.fn(),
    onInlineEditStart: vi.fn(() => () => {}),
    onInlineEditClose: vi.fn(() => () => {}),
    onSwitchToInline: vi.fn(() => () => {}),
    commit: vi.fn(),
    cancel: vi.fn(),
    setInlineEditorVisible: vi.fn(),
    setActiveCell: vi.fn(),
    setSelection: vi.fn(),
  };
}

describe("PlainTableAdapter host bridge", () => {
  it("delegates the bar lifecycle to the injected host", () => {
    const host = stubHost();
    const adapter = new PlainTableAdapter({ table: buildTable(2, 2), host });

    expect(adapter.getActiveCell()).toEqual({ sheet: "", row: 1, col: 2 });
    expect(adapter.getCellFormula({ sheet: "", row: 0, col: 0 })).toBe("=A1");
    adapter.beginEdit({ sheet: "", row: 0, col: 1 }, "=B2");
    expect(host.beginEdit).toHaveBeenCalledWith({ sheet: "", row: 0, col: 1 }, "=B2");
    adapter.commit("=1+1", "down");
    expect(host.commit).toHaveBeenCalledWith("=1+1", "down");
    adapter.setInlineEditorVisible(false);
    expect(host.setInlineEditorVisible).toHaveBeenCalledWith(false);
    adapter.setActiveCell({ sheet: "", row: 3, col: 4 });
    expect(host.setActiveCell).toHaveBeenCalledWith({ sheet: "", row: 3, col: 4 });
    adapter.destroy();
  });

  it("keeps the NullAdapter no-ops without a host", () => {
    const adapter = new PlainTableAdapter({ table: buildTable(2, 2) });

    expect(adapter.getActiveCell()).toBeNull();
    expect(adapter.getCellFormula({ sheet: "", row: 0, col: 0 })).toBe("");
    expect(() => adapter.commit("x")).not.toThrow();
    expect(() => adapter.setActiveCell({ sheet: "", row: 0, col: 0 })).not.toThrow();
    adapter.destroy();
  });

  it("delegates setSelection to the host", () => {
    const setSelection = vi.fn();
    const adapter = new PlainTableAdapter({
      table: buildTable(2, 2),
      host: { ...stubHost(), setSelection },
    });
    const range = {
      start: { sheet: "", col: 0, row: 0 },
      end: { sheet: "", col: 1, row: 2 },
    };

    adapter.setSelection(range);

    expect(setSelection).toHaveBeenCalledWith(range);
  });
});
