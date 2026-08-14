import type { HyperFormulaForAg } from "../types";

export function resolveSheetId(
  hyperformula: HyperFormulaForAg,
  sheetName: string | undefined,
): number {
  if (sheetName === undefined) {
    return 0;
  }

  const sheetId = hyperformula.getSheetId?.(sheetName);

  if (sheetId === undefined) {
    throw new Error(`AgGridAdapter: sheet "${sheetName}" not found`);
  }

  return sheetId;
}
