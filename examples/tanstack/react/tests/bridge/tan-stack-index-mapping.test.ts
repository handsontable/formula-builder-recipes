import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { buildStableRowIndex } from "../../src/bridge/tanStackIndexMapping";
import type { TanStackTableLike } from "../../src/types";

interface RowData {
  row: number;
}

const data: RowData[] = [{ row: 0 }, { row: 1 }, { row: 2 }];
const columns = [{ id: "0" }, { id: "1" }, { id: "2" }];

async function buildTable(state: Record<string, unknown>): Promise<TanStackTableLike> {
  const captured: { current: TanStackTableLike | null } = { current: null };

  function Probe(): null {
    captured.current = useReactTable<RowData>({
      data,
      columns,
      getCoreRowModel: getCoreRowModel(),
      getRowId: (rowData) => String(rowData.row),
      state,
    }) as unknown as TanStackTableLike;

    return null;
  }

  const mountPoint = document.createElement("div");

  document.body.appendChild(mountPoint);

  const root = createRoot(mountPoint);

  await act(async () => {
    root.render(createElement(Probe));
  });

  const table = captured.current;

  if (!table) {
    throw new Error("table not captured");
  }

  return table;
}

describe("buildStableRowIndex", () => {
  it("assigns HF indexes matching current row order", async () => {
    const index = buildStableRowIndex(await buildTable({}));

    expect(index.get("0")).toBe(0);
    expect(index.get("1")).toBe(1);
    expect(index.get("2")).toBe(2);
  });
});
