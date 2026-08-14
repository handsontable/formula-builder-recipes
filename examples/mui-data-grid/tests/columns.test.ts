import type { GridRenderCellParams } from "@mui/x-data-grid";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ColumnInjectionContext } from "../src/adapter/columns";
import { injectColumns } from "../src/adapter/columns";
import type { HyperFormulaForMui } from "../src/adapter/types";

function cellParams(row: number, field: string): GridRenderCellParams {
  return { id: row, field } as unknown as GridRenderCellParams;
}

function ctx(options: { cellValue?: unknown } = {}): ColumnInjectionContext {
  const hyperformula = {
    getCellValue: vi.fn(() => options.cellValue ?? ""),
    setCellContents: vi.fn(),
  } as unknown as HyperFormulaForMui;

  return {
    adapter: () => null,
    hyperformula,
    sheetId: () => 0,
    hfColByField: (field) => (field === "a" ? 0 : undefined),
    hfRowById: (id) => Number(id),
  };
}

function renderToStaticNode(node: ReactNode): Element {
  const markup = renderToStaticMarkup(node);
  const parsed = new DOMParser().parseFromString(markup, "text/html");
  const element = parsed.body.firstElementChild;

  if (!element) {
    throw new Error("expected renderCell to produce an element");
  }

  return element;
}

describe("injectColumns", () => {
  it("adds editable, renderCell, renderEditCell and preserves user props", () => {
    const injected = injectColumns([{ field: "a", width: 120 }], ctx());

    expect(injected[0]).toMatchObject({ field: "a", width: 120, editable: true });
    expect(typeof injected[0]?.renderCell).toBe("function");
    expect(typeof injected[0]?.renderEditCell).toBe("function");
  });

  it("keeps a consumer-provided renderCell and renderEditCell", () => {
    const userRenderCell = () => "custom";
    const userRenderEditCell = () => "custom-edit";
    const injected = injectColumns(
      [{ field: "a", renderCell: userRenderCell, renderEditCell: userRenderEditCell }],
      ctx(),
    );

    expect(injected[0]?.renderCell).toBe(userRenderCell);
    expect(injected[0]?.renderEditCell).toBe(userRenderEditCell);
  });

  it("respects explicit editable:false — no renderEditCell", () => {
    const injected = injectColumns([{ field: "a", editable: false }], ctx());

    expect(injected[0]?.editable).toBe(false);
    expect(injected[0]?.renderEditCell).toBeUndefined();
    expect(typeof injected[0]?.renderCell).toBe("function");
  });

  it("renderCell shows the HF value and marks errors", () => {
    const injected = injectColumns(
      [{ field: "a" }],
      ctx({ cellValue: { type: "NAME", value: "#NAME?" } }),
    );
    const renderCell = injected[0]?.renderCell;

    if (!renderCell) {
      throw new Error("expected renderCell on the injected column");
    }

    const node = renderToStaticNode(renderCell(cellParams(0, "a")));

    expect(node.getAttribute("data-hfe-error")).toBeTruthy();
    expect(node.getAttribute("aria-invalid")).toBe("true");
  });
});
