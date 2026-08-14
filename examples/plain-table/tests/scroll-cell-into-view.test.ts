import { afterEach, describe, expect, it, vi } from "vitest";
import { PlainTableAdapter } from "../src/adapter";

function buildTable(rows: number, cols: number): HTMLTableElement {
  const table = document.createElement("table");
  const body = document.createElement("tbody");

  for (let i = 0; i < rows; i++) {
    const tableRow = document.createElement("tr");

    for (let j = 0; j < cols; j++) {
      tableRow.appendChild(document.createElement("td"));
    }

    body.appendChild(tableRow);
  }

  table.appendChild(body);
  document.body.appendChild(table);

  return table;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("PlainTableAdapter.scrollCellIntoView", () => {
  it("scrolls the target cell into view with nearest-edge alignment", () => {
    const table = buildTable(5, 5);
    const adapter = new PlainTableAdapter({ table });
    const targetCell = table.rows[3]?.cells[2];

    if (!targetCell) {
      throw new Error("expected cell at row 3, col 2");
    }

    const scrollSpy = vi.fn();
    targetCell.scrollIntoView = scrollSpy;

    adapter.scrollCellIntoView({ sheet: "", row: 3, col: 2 });

    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
  });

  it("does nothing for an out-of-range address", () => {
    const table = buildTable(2, 2);
    const adapter = new PlainTableAdapter({ table });

    expect(() => adapter.scrollCellIntoView({ sheet: "", row: 10, col: 10 })).not.toThrow();
  });
});
