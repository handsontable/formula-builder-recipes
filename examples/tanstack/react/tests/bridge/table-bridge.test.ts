import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { buildStableTableIndex, computeStructureSignature } from "../../src/bridge/tableBridge";
import type { TanStackTableLike } from "../../src/types";

interface RowData {
  row: number;
}

const data: RowData[] = [{ row: 0 }, { row: 1 }, { row: 2 }];
const columns = [{ id: "0" }, { id: "1" }, { id: "2" }];

async function buildTable(
  state: Record<string, unknown>,
  rowData: RowData[] = data,
): Promise<TanStackTableLike> {
  const captured: { current: TanStackTableLike | null } = { current: null };

  function Probe(): null {
    captured.current = useReactTable<RowData>({
      data: rowData,
      columns,
      getCoreRowModel: getCoreRowModel(),
      getRowId: (rowRecord) => String(rowRecord.row),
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

describe("buildStableTableIndex", () => {
  it("maps column ids to HF indexes in current leaf order", async () => {
    const index = buildStableTableIndex(await buildTable({}));

    expect(index.columnHfIndexById.get("0")).toBe(0);
    expect(index.columnHfIndexById.get("2")).toBe(2);
    expect(index.frozenColIndexes.size).toBe(0);
    expect(index.frozenRowIndexes.size).toBe(0);
  });

  it("derives frozen column HF indexes from left pinning, including middle columns", async () => {
    const index = buildStableTableIndex(await buildTable({ columnPinning: { left: ["1"] } }));

    expect(index.frozenColIndexes).toEqual(new Set([1]));
  });

  it("derives frozen row HF indexes from top row pinning", async () => {
    const index = buildStableTableIndex(await buildTable({ rowPinning: { top: ["0", "1"] } }));

    expect(index.frozenRowIndexes).toEqual(new Set([0, 1]));
  });

  it("keeps a column's HF index fixed at build time regardless of column order", async () => {
    const index = buildStableTableIndex(await buildTable({ columnOrder: ["2", "0", "1"] }));

    expect(index.columnHfIndexById.get("2")).toBe(0);
    expect(index.columnHfIndexById.get("0")).toBe(1);
  });
});

describe("computeStructureSignature", () => {
  it("stays stable when only column order changes", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const reordered = computeStructureSignature(
      buildStableTableIndex(await buildTable({ columnOrder: ["2", "0", "1"] })),
    );

    expect(base).toBe(reordered);
  });

  it("changes when pinning changes", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const pinned = computeStructureSignature(
      buildStableTableIndex(await buildTable({ columnPinning: { left: ["0"] } })),
    );

    expect(base).not.toBe(pinned);
  });

  it("stays stable across separately-built tables with the same structure", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const same = computeStructureSignature(buildStableTableIndex(await buildTable({})));

    expect(base).toBe(same);
  });

  it("stays stable when only row order changes", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const reordered = computeStructureSignature(
      buildStableTableIndex(await buildTable({}, [{ row: 2 }, { row: 0 }, { row: 1 }])),
    );

    expect(reordered).toBe(base);
  });

  it("changes when a row is added", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const withExtraRow = computeStructureSignature(
      buildStableTableIndex(await buildTable({}, [{ row: 0 }, { row: 1 }, { row: 2 }, { row: 3 }])),
    );

    expect(withExtraRow).not.toBe(base);
  });

  it("changes when a row is removed", async () => {
    const base = computeStructureSignature(buildStableTableIndex(await buildTable({})));
    const withFewerRows = computeStructureSignature(
      buildStableTableIndex(await buildTable({}, [{ row: 0 }, { row: 1 }])),
    );

    expect(withFewerRows).not.toBe(base);
  });
});
