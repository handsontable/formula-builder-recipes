import type { HyperFormulaForTanStack } from "../adapter/tanStackTableAdapter";

export function resolveSheetId(
  hyperformula: HyperFormulaForTanStack,
  sheetName: string | undefined,
): number {
  return hyperformula.getSheetId?.(sheetName ?? "") ?? 0;
}
