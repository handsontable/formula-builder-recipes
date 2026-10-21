import type { HyperFormulaLike } from "hyperformula-ui";

export function resolveSheetId(
  hyperformula: HyperFormulaLike,
  sheetName: string | undefined,
): number {
  return hyperformula.getSheetId?.(sheetName ?? "") ?? 0;
}
