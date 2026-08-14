import { vi } from "vitest";
import type { HyperFormulaForTanStack } from "../../src/adapter/tanStackTableAdapter";

export interface RowData {
  row: number;
}

export const data: RowData[] = [{ row: 0 }, { row: 1 }, { row: 2 }];
export const columns = [{ id: "0" }, { id: "1" }, { id: "2" }];

export function makeHyperformulaMock(): HyperFormulaForTanStack {
  return {
    getSheetId: vi.fn(() => 0),
    getCellValue: vi.fn(() => null),
    isItPossibleToMoveRows: vi.fn(() => true),
    moveRows: vi.fn(),
    isItPossibleToMoveColumns: vi.fn(() => true),
    moveColumns: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as HyperFormulaForTanStack;
}
