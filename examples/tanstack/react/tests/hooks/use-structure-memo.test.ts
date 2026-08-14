import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/bridge")>();

  return { ...actual, buildStableTableIndex: vi.fn(actual.buildStableTableIndex) };
});

import * as bridge from "../../src/bridge";
import { useFormulaBuilder } from "../../src/hooks/useFormulaBuilder";
import type { RowData } from "../helpers";
import { columns, data, makeHyperformulaMock } from "../helpers";

describe("useFormulaBuilder structure memoization", () => {
  let mountPoint: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);
    root = createRoot(mountPoint);
    vi.mocked(bridge.buildStableTableIndex).mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    mountPoint.remove();
  });

  it("does not rebuild the table index on a re-render with unchanged order and pinning", async () => {
    const hyperformula = makeHyperformulaMock();
    let forceRerender: () => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [, setTick] = useState(0);
      const table = useReactTable<RowData>({ data, columns, getCoreRowModel: getCoreRowModel() });
      const instance = useFormulaBuilder({ table, hyperformula });

      forceRerender = () => setTick((count) => count + 1);

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const callsAfterMount = vi.mocked(bridge.buildStableTableIndex).mock.calls.length;

    await act(async () => {
      forceRerender();
    });

    expect(vi.mocked(bridge.buildStableTableIndex).mock.calls.length).toBe(callsAfterMount);
  });

  it("rebuilds the table index when column order changes", async () => {
    const hyperformula = makeHyperformulaMock();
    let updateOrder: (columnOrder: string[]) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [columnOrder, setColumnOrder] = useState<string[]>(["0", "1", "2"]);
      const table = useReactTable<RowData>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        state: { columnOrder },
        onColumnOrderChange: setColumnOrder,
      });
      const instance = useFormulaBuilder({ table, hyperformula });

      updateOrder = setColumnOrder;

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const callsAfterMount = vi.mocked(bridge.buildStableTableIndex).mock.calls.length;

    await act(async () => {
      updateOrder(["1", "0", "2"]);
    });

    expect(vi.mocked(bridge.buildStableTableIndex).mock.calls.length).toBeGreaterThan(
      callsAfterMount,
    );
  });
});
