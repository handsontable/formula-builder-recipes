import type { HyperFormulaLike } from "@hfe/core";

export function resolveSheetId(
  hyperformula: HyperFormulaLike,
  sheetName: string | undefined,
): number {
  return hyperformula.getSheetId?.(sheetName ?? "") ?? 0;
}
